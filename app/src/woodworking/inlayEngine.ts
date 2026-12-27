import { createOffsetVectorShape, shapeToPolylineMm, VectorShape } from "../vectorSketch";
import { WoodworkingOperationSpec, WoodworkingSendPayload } from "./woodworkingTypes";

export type InlayMethod = "vcarve" | "straight" | "bowtie";
export type InlayArtSource = "sketches" | "text" | "bowtie" | "star";

export interface WoodSpeciesVisual {
  id: string;
  name: string;
  fillHex: string;
  grainHex: string;
}

export const WOOD_SPECIES: WoodSpeciesVisual[] = [
  { id: "walnut", name: "Black Walnut", fillHex: "#4b2e1e", grainHex: "#3a2114" },
  { id: "maple", name: "Hard Maple", fillHex: "#e6c999", grainHex: "#d3b27e" },
  { id: "cherry", name: "American Cherry", fillHex: "#9e4b2b", grainHex: "#823a1f" },
  { id: "oak", name: "White Oak", fillHex: "#c29b67", grainHex: "#aa824e" },
  { id: "padauk", name: "African Padauk", fillHex: "#b83c1c", grainHex: "#942b10" },
  { id: "purpleheart", name: "Purpleheart", fillHex: "#692858", grainHex: "#4f1c42" },
  { id: "ebony", name: "Ebony / Wenge", fillHex: "#241d19", grainHex: "#15100d" },
];

export interface InlayConfig {
  method: InlayMethod;
  artSource: InlayArtSource;
  // Wood species preview
  baseWoodId: string;
  plugWoodId: string;
  // V-Carve Inlay depth parameters (mm)
  vBitAngleDeg: 30 | 60 | 90;
  vBitTipFlatMm: number;
  pocketDepthMm: number;
  plugStartDepthMm: number;
  plugFlatDepthMm: number;
  useClearingBit: boolean;
  clearingBitToolNumber: number;
  // Straight-bit inlay parameters
  straightBitDiamMm: number;
  straightDepthMm: number;
  radialClearanceMm: number;
  // Plug stock cutout border
  plugBorderMm: number;
  plugStockThickMm: number;
  // Built-in artwork params
  inlayText: string;
  inlayTextHeightMm: number;
  starPoints: number;
  starOuterDiamMm: number;
  // Butterfly / Bowtie (Dutchman) Key params
  bowtieLengthMm: number;
  bowtieEndWidthMm: number;
  bowtieWaistWidthMm: number;
  bowtieCornerRadiusMm: number;
  bowtieBatchCount: number;
}

export const DEFAULT_INLAY_CONFIG: InlayConfig = {
  method: "vcarve",
  artSource: "text",
  baseWoodId: "walnut",
  plugWoodId: "maple",
  vBitAngleDeg: 60,
  vBitTipFlatMm: 0.15,
  pocketDepthMm: 5.0,
  plugStartDepthMm: 3.3,
  plugFlatDepthMm: 1.7,
  useClearingBit: true,
  clearingBitToolNumber: 4, // 1/8" upcut flat
  straightBitDiamMm: 3.175,
  straightDepthMm: 4.0,
  radialClearanceMm: 0.1,
  plugBorderMm: 12,
  plugStockThickMm: 12,
  inlayText: "CRAFT",
  inlayTextHeightMm: 34,
  starPoints: 5,
  starOuterDiamMm: 70,
  bowtieLengthMm: 75,
  bowtieEndWidthMm: 36,
  bowtieWaistWidthMm: 18,
  bowtieCornerRadiusMm: 2.5,
  bowtieBatchCount: 4,
};

