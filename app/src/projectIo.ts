import { JobConfig, PreviewPoint, ToolPreset } from "./camEngine";
import { ConstructionPlane } from "./cad/fusionTypes";
import { UserParameter } from "./parametricCad";
import { CustomPostProcessor } from "./postProcessor";
import { PictureLayer, ReliefSettings } from "./reliefProcessor";
import { SolidModelNode } from "./solidCsg";
import { VectorShape } from "./vectorSketch";
import { collectWoodworkingSnapshot, restoreWoodworkingSnapshot } from "./woodworking/woodworkingStorage";

export const HCAM_PROJECT_VERSION = 3;

export interface SparseSculptPayload {
  gridW: number;
  gridH: number;
  /** Interleaved `[index, deltaValue, index, deltaValue, ...]` for compact storage of 3D clay sculpt strokes */
  entries: number[];
}

export interface HcamExportSettings {
  dialect: string;
  gcodeExt: string;
  exportSafeZ: number;
  exportEmitM6: boolean;
  exportProgramName: string;
}

export interface HcamWorkspaceState {
  designMode?: "picture" | "vector" | "model3d";
  enablePictureMode?: boolean;
  enableVectorMode?: boolean;
  enable3dModelMode?: boolean;
  viewportSource?: "relief" | "carved";
  step?: string;
}

export interface HcamProjectSerializeInput<TOp, TProfile, TTemplate> {
  job: JobConfig;
  reliefSettings: ReliefSettings;
  layers: PictureLayer[];
  sculptDelta: Float32Array;
  sculptGridW: number;
  sculptGridH: number;
  operations: TOp[];
  customTools: ToolPreset[];
  cutProfiles: TProfile[];
  customPosts: CustomPostProcessor[];
  customOpTemplates: TTemplate[];
  vectorShapes: VectorShape[];
  solidModels: SolidModelNode[];
  constructionPlanes: ConstructionPlane[];
  userParams: UserParameter[];
  exportSettings: HcamExportSettings;
  workspaceState: HcamWorkspaceState;
}

export function encodeSparseSculpt(
  delta: Float32Array,
  gridW: number,
  gridH: number
): SparseSculptPayload | undefined {
  if (!delta || delta.length !== gridW * gridH) return undefined;
  const entries: number[] = [];
  for (let i = 0; i < delta.length; i++) {
    const v = delta[i];
    if (Math.abs(v) > 1e-5) {
      entries.push(i, Number(v.toFixed(5)));
    }
  }
  if (entries.length === 0) return undefined;
  return { gridW, gridH, entries };
}

export function decodeSparseSculpt(
  payload: SparseSculptPayload | undefined,
  targetW: number,
  targetH: number
): Float32Array {
  const out = new Float32Array(targetW * targetH);
  if (!payload || !Array.isArray(payload.entries) || payload.entries.length < 2) {
    return out;
  }
  const srcW = Math.max(1, payload.gridW);
  const srcH = Math.max(1, payload.gridH);
  if (srcW === targetW && srcH === targetH) {
    for (let k = 0; k + 1 < payload.entries.length; k += 2) {
      const idx = payload.entries[k];
      if (idx >= 0 && idx < out.length) {
        out[idx] = payload.entries[k + 1];
      }
    }
    return out;
  }
  // Resample if grid aspect/resolution changed
  const src = new Float32Array(srcW * srcH);
  for (let k = 0; k + 1 < payload.entries.length; k += 2) {
    const idx = payload.entries[k];
    if (idx >= 0 && idx < src.length) src[idx] = payload.entries[k + 1];
  }
  for (let y = 0; y < targetH; y++) {
    const sy = Math.min(srcH - 1, Math.round((y / Math.max(1, targetH - 1)) * (srcH - 1)));
    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(srcW - 1, Math.round((x / Math.max(1, targetW - 1)) * (srcW - 1)));
      out[y * targetW + x] = src[sy * srcW + sx];
    }
  }
  return out;
}

export function serializeHcamProject<
  TOp extends { rustToolpath?: unknown; previewPts?: unknown },
  TProfile,
  TTemplate,
>(input: HcamProjectSerializeInput<TOp, TProfile, TTemplate>): string {
  const payload = {
    version: HCAM_PROJECT_VERSION,
    savedAtIso: new Date().toISOString(),
    job: input.job,
    reliefSettings: input.reliefSettings,
    layers: input.layers.map((l) => ({
      ...l,
      source: { ...l.source, data: Array.from(l.source.data) },
    })),
    sculptSparse: encodeSparseSculpt(input.sculptDelta, input.sculptGridW, input.sculptGridH),
    operations: input.operations.map((o) => ({ ...o, rustToolpath: undefined, previewPts: [] })),
    customTools: input.customTools,
    cutProfiles: input.cutProfiles,
    customPosts: input.customPosts,
    customOpTemplates: input.customOpTemplates,
    vectorShapes: input.vectorShapes,
    solidModels: input.solidModels,
    constructionPlanes: input.constructionPlanes,
    userParams: input.userParams,
    exportSettings: input.exportSettings,
    workspaceState: input.workspaceState,
    woodworkingState: collectWoodworkingSnapshot(),
  };
  return JSON.stringify(payload);
}

