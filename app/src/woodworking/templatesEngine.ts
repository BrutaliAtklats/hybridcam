import { SolidModelNode } from "../solidCsg";
import { shapeToPolylineMm, VectorShape } from "../vectorSketch";
import { WoodworkingOperationSpec, WoodworkingSendPayload } from "./woodworkingTypes";

export type TemplateToolMode =
  | "slicer3d"
  | "bendingForm"
  | "cornerRadiusJig"
  | "euroHingeJig"
  | "holdDownClamps"
  | "circleCompass";

export type TemplateSourcePreset =
  | "customFile"
  | "activeSketches"
  | "activeSolids"
  | "guitarBody"
  | "charcuteriePaddle"
  | "curvedApron"
  | "ovalTable";

export interface TemplateJigConfig {
  mode: TemplateToolMode;
  // 1. 3D / SVG / DXF -> Router Template Slicer
  sourcePreset: TemplateSourcePreset;
  customFileName: string;
  customShapes: VectorShape[];
  customScalePct: number;
  templateThickMm: number;
  useGuideBushing: boolean;
  bushingOdMm: number;
  routerBitDiamMm: number;
  cutSide: "outside" | "inside";
  includePinHoles: boolean;
  pinDiamMm: number;
  engraveCenterlines: boolean;
  engraveSpecLabel: boolean;
  // 2. 4-in-1 Corner Radius Jig
  cornerRadiiMm: [number, number, number, number];
  cornerJigSizeMm: number;
  // 3. 35 mm Euro Cup-Hinge Drill Jig
  hingeEdgeOffsetMm: number; // default 22.5 mm (5 mm edge margin + 17.5 mm cup radius)
  hingeCupDiamMm: number; // 35.0 mm
  // 4. Hold-Down Clamps
  clampCount: number;
  clampLengthMm: number;
  clampBoltDiamMm: number;
  // 5. Circle-Cutting Router Compass
  compassMinRadiusMm: number;
  compassMaxRadiusMm: number;
  compassStepMm: number;
  compassBaseDiamMm: number;
  // 6. Bent-Lamination Curved MDF Form
  bendFormRadiusMm: number;
  bendFormAngleDeg: number;
  bendFormLamThickMm: number;
  bendFormSpringbackPct: number;
}

export const DEFAULT_TEMPLATE_CONFIG: TemplateJigConfig = {
  mode: "slicer3d",
  sourcePreset: "charcuteriePaddle",
  customFileName: "",
  customShapes: [],
  customScalePct: 100,
  templateThickMm: 12.0,
  useGuideBushing: true,
  bushingOdMm: 15.88, // 5/8" brass Porter-Cable bushing
  routerBitDiamMm: 6.35, // 1/4" straight bit
  cutSide: "outside",
  includePinHoles: true,
  pinDiamMm: 6.35,
  engraveCenterlines: true,
  engraveSpecLabel: true,
  cornerRadiiMm: [10, 20, 30, 40],
  cornerJigSizeMm: 160,
  hingeEdgeOffsetMm: 22.5,
  hingeCupDiamMm: 35.0,
  clampCount: 4,
  clampLengthMm: 135,
  clampBoltDiamMm: 8.5, // clears 5/16" or M8 T-bolt
  compassMinRadiusMm: 80,
  compassMaxRadiusMm: 340,
  compassStepMm: 15,
  compassBaseDiamMm: 140,
  bendFormRadiusMm: 220,
  bendFormAngleDeg: 90,
  bendFormLamThickMm: 12,
  bendFormSpringbackPct: 6,
};

export interface TemplateJigResult {
  summary: string;
  notes: string[];
  bushingOffsetMm: number;
  /** Original finished workpiece outline(s) (for visual overlay comparison) */
  workpieceOutlines?: [number, number][][];
  /** Generated CNC template/jig vectors (all polyline xMm/yMm strictly 0!) */
  shapes: VectorShape[];
  boundsW: number;
  boundsD: number;
  payload: WoodworkingSendPayload;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function signedArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

/** Smooth miter-clamped outward/inward polygon offset for router guide-bushing compensation. */
export function offsetClosedRing(ring: [number, number][], deltaMm: number): [number, number][] {
  if (Math.abs(deltaMm) < 0.02 || ring.length < 3) return ring.map(([x, y]) => [round2(x), round2(y)]);
  // Deduplicate closing point
  const src: [number, number][] =
    Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 0.05
      ? ring.slice(0, -1)
      : ring.slice();
  const isCCW = signedArea(src) >= 0;
  const pts = isCCW ? src : src.slice().reverse();
  const n = pts.length;
  const out: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const e1x = cur[0] - prev[0];
    const e1y = cur[1] - prev[1];
    const l1 = Math.max(1e-6, Math.hypot(e1x, e1y));
    const e2x = next[0] - cur[0];
    const e2y = next[1] - cur[1];
    const l2 = Math.max(1e-6, Math.hypot(e2x, e2y));
    // Outward unit normals for CCW ring: (ey/l, -ex/l)
    const n1x = e1y / l1, n1y = -e1x / l1;
    const n2x = e2y / l2, n2y = -e2x / l2;
    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-4) {
      bx = n1x;
      by = n1y;
    } else {
      bx /= bl;
      by /= bl;
    }
    const cosHalf = Math.max(0.45, bx * n1x + by * n1y);
    const miter = Math.min(Math.abs(deltaMm) * 1.8, Math.abs(deltaMm) / cosHalf) * Math.sign(deltaMm);
    out.push([round2(cur[0] + bx * miter), round2(cur[1] + by * miter)]);
  }
  if (out.length > 0) out.push([out[0][0], out[0][1]]);
  return out;
}

