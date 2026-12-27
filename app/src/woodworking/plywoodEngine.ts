import { SolidModelNode } from "../solidCsg";
import { VectorRole, VectorShape } from "../vectorSketch";
import {
  DogboneStyle,
  NestedPartPlacement,
  SheetNestingResult,
  WoodworkingOperationSpec,
  WoodworkingSendPayload,
} from "./woodworkingTypes";

export type PlywoodBuilderKind =
  | "fingerBox"
  | "cabinet"
  | "drawerBox"
  | "shakerDoor"
  | "frenchCleat"
  | "tambourDoor"
  | "slottedFurniture"
  | "waffleSlicer"
  | "vFoldBox"
  | "kerfBend"
  | "toleranceComb";

export type PlywoodGrainAxis = "X" | "Y";

export interface PlywoodPartFeature {
  name: string;
  role: VectorRole;
  depthMm: number;
  kind: "polyline" | "circle" | "text" | "rect";
  /** Coordinates in local part space (0..widthMm, 0..heightMm) */
  points?: [number, number][];
  cx?: number;
  cy?: number;
  diamMm?: number;
  wMm?: number;
  hMm?: number;
  text?: string;
  /** Render recessed feature on the opposite (-Z) local face in 3D preview (e.g. Shaker Door back-side Euro hinges) */
  backFace?: boolean;
}

export interface PlywoodPart3DPose {
  /** Center of the extruded part in 3D assembly coordinates (mm) */
  posMm: [number, number, number];
  /** Euler XYZ rotation in degrees mapping local XY part (Z = thickness) into 3D space */
  rotDeg: [number, number, number];
  /** Extrusion thickness along local Z (mm) */
  thicknessMm: number;
  /** Wood tint hex */
  colorHex: string;
  /** Optional unit explode vector when Explode slider moves 0 -> 1 */
  explodeDir?: [number, number, number];
}

export interface PlywoodPart {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  /** Closed CCW outer contour in local part coordinates (0..widthMm, 0..heightMm) */
  outerRing: [number, number][];
  features: PlywoodPartFeature[];
  /** Exact 3D assembled pose for the real extruded WebGL preview */
  assembly3d?: PlywoodPart3DPose;
}

export interface PlywoodConfig {
  builder: PlywoodBuilderKind;
  sheetWidthMm: number;
  sheetDepthMm: number;
  thicknessMm: number;
  toleranceMm: number;
  bitDiamMm: number;
  dogboneStyle: DogboneStyle;
  grainAxis: PlywoodGrainAxis;
  grainLocked: boolean;
  partSpacingMm: number;
  sheetMarginMm: number;
  engraveLabels: boolean;
  // Shared box / cabinet / furniture dimensions
  boxWidthMm: number;
  boxDepthMm: number;
  boxHeightMm: number;
  fingerCount: number;
  includeLid: boolean;
  dividerCount: number;
  // Cabinet specific
  shelfCount: number;
  dadoDepthMm: number;
  includeBackPanel: boolean;
  includeShelfPins32mm: boolean;
  toeKickHeightMm: number;
  // Slotted furniture preset
  furniturePreset: "stool" | "laptopStand" | "organizer";
  // Waffle slicer
  waffleRibsX: number;
  waffleRibsY: number;
  // V-Fold mitre box
  vFoldSkinMm: number;
  // Kerf bend / living hinge
  kerfPattern: "vGrooveBend" | "flatGrooveBend" | "straight" | "wave" | "honeycomb";
  kerfBendZoneMm: number;
  kerfBendRadiusMm: number;
  kerfBendAngleDeg: number;
  kerfSkinMm: number;
  kerfVBitAngleDeg: 15 | 20 | 30 | 45 | 60 | 90;
  kerfAutoCalc: boolean;
  kerfSlitPitchMm: number;
  kerfBridgeMm: number;
  // Drawer Box specific
  drawerJoint: "rabbet" | "finger";
  drawerBottomThickMm: number;
  drawerUndermountNotches: boolean;
  drawerPullSpacingMm: number;
  // Shaker Door & 35mm Euro-Hinge specific
  shakerStileWidthMm: number;
  shakerPanelDepthMm: number;
  shakerEuroHinges: boolean;
  shakerHingeSide: "left" | "right";
  shakerPullSpacingMm: number;
  // French Cleat Wall & Tool Rack specific
  cleatRackPreset: "drillHolster" | "clampRack" | "shopShelf";
  cleatSlotCount: number;
  // Tambour / Roll-Top Door specific
  tambourSlatWidthMm: number;
  tambourSlatCount: number;
  tambourTrackRadiusMm: number;
}

export const DEFAULT_PLYWOOD_CONFIG: PlywoodConfig = {
  builder: "fingerBox",
  sheetWidthMm: 600,
  sheetDepthMm: 600,
  thicknessMm: 12.0,
  toleranceMm: 0.15,
  bitDiamMm: 6.35,
  dogboneStyle: "dogbone",
  grainAxis: "X",
  grainLocked: true,
  partSpacingMm: 12,
  sheetMarginMm: 12,
  engraveLabels: true,
  boxWidthMm: 220,
  boxDepthMm: 160,
  boxHeightMm: 120,
  fingerCount: 5,
  includeLid: false,
  dividerCount: 0,
  shelfCount: 2,
  dadoDepthMm: 5.0,
  includeBackPanel: true,
  includeShelfPins32mm: true,
  toeKickHeightMm: 60,
  furniturePreset: "stool",
  waffleRibsX: 4,
  waffleRibsY: 3,
  vFoldSkinMm: 0.4,
  kerfPattern: "vGrooveBend",
  kerfBendZoneMm: 140,
  kerfBendRadiusMm: 90,
  kerfBendAngleDeg: 90,
  kerfSkinMm: 1.5,
  kerfVBitAngleDeg: 30,
  kerfAutoCalc: true,
  kerfSlitPitchMm: 8,
  kerfBridgeMm: 8,
  drawerJoint: "rabbet",
  drawerBottomThickMm: 6,
  drawerUndermountNotches: true,
  drawerPullSpacingMm: 128,
  shakerStileWidthMm: 58,
  shakerPanelDepthMm: 6.5,
  shakerEuroHinges: true,
  shakerHingeSide: "left",
  shakerPullSpacingMm: 128,
  cleatRackPreset: "drillHolster",
  cleatSlotCount: 4,
  tambourSlatWidthMm: 18,
  tambourSlatCount: 14,
  tambourTrackRadiusMm: 65,
};

export interface KerfBend3DMeta {
  W: number;
  H: number;
  t: number;
  skinMm: number;
  grooveDepthMm: number;
  bendAngleDeg: number;
  bendRadiusMm: number;
  mode: "vGrooveBend" | "flatGrooveBend" | "through";
  vBitAngleDeg: number;
  bitDiamMm: number;
  grooveXs: number[];
}

export interface PlywoodBuildOutput {
  parts: PlywoodPart[];
  solids3d: SolidModelNode[];
  warnings: string[];
  cutListSummary: string;
  kerfBend3dMeta?: KerfBend3DMeta;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function signedArea(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

/**
 * Inject CNC Dogbone (45 deg diagonal) or T-Bone (wall-aligned hidden) corner reliefs
 * at concave internal corners of a closed CCW polygon ring so a round endmill clears
 * sharp mating corners cleanly.
 */
export function applyCornerReliefsToRing(
  ring: [number, number][],
  style: DogboneStyle,
  bitDiamMm: number
): [number, number][] {
  if (style === "none" || bitDiamMm <= 0.1 || ring.length < 4) return ring;
  // Strip duplicate closing vertex if present
  const pts: [number, number][] =
    Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 1e-4
      ? ring.slice(0, ring.length - 1)
      : ring.slice();
  if (pts.length < 4) return ring;

  // Ensure CCW winding so concave (internal) corners satisfy cross < 0
  const isCCW = signedArea(pts) >= 0;
  const work = isCCW ? pts : pts.slice().reverse();
  const r = bitDiamMm * 0.5 + 0.08;
  const out: [number, number][] = [];
  const n = work.length;

  for (let i = 0; i < n; i++) {
    const prev = work[(i - 1 + n) % n];
    const cur = work[i];
    const next = work[(i + 1) % n];

    const v1x = cur[0] - prev[0];
    const v1y = cur[1] - prev[1];
    const l1 = Math.hypot(v1x, v1y);
    const v2x = next[0] - cur[0];
    const v2y = next[1] - cur[1];
    const l2 = Math.hypot(v2x, v2y);

    if (l1 < 0.5 || l2 < 0.5) {
      out.push(cur);
      continue;
    }

    const u1x = v1x / l1;
    const u1y = v1y / l1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;
    const cross = u1x * u2y - u1y * u2x;
    const dot = u1x * u2x + u1y * u2y;

    // Concave ~90-deg corner on CCW outer boundary has cross < -0.5 and |dot| < 0.5
    if (cross < -0.5 && Math.abs(dot) < 0.5) {
      if (style === "dogbone") {
        // Bisector pointing into material (away from concave open void)
        const bx = u1x - u2x;
        const by = u1y - u2y;
        const bLen = Math.max(1e-6, Math.hypot(bx, by));
        const dx = bx / bLen;
        const dy = by / bLen;
        // Clamp relief radius so adjacent short edges never overlap or self-intersect
        const maxR = Math.min(l1, l2) * 0.38;
        const effR = Math.min(r, maxR);
        if (effR < 0.4) {
          out.push(cur);
          continue;
        }
        // Center C = cur + (effR / sqrt(2)) * d; circle of radius effR clears corner cur
        // and intersects incoming wall at P_in = cur - s*u1 and outgoing wall at P_out = cur + s*u2
        // where s = (sqrt(0.75) - 0.5) * effR (~0.366025 * effR), producing a strictly non-self-intersecting arc!
        const cDist = effR * Math.SQRT1_2;
        const sOff = (Math.sqrt(0.75) - 0.5) * effR;
        const cx = cur[0] + dx * cDist;
        const cy = cur[1] + dy * cDist;
        const inX = cur[0] - u1x * sOff;
        const inY = cur[1] - u1y * sOff;
        const outX = cur[0] + u2x * sOff;
        const outY = cur[1] + u2y * sOff;
        const angIn = Math.atan2(inY - cy, inX - cx);
        const angOut = Math.atan2(outY - cy, outX - cx);
        // Sweep CLOCKWISE (negative delta) around C through the wood side (d direction)
        let dTheta = angOut - angIn;
        while (dTheta >= 0) dTheta -= Math.PI * 2;
        const segs = 6;
        for (let s = 0; s <= segs; s++) {
          const ang = angIn + (s / segs) * dTheta;
          out.push([round2(cx + Math.cos(ang) * effR), round2(cy + Math.sin(ang) * effR)]);
        }
      } else if (style === "tbone") {
        // Align overcut along the longer adjacent edge without self-touching vertex
        const alongPrev = l1 >= l2;
        const effR = Math.min(r, Math.min(l1, l2) * 0.36);
        const halfGap = Math.max(0.25, effR * 0.14);
        if (alongPrev) {
          // Overcut extends along +u1 past corner cur
          const ox = cur[0] + u1x * effR;
          const oy = cur[1] + u1y * effR;
          out.push([round2(cur[0] - u1x * halfGap), round2(cur[1] - u1y * halfGap)]);
          out.push([round2(ox), round2(oy)]);
          out.push([round2(ox + u2x * halfGap), round2(oy + u2y * halfGap)]);
          out.push([round2(cur[0] + u2x * halfGap), round2(cur[1] + u2y * halfGap)]);
        } else {
          // Overcut extends along -u2 past corner cur
          const ox = cur[0] - u2x * effR;
          const oy = cur[1] - u2y * effR;
          out.push([round2(cur[0] - u1x * halfGap), round2(cur[1] - u1y * halfGap)]);
          out.push([round2(ox - u1x * halfGap), round2(oy - u1y * halfGap)]);
          out.push([round2(ox), round2(oy)]);
          out.push([round2(cur[0] + u2x * halfGap), round2(cur[1] + u2y * halfGap)]);
        }
      } else {
        out.push(cur);
      }
    } else {
      out.push(cur);
    }
  }

  return isCCW ? out : out.reverse();
}

/** Build a finger-jointed edge between (x0,y0) and (x1,y1). */
function buildFingerEdge(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fingers: number,
  depthMm: number,
  tabsStartOut: boolean,
  toleranceMm: number
): [number, number][] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1 || fingers < 1 || depthMm <= 0) return [[round2(x0), round2(y0)]];
  const ux = dx / len;
  const uy = dy / len;
  // Outward normal for CCW polygon edge (right-hand normal)
  const nx = uy;
  const ny = -ux;
  const segCount = Math.max(3, fingers % 2 === 0 ? fingers + 1 : fingers);
  const segLen = len / segCount;
  const halfTol = toleranceMm * 0.5;
  const pts: [number, number][] = [];

