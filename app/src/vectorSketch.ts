import { evalParamExpr } from "./parametricCad";

export type VectorShapeKind = "rect" | "circle" | "polygon" | "polyline" | "text" | "arc" | "spline";
export type VectorRole = "carve" | "cutout" | "vcarve" | "model3d";
export type SketchPlaneAxis = "XY" | "XZ" | "YZ";

export interface VectorShape {
  id: string;
  name: string;
  kind: VectorShapeKind;
  visible: boolean;
  /** Dashed orange reference geometry (ignored by 3D extrude / CAM cut) */
  construction?: boolean;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  cornerRadiusMm: number;
  /** Optional 45° corner chamfer distance (mm) for rectangles, polygons, and polylines */
  chamferMm?: number;
  /** Optional CNC internal corner relief (dogbone = 45° diagonal, tbone = horizontal wall relief) */
  dogboneMode?: "none" | "dogbone" | "tbone";
  /** Endmill diameter (mm) used to size dogbone / T-bone corner reliefs */
  dogboneToolDiamMm?: number;
  sides: number;
  points?: [number, number][];
  text?: string;
  depthMm: number;
  role: VectorRole;
  /** Orientation of the sketch plane: XY (top/floor, default), XZ (front vertical), YZ (right vertical) */
  sketchPlane?: SketchPlaneAxis;
  /** Offset along the plane normal (Z for XY, Y for XZ, X for YZ) */
  sketchZMm?: number;
  /** Optional parametric expressions keyed by field name (e.g. widthMm: "stock_w - wall * 2") */
  paramExprs?: Record<string, string>;
}

/**
 * Evaluate any parametric expressions bound to a VectorShape against the live parameter environment.
 */
export function resolveVectorShape(shape: VectorShape, env: Record<string, number>): VectorShape {
  const exprs = shape.paramExprs;
  if (!exprs || Object.keys(exprs).length === 0) return shape;
  const next = { ...shape };
  if (exprs.xMm) next.xMm = evalParamExpr(exprs.xMm, env, shape.xMm);
  if (exprs.yMm) next.yMm = evalParamExpr(exprs.yMm, env, shape.yMm);
  if (exprs.widthMm) next.widthMm = Math.max(0.5, evalParamExpr(exprs.widthMm, env, shape.widthMm));
  if (exprs.heightMm) next.heightMm = Math.max(0.5, evalParamExpr(exprs.heightMm, env, shape.heightMm));
  if (exprs.rotationDeg) next.rotationDeg = evalParamExpr(exprs.rotationDeg, env, shape.rotationDeg);
  if (exprs.cornerRadiusMm) next.cornerRadiusMm = Math.max(0, evalParamExpr(exprs.cornerRadiusMm, env, shape.cornerRadiusMm));
  if (exprs.depthMm) next.depthMm = Math.max(0.5, evalParamExpr(exprs.depthMm, env, shape.depthMm));
  if (exprs.sketchZMm) next.sketchZMm = evalParamExpr(exprs.sketchZMm, env, shape.sketchZMm ?? 0);
  return next;
}

/**
 * Create a concentric inward/outward offset copy of a sketch shape (supports primitives AND arbitrary polylines/splines!).
 */
export function createOffsetVectorShape(shape: VectorShape, offsetMm: number): VectorShape {
  if ((shape.kind === "polyline" || shape.kind === "spline") && shape.points && shape.points.length >= 2) {
    const pts = shape.points;
    const closed =
      pts.length >= 4 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.75;
    const ring = closed ? pts.slice(0, pts.length - 1) : pts;
    const n = ring.length;
    // Determine winding so +offsetMm always expands outward for closed loops
    let signedA = 0;
    if (closed) {
      for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % n];
        signedA += a[0] * b[1] - b[0] * a[1];
      }
    }
    const sign = closed && signedA < 0 ? -1 : 1;
    const segNormal = (a: [number, number], b: [number, number]): [number, number] => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.max(1e-6, Math.hypot(dx, dy));
      // For CCW loop, outward normal is (dy, -dx)
      return [(dy / len) * sign, (-dx / len) * sign];
    };
    const nextPts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const prev = closed ? ring[(i - 1 + n) % n] : i > 0 ? ring[i - 1] : null;
      const cur = ring[i];
      const next = closed ? ring[(i + 1) % n] : i < n - 1 ? ring[i + 1] : null;
      let nx = 0, ny = 0, scale = 1;
      if (prev && next) {
        const n1 = segNormal(prev, cur);
        const n2 = segNormal(cur, next);
        const bx = n1[0] + n2[0];
        const by = n1[1] + n2[1];
        const bLen = Math.hypot(bx, by);
        if (bLen > 1e-4) {
          nx = bx / bLen;
          ny = by / bLen;
          const dot = Math.max(0.4, nx * n1[0] + ny * n1[1]);
          scale = Math.min(2.4, 1 / dot);
        } else {
          nx = n1[0];
          ny = n1[1];
        }
      } else if (next) {
        [nx, ny] = segNormal(cur, next);
      } else if (prev) {
        [nx, ny] = segNormal(prev, cur);
      }
      nextPts.push([
        Number((cur[0] + nx * offsetMm * scale).toFixed(2)),
        Number((cur[1] + ny * offsetMm * scale).toFixed(2)),
      ]);
    }
    if (closed && nextPts.length > 0) nextPts.push([...nextPts[0]]);
    const xs = nextPts.map((p) => p[0]);
    const ys = nextPts.map((p) => p[1]);
    return {
      ...shape,
      id: `vec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: `${shape.name} Offset (${offsetMm >= 0 ? "+" : ""}${offsetMm})`,
      widthMm: Math.max(1, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
      heightMm: Math.max(1, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
      points: nextPts,
      paramExprs: undefined,
    };
  }
  const newW = Math.max(1, Number((shape.widthMm + offsetMm * 2).toFixed(2)));
  const newH = Math.max(1, Number((shape.heightMm + offsetMm * 2).toFixed(2)));
  const newR = shape.cornerRadiusMm > 0 ? Math.max(0, Number((shape.cornerRadiusMm + offsetMm).toFixed(2))) : 0;
  return {
    ...shape,
    id: `vec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: `${shape.name} Offset (${offsetMm >= 0 ? "+" : ""}${offsetMm})`,
    widthMm: newW,
    heightMm: newH,
    cornerRadiusMm: newR,
    paramExprs: undefined,
  };
}

/**
 * Compute points along a circular 3-point arc passing through p1 (start), p3 (through/bulge), p2 (end).
 * Falls back to a straight segment if the 3 points are nearly collinear.
 */