/** Generate clean closed silhouette rings for 3D solids or parametric woodworking templates */
function resolveWorkpieceSilhouette(
  preset: TemplateSourcePreset,
  solids: SolidModelNode[]
): { ring: [number, number][]; name: string; usedActiveSolids: boolean } {
  const active = solids.filter((s) => s.visible && !s.suppressed && s.boolOp !== "subtract");
  if (preset === "activeSolids" && active.length > 0) {
    // Project primary 3D solid footprint (cylinder, box, or convex hull of all visible solids)
    if (active.length === 1 && active[0].kind === "cylinder") {
      const s = active[0];
      const rx = Math.max(15, s.widthMm * 0.5);
      const ry = Math.max(15, s.depthMm * 0.5);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push([round2(Math.cos(a) * rx), round2(Math.sin(a) * ry)]);
      }
      return { ring: pts, name: `${s.name} (3D Cylinder Footprint)`, usedActiveSolids: true };
    }
    // Collect XY corners of all visible 3D solids & compute clean bounding silhouette
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of active) {
      minX = Math.min(minX, s.xMm - s.widthMm * 0.5);
      maxX = Math.max(maxX, s.xMm + s.widthMm * 0.5);
      minY = Math.min(minY, s.yMm - s.depthMm * 0.5);
      maxY = Math.max(maxY, s.yMm + s.depthMm * 0.5);
    }
    const w = Math.max(40, maxX - minX);
    const d = Math.max(40, maxY - minY);
    const r = Math.min(12, Math.min(w, d) * 0.12);
    const pts = buildRoundedRectRing(w, d, r);
    return { ring: pts, name: `Active 3D Design (${round2(w)}×${round2(d)} mm)`, usedActiveSolids: true };
  }

  if (preset === "guitarBody") {
    // Classic smooth offset double-cutaway electric guitar body (400 × 310 mm)
    const pts: [number, number][] = [];
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const rx = 195;
      const waist = 1 - 0.28 * Math.exp(-Math.pow((Math.cos(t) - 0.05) / 0.34, 2));
      const boutAsym = Math.cos(t) < 0 ? 1.06 : 0.88;
      const horn = Math.cos(t) > 0.42 ? 0.16 * Math.sin((t - 0.2) * 3) : 0;
      const x = Math.cos(t) * rx;
      const y = Math.sin(t) * 142 * waist * boutAsym + horn * 38;
      pts.push([round2(x), round2(y)]);
    }
    return { ring: pts, name: "Electric Guitar Body Template", usedActiveSolids: false };
  }

  if (preset === "curvedApron") {
    // Arched furniture table apron (420 × 110 mm with graceful bottom arch)
    const hw = 210, hh = 55;
    const pts: [number, number][] = [
      [-hw, hh],
      [-hw, -hh],
      [-hw + 48, -hh],
    ];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = -hw + 48 + u * (hw * 2 - 96);
      const y = -hh + Math.sin(u * Math.PI) * 44;
      pts.push([round2(x), round2(y)]);
    }
    pts.push([hw, -hh], [hw, hh], [-hw, hh]);
    return { ring: pts, name: "Arched Table Apron Template", usedActiveSolids: false };
  }

  if (preset === "ovalTable") {
    // Super-ellipse dining/coffee table top (460 × 280 mm)
    const pts: [number, number][] = [];
    const n = 2.4;
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n) * 230;
      const y = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n) * 140;
      pts.push([round2(x), round2(y)]);
    }
    return { ring: pts, name: "Super-Ellipse Table Top", usedActiveSolids: false };
  }

  // Default: Charcuterie Serving Paddle with curved ergonomic handle (420 × 190 mm)
  const pts: [number, number][] = [];
  // Right semicircular/rounded board body + smooth tapered neck + rounded left handle
  const bodyRight = 155;
  const bodyLeft = -65;
  const bodyHalfH = 92;
  const neckX = -105;
  const handleEnd = -205;
  const handleHalfH = 22;
  const cr = 34;

  // Top edge going CCW -> start bottom-left handle, sweep bottom -> right -> top -> left
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.5 + (i / 10) * Math.PI; // left semicircle of handle
    pts.push([round2(handleEnd + handleHalfH + Math.cos(a) * handleHalfH), round2(Math.sin(a) * handleHalfH)]);
  }
  // Bottom neck flare to body
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const x = neckX + u * (bodyLeft - neckX);
    const y = -(handleHalfH + (bodyHalfH - handleHalfH) * (0.5 - 0.5 * Math.cos(u * Math.PI)));
    pts.push([round2(x), round2(y)]);
  }
  // Bottom-right corner arc
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI * 0.5 + (i / 8) * (Math.PI * 0.5);
    pts.push([round2(bodyRight - cr + Math.cos(a) * cr), round2(-bodyHalfH + cr + Math.sin(a) * cr)]);
  }
  // Top-right corner arc
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI * 0.5);
    pts.push([round2(bodyRight - cr + Math.cos(a) * cr), round2(bodyHalfH - cr + Math.sin(a) * cr)]);
  }
  // Top neck flare back to handle
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const x = bodyLeft + u * (neckX - bodyLeft);
    const y = bodyHalfH - (bodyHalfH - handleHalfH) * (0.5 - 0.5 * Math.cos(u * Math.PI));
    pts.push([round2(x), round2(y)]);
  }
  pts.push([pts[0][0], pts[0][1]]);
  return { ring: pts, name: "Charcuterie Paddle Template", usedActiveSolids: false };
}