  for (let i = 0; i < segCount; i++) {
    const isOut = tabsStartOut ? i % 2 === 0 : i % 2 === 1;
    const t0 = i * segLen;
    const t1 = (i + 1) * segLen;
    const a0 = i === 0 ? 0 : isOut ? t0 + halfTol : t0 - halfTol;
    const a1 = i === segCount - 1 ? len : isOut ? t1 - halfTol : t1 + halfTol;
    const off = isOut ? depthMm : 0;
    pts.push([round2(x0 + ux * a0 + nx * off), round2(y0 + uy * a0 + ny * off)]);
    pts.push([round2(x0 + ux * a1 + nx * off), round2(y0 + uy * a1 + ny * off)]);
  }
  return pts;
}

function makeFingerPanelRing(
  innerW: number,
  innerH: number,
  t: number,
  fingersX: number,
  fingersY: number,
  edgeTabs: { bottom: "out" | "in" | "flat"; right: "out" | "in" | "flat"; top: "out" | "in" | "flat"; left: "out" | "in" | "flat" },
  tol: number,
  dogbone: DogboneStyle,
  bitDiam: number
): { ring: [number, number][]; w: number; h: number } {
  const padL = edgeTabs.left === "out" ? t : 0;
  const padB = edgeTabs.bottom === "out" ? t : 0;
  const padR = edgeTabs.right === "out" ? t : 0;
  const padT = edgeTabs.top === "out" ? t : 0;

  const x0 = padL;
  const y0 = padB;
  const x1 = padL + innerW;
  const y1 = padB + innerH;

  const raw: [number, number][] = [];
  const pushEdge = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cnt: number,
    mode: "out" | "in" | "flat"
  ) => {
    if (mode === "flat") {
      raw.push([round2(ax), round2(ay)]);
    } else {
      raw.push(...buildFingerEdge(ax, ay, bx, by, cnt, t, mode === "out", tol));
    }
  };

  pushEdge(x0, y0, x1, y0, fingersX, edgeTabs.bottom);
  pushEdge(x1, y0, x1, y1, fingersY, edgeTabs.right);
  pushEdge(x1, y1, x0, y1, fingersX, edgeTabs.top);
  pushEdge(x0, y1, x0, y0, fingersY, edgeTabs.left);

  // Deduplicate adjacent identical points
  const clean: [number, number][] = [];
  for (const p of raw) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05) {
      clean.push(p);
    }
  }
  const relieved = applyCornerReliefsToRing(clean, dogbone, bitDiam);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, py] of relieved) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  if (!Number.isFinite(minX)) {
    return { ring: relieved, w: round2(innerW + padL + padR), h: round2(innerH + padB + padT) };
  }
  const normalized: [number, number][] = relieved.map(([px, py]) => [round2(px - minX), round2(py - minY)]);
  return {
    ring: normalized,
    w: round2(maxX - minX),
    h: round2(maxY - minY),
  };
}

function makeRectRing(w: number, h: number): [number, number][] {
  return [
    [0, 0],
    [round2(w), 0],
    [round2(w), round2(h)],
    [0, round2(h)],
  ];
}

function makeSlottedRectRing(
  w: number,
  h: number,
  slots: Array<{ side: "top" | "bottom"; posX: number; slotW: number; slotD: number }>,
  dogbone: DogboneStyle,
  bitDiam: number
): [number, number][] {
  const bottomSlots = slots.filter((s) => s.side === "bottom").sort((a, b) => a.posX - b.posX);
  const topSlots = slots.filter((s) => s.side === "top").sort((a, b) => b.posX - a.posX);
  const pts: [number, number][] = [[0, 0]];
  for (const s of bottomSlots) {
    const xL = Math.max(2, s.posX - s.slotW * 0.5);
    const xR = Math.min(w - 2, s.posX + s.slotW * 0.5);
    pts.push([round2(xL), 0], [round2(xL), round2(s.slotD)], [round2(xR), round2(s.slotD)], [round2(xR), 0]);
  }
  pts.push([round2(w), 0], [round2(w), round2(h)]);
  for (const s of topSlots) {
    const xR = Math.min(w - 2, s.posX + s.slotW * 0.5);
    const xL = Math.max(2, s.posX - s.slotW * 0.5);
    pts.push([round2(xR), round2(h)], [round2(xR), round2(h - s.slotD)], [round2(xL), round2(h - s.slotD)], [round2(xL), round2(h)]);
  }
  pts.push([0, round2(h)]);
  return applyCornerReliefsToRing(pts, dogbone, bitDiam);
}