export function computeThreePointArc(
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  segs = 36
): { points: [number, number][]; center: [number, number] | null; radius: number } {
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const [x3, y3] = p3;
  const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  if (Math.abs(d) < 1e-4) {
    return { points: [p1, p3, p2], center: null, radius: 0 };
  }
  const ux =
    ((x1 * x1 + y1 * y1) * (y2 - y3) +
      (x2 * x2 + y2 * y2) * (y3 - y1) +
      (x3 * x3 + y3 * y3) * (y1 - y2)) /
    d;
  const uy =
    ((x1 * x1 + y1 * y1) * (x3 - x2) +
      (x2 * x2 + y2 * y2) * (x1 - x3) +
      (x3 * x3 + y3 * y3) * (x2 - x1)) /
    d;
  const r = Math.hypot(x1 - ux, y1 - uy);
  if (!Number.isFinite(r) || r > 50000) {
    return { points: [p1, p3, p2], center: null, radius: 0 };
  }
  const a1 = Math.atan2(y1 - uy, x1 - ux);
  const a2 = Math.atan2(y2 - uy, x2 - ux);
  const a3 = Math.atan2(y3 - uy, x3 - ux);

  const normPos = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const d12 = normPos(a2 - a1);
  const d13 = normPos(a3 - a1);
  // If p3 lies on the CCW sweep from a1 to a2, sweep CCW (+d12); otherwise sweep CW (-(2pi - d12))
  const sweep = d13 <= d12 ? d12 : -(Math.PI * 2 - d12);

  const pts: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a1 + (i / segs) * sweep;
    pts.push([ux + r * Math.cos(a), uy + r * Math.sin(a)]);
  }
  return { points: pts, center: [ux, uy], radius: r };
}

/**
 * Returns true if a VectorShape represents a closed profile loop (shaded & extrudable in 3D).
 */
export function isClosedSketchShape(shape: VectorShape): boolean {
  if (shape.construction) return false;
  if (shape.kind === "rect" || shape.kind === "circle" || shape.kind === "polygon" || shape.kind === "text") {
    return true;
  }
  if ((shape.kind === "polyline" || shape.kind === "spline") && shape.points && shape.points.length >= 4) {
    const first = shape.points[0];
    const last = shape.points[shape.points.length - 1];
    return Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.75;
  }
  return false;
}

/**
 * Convert a VectorShape into a 2D polyline in stock-centered world coordinates (mm).
 */