function buildRoundedRectRing(w: number, d: number, r: number): [number, number][] {
  const hw = w * 0.5, hd = d * 0.5;
  const cr = Math.max(0, Math.min(r, hw * 0.45, hd * 0.45));
  if (cr < 0.5) {
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]];
  }
  const pts: [number, number][] = [];
  const corners: Array<[number, number, number, number]> = [
    [hw - cr, -hd + cr, -Math.PI * 0.5, 0],
    [hw - cr, hd - cr, 0, Math.PI * 0.5],
    [-hw + cr, hd - cr, Math.PI * 0.5, Math.PI],
    [-hw + cr, -hd + cr, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (a1 - a0);
      pts.push([round2(cx + Math.cos(a) * cr), round2(cy + Math.sin(a) * cr)]);
    }
  }
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

/** Build a 4-in-1 Corner Radius Jig ring with 4 distinct corner radii [BL, BR, TR, TL]. */
function buildCornerRadiusJigRing(sizeMm: number, radii: [number, number, number, number]): [number, number][] {
  const h = sizeMm * 0.5;
  const clampR = (r: number) => Math.max(4, Math.min(h * 0.65, r));
  const [rBL, rBR, rTR, rTL] = radii.map(clampR);
  const pts: [number, number][] = [];
  const corners: Array<[number, number, number, number, number]> = [
    [h - rBR, -h + rBR, rBR, -Math.PI * 0.5, 0],
    [h - rTR, h - rTR, rTR, 0, Math.PI * 0.5],
    [-h + rTL, h - rTL, rTL, Math.PI * 0.5, Math.PI],
    [-h + rBL, -h + rBL, rBL, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cy, r, a0, a1] of corners) {
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (i / 10) * (a1 - a0);
      pts.push([round2(cx + Math.cos(a) * r), round2(cy + Math.sin(a) * r)]);
    }
  }
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

/** Extract clean centered scaled closed/open contours from imported SVG/DXF or Design sketches */
function extractContoursFromVectorShapes(
  sourceShapes: VectorShape[],
  scalePct: number
): [number, number][][] {
  const usable = sourceShapes.filter((s) => s.visible && !s.construction && (s.sketchPlane ?? "XY") === "XY");
  const rawPolys = usable.map((s) => shapeToPolylineMm(s)).filter((p) => p.length >= 3);
  if (rawPolys.length === 0) return [];

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const poly of rawPolys) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const scale = Math.max(0.1, Math.min(5.0, scalePct / 100));

  return rawPolys.map((poly) => {
    const scaled: [number, number][] = poly.map(([x, y]) => [
      round2((x - cx) * scale),
      round2((y - cy) * scale),
    ]);
    if (
      scaled.length >= 3 &&
      Math.hypot(scaled[0][0] - scaled[scaled.length - 1][0], scaled[0][1] - scaled[scaled.length - 1][1]) > 0.2
    ) {
      scaled.push([scaled[0][0], scaled[0][1]]);
    }
    return scaled;
  });
}