export interface VCarveInlayMetrics {
  bottomGlueGapMm: number;
  proudSurfaceGapMm: number;
  tipFlatCompMm: number;
  effectivePlugStartDepthMm: number;
  totalPlugCutDepthMm: number;
  taperHalfWidthAtPocketMm: number;
  warnings: string[];
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Compute exact Vectric-style tapered V-carve inlay cross-section geometry & safety checks.
 */
export function computeVCarveInlayMetrics(cfg: InlayConfig): VCarveInlayMetrics {
  const halfAngleRad = ((cfg.vBitAngleDeg * 0.5) * Math.PI) / 180;
  const tanHalf = Math.max(0.05, Math.tan(halfAngleRad));
  const tipFlatCompMm = round2((Math.max(0, cfg.vBitTipFlatMm) * 0.5) / tanHalf);
  const bottomGlueGapMm = round2(cfg.pocketDepthMm - cfg.plugStartDepthMm);
  const proudSurfaceGapMm = round2(cfg.plugFlatDepthMm);
  const effectivePlugStartDepthMm = round2(Math.max(0.2, cfg.plugStartDepthMm + tipFlatCompMm));
  const totalPlugCutDepthMm = round2(effectivePlugStartDepthMm + cfg.plugFlatDepthMm);
  const taperHalfWidthAtPocketMm = round2(cfg.pocketDepthMm * tanHalf);

  const warnings: string[] = [];
  if (bottomGlueGapMm < 0.5) {
    warnings.push(
      `Bottom glue gap is only ${bottomGlueGapMm} mm — plug risks bottoming out before tapered walls wedge tight! Increase Pocket Depth or reduce Plug Start Depth.`
    );
  }
  if (proudSurfaceGapMm < 1.0) {
    warnings.push(
      `Plug Flat Depth (${proudSurfaceGapMm} mm) leaves very little proud height for clamping & flush-trimming (recommend ≥ 1.5 mm).`
    );
  }
  if (totalPlugCutDepthMm > cfg.plugStockThickMm - 2.0) {
    warnings.push(
      `Total plug cut depth (${totalPlugCutDepthMm} mm) is close to plug stock thickness (${cfg.plugStockThickMm} mm) — leave ≥ 2 mm backing plate!`
    );
  }

  return {
    bottomGlueGapMm,
    proudSurfaceGapMm,
    tipFlatCompMm,
    effectivePlugStartDepthMm,
    totalPlugCutDepthMm,
    taperHalfWidthAtPocketMm,
    warnings,
  };
}

/** Generate a parametric Butterfly / Bowtie (Dutchman) key closed polyline with bit-friendly corner radii. */
export function generateBowtiePolyline(
  lengthMm: number,
  endWidthMm: number,
  waistWidthMm: number,
  cornerRadiusMm: number
): [number, number][] {
  const hl = Math.max(12, lengthMm) * 0.5;
  const he = Math.max(8, endWidthMm) * 0.5;
  const hw = Math.max(4, Math.min(endWidthMm * 0.85, waistWidthMm)) * 0.5;
  // 6-vertex bowtie contour (CCW): bottom-left -> waist-bottom -> bottom-right -> top-right -> waist-top -> top-left
  const raw: [number, number][] = [
    [-hl, -he],
    [0, -hw],
    [hl, -he],
    [hl, he],
    [0, hw],
    [-hl, he],
  ];
  const r = Math.max(0, Math.min(cornerRadiusMm, hw * 0.6, hl * 0.25));
  if (r < 0.2) return [...raw, [raw[0][0], raw[0][1]]];

  // Round each vertex with tangent arc
  const out: [number, number][] = [];
  const n = raw.length;
  for (let i = 0; i < n; i++) {
    const prev = raw[(i - 1 + n) % n];
    const cur = raw[i];
    const next = raw[(i + 1) % n];
    const v1x = prev[0] - cur[0];
    const v1y = prev[1] - cur[1];
    const l1 = Math.hypot(v1x, v1y);
    const v2x = next[0] - cur[0];
    const v2y = next[1] - cur[1];
    const l2 = Math.hypot(v2x, v2y);
    const u1x = v1x / l1;
    const u1y = v1y / l1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;
    const dot = Math.max(-0.98, Math.min(0.98, u1x * u2x + u1y * u2y));
    const halfTheta = Math.acos(dot) * 0.5;
    const dist = Math.min(r / Math.max(0.15, Math.tan(halfTheta)), l1 * 0.38, l2 * 0.38);
    const pA: [number, number] = [cur[0] + u1x * dist, cur[1] + u1y * dist];
    const pB: [number, number] = [cur[0] + u2x * dist, cur[1] + u2y * dist];
    const segs = 5;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const omt = 1 - t;
      // Quadratic Bezier tangent rounding
      out.push([
        round2(omt * omt * pA[0] + 2 * omt * t * cur[0] + t * t * pB[0]),
        round2(omt * omt * pA[1] + 2 * omt * t * cur[1] + t * t * pB[1]),
      ]);
    }
  }
  if (out.length > 0) out.push([out[0][0], out[0][1]]);
  return out;
}