export function shapeToPolylineMm(shape: VectorShape): [number, number][] {
  const hw = Math.max(0.5, shape.widthMm * 0.5);
  const hd = Math.max(0.5, shape.heightMm * 0.5);
  const raw: [number, number][] = [];

  if (shape.kind === "rect" || shape.kind === "text") {
    const dbMode = shape.kind === "rect" ? shape.dogboneMode ?? "none" : "none";
    const cr = shape.kind === "rect" ? Math.min(shape.cornerRadiusMm || 0, hw * 0.9, hd * 0.9) : 0;
    const ch = shape.kind === "rect" ? Math.min(shape.chamferMm || 0, hw * 0.85, hd * 0.85) : 0;
    if (dbMode === "dogbone" || dbMode === "tbone") {
      // Exact CNC corner relief arcs so square mating tabs seat cleanly with a round endmill
      const toolR = Math.min(
        Math.max(0.4, (shape.dogboneToolDiamMm ?? 3.175) * 0.5 * 1.04),
        hw * 0.38,
        hd * 0.38
      );
      const arcSegs = 8;
      if (dbMode === "dogbone") {
        const d = toolR / Math.SQRT2;
        // 4 corners in CCW order: BR (+,-), TR (+,+), TL (-,+), BL (-,-)
        const corners: Array<[number, number, number]> = [
          [hw - d, -hd + d, -Math.PI * 0.75], // BR: sweeps -135° -> +45°
          [hw - d, hd - d, -Math.PI * 0.25],  // TR: sweeps -45° -> +135°
          [-hw + d, hd - d, Math.PI * 0.25],  // TL: sweeps +45° -> +225°
          [-hw + d, -hd + d, Math.PI * 0.75], // BL: sweeps +135° -> +315°
        ];
        for (const [cx, cy, aStart] of corners) {
          for (let i = 0; i <= arcSegs; i++) {
            const a = aStart + (i / arcSegs) * Math.PI;
            raw.push([cx + toolR * Math.cos(a), cy + toolR * Math.sin(a)]);
          }
        }
      } else {
        // T-Bone reliefs along left/right vertical walls (top/bottom edges remain straight)
        const corners: Array<[number, number, number]> = [
          [hw, -hd + toolR, -Math.PI * 0.5], // BR: sweeps -90° -> +90°
          [hw, hd - toolR, -Math.PI * 0.5],  // TR: sweeps -90° -> +90°
          [-hw, hd - toolR, Math.PI * 0.5],  // TL: sweeps +90° -> +270°
          [-hw, -hd + toolR, Math.PI * 0.5], // BL: sweeps +90° -> +270°
        ];
        for (const [cx, cy, aStart] of corners) {
          for (let i = 0; i <= arcSegs; i++) {
            const a = aStart + (i / arcSegs) * Math.PI;
            raw.push([cx + toolR * Math.cos(a), cy + toolR * Math.sin(a)]);
          }
        }
      }
    } else if (ch > 0.05) {
      // Exact 45° 2D corner chamfer (CCW order)
      raw.push(
        [-hw + ch, -hd],
        [hw - ch, -hd],
        [hw, -hd + ch],
        [hw, hd - ch],
        [hw - ch, hd],
        [-hw + ch, hd],
        [-hw, hd - ch],
        [-hw, -hd + ch]
      );
    } else if (cr <= 0.05) {
      raw.push([-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]);
    } else {
      const segs = 6;
      const corners: Array<[number, number, number]> = [
        [hw - cr, -hd + cr, -Math.PI / 2],
        [hw - cr, hd - cr, 0],
        [-hw + cr, hd - cr, Math.PI / 2],
        [-hw + cr, -hd + cr, Math.PI],
      ];
      for (const [cx, cy, a0] of corners) {
        for (let i = 0; i <= segs; i++) {
          const a = a0 + (i / segs) * (Math.PI / 2);
          raw.push([cx + cr * Math.cos(a), cy + cr * Math.sin(a)]);
        }
      }
    }
  } else if (shape.kind === "circle") {
    const segs = 72;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      raw.push([hw * Math.cos(a), hd * Math.sin(a)]);
    }
  } else if (shape.kind === "polygon") {
    const n = Math.max(3, Math.min(24, Math.round(shape.sides || 6)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      raw.push([hw * Math.cos(a), hd * Math.sin(a)]);
    }
  } else if (shape.kind === "arc") {
    if (shape.points && shape.points.length === 3) {
      const arcRes = computeThreePointArc(shape.points[0], shape.points[1], shape.points[2], 36);
      for (const pt of arcRes.points) raw.push(pt);
    } else {
      const segs = 36;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI;
        raw.push([hw * Math.cos(a), hd * Math.sin(a) - hd * 0.5]);
      }
    }
  } else if (shape.kind === "spline" && shape.points && shape.points.length >= 2) {
    // Smooth Catmull-Rom subdivision for Fit-Point Spline
    const pts = shape.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const sub = 8;
      for (let s = 0; s < (i === pts.length - 2 ? sub + 1 : sub); s++) {
        const t = s / sub;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const y =
          0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        raw.push([x, y]);
      }
    }
  } else if (shape.kind === "polyline" && shape.points && shape.points.length >= 2) {
    for (const [px, py] of shape.points) {
      raw.push([px, py]);
    }
  }

  // Apply true tangent-arc corner Fillet or 45° Chamfer to Polygon & Polyline corners!
  let finalPts = raw;
  const cornerFillet = shape.cornerRadiusMm || 0;
  const cornerChamfer = shape.chamferMm || 0;
  if ((shape.kind === "polygon" || shape.kind === "polyline") && raw.length >= 3 && (cornerFillet > 0.05 || cornerChamfer > 0.05)) {
    const isClosedPoly =
      shape.kind === "polygon" ||
      (raw.length >= 4 && Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) < 0.75);
    const verts =
      shape.kind === "polyline" && isClosedPoly ? raw.slice(0, raw.length - 1) : raw;
    const vn = verts.length;
    if (vn >= 3) {
      const out: [number, number][] = [];
      for (let i = 0; i < vn; i++) {
        if (!isClosedPoly && (i === 0 || i === vn - 1)) {
          out.push(verts[i]);
          continue;
        }
        const prev = verts[(i - 1 + vn) % vn];
        const curr = verts[i];
        const next = verts[(i + 1) % vn];
        const v1x = prev[0] - curr[0];
        const v1y = prev[1] - curr[1];
        const v2x = next[0] - curr[0];
        const v2y = next[1] - curr[1];
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        if (l1 < 0.2 || l2 < 0.2) {
          out.push(curr);
          continue;
        }
        const u1x = v1x / l1, u1y = v1y / l1;
        const u2x = v2x / l2, u2y = v2y / l2;
        const dot = Math.max(-0.999, Math.min(0.999, u1x * u2x + u1y * u2y));
        const halfAng = Math.acos(dot) * 0.5;
        const tanHalf = Math.tan(halfAng);
        if (tanHalf < 0.05 || Math.abs(Math.PI * 0.5 - halfAng) < 0.02) {
          out.push(curr);
          continue;
        }
        const maxTrim = Math.min(l1, l2) * 0.44;
        if (cornerChamfer > 0.05) {
          const trim = Math.min(cornerChamfer, maxTrim);
          out.push([curr[0] + u1x * trim, curr[1] + u1y * trim]);
          out.push([curr[0] + u2x * trim, curr[1] + u2y * trim]);
        } else {
          const trim = Math.min(cornerFillet / tanHalf, maxTrim);
          const effR = trim * tanHalf;
          const pA: [number, number] = [curr[0] + u1x * trim, curr[1] + u1y * trim];
          const pB: [number, number] = [curr[0] + u2x * trim, curr[1] + u2y * trim];
          const bx = u1x + u2x, by = u1y + u2y;
          const bLen = Math.hypot(bx, by);
          if (bLen < 1e-4) {
            out.push(curr);
            continue;
          }
          const distCenter = effR / Math.sin(halfAng);
          const ccx = curr[0] + (bx / bLen) * distCenter;
          const ccy = curr[1] + (by / bLen) * distCenter;
          const aStart = Math.atan2(pA[1] - ccy, pA[0] - ccx);
          const aEnd = Math.atan2(pB[1] - ccy, pB[0] - ccx);
          let sweep = aEnd - aStart;
          while (sweep > Math.PI) sweep -= Math.PI * 2;
          while (sweep < -Math.PI) sweep += Math.PI * 2;
          const arcSegs = 6;
          for (let s = 0; s <= arcSegs; s++) {
            const ang = aStart + (s / arcSegs) * sweep;
            out.push([ccx + Math.cos(ang) * effR, ccy + Math.sin(ang) * effR]);
          }
        }
      }
      if (shape.kind === "polyline" && isClosedPoly && out.length > 0) {
        out.push([out[0][0], out[0][1]]);
      }
      finalPts = out;
    }
  }

  const rad = ((shape.rotationDeg || 0) * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return finalPts.map(([px, py]) => [
    shape.xMm + px * c - py * s,
    shape.yMm + px * s + py * c,
  ]);
}

/**
 * Parse basic SVG geometry (<rect>, <circle>, <ellipse>, <polygon>, <polyline>, <path M/L/H/V/Z>)
 * into VectorShape entries centered on the stock.
 */