/** Generate Finger-Joint / Tab-and-Slot Box & Drawer */
function buildFingerBox(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(2, cfg.thicknessMm);
  const W = Math.max(40, cfg.boxWidthMm);
  const D = Math.max(40, cfg.boxDepthMm);
  const H = Math.max(30, cfg.boxHeightMm);
  const innerW = Math.max(20, W - 2 * t);
  const innerD = Math.max(20, D - 2 * t);
  const innerH = Math.max(15, H - (cfg.includeLid ? 2 * t : t));
  const fx = Math.max(3, cfg.fingerCount % 2 === 0 ? cfg.fingerCount + 1 : cfg.fingerCount);
  const fy = Math.max(3, Math.round((D / W) * fx) | 1);
  const fz = Math.max(3, Math.round((H / W) * fx) | 1);
  const topEdge = cfg.includeLid ? "out" : "flat";

  const parts: PlywoodPart[] = [];
  const bottom = makeFingerPanelRing(innerW, innerD, t, fx, fy, { bottom: "out", right: "out", top: "out", left: "out" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);
  parts.push({
    id: "box-bottom",
    label: "Bottom",
    widthMm: bottom.w,
    heightMm: bottom.h,
    outerRing: bottom.ring,
    features: [],
    assembly3d: { posMm: [0, 0, t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, -0.9] },
  });

  const front = makeFingerPanelRing(innerW, innerH, t, fx, fz, { bottom: "in", right: "out", top: topEdge, left: "out" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);
  parts.push({
    id: "box-front",
    label: "Front",
    widthMm: front.w,
    heightMm: front.h,
    outerRing: front.ring,
    features: [],
    assembly3d: { posMm: [0, -D * 0.5 + t * 0.5, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, -1, 0] },
  });
  parts.push({
    id: "box-back",
    label: "Back",
    widthMm: front.w,
    heightMm: front.h,
    outerRing: front.ring,
    features: [],
    assembly3d: { posMm: [0, D * 0.5 - t * 0.5, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, 1, 0] },
  });

  const side = makeFingerPanelRing(innerD, innerH, t, fy, fz, { bottom: "in", right: "in", top: topEdge === "out" ? "in" : "flat", left: "in" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);
  parts.push({
    id: "box-left",
    label: "Left Side",
    widthMm: side.w,
    heightMm: side.h,
    outerRing: side.ring,
    features: [],
    assembly3d: { posMm: [-W * 0.5 + t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [-1, 0, 0] },
  });
  parts.push({
    id: "box-right",
    label: "Right Side",
    widthMm: side.w,
    heightMm: side.h,
    outerRing: side.ring,
    features: [],
    assembly3d: { posMm: [W * 0.5 - t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [1, 0, 0] },
  });

  if (cfg.includeLid) {
    const lid = makeFingerPanelRing(innerW, innerD, t, fx, fy, { bottom: "in", right: "out", top: "in", left: "out" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);
    parts.push({
      id: "box-lid",
      label: "Top Lid",
      widthMm: lid.w,
      heightMm: lid.h,
      outerRing: lid.ring,
      features: [],
      assembly3d: { posMm: [0, 0, H - t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, 0, 1.1] },
    });
  }

  const divCount = Math.min(4, Math.max(0, cfg.dividerCount));
  for (let d = 0; d < divCount; d++) {
    const divRing = makeRectRing(innerD, innerH);
    const dx = -innerW * 0.5 + ((d + 1) / (divCount + 1)) * innerW;
    parts.push({
      id: `box-div-${d + 1}`,
      label: `Divider ${d + 1}`,
      widthMm: innerD,
      heightMm: innerH,
      outerRing: divRing,
      features: [],
      assembly3d: { posMm: [round2(dx), 0, t + innerH * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#e0be92", explodeDir: [0, 0, 0.7] },
    });
  }

  const solids3d: SolidModelNode[] = [
    { id: "ply3d-bottom", name: "Bottom", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: W, depthMm: D, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
    { id: "ply3d-front", name: "Front", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: -D * 0.5 + t * 0.5, zMm: H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
    { id: "ply3d-back", name: "Back", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: D * 0.5 - t * 0.5, zMm: H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
    { id: "ply3d-left", name: "Left Side", kind: "box", boolOp: "union", visible: true, xMm: -W * 0.5 + t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D - 2 * t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f" },
    { id: "ply3d-right", name: "Right Side", kind: "box", boolOp: "union", visible: true, xMm: W * 0.5 - t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D - 2 * t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f" },
  ];
  if (cfg.includeLid) {
    solids3d.push({ id: "ply3d-lid", name: "Lid", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: H - t * 0.5, widthMm: W, depthMm: D, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" });
  }

  const warnings: string[] = [];
  if (cfg.bitDiamMm > t * 0.9) {
    warnings.push(`Router bit (${cfg.bitDiamMm} mm) is close to plywood thickness (${t} mm); consider a smaller bit for cleaner finger joints.`);
  }
  return {
    parts,
    solids3d,
    warnings,
    cutListSummary: `${parts.length} panels · ${W}×${D}×${H} mm box · ${t} mm ply · ${fx} fingers`,
  };
}

/** Generate Cabinet Carcass / Bookshelf with Stopped Dados + 32mm Shelf Pin Arrays */
function buildCabinetCarcass(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(6, cfg.thicknessMm);
  const W = Math.max(140, cfg.boxWidthMm);
  const D = Math.max(100, cfg.boxDepthMm);
  const H = Math.max(120, cfg.boxHeightMm);
  const dadoD = Math.min(t * 0.55, Math.max(2, cfg.dadoDepthMm));
  const backT = Math.min(6, t * 0.5);
  const shelfW = round2(W - 2 * t + 2 * dadoD - cfg.toleranceMm);
  const shelfD = round2(D - (cfg.includeBackPanel ? backT + 2 : 0));
  const toeH = Math.min(H * 0.25, Math.max(0, cfg.toeKickHeightMm));

  const makeSidePanel = (id: string, label: string, mirrorX: boolean): PlywoodPart => {
    const mx = (x: number) => round2(mirrorX ? D - x : x);
    const features: PlywoodPartFeature[] = [];
    // Top & Bottom stopped dado pockets (stop cleanly before front edge & back rabbet)
    const dadoW = round2(t + cfg.toleranceMm);
    const dadoStartX = 6;
    const dadoEndX = cfg.includeBackPanel ? D - backT : D - 6;
    const dadoSpanW = round2(Math.max(12, dadoEndX - dadoStartX));
    const dadoCenterX = mx((dadoStartX + dadoEndX) * 0.5);

    const dadoYPositions = [round2(toeH + dadoW * 0.5), round2(H - dadoW * 0.5)];
    const clearBodyH = H - toeH - dadoW * 2;
    const maxFittingShelves = clearBodyH > dadoW + 24 ? Math.min(cfg.shelfCount, Math.floor(clearBodyH / (dadoW + 24))) : 0;
    for (let s = 1; s <= maxFittingShelves; s++) {
      const sy = toeH + dadoW + (clearBodyH * s) / (maxFittingShelves + 1);
      dadoYPositions.push(round2(sy));
    }
    dadoYPositions.forEach((yc, idx) => {
      features.push({
        name: `${label} Dado ${idx + 1}`,
        role: "carve",
        depthMm: dadoD,
        kind: "rect",
        cx: dadoCenterX,
        cy: round2(yc),
        wMm: dadoSpanW,
        hMm: dadoW,
      });
    });

    // Rear back-panel rabbet (flush from toeH to H, flush to back edge with zero overhang!)
    if (cfg.includeBackPanel) {
      features.push({
        name: `${label} Back Rabbet`,
        role: "carve",
        depthMm: dadoD,
        kind: "rect",
        cx: mx(D - backT * 0.5),
        cy: round2((toeH + H) * 0.5),
        wMm: round2(backT),
        hMm: round2(H - toeH),
      });
    }

    // 32mm European System Shelf-Pin Holes (5mm diameter) — skip pins that overlap fixed dados
    if (cfg.includeShelfPins32mm) {
      const edgeInset = Math.min(37, D * 0.22);
      const backInset = (cfg.includeBackPanel ? backT : 0) + edgeInset;
      const pinXs = [mx(edgeInset), mx(D - backInset)];
      const startY = Math.max(toeH + dadoW + 24, 64);
      const endY = H - dadoW - 24;
      let pinIdx = 1;
      for (let py = startY; py <= endY; py += 32) {
        const hitsDado = dadoYPositions.some((yc) => Math.abs(py - yc) < dadoW * 0.5 + 8);
        if (hitsDado) continue;
        for (const px of pinXs) {
          features.push({
            name: `Pin ${pinIdx++}`,
            role: "carve",
            depthMm: Math.min(10, t * 0.65),
            kind: "circle",
            cx: round2(px),
            cy: round2(py),
            diamMm: 5.0,
          });
        }
      }
    }

    // Optional toe-kick cutout on front-bottom corner (mirrored cleanly on Right Side!)
    let ring = makeRectRing(D, H);
    if (toeH > 10) {
      const toeD = Math.min(60, D * 0.25);
      const rawPts: [number, number][] = mirrorX
        ? [
            [0, 0],
            [round2(D - toeD), 0],
            [round2(D - toeD), round2(toeH)],
            [round2(D), round2(toeH)],
            [round2(D), round2(H)],
            [0, round2(H)],
          ]
        : [
            [round2(toeD), 0],
            [round2(D), 0],
            [round2(D), round2(H)],
            [0, round2(H)],
            [0, round2(toeH)],
            [round2(toeD), round2(toeH)],
          ];
      ring = applyCornerReliefsToRing(rawPts, cfg.dogboneStyle, cfg.bitDiamMm);
    }

    return {
      id,
      label,
      widthMm: D,
      heightMm: H,
      outerRing: ring,
      features,
      assembly3d: {
        posMm: [mirrorX ? W * 0.5 - t * 0.5 : -W * 0.5 + t * 0.5, 0, H * 0.5],
        rotDeg: [90, 0, mirrorX ? -90 : 90],
        thicknessMm: t,
        colorHex: "#c99660",
        explodeDir: [mirrorX ? 1 : -1, 0, 0],
      },
    };
  };

  const shelfYShift = cfg.includeBackPanel ? -backT * 0.5 : 0;
  const parts: PlywoodPart[] = [
    makeSidePanel("cab-left", "Left Side", false),
    makeSidePanel("cab-right", "Right Side", true),
    {
      id: "cab-top",
      label: "Top Panel",
      widthMm: shelfW,
      heightMm: shelfD,
      outerRing: makeRectRing(shelfW, shelfD),
      features: [],
      assembly3d: { posMm: [0, shelfYShift, H - t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, 1] },
    },
    {
      id: "cab-bottom",
      label: "Bottom Panel",
      widthMm: shelfW,
      heightMm: shelfD,
      outerRing: makeRectRing(shelfW, shelfD),
      features: [],
      assembly3d: { posMm: [0, shelfYShift, toeH + t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, -0.7] },
    },
  ];
  const dadoWRef = t + cfg.toleranceMm;
  const clearBodyHRef = H - toeH - dadoWRef * 2;
  const actualShelves = clearBodyHRef > dadoWRef + 24 ? Math.min(cfg.shelfCount, Math.floor(clearBodyHRef / (dadoWRef + 24))) : 0;
  for (let s = 1; s <= actualShelves; s++) {
    const sy = toeH + dadoWRef + (clearBodyHRef * s) / (actualShelves + 1);
    parts.push({
      id: `cab-shelf-${s}`,
      label: `Shelf ${s}`,
      widthMm: shelfW,
      heightMm: shelfD,
      outerRing: makeRectRing(shelfW, shelfD),
      features: [],
      assembly3d: { posMm: [0, shelfYShift, round2(sy)], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, -0.85, 0] },
    });
  }
  if (cfg.includeBackPanel) {
    const bw = round2(W - 2 * (t - dadoD) - 1);
    const bh = round2(Math.max(40, H - toeH - 2 * (t - dadoD) - 1));
    parts.push({
      id: "cab-back",
      label: "Back Panel",
      widthMm: bw,
      heightMm: bh,
      outerRing: makeRectRing(bw, bh),
      features: [],
      assembly3d: { posMm: [0, D * 0.5 - backT * 0.5, (toeH + H) * 0.5], rotDeg: [90, 0, 0], thicknessMm: backT, colorHex: "#b8844f", explodeDir: [0, 1, 0] },
    });
  }

  const solids3d: SolidModelNode[] = [
    { id: "cab3d-l", name: "Left Side", kind: "box", boolOp: "union", visible: true, xMm: -W * 0.5 + t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
    { id: "cab3d-r", name: "Right Side", kind: "box", boolOp: "union", visible: true, xMm: W * 0.5 - t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
    { id: "cab3d-top", name: "Top", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: H - t * 0.5, widthMm: W - 2 * t, depthMm: shelfD, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
    { id: "cab3d-bot", name: "Bottom", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: toeH + t * 0.5, widthMm: W - 2 * t, depthMm: shelfD, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
  ];
  for (let s = 1; s <= actualShelves; s++) {
    const sy = toeH + dadoWRef + (clearBodyHRef * s) / (actualShelves + 1);
    solids3d.push({ id: `cab3d-s-${s}`, name: `Shelf ${s}`, kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: sy, widthMm: W - 2 * t, depthMm: shelfD, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" });
  }
  if (cfg.includeBackPanel) {
    solids3d.push({
      id: "cab3d-back",
      name: "Back Panel",
      kind: "box",
      boolOp: "union",
      visible: true,
      xMm: 0,
      yMm: D * 0.5 - backT * 0.5,
      zMm: (toeH + H) * 0.5,
      widthMm: W - 2 * (t - dadoD),
      depthMm: backT,
      heightMm: H - toeH,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
      bevelMm: 0,
      colorHex: "#b8844f",
    });
  }

  const warnings: string[] = [];
  if (actualShelves < cfg.shelfCount) {
    warnings.push(`Cabinet height (${H} mm) fits ${actualShelves} fixed shelf(s) cleanly with ${t} mm plywood. Increase Height H for more shelves.`);
  }

  return {
    parts,
    solids3d,
    warnings,
    cutListSummary: `${parts.length} cabinet panels · ${W}×${D}×${H} mm · ${actualShelves} shelves · ${dadoD} mm dados${cfg.includeShelfPins32mm ? " · 32mm pins" : ""}`,
  };
}

/** Generate Slotted / Interlocking Flat-Pack Furniture (Stool, Laptop Stand, Desk Organizer) */
function buildSlottedFurniture(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(4, cfg.thicknessMm);
  const slotW = round2(t + cfg.toleranceMm);
  const W = Math.max(120, cfg.boxWidthMm);
  const D = Math.max(120, cfg.boxDepthMm);
  const H = Math.max(80, cfg.boxHeightMm);
  const parts: PlywoodPart[] = [];
  const solids3d: SolidModelNode[] = [];

  if (cfg.furniturePreset === "stool") {
    const legW = Math.min(W, D);
    const legA = makeSlottedRectRing(legW, H, [{ side: "top", posX: legW * 0.5, slotW, slotD: H * 0.5 }], cfg.dogboneStyle, cfg.bitDiamMm);
    const legB = makeSlottedRectRing(legW, H, [{ side: "bottom", posX: legW * 0.5, slotW, slotD: H * 0.5 }], cfg.dogboneStyle, cfg.bitDiamMm);
    // Circular seat approximated as 36-gon
    const seatR = legW * 0.55;
    const seatRing: [number, number][] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      seatRing.push([round2(seatR + Math.cos(a) * seatR), round2(seatR + Math.sin(a) * seatR)]);
    }
    parts.push(
      {
        id: "stool-leg-a",
        label: "Cross Leg A",
        widthMm: legW,
        heightMm: H,
        outerRing: legA,
        features: [],
        assembly3d: { posMm: [0, 0, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, -0.7, -0.35] },
      },
      {
        id: "stool-leg-b",
        label: "Cross Leg B",
        widthMm: legW,
        heightMm: H,
        outerRing: legB,
        features: [],
        assembly3d: { posMm: [0, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [0.7, 0, 0.45] },
      },
      {
        id: "stool-seat",
        label: "Round Seat",
        widthMm: round2(seatR * 2),
        heightMm: round2(seatR * 2),
        outerRing: seatRing,
        features: [
          { name: "Finger Handle", role: "cutout", depthMm: t, kind: "circle", cx: round2(seatR), cy: round2(seatR), diamMm: 28 },
        ],
        assembly3d: { posMm: [0, 0, H + t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, 0, 1.1] },
      }
    );
    solids3d.push(
      { id: "st3d-a", name: "Leg A", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: H * 0.5, widthMm: legW, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
      { id: "st3d-b", name: "Leg B", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: legW, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f" },
      { id: "st3d-seat", name: "Seat", kind: "cylinder", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: H + t * 0.5, widthMm: seatR * 2, depthMm: seatR * 2, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 2, colorHex: "#deb887" }
    );
  } else if (cfg.furniturePreset === "laptopStand") {
    // Two angled cheek sides with front retention lip (clean non-self-intersecting CCW silhouette)
    const lipW = Math.min(D * 0.14, Math.max(12, t * 1.2));
    const cheekPts: [number, number][] = [
      [0, 0],
      [round2(D), 0],
      [round2(D), round2(H)],
      [round2(D * 0.86), round2(H)],
      [round2(lipW), round2(H * 0.34)],
      [round2(lipW), round2(H * 0.46)],
      [0, round2(H * 0.46)],
    ];
    const cheekRing = applyCornerReliefsToRing(cheekPts, cfg.dogboneStyle, cfg.bitDiamMm);
    const braceRing = makeSlottedRectRing(
      W,
      Math.max(36, H * 0.45),
      [
        { side: "bottom", posX: W * 0.18, slotW, slotD: Math.max(16, H * 0.22) },
        { side: "bottom", posX: W * 0.82, slotW, slotD: Math.max(16, H * 0.22) },
      ],
      cfg.dogboneStyle,
      cfg.bitDiamMm
    );
    const braceH = Math.max(36, H * 0.45);
    parts.push(
      {
        id: "stand-left",
        label: "Left Cheek",
        widthMm: D,
        heightMm: H,
        outerRing: cheekRing,
        features: [],
        assembly3d: { posMm: [-W * 0.32, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#c99660", explodeDir: [-1, 0, 0] },
      },
      {
        id: "stand-right",
        label: "Right Cheek",
        widthMm: D,
        heightMm: H,
        outerRing: cheekRing,
        features: [],
        assembly3d: { posMm: [W * 0.32, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#c99660", explodeDir: [1, 0, 0] },
      },
      {
        id: "stand-brace-1",
        label: "Front Cross Brace",
        widthMm: W,
        heightMm: braceH,
        outerRing: braceRing,
        features: [],
        assembly3d: { posMm: [0, -D * 0.22, braceH * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, -0.8, 0.5] },
      },
      {
        id: "stand-brace-2",
        label: "Rear Cross Brace",
        widthMm: W,
        heightMm: braceH,
        outerRing: braceRing,
        features: [],
        assembly3d: { posMm: [0, D * 0.25, braceH * 0.5 + H * 0.16], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, 0.8, 0.5] },
      }
    );
    solids3d.push(
      { id: "ls3d-l", name: "Left Cheek", kind: "box", boolOp: "union", visible: true, xMm: -W * 0.32, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
      { id: "ls3d-r", name: "Right Cheek", kind: "box", boolOp: "union", visible: true, xMm: W * 0.32, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
      { id: "ls3d-b1", name: "Cross Brace 1", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: -D * 0.25, zMm: H * 0.3, widthMm: W, depthMm: t, heightMm: H * 0.45, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" },
      { id: "ls3d-b2", name: "Cross Brace 2", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: D * 0.25, zMm: H * 0.45, widthMm: W, depthMm: t, heightMm: H * 0.45, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" }
    );
  } else {
    // Desk Organizer Grid (2x2 interlocking dividers + tray base)
    const wallX = makeSlottedRectRing(
      W,
      H,
      [
        { side: "top", posX: W * 0.33, slotW, slotD: H * 0.5 },
        { side: "top", posX: W * 0.67, slotW, slotD: H * 0.5 },
      ],
      cfg.dogboneStyle,
      cfg.bitDiamMm
    );
    const wallY = makeSlottedRectRing(
      D,
      H,
      [
        { side: "bottom", posX: D * 0.33, slotW, slotD: H * 0.5 },
        { side: "bottom", posX: D * 0.67, slotW, slotD: H * 0.5 },
      ],
      cfg.dogboneStyle,
      cfg.bitDiamMm
    );
    parts.push(
      {
        id: "org-base",
        label: "Tray Base",
        widthMm: W + 10,
        heightMm: D + 10,
        outerRing: makeRectRing(W + 10, D + 10),
        features: [],
        assembly3d: { posMm: [0, 0, t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, -0.9] },
      },
      {
        id: "org-x1",
        label: "X-Divider 1",
        widthMm: W,
        heightMm: H,
        outerRing: wallX,
        features: [],
        assembly3d: { posMm: [0, -D * 0.17, t + H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, -0.7, 0.2] },
      },
      {
        id: "org-x2",
        label: "X-Divider 2",
        widthMm: W,
        heightMm: H,
        outerRing: wallX,
        features: [],
        assembly3d: { posMm: [0, D * 0.17, t + H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, 0.7, 0.2] },
      },
      {
        id: "org-y1",
        label: "Y-Divider 1",
        widthMm: D,
        heightMm: H,
        outerRing: wallY,
        features: [],
        assembly3d: { posMm: [-W * 0.17, 0, t + H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [-0.5, 0, 0.9] },
      },
      {
        id: "org-y2",
        label: "Y-Divider 2",
        widthMm: D,
        heightMm: H,
        outerRing: wallY,
        features: [],
        assembly3d: { posMm: [W * 0.17, 0, t + H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [0.5, 0, 0.9] },
      }
    );
    solids3d.push(
      { id: "org3d-base", name: "Base", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: W + 10, depthMm: D + 10, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
      { id: "org3d-x1", name: "X1", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: -D * 0.17, zMm: t + H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
      { id: "org3d-x2", name: "X2", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: D * 0.17, zMm: t + H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
      { id: "org3d-y1", name: "Y1", kind: "box", boolOp: "union", visible: true, xMm: -W * 0.17, yMm: 0, zMm: t + H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f" },
      { id: "org3d-y2", name: "Y2", kind: "box", boolOp: "union", visible: true, xMm: W * 0.17, yMm: 0, zMm: t + H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f" }
    );
  }

  return {
    parts,
    solids3d,
    warnings: [],
    cutListSummary: `${parts.length} slotted parts · ${slotW} mm mating slots · ${cfg.dogboneStyle} reliefs`,
  };
}

/** Generate 3D Waffle / Interlocking Ribbed Slices (FlatFab / Slicer style) */
function buildWaffleSlicer(cfg: PlywoodConfig, existingSolids: SolidModelNode[]): PlywoodBuildOutput {
  const t = Math.max(4, cfg.thicknessMm);
  const slotW = round2(t + cfg.toleranceMm);
  const nx = Math.max(2, Math.min(8, cfg.waffleRibsX));
  const ny = Math.max(2, Math.min(8, cfg.waffleRibsY));

  // Derive outer bounding volume from active 3D solids (or cfg box dims if empty)
  const visSolids = existingSolids.filter((m) => m.visible && !m.suppressed && m.boolOp !== "subtract");
  let W = Math.max(120, cfg.boxWidthMm);
  let D = Math.max(120, cfg.boxDepthMm);
  let H = Math.max(60, cfg.boxHeightMm);
  if (visSolids.length > 0) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxH = 0;
    for (const m of visSolids) {
      minX = Math.min(minX, m.xMm - m.widthMm * 0.5);
      maxX = Math.max(maxX, m.xMm + m.widthMm * 0.5);
      minY = Math.min(minY, m.yMm - m.depthMm * 0.5);
      maxY = Math.max(maxY, m.yMm + m.depthMm * 0.5);
      maxH = Math.max(maxH, m.heightMm);
    }
    if (maxX - minX > 30 && maxY - minY > 30 && maxH > 15) {
      W = round2(maxX - minX);
      D = round2(maxY - minY);
      H = round2(maxH);
    }
  }

  const xPositions = Array.from({ length: nx }, (_, i) => ((i + 1) / (nx + 1)) * W);
  const yPositions = Array.from({ length: ny }, (_, i) => ((i + 1) / (ny + 1)) * D);

  // Smooth organic dome height profile across (u,v) in [0,1]
  const profileH = (u: number, v: number) =>
    round2(H * (0.58 + 0.42 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)));

  const parts: PlywoodPart[] = [];
  const solids3d: SolidModelNode[] = [];

  // X-ribs run along X (length W), slotted from TOP at each xPosition? Wait: Y-ribs span X at each yPos, X-ribs span Y at each xPos!
  yPositions.forEach((ypos, yi) => {
    const v = ypos / D;
    const ribH = profileH(0.5, v);
    const slots = xPositions.map((xp) => ({ side: "top" as const, posX: xp, slotW, slotD: round2(ribH * 0.5) }));
    const ring = makeSlottedRectRing(W, ribH, slots, cfg.dogboneStyle, cfg.bitDiamMm);
    parts.push({
      id: `waffle-x-${yi + 1}`,
      label: `X${yi + 1}`,
      widthMm: W,
      heightMm: ribH,
      outerRing: ring,
      features: [],
      assembly3d: {
        posMm: [0, round2(ypos - D * 0.5), round2(ribH * 0.5)],
        rotDeg: [90, 0, 0],
        thicknessMm: t,
        colorHex: "#c99660",
        explodeDir: [0, (ypos - D * 0.5) / Math.max(1, D * 0.5), -0.25],
      },
    });
    solids3d.push({
      id: `waf3d-x-${yi + 1}`, name: `Rib X${yi + 1}`, kind: "box", boolOp: "union", visible: true,
      xMm: 0, yMm: round2(ypos - D * 0.5), zMm: round2(ribH * 0.5), widthMm: W, depthMm: t, heightMm: ribH,
      rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660",
    });
  });

  xPositions.forEach((xpos, xi) => {
    const u = xpos / W;
    const ribH = profileH(u, 0.5);
    const slots = yPositions.map((yp) => ({ side: "bottom" as const, posX: yp, slotW, slotD: round2(ribH * 0.5) }));
    const ring = makeSlottedRectRing(D, ribH, slots, cfg.dogboneStyle, cfg.bitDiamMm);
    parts.push({
      id: `waffle-y-${xi + 1}`,
      label: `Y${xi + 1}`,
      widthMm: D,
      heightMm: ribH,
      outerRing: ring,
      features: [],
      assembly3d: {
        posMm: [round2(xpos - W * 0.5), 0, round2(ribH * 0.5)],
        rotDeg: [90, 0, 90],
        thicknessMm: t,
        colorHex: "#b8844f",
        explodeDir: [(xpos - W * 0.5) / Math.max(1, W * 0.5), 0, 0.95],
      },
    });
    solids3d.push({
      id: `waf3d-y-${xi + 1}`, name: `Rib Y${xi + 1}`, kind: "box", boolOp: "union", visible: true,
      xMm: round2(xpos - W * 0.5), yMm: 0, zMm: round2(ribH * 0.5), widthMm: t, depthMm: D, heightMm: ribH,
      rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#b8844f",
    });
  });

  return {
    parts,
    solids3d,
    warnings: [],
    cutListSummary: `${nx + ny} interlocking waffle ribs (${ny} X-ribs × ${nx} Y-ribs) · ${slotW} mm cross-slots`,
  };
}

/** Generate 90° V-Groove Mitre-Fold Box (single grain-wrapped plywood/MDF blank) */
function buildVFoldBox(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(3, cfg.thicknessMm);
  const skin = Math.max(0.2, Math.min(1.5, cfg.vFoldSkinMm));
  const vDepth = round2(t - skin);
  const W = Math.max(50, cfg.boxWidthMm);
  const D = Math.max(50, cfg.boxDepthMm);
  const H = Math.max(30, cfg.boxHeightMm);
  const totalW = round2(W + 2 * H);
  const totalH = round2(D + 2 * H);

  // Cross-shaped flat blank that folds up 90 deg along 4 V-grooves
  const crossRing: [number, number][] = [
    [H, 0],
    [H + W, 0],
    [H + W, H],
    [totalW, H],
    [totalW, H + D],
    [H + W, H + D],
    [H + W, totalH],
    [H, totalH],
    [H, H + D],
    [0, H + D],
    [0, H],
    [H, H],
  ];

  const features: PlywoodPartFeature[] = [
    { name: "V-Fold Bottom", role: "vcarve", depthMm: vDepth, kind: "polyline", points: [[H, H], [H + W, H]] },
    { name: "V-Fold Top", role: "vcarve", depthMm: vDepth, kind: "polyline", points: [[H, H + D], [H + W, H + D]] },
    { name: "V-Fold Left", role: "vcarve", depthMm: vDepth, kind: "polyline", points: [[H, H], [H, H + D]] },
    { name: "V-Fold Right", role: "vcarve", depthMm: vDepth, kind: "polyline", points: [[H + W, H], [H + W, H + D]] },
  ];

  const solids3d: SolidModelNode[] = [
    { id: "vf3d-bot", name: "Base", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: W, depthMm: D, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" },
    { id: "vf3d-f", name: "Front Wall", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: -D * 0.5 + t * 0.5, zMm: H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
    { id: "vf3d-b", name: "Back Wall", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: D * 0.5 - t * 0.5, zMm: H * 0.5, widthMm: W, depthMm: t, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
    { id: "vf3d-l", name: "Left Wall", kind: "box", boolOp: "union", visible: true, xMm: -W * 0.5 + t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
    { id: "vf3d-r", name: "Right Wall", kind: "box", boolOp: "union", visible: true, xMm: W * 0.5 - t * 0.5, yMm: 0, zMm: H * 0.5, widthMm: t, depthMm: D, heightMm: H, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#c99660" },
  ];

  const warnings: string[] = [];
  if (t > 12.7) {
    warnings.push(`90° V-Bit cut depth (${vDepth} mm) requires a 90° V-bit with diameter ≥ ${round2(vDepth * 2)} mm.`);
  }
  return {
    parts: [{ id: "vfold-blank", label: "Mitre-Fold Blank", widthMm: totalW, heightMm: totalH, outerRing: crossRing, features }],
    solids3d,
    warnings,
    cutListSummary: `1 seamless V-fold blank (${totalW}×${totalH} mm) · 90° V-groove depth ${vDepth} mm (leaves ${skin} mm skin)`,
  };
}

/** Generate Kerf Bending (Back-Side V-Groove Bit, Back-Side Relief Grooves, or Through Living Hinge) */
function buildKerfBendPanel(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(2, cfg.thicknessMm);
  const W = Math.max(80, cfg.boxWidthMm);
  const H = Math.max(60, cfg.boxDepthMm);
  const bendAngleDeg = Math.max(15, Math.min(220, cfg.kerfBendAngleDeg));
  const bendRad = (bendAngleDeg * Math.PI) / 180;
  const targetR = Math.max(20, cfg.kerfBendRadiusMm);
  const skinMm = Math.max(0.5, Math.min(t * 0.45, cfg.kerfSkinMm));
  const grooveDepthMm = round2(Math.max(1, t - skinMm));
  const features: PlywoodPartFeature[] = [];
  const grooveXs: number[] = [];
  const warnings: string[] = [];

  if (cfg.kerfPattern === "vGrooveBend" || cfg.kerfPattern === "flatGrooveBend") {
    // Partial-depth back-side kerf-bending grooves leaving an intact seamless front veneer skin!
    const isV = cfg.kerfPattern === "vGrooveBend";
    const arcLen = targetR * bendRad;
    let grooveCount: number;
    let pitch: number;
    let topGrooveW: number;

    if (isV) {
      const halfPhi = ((cfg.kerfVBitAngleDeg * 0.5) * Math.PI) / 180;
      topGrooveW = round2(2 * grooveDepthMm * Math.tan(halfPhi));
      const anglePerGrooveDeg = cfg.kerfVBitAngleDeg;
      if (cfg.kerfAutoCalc) {
        grooveCount = Math.max(2, Math.round(bendAngleDeg / anglePerGrooveDeg));
        pitch = round2(Math.max(topGrooveW + 1.5, arcLen / grooveCount));
      } else {
        pitch = Math.max(topGrooveW + 1.0, cfg.kerfSlitPitchMm);
        const zone = Math.min(W - 24, Math.max(20, cfg.kerfBendZoneMm));
        grooveCount = Math.max(2, Math.floor(zone / pitch) + 1);
      }
    } else {
      topGrooveW = Math.max(2.0, cfg.bitDiamMm);
      const anglePerGrooveRad = 2 * Math.atan((topGrooveW * 0.5) / Math.max(1, grooveDepthMm));
      if (cfg.kerfAutoCalc) {
        grooveCount = Math.max(3, Math.ceil(bendRad / Math.max(0.02, anglePerGrooveRad)));
        pitch = round2(Math.max(topGrooveW + 1.8, arcLen / grooveCount));
      } else {
        pitch = Math.max(topGrooveW + 1.2, cfg.kerfSlitPitchMm);
        const zone = Math.min(W - 24, Math.max(20, cfg.kerfBendZoneMm));
        grooveCount = Math.max(2, Math.floor(zone / pitch) + 1);
      }
    }

    const totalZone = (grooveCount - 1) * pitch;
    const clampedZone = Math.min(W - 24, totalZone);
    const effPitch = grooveCount > 1 ? clampedZone / (grooveCount - 1) : 0;
    const xStart = (W - clampedZone) * 0.5;

    for (let i = 0; i < grooveCount; i++) {
      const x = round2(xStart + i * effPitch);
      grooveXs.push(x);
      features.push({
        name: isV ? `V-Kerf ${i + 1} (${cfg.kerfVBitAngleDeg}°)` : `Relief Kerf ${i + 1}`,
        role: isV ? "vcarve" : "carve",
        depthMm: grooveDepthMm,
        kind: "polyline",
        points: [[x, 0], [x, round2(H)]],
      });
    }

    if (totalZone > W - 24) {
      warnings.push(`Bend zone (${round2(totalZone)} mm) exceeds panel width (${W} mm) — increase Panel W to ≥ ${Math.ceil(totalZone + 40)} mm for full ${bendAngleDeg}° curve.`);
    }
    if (cfg.grainAxis === "X") {
      warnings.push("Grain Tip: Grooves run along Y — set Face Grain = Y so the intact front veneer bends cleanly without cracking.");
    }

    return {
      parts: [
        {
          id: "kerf-panel",
          label: isV ? `V-Groove Kerf Panel (${cfg.kerfVBitAngleDeg}°)` : "Relief Kerf Panel",
          widthMm: W,
          heightMm: H,
          outerRing: makeRectRing(W, H),
          features,
          assembly3d: { posMm: [0, 0, t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, 0] },
        },
      ],
      solids3d: [
        { id: "kerf3d-1", name: "Kerf Panel", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: W, depthMm: H, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
      ],
      warnings,
      cutListSummary: isV
        ? `${grooveCount}× back-side ${cfg.kerfVBitAngleDeg}° V-grooves (${grooveDepthMm} mm deep · ${skinMm} mm skin · ${round2(effPitch)} mm pitch) → ${bendAngleDeg}° @ R${targetR} mm`
        : `${grooveCount}× back-side relief kerfs (${grooveDepthMm} mm deep · ${skinMm} mm skin · ${round2(effPitch)} mm pitch) → ${bendAngleDeg}° @ R${targetR} mm`,
      kerfBend3dMeta: {
        W,
        H,
        t,
        skinMm,
        grooveDepthMm,
        bendAngleDeg,
        bendRadiusMm: targetR,
        mode: isV ? "vGrooveBend" : "flatGrooveBend",
        vBitAngleDeg: cfg.kerfVBitAngleDeg,
        bitDiamMm: topGrooveW,
        grooveXs,
      },
    };
  }

  // Through Living Hinge patterns (Straight / Wave / Honeycomb)
  const zoneW = Math.min(W - 20, Math.max(20, cfg.kerfBendZoneMm));
  const pitch = Math.max(cfg.bitDiamMm + 1.5, cfg.kerfSlitPitchMm);
  const bridge = Math.max(3, cfg.kerfBridgeMm);
  const xStart = (W - zoneW) * 0.5;
  const cols = Math.max(3, Math.floor(zoneW / pitch));

  for (let c = 0; c <= cols; c++) {
    const x = round2(xStart + c * pitch);
    grooveXs.push(x);
    const isEven = c % 2 === 0;
    if (cfg.kerfPattern === "straight") {
      if (isEven) {
        features.push({
          name: `Kerf ${c + 1}`,
          role: "cutout",
          depthMm: t,
          kind: "polyline",
          points: [[x, bridge], [x, round2(H - bridge)]],
        });
      } else {
        const mid = H * 0.5;
        features.push(
          { name: `Kerf ${c + 1}A`, role: "cutout", depthMm: t, kind: "polyline", points: [[x, 0], [x, round2(mid - bridge * 0.5)]] },
          { name: `Kerf ${c + 1}B`, role: "cutout", depthMm: t, kind: "polyline", points: [[x, round2(mid + bridge * 0.5)], [x, round2(H)]] }
        );
      }
    } else if (cfg.kerfPattern === "wave") {
      const wavePts: [number, number][] = [];
      const steps = 16;
      const y0 = isEven ? bridge : 0;
      const y1 = isEven ? H - bridge : H;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const y = y0 + (y1 - y0) * frac;
        const wx = x + Math.sin(frac * Math.PI * 4 + (isEven ? 0 : Math.PI)) * (pitch * 0.28);
        wavePts.push([round2(wx), round2(y)]);
      }
      features.push({ name: `Wave Kerf ${c + 1}`, role: "cutout", depthMm: t, kind: "polyline", points: wavePts });
    } else {
      const segLen = Math.max(12, H / 4 - bridge);
      const offset = isEven ? bridge * 0.5 : segLen * 0.5 + bridge;
      for (let y = offset; y + segLen < H - 2; y += segLen + bridge) {
        features.push({
          name: `Cell ${c}-${Math.round(y)}`,
          role: "cutout",
          depthMm: t,
          kind: "polyline",
          points: [[x, round2(y)], [x, round2(y + segLen)]],
        });
      }
    }
  }

  if (cfg.grainAxis === "X") {
    warnings.push("Grain Warning: Slits run along Y while plywood face-grain is set to X. Rotate panel or set Grain = Y so the face veneer bends without snapping!");
  }
  const bendArcLen = round2(bendRad * targetR);
  if (zoneW < bendArcLen * 0.8) {
    warnings.push(`For a ${bendAngleDeg}° bend at R=${targetR} mm, recommended flex zone width is ~${bendArcLen} mm (currently ${zoneW} mm).`);
  }

  return {
    parts: [
      {
        id: "kerf-panel",
        label: "Flex Kerf Panel",
        widthMm: W,
        heightMm: H,
        outerRing: makeRectRing(W, H),
        features,
        assembly3d: { posMm: [0, 0, t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, 0] },
      },
    ],
    solids3d: [
      { id: "kerf3d-1", name: "Flex Panel", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: W, depthMm: H, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#d6a874" },
    ],
    warnings,
    cutListSummary: `1 ${cfg.kerfPattern} living-hinge panel (${W}×${H} mm) · ${features.length} through slits · pitch ${pitch} mm`,
    kerfBend3dMeta: {
      W,
      H,
      t,
      skinMm: 0,
      grooveDepthMm: t,
      bendAngleDeg,
      bendRadiusMm: targetR,
      mode: "through",
      vBitAngleDeg: 0,
      bitDiamMm: cfg.bitDiamMm,
      grooveXs,
    },
  };
}

/** Generate Plywood Joint Fit Tolerance Test Comb ("Fit Gauge") */
function buildToleranceTestComb(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(3, cfg.thicknessMm);
  const deltas = [-0.1, 0.0, 0.1, 0.2, 0.3];
  const slotPitch = Math.max(24, t + 14);
  const combW = round2(deltas.length * slotPitch + 24);
  const combH = round2(Math.max(55, t * 3.2));
  const slotD = round2(Math.min(combH * 0.52, Math.max(16, t * 1.4)));

  const slots = deltas.map((d, i) => ({
    side: "top" as const,
    posX: round2(12 + slotPitch * (i + 0.5)),
    slotW: round2(t + d),
    slotD,
  }));

  const combRing = makeSlottedRectRing(combW, combH, slots, cfg.dogboneStyle, cfg.bitDiamMm);
  const features: PlywoodPartFeature[] = deltas.map((d, i) => ({
    name: `Label ${(t + d).toFixed(1)}`,
    role: "vcarve",
    depthMm: 0.8,
    kind: "text",
    cx: round2(12 + slotPitch * (i + 0.5)),
    cy: round2(combH * 0.22),
    text: `${(t + d).toFixed(1)}`,
    wMm: Math.min(20, slotPitch * 0.8),
    hMm: 7,
  }));

  // Small mating coupon tab to test inside each slot
  const tabW = 55;
  const tabH = 38;
  return {
    parts: [
      {
        id: "comb-gauge",
        label: "Fit Gauge Comb",
        widthMm: combW,
        heightMm: combH,
        outerRing: combRing,
        features,
        assembly3d: { posMm: [0, 0, t * 0.5], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, 0, -0.3] },
      },
      {
        id: "comb-coupon",
        label: "Test Coupon",
        widthMm: tabW,
        heightMm: tabH,
        outerRing: makeRectRing(tabW, tabH),
        features: [],
        assembly3d: {
          posMm: [0, round2(combH * 0.5 - slotD * 0.5), round2(tabH * 0.5 + t * 0.1)],
          rotDeg: [90, 0, 90],
          thicknessMm: t,
          colorHex: "#c99660",
          explodeDir: [0, 0, 1.15],
        },
      },
    ],
    solids3d: [
      { id: "comb3d-1", name: "Fit Gauge", kind: "box", boolOp: "union", visible: true, xMm: 0, yMm: 0, zMm: t * 0.5, widthMm: combW, depthMm: combH, heightMm: t, rotXDeg: 0, rotYDeg: 0, rotZDeg: 0, bevelMm: 0, colorHex: "#deb887" },
    ],
    warnings: [],
    cutListSummary: `5-slot tolerance comb (${(t - 0.1).toFixed(1)}..${(t + 0.3).toFixed(1)} mm) + mating coupon`,
  };
}

/** Generate CNC Drawer Box with Bottom Groove Dado, Blum Undermount Slide Notches & Pull Holes */
function buildDrawerBox(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(8, cfg.thicknessMm);
  const W = Math.max(140, cfg.boxWidthMm);
  const D = Math.max(140, cfg.boxDepthMm);
  const H = Math.max(70, cfg.boxHeightMm);
  const botT = Math.min(t * 0.55, Math.max(4, cfg.drawerBottomThickMm));
  const dadoD = round2(Math.min(t * 0.5, 5.5));
  const grooveW = round2(botT + cfg.toleranceMm);
  const bottomInset = cfg.drawerUndermountNotches ? 13 : 10;
  const grooveCy = round2(bottomInset + grooveW * 0.5);
  const innerSpanW = round2(W - 2 * t + 2 * dadoD - cfg.toleranceMm);
  const botW = round2(W - 2 * (t - dadoD) - 1);
  const botD = round2(D - 2 * (t - dadoD) - 1);
  const parts: PlywoodPart[] = [];

  if (cfg.drawerJoint === "finger") {
    const innerW = Math.max(40, W - 2 * t);
    const innerD = Math.max(40, D - 2 * t);
    const fz = Math.max(3, Math.round((H / 120) * 5) | 1);
    const sideGeom = makeFingerPanelRing(innerD, H, t, 3, fz, { bottom: "flat", right: "in", top: "flat", left: "in" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);
    const fbGeom = makeFingerPanelRing(innerW, H, t, 3, fz, { bottom: "flat", right: "out", top: "flat", left: "out" }, cfg.toleranceMm, cfg.dogboneStyle, cfg.bitDiamMm);

    const makeSideFeats = (lbl: string): PlywoodPartFeature[] => [
      { name: `${lbl} Bottom Groove`, role: "carve", depthMm: dadoD, kind: "rect", cx: round2(sideGeom.w * 0.5), cy: grooveCy, wMm: round2(sideGeom.w - t), hMm: grooveW },
    ];
    const frontFeats: PlywoodPartFeature[] = [
      { name: "Front Bottom Groove", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(fbGeom.w * 0.5), cy: grooveCy, wMm: round2(fbGeom.w - t), hMm: grooveW },
    ];
    if (cfg.drawerPullSpacingMm > 0 && cfg.drawerPullSpacingMm < fbGeom.w - 40) {
      frontFeats.push(
        { name: "Pull Hole L", role: "carve", depthMm: t, kind: "circle", cx: round2(fbGeom.w * 0.5 - cfg.drawerPullSpacingMm * 0.5), cy: round2(H * 0.55), diamMm: 4.5 },
        { name: "Pull Hole R", role: "carve", depthMm: t, kind: "circle", cx: round2(fbGeom.w * 0.5 + cfg.drawerPullSpacingMm * 0.5), cy: round2(H * 0.55), diamMm: 4.5 }
      );
    }
    const backFeats: PlywoodPartFeature[] = [
      { name: "Back Bottom Groove", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(fbGeom.w * 0.5), cy: grooveCy, wMm: round2(fbGeom.w - t), hMm: grooveW },
    ];
    if (cfg.drawerUndermountNotches) {
      backFeats.push(
        { name: "Slide Hook Hole L", role: "carve", depthMm: 10, kind: "circle", cx: round2(t + 16), cy: round2(bottomInset + botT + 11), diamMm: 6.0 },
        { name: "Slide Hook Hole R", role: "carve", depthMm: 10, kind: "circle", cx: round2(fbGeom.w - t - 16), cy: round2(bottomInset + botT + 11), diamMm: 6.0 }
      );
    }

    parts.push(
      { id: "drw-left", label: "Left Side", widthMm: sideGeom.w, heightMm: sideGeom.h, outerRing: sideGeom.ring, features: makeSideFeats("Left"), assembly3d: { posMm: [-W * 0.5 + t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#c99660", explodeDir: [-1, 0, 0] } },
      { id: "drw-right", label: "Right Side", widthMm: sideGeom.w, heightMm: sideGeom.h, outerRing: sideGeom.ring, features: makeSideFeats("Right"), assembly3d: { posMm: [W * 0.5 - t * 0.5, 0, H * 0.5], rotDeg: [90, 0, -90], thicknessMm: t, colorHex: "#c99660", explodeDir: [1, 0, 0] } },
      { id: "drw-front", label: "Drawer Front", widthMm: fbGeom.w, heightMm: fbGeom.h, outerRing: fbGeom.ring, features: frontFeats, assembly3d: { posMm: [0, -D * 0.5 + t * 0.5, H * 0.5], rotDeg: [90, 0, 180], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, -1, 0] } },
      { id: "drw-back", label: "Drawer Back", widthMm: fbGeom.w, heightMm: fbGeom.h, outerRing: fbGeom.ring, features: backFeats, assembly3d: { posMm: [0, D * 0.5 - t * 0.5, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#b8844f", explodeDir: [0, 1, 0] } }
    );
  } else {
    // Rabbeted Drawer Box (fast CNC machining + optional Blum undermount rear slide notches!)
    const rabbetW = round2(t + cfg.toleranceMm);
    const makeSide = (id: string, label: string, mirrorX: boolean): PlywoodPart => ({
      id,
      label,
      widthMm: D,
      heightMm: H,
      outerRing: makeRectRing(D, H),
      features: [
        { name: `${label} Front Rabbet`, role: "carve", depthMm: dadoD, kind: "rect", cx: round2(rabbetW * 0.5), cy: round2(H * 0.5), wMm: rabbetW, hMm: H },
        { name: `${label} Rear Rabbet`, role: "carve", depthMm: dadoD, kind: "rect", cx: round2(D - rabbetW * 0.5), cy: round2(H * 0.5), wMm: rabbetW, hMm: H },
        { name: `${label} Bottom Groove`, role: "carve", depthMm: dadoD, kind: "rect", cx: round2(D * 0.5), cy: grooveCy, wMm: round2(D - rabbetW * 2), hMm: grooveW },
      ],
      assembly3d: {
        posMm: [mirrorX ? W * 0.5 - t * 0.5 : -W * 0.5 + t * 0.5, 0, H * 0.5],
        rotDeg: [90, 0, mirrorX ? -90 : 90],
        thicknessMm: t,
        colorHex: "#c99660",
        explodeDir: [mirrorX ? 1 : -1, 0, 0],
      },
    });

    const frontFeats: PlywoodPartFeature[] = [
      { name: "Front Bottom Groove", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(innerSpanW * 0.5), cy: grooveCy, wMm: innerSpanW, hMm: grooveW },
    ];
    if (cfg.drawerPullSpacingMm > 0 && cfg.drawerPullSpacingMm < innerSpanW - 30) {
      frontFeats.push(
        { name: "Pull Hole L", role: "carve", depthMm: t, kind: "circle", cx: round2(innerSpanW * 0.5 - cfg.drawerPullSpacingMm * 0.5), cy: round2(H * 0.55), diamMm: 4.5 },
        { name: "Pull Hole R", role: "carve", depthMm: t, kind: "circle", cx: round2(innerSpanW * 0.5 + cfg.drawerPullSpacingMm * 0.5), cy: round2(H * 0.55), diamMm: 4.5 }
      );
    }

    // Back panel with optional Blum Tandem / Movento undermount slide rear notches!
    let backRing = makeRectRing(innerSpanW, H);
    const backFeats: PlywoodPartFeature[] = [
      { name: "Back Bottom Groove", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(innerSpanW * 0.5), cy: grooveCy, wMm: innerSpanW, hMm: grooveW },
    ];
    if (cfg.drawerUndermountNotches && innerSpanW > 90) {
      const nw = Math.min(33, innerSpanW * 0.2);
      const nh = bottomInset;
      backRing = applyCornerReliefsToRing(
        [
          [round2(nw), 0],
          [round2(innerSpanW - nw), 0],
          [round2(innerSpanW - nw), round2(nh)],
          [round2(innerSpanW), round2(nh)],
          [round2(innerSpanW), round2(H)],
          [0, round2(H)],
          [0, round2(nh)],
          [round2(nw), round2(nh)],
        ],
        cfg.dogboneStyle,
        cfg.bitDiamMm
      );
      backFeats.push(
        { name: "Undermount Hook L", role: "carve", depthMm: 10, kind: "circle", cx: round2(nw * 0.55), cy: round2(nh + botT + 11), diamMm: 6.0 },
        { name: "Undermount Hook R", role: "carve", depthMm: 10, kind: "circle", cx: round2(innerSpanW - nw * 0.55), cy: round2(nh + botT + 11), diamMm: 6.0 }
      );
    }

    parts.push(
      makeSide("drw-left", "Left Side", false),
      makeSide("drw-right", "Right Side", true),
      { id: "drw-front", label: "Drawer Front", widthMm: innerSpanW, heightMm: H, outerRing: makeRectRing(innerSpanW, H), features: frontFeats, assembly3d: { posMm: [0, -D * 0.5 + t * 0.5, H * 0.5], rotDeg: [90, 0, 180], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, -1, 0] } },
      { id: "drw-back", label: "Drawer Back", widthMm: innerSpanW, heightMm: H, outerRing: backRing, features: backFeats, assembly3d: { posMm: [0, D * 0.5 - t * 0.5, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#b8844f", explodeDir: [0, 1, 0] } }
    );
  }

  parts.push({
    id: "drw-bottom",
    label: `Drawer Bottom (${botT}mm)`,
    widthMm: botW,
    heightMm: botD,
    outerRing: makeRectRing(botW, botD),
    features: [],
    assembly3d: { posMm: [0, 0, round2(bottomInset + botT * 0.5)], rotDeg: [0, 0, 0], thicknessMm: botT, colorHex: "#e6c999", explodeDir: [0, 0, -0.9] },
  });

  return {
    parts,
    solids3d: [],
    warnings: [],
    cutListSummary: `5 drawer panels · ${W}×${D}×${H} mm · ${cfg.drawerJoint} joints · ${botT} mm bottom groove${cfg.drawerUndermountNotches ? " · Blum undermount notches" : ""}`,
  };
}

/** Generate One-Piece CNC Shaker Cabinet Door with Stepped Center Panel + 35 mm Euro Cup-Hinge Boring */
function buildShakerDoor(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(12, cfg.thicknessMm);
  const W = Math.max(180, cfg.boxWidthMm);
  const H = Math.max(220, cfg.boxHeightMm);
  const stile = Math.max(30, Math.min(Math.min(W, H) * 0.32, cfg.shakerStileWidthMm));
  const panelW = round2(W - stile * 2);
  const panelH = round2(H - stile * 2);
  const panelD = round2(Math.min(t - 5, Math.max(2, cfg.shakerPanelDepthMm)));
  const features: PlywoodPartFeature[] = [];

  // Front-face stepped Shaker center panel pocket (rendered on front face in 3D!)
  features.push({
    name: "Shaker Center Panel Pocket",
    role: "carve",
    depthMm: panelD,
    kind: "rect",
    cx: round2(W * 0.5),
    cy: round2(H * 0.5),
    wMm: panelW,
    hMm: panelH,
  });

  // Back-face 35 mm European concealed cup hinges (22.5 mm center from edge + dual Ø3mm screw pilots!)
  let hingeCount = 0;
  if (cfg.shakerEuroHinges) {
    const hingeX = cfg.shakerHingeSide === "left" ? 22.5 : round2(W - 22.5);
    const pilotX = cfg.shakerHingeSide === "left" ? 32.0 : round2(W - 32.0);
    const hingeInsetY = Math.min(100, H * 0.22);
    const hingeYs = [round2(hingeInsetY), round2(H - hingeInsetY)];
    if (H >= 900) hingeYs.splice(1, 0, round2(H * 0.5));
    hingeCount = hingeYs.length;
    hingeYs.forEach((hy, idx) => {
      features.push(
        { name: `Euro Cup Hinge ${idx + 1} (Ø35mm)`, role: "carve", depthMm: Math.min(t - 3, 12.5), kind: "circle", cx: hingeX, cy: hy, diamMm: 35.0, backFace: true },
        { name: `Hinge ${idx + 1} Pilot A`, role: "carve", depthMm: 8, kind: "circle", cx: pilotX, cy: round2(hy - 22.5), diamMm: 3.0, backFace: true },
        { name: `Hinge ${idx + 1} Pilot B`, role: "carve", depthMm: 8, kind: "circle", cx: pilotX, cy: round2(hy + 22.5), diamMm: 3.0, backFace: true }
      );
    });
  }

  // Handle pull holes on opposite side from hinges
  if (cfg.shakerPullSpacingMm > 0 && cfg.shakerPullSpacingMm < H - stile * 2) {
    const pullX = cfg.shakerHingeSide === "left" ? round2(W - stile * 0.5) : round2(stile * 0.5);
    const pullCy = round2(Math.min(H * 0.4, stile + cfg.shakerPullSpacingMm * 0.5 + 24));
    features.push(
      { name: "Handle Pull Hole 1", role: "carve", depthMm: t, kind: "circle", cx: pullX, cy: round2(pullCy - cfg.shakerPullSpacingMm * 0.5), diamMm: 4.5 },
      { name: "Handle Pull Hole 2", role: "carve", depthMm: t, kind: "circle", cx: pullX, cy: round2(pullCy + cfg.shakerPullSpacingMm * 0.5), diamMm: 4.5 }
    );
  }

  const warnings: string[] = [];
  if (cfg.shakerEuroHinges && t < 16) {
    warnings.push(`35 mm Euro cup hinges normally need ≥ 16 mm door thickness (currently ${t} mm).`);
  }

  return {
    parts: [
      {
        id: "shaker-door",
        label: `Shaker Door (${W}×${H})`,
        widthMm: W,
        heightMm: H,
        outerRing: makeRectRing(W, H),
        features,
        assembly3d: { posMm: [0, 0, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, 0, 0] },
      },
    ],
    solids3d: [],
    warnings,
    cutListSummary: `1 Shaker door (${W}×${H}×${t} mm) · ${stile} mm rails/stiles · ${panelD} mm panel pocket${hingeCount ? ` · ${hingeCount}× 35 mm Euro hinges (${cfg.shakerHingeSide})` : ""}`,
  };
}

/** Generate French Cleat Wall Strips & Hanging Tool Storage Rack (Drill Holster / Clamp Rack / Shop Shelf) */
function buildFrenchCleat(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(12, cfg.thicknessMm);
  const W = Math.max(220, cfg.boxWidthMm);
  const D = Math.max(120, cfg.boxDepthMm);
  const H = Math.max(140, cfg.boxHeightMm);
  const slots = Math.max(2, Math.min(8, Math.round(cfg.cleatSlotCount)));
  const dadoD = round2(Math.min(t * 0.45, 5.5));
  const dadoW = round2(t + cfg.toleranceMm);
  const cleatH = 65;
  const parts: PlywoodPart[] = [];

  // 1. Wall Cleat & Back Cleat Strips (cut 45° bevel on table saw or with 90° V-bit along centerline!)
  parts.push(
    {
      id: "fc-wall-cleat",
      label: "Wall Cleat (45°)",
      widthMm: W,
      heightMm: cleatH,
      outerRing: makeRectRing(W, cleatH),
      features: [
        { name: "Mounting Screw L", role: "carve", depthMm: t, kind: "circle", cx: 36, cy: round2(cleatH * 0.5), diamMm: 5 },
        { name: "Mounting Screw R", role: "carve", depthMm: t, kind: "circle", cx: round2(W - 36), cy: round2(cleatH * 0.5), diamMm: 5 },
      ],
      assembly3d: { posMm: [0, D * 0.5 + t * 0.5, H - cleatH * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#b8844f", explodeDir: [0, 1.2, 0.2] },
    },
    {
      id: "fc-backplate",
      label: "Rack Backplate",
      widthMm: W,
      heightMm: H,
      outerRing: makeRectRing(W, H),
      features: [
        { name: "Top Shelf Dado", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(W * 0.5), cy: round2(H - t * 0.5 - 12), wMm: round2(W - 12), hMm: dadoW },
        { name: "Bottom Shelf Dado", role: "carve", depthMm: dadoD, kind: "rect", cx: round2(W * 0.5), cy: round2(t * 0.5 + 16), wMm: round2(W - 12), hMm: dadoW },
      ],
      assembly3d: { posMm: [0, D * 0.5 - t * 0.5, H * 0.5], rotDeg: [90, 0, 0], thicknessMm: t, colorHex: "#c99660", explodeDir: [0, 0.7, 0] },
    }
  );

  // 2. Left & Right Gusset Sides
  const sideRing = applyCornerReliefsToRing(
    [
      [0, 0],
      [round2(D), 0],
      [round2(D), round2(H)],
      [round2(D * 0.25), round2(H)],
      [0, round2(H * 0.55)],
    ],
    cfg.dogboneStyle,
    cfg.bitDiamMm
  );
  parts.push(
    {
      id: "fc-side-l",
      label: "Left Gusset",
      widthMm: D,
      heightMm: H,
      outerRing: sideRing,
      features: [],
      assembly3d: { posMm: [-W * 0.5 + t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [-1, 0, 0] },
    },
    {
      id: "fc-side-r",
      label: "Right Gusset",
      widthMm: D,
      heightMm: H,
      outerRing: sideRing,
      features: [],
      assembly3d: { posMm: [W * 0.5 - t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#b8844f", explodeDir: [1, 0, 0] },
    }
  );

  // 3. Top Charging / Tool Deck
  const shelfW = round2(W - 2 * t);
  const shelfD = round2(D - t);
  parts.push({
    id: "fc-top-deck",
    label: "Top Utility Shelf",
    widthMm: shelfW,
    heightMm: shelfD,
    outerRing: makeRectRing(shelfW, shelfD),
    features: [],
    assembly3d: { posMm: [0, -t * 0.5, H - t * 0.5 - 12], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#deb887", explodeDir: [0, 0, 0.9] },
  });

  // 4. Lower Tool-Holding Plate (slotted for cordless drills or clamps, or solid shelf!)
  let lowerRing = makeRectRing(shelfW, shelfD);
  let lowerLabel = "Lower Shelf";
  if (cfg.cleatRackPreset === "drillHolster" || cfg.cleatRackPreset === "clampRack") {
    const slotW = cfg.cleatRackPreset === "drillHolster" ? Math.min(44, (shelfW / slots) * 0.52) : Math.min(24, (shelfW / slots) * 0.42);
    const slotD = round2(shelfD * 0.62);
    const slotList = Array.from({ length: slots }, (_, i) => ({
      side: "bottom" as const,
      posX: round2(((i + 0.5) / slots) * shelfW),
      slotW: round2(slotW),
      slotD,
    }));
    lowerRing = makeSlottedRectRing(shelfW, shelfD, slotList, cfg.dogboneStyle, cfg.bitDiamMm);
    lowerLabel = cfg.cleatRackPreset === "drillHolster" ? `Drill Holster Plate (${slots}×)` : `Clamp / Mallet Rack (${slots}×)`;
  }
  parts.push({
    id: "fc-lower-deck",
    label: lowerLabel,
    widthMm: shelfW,
    heightMm: shelfD,
    outerRing: lowerRing,
    features: [],
    assembly3d: { posMm: [0, -t * 0.5, t * 0.5 + 16], rotDeg: [0, 0, 0], thicknessMm: t, colorHex: "#d6a874", explodeDir: [0, -0.7, -0.5] },
  });

  return {
    parts,
    solids3d: [],
    warnings: [],
    cutListSummary: `6 French cleat rack panels (${W}×${D}×${H} mm) · ${cfg.cleatRackPreset} (${slots} bays) + 45° wall cleat`,
  };
}

/** Generate Roll-Top Tambour Door Slats + Curved 90° Side-Panel Track Grooves */
function buildTambourDoor(cfg: PlywoodConfig): PlywoodBuildOutput {
  const t = Math.max(8, cfg.thicknessMm);
  const W = Math.max(200, cfg.boxWidthMm);
  const D = Math.max(180, cfg.boxDepthMm);
  const H = Math.max(180, cfg.boxHeightMm);
  const slatW = Math.max(10, Math.min(32, cfg.tambourSlatWidthMm));
  const slatCount = Math.max(6, Math.min(28, Math.round(cfg.tambourSlatCount)));
  const slatThick = round2(Math.min(10, Math.max(6, t * 0.55)));
  const trackR = Math.max(30, Math.min(Math.min(D, H) * 0.42, cfg.tambourTrackRadiusMm));
  const trackInset = 18;
  const trackDepth = round2(Math.min(t * 0.5, 6.5));
  const slatLen = round2(W - 2 * (t - trackDepth) - 1.5);

  // Build smooth 90° rounded-corner L-track polyline on side panels (front vertical -> 90° curve -> top horizontal!)
  const makeTrackPts = (mirrorX: boolean): [number, number][] => {
    const pts: [number, number][] = [];
    const xFront = trackInset;
    const yTop = H - trackInset;
    const xArcC = xFront + trackR;
    const yArcC = yTop - trackR;
    pts.push([xFront, trackInset]);
    pts.push([xFront, yArcC]);
    for (let i = 1; i <= 12; i++) {
      const a = Math.PI - (i / 12) * (Math.PI * 0.5); // 180 deg -> 90 deg
      pts.push([round2(xArcC + Math.cos(a) * trackR), round2(yArcC + Math.sin(a) * trackR)]);
    }
    pts.push([round2(D - trackInset), yTop]);
    return mirrorX ? pts.map(([x, y]) => [round2(D - x), y]) : pts;
  };

  const parts: PlywoodPart[] = [
    {
      id: "tam-side-l",
      label: "Left Track Side",
      widthMm: D,
      heightMm: H,
      outerRing: makeRectRing(D, H),
      features: [
        { name: "Curved Tambour Track L", role: "carve", depthMm: trackDepth, kind: "polyline", points: makeTrackPts(false) },
      ],
      assembly3d: { posMm: [-W * 0.5 + t * 0.5, 0, H * 0.5], rotDeg: [90, 0, 90], thicknessMm: t, colorHex: "#c99660", explodeDir: [-1, 0, 0] },
    },
    {
      id: "tam-side-r",
      label: "Right Track Side",
      widthMm: D,
      heightMm: H,
      outerRing: makeRectRing(D, H),
      features: [
        { name: "Curved Tambour Track R", role: "carve", depthMm: trackDepth, kind: "polyline", points: makeTrackPts(true) },
      ],
      assembly3d: { posMm: [W * 0.5 - t * 0.5, 0, H * 0.5], rotDeg: [90, 0, -90], thicknessMm: t, colorHex: "#c99660", explodeDir: [1, 0, 0] },
    },
  ];

  // Sample slat positions right along the 90° curved track so the 3D view shows the tambour curtain curving around the corner!
  const trackPts = makeTrackPts(false);
  const segLens: number[] = [];
  let totalTrackLen = 0;
  for (let i = 0; i < trackPts.length - 1; i++) {
    const l = Math.hypot(trackPts[i + 1][0] - trackPts[i][0], trackPts[i + 1][1] - trackPts[i][1]);
    segLens.push(l);
    totalTrackLen += l;
  }
  const sampleTrack = (dist: number): { y: number; z: number; pitchDeg: number } => {
    let acc = 0;
    for (let i = 0; i < segLens.length; i++) {
      if (acc + segLens[i] >= dist || i === segLens.length - 1) {
        const u = segLens[i] > 1e-4 ? Math.max(0, Math.min(1, (dist - acc) / segLens[i])) : 0;
        const [x0, z0] = trackPts[i];
        const [x1, z1] = trackPts[i + 1];
        const tx = x0 + (x1 - x0) * u;
        const tz = z0 + (z1 - z0) * u;
        const angRad = Math.atan2(z1 - z0, x1 - x0); // 90° vertical up -> 0° horizontal back
        return { y: round2(tx - D * 0.5), z: round2(tz), pitchDeg: round2((angRad * 180) / Math.PI) };
      }
      acc += segLens[i];
    }
    return { y: 0, z: H * 0.5, pitchDeg: 90 };
  };

  const slatStep = Math.min(slatW + 1.2, (totalTrackLen * 0.88) / Math.max(1, slatCount));
  for (let i = 0; i < slatCount; i++) {
    const dAlong = Math.min(totalTrackLen - 10, 12 + i * slatStep);
    const pose = sampleTrack(dAlong);
    parts.push({
      id: `tam-slat-${i + 1}`,
      label: `Slat ${i + 1}`,
      widthMm: slatLen,
      heightMm: slatW,
      outerRing: makeRectRing(slatLen, slatW),
      features: [],
      assembly3d: {
        posMm: [0, pose.y, pose.z],
        rotDeg: [pose.pitchDeg, 0, 0],
        thicknessMm: slatThick,
        colorHex: i % 2 === 0 ? "#deb887" : "#d1a16b",
        explodeDir: [0, -0.6, 0.5],
      },
    });
  }

  return {
    parts,
    solids3d: [],
    warnings: [],
    cutListSummary: `2 curved track sides + ${slatCount}× tambour slats (${slatLen}×${slatW}×${slatThick} mm) · R${trackR} mm 90° track`,
  };
}

export function buildPlywoodDesign(cfg: PlywoodConfig, existingSolids: SolidModelNode[] = []): PlywoodBuildOutput {
  switch (cfg.builder) {
    case "fingerBox":
      return buildFingerBox(cfg);
    case "cabinet":
      return buildCabinetCarcass(cfg);
    case "drawerBox":
      return buildDrawerBox(cfg);
    case "shakerDoor":
      return buildShakerDoor(cfg);
    case "frenchCleat":
      return buildFrenchCleat(cfg);
    case "tambourDoor":
      return buildTambourDoor(cfg);
    case "slottedFurniture":
      return buildSlottedFurniture(cfg);
    case "waffleSlicer":
      return buildWaffleSlicer(cfg, existingSolids);
    case "vFoldBox":
      return buildVFoldBox(cfg);
    case "kerfBend":
      return buildKerfBendPanel(cfg);
    case "toleranceComb":
      return buildToleranceTestComb(cfg);
  }
}

/**
 * Multi-Sheet 2D Shelf/Row Bin-Packing Nesting Engine with optional 90-deg rotation when grain is unlocked.
 */
export function nestPlywoodParts(
  parts: PlywoodPart[],
  sheetWidthMm: number,
  sheetDepthMm: number,
  spacingMm: number,
  marginMm: number,
  grainLocked: boolean
): SheetNestingResult {
  const usableW = Math.max(40, sheetWidthMm - 2 * marginMm);
  const usableH = Math.max(40, sheetDepthMm - 2 * marginMm);
  const gap = Math.max(2, spacingMm);

  // Sort tallest first (First-Fit Decreasing Height) for strong utilization
  const sorted = parts.slice().sort((a, b) => Math.max(b.heightMm, b.widthMm) - Math.max(a.heightMm, a.widthMm));

  interface Shelf {
    y: number;
    h: number;
    cursorX: number;
  }
  const sheets: Shelf[][] = [[]];
  const placements: NestedPartPlacement[] = [];
  let unplacedCount = 0;
  let totalPartsArea = 0;

  for (const part of sorted) {
    const candidates: Array<{ w: number; h: number; rot: boolean }> = [{ w: part.widthMm, h: part.heightMm, rot: false }];
    if (!grainLocked && Math.abs(part.widthMm - part.heightMm) > 0.5) {
      candidates.push({ w: part.heightMm, h: part.widthMm, rot: true });
    }

    let placed = false;
    for (let si = 0; si < sheets.length && !placed; si++) {
      const shelves = sheets[si];
      // 1. Try existing shelves
      for (const shelf of shelves) {
        for (const cand of candidates) {
          const needX = shelf.cursorX > 0 ? shelf.cursorX + gap : 0;
          if (needX + cand.w <= usableW + 0.05 && cand.h <= shelf.h + 0.05) {
            placements.push({
              partId: part.id,
              label: part.label,
              sheetIndex: si,
              xMm: round2(marginMm + needX),
              yMm: round2(marginMm + shelf.y),
              widthMm: cand.w,
              heightMm: cand.h,
              rotated90: cand.rot,
            });
            shelf.cursorX = needX + cand.w;
            totalPartsArea += cand.w * cand.h;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      // 2. Open a new shelf on this sheet
      if (!placed) {
        const nextY = shelves.length === 0 ? 0 : shelves[shelves.length - 1].y + shelves[shelves.length - 1].h + gap;
        // Prefer orientation with smaller height (packs more rows) that fits width
        const ordered = candidates.slice().sort((a, b) => a.h - b.h);
        for (const cand of ordered) {
          if (cand.w <= usableW + 0.05 && nextY + cand.h <= usableH + 0.05) {
            shelves.push({ y: nextY, h: cand.h, cursorX: cand.w });
            placements.push({
              partId: part.id,
              label: part.label,
              sheetIndex: si,
              xMm: round2(marginMm),
              yMm: round2(marginMm + nextY),
              widthMm: cand.w,
              heightMm: cand.h,
              rotated90: cand.rot,
            });
            totalPartsArea += cand.w * cand.h;
            placed = true;
            break;
          }
        }
      }
    }

    // 3. Start a new sheet if needed
    if (!placed) {
      const ordered = candidates.slice().sort((a, b) => a.h - b.h);
      const fit = ordered.find((c) => c.w <= usableW + 0.05 && c.h <= usableH + 0.05);
      if (fit) {
        const si = sheets.length;
        sheets.push([{ y: 0, h: fit.h, cursorX: fit.w }]);
        placements.push({
          partId: part.id,
          label: part.label,
          sheetIndex: si,
          xMm: round2(marginMm),
          yMm: round2(marginMm),
          widthMm: fit.w,
          heightMm: fit.h,
          rotated90: fit.rot,
        });
        totalPartsArea += fit.w * fit.h;
      } else {
        unplacedCount += 1;
      }
    }
  }

  const sheetCount = Math.max(1, sheets.length);
  const totalSheetArea = sheetCount * sheetWidthMm * sheetDepthMm;
  const utilizationPct = round2(Math.min(100, (totalPartsArea / Math.max(1, totalSheetArea)) * 100));

  return {
    sheetCount,
    sheetWidthMm,
    sheetDepthMm,
    utilizationPct,
    placements,
    unplacedCount,
  };
}

function transformLocalPt(
  lx: number,
  ly: number,
  partH: number,
  placement: NestedPartPlacement,
  sheetW: number,
  sheetD: number
): [number, number] {
  // Convert part-local (0..w, 0..h) to centered sheet coordinates (-sheetW/2..+sheetW/2, -sheetD/2..+sheetD/2)
  const rx = placement.rotated90 ? partH - ly : lx;
  const ry = placement.rotated90 ? lx : ly;
  return [round2(placement.xMm + rx - sheetW * 0.5), round2(placement.yMm + ry - sheetD * 0.5)];
}

/**
 * Convert a nested plywood sheet into HybridCAM VectorShapes + ordered CAM operations.
 */
export function buildPlywoodSendPayload(
  cfg: PlywoodConfig,
  output: PlywoodBuildOutput,
  nesting: SheetNestingResult,
  sheetIndex: number,
  targetStep: "toolpaths" | "layout" = "toolpaths"
): WoodworkingSendPayload {
  const sheetPlacements = nesting.placements.filter((p) => p.sheetIndex === sheetIndex);
  const shapes: VectorShape[] = [];
  const drillIds: string[] = [];
  const dadoIds: string[] = [];
  const vcarveIds: string[] = [];
  const insideCutIds: string[] = [];
  const outsideCutIds: string[] = [];
  const stamp = Date.now();
  let seq = 1;

  for (const pl of sheetPlacements) {
    const part = output.parts.find((p) => p.id === pl.partId);
    if (!part) continue;

    // 1. Outer cutout contour
    const outerPts = part.outerRing.map(([lx, ly]) =>
      transformLocalPt(lx, ly, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm)
    );
    if (outerPts.length > 0) outerPts.push([outerPts[0][0], outerPts[0][1]]);
    const outerId = `ply-${stamp}-${seq++}`;
    shapes.push({
      id: outerId,
      name: `${part.label} Outline`,
      kind: "polyline",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: pl.widthMm,
      heightMm: pl.heightMm,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 4,
      points: outerPts,
      depthMm: cfg.thicknessMm,
      role: "cutout",
      sketchPlane: "XY",
      sketchZMm: 0,
    });
    outsideCutIds.push(outerId);

    // 2. Internal features (dados, shelf-pin holes, kerf slits, V-folds, labels)
    for (const feat of part.features) {
      const fid = `ply-${stamp}-${seq++}`;
      if (feat.kind === "circle" && feat.cx !== undefined && feat.cy !== undefined && feat.diamMm !== undefined) {
        const [wx, wy] = transformLocalPt(feat.cx, feat.cy, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm);
        shapes.push({
          id: fid,
          name: feat.name,
          kind: "circle",
          visible: true,
          xMm: wx,
          yMm: wy,
          widthMm: feat.diamMm,
          heightMm: feat.diamMm,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 24,
          depthMm: feat.depthMm,
          role: feat.role,
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        if (feat.diamMm <= 8) drillIds.push(fid);
        else insideCutIds.push(fid);
      } else if (feat.kind === "rect" && feat.cx !== undefined && feat.cy !== undefined && feat.wMm && feat.hMm) {
        const [wx, wy] = transformLocalPt(feat.cx, feat.cy, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm);
        shapes.push({
          id: fid,
          name: feat.name,
          kind: "rect",
          visible: true,
          xMm: wx,
          yMm: wy,
          widthMm: pl.rotated90 ? feat.hMm : feat.wMm,
          heightMm: pl.rotated90 ? feat.wMm : feat.hMm,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 4,
          depthMm: feat.depthMm,
          role: feat.role,
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        dadoIds.push(fid);
      } else if (feat.kind === "polyline" && feat.points && feat.points.length >= 2) {
        const wpts = feat.points.map(([lx, ly]) =>
          transformLocalPt(lx, ly, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm)
        );
        shapes.push({
          id: fid,
          name: feat.name,
          kind: "polyline",
          visible: true,
          xMm: 0,
          yMm: 0,
          widthMm: 10,
          heightMm: 10,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 4,
          points: wpts,
          depthMm: feat.depthMm,
          role: feat.role,
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        if (feat.role === "vcarve") vcarveIds.push(fid);
        else insideCutIds.push(fid);
      } else if (feat.kind === "text" && feat.cx !== undefined && feat.cy !== undefined && feat.text) {
        const [wx, wy] = transformLocalPt(feat.cx, feat.cy, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm);
        shapes.push({
          id: fid,
          name: feat.name,
          kind: "text",
          visible: true,
          xMm: wx,
          yMm: wy,
          widthMm: feat.wMm ?? 24,
          heightMm: feat.hMm ?? 8,
          rotationDeg: pl.rotated90 ? 90 : 0,
          cornerRadiusMm: 0,
          sides: 4,
          text: feat.text,
          depthMm: feat.depthMm,
          role: "vcarve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        vcarveIds.push(fid);
      }
    }

    // 3. Optional engraved part ID label
    if (cfg.engraveLabels && pl.widthMm >= 35 && pl.heightMm >= 25 && cfg.builder !== "toleranceComb") {
      const lid = `ply-${stamp}-${seq++}`;
      const [lx, ly] = transformLocalPt(part.widthMm * 0.5, part.heightMm * 0.5, part.heightMm, pl, nesting.sheetWidthMm, nesting.sheetDepthMm);
      shapes.push({
        id: lid,
        name: `Label: ${part.label}`,
        kind: "text",
        visible: true,
        xMm: lx,
        yMm: ly,
        widthMm: Math.min(pl.widthMm * 0.7, 50),
        heightMm: Math.min(10, pl.heightMm * 0.28),
        rotationDeg: pl.rotated90 ? 90 : 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: part.label,
        depthMm: 0.6,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      vcarveIds.push(lid);
    }
  }

  // Pick appropriate flat/compression router bit preset
  const cutToolNumber = cfg.bitDiamMm <= 3.5 ? 4 : 3; // 1/8" upcut or 1/4" Compression Spiral
  const operations: WoodworkingOperationSpec[] = [];

  if (drillIds.length > 0) {
    operations.push({
      name: "1. Shelf-Pin / Pilot Drilling",
      strategy: "Drilling",
      toolNumber: 6, // 3mm flat / drill
      maxCutDepthMm: Math.min(10, cfg.thicknessMm * 0.65),
      selectedSketchIds: drillIds,
    });
  }
  if (dadoIds.length > 0) {
    operations.push({
      name: "2. Stopped Dados & Rabbets",
      strategy: "Pocket2D",
      toolNumber: 2, // 1/4" Downcut for crisp top veneer
      maxCutDepthMm: Math.min(cfg.dadoDepthMm, cfg.thicknessMm * 0.6),
      rampEnabled: true,
      selectedSketchIds: dadoIds,
    });
  }
  if (vcarveIds.length > 0) {
    const isVFold = cfg.builder === "vFoldBox";
    const isVKerf = cfg.builder === "kerfBend" && cfg.kerfPattern === "vGrooveBend";
    const vKerfTool = cfg.kerfVBitAngleDeg <= 35 ? 14 : cfg.kerfVBitAngleDeg <= 70 ? 15 : 16;
    const vKerfDepth = round2(Math.max(1, cfg.thicknessMm - cfg.kerfSkinMm));
    operations.push({
      name: isVFold
        ? "2. 90° V-Groove Mitre Folds"
        : isVKerf
        ? `2. Back-Side ${cfg.kerfVBitAngleDeg}° V-Groove Kerf Bends (${vKerfDepth} mm deep · ${cfg.kerfSkinMm} mm skin)`
        : "3. Engraved Part Labels",
      strategy: "VCarve",
      toolNumber: isVFold ? 16 : isVKerf ? vKerfTool : 15,
      maxCutDepthMm: isVFold ? round2(cfg.thicknessMm - cfg.vFoldSkinMm) : isVKerf ? vKerfDepth : 0.8,
      selectedSketchIds: vcarveIds,
    });
  }
  if (insideCutIds.length > 0) {
    const isFlatKerf = cfg.builder === "kerfBend" && cfg.kerfPattern === "flatGrooveBend";
    const flatKerfDepth = round2(Math.max(1, cfg.thicknessMm - cfg.kerfSkinMm));
    operations.push({
      name: isFlatKerf
        ? `2. Back-Side Relief Kerf Grooves (${flatKerfDepth} mm deep · ${cfg.kerfSkinMm} mm skin)`
        : "4. Interior Cutouts / Kerf Slits",
      strategy: "Contour2D",
      toolNumber: cutToolNumber,
      maxCutDepthMm: isFlatKerf ? flatKerfDepth : round2(cfg.thicknessMm + 0.3),
      rampEnabled: true,
      selectedSketchIds: insideCutIds,
    });
  }
  if (outsideCutIds.length > 0) {
    operations.push({
      name: "5. Outside Panel Cutout (Tabs)",
      strategy: "Contour2D",
      toolNumber: cutToolNumber,
      maxCutDepthMm: round2(cfg.thicknessMm + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: Math.min(3, Math.max(1.5, cfg.thicknessMm * 0.2)),
      rampEnabled: true,
      selectedSketchIds: outsideCutIds,
    });
  }

  return {
    title: `Plywood Sheet ${sheetIndex + 1}/${nesting.sheetCount} (${cfg.builder})`,
    jobPatch: {
      widthMm: nesting.sheetWidthMm,
      depthMm: nesting.sheetDepthMm,
      thicknessMm: cfg.thicknessMm,
      material: "MdfPlywood",
    },
    shapes,
    solids: output.solids3d,
    operations,
    replaceExisting: true,
    targetStep,
  };
}