export function applyWoodworkingFromParsedProject(parsed: Record<string, unknown>): void {
  if (parsed.woodworkingState && typeof parsed.woodworkingState === "object") {
    restoreWoodworkingSnapshot(parsed.woodworkingState as Record<string, unknown>);
  }
}

/**
 * Acceleration-aware CNC cycle-time estimator using junction cornering cosine slowing
 * and trapezoidal acceleration/deceleration kinematics (`accelMmSec2`, default 450 mm/s²).
 * Fixes the 2-3x underestimate of naive `distance / feedrate` on dense 3D relief & adaptive paths.
 */
export function estimateRealisticMotionTimes(
  pts: PreviewPoint[],
  xyFeedMmMin: number,
  plungeFeedMmMin: number,
  rapidMmMin = 4500,
  accelMmSec2 = 450
): { cutDistMm: number; rapidDistMm: number; cutTimeSec: number; rapidTimeSec: number; zMinMm: number; zMaxMm: number } {
  let cutDistMm = 0;
  let rapidDistMm = 0;
  let cutTimeSec = 0;
  let rapidTimeSec = 0;
  let zMinMm = Infinity;
  let zMaxMm = -Infinity;

  const vXyMax = Math.max(2, xyFeedMmMin / 60); // mm/s
  const vPlungeMax = Math.max(1, (plungeFeedMmMin || xyFeedMmMin * 0.35) / 60); // mm/s
  const vRapidMax = Math.max(10, rapidMmMin / 60); // mm/s
  const accel = Math.max(50, accelMmSec2);

  let prevDx = 0;
  let prevDy = 0;
  let prevDz = 0;
  let prevLen = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.z < zMinMm) zMinMm = p.z;
    if (p.z > zMaxMm) zMaxMm = p.z;
    if (i === 0) continue;

    const prev = pts[i - 1];
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    const dz = p.z - prev.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) continue;

    if (p.rapid) {
      rapidDistMm += d;
      // Rapids decelerate to 0 at endpoints
      const dAccel = (vRapidMax * vRapidMax) / accel;
      if (d >= dAccel) {
        rapidTimeSec += d / vRapidMax + vRapidMax / accel;
      } else {
        rapidTimeSec += 2 * Math.sqrt(d / accel);
      }
      prevLen = 0;
      continue;
    }

    cutDistMm += d;
    const horiz = Math.hypot(dx, dy);
    const isPlunge = horiz < 0.05 && dz < -0.01;
    const isSteepZ = !isPlunge && dz < -0.05 && Math.abs(dz) > horiz;
    const vNominal = isPlunge
      ? vPlungeMax
      : isSteepZ
      ? Math.min(vXyMax, Math.hypot(horiz, dz) / Math.max(1e-4, horiz / vXyMax + Math.abs(dz) / vPlungeMax))
      : vXyMax;

    // Junction cornering factor from turn angle with previous cutting segment
    let cornerFactor = 0.25;
    if (prevLen > 1e-6) {
      const cosTheta = (dx * prevDx + dy * prevDy + dz * prevDz) / (d * prevLen);
      // Smooth continuous tangents (cosTheta -> 1) keep ~100% cruise speed; 90° turns slow down; reversals stop
      cornerFactor = Math.max(0.05, Math.min(1.0, (1 + cosTheta) * 0.5));
    }
    const vEntryExit = vNominal * cornerFactor;
    const dv = Math.max(0, vNominal - vEntryExit);
    const tRamp = dv / accel;
    const dRamp = ((vNominal + vEntryExit) * 0.5) * tRamp * 2;

    if (d >= dRamp) {
      cutTimeSec += 2 * tRamp + (d - dRamp) / vNominal;
    } else {
      const vPeak = Math.sqrt(vEntryExit * vEntryExit + accel * d);
      cutTimeSec += (2 * (vPeak - vEntryExit)) / accel;
    }

    prevDx = dx;
    prevDy = dy;
    prevDz = dz;
    prevLen = d;
  }

  return {
    cutDistMm,
    rapidDistMm,
    cutTimeSec,
    rapidTimeSec,
    zMinMm: Number.isFinite(zMinMm) ? zMinMm : 0,
    zMaxMm: Number.isFinite(zMaxMm) ? zMaxMm : 0,
  };
}