export function parseSvgToVectorShapes(svgText: string, stockW: number, stockD: number): VectorShape[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  const svgEl = doc.querySelector("svg");
  if (!svgEl) return [];

  let vbX = 0;
  let vbY = 0;
  let vbW = parseFloat(svgEl.getAttribute("width") || "100") || 100;
  let vbH = parseFloat(svgEl.getAttribute("height") || "100") || 100;
  const vb = svgEl.getAttribute("viewBox");
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      [vbX, vbY, vbW, vbH] = parts;
    }
  }

  const scale = Math.min((stockW * 0.75) / vbW, (stockD * 0.75) / vbH);
  const toWorldX = (x: number) => (x - vbX - vbW * 0.5) * scale;
  const toWorldY = (y: number) => -(y - vbY - vbH * 0.5) * scale;

  const out: VectorShape[] = [];
  let idx = 1;

  svgEl.querySelectorAll("rect").forEach((el) => {
    const x = parseFloat(el.getAttribute("x") || "0") || 0;
    const y = parseFloat(el.getAttribute("y") || "0") || 0;
    const w = (parseFloat(el.getAttribute("width") || "0") || 0) * scale;
    const h = (parseFloat(el.getAttribute("height") || "0") || 0) * scale;
    const rx = (parseFloat(el.getAttribute("rx") || "0") || 0) * scale;
    if (w > 0.5 && h > 0.5) {
      out.push({
        id: `vec-${Date.now()}-${idx++}`,
        name: `SVG Rect ${idx - 1}`,
        kind: "rect",
        visible: true,
        xMm: toWorldX(x + (w / scale) * 0.5),
        yMm: toWorldY(y + (h / scale) * 0.5),
        widthMm: w,
        heightMm: h,
        rotationDeg: 0,
        cornerRadiusMm: rx,
        sides: 4,
        depthMm: 4,
        role: "cutout",
      });
    }
  });

  svgEl.querySelectorAll("circle, ellipse").forEach((el) => {
    const cx = parseFloat(el.getAttribute("cx") || "0") || 0;
    const cy = parseFloat(el.getAttribute("cy") || "0") || 0;
    const rx = (parseFloat(el.getAttribute("rx") || el.getAttribute("r") || "0") || 0) * scale;
    const ry = (parseFloat(el.getAttribute("ry") || el.getAttribute("r") || "0") || 0) * scale;
    if (rx > 0.25 && ry > 0.25) {
      out.push({
        id: `vec-${Date.now()}-${idx++}`,
        name: `SVG Circle ${idx - 1}`,
        kind: "circle",
        visible: true,
        xMm: toWorldX(cx),
        yMm: toWorldY(cy),
        widthMm: rx * 2,
        heightMm: ry * 2,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 40,
        depthMm: 4,
        role: "cutout",
      });
    }
  });

  svgEl.querySelectorAll("polygon, polyline").forEach((el) => {
    const ptsAttr = (el.getAttribute("points") || "").trim();
    const nums = ptsAttr.split(/[\s,]+/).map(Number).filter(Number.isFinite);
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      pts.push([toWorldX(nums[i]), toWorldY(nums[i + 1])]);
    }
    if (pts.length >= 2) {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) * 0.5;
      const cy = (Math.min(...ys) + Math.max(...ys)) * 0.5;
      out.push({
        id: `vec-${Date.now()}-${idx++}`,
        name: `SVG Poly ${idx - 1}`,
        kind: "polyline",
        visible: true,
        xMm: cx,
        yMm: cy,
        widthMm: Math.max(1, Math.max(...xs) - Math.min(...xs)),
        heightMm: Math.max(1, Math.max(...ys) - Math.min(...ys)),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: pts.length,
        points: pts.map(([px, py]) => [px - cx, py - cy]),
        depthMm: 4,
        role: "cutout",
      });
    }
  });

  svgEl.querySelectorAll("path").forEach((el) => {
    const d = el.getAttribute("d") || "";
    const tokens = d.match(/[a-zA-Z]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g);
    if (!tokens) return;
    const pts: [number, number][] = [];
    let cmd = "M";
    let cx = 0;
    let cy = 0;
    let i = 0;
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cmd = tokens[i++];
        if (cmd === "Z" || cmd === "z") continue;
      }
      const nextNum = () => parseFloat(tokens[i++] || "0") || 0;
      if (cmd === "M" || cmd === "L") {
        cx = nextNum();
        cy = nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
        if (cmd === "M") cmd = "L";
      } else if (cmd === "m" || cmd === "l") {
        cx += nextNum();
        cy += nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
        if (cmd === "m") cmd = "l";
      } else if (cmd === "H") {
        cx = nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else if (cmd === "h") {
        cx += nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else if (cmd === "V") {
        cy = nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else if (cmd === "v") {
        cy += nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else if (cmd === "C") {
        nextNum(); nextNum(); nextNum(); nextNum();
        cx = nextNum();
        cy = nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else if (cmd === "c") {
        nextNum(); nextNum(); nextNum(); nextNum();
        cx += nextNum();
        cy += nextNum();
        pts.push([toWorldX(cx), toWorldY(cy)]);
      } else {
        i += 1;
      }
    }
    if (pts.length >= 2) {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
      const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
      out.push({
        id: `vec-${Date.now()}-${idx++}`,
        name: `SVG Path ${idx - 1}`,
        kind: "polyline",
        visible: true,
        xMm: midX,
        yMm: midY,
        widthMm: Math.max(1, Math.max(...xs) - Math.min(...xs)),
        heightMm: Math.max(1, Math.max(...ys) - Math.min(...ys)),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: pts.length,
        points: pts.map(([px, py]) => [px - midX, py - midY]),
        depthMm: 4,
        role: "cutout",
      });
    }
  });

  return out;
}

function pointInPoly(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Rasterize vector shapes marked `model3d` or `carve` into a [0..1] relief grid
 * so Vector Sketches merge cleanly with Picture and 3D Model layers.
 */
export function rasterizeVectorShapesToGrid(
  shapes: VectorShape[],
  w: number,
  h: number,
  stockW: number,
  stockD: number,
  maxZMm: number
): Float32Array | null {
  const active = shapes.filter((s) => s.visible && (s.role === "model3d" || s.role === "carve"));
  if (active.length === 0) return null;

  const grid = new Float32Array(w * h);
  grid.fill(1.0);
  let hasCarve = false;
  let hasRaise = false;

  const polys = active.map((s) => ({ shape: s, poly: shapeToPolylineMm(s) })).filter((x) => x.poly.length >= 3);
  if (polys.length === 0) return null;

  for (const p of polys) {
    if (p.shape.role === "carve") hasCarve = true;
    else hasRaise = true;
  }
  if (hasRaise && !hasCarve) grid.fill(0.0);

  for (let row = 0; row < h; row++) {
    const wy = (0.5 - row / Math.max(1, h - 1)) * stockD;
    for (let col = 0; col < w; col++) {
      const wx = (col / Math.max(1, w - 1) - 0.5) * stockW;
      const idx = row * w + col;
      for (const { shape, poly } of polys) {
        if (pointInPoly(wx, wy, poly)) {
          const normDepth = Math.min(1, Math.max(0, shape.depthMm / Math.max(0.5, maxZMm)));
          if (shape.role === "carve") {
            grid[idx] = Math.min(grid[idx], 1.0 - normDepth);
          } else {
            grid[idx] = Math.max(grid[idx], normDepth);
          }
        }
      }
    }
  }
  return grid;
}

/**
 * Lightweight ASCII DXF parser for 2D CNC vectors (LINE, LWPOLYLINE, CIRCLE, ARC).
 * Automatically centers and scales geometry to fit inside `plateW × plateD` if oversized.
 */
export function parseDxfToVectorShapes(dxfText: string, plateW: number, plateD: number): VectorShape[] {
  const lines = dxfText.split(/\r?\n/);
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (!Number.isNaN(code)) pairs.push([code, lines[i + 1].trim()]);
  }

  interface RawEnt {
    type: string;
    pts: Array<[number, number]>;
    cx?: number;
    cy?: number;
    r?: number;
    closed?: boolean;
  }

  const ents: RawEnt[] = [];
  let inEntities = false;
  let cur: RawEnt | null = null;
  let lx1 = 0, ly1 = 0, lx2 = 0, ly2 = 0;
  let px = 0;

  const flush = () => {
    if (!cur) return;
    if (cur.type === "LINE") {
      cur.pts = [[lx1, ly1], [lx2, ly2]];
      ents.push(cur);
    } else if (cur.type === "CIRCLE" && cur.r && cur.r > 0) {
      ents.push(cur);
    } else if (cur.type === "LWPOLYLINE" && cur.pts.length >= 2) {
      if (cur.closed && cur.pts.length >= 2) {
        cur.pts.push([cur.pts[0][0], cur.pts[0][1]]);
      }
      ents.push(cur);
    }
    cur = null;
  };

  for (const [code, val] of pairs) {
    if (code === 2 && val === "ENTITIES") { inEntities = true; continue; }
    if (code === 0 && val === "ENDSEC" && inEntities) { flush(); break; }
    if (!inEntities) continue;

    if (code === 0) {
      flush();
      if (val === "LINE" || val === "LWPOLYLINE" || val === "CIRCLE") {
        cur = { type: val, pts: [] };
        lx1 = ly1 = lx2 = ly2 = 0;
      }
      continue;
    }
    if (!cur) continue;
    const num = parseFloat(val);
    if (cur.type === "LINE") {
      if (code === 10) lx1 = num;
      else if (code === 20) ly1 = num;
      else if (code === 11) lx2 = num;
      else if (code === 21) ly2 = num;
    } else if (cur.type === "CIRCLE") {
      if (code === 10) cur.cx = num;
      else if (code === 20) cur.cy = num;
      else if (code === 40) cur.r = num;
    } else if (cur.type === "LWPOLYLINE") {
      if (code === 70) cur.closed = (parseInt(val, 10) & 1) === 1;
      else if (code === 10) px = num;
      else if (code === 20) cur.pts.push([px, num]);
    }
  }

  if (ents.length === 0) return [];

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const e of ents) {
    if (e.type === "CIRCLE" && e.cx !== undefined && e.cy !== undefined && e.r !== undefined) {
      minX = Math.min(minX, e.cx - e.r);
      maxX = Math.max(maxX, e.cx + e.r);
      minY = Math.min(minY, e.cy - e.r);
      maxY = Math.max(maxY, e.cy + e.r);
    } else {
      for (const [x, y] of e.pts) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }

  const spanW = Math.max(1, maxX - minX);
  const spanH = Math.max(1, maxY - minY);
  const fitScale = spanW > plateW * 0.95 || spanH > plateD * 0.95
    ? Math.min((plateW * 0.85) / spanW, (plateD * 0.85) / spanH)
    : 1;
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  const baseTs = Date.now();
  return ents.map((e, idx): VectorShape => {
    if (e.type === "CIRCLE") {
      const d = Math.max(1, (e.r ?? 5) * 2 * fitScale);
      return {
        id: `dxf-${baseTs}-${idx}`,
        name: `DXF Circle ${idx + 1}`,
        kind: "circle",
        visible: true,
        xMm: ((e.cx ?? 0) - midX) * fitScale,
        yMm: ((e.cy ?? 0) - midY) * fitScale,
        widthMm: d,
        heightMm: d,
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 32,
        depthMm: 3,
        role: "cutout",
      };
    }
    const pts = e.pts.map(([x, y]): [number, number] => [(x - midX) * fitScale, (y - midY) * fitScale]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    return {
      id: `dxf-${baseTs}-${idx}`,
      name: `DXF ${e.type === "LINE" ? "Line" : "Poly"} ${idx + 1}`,
      kind: "polyline",
      visible: true,
      xMm: (x0 + x1) * 0.5,
      yMm: (y0 + y1) * 0.5,
      widthMm: Math.max(1, x1 - x0),
      heightMm: Math.max(1, y1 - y0),
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 4,
      points: pts,
      depthMm: 3,
      role: "cutout",
    };
  });
}

/**
 * Export visible VectorShapes as a clean ASCII DXF (LWPOLYLINE entities).
 */
export function exportVectorShapesToDxf(shapes: VectorShape[]): string {
  const out: string[] = [
    "0", "SECTION",
    "2", "ENTITIES",
  ];
  for (const sh of shapes) {
    if (!sh.visible) continue;
    const pts = shapeToPolylineMm(sh);
    if (pts.length < 2) continue;
    const closed = sh.kind !== "polyline" || (
      pts.length > 2 &&
      Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.01
    );
    out.push("0", "LWPOLYLINE", "8", "0", "90", String(pts.length), "70", closed ? "1" : "0");
    for (const [x, y] of pts) {
      out.push("10", x.toFixed(3), "20", y.toFixed(3));
    }
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\n");
}

// ============================================================================
// Autodesk Fusion 360-Style 2D Planar Arrangement & Minimal Region Extraction
// Automatically decomposes intersecting / overlapping / nested sketch curves
// into disjoint, independently highlightable and extrudable closed profiles!
// ============================================================================

export interface SketchRegion {
  /** Equals the original VectorShape.id when unsplit; otherwise a stable `region:...` ID */
  id: string;
  name: string;
  /** World-space CCW outer contour (mm) */
  outer: [number, number][];
  /** World-space hole contours (mm), e.g., inner square inside outer square */
  holes: [number, number][][];
  /** Bounding-box center X (mm) */
  xMm: number;
  /** Bounding-box center Y (mm) */
  yMm: number;
  widthMm: number;
  heightMm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Net area (outerArea - sum(holeAreas)) in mm² */
  area: number;
  sketchPlane: SketchPlaneAxis;
  sketchZMm: number;
  /** Default extrude depth inherited from contributing shape(s) */
  depthMm: number;
  /** IDs of original VectorShapes enclosing or bordering this region */
  sourceShapeIds: string[];
  /** True when formed by intersection/splitting/hole subtraction rather than a single unsplit shape */
  isDerivedRegion: boolean;
}

function signedPolyArea2d(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

export function pointInPolygon2d(x: number, y: number, pts: [number, number][]): boolean {
  if (pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInSketchRegion(x: number, y: number, r: SketchRegion): boolean {
  if (x < r.minX - 1e-4 || x > r.maxX + 1e-4 || y < r.minY - 1e-4 || y > r.maxY + 1e-4) return false;
  if (!pointInPolygon2d(x, y, r.outer)) return false;
  for (const hole of r.holes) {
    if (pointInPolygon2d(x, y, hole)) return false;
  }
  return true;
}

/**
 * Guaranteed interior sample point for ANY simple polygon (including concave L-shapes / C-shapes).
 */
function findPolygonInteriorPoint(poly: [number, number][]): [number, number] {
  const n = poly.length;
  if (n === 0) return [0, 0];
  let cx = 0, cy = 0;
  for (const [px, py] of poly) {
    cx += px;
    cy += py;
  }
  cx /= n;
  cy /= n;
  if (pointInPolygon2d(cx, cy, poly)) return [cx, cy];

  // Try inward normal nudge from midpoints of edges (for CCW polygon, inward normal is (-dy, dx))
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const mx = (a[0] + b[0]) * 0.5;
    const my = (a[1] + b[1]) * 0.5;
    const nx = -dy / len;
    const ny = dx / len;
    for (const eps of [Math.min(0.25, len * 0.1), 0.05, 0.01]) {
      const tx = mx + nx * eps;
      const ty = my + ny * eps;
      if (pointInPolygon2d(tx, ty, poly)) return [tx, ty];
    }
  }
  return [poly[0][0], poly[0][1]];
}

/**
 * Extract all minimal disjoint closed planar regions from visible non-construction sketch shapes,
 * grouped per sketch plane Z (exact Autodesk Fusion 360 profile decomposition).
 */
export function extractSketchRegions(shapes: VectorShape[]): SketchRegion[] {
  const visible = shapes.filter((s) => s.visible && !s.construction);
  if (visible.length === 0) return [];

  const regionsOut: SketchRegion[] = [];

  // Group shapes by (sketchPlaneAxis, planeOffset) so XY, XZ, and YZ sketches never cross-intersect!
  const planeBuckets = new Map<string, { planeAxis: SketchPlaneAxis; zPlane: number; shapes: VectorShape[] }>();
  for (const s of visible) {
    const planeAxis: SketchPlaneAxis = s.sketchPlane ?? "XY";
    const zKey = Math.round((s.sketchZMm ?? 0) * 10) / 10;
    const bKey = `${planeAxis}:${zKey.toFixed(1)}`;
    const bucket = planeBuckets.get(bKey);
    if (bucket) bucket.shapes.push(s);
    else planeBuckets.set(bKey, { planeAxis, zPlane: zKey, shapes: [s] });
  }

  for (const { planeAxis, zPlane, shapes: group } of planeBuckets.values()) {
    // Keep text shapes standalone (they have their own vector font extrusion)
    const geomShapes: VectorShape[] = [];
    for (const sh of group) {
      if (sh.kind === "text") {
        const pts = shapeToPolylineMm(sh);
        if (pts.length >= 3) {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const [px, py] of pts) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          regionsOut.push({
            id: sh.id,
            name: sh.name,
            outer: signedPolyArea2d(pts) < 0 ? [...pts].reverse() : pts,
            holes: [],
            xMm: sh.xMm,
            yMm: sh.yMm,
            widthMm: sh.widthMm,
            heightMm: sh.heightMm,
            minX,
            maxX,
            minY,
            maxY,
            area: Math.max(0.1, Math.abs(signedPolyArea2d(pts))),
            sketchPlane: planeAxis,
            sketchZMm: zPlane,
            depthMm: sh.depthMm || 5,
            sourceShapeIds: [sh.id],
            isDerivedRegion: false,
          });
        }
      } else {
        geomShapes.push(sh);
      }
    }

    if (geomShapes.length === 0) continue;

    // Precompute polylines & closed-shape metadata for naming / single-shape matching
    const shapeMeta = geomShapes.map((sh) => {
      const rawPts = shapeToPolylineMm(sh);
      const closed = isClosedSketchShape(sh);
      // Remove duplicate closing point if present
      const pts =
        closed && rawPts.length >= 4 && Math.hypot(rawPts[0][0] - rawPts[rawPts.length - 1][0], rawPts[0][1] - rawPts[rawPts.length - 1][1]) < 1e-3
          ? rawPts.slice(0, rawPts.length - 1)
          : rawPts;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [px, py] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const area = closed ? Math.abs(signedPolyArea2d(pts)) : 0;
      return { sh, pts, closed, minX, maxX, minY, maxY, area };
    });

    // Collect elementary segments from all curves (closed AND open lines/arcs/splines!)
    interface RawSeg {
      ax: number;
      ay: number;
      bx: number;
      by: number;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      shapeIdx: number;
    }
    const rawSegs: RawSeg[] = [];
    for (let si = 0; si < shapeMeta.length; si++) {
      const { pts, closed } = shapeMeta[si];
      if (pts.length < 2) continue;
      const count = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < count; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) continue;
        rawSegs.push({
          ax: a[0],
          ay: a[1],
          bx: b[0],
          by: b[1],
          minX: Math.min(a[0], b[0]),
          maxX: Math.max(a[0], b[0]),
          minY: Math.min(a[1], b[1]),
          maxY: Math.max(a[1], b[1]),
          shapeIdx: si,
        });
      }
    }

    // Safety fallback for gigantic imported SVGs (> 1200 segments): skip pairwise arrangement to keep 60fps
    if (rawSegs.length === 0 || rawSegs.length > 1200) {
      for (const m of shapeMeta) {
        if (!m.closed || m.pts.length < 3 || m.area < 0.15) continue;
        const outer = signedPolyArea2d(m.pts) < 0 ? [...m.pts].reverse() : m.pts;
        regionsOut.push({
          id: m.sh.id,
          name: m.sh.name,
          outer,
          holes: [],
          xMm: (m.minX + m.maxX) * 0.5,
          yMm: (m.minY + m.maxY) * 0.5,
          widthMm: Math.max(0.5, m.maxX - m.minX),
          heightMm: Math.max(0.5, m.maxY - m.minY),
          minX: m.minX,
          maxX: m.maxX,
          minY: m.minY,
          maxY: m.maxY,
          area: m.area,
          sketchPlane: planeAxis,
          sketchZMm: zPlane,
          depthMm: m.sh.depthMm || 5,
          sourceShapeIds: [m.sh.id],
          isDerivedRegion: false,
        });
      }
      continue;
    }

    // Step 1: Compute all pairwise segment-segment split parameters (proper + endpoint + collinear overlap)
    const splits: number[][] = rawSegs.map(() => [0, 1]);
    const AABB_PAD = 1e-3;
    for (let i = 0; i < rawSegs.length; i++) {
      const s1 = rawSegs[i];
      const rx = s1.bx - s1.ax;
      const ry = s1.by - s1.ay;
      const rLen2 = rx * rx + ry * ry;
      for (let j = i + 1; j < rawSegs.length; j++) {
        const s2 = rawSegs[j];
        // Fast AABB rejection
        if (
          s1.maxX + AABB_PAD < s2.minX ||
          s2.maxX + AABB_PAD < s1.minX ||
          s1.maxY + AABB_PAD < s2.minY ||
          s2.maxY + AABB_PAD < s1.minY
        ) {
          continue;
        }
        const sx = s2.bx - s2.ax;
        const sy = s2.by - s2.ay;
        const denom = rx * sy - ry * sx;
        const qpx = s2.ax - s1.ax;
        const qpy = s2.ay - s1.ay;

        if (Math.abs(denom) > 1e-8) {
          const t = (qpx * sy - qpy * sx) / denom;
          const u = (qpx * ry - qpy * rx) / denom;
          if (t >= -1e-4 && t <= 1 + 1e-4 && u >= -1e-4 && u <= 1 + 1e-4) {
            const tc = Math.max(0, Math.min(1, t));
            const uc = Math.max(0, Math.min(1, u));
            if (tc > 1e-5 && tc < 1 - 1e-5) splits[i].push(tc);
            if (uc > 1e-5 && uc < 1 - 1e-5) splits[j].push(uc);
          }
        } else {
          // Parallel / potentially collinear overlapping edges
          const rLen = Math.sqrt(rLen2);
          const distLine = Math.abs(qpx * ry - qpy * rx) / Math.max(1e-9, rLen);
          if (distLine < 2e-3) {
            const sLen2 = sx * sx + sy * sy;
            const tc0 = ((s2.ax - s1.ax) * rx + (s2.ay - s1.ay) * ry) / rLen2;
            const tc1 = ((s2.bx - s1.ax) * rx + (s2.by - s1.ay) * ry) / rLen2;
            if (tc0 > 1e-5 && tc0 < 1 - 1e-5) splits[i].push(tc0);
            if (tc1 > 1e-5 && tc1 < 1 - 1e-5) splits[i].push(tc1);
            const ua0 = ((s1.ax - s2.ax) * sx + (s1.ay - s2.ay) * sy) / Math.max(1e-9, sLen2);
            const ua1 = ((s1.bx - s2.ax) * sx + (s1.by - s2.ay) * sy) / Math.max(1e-9, sLen2);
            if (ua0 > 1e-5 && ua0 < 1 - 1e-5) splits[j].push(ua0);
            if (ua1 > 1e-5 && ua1 < 1 - 1e-5) splits[j].push(ua1);
          }
        }
      }
    }

    // Step 2: Weld vertices with a spatial hash grid (tolerance = 2e-3 mm) & build unique undirected edges
    const WELD = 2e-3;
    const CELL = 4e-3;
    const verts: [number, number][] = [];
    const cellMap = new Map<string, number[]>();
    const getVert = (x: number, y: number): number => {
      const gx = Math.floor(x / CELL);
      const gy = Math.floor(y / CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = cellMap.get(`${gx + dx},${gy + dy}`);
          if (!bucket) continue;
          for (const vid of bucket) {
            if (Math.hypot(verts[vid][0] - x, verts[vid][1] - y) <= WELD) return vid;
          }
        }
      }
      const id = verts.length;
      verts.push([x, y]);
      const key = `${gx},${gy}`;
      const b = cellMap.get(key);
      if (b) b.push(id);
      else cellMap.set(key, [id]);
      return id;
    };

    const edgeSet = new Set<string>();
    const adj: Map<number, Set<number>> = new Map();
    const addUndirectedEdge = (u: number, v: number) => {
      if (u === v) return;
      const a = Math.min(u, v);
      const b = Math.max(u, v);
      const key = `${a}:${b}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a)!.add(b);
      adj.get(b)!.add(a);
    };

    for (let i = 0; i < rawSegs.length; i++) {
      const s = rawSegs[i];
      const ts = splits[i];
      ts.sort((a, b) => a - b);
      let prevT = ts[0];
      let prevV = getVert(s.ax + (s.bx - s.ax) * prevT, s.ay + (s.by - s.ay) * prevT);
      for (let k = 1; k < ts.length; k++) {
        if (ts[k] - prevT < 1e-5) continue;
        const curV = getVert(s.ax + (s.bx - s.ax) * ts[k], s.ay + (s.by - s.ay) * ts[k]);
        addUndirectedEdge(prevV, curV);
        prevT = ts[k];
        prevV = curV;
      }
    }

    // Iteratively prune dangling degree-1 vertices (overhanging open line tails cannot enclose a face)
    const queue: number[] = [];
    for (const [v, nbrs] of adj.entries()) {
      if (nbrs.size < 2) queue.push(v);
    }
    while (queue.length > 0) {
      const v = queue.pop()!;
      const nbrs = adj.get(v);
      if (!nbrs || nbrs.size >= 2) continue;
      for (const n of Array.from(nbrs)) {
        const nSet = adj.get(n);
        if (nSet) {
          nSet.delete(v);
          if (nSet.size < 2) queue.push(n);
        }
      }
      adj.delete(v);
    }

    // Step 3: Build directed half-edges & extract all minimal planar cycles
    interface HalfEdge {
      id: number;
      from: number;
      to: number;
      angle: number;
      twin: number;
    }
    const halfEdges: HalfEdge[] = [];
    const outMap = new Map<number, number[]>();
    const emitted = new Set<string>();

    for (const [u, nbrs] of adj.entries()) {
      if (nbrs.size < 2) continue;
      for (const v of nbrs) {
        const a = Math.min(u, v);
        const b = Math.max(u, v);
        const key = `${a}:${b}`;
        if (emitted.has(key)) continue;
        emitted.add(key);
        const id1 = halfEdges.length;
        const id2 = id1 + 1;
        const dx = verts[b][0] - verts[a][0];
        const dy = verts[b][1] - verts[a][1];
        halfEdges.push(
          { id: id1, from: a, to: b, angle: Math.atan2(dy, dx), twin: id2 },
          { id: id2, from: b, to: a, angle: Math.atan2(-dy, -dx), twin: id1 }
        );
        if (!outMap.has(a)) outMap.set(a, []);
        if (!outMap.has(b)) outMap.set(b, []);
        outMap.get(a)!.push(id1);
        outMap.get(b)!.push(id2);
      }
    }

    // Sort outgoing half-edges at every vertex by ascending polar angle
    const posInOut = new Int32Array(halfEdges.length);
    for (const list of outMap.values()) {
      list.sort((e1, e2) => halfEdges[e1].angle - halfEdges[e2].angle);
      for (let i = 0; i < list.length; i++) posInOut[list[i]] = i;
    }

    const visited = new Uint8Array(halfEdges.length);
    interface RawFace {
      pts: [number, number][];
      signedArea: number;
      absArea: number;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      interiorPt: [number, number];
      holes: [number, number][][];
    }
    const ccwFaces: RawFace[] = [];
    const cwBoundaries: RawFace[] = [];

    for (let startHe = 0; startHe < halfEdges.length; startHe++) {
      if (visited[startHe]) continue;
      const cyclePts: [number, number][] = [];
      let cur = startHe;
      let guard = 0;
      let closedCycle = false;
      while (guard <= halfEdges.length) {
        if (visited[cur]) {
          closedCycle = cur === startHe;
          break;
        }
        visited[cur] = 1;
        const he = halfEdges[cur];
        cyclePts.push(verts[he.from]);
        const vOut = outMap.get(he.to);
        if (!vOut || vOut.length === 0) break;
        const twinIdx = posInOut[he.twin];
        cur = vOut[(twinIdx - 1 + vOut.length) % vOut.length];
        guard++;
      }
      if (!closedCycle || cyclePts.length < 3) continue;
      const sArea = signedPolyArea2d(cyclePts);
      const absArea = Math.abs(sArea);
      if (absArea < 0.15) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [px, py] of cyclePts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const face: RawFace = {
        pts: cyclePts,
        signedArea: sArea,
        absArea,
        minX,
        maxX,
        minY,
        maxY,
        interiorPt: findPolygonInteriorPoint(sArea < 0 ? [...cyclePts].reverse() : cyclePts),
        holes: [],
      };
      if (sArea > 0) ccwFaces.push(face);
      else cwBoundaries.push(face);
    }

    // Step 4: Attach disconnected island CW outer boundaries as holes of their smallest enclosing CCW face
    // (Handles square-in-square, circles inside overlapping squares, etc.!)
    for (const cw of cwBoundaries) {
      let host: RawFace | null = null;
      const [tx, ty] = cw.interiorPt;
      for (const f of ccwFaces) {
        if (f.absArea <= cw.absArea + 0.05) continue;
        if (cw.minX < f.minX - 1e-2 || cw.maxX > f.maxX + 1e-2 || cw.minY < f.minY - 1e-2 || cw.maxY > f.maxY + 1e-2) {
          continue;
        }
        if (pointInPolygon2d(tx, ty, f.pts)) {
          if (!host || f.absArea < host.absArea) host = f;
        }
      }
      if (host) {
        // Store hole loop (already CW, or keep vertices clean)
        host.holes.push(cw.pts);
      }
    }

    // Step 5: Convert each CCW face into a clean SketchRegion with stable ID & human-readable name!
    const usedIds = new Set<string>();
    for (const f of ccwFaces) {
      let holeArea = 0;
      for (const h of f.holes) holeArea += Math.abs(signedPolyArea2d(h));
      const netArea = Math.max(0.1, f.absArea - holeArea);
      const cx = (f.minX + f.maxX) * 0.5;
      const cy = (f.minY + f.maxY) * 0.5;
      const wMm = Math.max(0.5, f.maxX - f.minX);
      const hMm = Math.max(0.5, f.maxY - f.minY);
      const [ix, iy] = f.interiorPt;

      // Find which original closed shapes contain this face's interior point
      const enclosingShapes = shapeMeta.filter(
        (m) =>
          m.closed &&
          ix >= m.minX - 1e-2 &&
          ix <= m.maxX + 1e-2 &&
          iy >= m.minY - 1e-2 &&
          iy <= m.maxY + 1e-2 &&
          pointInPolygon2d(ix, iy, m.pts)
      );

      // Check if this face is an UNSPLIT exact match for a single original closed shape (no holes, same area & bbox)
      let exactSingle: (typeof shapeMeta)[number] | null = null;
      if (f.holes.length === 0 && enclosingShapes.length === 1) {
        const cand = enclosingShapes[0];
        if (
          Math.abs(cand.area - netArea) <= Math.max(0.5, cand.area * 0.015) &&
          Math.hypot((cand.minX + cand.maxX) * 0.5 - cx, (cand.minY + cand.maxY) * 0.5 - cy) < 0.35
        ) {
          exactSingle = cand;
        }
      } else if (f.holes.length === 0 && enclosingShapes.length > 1) {
        // Inner square completely inside outer square: matches the inner square 1-to-1!
        const sortedEnc = [...enclosingShapes].sort((a, b) => a.area - b.area);
        const smallest = sortedEnc[0];
        if (
          Math.abs(smallest.area - netArea) <= Math.max(0.5, smallest.area * 0.015) &&
          Math.hypot((smallest.minX + smallest.maxX) * 0.5 - cx, (smallest.minY + smallest.maxY) * 0.5 - cy) < 0.35
        ) {
          exactSingle = smallest;
        }
      }

      if (exactSingle && !usedIds.has(exactSingle.sh.id)) {
        usedIds.add(exactSingle.sh.id);
        regionsOut.push({
          id: exactSingle.sh.id,
          name: exactSingle.sh.name,
          outer: f.pts,
          holes: [],
          xMm: Number(cx.toFixed(2)),
          yMm: Number(cy.toFixed(2)),
          widthMm: Number(wMm.toFixed(2)),
          heightMm: Number(hMm.toFixed(2)),
          minX: f.minX,
          maxX: f.maxX,
          minY: f.minY,
          maxY: f.maxY,
          area: netArea,
          sketchPlane: planeAxis,
          sketchZMm: zPlane,
          depthMm: exactSingle.sh.depthMm || 5,
          sourceShapeIds: [exactSingle.sh.id],
          isDerivedRegion: false,
        });
      } else {
        let baseId = `region:${planeAxis}:${zPlane.toFixed(1)}:${Math.round(ix * 10)}_${Math.round(iy * 10)}_${Math.round(netArea * 10)}`;
        let suffix = 1;
        while (usedIds.has(baseId)) {
          baseId = `region:${planeAxis}:${zPlane.toFixed(1)}:${Math.round(ix * 10)}_${Math.round(iy * 10)}_${Math.round(netArea * 10)}_${suffix++}`;
        }
        usedIds.add(baseId);
        const primary = enclosingShapes[0] ?? shapeMeta[0];
        const sizeLbl = `${wMm.toFixed(1)}×${hMm.toFixed(1)}`;
        const name =
          enclosingShapes.length >= 2 && f.holes.length === 0
            ? `Intersection (${sizeLbl})`
            : f.holes.length > 0 && primary
            ? `${primary.sh.name} Frame (${sizeLbl})`
            : primary && enclosingShapes.length === 1
            ? `${primary.sh.name} Region (${sizeLbl})`
            : `Sketch Region (${sizeLbl})`;

        regionsOut.push({
          id: baseId,
          name,
          outer: f.pts,
          holes: f.holes,
          xMm: Number(cx.toFixed(2)),
          yMm: Number(cy.toFixed(2)),
          widthMm: Number(wMm.toFixed(2)),
          heightMm: Number(hMm.toFixed(2)),
          minX: f.minX,
          maxX: f.maxX,
          minY: f.minY,
          maxY: f.maxY,
          area: netArea,
          sketchPlane: planeAxis,
          sketchZMm: zPlane,
          depthMm: primary?.sh.depthMm || 5,
          sourceShapeIds: enclosingShapes.length > 0 ? enclosingShapes.map((e) => e.sh.id) : shapeMeta.map((m) => m.sh.id),
          isDerivedRegion: true,
        });
      }
    }
  }

  // Sort largest area first -> smallest area last for clean visual layering
  regionsOut.sort((a, b) => b.area - a.area);
  return regionsOut;
}