/** Generate a multi-pointed decorative star polyline. */
export function generateStarPolyline(pointsCount: number, outerDiamMm: number): [number, number][] {
  const n = Math.max(4, Math.min(12, Math.round(pointsCount)));
  const rOut = Math.max(10, outerDiamMm) * 0.5;
  const rIn = rOut * 0.42;
  const pts: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI * 0.5;
    pts.push([round2(Math.cos(a) * r), round2(Math.sin(a) * r)]);
  }
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

/** Mirror a VectorShape horizontally around X = 0 (for face-down Male Inlay Plugs). */
export function mirrorShapeHorizontal(shape: VectorShape, idSuffix: string): VectorShape {
  const copy: VectorShape = {
    ...shape,
    id: `${shape.id}-${idSuffix}`,
    name: `${shape.name} (Mirrored)`,
    xMm: round2(-shape.xMm),
    rotationDeg: round2(-shape.rotationDeg),
  };
  if (shape.points && shape.points.length > 0) {
    copy.points = shape.points.map(([px, py]) => [round2(-px), round2(py)]);
  } else if (shape.kind === "text") {
    // Convert text to mirrored polyline strokes so male plug letters face the right way when flipped!
    const poly = shapeToPolylineMm(shape);
    if (poly.length >= 2) {
      copy.kind = "polyline";
      copy.xMm = 0;
      copy.yMm = 0;
      copy.rotationDeg = 0;
      copy.points = poly.map(([px, py]) => [round2(-px), round2(py)]);
    }
  }
  return copy;
}