export function buildTemplateJigResult(
  cfg: TemplateJigConfig,
  solidModels: SolidModelNode[],
  designSketches: VectorShape[] = []
): TemplateJigResult {
  const stamp = Date.now();
  let seq = 1;
  const thick = Math.max(6, cfg.templateThickMm);

  // 1. 3D / SVG / DXF -> Router Template Slicer with Brass Guide-Bushing Compensation
  if (cfg.mode === "slicer3d") {
    let workpieceOutlines: [number, number][][] = [];
    let templateName = "";
    let missingSourceNotice: string | null = null;

    if (cfg.sourcePreset === "customFile") {
      const contours = extractContoursFromVectorShapes(cfg.customShapes, cfg.customScalePct);
      if (contours.length > 0) {
        workpieceOutlines = contours;
        templateName = cfg.customFileName || `Imported SVG/DXF (${contours.length} contours)`;
      } else {
        missingSourceNotice = "Click '+ Import SVG / DXF' above to load your own custom routing contour (showing Charcuterie Paddle until a file is loaded).";
      }
    } else if (cfg.sourcePreset === "activeSketches") {
      const contours = extractContoursFromVectorShapes(designSketches, cfg.customScalePct);
      if (contours.length > 0) {
        workpieceOutlines = contours;
        templateName = `Design 2D Sketches (${contours.length} contours)`;
      } else {
        missingSourceNotice = "No visible 2D XY sketches found in Design tab yet (showing Charcuterie Paddle until sketches are drawn).";
      }
    }

    if (workpieceOutlines.length === 0) {
      const sil = resolveWorkpieceSilhouette(
        cfg.sourcePreset === "customFile" || cfg.sourcePreset === "activeSketches" ? "charcuteriePaddle" : cfg.sourcePreset,
        solidModels
      );
      if (cfg.sourcePreset === "activeSolids" && !sil.usedActiveSolids) {
        missingSourceNotice = "No 3D solids found in Design tab yet — showing Charcuterie Paddle preview. Create/import a 3D body in Design to slice it!";
      }
      let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
      for (const [px, py] of sil.ring) {
        if (px < sMinX) sMinX = px;
        if (px > sMaxX) sMaxX = px;
        if (py < sMinY) sMinY = py;
        if (py > sMaxY) sMaxY = py;
      }
      const scx = (sMinX + sMaxX) * 0.5;
      const scy = (sMinY + sMaxY) * 0.5;
      const scale = Math.max(0.1, Math.min(5.0, cfg.customScalePct / 100));
      workpieceOutlines = [sil.ring.map(([px, py]) => [round2((px - scx) * scale), round2((py - scy) * scale)])];
      templateName = sil.name;
    }

    // Sort contours largest-area first so outer perimeter comes first and interior cutouts get inner pocket ops
    const sortedWithArea = workpieceOutlines
      .map((ring) => ({ ring, area: Math.abs(signedArea(ring.slice(0, -1))) }))
      .sort((a, b) => b.area - a.area);
    workpieceOutlines = sortedWithArea.map((x) => x.ring);

    const rawOffset = cfg.useGuideBushing ? round2((cfg.bushingOdMm - cfg.routerBitDiamMm) * 0.5) : 0;
    const signedOffset = cfg.cutSide === "outside" ? -rawOffset : rawOffset;
    const templateRings = workpieceOutlines.map((ring, idx) => {
      // Primary outer contour uses signedOffset; interior cutout holes invert sign so inside pockets expand cleanly!
      const delta = idx === 0 ? signedOffset : -signedOffset;
      return offsetClosedRing(ring, delta);
    });

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const ring of [...workpieceOutlines, ...templateRings]) {
      for (const [px, py] of ring) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
    const bw = round2(Math.max(60, maxX - minX));
    const bd = round2(Math.max(60, maxY - minY));

    const shapes: VectorShape[] = [];
    const outerCutIds: string[] = [];
    const innerCutIds: string[] = [];
    const drillIds: string[] = [];
    const vcarveIds: string[] = [];

    templateRings.forEach((ring, idx) => {
      const tId = `tpl-out-${stamp}-${seq++}`;
      shapes.push({
        id: tId,
        name: idx === 0 ? `${templateName} (MDF Template)` : `Interior Cutout #${idx}`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: bw,
        heightMm: bd,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: ring.length,
        points: ring,
        depthMm: thick,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      if (idx === 0) outerCutIds.push(tId);
      else innerCutIds.push(tId);
    });

    if (cfg.includePinHoles) {
      const spanX = Math.min(bw * 0.24, 65);
      for (const [idx, px] of [[-spanX], [spanX]].entries()) {
        const pid = `tpl-pin-${stamp}-${seq++}`;
        shapes.push({
          id: pid,
          name: `Registration Pin ${idx + 1} (Ø${cfg.pinDiamMm} mm)`,
          kind: "circle",
          visible: true,
          xMm: round2(px[0]),
          yMm: 0,
          widthMm: cfg.pinDiamMm,
          heightMm: cfg.pinDiamMm,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 24,
          depthMm: thick,
          role: "carve",
          sketchPlane: "XY",
          sketchZMm: 0,
        });
        drillIds.push(pid);
      }
    }

    if (cfg.engraveCenterlines) {
      const ch1 = `tpl-cx-${stamp}-${seq++}`;
      const ch2 = `tpl-cy-${stamp}-${seq++}`;
      const lenX = Math.min(bw * 0.34, 90);
      const lenY = Math.min(bd * 0.34, 55);
      shapes.push(
        {
          id: ch1,
          name: "Centerline X",
          kind: "polyline",
          visible: true,
          xMm: 0,
          yMm: 0,
          widthMm: lenX * 2,
          heightMm: 1,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 2,
          points: [[-round2(lenX), 0], [round2(lenX), 0]],
          depthMm: 0.6,
          role: "vcarve",
          sketchPlane: "XY",
          sketchZMm: 0,
        },
        {
          id: ch2,
          name: "Centerline Y",
          kind: "polyline",
          visible: true,
          xMm: 0,
          yMm: 0,
          widthMm: 1,
          heightMm: lenY * 2,
          rotationDeg: 0,
          cornerRadiusMm: 0,
          sides: 2,
          points: [[0, -round2(lenY)], [0, round2(lenY)]],
          depthMm: 0.6,
          role: "vcarve",
          sketchPlane: "XY",
          sketchZMm: 0,
        }
      );
      vcarveIds.push(ch1, ch2);
    }

    if (cfg.engraveSpecLabel) {
      const lid = `tpl-lbl-${stamp}-${seq++}`;
      const lblText = cfg.useGuideBushing
        ? `BUSH ${cfg.bushingOdMm} / BIT ${cfg.routerBitDiamMm} (${signedOffset >= 0 ? "+" : ""}${signedOffset}mm)`
        : "FLUSH-TRIM 1:1 TEMPLATE";
      shapes.push({
        id: lid,
        name: "Engraved Template Spec",
        kind: "text",
        visible: true,
        xMm: 0,
        yMm: round2(bd * 0.16),
        widthMm: Math.min(bw * 0.55, 160),
        heightMm: 8,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: lblText,
        depthMm: 0.6,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      vcarveIds.push(lid);
    }

    const ops: WoodworkingOperationSpec[] = [];
    if (vcarveIds.length > 0) {
      ops.push({
        name: "1. Engrave Centerlines & Bushing Spec (60° V-Bit)",
        strategy: "VCarve",
        toolNumber: 15,
        maxCutDepthMm: 0.6,
        selectedSketchIds: vcarveIds,
      });
    }
    if (drillIds.length > 0) {
      ops.push({
        name: `2. Registration Dowel Pin Holes (Ø${cfg.pinDiamMm} mm)`,
        strategy: "Drilling",
        toolNumber: 1,
        maxCutDepthMm: round2(thick + 0.3),
        selectedSketchIds: drillIds,
      });
    }
    if (innerCutIds.length > 0) {
      ops.push({
        name: `3. Interior Template Cutouts (${innerCutIds.length}× · ${thick} mm)`,
        strategy: "Contour2D",
        toolNumber: 1,
        maxCutDepthMm: round2(thick + 0.3),
        rampEnabled: true,
        selectedSketchIds: innerCutIds,
      });
    }
    ops.push({
      name: `${innerCutIds.length > 0 ? "4" : "3"}. Cut MDF/Acrylic Router Template (${thick} mm + Tabs)`,
      strategy: "Contour2D",
      toolNumber: 1,
      maxCutDepthMm: round2(thick + 0.3),
      tabsEnabled: true,
      tabCount: 4,
      tabHeightMm: 2.2,
      rampEnabled: true,
      selectedSketchIds: outerCutIds,
    });

    const notes = [
      cfg.useGuideBushing
        ? `Template contour auto-compensated by ${signedOffset >= 0 ? "+" : ""}${signedOffset} mm for a Ø${cfg.bushingOdMm} mm guide bushing + Ø${cfg.routerBitDiamMm} mm router bit (${cfg.cutSide} profile).`
        : "Flush-Trim 1:1 mode: template matches finished workpiece dimension exactly (use with a pattern/flush-trim bearing bit).",
      "Cut from 1/2\" (12 mm) MDF or 1/4\" cast acrylic; double-sided tape + registration pins guarantee repeatable routing.",
    ];
    if (missingSourceNotice) notes.unshift(missingSourceNotice);

    return {
      summary: `${templateName} · ${cfg.useGuideBushing ? `Guide-Bushing Offset ${signedOffset >= 0 ? "+" : ""}${signedOffset} mm` : "1:1 Flush-Trim"}`,
      notes,
      bushingOffsetMm: signedOffset,
      workpieceOutlines,
      shapes,
      boundsW: bw,
      boundsD: bd,
      payload: {
        title: `Router Template: ${templateName}`,
        jobPatch: { widthMm: round2(bw + 30), depthMm: round2(bd + 30), thicknessMm: thick, material: "MdfPlywood" },
        shapes,
        operations: ops,
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 1B. Bent-Lamination Stacked Male + Female MDF Bending Forms (with Springback Compensation!)
  if (cfg.mode === "bendingForm") {
    const targetR = Math.max(80, cfg.bendFormRadiusMm);
    const springPct = Math.max(0, Math.min(20, cfg.bendFormSpringbackPct));
    // Over-bend form radius slightly tighter to counteract springback!
    const formR = round2(targetR / (1 + springPct / 100));
    const lamT = Math.max(3, Math.min(35, cfg.bendFormLamThickMm));
    const angleDeg = Math.max(40, Math.min(160, cfg.bendFormAngleDeg));
    const halfAng = ((angleDeg * 0.5) * Math.PI) / 180;
    const formBaseH = 65;
    const maleOuterR = formR;
    const femaleInnerR = round2(formR + lamT);
    const femaleOuterR = round2(femaleInnerR + 55);
    const segs = 32;

    // Male inner form (centered at Y = 0, arcing upward)
    const malePts: [number, number][] = [];
    const chordHalf = Math.sin(halfAng) * maleOuterR;
    const baseY = Math.cos(halfAng) * maleOuterR - formBaseH;
    malePts.push([-round2(chordHalf), round2(baseY)], [round2(chordHalf), round2(baseY)]);
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.5 - halfAng + (i / segs) * (halfAng * 2);
      malePts.push([round2(Math.cos(a) * maleOuterR), round2(Math.sin(a) * maleOuterR)]);
    }
    malePts.push([malePts[0][0], malePts[0][1]]);

    // Female outer clamping caul (placed cleanly above male form with 22 mm nesting gap)
    const gapY = 24;
    const femalePts: [number, number][] = [];
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * 0.5 - halfAng + (i / segs) * (halfAng * 2);
      femalePts.push([round2(Math.cos(a) * femaleInnerR), round2(Math.sin(a) * femaleInnerR + gapY)]);
    }
    for (let i = segs; i >= 0; i--) {
      const a = Math.PI * 0.5 - halfAng + (i / segs) * (halfAng * 2);
      femalePts.push([round2(Math.cos(a) * femaleOuterR), round2(Math.sin(a) * femaleOuterR + gapY)]);
    }
    femalePts.push([femalePts[0][0], femalePts[0][1]]);

    // Center both forms neatly around (0, 0)
    const allPts = [...malePts, ...femalePts];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of allPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const maleCentered: [number, number][] = malePts.map(([x, y]) => [round2(x - cx), round2(y - cy)]);
    const femaleCentered: [number, number][] = femalePts.map(([x, y]) => [round2(x - cx), round2(y - cy)]);

    const bw = round2(maxX - minX);
    const bd = round2(maxY - minY);
    const shapes: VectorShape[] = [];
    const mId = `jig-bf-m-${stamp}-${seq++}`;
    const fId = `jig-bf-f-${stamp}-${seq++}`;
    const pinIds: string[] = [];

    shapes.push(
      {
        id: mId,
        name: `Male Bending Form (R=${formR} mm)`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: bw,
        heightMm: bd * 0.5,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: maleCentered.length,
        points: maleCentered,
        depthMm: thick,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      },
      {
        id: fId,
        name: `Female Clamping Form (R=${femaleInnerR} mm)`,
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: bw,
        heightMm: bd * 0.5,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: femaleCentered.length,
        points: femaleCentered,
        depthMm: thick,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      }
    );

    // Alignment dowel holes (Ø8 mm) to stack 3–5 layers of MDF squarely!
    const pinYMale = round2(baseY + formBaseH * 0.55 - cy);
    const pinSpan = Math.min(chordHalf * 0.55, 70);
    for (const px of [-pinSpan, pinSpan]) {
      const pid = `jig-bf-pin-${stamp}-${seq++}`;
      shapes.push({
        id: pid,
        name: "MDF Stack Alignment Dowel (Ø8mm)",
        kind: "circle",
        visible: true,
        xMm: round2(px),
        yMm: pinYMale,
        widthMm: 8.0,
        heightMm: 8.0,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 20,
        depthMm: thick,
        role: "carve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      pinIds.push(pid);
    }

    return {
      summary: `Male + Female Bent-Lamination Forms · Form R=${formR} mm (${springPct}% springback comp for R${targetR} mm · ${lamT} mm stack)`,
      notes: [
        `Springback compensated: cuts form at R=${formR} mm so a ${lamT} mm multi-ply glue-up relaxes back to target R=${targetR} mm.`,
        "Cut 3–5 identical MDF pairs and align with Ø8 mm dowels through the registration holes for a rock-solid wide bending form.",
      ],
      bushingOffsetMm: 0,
      shapes,
      boundsW: bw,
      boundsD: bd,
      payload: {
        title: `Bent-Lamination Forms (R${targetR} mm · ${angleDeg}°)`,
        jobPatch: { widthMm: round2(bw + 30), depthMm: round2(bd + 30), thicknessMm: thick, material: "MdfPlywood" },
        shapes,
        operations: [
          { name: "1. Drill Ø8 mm MDF Stack Alignment Holes", strategy: "Drilling", toolNumber: 5, maxCutDepthMm: round2(thick + 0.3), selectedSketchIds: pinIds },
          { name: `2. Cut Male & Female Bending Forms (${thick} mm + Tabs)`, strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), tabsEnabled: true, tabCount: 4, tabHeightMm: 2.5, rampEnabled: true, selectedSketchIds: [mId, fId] },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 2. 4-in-1 Corner Radius Template Jig
  if (cfg.mode === "cornerRadiusJig") {
    const sz = Math.max(110, Math.min(280, cfg.cornerJigSizeMm));
    const ring = buildCornerRadiusJigRing(sz, cfg.cornerRadiiMm);
    const shapes: VectorShape[] = [];
    const outId = `jig-cr-out-${stamp}-${seq++}`;
    const gripId = `jig-cr-grip-${stamp}-${seq++}`;
    const lblIds: string[] = [];

    shapes.push(
      {
        id: outId,
        name: "4-in-1 Corner Radius Jig",
        kind: "polyline",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: sz,
        heightMm: sz,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: ring.length,
        points: ring,
        depthMm: thick,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      },
      {
        id: gripId,
        name: "Center Finger Grip Hole",
        kind: "circle",
        visible: true,
        xMm: 0,
        yMm: 0,
        widthMm: 30,
        heightMm: 30,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 32,
        depthMm: thick,
        role: "cutout",
        sketchPlane: "XY",
        sketchZMm: 0,
      }
    );

    const offsets: Array<[number, number, number]> = [
      [-sz * 0.28, -sz * 0.28, cfg.cornerRadiiMm[0]],
      [sz * 0.28, -sz * 0.28, cfg.cornerRadiiMm[1]],
      [sz * 0.28, sz * 0.28, cfg.cornerRadiiMm[2]],
      [-sz * 0.28, sz * 0.28, cfg.cornerRadiiMm[3]],
    ];
    offsets.forEach(([lx, ly, rVal], idx) => {
      const lid = `jig-cr-lbl-${stamp}-${seq++}`;
      shapes.push({
        id: lid,
        name: `Corner Label R${rVal}`,
        kind: "text",
        visible: true,
        xMm: round2(lx),
        yMm: round2(ly),
        widthMm: 26,
        heightMm: 9,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: `R${rVal}`,
        depthMm: 0.6,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      lblIds.push(lid);
      void idx;
    });

    return {
      summary: `4-in-1 Corner Radius Template (R${cfg.cornerRadiiMm.join(" / R")} mm) · ${sz}×${sz} mm`,
      notes: [
        "Use with a flush-trim bearing router bit to route identical repeatable rounded corners on tabletops & cutting boards.",
        "Cut from 1/4\"–1/2\" MDF, HDPE, or cast acrylic for ultra-smooth bearing tracking.",
      ],
      bushingOffsetMm: 0,
      shapes,
      boundsW: sz,
      boundsD: sz,
      payload: {
        title: `Corner Radius Jig (R${cfg.cornerRadiiMm.join("/")})`,
        jobPatch: { widthMm: sz + 30, depthMm: sz + 30, thicknessMm: thick, material: "MdfPlywood" },
        shapes,
        operations: [
          { name: "1. Engrave Radius Labels (60° V-Bit)", strategy: "VCarve", toolNumber: 15, maxCutDepthMm: 0.6, selectedSketchIds: lblIds },
          { name: "2. Cut Center Finger Grip Hole", strategy: "Pocket2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), rampEnabled: true, selectedSketchIds: [gripId] },
          { name: "3. Cut Outer 4-Radius Profile (Tabs)", strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), tabsEnabled: true, tabCount: 4, tabHeightMm: 2.0, rampEnabled: true, selectedSketchIds: [outId] },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 3. 35 mm European Concealed Cup-Hinge Drill Jig
  if (cfg.mode === "euroHingeJig") {
    const W = 120, D = 90;
    const cupY = round2(-D * 0.5 + cfg.hingeEdgeOffsetMm);
    const pilotY = round2(cupY + 9.5);
    const outId = `jig-eh-out-${stamp}-${seq++}`;
    const cupId = `jig-eh-cup-${stamp}-${seq++}`;
    const p1Id = `jig-eh-p1-${stamp}-${seq++}`;
    const p2Id = `jig-eh-p2-${stamp}-${seq++}`;
    const fenceId = `jig-eh-fence-${stamp}-${seq++}`;
    const shapes: VectorShape[] = [
      { id: outId, name: "Euro Hinge Jig Body", kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: W, heightMm: D, rotationDeg: 0, cornerRadiusMm: 6, sides: 4, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      { id: cupId, name: `35 mm Forstner Guide Bore`, kind: "circle", visible: true, xMm: 0, yMm: cupY, widthMm: cfg.hingeCupDiamMm, heightMm: cfg.hingeCupDiamMm, rotationDeg: 0, cornerRadiusMm: 0, sides: 36, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
      { id: p1Id, name: "Hinge Screw Pilot L", kind: "circle", visible: true, xMm: -22.5, yMm: pilotY, widthMm: 3.2, heightMm: 3.2, rotationDeg: 0, cornerRadiusMm: 0, sides: 16, depthMm: thick, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
      { id: p2Id, name: "Hinge Screw Pilot R", kind: "circle", visible: true, xMm: 22.5, yMm: pilotY, widthMm: 3.2, heightMm: 3.2, rotationDeg: 0, cornerRadiusMm: 0, sides: 16, depthMm: thick, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
      { id: fenceId, name: "Door Edge Stop Strip Dado", kind: "rect", visible: true, xMm: 0, yMm: round2(-D * 0.5 + 4), widthMm: W, heightMm: 8, rotationDeg: 0, cornerRadiusMm: 0, sides: 4, depthMm: 4, role: "carve", sketchPlane: "XY", sketchZMm: 0 },
    ];
    return {
      summary: `35 mm European Cup-Hinge Portable Drill Jig (${cfg.hingeEdgeOffsetMm} mm edge inset · 45 mm screw centers)`,
      notes: [
        "Glue an 8 mm hardwood fence strip into the bottom edge dado to hook squarely onto any cabinet door edge.",
        "Guides a 35 mm Forstner bit (or 5/8\" router bushing) at the exact 22.5 mm Blum/Salice standard setback.",
      ],
      bushingOffsetMm: 0,
      shapes,
      boundsW: W,
      boundsD: D,
      payload: {
        title: "35 mm Euro Cup-Hinge Jig",
        jobPatch: { widthMm: W + 30, depthMm: D + 30, thicknessMm: thick, material: "MdfPlywood" },
        shapes,
        operations: [
          { name: "1. Fence Registration Dado (4 mm)", strategy: "Pocket2D", toolNumber: 1, maxCutDepthMm: 4, selectedSketchIds: [fenceId] },
          { name: "2. 35 mm Cup Guide Bore + Screw Pilots", strategy: "Pocket2D", toolNumber: 4, maxCutDepthMm: round2(thick + 0.3), rampEnabled: true, selectedSketchIds: [cupId, p1Id, p2Id] },
          { name: "3. Cut Jig Body Outline (Tabs)", strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), tabsEnabled: true, tabCount: 4, tabHeightMm: 2.0, selectedSketchIds: [outId] },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 4. CNC T-Track Hold-Down Clamps (Batch)
  if (cfg.mode === "holdDownClamps") {
    const cnt = Math.max(1, Math.min(8, Math.round(cfg.clampCount)));
    const L = Math.max(90, cfg.clampLengthMm);
    const W = 38;
    const gap = 14;
    const shapes: VectorShape[] = [];
    const slotIds: string[] = [];
    const outIds: string[] = [];

    for (let i = 0; i < cnt; i++) {
      const cy = round2((i - (cnt - 1) * 0.5) * (W + gap));
      const oId = `jig-clp-o-${stamp}-${seq++}`;
      const sId = `jig-clp-s-${stamp}-${seq++}`;
      shapes.push(
        { id: oId, name: `Hold-Down Clamp #${i + 1}`, kind: "rect", visible: true, xMm: 0, yMm: cy, widthMm: L, heightMm: W, rotationDeg: 0, cornerRadiusMm: 10, sides: 4, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
        { id: sId, name: `T-Bolt Slot #${i + 1}`, kind: "rect", visible: true, xMm: -6, yMm: cy, widthMm: round2(L * 0.48), heightMm: cfg.clampBoltDiamMm, rotationDeg: 0, cornerRadiusMm: round2(cfg.clampBoltDiamMm * 0.48), sides: 4, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 }
      );
      outIds.push(oId);
      slotIds.push(sId);
    }

    const totalD = round2(cnt * W + (cnt - 1) * gap);
    return {
      summary: `${cnt}× CNC T-Track Hold-Down Clamps (${L}×${W} mm · ${cfg.clampBoltDiamMm} mm bolt slot)`,
      notes: [
        "Cut from 18 mm Baltic Birch or scrap hardwood — wooden clamps never destroy expensive carbide bits if grazed!",
        `Center slot (${cfg.clampBoltDiamMm} mm wide) fits standard 1/4"-20, 5/16"-18, or M6/M8 T-track bolts.`,
      ],
      bushingOffsetMm: 0,
      shapes,
      boundsW: L,
      boundsD: totalD,
      payload: {
        title: `CNC Hold-Down Clamps (${cnt}×)`,
        jobPatch: { widthMm: L + 30, depthMm: totalD + 30, thicknessMm: thick, material: "MdfPlywood" },
        shapes,
        operations: [
          { name: `1. Cut ${cnt}× T-Bolt Center Slots`, strategy: "Pocket2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), rampEnabled: true, selectedSketchIds: slotIds },
          { name: `2. Cut ${cnt}× Clamp Profiles (Tabs)`, strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), tabsEnabled: true, tabCount: 2, tabHeightMm: 2.5, rampEnabled: true, selectedSketchIds: outIds },
        ],
        replaceExisting: true,
        targetStep: "toolpaths",
      },
    };
  }

  // 5. Circle-Cutting Router Compass Jig
  const baseD = Math.max(100, cfg.compassBaseDiamMm);
  const minR = Math.max(55, cfg.compassMinRadiusMm);
  const maxR = Math.max(minR + 40, cfg.compassMaxRadiusMm);
  const step = Math.max(8, cfg.compassStepMm);
  const armLen = round2(maxR + baseD * 0.5 + 24);
  const armW = 68;
  const shapes: VectorShape[] = [];
  const pinIds: string[] = [];

  const bodyId = `jig-cmp-body-${stamp}-${seq++}`;
  const bitHoleId = `jig-cmp-bit-${stamp}-${seq++}`;
  const bitCx = round2(-armLen * 0.5 + baseD * 0.5);

  shapes.push(
    { id: bodyId, name: "Router Compass Baseplate", kind: "rect", visible: true, xMm: 0, yMm: 0, widthMm: armLen, heightMm: Math.max(armW, baseD * 0.72), rotationDeg: 0, cornerRadiusMm: 28, sides: 4, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 },
    { id: bitHoleId, name: "Router Bit Clearance Bore (Ø38mm)", kind: "circle", visible: true, xMm: bitCx, yMm: 0, widthMm: 38, heightMm: 38, rotationDeg: 0, cornerRadiusMm: 0, sides: 32, depthMm: thick, role: "cutout", sketchPlane: "XY", sketchZMm: 0 }
  );

  for (let r = minR; r <= maxR + 0.1; r += step) {
    const pid = `jig-cmp-pin-${stamp}-${seq++}`;
    shapes.push({
      id: pid,
      name: `Pivot Pin R=${Math.round(r)} mm`,
      kind: "circle",
      visible: true,
      xMm: round2(bitCx + r),
      yMm: 0,
      widthMm: 6.35,
      heightMm: 6.35,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 18,
      depthMm: thick,
      role: "carve",
      sketchPlane: "XY",
      sketchZMm: 0,
    });
    pinIds.push(pid);
  }

  const totalH = Math.max(armW, baseD * 0.72);
  return {
    summary: `Circle-Cutting Router Compass (${pinIds.length} pivot radii · R${minR}..R${maxR} mm · ${step} mm steps)`,
    notes: [
      "Mount your plunge router centered over the Ø38 mm bit bore; drop a 1/4\" dowel pin into any radius hole to cut perfect circles.",
      "Great for round tabletops, speaker cutouts, lazy Susans, and clock blanks.",
    ],
    bushingOffsetMm: 0,
    shapes,
    boundsW: armLen,
    boundsD: round2(totalH),
    payload: {
      title: `Circle-Cutting Router Compass (R${minR}–R${maxR})`,
      jobPatch: { widthMm: round2(armLen + 30), depthMm: round2(totalH + 30), thicknessMm: thick, material: "MdfPlywood" },
      shapes,
      operations: [
        { name: `1. Drill ${pinIds.length}× 1/4" Pivot Radius Holes`, strategy: "Drilling", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), selectedSketchIds: pinIds },
        { name: "2. Cut Ø38 mm Router Bit Clearance Bore", strategy: "Pocket2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), rampEnabled: true, selectedSketchIds: [bitHoleId] },
        { name: "3. Cut Compass Baseplate Outline (Tabs)", strategy: "Contour2D", toolNumber: 1, maxCutDepthMm: round2(thick + 0.3), tabsEnabled: true, tabCount: 4, tabHeightMm: 2.0, rampEnabled: true, selectedSketchIds: [bodyId] },
      ],
      replaceExisting: true,
      targetStep: "toolpaths",
    },
  };
}