/** Build the base artwork shapes for the active Inlay configuration. */
export function resolveInlayArtworkShapes(cfg: InlayConfig, existingSketches: VectorShape[]): VectorShape[] {
  const stamp = 1001;
  if (cfg.method === "bowtie" || cfg.artSource === "bowtie") {
    const minR = cfg.method === "straight" || cfg.method === "bowtie" ? Math.max(cfg.bowtieCornerRadiusMm, cfg.straightBitDiamMm * 0.5 + 0.15) : cfg.bowtieCornerRadiusMm;
    const pts = generateBowtiePolyline(cfg.bowtieLengthMm, cfg.bowtieEndWidthMm, cfg.bowtieWaistWidthMm, minR);
    return [
      {
        id: `inlay-bowtie-${stamp}`,
        name: "Butterfly Key",
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: cfg.bowtieLengthMm,
        heightMm: cfg.bowtieEndWidthMm,
        rotationDeg: 0,
        cornerRadiusMm: minR,
        sides: 6,
        points: pts,
        depthMm: cfg.method === "vcarve" ? cfg.pocketDepthMm : cfg.straightDepthMm,
        role: cfg.method === "vcarve" ? "vcarve" : "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      },
    ];
  }
  if (cfg.artSource === "sketches") {
    const usable = existingSketches.filter((s) => s.visible && !s.construction && (s.sketchPlane ?? "XY") === "XY");
    if (usable.length > 0) return usable;
  }
  if (cfg.artSource === "star") {
    const pts = generateStarPolyline(cfg.starPoints, cfg.starOuterDiamMm);
    return [
      {
        id: `inlay-star-${stamp}`,
        name: `${cfg.starPoints}-Point Star Inlay`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: cfg.starOuterDiamMm,
        heightMm: cfg.starOuterDiamMm,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: cfg.starPoints * 2,
        points: pts,
        depthMm: cfg.method === "vcarve" ? cfg.pocketDepthMm : cfg.straightDepthMm,
        role: cfg.method === "vcarve" ? "vcarve" : "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      },
    ];
  }

  // Default: Text artwork
  const text = (cfg.inlayText || "CRAFT").trim() || "CRAFT";
  const h = Math.max(10, cfg.inlayTextHeightMm);
  const w = round2(Math.max(24, text.length * h * 0.65));
  return [
    {
      id: `inlay-text-${stamp}`,
      name: `Inlay Text: ${text}`,
      kind: "text",
      visible: true,
      xMm: 0,
      yMm: 0,
      widthMm: w,
      heightMm: h,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 4,
      text,
      depthMm: cfg.method === "vcarve" ? cfg.pocketDepthMm : cfg.straightDepthMm,
      role: cfg.method === "vcarve" ? "vcarve" : "carve",
      sketchPlane: "XY",
      sketchZMm: 0,
    },
  ];
}

function getVBitToolNumber(angleDeg: 30 | 60 | 90): number {
  if (angleDeg === 30) return 14;
  if (angleDeg === 90) return 16;
  return 15; // 60° V-Bit
}

/**
 * Generate ready-to-run HybridCAM Female Pocket OR Male Plug job payload!
 */
export function buildInlaySendPayload(
  cfg: InlayConfig,
  existingSketches: VectorShape[],
  side: "female" | "male"
): WoodworkingSendPayload {
  const baseArt = resolveInlayArtworkShapes(cfg, existingSketches);
  const metrics = computeVCarveInlayMetrics(cfg);
  const stamp = Date.now();
  const vTool = getVBitToolNumber(cfg.vBitAngleDeg);
  const straightTool = cfg.straightBitDiamMm <= 3.5 ? 4 : 1;

  // Compute artwork bounding box for plug border & batching
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of baseArt) {
    const pts = shapeToPolylineMm(s);
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  if (!Number.isFinite(minX)) {
    minX = -40; maxX = 40; minY = -20; maxY = 20;
  }
  const artW = Math.max(20, maxX - minX);
  const artH = Math.max(20, maxY - minY);

  if (side === "female") {
    const femaleShapes = baseArt.map((s, idx) => ({
      ...s,
      id: `inlay-f-${stamp}-${idx}`,
      name: `${s.name} (Female Pocket)`,
      depthMm: cfg.method === "vcarve" ? cfg.pocketDepthMm : cfg.straightDepthMm,
      role: (cfg.method === "vcarve" ? "vcarve" : "carve") as "vcarve" | "carve",
      // For straight-bit inlays, ensure rounded corners >= bit radius
      cornerRadiusMm:
        cfg.method !== "vcarve" && s.kind === "rect"
          ? Math.max(s.cornerRadiusMm, round2(cfg.straightBitDiamMm * 0.5 + 0.15))
          : s.cornerRadiusMm,
    }));
    const ids = femaleShapes.map((s) => s.id);
    const ops: WoodworkingOperationSpec[] = [];

    if (cfg.method === "vcarve") {
      if (cfg.useClearingBit) {
        ops.push({
          name: "1. Female Pocket Clearing (Flat Bit)",
          strategy: "Pocket2D",
          toolNumber: cfg.clearingBitToolNumber,
          maxCutDepthMm: cfg.pocketDepthMm,
          stockToLeaveMm: Math.max(0.4, metrics.taperHalfWidthAtPocketMm * 0.5),
          rampEnabled: true,
          selectedSketchIds: ids,
        });
      }
      ops.push({
        name: `2. Female V-Carve Inlay (${cfg.vBitAngleDeg}° V-Bit)`,
        strategy: "VCarve",
        toolNumber: vTool,
        startDepthMm: 0,
        maxCutDepthMm: cfg.pocketDepthMm,
        selectedSketchIds: ids,
      });
    } else {
      ops.push({
        name: cfg.method === "bowtie" ? "1. Slab Butterfly Key Pocket" : "1. Female Straight-Bit Inlay Pocket",
        strategy: "Pocket2D",
        toolNumber: straightTool,
        maxCutDepthMm: cfg.straightDepthMm,
        rampEnabled: true,
        selectedSketchIds: ids,
      });
    }

    return {
      title: `Inlay Female Base (${cfg.method.toUpperCase()})`,
      shapes: femaleShapes,
      operations: ops,
      replaceExisting: true,
      targetStep: "toolpaths",
    };
  }

  // MALE PLUG JOB (Auto-Mirrored + Outer Border Frame + Cutout Tabs!)
  const shapes: VectorShape[] = [];
  const plugArtIds: string[] = [];
  const cutoutIds: string[] = [];

  if (cfg.method === "bowtie") {
    // Batch-cut N identical butterfly keys with radial glue clearance!
    const count = Math.max(1, Math.min(12, cfg.bowtieBatchCount));
    const cols = Math.min(count, 4);
    const stepX = cfg.bowtieLengthMm + 16;
    const stepY = cfg.bowtieEndWidthMm + 16;
    const minR = Math.max(cfg.bowtieCornerRadiusMm, cfg.straightBitDiamMm * 0.5 + 0.15);
    const basePts = generateBowtiePolyline(cfg.bowtieLengthMm, cfg.bowtieEndWidthMm, cfg.bowtieWaistWidthMm, minR);
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rows = Math.ceil(count / cols);
      const cx = round2((col - (cols - 1) * 0.5) * stepX);
      const cy = round2(((rows - 1) * 0.5 - row) * stepY);
      const rawKey: VectorShape = {
        id: `bowtie-plug-${stamp}-${i}`,
        name: `Bowtie Plug #${i + 1}`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: cfg.bowtieLengthMm,
        heightMm: cfg.bowtieEndWidthMm,
        rotationDeg: 0,
        cornerRadiusMm: minR,
        sides: 6,
        points: basePts.map(([px, py]) => [round2(px + cx), round2(py + cy)]),
        depthMm: cfg.plugStockThickMm,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      };
      const shrunk =
        cfg.radialClearanceMm > 0.01
          ? { ...createOffsetVectorShape(rawKey, -cfg.radialClearanceMm), id: rawKey.id, name: rawKey.name }
          : rawKey;
      shapes.push(shrunk);
      cutoutIds.push(shrunk.id);
    }

    return {
      title: `Bowtie Plug Batch (${count}× Keys)`,
      jobPatch: { thicknessMm: cfg.plugStockThickMm, material: "Hardwood" },
      shapes,
      operations: [
        {
          name: `1. Cut ${count}× Butterfly Key Plugs (Clearance -${cfg.radialClearanceMm} mm)`,
          strategy: "Contour2D",
          toolNumber: straightTool,
          maxCutDepthMm: round2(cfg.plugStockThickMm + 0.3),
          tabsEnabled: true,
          tabCount: 2,
          tabHeightMm: 2.0,
          rampEnabled: true,
          selectedSketchIds: cutoutIds,
        },
      ],
      replaceExisting: true,
      targetStep: "toolpaths",
    };
  }

  // Mirrored male plug artwork
  baseArt.forEach((s, idx) => {
    const mirrored = mirrorShapeHorizontal(s, `m-${stamp}-${idx}`);
    if (cfg.method === "straight" && cfg.radialClearanceMm > 0.01) {
      const shrunk = createOffsetVectorShape(mirrored, -cfg.radialClearanceMm);
      shrunk.id = mirrored.id;
      shrunk.name = `${s.name} (Male Plug -${cfg.radialClearanceMm}mm)`;
      shrunk.depthMm = cfg.plugStockThickMm;
      shrunk.role = "cutout";
      shapes.push(shrunk);
      cutoutIds.push(shrunk.id);
    } else {
      mirrored.depthMm = metrics.totalPlugCutDepthMm;
      mirrored.role = "vcarve";
      shapes.push(mirrored);
      plugArtIds.push(mirrored.id);
    }
  });

  if (cfg.method === "straight") {
    return {
      title: "Male Straight-Bit Inlay Plug (Mirrored)",
      jobPatch: { thicknessMm: cfg.plugStockThickMm, material: "Hardwood" },
      shapes,
      operations: [
        {
          name: `1. Male Plug Cutout (-${cfg.radialClearanceMm} mm fit clearance)`,
          strategy: "Contour2D",
          toolNumber: straightTool,
          maxCutDepthMm: round2(cfg.plugStockThickMm + 0.3),
          tabsEnabled: true,
          tabCount: 3,
          tabHeightMm: 2.0,
          rampEnabled: true,
          selectedSketchIds: cutoutIds,
        },
      ],
      replaceExisting: true,
      targetStep: "toolpaths",
    };
  }

  // Tapered V-Carve Male Plug: add outer boundary frame so waste around plug is carved away!
  const borderW = round2(artW + cfg.plugBorderMm * 2);
  const borderH = round2(artH + cfg.plugBorderMm * 2);
  const borderCx = round2(-(minX + maxX) * 0.5);
  const borderCy = round2((minY + maxY) * 0.5);
  const borderId = `inlay-border-${stamp}`;
  shapes.push({
    id: borderId,
    name: "Male Plug Outer Boundary",
    kind: "rect",
    visible: true,
    xMm: borderCx,
    yMm: borderCy,
    widthMm: borderW,
    heightMm: borderH,
    rotationDeg: 0,
    cornerRadiusMm: 4,
    sides: 4,
    depthMm: cfg.plugStockThickMm,
    role: "cutout",
    sketchPlane: "XY",
    sketchZMm: 0,
  });

  const plugCarveIds = [...plugArtIds, borderId];
  const ops: WoodworkingOperationSpec[] = [];
  if (cfg.useClearingBit) {
    ops.push({
      name: `1. Male Plug Waste Clearing (Start ${metrics.effectivePlugStartDepthMm} + Flat ${cfg.plugFlatDepthMm} mm)`,
      strategy: "Pocket2D",
      toolNumber: cfg.clearingBitToolNumber,
      startDepthMm: metrics.effectivePlugStartDepthMm,
      maxCutDepthMm: cfg.plugFlatDepthMm,
      stockToLeaveMm: Math.max(0.5, metrics.taperHalfWidthAtPocketMm * 0.6),
      rampEnabled: true,
      selectedSketchIds: plugCarveIds,
    });
  }
  ops.push({
    name: `2. Male Plug Tapered V-Carve (${cfg.vBitAngleDeg}° V-Bit · Start ${metrics.effectivePlugStartDepthMm} mm)`,
    strategy: "VCarve",
    toolNumber: vTool,
    startDepthMm: metrics.effectivePlugStartDepthMm,
    maxCutDepthMm: cfg.plugFlatDepthMm,
    selectedSketchIds: plugCarveIds,
  });
  ops.push({
    name: "3. Male Plug Blank Cutout (Tabs)",
    strategy: "Contour2D",
    toolNumber: cfg.clearingBitToolNumber,
    maxCutDepthMm: round2(cfg.plugStockThickMm + 0.3),
    tabsEnabled: true,
    tabCount: 4,
    tabHeightMm: 2.2,
    rampEnabled: true,
    selectedSketchIds: [borderId],
  });

  return {
    title: `Tapered V-Carve Male Plug (Mirrored · ${cfg.vBitAngleDeg}°)`,
    jobPatch: { thicknessMm: cfg.plugStockThickMm, material: "Hardwood" },
    shapes,
    operations: ops,
    replaceExisting: true,
    targetStep: "toolpaths",
  };
}
