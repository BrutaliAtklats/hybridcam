import React, { useEffect, useMemo, useRef, useState } from "react";
import { JobConfig } from "./camEngine";
import {
  computeThreePointArc,
  extractSketchRegions,
  isClosedSketchShape,
  pointInSketchRegion,
  shapeToPolylineMm,
  SketchRegion,
  VectorRole,
  VectorShape,
  VectorShapeKind,
} from "./vectorSketch";

export type SketchToolMode =
  | "select"
  | "rect"
  | "centerRect"
  | "circle"
  | "slot"
  | "polygon"
  | "polyline"
  | "arc"
  | "spline"
  | "trim"
  | "dimension"
  | "measure";

export interface SketchTraceImage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
  opacity: number;
  offsetXMm: number;
  offsetYMm: number;
}

interface Props {
  job: JobConfig;
  shapes: VectorShape[];
  /** Shapes sitting on OTHER Z-planes — shown as faint dashed snappable references, never accidentally edited! */
  otherPlaneShapes?: VectorShape[];
  /** Optional background PNG/JPG trace canvas calibrated in mm */
  traceImage?: SketchTraceImage | null;
  activeShapeId: string;
  selectedRegionIds?: string[];
  toolMode: SketchToolMode;
  snapToGrid: boolean;
  snapStepMm?: number;
  showDimensions?: boolean;
  sketchPlaneLabel?: string;
  referenceBodies?: Array<{ xMm: number; yMm: number; widthMm: number; depthMm: number; isRound: boolean; name: string }>;
  onSelectShape: (id: string) => void;
  onToggleRegionSelect?: (id: string) => void;
  onSetSelectedRegions?: (ids: string[]) => void;
  onAddShape: (shape: VectorShape) => void;
  onUpdateShape: (id: string, patch: Partial<VectorShape>) => void;
  onBeginModify?: () => void;
  onDeleteShape?: (id: string) => void;
  onSketchContextMenu?: (clientX: number, clientY: number) => void;
}

type SnapKind =
  | "none"
  | "origin"
  | "endpoint"
  | "midpoint"
  | "center"
  | "quadrant"
  | "intersection"
  | "horiz"
  | "vert"
  | "perp"
  | "grid";

interface SnapInference {
  x: number;
  y: number;
  kind: SnapKind;
  guideFrom?: [number, number];
  perpCorner?: [number, number];
  perpPrev?: [number, number];
  closeLoop?: boolean;
}

interface ActiveDrawState {
  tool: SketchToolMode;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  lockW: boolean;
  lockH: boolean;
  wStr: string;
  hStr: string;
  sidesStr: string;
  activeField: "w" | "h" | "sides";
  awaitingConfirm: boolean;
}

interface InlineEditDim {
  shapeId: string;
  wStr: string;
  hStr: string;
  rStr: string;
  xStr: string;
  yStr: string;
  isCircle: boolean;
}

interface TrimHoverTarget {
  shapeId: string;
  segIdx: number;
}

interface HandleDef {
  id: string;
  wx: number;
  wy: number;
  kind: "corner" | "edge" | "vertex";
  vertexIdx?: number;
  signX?: -1 | 0 | 1;
  signY?: -1 | 0 | 1;
}

interface CachedShapeData {
  shape: VectorShape;
  pts: [number, number][];
  closed: boolean;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
}

interface SnapPoint {
  x: number;
  y: number;
  kind: SnapKind;
  shapeId?: string;
  boost: number;
}

const ROLE_COLORS: Record<VectorRole, string> = {
  cutout: "#38bdf8",
  carve: "#fbbf24",
  vcarve: "#f472b6",
  model3d: "#4ade80",
};

function polygonAreaAbs(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) * 0.5;
}

function pointInPolygon(x: number, y: number, pts: [number, number][]): boolean {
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

function isPointInsideCachedShape(x: number, y: number, item: CachedShapeData): boolean {
  if (!item.closed) return false;
  if (x < item.minX || x > item.maxX || y < item.minY || y > item.maxY) return false;
  if (item.shape.kind === "circle") {
    const dx = (x - item.shape.xMm) / Math.max(0.5, item.shape.widthMm * 0.5);
    const dy = (y - item.shape.yMm) / Math.max(0.5, item.shape.heightMm * 0.5);
    return dx * dx + dy * dy <= 1.005;
  }
  return pointInPolygon(x, y, item.pts);
}

function distPointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function segmentIntersection(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): [number, number] | null {
  const rX = b[0] - a[0];
  const rY = b[1] - a[1];
  const sX = d[0] - c[0];
  const sY = d[1] - c[1];
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const qpX = c[0] - a[0];
  const qpY = c[1] - a[1];
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t >= 0.01 && t <= 0.99 && u >= 0.01 && u <= 0.99) {
    return [a[0] + t * rX, a[1] + t * rY];
  }
  return null;
}

function getHandlesForShape(sh: VectorShape): HandleDef[] {
  if (!sh.visible) return [];
  if ((sh.kind === "polyline" || sh.kind === "spline" || sh.kind === "arc") && sh.points && sh.points.length >= 2) {
    const rad = ((sh.rotationDeg || 0) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return sh.points.map(([px, py], idx) => ({
      id: `v-${idx}`,
      wx: sh.xMm + px * c - py * s,
      wy: sh.yMm + px * s + py * c,
      kind: "vertex",
      vertexIdx: idx,
    }));
  }
  const hw = sh.widthMm * 0.5;
  const hd = sh.heightMm * 0.5;
  if (sh.kind === "circle") {
    return [
      { id: "e-e", wx: sh.xMm + hw, wy: sh.yMm, kind: "edge", signX: 1, signY: 0 },
      { id: "e-w", wx: sh.xMm - hw, wy: sh.yMm, kind: "edge", signX: -1, signY: 0 },
      { id: "e-n", wx: sh.xMm, wy: sh.yMm + hd, kind: "edge", signX: 0, signY: 1 },
      { id: "e-s", wx: sh.xMm, wy: sh.yMm - hd, kind: "edge", signX: 0, signY: -1 },
    ];
  }
  return [
    { id: "c-ne", wx: sh.xMm + hw, wy: sh.yMm + hd, kind: "corner", signX: 1, signY: 1 },
    { id: "c-nw", wx: sh.xMm - hw, wy: sh.yMm + hd, kind: "corner", signX: -1, signY: 1 },
    { id: "c-se", wx: sh.xMm + hw, wy: sh.yMm - hd, kind: "corner", signX: 1, signY: -1 },
    { id: "c-sw", wx: sh.xMm - hw, wy: sh.yMm - hd, kind: "corner", signX: -1, signY: -1 },
  ];
}

export const VectorSketchView: React.FC<Props> = ({
  job,
  shapes,
  otherPlaneShapes = [],
  traceImage = null,
  activeShapeId,
  selectedRegionIds = [],
  toolMode,
  snapToGrid,
  snapStepMm = 5,
  showDimensions = true,
  sketchPlaneLabel,
  referenceBodies = [],
  onSelectShape,
  onToggleRegionSelect,
  onSetSelectedRegions,
  onAddShape,
  onUpdateShape,
  onBeginModify,
  onDeleteShape,
  onSketchContextMenu,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasSizeRef = useRef({ w: 800, h: 600, dpr: 1 });
  const rafRef = useRef<number>(0);

  // View transform in refs + state only when zoom/pan changes for DOM overlays (offset slightly below 88px ribbon)
  const viewZoomRef = useRef(1.0);
  const viewPanRef = useRef({ x: 0, y: 36 });
  const didPushDragUndoRef = useRef(false);
  const [, setOverlayTick] = useState(0);

  // Interactive transient refs (ZERO React re-renders during pointer move!)
  const hoverPtRef = useRef<[number, number] | null>(null);
  const snapInfoRef = useRef<SnapInference | null>(null);
  const hoveredShapeIdRef = useRef<string>("");
  const hoveredRegionIdRef = useRef<string>("");
  const hoveredHandleIdRef = useRef<string>("");
  const hoveredEdgeRef = useRef<{ shapeId: string; edge: "top" | "bottom" | "left" | "right" | "rim" | "seg"; segIdx?: number } | null>(null);
  const hoveredDimRef = useRef<{ shapeId: string; axis: "w" | "h" } | null>(null);
  const boxSelectRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const multiSelectedIdsRef = useRef<Set<string>>(new Set());
  const trimHoverRef = useRef<TrimHoverTarget | null>(null);
  const activeDrawRef = useRef<ActiveDrawState | null>(null);
  const draftPolyRef = useRef<[number, number][]>([]);
  const draftArcRef = useRef<[number, number][]>([]);
  const measurePtsRef = useRef<[number, number][]>([]);
  const clipboardShapeRef = useRef<VectorShape | null>(null);
  const rotateDragRef = useRef<{ shape: VectorShape } | null>(null);
  const hoveredRotateRef = useRef<boolean>(false);
  const traceImgElRef = useRef<HTMLImageElement | null>(null);

  const isInch = job.units === "in";
  const unitLbl = isInch ? "in" : "mm";
  const fmtDim = (mm: number, digits = 1) => (isInch ? (mm / 25.4).toFixed(digits + 1) : mm.toFixed(digits));

  useEffect(() => {
    if (!traceImage?.dataUrl) {
      traceImgElRef.current = null;
      scheduleDraw();
      return;
    }
    const img = new Image();
    img.onload = () => {
      traceImgElRef.current = img;
      scheduleDraw();
    };
    img.src = traceImage.dataUrl;
  }, [traceImage?.dataUrl]);

  // React state ONLY for DOM overlays that mount/unmount or change cursor
  const [activeDraw, setActiveDrawState] = useState<ActiveDrawState | null>(null);
  const [draftPoly, setDraftPolyState] = useState<[number, number][]>([]);
  const [draftArcPts, setDraftArcState] = useState<[number, number][]>([]);
  const [polyLenStr, setPolyLenStr] = useState("");
  const [polyAngStr, setPolyAngStr] = useState("");
  const [polyField, setPolyField] = useState<"len" | "ang">("len");
  const [polyTyping, setPolyTyping] = useState(false);
  const [inlineEditDim, setInlineEditDim] = useState<InlineEditDim | null>(null);
  const [cursorStyle, setCursorStyle] = useState<string>("crosshair");

  const setActiveDraw = (val: ActiveDrawState | null | ((prev: ActiveDrawState | null) => ActiveDrawState | null)) => {
    const next = typeof val === "function" ? val(activeDrawRef.current) : val;
    activeDrawRef.current = next;
    setActiveDrawState(next);
  };
  const setDraftPoly = (val: [number, number][] | ((prev: [number, number][]) => [number, number][])) => {
    const next = typeof val === "function" ? val(draftPolyRef.current) : val;
    draftPolyRef.current = next;
    setDraftPolyState(next);
  };
  const setDraftArcPts = (val: [number, number][] | ((prev: [number, number][]) => [number, number][])) => {
    const next = typeof val === "function" ? val(draftArcRef.current) : val;
    draftArcRef.current = next;
    setDraftArcState(next);
  };

  const dragState = useRef<"none" | "pendingMove" | "move" | "drawDrag" | "pan" | "handle" | "edge" | "boxSelect" | "rotate">("none");
  const lastMouse = useRef({ x: 0, y: 0 });
  const pointerDownScreen = useRef<{ x: number; y: number } | null>(null);
  const rightClickStart = useRef<{ x: number; y: number } | null>(null);
  const moveStart = useRef<{ id: string; rawX: number; rawY: number; shapeX: number; shapeY: number } | null>(null);
  const handleDragRef = useRef<{ shape: VectorShape; handle: HandleDef } | null>(null);
  const edgeDragRef = useRef<{ shape: VectorShape; edge: "top" | "bottom" | "left" | "right" | "rim" | "seg"; segIdx?: number; startRawX: number; startRawY: number } | null>(null);

  const coordHudRef = useRef<HTMLSpanElement | null>(null);
  const drawHudRef = useRef<HTMLDivElement | null>(null);
  const widthInputRef = useRef<HTMLInputElement | null>(null);
  const heightInputRef = useRef<HTMLInputElement | null>(null);
  const sidesInputRef = useRef<HTMLInputElement | null>(null);
  const polyLenRef = useRef<HTMLInputElement | null>(null);
  const polyAngRef = useRef<HTMLInputElement | null>(null);
  const editDimWRef = useRef<HTMLInputElement | null>(null);

  // Precompute shape geometry & static snap points ONLY when shapes/referenceBodies/job change!
  // Sorted largest-area first -> smallest-area last (open curves on top) so nested inner shapes ALWAYS sit cleanly on top of outer shapes!
  const cachedShapes = useMemo<CachedShapeData[]>(() => {
    const list: CachedShapeData[] = shapes
      .filter((s) => s.visible)
      .map((shape) => {
        const pts = shapeToPolylineMm(shape);
        const closed = isClosedSketchShape(shape);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const [px, py] of pts) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        const area = !closed
          ? 0
          : shape.kind === "circle"
          ? Math.PI * Math.max(0.25, shape.widthMm * 0.5) * Math.max(0.25, shape.heightMm * 0.5)
          : Math.max(1e-3, polygonAreaAbs(pts) || shape.widthMm * shape.heightMm);
        return { shape, pts, closed, minX, maxX, minY, maxY, area };
      });
    list.sort((a, b) => {
      if (a.closed !== b.closed) return a.closed ? -1 : 1; // closed profiles first, open curves on top
      return b.area - a.area; // largest outer shapes first, smaller inner shapes on top
    });
    return list;
  }, [shapes]);

  // Other-plane shapes precomputed as faint dashed snappable reference contours
  const cachedOtherPlaneShapes = useMemo(() => {
    return otherPlaneShapes
      .filter((s) => s.visible)
      .map((shape) => ({ shape, pts: shapeToPolylineMm(shape), closed: isClosedSketchShape(shape) }));
  }, [otherPlaneShapes]);

  // Fusion 360-style 2D Planar Arrangement: automatically splits intersecting/overlapping/nested curves
  // into disjoint, independently highlightable & extrudable closed sketch regions!
  const sketchRegions = useMemo<SketchRegion[]>(() => extractSketchRegions(shapes), [shapes]);

  const hitTestRegion = (rawX: number, rawY: number): SketchRegion | null => {
    let best: SketchRegion | null = null;
    for (const r of sketchRegions) {
      if (!pointInSketchRegion(rawX, rawY, r)) continue;
      if (!best || r.area < best.area) best = r;
    }
    return best;
  };

  const staticSnapPoints = useMemo<SnapPoint[]>(() => {
    const out: SnapPoint[] = [];
    const segs: Array<[[number, number], [number, number]]> = [];

    // Stock corners & midpoints
    const hw = job.widthMm * 0.5;
    const hd = job.depthMm * 0.5;
    out.push(
      { x: 0, y: hd, kind: "midpoint", boost: 0.1 },
      { x: 0, y: -hd, kind: "midpoint", boost: 0.1 },
      { x: -hw, y: 0, kind: "midpoint", boost: 0.1 },
      { x: hw, y: 0, kind: "midpoint", boost: 0.1 },
      { x: -hw, y: -hd, kind: "endpoint", boost: 0.1 },
      { x: hw, y: -hd, kind: "endpoint", boost: 0.1 },
      { x: hw, y: hd, kind: "endpoint", boost: 0.1 },
      { x: -hw, y: hd, kind: "endpoint", boost: 0.1 }
    );

    // 3D reference bodies underneath sketch plane (centers, corners, edge midpoints, quadrants)
    for (const rb of referenceBodies) {
      out.push({ x: rb.xMm, y: rb.yMm, kind: "center", boost: 0.35 });
      const rhw = rb.widthMm * 0.5;
      const rhd = rb.depthMm * 0.5;
      if (rb.isRound) {
        out.push(
          { x: rb.xMm - rhw, y: rb.yMm, kind: "quadrant", boost: 0.15 },
          { x: rb.xMm + rhw, y: rb.yMm, kind: "quadrant", boost: 0.15 },
          { x: rb.xMm, y: rb.yMm - rhd, kind: "quadrant", boost: 0.15 },
          { x: rb.xMm, y: rb.yMm + rhd, kind: "quadrant", boost: 0.15 }
        );
      } else {
        const corners: [number, number][] = [
          [rb.xMm - rhw, rb.yMm - rhd],
          [rb.xMm + rhw, rb.yMm - rhd],
          [rb.xMm + rhw, rb.yMm + rhd],
          [rb.xMm - rhw, rb.yMm + rhd],
        ];
        for (let i = 0; i < 4; i++) {
          const a = corners[i];
          const b = corners[(i + 1) % 4];
          out.push({ x: a[0], y: a[1], kind: "endpoint", boost: 0.25 });
          out.push({ x: (a[0] + b[0]) * 0.5, y: (a[1] + b[1]) * 0.5, kind: "midpoint", boost: 0.2 });
          if (segs.length < 64) segs.push([a, b]);
        }
      }
    }

    // Existing 2D sketch shapes
    for (const { shape: s, pts, closed } of cachedShapes) {
      out.push({ x: s.xMm, y: s.yMm, kind: "center", shapeId: s.id, boost: 0.3 });
      if (s.kind === "circle") {
        out.push(
          { x: s.xMm - s.widthMm * 0.5, y: s.yMm, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm + s.widthMm * 0.5, y: s.yMm, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm, y: s.yMm - s.heightMm * 0.5, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm, y: s.yMm + s.heightMm * 0.5, kind: "quadrant", shapeId: s.id, boost: 0.15 }
        );
      } else if (pts.length >= 2 && pts.length <= 16) {
        const segCount = closed ? pts.length : pts.length - 1;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          out.push({ x: a[0], y: a[1], kind: "endpoint", shapeId: s.id, boost: 0.25 });
          if (i < segCount) {
            const b = pts[(i + 1) % pts.length];
            out.push({ x: (a[0] + b[0]) * 0.5, y: (a[1] + b[1]) * 0.5, kind: "midpoint", shapeId: s.id, boost: 0.2 });
            if (segs.length < 64) segs.push([a, b]);
          }
        }
      } else if (pts.length > 16) {
        out.push(
          { x: pts[0][0], y: pts[0][1], kind: "endpoint", shapeId: s.id, boost: 0.2 },
          { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], kind: "endpoint", shapeId: s.id, boost: 0.2 },
          { x: s.xMm - s.widthMm * 0.5, y: s.yMm, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm + s.widthMm * 0.5, y: s.yMm, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm, y: s.yMm - s.heightMm * 0.5, kind: "quadrant", shapeId: s.id, boost: 0.15 },
          { x: s.xMm, y: s.yMm + s.heightMm * 0.5, kind: "quadrant", shapeId: s.id, boost: 0.15 }
        );
      }
    }

    // Faint reference shapes from other Z-planes (snappable centers & corners!)
    for (const { shape: s, pts } of cachedOtherPlaneShapes) {
      out.push({ x: s.xMm, y: s.yMm, kind: "center", boost: 0.2 });
      if (pts.length >= 2 && pts.length <= 16) {
        for (const [px, py] of pts) out.push({ x: px, y: py, kind: "endpoint", boost: 0.15 });
      }
    }

    // Precompute line-line intersections ONCE (not per mouse move!)
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const hit = segmentIntersection(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
        if (hit) out.push({ x: hit[0], y: hit[1], kind: "intersection", boost: 0.35 });
      }
    }
    return out;
  }, [job.widthMm, job.depthMm, referenceBodies, cachedShapes, cachedOtherPlaneShapes]);

  const getScalePxPerMm = (cw: number, ch: number) =>
    Math.min((cw - 100) / Math.max(1, job.widthMm), (ch - 150) / Math.max(1, job.depthMm)) * viewZoomRef.current;

  const fitSketchToView = () => {
    const { w: cw, h: ch } = canvasSizeRef.current;
    const availW = Math.max(160, cw - 300); // keep clear of right Sketch Palette
    const availH = Math.max(160, ch - 170); // keep clear of top ribbon + bottom bar
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of cachedShapes) {
      if (c.minX < minX) minX = c.minX;
      if (c.maxX > maxX) maxX = c.maxX;
      if (c.minY < minY) minY = c.minY;
      if (c.maxY > maxY) maxY = c.maxY;
    }
    if (!Number.isFinite(minX) || maxX - minX < 1) {
      viewZoomRef.current = 1.0;
      viewPanRef.current = { x: 0, y: 36 };
    } else {
      const spanX = Math.max(10, (maxX - minX) * 1.25);
      const spanY = Math.max(10, (maxY - minY) * 1.25);
      const baseScale = Math.min((cw - 100) / Math.max(1, job.widthMm), (ch - 150) / Math.max(1, job.depthMm));
      const wantScale = Math.min(availW / spanX, availH / spanY);
      const nextZoom = Math.max(0.3, Math.min(18, wantScale / Math.max(1e-4, baseScale)));
      const midX = (minX + maxX) * 0.5;
      const midY = (minY + maxY) * 0.5;
      viewZoomRef.current = nextZoom;
      const finalScale = baseScale * nextZoom;
      viewPanRef.current = {
        x: -midX * finalScale - 60, // gently left of right Sketch Palette
        y: midY * finalScale + 36,  // gently below top ribbon
      };
    }
    scheduleDraw();
    setOverlayTick((t) => t + 1);
  };

  const getAdaptiveGridMm = (pxPerMm: number): { majorMm: number; minorMm: number } => {
    const candidates = [0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500];
    let majorMm = 500;
    for (const c of candidates) {
      if (c * pxPerMm >= 55) {
        majorMm = c;
        break;
      }
    }
    const minorMm = majorMm === 25 ? 5 : Number((majorMm / 5).toFixed(3));
    return { majorMm, minorMm };
  };

  const snapGridVal = (v: number) => {
    if (!snapToGrid) return v;
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const { minorMm } = getAdaptiveGridMm(pxPerMm);
    const step = minorMm > 0 ? minorMm : snapStepMm;
    return Math.round(v / step) * step;
  };

  const screenToWorld = (clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const cx = w * 0.5 + viewPanRef.current.x;
    const cy = h * 0.5 + viewPanRef.current.y;
    return [(mx - cx) / pxPerMm, -(my - cy) / pxPerMm];
  };

  const worldToScreen = (wx: number, wy: number): { x: number; y: number } => {
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const cx = w * 0.5 + viewPanRef.current.x;
    const cy = h * 0.5 + viewPanRef.current.y;
    return { x: cx + wx * pxPerMm, y: cy - wy * pxPerMm };
  };

  // Calm, responsive Autodesk Fusion OSNAP resolver (tight point snaps, no wild cursor yanking!)
  const resolveInference = (rawX: number, rawY: number, excludeShapeId?: string): SnapInference => {
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const tolMm = Math.max(0.8, 8.5 / Math.max(0.2, pxPerMm));

    // 1. Close loop on active polyline/spline start vertex
    const dp = draftPolyRef.current;
    if ((toolMode === "polyline" || toolMode === "spline") && dp.length >= 3) {
      if (Math.hypot(rawX - dp[0][0], rawY - dp[0][1]) <= tolMm * 1.35) {
        return { x: dp[0][0], y: dp[0][1], kind: "endpoint", closeLoop: true };
      }
    }

    // 2. Origin (0, 0)
    if (Math.hypot(rawX, rawY) <= tolMm) {
      return { x: 0, y: 0, kind: "origin" };
    }

    // 3. Cached point snaps (Endpoints, Midpoints, Centers, Quadrants, Intersections)
    let best: SnapInference | null = null;
    let bestScore = tolMm;
    for (const sp of staticSnapPoints) {
      if (excludeShapeId && sp.shapeId === excludeShapeId) continue;
      const d = Math.hypot(rawX - sp.x, rawY - sp.y);
      if (d <= tolMm && d - sp.boost < bestScore) {
        bestScore = d - sp.boost;
        best = { x: Number(sp.x.toFixed(2)), y: Number(sp.y.toFixed(2)), kind: sp.kind };
      }
    }
    for (const [px, py] of dp) {
      const d = Math.hypot(rawX - px, rawY - py);
      if (d <= tolMm && d - 0.25 < bestScore) {
        bestScore = d - 0.25;
        best = { x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), kind: "endpoint" };
      }
    }
    if (best) return best;

    // 4. Polyline / Spline Horizontal, Vertical & 90° Perpendicular Inference (relative to previous vertex ONLY!)
    if ((toolMode === "polyline" || toolMode === "spline") && dp.length > 0) {
      const prev = dp[dp.length - 1];
      const dx = rawX - prev[0];
      const dy = rawY - prev[1];
      const len = Math.hypot(dx, dy);
      if (len > 1.2) {
        if (dp.length >= 2) {
          const prev2 = dp[dp.length - 2];
          const vx = prev[0] - prev2[0];
          const vy = prev[1] - prev2[1];
          const vlen = Math.hypot(vx, vy);
          if (vlen > 0.5) {
            const ux = vx / vlen;
            const uy = vy / vlen;
            const dot = (dx * ux + dy * uy) / len;
            if (Math.abs(dot) < 0.065) {
              const projPerp = dx * -uy + dy * ux;
              const sx = Number((prev[0] + -uy * projPerp).toFixed(2));
              const sy = Number((prev[1] + ux * projPerp).toFixed(2));
              return { x: sx, y: sy, kind: "perp", guideFrom: prev, perpCorner: prev, perpPrev: prev2 };
            }
          }
        }
        if (Math.abs(dy) / len < 0.065) {
          return { x: Number(snapGridVal(rawX).toFixed(2)), y: prev[1], kind: "horiz", guideFrom: prev };
        }
        if (Math.abs(dx) / len < 0.065) {
          return { x: prev[0], y: Number(snapGridVal(rawY).toFixed(2)), kind: "vert", guideFrom: prev };
        }
      }
    }

    // 5. Gentle Origin Axis alignment (X=0 or Y=0 within 5px) when moving/placing
    const axisTol = Math.max(0.5, 5 / Math.max(0.2, pxPerMm));
    if (Math.abs(rawY) <= axisTol) {
      return { x: Number(snapGridVal(rawX).toFixed(2)), y: 0, kind: "horiz", guideFrom: [0, 0] };
    }
    if (Math.abs(rawX) <= axisTol) {
      return { x: 0, y: Number(snapGridVal(rawY).toFixed(2)), kind: "vert", guideFrom: [0, 0] };
    }

    // 6. Adaptive Grid Snap (ONLY when Snap to Grid is ON)
    if (snapToGrid) {
      const { minorMm } = getAdaptiveGridMm(pxPerMm);
      const step = minorMm > 0 ? minorMm : snapStepMm;
      return {
        x: Number((Math.round(rawX / step) * step).toFixed(3)),
        y: Number((Math.round(rawY / step) * step).toFixed(3)),
        kind: "grid",
      };
    }

    return { x: Number(rawX.toFixed(2)), y: Number(rawY.toFixed(2)), kind: "none" };
  };

  // Find the smallest-area (innermost) closed shape enclosing (rawX, rawY) — deterministic, zero flicker!
  const findInnermostEnclosing = (rawX: number, rawY: number): CachedShapeData | null => {
    let best: CachedShapeData | null = null;
    for (const item of cachedShapes) {
      if (!item.closed) continue;
      if (!isPointInsideCachedShape(rawX, rawY, item)) continue;
      if (!best || item.area < best.area) best = item;
    }
    return best;
  };

  // Hit-test specific sub-elements (clickable dimension pills, nearest edge, center dot) like Fusion 360!
  const hitTestSubElement = (rawX: number, rawY: number): {
    dim?: { shape: VectorShape; axis: "w" | "h" };
    edge?: { shape: VectorShape; edge: "top" | "bottom" | "left" | "right" | "rim" | "seg"; segIdx?: number };
    center?: VectorShape;
  } => {
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const tol = Math.max(1.2, 6.5 / Math.max(0.2, pxPerMm));

    // 1. Check clickable W / H / Ø dimension pills on the currently selected shape
    if (showDimensions && activeShapeId) {
      const sel = shapes.find((s) => s.id === activeShapeId && s.visible && s.kind !== "text");
      if (sel) {
        const isCircle = sel.kind === "circle" && Math.abs(sel.widthMm - sel.heightMm) < 0.25;
        const wPillX = sel.xMm;
        const wPillY = sel.yMm + sel.heightMm * 0.5 + 16 / Math.max(0.2, pxPerMm);
        if (Math.abs(rawX - wPillX) <= 28 / Math.max(0.2, pxPerMm) && Math.abs(rawY - wPillY) <= 10 / Math.max(0.2, pxPerMm)) {
          return { dim: { shape: sel, axis: "w" } };
        }
        if (!isCircle) {
          const hPillX = sel.xMm + sel.widthMm * 0.5 + 24 / Math.max(0.2, pxPerMm);
          const hPillY = sel.yMm;
          if (Math.abs(rawX - hPillX) <= 26 / Math.max(0.2, pxPerMm) && Math.abs(rawY - hPillY) <= 10 / Math.max(0.2, pxPerMm)) {
            return { dim: { shape: sel, axis: "h" } };
          }
        }
      }
    }

    // 2. Check individual edges of ALL visible shapes — pick the SINGLE CLOSEST edge (tie-break: smaller/inner shape wins!)
    let bestEdge: {
      shape: VectorShape;
      edge: "top" | "bottom" | "left" | "right" | "rim" | "seg";
      segIdx?: number;
      dist: number;
      area: number;
    } | null = null;

    const considerEdge = (
      shape: VectorShape,
      edge: "top" | "bottom" | "left" | "right" | "rim" | "seg",
      dist: number,
      area: number,
      segIdx?: number
    ) => {
      if (dist > tol) return;
      if (
        !bestEdge ||
        dist < bestEdge.dist - 0.15 ||
        (Math.abs(dist - bestEdge.dist) <= 0.15 && area < bestEdge.area)
      ) {
        bestEdge = { shape, edge, segIdx, dist, area };
      }
    };

    for (const { shape: s, pts, closed, area } of cachedShapes) {
      const sortArea = closed ? area : 0;
      if (s.kind === "circle") {
        const rx = Math.max(0.5, s.widthMm * 0.5);
        const ry = Math.max(0.5, s.heightMm * 0.5);
        const d = Math.hypot((rawX - s.xMm) / rx, (rawY - s.yMm) / ry);
        const avgR = (rx + ry) * 0.5;
        considerEdge(s, "rim", Math.abs(d - 1) * avgR, sortArea);
      } else if ((s.kind === "rect" || s.kind === "polygon") && Math.abs(s.rotationDeg || 0) < 1) {
        const x0 = s.xMm - s.widthMm * 0.5;
        const x1 = s.xMm + s.widthMm * 0.5;
        const y0 = s.yMm - s.heightMm * 0.5;
        const y1 = s.yMm + s.heightMm * 0.5;
        considerEdge(s, "top", distPointToSeg(rawX, rawY, x0, y1, x1, y1), sortArea);
        considerEdge(s, "bottom", distPointToSeg(rawX, rawY, x0, y0, x1, y0), sortArea);
        considerEdge(s, "left", distPointToSeg(rawX, rawY, x0, y0, x0, y1), sortArea);
        considerEdge(s, "right", distPointToSeg(rawX, rawY, x1, y0, x1, y1), sortArea);
      } else if (pts.length >= 2) {
        const segCount = closed ? pts.length : pts.length - 1;
        for (let i = 0; i < segCount; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          considerEdge(s, "seg", distPointToSeg(rawX, rawY, a[0], a[1], b[0], b[1]), sortArea, i);
        }
      }
    }
    if (bestEdge) {
      const be = bestEdge as { shape: VectorShape; edge: "top" | "bottom" | "left" | "right" | "rim" | "seg"; segIdx?: number };
      return { edge: { shape: be.shape, edge: be.edge, segIdx: be.segIdx } };
    }

    // 3. Check center dot of selected shape ONLY when no smaller nested shape covers that point!
    if (activeShapeId) {
      const selCached = cachedShapes.find((c) => c.shape.id === activeShapeId);
      if (selCached && (selCached.shape.kind === "rect" || selCached.shape.kind === "circle" || selCached.shape.kind === "polygon")) {
        if (Math.hypot(rawX - selCached.shape.xMm, rawY - selCached.shape.yMm) <= tol * 1.1) {
          const innermost = findInnermostEnclosing(rawX, rawY);
          if (!innermost || innermost.shape.id === selCached.shape.id || innermost.area >= selCached.area * 0.99) {
            return { center: selCached.shape };
          }
        }
      }
    }

    return {};
  };

  const hitTestShape = (rawX: number, rawY: number): { shape: VectorShape; segIdx: number } | null => {
    const { w, h } = canvasSizeRef.current;
    const pxPerMm = getScalePxPerMm(w, h);
    const hitTol = Math.max(1.2, 6.5 / Math.max(0.2, pxPerMm));

    // Pass 1: Nearest edge across all shapes (tie-break: smaller/inner shape wins!)
    let bestEdgeHit: { shape: VectorShape; segIdx: number; dist: number; area: number } | null = null;
    for (const { shape: s, pts, closed, area } of cachedShapes) {
      if (pts.length < 2) continue;
      const sortArea = closed ? area : 0;
      const segCount = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < segCount; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const d = distPointToSeg(rawX, rawY, a[0], a[1], b[0], b[1]);
        if (d <= hitTol) {
          if (
            !bestEdgeHit ||
            d < bestEdgeHit.dist - 0.15 ||
            (Math.abs(d - bestEdgeHit.dist) <= 0.15 && sortArea < bestEdgeHit.area)
          ) {
            bestEdgeHit = { shape: s, segIdx: s.kind === "polyline" ? i : -1, dist: d, area: sortArea };
          }
        }
      }
    }
    if (bestEdgeHit) return { shape: bestEdgeHit.shape, segIdx: bestEdgeHit.segIdx };

    // Pass 2: Smallest-area (innermost) closed profile containing (rawX, rawY) — zero nested flickering!
    const innermost = findInnermostEnclosing(rawX, rawY);
    return innermost ? { shape: innermost.shape, segIdx: -1 } : null;
  };

  // Pure 60fps Canvas Draw Function (reads ONLY refs + cached geometry; NEVER reallocates canvas!)
  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w: cw, h: ch, dpr } = canvasSizeRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pxPerMm = getScalePxPerMm(cw, ch);
    const cx = cw * 0.5 + viewPanRef.current.x;
    const cy = ch * 0.5 + viewPanRef.current.y;

    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, cw, ch);

    const sw = job.widthMm * pxPerMm;
    const sh = job.depthMm * pxPerMm;
    const sx = cx - sw * 0.5;
    const sy = cy - sh * 0.5;

    ctx.fillStyle = "#141a24";
    ctx.fillRect(sx, sy, sw, sh);

    // Optional calibrated Trace Reference Image Canvas behind grid
    if (traceImage && traceImgElRef.current && traceImgElRef.current.complete) {
      const iw = Math.max(1, traceImage.widthMm * pxPerMm);
      const ih = Math.max(1, traceImage.heightMm * pxPerMm);
      const ix = cx + traceImage.offsetXMm * pxPerMm - iw * 0.5;
      const iy = cy - traceImage.offsetYMm * pxPerMm - ih * 0.5;
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, traceImage.opacity));
      ctx.drawImage(traceImgElRef.current, ix, iy, iw, ih);
      ctx.restore();
    }

    // Adaptive Major / Minor Grid
    const { majorMm, minorMm } = getAdaptiveGridMm(pxPerMm);
    const minWorldX = -cx / pxPerMm;
    const maxWorldX = (cw - cx) / pxPerMm;
    const minWorldY = -(ch - cy) / pxPerMm;
    const maxWorldY = cy / pxPerMm;

    if (minorMm * pxPerMm >= 8) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.065)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startX = Math.floor(minWorldX / minorMm) * minorMm;
      for (let wx = startX; wx <= maxWorldX; wx += minorMm) {
        const px = Math.round(cx + wx * pxPerMm) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, ch);
      }
      const startY = Math.floor(minWorldY / minorMm) * minorMm;
      for (let wy = startY; wy <= maxWorldY; wy += minorMm) {
        const py = Math.round(cy - wy * pxPerMm) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(cw, py);
      }
      ctx.stroke();
    }

    if (majorMm * pxPerMm >= 12) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.19)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startX = Math.floor(minWorldX / majorMm) * majorMm;
      for (let wx = startX; wx <= maxWorldX; wx += majorMm) {
        const px = Math.round(cx + wx * pxPerMm) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, ch);
      }
      const startY = Math.floor(minWorldY / majorMm) * majorMm;
      for (let wy = startY; wy <= maxWorldY; wy += majorMm) {
        const py = Math.round(cy - wy * pxPerMm) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(cw, py);
      }
      ctx.stroke();
    }

    // Origin Axes (X red, Y green)
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(239, 68, 68, 0.34)";
    ctx.beginPath();
    ctx.moveTo(0, Math.round(cy) + 0.5);
    ctx.lineTo(cw, Math.round(cy) + 0.5);
    ctx.stroke();
    ctx.strokeStyle = "rgba(34, 197, 94, 0.34)";
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, 0);
    ctx.lineTo(Math.round(cx) + 0.5, ch);
    ctx.stroke();

    // Origin dot
    ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Stock boundary
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(sx, sy, sw, sh);

    // 3D Reference Bodies underneath sketch plane
    for (const rb of referenceBodies) {
      const bx = cx + (rb.xMm - rb.widthMm * 0.5) * pxPerMm;
      const by = cy - (rb.yMm + rb.depthMm * 0.5) * pxPerMm;
      const bw = rb.widthMm * pxPerMm;
      const bh = rb.depthMm * pxPerMm;
      ctx.save();
      ctx.fillStyle = "rgba(148, 163, 184, 0.11)";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1.25;
      if (rb.isRound) {
        ctx.beginPath();
        ctx.ellipse(bx + bw * 0.5, by + bh * 0.5, Math.max(1, bw * 0.5), Math.max(1, bh * 0.5), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
      }
      ctx.restore();
    }

    // Faint dashed reference outlines for sketches on OTHER Z-planes (snappable, non-editable!)
    for (const { pts, closed } of cachedOtherPlaneShapes) {
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      pts.forEach(([wx, wy], i) => {
        const px = cx + wx * pxPerMm;
        const py = cy - wy * pxPerMm;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const hoveredId = hoveredShapeIdRef.current;
    const hoveredRegionId = hoveredRegionIdRef.current;
    const hoveredHandle = hoveredHandleIdRef.current;
    const hoveredEdge = hoveredEdgeRef.current;
    const hoveredDim = hoveredDimRef.current;
    const trimH = trimHoverRef.current;
    const multiIds = multiSelectedIdsRef.current;

    // 1. Draw all decomposed Fusion planar sketch regions (handles intersections A∩B, A\B, B\A, line splits, nested rings!)
    for (const reg of sketchRegions) {
      if (reg.outer.length < 3) continue;
      const isRegSelected =
        reg.id === activeShapeId ||
        selectedRegionIds.includes(reg.id) ||
        (!reg.isDerivedRegion && multiIds.has(reg.id));
      const isRegHovered = reg.id === hoveredRegionId && (toolMode === "select" || toolMode === "dimension");
      const isTrimmedWhole = !reg.isDerivedRegion && toolMode === "trim" && trimH?.shapeId === reg.id && trimH.segIdx === -1;

      ctx.save();
      ctx.beginPath();
      reg.outer.forEach(([wx, wy], i) => {
        const px = cx + wx * pxPerMm;
        const py = cy - wy * pxPerMm;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      for (const hole of reg.holes) {
        if (hole.length < 3) continue;
        hole.forEach(([wx, wy], i) => {
          const px = cx + wx * pxPerMm;
          const py = cy - wy * pxPerMm;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      }
      ctx.fillStyle = isTrimmedWhole
        ? "rgba(239, 68, 68, 0.28)"
        : isRegSelected
        ? "rgba(6, 150, 215, 0.36)"
        : isRegHovered
        ? "rgba(6, 150, 215, 0.22)"
        : "rgba(56, 189, 248, 0.09)";
      ctx.fill("evenodd");

      // Highlight boundary & subtle pill for highlighted/selected derived intersection/split regions
      if (reg.isDerivedRegion && (isRegSelected || isRegHovered)) {
        ctx.strokeStyle = isRegSelected ? "#0ea5e9" : "#7dd3fc";
        ctx.lineWidth = isRegSelected ? 2.4 : 1.8;
        ctx.stroke();
        if (isRegSelected) {
          const bx = cx + reg.xMm * pxPerMm;
          const by = cy - reg.yMm * pxPerMm;
          const tag = `${reg.name} · E to Extrude`;
          ctx.font = "700 10px system-ui, sans-serif";
          const tw = ctx.measureText(tag).width + 12;
          ctx.fillStyle = "rgba(6, 150, 215, 0.94)";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1;
          ctx.fillRect(bx - tw * 0.5, by - 9, tw, 18);
          ctx.strokeRect(bx - tw * 0.5, by - 9, tw, 18);
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, bx, by);
        }
      }
      ctx.restore();
    }

    // 2. Stroke all original 2D sketch curves, hovered sub-edges, vertices, handles, and dimension pills ON TOP
    for (let idx = 0; idx < cachedShapes.length; idx++) {
      const outerItem = cachedShapes[idx];
      const { shape: shItem, pts, closed } = outerItem;
      if (pts.length < 2) continue;
      const isSelected = shItem.id === activeShapeId || multiIds.has(shItem.id);
      const isHovered = shItem.id === hoveredId && (toolMode === "select" || toolMode === "dimension");
      const isTrimmedWhole = toolMode === "trim" && trimH?.shapeId === shItem.id && trimH.segIdx === -1;
      const color = ROLE_COLORS[shItem.role];

      ctx.save();
      // Stroke ONLY this shape's own contour
      ctx.beginPath();
      pts.forEach(([wx, wy], i) => {
        const px = cx + wx * pxPerMm;
        const py = cy - wy * pxPerMm;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (closed) ctx.closePath();

      if (shItem.construction) ctx.setLineDash([7, 4]);
      ctx.strokeStyle = isTrimmedWhole
        ? "#ef4444"
        : shItem.construction
        ? "#f59e0b"
        : isSelected
        ? "#0ea5e9"
        : isHovered
        ? "#7dd3fc"
        : color;
      ctx.lineWidth = isTrimmedWhole ? 3 : isSelected ? 2.4 : isHovered ? 2.0 : 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Highlight individual hovered edge in bright white/cyan (just like Fusion edge selection!)
      if (toolMode === "select" && hoveredEdge && hoveredEdge.shapeId === shItem.id) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        if (hoveredEdge.edge === "rim" && shItem.kind === "circle") {
          ctx.ellipse(
            cx + shItem.xMm * pxPerMm,
            cy - shItem.yMm * pxPerMm,
            Math.max(1, shItem.widthMm * 0.5 * pxPerMm),
            Math.max(1, shItem.heightMm * 0.5 * pxPerMm),
            0,
            0,
            Math.PI * 2
          );
        } else if (hoveredEdge.edge === "top" || hoveredEdge.edge === "bottom" || hoveredEdge.edge === "left" || hoveredEdge.edge === "right") {
          const x0 = cx + (shItem.xMm - shItem.widthMm * 0.5) * pxPerMm;
          const x1 = cx + (shItem.xMm + shItem.widthMm * 0.5) * pxPerMm;
          const y0 = cy - (shItem.yMm + shItem.heightMm * 0.5) * pxPerMm;
          const y1 = cy - (shItem.yMm - shItem.heightMm * 0.5) * pxPerMm;
          if (hoveredEdge.edge === "top") { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
          else if (hoveredEdge.edge === "bottom") { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
          else if (hoveredEdge.edge === "left") { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
          else { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
        } else if (hoveredEdge.edge === "seg" && hoveredEdge.segIdx !== undefined && hoveredEdge.segIdx < pts.length) {
          const a = pts[hoveredEdge.segIdx];
          const b = pts[(hoveredEdge.segIdx + 1) % pts.length];
          ctx.moveTo(cx + a[0] * pxPerMm, cy - a[1] * pxPerMm);
          ctx.lineTo(cx + b[0] * pxPerMm, cy - b[1] * pxPerMm);
        }
        ctx.stroke();
      }

      // Red Trim single-segment highlight
      if (toolMode === "trim" && trimH?.shapeId === shItem.id && trimH.segIdx >= 0 && trimH.segIdx < pts.length) {
        const a = pts[trimH.segIdx];
        const b = pts[(trimH.segIdx + 1) % pts.length];
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cx + a[0] * pxPerMm, cy - a[1] * pxPerMm);
        ctx.lineTo(cx + b[0] * pxPerMm, cy - b[1] * pxPerMm);
        ctx.stroke();
      }

      // Crisp white vertex dots
      if (pts.length <= 20) {
        for (const [vx, vy] of pts) {
          const vpx = cx + vx * pxPerMm;
          const vpy = cy - vy * pxPerMm;
          ctx.fillStyle = isSelected ? "#ffffff" : "#cbd5e1";
          ctx.strokeStyle = "#0b0e14";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(vpx, vpy, isSelected ? 2.8 : 2.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Fusion Center Point marker on selected primitive (drag center dot to move smoothly!)
      if (isSelected && (shItem.kind === "rect" || shItem.kind === "circle" || shItem.kind === "polygon")) {
        const ccx = cx + shItem.xMm * pxPerMm;
        const ccy = cy - shItem.yMm * pxPerMm;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ccx - 5, ccy); ctx.lineTo(ccx + 5, ccy);
        ctx.moveTo(ccx, ccy - 5); ctx.lineTo(ccx, ccy + 5);
        ctx.stroke();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(ccx, ccy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (shItem.kind === "text" && shItem.text) {
        ctx.fillStyle = color;
        ctx.font = `bold ${Math.max(11, Math.round(shItem.heightMm * pxPerMm * 0.55))}px Georgia, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(shItem.text, cx + shItem.xMm * pxPerMm, cy - shItem.yMm * pxPerMm);
      }

      // Fusion Clickable Separate W & H (or Ø) Dimension Callouts on Selected Shape!
      if (showDimensions && shItem.kind !== "text") {
        const isCircle = shItem.kind === "circle" && Math.abs(shItem.widthMm - shItem.heightMm) < 0.25;
        if (shItem.id === activeShapeId) {
          const drawDimPill = (px: number, py: number, txt: string, hot: boolean) => {
            ctx.font = "700 10px system-ui, sans-serif";
            const tw = ctx.measureText(txt).width + 10;
            ctx.fillStyle = hot ? "rgba(6, 150, 215, 0.95)" : "rgba(15, 23, 42, 0.92)";
            ctx.strokeStyle = hot ? "#ffffff" : "#38bdf8";
            ctx.lineWidth = 1;
            ctx.fillRect(px - tw * 0.5, py - 8, tw, 16);
            ctx.strokeRect(px - tw * 0.5, py - 8, tw, 16);
            ctx.fillStyle = "#ffffff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(txt, px, py);
          };
          const x0p = cx + (shItem.xMm - shItem.widthMm * 0.5) * pxPerMm;
          const x1p = cx + (shItem.xMm + shItem.widthMm * 0.5) * pxPerMm;
          const yTop = cy - (shItem.yMm + shItem.heightMm * 0.5) * pxPerMm;
          const yBot = cy - (shItem.yMm - shItem.heightMm * 0.5) * pxPerMm;

          // Extension lines for top Width / Ø dimension
          ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x0p, yTop - 3); ctx.lineTo(x0p, yTop - 19);
          ctx.moveTo(x1p, yTop - 3); ctx.lineTo(x1p, yTop - 19);
          ctx.moveTo(x0p, yTop - 16); ctx.lineTo(x1p, yTop - 16);
          ctx.stroke();
          drawDimPill(
            (x0p + x1p) * 0.5,
            yTop - 16,
            isCircle ? `Ø ${fmtDim(shItem.widthMm)}${isInch ? '"' : ""}` : `${fmtDim(shItem.widthMm)}${isInch ? '"' : ""}`,
            hoveredDim?.shapeId === shItem.id && hoveredDim.axis === "w"
          );

          if (!isCircle) {
            ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
            ctx.beginPath();
            ctx.moveTo(x1p + 3, yTop); ctx.lineTo(x1p + 27, yTop);
            ctx.moveTo(x1p + 3, yBot); ctx.lineTo(x1p + 27, yBot);
            ctx.moveTo(x1p + 24, yTop); ctx.lineTo(x1p + 24, yBot);
            ctx.stroke();
            drawDimPill(
              x1p + 24,
              (yTop + yBot) * 0.5,
              `${fmtDim(shItem.heightMm)}${isInch ? '"' : ""}`,
              hoveredDim?.shapeId === shItem.id && hoveredDim.axis === "h"
            );
          }
        } else {
          const dimTxt = isCircle
            ? `Ø${fmtDim(shItem.widthMm)}${isInch ? '"' : ""}`
            : `${fmtDim(shItem.widthMm)} × ${fmtDim(shItem.heightMm)}${isInch ? '"' : ""}`;
          const lx = cx + shItem.xMm * pxPerMm;
          const ly = cy - (shItem.yMm + shItem.heightMm * 0.5) * pxPerMm - 6;
          ctx.font = "600 10px system-ui, sans-serif";
          ctx.fillStyle = "#94a3b8";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(dimTxt, lx, ly);
        }
      }
      ctx.restore();
    }

    // Fusion Window (Blue Solid L->R) vs Crossing (Amber Dashed R->L) Box Selection Rectangle
    const bs = boxSelectRef.current;
    if (bs) {
      ctx.save();
      const isCrossing = bs.x1 < bs.x0;
      const bx = Math.min(bs.x0, bs.x1);
      const by = Math.min(bs.y0, bs.y1);
      const bw = Math.abs(bs.x1 - bs.x0);
      const bh = Math.abs(bs.y1 - bs.y0);
      ctx.fillStyle = isCrossing ? "rgba(245, 158, 11, 0.14)" : "rgba(6, 150, 215, 0.14)";
      ctx.strokeStyle = isCrossing ? "#fbbf24" : "#38bdf8";
      ctx.lineWidth = 1.25;
      if (isCrossing) ctx.setLineDash([5, 4]);
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Selected shape Resize / Vertex Handles + Rotation Knob in Select mode
    if (toolMode === "select" && activeShapeId) {
      const sel = shapes.find((s) => s.id === activeShapeId);
      if (sel) {
        for (const h of getHandlesForShape(sel)) {
          const hx = cx + h.wx * pxPerMm;
          const hy = cy - h.wy * pxPerMm;
          const hot = h.id === hoveredHandle;
          ctx.save();
          ctx.fillStyle = hot ? "#38bdf8" : "#ffffff";
          ctx.strokeStyle = "#0696d7";
          ctx.lineWidth = 1.6;
          if (h.kind === "vertex") {
            ctx.beginPath();
            ctx.arc(hx, hy, hot ? 5 : 3.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            const r = hot ? 4.5 : 3.5;
            ctx.fillRect(hx - r, hy - r, r * 2, r * 2);
            ctx.strokeRect(hx - r, hy - r, r * 2, r * 2);
          }
          ctx.restore();
        }
        // Rotation Handle below selected non-circle primitive (drag to rotate in 5° or 1° Shift steps!)
        if (sel.kind === "rect" || sel.kind === "polygon" || sel.kind === "text") {
          const rxp = cx + sel.xMm * pxPerMm;
          const yBot = cy - (sel.yMm - sel.heightMm * 0.5) * pxPerMm;
          const knobY = yBot + 22;
          const hotR = hoveredRotateRef.current || dragState.current === "rotate";
          ctx.save();
          ctx.strokeStyle = hotR ? "#ffffff" : "#38bdf8";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(rxp, yBot + 2);
          ctx.lineTo(rxp, knobY - 5);
          ctx.stroke();
          ctx.fillStyle = hotR ? "#0696d7" : "#0f172a";
          ctx.beginPath();
          ctx.arc(rxp, knobY, hotR ? 6.5 : 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Tiny curved rotation arrow inside knob
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(rxp, knobY, 2.5, -Math.PI * 0.7, Math.PI * 0.6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2D Sketch Measure / Distance Caliper Overlay
    if (measurePtsRef.current.length >= 1) {
      const mp = measurePtsRef.current;
      const p0 = mp[0];
      const p1 = mp.length >= 2 ? mp[1] : hoverPtRef.current;
      const x0s = cx + p0[0] * pxPerMm;
      const y0s = cy - p0[1] * pxPerMm;
      ctx.save();
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = "#0b0e14";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x0s, y0s, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (p1) {
        const x1s = cx + p1[0] * pxPerMm;
        const y1s = cy - p1[1] * pxPerMm;
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.8;
        ctx.setLineDash(mp.length >= 2 ? [] : [5, 4]);
        ctx.beginPath();
        ctx.moveTo(x0s, y0s);
        ctx.lineTo(x1s, y1s);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#4ade80";
        ctx.beginPath();
        ctx.arc(x1s, y1s, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const dist = Math.hypot(dx, dy);
        const ang = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const label = `D: ${fmtDim(dist, 2)} ${unitLbl}  |  ΔX: ${fmtDim(dx)}  ΔY: ${fmtDim(dy)}  ∠${ang.toFixed(1)}°`;
        const mx = (x0s + x1s) * 0.5;
        const my = (y0s + y1s) * 0.5 - 16;
        ctx.font = "700 11px monospace";
        const tw = ctx.measureText(label).width + 14;
        ctx.fillStyle = "rgba(15, 23, 42, 0.95)";
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.2;
        ctx.fillRect(mx - tw * 0.5, my - 10, tw, 20);
        ctx.strokeRect(mx - tw * 0.5, my - 10, tw, 20);
        ctx.fillStyle = "#fde68a";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, mx, my);
      }
      ctx.restore();
    }

    // Live Shape Preview (Rect, CenterRect, Center-Diameter Circle, Slot, Polygon)
    const ad = activeDrawRef.current;
    if (ad) {
      ctx.save();
      const isCircle = ad.tool === "circle";
      const isCenter = ad.tool === "centerRect";
      const wVal = Math.max(0.1, parseFloat(ad.wStr) || Math.abs(ad.x1 - ad.x0));
      const hVal = isCircle ? wVal : Math.max(0.1, parseFloat(ad.hStr) || Math.abs(ad.y1 - ad.y0));
      const dirX = ad.x1 >= ad.x0 ? 1 : -1;
      const dirY = ad.y1 >= ad.y0 ? 1 : -1;

      let hudAnchorX = cx + ad.x1 * pxPerMm;
      let hudAnchorY = cy - ad.y1 * pxPerMm;

      if (isCircle) {
        const rPx = wVal * 0.5 * pxPerMm;
        const cpx = cx + ad.x0 * pxPerMm;
        const cpy = cy - ad.y0 * pxPerMm;
        ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cpx, cpy, Math.max(1, rPx), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const ang = Math.atan2(-(ad.y1 - ad.y0), ad.x1 - ad.x0);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cpx - Math.cos(ang) * rPx, cpy - Math.sin(ang) * rPx);
        ctx.lineTo(cpx + Math.cos(ang) * rPx, cpy + Math.sin(ang) * rPx);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cpx, cpy, 2.5, 0, Math.PI * 2);
        ctx.fill();
        hudAnchorX = cpx + rPx + 14;
        hudAnchorY = cpy - 18;
      } else {
        const minX = isCenter ? ad.x0 - wVal * 0.5 : Math.min(ad.x0, ad.x0 + dirX * wVal);
        const maxY = isCenter ? ad.y0 + hVal * 0.5 : Math.max(ad.y0, ad.y0 + dirY * hVal);
        const px0 = cx + minX * pxPerMm;
        const py0 = cy - maxY * pxPerMm;
        const pw = wVal * pxPerMm;
        const ph = hVal * pxPerMm;

        ctx.fillStyle = "rgba(56, 189, 248, 0.13)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        if (ad.tool === "polygon") {
          const sides = Math.max(3, Math.min(24, Math.round(parseFloat(ad.sidesStr) || 6)));
          const pcx = px0 + pw * 0.5;
          const pcy = py0 + ph * 0.5;
          ctx.beginPath();
          for (let i = 0; i < sides; i++) {
            const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
            const vx = pcx + pw * 0.5 * Math.cos(a);
            const vy = pcy - ph * 0.5 * Math.sin(a);
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(px0, py0, pw, ph);
          ctx.strokeRect(px0, py0, pw, ph);
        }

        if (isCenter) {
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px0, py0);
          ctx.lineTo(px0 + pw, py0 + ph);
          ctx.moveTo(px0 + pw, py0);
          ctx.lineTo(px0, py0 + ph);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Place floating dimension pill cleanly ABOVE the top edge (never under the cursor!)
        hudAnchorX = px0 + pw * 0.5 - 88;
        hudAnchorY = py0 - 52;
      }

      // Smoothly position the floating dimension HUD via DOM ref (0 React renders!)
      if (drawHudRef.current) {
        const boxW = ad.tool === "polygon" ? 268 : ad.tool === "circle" ? 148 : 210;
        const left = Math.max(12, Math.min(cw - boxW - 12, hudAnchorX));
        const top = Math.max(94, Math.min(ch - 82, hudAnchorY));
        drawHudRef.current.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      }
      ctx.restore();
    }

    // Live 3-Point Arc Preview
    const da = draftArcRef.current;
    const hp = hoverPtRef.current;
    if (toolMode === "arc" && da.length > 0 && hp) {
      ctx.save();
      const p1 = da[0];
      if (da.length === 1) {
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + p1[0] * pxPerMm, cy - p1[1] * pxPerMm);
        ctx.lineTo(cx + hp[0] * pxPerMm, cy - hp[1] * pxPerMm);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (da.length === 2) {
        const arcRes = computeThreePointArc(p1, da[1], hp, 36);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        arcRes.points.forEach(([wx, wy], i) => {
          const px = cx + wx * pxPerMm;
          const py = cy - wy * pxPerMm;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    // Live Polyline / Spline Preview
    const dp = draftPolyRef.current;
    if ((toolMode === "polyline" || toolMode === "spline") && dp.length > 0) {
      ctx.save();
      ctx.beginPath();
      dp.forEach(([wx, wy], i) => {
        const px = cx + wx * pxPerMm;
        const py = cy - wy * pxPerMm;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (hp) ctx.lineTo(cx + hp[0] * pxPerMm, cy - hp[1] * pxPerMm);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (dp.length >= 3) {
        const fx = cx + dp[0][0] * pxPerMm;
        const fy = cy - dp[0][1] * pxPerMm;
        ctx.strokeStyle = snapInfoRef.current?.closeLoop ? "#4ade80" : "rgba(56, 189, 248, 0.6)";
        ctx.lineWidth = snapInfoRef.current?.closeLoop ? 2.4 : 1.2;
        ctx.beginPath();
        ctx.arc(fx, fy, snapInfoRef.current?.closeLoop ? 7 : 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (hp && !polyTyping) {
        const prev = dp[dp.length - 1];
        const segLen = Math.hypot(hp[0] - prev[0], hp[1] - prev[1]);
        const angDeg = ((Math.atan2(hp[1] - prev[1], hp[0] - prev[0]) * 180) / Math.PI + 360) % 360;
        const midPx = cx + ((prev[0] + hp[0]) * 0.5) * pxPerMm;
        const midPy = cy - ((prev[1] + hp[1]) * 0.5) * pxPerMm - 14;
        const txt = `${segLen.toFixed(1)} mm · ${angDeg.toFixed(0)}°`;
        ctx.font = "600 10px system-ui, sans-serif";
        const tw = ctx.measureText(txt).width + 10;
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeStyle = "#0696d7";
        ctx.lineWidth = 1;
        ctx.fillRect(midPx - tw * 0.5, midPy - 8, tw, 16);
        ctx.strokeRect(midPx - tw * 0.5, midPy - 8, tw, 16);
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(txt, midPx, midPy);
      }
      ctx.restore();
    }

    // Minimal, Razor-Sharp Fusion OSNAP Indicator (NO cluttered text box chasing the mouse!)
    const si = snapInfoRef.current;
    const showSnap =
      si &&
      si.kind !== "none" &&
      (toolMode !== "select" || dragState.current === "move" || dragState.current === "handle") &&
      toolMode !== "trim" &&
      toolMode !== "dimension";

    if (showSnap && si) {
      const sxp = cx + si.x * pxPerMm;
      const syp = cy - si.y * pxPerMm;
      ctx.save();

      if (si.guideFrom) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx + si.guideFrom[0] * pxPerMm, cy - si.guideFrom[1] * pxPerMm);
        ctx.lineTo(sxp, syp);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (si.kind === "perp" && si.perpCorner && si.perpPrev) {
        const corner = si.perpCorner;
        const prev = si.perpPrev;
        const u1x = prev[0] - corner[0];
        const u1y = -(prev[1] - corner[1]);
        const l1 = Math.hypot(u1x, u1y) || 1;
        const u2x = si.x - corner[0];
        const u2y = -(si.y - corner[1]);
        const l2 = Math.hypot(u2x, u2y) || 1;
        const sz = 10;
        const cpx = cx + corner[0] * pxPerMm;
        const cpy = cy - corner[1] * pxPerMm;
        const p1x = cpx + (u1x / l1) * sz;
        const p1y = cpy + (u1y / l1) * sz;
        const p2x = cpx + (u2x / l2) * sz;
        const p2y = cpy + (u2y / l2) * sz;
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + (u2x / l2) * sz, p1y + (u2y / l2) * sz);
        ctx.lineTo(p2x, p2y);
        ctx.stroke();
      }

      // Crisp Fusion Snap Glyph right at the snapped vertex/point
      if (si.kind === "origin") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sxp, syp, 6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (si.kind === "endpoint") {
        ctx.strokeStyle = si.closeLoop ? "#4ade80" : "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.strokeRect(sxp - 4.5, syp - 4.5, 9, 9);
      } else if (si.kind === "midpoint") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sxp, syp - 6.5);
        ctx.lineTo(sxp + 6, syp + 4.5);
        ctx.lineTo(sxp - 6, syp + 4.5);
        ctx.closePath();
        ctx.stroke();
      } else if (si.kind === "center") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sxp, syp, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (si.kind === "quadrant") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sxp, syp - 5.5);
        ctx.lineTo(sxp + 5.5, syp);
        ctx.lineTo(sxp, syp + 5.5);
        ctx.lineTo(sxp - 5.5, syp);
        ctx.closePath();
        ctx.stroke();
      } else if (si.kind === "intersection") {
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sxp - 4.5, syp - 4.5);
        ctx.lineTo(sxp + 4.5, syp + 4.5);
        ctx.moveTo(sxp + 4.5, syp - 4.5);
        ctx.lineTo(sxp - 4.5, syp + 4.5);
        ctx.stroke();
      } else if (si.kind === "grid") {
        // Subtle crisp blue Fusion grid-lock square (no giant crosshair clutter!)
        ctx.strokeStyle = "#38bdf8";
        ctx.fillStyle = "rgba(6, 150, 215, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.fillRect(sxp - 3.5, syp - 3.5, 7, 7);
        ctx.strokeRect(sxp - 3.5, syp - 3.5, 7, 7);
      }

      // Tiny 1-char constraint icon badge ONLY for named geometric snaps (never for grid/free!)
      const tinyGlyph =
        si.closeLoop
          ? "⊙"
          : si.kind === "midpoint"
          ? "△"
          : si.kind === "horiz"
          ? "―"
          : si.kind === "vert"
          ? "|"
          : si.kind === "perp"
          ? "∟"
          : si.kind === "intersection"
          ? "✕"
          : "";
      if (tinyGlyph) {
        const bx = sxp + 9;
        const by = syp - 15;
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeStyle = si.closeLoop || si.kind === "perp" || si.kind === "intersection" ? "#4ade80" : "#38bdf8";
        ctx.lineWidth = 1;
        ctx.fillRect(bx, by, 14, 14);
        ctx.strokeRect(bx, by, 14, 14);
        ctx.fillStyle = si.closeLoop || si.kind === "perp" || si.kind === "intersection" ? "#4ade80" : "#e2e8f0";
        ctx.font = "bold 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tinyGlyph, bx + 7, by + 7);
      }
      ctx.restore();
    }

    // Workpiece XY Origin red dot
    const ox = job.xyOrigin.includes("left") ? sx : job.xyOrigin.includes("right") ? sx + sw : cx;
    const oy = job.xyOrigin.includes("front") ? sy + sh : job.xyOrigin.includes("back") ? sy : cy;
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(ox, oy, 4, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawCanvasRef = useRef(drawCanvas);
  drawCanvasRef.current = drawCanvas;

  const scheduleDraw = () => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      drawCanvasRef.current();
    });
  };

  // Dedicated ResizeObserver (ONLY allocates canvas backing buffer on actual container resize!)
  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(300, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvasSizeRef.current.w !== w || canvasSizeRef.current.h !== h || canvasSizeRef.current.dpr !== dpr) {
        canvasSizeRef.current = { w, h, dpr };
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      scheduleDraw();
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Redraw whenever persistent props/state change
  useEffect(() => {
    scheduleDraw();
  }, [job, cachedShapes, activeShapeId, selectedRegionIds, toolMode, activeDraw, draftPoly, draftArcPts, polyTyping, showDimensions, referenceBodies, cachedOtherPlaneShapes, traceImage]);

  // Reset active transient drawings when switching tools
  useEffect(() => {
    setActiveDraw(null);
    setDraftPoly([]);
    setDraftArcPts([]);
    setPolyTyping(false);
    setPolyLenStr("");
    setPolyAngStr("");
    trimHoverRef.current = null;
    if (toolMode !== "dimension" && toolMode !== "select") {
      setInlineEditDim(null);
    }
    setCursorStyle(toolMode === "select" ? "default" : toolMode === "trim" ? "pointer" : "crosshair");
  }, [toolMode]);

  useEffect(() => {
    if (inlineEditDim) {
      const id = window.setTimeout(() => {
        editDimWRef.current?.focus();
        editDimWRef.current?.select();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [inlineEditDim?.shapeId]);

  useEffect(() => {
    if (activeDraw?.awaitingConfirm) {
      const id = window.setTimeout(() => {
        widthInputRef.current?.focus();
        widthInputRef.current?.select();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [activeDraw?.awaitingConfirm]);

  const finishPolyline = (ptsOverride?: [number, number][]) => {
    const pts = ptsOverride ?? draftPolyRef.current;
    if (pts.length >= 2) {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
      const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
      const isLoop = pts.length >= 4 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.75;
      onAddShape({
        id: `vec-${Date.now()}`,
        name: `${toolMode === "spline" ? "Spline" : isLoop ? "Line Loop" : "Line"} ${shapes.length + 1}`,
        kind: toolMode === "spline" ? "spline" : "polyline",
        visible: true,
        xMm: Number(midX.toFixed(2)),
        yMm: Number(midY.toFixed(2)),
        widthMm: Math.max(2, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
        heightMm: Math.max(2, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: pts.length,
        points: pts.map(([px, py]) => [Number((px - midX).toFixed(2)), Number((py - midY).toFixed(2))]),
        depthMm: 4,
        role: "cutout",
      });
    }
    setDraftPoly([]);
    setPolyTyping(false);
    setPolyLenStr("");
    setPolyAngStr("");
  };

  const commitActiveDraw = (draw: ActiveDrawState) => {
    const isCircle = draw.tool === "circle";
    const isCenter = draw.tool === "centerRect";
    const isSlot = draw.tool === "slot";
    const wParsed = Math.max(0.5, parseFloat(draw.wStr) || Math.abs(draw.x1 - draw.x0) || 10);
    const hParsed = isCircle ? wParsed : Math.max(0.5, parseFloat(draw.hStr) || Math.abs(draw.y1 - draw.y0) || 10);
    const sides = Math.max(3, Math.min(24, Math.round(parseFloat(draw.sidesStr) || 6)));
    const dirX = draw.x1 >= draw.x0 ? 1 : -1;
    const dirY = draw.y1 >= draw.y0 ? 1 : -1;

    const cx = isCircle || isCenter ? draw.x0 : draw.x0 + dirX * wParsed * 0.5;
    const cy = isCircle || isCenter ? draw.y0 : draw.y0 + dirY * hParsed * 0.5;
    const kind: VectorShapeKind = isSlot || isCenter ? "rect" : (draw.tool as VectorShapeKind);
    const label = isSlot ? "Slot" : isCenter ? "Center Rect" : kind === "rect" ? "Rectangle" : kind === "circle" ? "Circle" : "Polygon";

    onAddShape({
      id: `vec-${Date.now()}`,
      name: `${label} ${shapes.length + 1}`,
      kind,
      visible: true,
      xMm: Number(cx.toFixed(2)),
      yMm: Number(cy.toFixed(2)),
      widthMm: Number(wParsed.toFixed(2)),
      heightMm: Number(hParsed.toFixed(2)),
      rotationDeg: 0,
      cornerRadiusMm: isSlot ? Number((Math.min(wParsed, hParsed) * 0.5).toFixed(2)) : 0,
      sides,
      depthMm: 4,
      role: "cutout",
    });
    setActiveDraw(null);
  };

  const commitThreePointArc = (p1: [number, number], p2: [number, number], p3: [number, number]) => {
    const arcRes = computeThreePointArc(p1, p2, p3, 36);
    const xs = arcRes.points.map((p) => p[0]);
    const ys = arcRes.points.map((p) => p[1]);
    const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
    const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
    onAddShape({
      id: `vec-${Date.now()}`,
      name: `Arc ${shapes.length + 1}`,
      kind: "arc",
      visible: true,
      xMm: Number(midX.toFixed(2)),
      yMm: Number(midY.toFixed(2)),
      widthMm: Math.max(1, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
      heightMm: Math.max(1, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 36,
      points: [
        [Number((p1[0] - midX).toFixed(2)), Number((p1[1] - midY).toFixed(2))],
        [Number((p2[0] - midX).toFixed(2)), Number((p2[1] - midY).toFixed(2))],
        [Number((p3[0] - midX).toFixed(2)), Number((p3[1] - midY).toFixed(2))],
      ],
      depthMm: 4,
      role: "cutout",
    });
    setDraftArcPts([]);
  };

  const openInlineDimForShape = (sh: VectorShape) => {
    onSelectShape(sh.id);
    setInlineEditDim({
      shapeId: sh.id,
      wStr: sh.widthMm.toFixed(1),
      hStr: sh.heightMm.toFixed(1),
      rStr: sh.cornerRadiusMm.toFixed(1),
      xStr: sh.xMm.toFixed(1),
      yStr: sh.yMm.toFixed(1),
      isCircle: sh.kind === "circle" && Math.abs(sh.widthMm - sh.heightMm) < 0.25,
    });
  };

  const commitInlineEditDim = () => {
    if (!inlineEditDim) return;
    const w = Math.max(0.5, parseFloat(inlineEditDim.wStr) || 10);
    const h = inlineEditDim.isCircle ? w : Math.max(0.5, parseFloat(inlineEditDim.hStr) || 10);
    const r = Math.max(0, parseFloat(inlineEditDim.rStr) || 0);
    const x = parseFloat(inlineEditDim.xStr);
    const y = parseFloat(inlineEditDim.yStr);
    onUpdateShape(inlineEditDim.shapeId, {
      widthMm: Number(w.toFixed(2)),
      heightMm: Number(h.toFixed(2)),
      cornerRadiusMm: Number(r.toFixed(2)),
      ...(Number.isFinite(x) ? { xMm: Number(x.toFixed(2)) } : {}),
      ...(Number.isFinite(y) ? { yMm: Number(y.toFixed(2)) } : {}),
    });
    setInlineEditDim(null);
  };

  const executeTrim = (target: TrimHoverTarget) => {
    const sh = shapes.find((s) => s.id === target.shapeId);
    if (!sh) return;
    if (sh.kind === "polyline" && sh.points && sh.points.length >= 3 && target.segIdx >= 0) {
      const pts = sh.points.map(([px, py]): [number, number] => [sh.xMm + px, sh.yMm + py]);
      if (isClosedSketchShape(sh)) {
        const uniquePts = pts.slice(0, pts.length - 1);
        const n = uniquePts.length;
        const reordered: [number, number][] = [];
        for (let k = 0; k < n; k++) reordered.push(uniquePts[(target.segIdx + 1 + k) % n]);
        const xs = reordered.map((p) => p[0]);
        const ys = reordered.map((p) => p[1]);
        const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
        const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
        onUpdateShape(sh.id, {
          xMm: Number(midX.toFixed(2)),
          yMm: Number(midY.toFixed(2)),
          widthMm: Math.max(1, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
          heightMm: Math.max(1, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
          points: reordered.map(([px, py]) => [Number((px - midX).toFixed(2)), Number((py - midY).toFixed(2))]),
        });
        trimHoverRef.current = null;
        return;
      } else {
        const left = pts.slice(0, target.segIdx + 1);
        const right = pts.slice(target.segIdx + 1);
        const keep = left.length >= 2 ? left : right;
        if (keep.length >= 2) {
          const xs = keep.map((p) => p[0]);
          const ys = keep.map((p) => p[1]);
          const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
          const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
          onUpdateShape(sh.id, {
            xMm: Number(midX.toFixed(2)),
            yMm: Number(midY.toFixed(2)),
            widthMm: Math.max(1, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
            heightMm: Math.max(1, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
            points: keep.map(([px, py]) => [Number((px - midX).toFixed(2)), Number((py - midY).toFixed(2))]),
          });
          if (left.length >= 2 && right.length >= 2) {
            const rxs = right.map((p) => p[0]);
            const rys = right.map((p) => p[1]);
            const rMidX = (Math.min(...rxs) + Math.max(...rxs)) * 0.5;
            const rMidY = (Math.min(...rys) + Math.max(...rys)) * 0.5;
            onAddShape({
              ...sh,
              id: `vec-${Date.now()}`,
              name: `${sh.name} (Split)`,
              xMm: Number(rMidX.toFixed(2)),
              yMm: Number(rMidY.toFixed(2)),
              widthMm: Math.max(1, Number((Math.max(...rxs) - Math.min(...rxs)).toFixed(2))),
              heightMm: Math.max(1, Number((Math.max(...rys) - Math.min(...rys)).toFixed(2))),
              points: right.map(([px, py]) => [Number((px - rMidX).toFixed(2)), Number((py - rMidY).toFixed(2))]),
            });
          }
          trimHoverRef.current = null;
          return;
        }
      }
    }
    if (onDeleteShape) {
      onDeleteShape(sh.id);
      trimHoverRef.current = null;
    }
  };

  // Fusion Live Keyboard Input (Top Row + Numpad + EU Comma Decimal)
  useEffect(() => {
    const extractNumericChar = (e: KeyboardEvent): string | null => {
      if (e.code === "NumpadDecimal" || e.key === "," || e.key === ".") return ".";
      if (/^Numpad[0-9]$/.test(e.code)) return e.code.slice(6);
      if (/^[0-9]$/.test(e.key)) return e.key;
      return null;
    };

    const focusAtEnd = (el: HTMLInputElement | null, selectAll = false) => {
      if (!el) return;
      el.focus();
      if (selectAll) el.select();
      else {
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore
        }
      }
    };

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      if (e.key === "Escape") {
        if (inlineEditDim) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setInlineEditDim(null);
          return;
        }
        if (activeDrawRef.current) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setActiveDraw(null);
          return;
        }
        if (draftArcRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setDraftArcPts([]);
          return;
        }
        if (measurePtsRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          measurePtsRef.current = [];
          scheduleDraw();
          return;
        }
        if (draftPolyRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          if (draftPolyRef.current.length >= 2) finishPolyline();
          else setDraftPoly([]);
          return;
        }
      }

      if (inInput) return;

      // Ctrl+C / Ctrl+V Sketch Copy & Paste
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const sel = shapes.find((s) => s.id === activeShapeId);
        if (sel) {
          e.preventDefault();
          clipboardShapeRef.current = { ...sel, points: sel.points ? sel.points.map(([x, y]) => [x, y]) : undefined };
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && clipboardShapeRef.current) {
        e.preventDefault();
        const src = clipboardShapeRef.current;
        const pasted: VectorShape = {
          ...src,
          id: `vec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          name: `${src.name} (Paste)`,
          xMm: Number((src.xMm + 12).toFixed(2)),
          yMm: Number((src.yMm - 12).toFixed(2)),
          points: src.points ? src.points.map(([x, y]) => [x, y]) : undefined,
        };
        clipboardShapeRef.current = pasted;
        onAddShape(pasted);
        return;
      }

      if (e.key === "Home" || e.key === "F6") {
        e.preventDefault();
        fitSketchToView();
        return;
      }

      // Arrow key nudging & multi-select Delete for highlighted shapes in Select mode
      if (toolMode === "select" && !activeDrawRef.current && draftPolyRef.current.length === 0) {
        const targetIds = new Set<string>(multiSelectedIdsRef.current);
        if (activeShapeId) targetIds.add(activeShapeId);
        if (targetIds.size > 0) {
          if ((e.key === "Delete" || e.key === "Backspace") && multiSelectedIdsRef.current.size > 1 && onDeleteShape) {
            e.preventDefault();
            e.stopPropagation();
            for (const id of targetIds) onDeleteShape(id);
            multiSelectedIdsRef.current.clear();
            onSelectShape("");
            return;
          }
          const step = e.shiftKey ? 0.1 : 1.0;
          let dx = 0;
          let dy = 0;
          if (e.key === "ArrowLeft") dx = -step;
          else if (e.key === "ArrowRight") dx = step;
          else if (e.key === "ArrowUp") dy = step;
          else if (e.key === "ArrowDown") dy = -step;
          if (dx !== 0 || dy !== 0) {
            e.preventDefault();
            e.stopPropagation();
            onBeginModify?.();
            for (const id of targetIds) {
              const sh = shapes.find((s) => s.id === id);
              if (sh) {
                onUpdateShape(id, {
                  xMm: Number((sh.xMm + dx).toFixed(2)),
                  yMm: Number((sh.yMm + dy).toFixed(2)),
                });
              }
            }
            return;
          }
        }
      }

      const numChar = extractNumericChar(e);
      const ad = activeDrawRef.current;

      if (ad) {
        if (e.key === "Enter" || e.code === "NumpadEnter") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          commitActiveDraw(ad);
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          const nextField =
            ad.tool === "circle"
              ? "w"
              : ad.tool === "polygon"
              ? ad.activeField === "w"
                ? "h"
                : ad.activeField === "h"
                ? "sides"
                : "w"
              : ad.activeField === "w"
              ? "h"
              : "w";
          setActiveDraw((prev) => (prev ? { ...prev, activeField: nextField } : null));
          window.setTimeout(() => {
            const ref = nextField === "w" ? widthInputRef.current : nextField === "h" ? heightInputRef.current : sidesInputRef.current;
            focusAtEnd(ref, true);
          }, 0);
          return;
        }
        if (numChar !== null || e.key === "Backspace") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          const fld = ad.activeField;
          setActiveDraw((prev) => {
            if (!prev) return null;
            const applyEdit = (cur: string, alreadyLocked: boolean) => {
              if (e.key === "Backspace") return alreadyLocked ? cur.slice(0, -1) : "";
              const ch = numChar ?? "";
              if (!alreadyLocked) return ch === "." ? "0." : ch;
              if (ch === "." && cur.includes(".")) return cur;
              return cur + ch;
            };
            if (fld === "w") return { ...prev, wStr: applyEdit(prev.wStr, prev.lockW), lockW: true };
            if (fld === "h") return { ...prev, hStr: applyEdit(prev.hStr, prev.lockH), lockH: true };
            return { ...prev, sidesStr: applyEdit(prev.sidesStr, true) };
          });
          window.setTimeout(() => {
            const ref = fld === "w" ? widthInputRef.current : fld === "h" ? heightInputRef.current : sidesInputRef.current;
            focusAtEnd(ref, false);
          }, 0);
          return;
        }
      }

      const dp = draftPolyRef.current;
      if ((toolMode === "polyline" || toolMode === "spline") && dp.length >= 1) {
        if (e.key === "Enter" || e.code === "NumpadEnter") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          if (dp.length >= 2) finishPolyline();
          return;
        }
        if (numChar !== null) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setPolyTyping(true);
          setPolyField("len");
          setPolyLenStr(numChar === "." ? "0." : numChar);
          const prev = dp[dp.length - 1];
          const hp = hoverPtRef.current;
          const curAng = hp
            ? (((Math.atan2(hp[1] - prev[1], hp[0] - prev[0]) * 180) / Math.PI + 360) % 360).toFixed(0)
            : "0";
          setPolyAngStr(curAng);
          window.setTimeout(() => focusAtEnd(polyLenRef.current, false), 0);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toolMode, inlineEditDim, activeShapeId, shapes, onUpdateShape, onDeleteShape, onSelectShape]);

  // Clear multi-selection whenever selection is cleared externally (e.g. Esc in App.tsx)
  useEffect(() => {
    if (!activeShapeId && multiSelectedIdsRef.current.size > 0) {
      multiSelectedIdsRef.current.clear();
      scheduleDraw();
    }
  }, [activeShapeId]);

  const commitTypedPolySegment = () => {
    const dp = draftPolyRef.current;
    if (dp.length === 0) return;
    const len = parseFloat(polyLenStr);
    const ang = parseFloat(polyAngStr);
    if (!Number.isFinite(len) || len <= 0) {
      setPolyTyping(false);
      return;
    }
    const prev = dp[dp.length - 1];
    const rad = ((Number.isFinite(ang) ? ang : 0) * Math.PI) / 180;
    const nx = Number((prev[0] + Math.cos(rad) * len).toFixed(2));
    const ny = Number((prev[1] + Math.sin(rad) * len).toFixed(2));
    setDraftPoly((pts) => [...pts, [nx, ny]]);
    setPolyTyping(false);
    setPolyLenStr("");
    setPolyAngStr("");
  };

  const updateActiveDrawField = (patch: Partial<Pick<ActiveDrawState, "wStr" | "hStr" | "sidesStr" | "lockW" | "lockH">>) => {
    setActiveDraw((prev) => (prev ? { ...prev, ...patch } : null));
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%", height: "100%", background: "#0b0e14", overflow: "hidden" }}>
      <canvas
        ref={canvasRef}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          e.preventDefault();
          const canvas = canvasRef.current;
          if (!canvas) return;
          const rect = canvas.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const factor = e.deltaY < 0 ? 1.14 : 0.88;
          const oldZoom = viewZoomRef.current;
          const nextZoom = Math.max(0.25, Math.min(30, oldZoom * factor));
          const { w, h } = canvasSizeRef.current;
          const oldScale = getScalePxPerMm(w, h);
          const newScale = (oldScale / oldZoom) * nextZoom;
          const wx = (mx - (w * 0.5 + viewPanRef.current.x)) / oldScale;
          const wy = -(my - (h * 0.5 + viewPanRef.current.y)) / oldScale;
          viewZoomRef.current = nextZoom;
          viewPanRef.current = {
            x: mx - w * 0.5 - wx * newScale,
            y: my - h * 0.5 + wy * newScale,
          };
          scheduleDraw();
          if (activeDrawRef.current || inlineEditDim || draftPolyRef.current.length >= 2) {
            setOverlayTick((t) => t + 1);
          }
        }}
        onPointerDown={(e) => {
          lastMouse.current = { x: e.clientX, y: e.clientY };
          pointerDownScreen.current = { x: e.clientX, y: e.clientY };
          if (e.button === 2 || e.button === 1) {
            if (e.button === 2) rightClickStart.current = { x: e.clientX, y: e.clientY };
            dragState.current = "pan";
            return;
          }
          const [rawX, rawY] = screenToWorld(e.clientX, e.clientY);
          const inf = resolveInference(rawX, rawY);
          const [wx, wy] = [inf.x, inf.y];
          snapInfoRef.current = inf;
          hoverPtRef.current = [wx, wy];

          if (toolMode === "polyline" || toolMode === "spline") {
            const dp = draftPolyRef.current;
            if (dp.length >= 3 && Math.hypot(wx - dp[0][0], wy - dp[0][1]) < 1.2) {
              finishPolyline([...dp, dp[0]]);
              return;
            }
            setDraftPoly((pts) => [...pts, [wx, wy]]);
            setPolyTyping(false);
            return;
          }

          if (toolMode === "arc") {
            const da = draftArcRef.current;
            if (da.length === 0) setDraftArcPts([[wx, wy]]);
            else if (da.length === 1) {
              if (Math.hypot(wx - da[0][0], wy - da[0][1]) > 0.5) setDraftArcPts([da[0], [wx, wy]]);
            } else {
              commitThreePointArc(da[0], da[1], [wx, wy]);
            }
            return;
          }

          if (toolMode === "rect" || toolMode === "centerRect" || toolMode === "circle" || toolMode === "slot" || toolMode === "polygon") {
            if (activeDrawRef.current) {
              commitActiveDraw(activeDrawRef.current);
              dragState.current = "none";
              return;
            }
            dragState.current = "drawDrag";
            setActiveDraw({
              tool: toolMode,
              x0: wx,
              y0: wy,
              x1: wx,
              y1: wy,
              lockW: false,
              lockH: false,
              wStr: "0.0",
              hStr: "0.0",
              sidesStr: "6",
              activeField: "w",
              awaitingConfirm: false,
            });
            return;
          }

          if (toolMode === "trim") {
            const hit = hitTestShape(rawX, rawY);
            if (hit) executeTrim({ shapeId: hit.shape.id, segIdx: hit.segIdx });
            return;
          }

          if (toolMode === "dimension") {
            const hit = hitTestShape(rawX, rawY);
            if (hit) openInlineDimForShape(hit.shape);
            else setInlineEditDim(null);
            return;
          }

          if (toolMode === "measure") {
            if (measurePtsRef.current.length >= 2) measurePtsRef.current = [[wx, wy]];
            else measurePtsRef.current = [...measurePtsRef.current, [wx, wy]];
            scheduleDraw();
            return;
          }

          if (toolMode === "select") {
            const isMultiMod = e.ctrlKey || e.metaKey || e.shiftKey;

            // When holding Ctrl or Shift, prioritize multi-selecting profiles/regions cleanly (no accidental edge/center drags!)
            if (isMultiMod) {
              const hitReg = hitTestRegion(rawX, rawY);
              if (hitReg && onToggleRegionSelect) {
                onToggleRegionSelect(hitReg.id);
                setInlineEditDim(null);
                scheduleDraw();
                return;
              }
              const hitSh = hitTestShape(rawX, rawY);
              if (hitSh) {
                if (onToggleRegionSelect) onToggleRegionSelect(hitSh.shape.id);
                if (activeShapeId) multiSelectedIdsRef.current.add(activeShapeId);
                if (multiSelectedIdsRef.current.has(hitSh.shape.id)) multiSelectedIdsRef.current.delete(hitSh.shape.id);
                else multiSelectedIdsRef.current.add(hitSh.shape.id);
                setInlineEditDim(null);
                scheduleDraw();
                return;
              }
            }

            // 0. Check Rotation Knob below selected primitive
            if (activeShapeId) {
              const sel = shapes.find((s) => s.id === activeShapeId);
              if (sel && (sel.kind === "rect" || sel.kind === "polygon" || sel.kind === "text")) {
                const { w, h } = canvasSizeRef.current;
                const pxPerMm = getScalePxPerMm(w, h);
                const knobWx = sel.xMm;
                const knobWy = sel.yMm - sel.heightMm * 0.5 - 22 / Math.max(0.2, pxPerMm);
                const rTol = Math.max(1.8, 9.5 / Math.max(0.2, pxPerMm));
                if (Math.hypot(rawX - knobWx, rawY - knobWy) <= rTol) {
                  didPushDragUndoRef.current = false;
                  rotateDragRef.current = { shape: sel };
                  dragState.current = "rotate";
                  setInlineEditDim(null);
                  return;
                }
              }
            }
            // 1. Check clickable W / H / Ø dimension pill first (single click opens inline editor like Fusion!)
            const sub = hitTestSubElement(rawX, rawY);
            if (sub.dim) {
              openInlineDimForShape(sub.dim.shape);
              return;
            }

            // 2. Check selected shape corner/vertex drag handles
            if (activeShapeId) {
              const sel = shapes.find((s) => s.id === activeShapeId);
              if (sel) {
                const { w, h } = canvasSizeRef.current;
                const hTol = Math.max(1.6, 9 / Math.max(0.2, getScalePxPerMm(w, h)));
                const hitHandle = getHandlesForShape(sel).find((hd) => Math.hypot(rawX - hd.wx, rawY - hd.wy) <= hTol);
                if (hitHandle) {
                  didPushDragUndoRef.current = false;
                  handleDragRef.current = { shape: sel, handle: hitHandle };
                  dragState.current = "handle";
                  setInlineEditDim(null);
                  return;
                }
              }
            }

            // 3. Check center dot of selected shape -> clean immediate Move drag
            if (sub.center) {
              didPushDragUndoRef.current = false;
              moveStart.current = {
                id: sub.center.id,
                rawX,
                rawY,
                shapeX: sub.center.xMm,
                shapeY: sub.center.yMm,
              };
              dragState.current = "pendingMove";
              setInlineEditDim(null);
              return;
            }

            // 4. Check individual edge -> select shape + start single-edge stretch drag!
            if (sub.edge) {
              didPushDragUndoRef.current = false;
              if (!isMultiMod) multiSelectedIdsRef.current.clear();
              onSelectShape(sub.edge.shape.id);
              edgeDragRef.current = {
                shape: sub.edge.shape,
                edge: sub.edge.edge,
                segIdx: sub.edge.segIdx,
                startRawX: rawX,
                startRawY: rawY,
              };
              dragState.current = "edge";
              setInlineEditDim(null);
              return;
            }

            // 5. Click inside a decomposed Fusion sketch region (e.g. Intersection A∩B, A\B, B\A, Outer Frame, or unsplit profile!)
            const hitReg = hitTestRegion(rawX, rawY);
            if (hitReg && hitReg.isDerivedRegion) {
              multiSelectedIdsRef.current.clear();
              onSelectShape(hitReg.id);
              setInlineEditDim(null);
              scheduleDraw();
              return;
            }

            // 5b. Click inside an unsplit closed profile or open curve -> highlight/select cleanly (6px deadzone prevents accidental drags!)
            const hit = hitTestShape(rawX, rawY);
            if (hit) {
              multiSelectedIdsRef.current.clear();
              onSelectShape(hit.shape.id);
              setInlineEditDim(null);
              moveStart.current = {
                id: hit.shape.id,
                rawX,
                rawY,
                shapeX: hit.shape.xMm,
                shapeY: hit.shape.yMm,
              };
              dragState.current = "pendingMove";
              return;
            }

            // 6. Click/drag on empty canvas -> clear selection & start Fusion Window/Crossing Box Selection!
            if (!isMultiMod) {
              multiSelectedIdsRef.current.clear();
              onSelectShape("");
            }
            setInlineEditDim(null);
            const canvas = canvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              boxSelectRef.current = { x0: sx, y0: sy, x1: sx, y1: sy };
              dragState.current = "boxSelect";
            }
            return;
          }
        }}
        onPointerMove={(e) => {
          const [rawX, rawY] = screenToWorld(e.clientX, e.clientY);

          if (dragState.current === "pan") {
            const dx = e.clientX - lastMouse.current.x;
            const dy = e.clientY - lastMouse.current.y;
            lastMouse.current = { x: e.clientX, y: e.clientY };
            viewPanRef.current = { x: viewPanRef.current.x + dx, y: viewPanRef.current.y + dy };
            scheduleDraw();
            return;
          }

          // Fusion Window / Crossing Box Selection
          if (dragState.current === "boxSelect" && boxSelectRef.current) {
            const canvas = canvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              boxSelectRef.current.x1 = e.clientX - rect.left;
              boxSelectRef.current.y1 = e.clientY - rect.top;
              scheduleDraw();
            }
            return;
          }

          // 6px deadzone before a profile click turns into a move drag (prevents accidental nudges!)
          if (dragState.current === "pendingMove" && moveStart.current && pointerDownScreen.current) {
            const movedPx = Math.hypot(e.clientX - pointerDownScreen.current.x, e.clientY - pointerDownScreen.current.y);
            if (movedPx < 6) return;
            dragState.current = "move";
            if (!didPushDragUndoRef.current) {
              didPushDragUndoRef.current = true;
              onBeginModify?.();
            }
          }

          if (dragState.current === "move" && moveStart.current) {
            const ms = moveStart.current;
            const inf = resolveInference(ms.shapeX + (rawX - ms.rawX), ms.shapeY + (rawY - ms.rawY), ms.id);
            snapInfoRef.current = inf;
            hoverPtRef.current = [inf.x, inf.y];
            if (coordHudRef.current) coordHudRef.current.textContent = `X: ${inf.x.toFixed(1)}  Y: ${inf.y.toFixed(1)} mm`;
            onUpdateShape(ms.id, { xMm: Number(inf.x.toFixed(2)), yMm: Number(inf.y.toFixed(2)) });
            return;
          }

          // Fusion Single-Edge Dragging (stretch Top / Bottom / Left / Right / Circle Rim / Polyline Segment!)
          if (dragState.current === "edge" && edgeDragRef.current) {
            if (pointerDownScreen.current) {
              const movedPx = Math.hypot(e.clientX - pointerDownScreen.current.x, e.clientY - pointerDownScreen.current.y);
              if (movedPx < 4) return;
            }
            if (!didPushDragUndoRef.current) {
              didPushDragUndoRef.current = true;
              onBeginModify?.();
            }
            const { shape: orig, edge, segIdx, startRawX, startRawY } = edgeDragRef.current;
            const inf = resolveInference(rawX, rawY, orig.id);
            snapInfoRef.current = inf;
            hoverPtRef.current = [inf.x, inf.y];
            if (coordHudRef.current) coordHudRef.current.textContent = `X: ${inf.x.toFixed(1)}  Y: ${inf.y.toFixed(1)} mm`;

            if (edge === "rim" && orig.kind === "circle") {
              const d = Number((Math.max(0.5, Math.hypot(inf.x - orig.xMm, inf.y - orig.yMm)) * 2).toFixed(2));
              onUpdateShape(orig.id, { widthMm: d, heightMm: d });
            } else if (edge === "top") {
              const botY = orig.yMm - orig.heightMm * 0.5;
              const newH = Math.max(1, inf.y - botY);
              onUpdateShape(orig.id, { yMm: Number((botY + newH * 0.5).toFixed(2)), heightMm: Number(newH.toFixed(2)) });
            } else if (edge === "bottom") {
              const topY = orig.yMm + orig.heightMm * 0.5;
              const newH = Math.max(1, topY - inf.y);
              onUpdateShape(orig.id, { yMm: Number((topY - newH * 0.5).toFixed(2)), heightMm: Number(newH.toFixed(2)) });
            } else if (edge === "right") {
              const leftX = orig.xMm - orig.widthMm * 0.5;
              const newW = Math.max(1, inf.x - leftX);
              onUpdateShape(orig.id, { xMm: Number((leftX + newW * 0.5).toFixed(2)), widthMm: Number(newW.toFixed(2)) });
            } else if (edge === "left") {
              const rightX = orig.xMm + orig.widthMm * 0.5;
              const newW = Math.max(1, rightX - inf.x);
              onUpdateShape(orig.id, { xMm: Number((rightX - newW * 0.5).toFixed(2)), widthMm: Number(newW.toFixed(2)) });
            } else if (edge === "seg" && segIdx !== undefined && orig.points && orig.points.length >= 2) {
              const dx = inf.x - startRawX;
              const dy = inf.y - startRawY;
              const nextWorld = orig.points.map(([px, py]): [number, number] => [orig.xMm + px, orig.yMm + py]);
              const lastIdx = nextWorld.length - 1;
              const isClosedLoop =
                orig.kind === "polyline" &&
                nextWorld.length >= 4 &&
                Math.hypot(orig.points[0][0] - orig.points[lastIdx][0], orig.points[0][1] - orig.points[lastIdx][1]) < 0.75;
              const i0 = segIdx % nextWorld.length;
              const i1 = (segIdx + 1) % nextWorld.length;
              nextWorld[i0] = [nextWorld[i0][0] + dx, nextWorld[i0][1] + dy];
              nextWorld[i1] = [nextWorld[i1][0] + dx, nextWorld[i1][1] + dy];
              if (isClosedLoop) {
                if (i0 === 0 || i1 === 0) nextWorld[lastIdx] = [...nextWorld[0]];
                else if (i0 === lastIdx || i1 === lastIdx) nextWorld[0] = [...nextWorld[lastIdx]];
              }
              const xs = nextWorld.map((p) => p[0]);
              const ys = nextWorld.map((p) => p[1]);
              const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
              const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
              onUpdateShape(orig.id, {
                xMm: Number(midX.toFixed(2)),
                yMm: Number(midY.toFixed(2)),
                widthMm: Math.max(0.5, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
                heightMm: Math.max(0.5, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
                points: nextWorld.map(([px, py]) => [Number((px - midX).toFixed(2)), Number((py - midY).toFixed(2))]),
              });
            }
            return;
          }

          // Live Rotation Knob Dragging (5° snap, or 1° with Shift!)
          if (dragState.current === "rotate" && rotateDragRef.current) {
            if (!didPushDragUndoRef.current) {
              didPushDragUndoRef.current = true;
              onBeginModify?.();
            }
            const orig = rotateDragRef.current.shape;
            const rawDeg = (Math.atan2(rawY - orig.yMm, rawX - orig.xMm) * 180) / Math.PI + 90;
            const inc = e.shiftKey ? 1 : 5;
            const snapped = Math.round(rawDeg / inc) * inc;
            const normDeg = ((snapped + 180) % 360 + 360) % 360 - 180;
            if (coordHudRef.current) coordHudRef.current.textContent = `Rotate: ${normDeg.toFixed(1)}°`;
            onUpdateShape(orig.id, { rotationDeg: Number(normDeg.toFixed(1)) });
            return;
          }

          if (dragState.current === "handle" && handleDragRef.current) {
            if (!didPushDragUndoRef.current) {
              didPushDragUndoRef.current = true;
              onBeginModify?.();
            }
            const { shape: orig, handle } = handleDragRef.current;
            const inf = resolveInference(rawX, rawY, orig.id);
            snapInfoRef.current = inf;
            hoverPtRef.current = [inf.x, inf.y];
            if (coordHudRef.current) coordHudRef.current.textContent = `X: ${inf.x.toFixed(1)}  Y: ${inf.y.toFixed(1)} mm`;

            if (handle.kind === "vertex" && handle.vertexIdx !== undefined && orig.points) {
              const nextWorld = orig.points.map(([px, py]): [number, number] => [orig.xMm + px, orig.yMm + py]);
              nextWorld[handle.vertexIdx] = [inf.x, inf.y];
              if (
                orig.kind === "polyline" &&
                nextWorld.length >= 4 &&
                Math.hypot(orig.points[0][0] - orig.points[orig.points.length - 1][0], orig.points[0][1] - orig.points[orig.points.length - 1][1]) < 0.75
              ) {
                if (handle.vertexIdx === 0) nextWorld[nextWorld.length - 1] = [inf.x, inf.y];
                else if (handle.vertexIdx === nextWorld.length - 1) nextWorld[0] = [inf.x, inf.y];
              }
              const xs = nextWorld.map((p) => p[0]);
              const ys = nextWorld.map((p) => p[1]);
              const midX = (Math.min(...xs) + Math.max(...xs)) * 0.5;
              const midY = (Math.min(...ys) + Math.max(...ys)) * 0.5;
              onUpdateShape(orig.id, {
                xMm: Number(midX.toFixed(2)),
                yMm: Number(midY.toFixed(2)),
                widthMm: Math.max(0.5, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2))),
                heightMm: Math.max(0.5, Number((Math.max(...ys) - Math.min(...ys)).toFixed(2))),
                points: nextWorld.map(([px, py]) => [Number((px - midX).toFixed(2)), Number((py - midY).toFixed(2))]),
              });
            } else if (orig.kind === "circle") {
              const d = Number((Math.max(0.5, Math.hypot(inf.x - orig.xMm, inf.y - orig.yMm)) * 2).toFixed(2));
              onUpdateShape(orig.id, { widthMm: d, heightMm: d });
            } else {
              const oppX = orig.xMm - (handle.signX ?? 1) * orig.widthMm * 0.5;
              const oppY = orig.yMm - (handle.signY ?? 1) * orig.heightMm * 0.5;
              onUpdateShape(orig.id, {
                xMm: Number(((oppX + inf.x) * 0.5).toFixed(2)),
                yMm: Number(((oppY + inf.y) * 0.5).toFixed(2)),
                widthMm: Number(Math.max(1, Math.abs(inf.x - oppX)).toFixed(2)),
                heightMm: Number(Math.max(1, Math.abs(inf.y - oppY)).toFixed(2)),
              });
            }
            return;
          }

          const inf = resolveInference(rawX, rawY);
          const [wx, wy] = [inf.x, inf.y];
          snapInfoRef.current = inf;
          hoverPtRef.current = [wx, wy];

          if (coordHudRef.current) {
            const snapTag =
              inf.kind === "midpoint"
                ? " · △ Mid"
                : inf.kind === "endpoint"
                ? " · □ End"
                : inf.kind === "center"
                ? " · ◎ Ctr"
                : inf.kind === "origin"
                ? " · ⊙ Origin"
                : inf.kind === "quadrant"
                ? " · ◇ Quad"
                : inf.kind === "intersection"
                ? " · ✕ Int"
                : inf.kind === "perp"
                ? " · ∟ 90°"
                : "";
            coordHudRef.current.textContent = `X: ${fmtDim(wx)}  Y: ${fmtDim(wy)} ${unitLbl}${snapTag}`;
          }

          // Update live shape preview purely in refs + DOM inputs (ZERO React re-renders per mouse pixel!)
          const ad = activeDrawRef.current;
          if (ad && !ad.awaitingConfirm) {
            ad.x1 = wx;
            ad.y1 = wy;
            if (ad.tool === "circle") {
              if (!ad.lockW) {
                const diamStr = (Math.hypot(wx - ad.x0, wy - ad.y0) * 2).toFixed(1);
                ad.wStr = diamStr;
                ad.hStr = diamStr;
                if (widthInputRef.current && document.activeElement !== widthInputRef.current) {
                  widthInputRef.current.value = diamStr;
                }
              }
            } else {
              const wVal = ad.tool === "centerRect" ? Math.abs(wx - ad.x0) * 2 : Math.abs(wx - ad.x0);
              const hVal = ad.tool === "centerRect" ? Math.abs(wy - ad.y0) * 2 : Math.abs(wy - ad.y0);
              if (!ad.lockW) {
                ad.wStr = wVal.toFixed(1);
                if (widthInputRef.current && document.activeElement !== widthInputRef.current) {
                  widthInputRef.current.value = ad.wStr;
                }
              }
              if (!ad.lockH) {
                ad.hStr = hVal.toFixed(1);
                if (heightInputRef.current && document.activeElement !== heightInputRef.current) {
                  heightInputRef.current.value = ad.hStr;
                }
              }
            }
            scheduleDraw();
            return;
          }

          // Hover highlights (refs only; updates React cursor ONLY when cursor string changes!)
          if (toolMode === "trim") {
            const hit = hitTestShape(rawX, rawY);
            trimHoverRef.current = hit ? { shapeId: hit.shape.id, segIdx: hit.segIdx } : null;
            hoveredShapeIdRef.current = "";
            hoveredHandleIdRef.current = "";
            scheduleDraw();
            return;
          }

          if (toolMode === "select" || toolMode === "dimension") {
            let nextCursor = toolMode === "select" ? "default" : "crosshair";
            hoveredHandleIdRef.current = "";
            hoveredEdgeRef.current = null;
            hoveredDimRef.current = null;
            hoveredRegionIdRef.current = "";
            hoveredRotateRef.current = false;

            if (toolMode === "select") {
              if (activeShapeId) {
                const sel = shapes.find((s) => s.id === activeShapeId);
                if (sel && (sel.kind === "rect" || sel.kind === "polygon" || sel.kind === "text")) {
                  const { w, h } = canvasSizeRef.current;
                  const pxPerMm = getScalePxPerMm(w, h);
                  const knobWx = sel.xMm;
                  const knobWy = sel.yMm - sel.heightMm * 0.5 - 22 / Math.max(0.2, pxPerMm);
                  const rTol = Math.max(1.8, 9.5 / Math.max(0.2, pxPerMm));
                  if (Math.hypot(rawX - knobWx, rawY - knobWy) <= rTol) {
                    hoveredRotateRef.current = true;
                    nextCursor = "grab";
                    if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
                    scheduleDraw();
                    return;
                  }
                }
              }
              const sub = hitTestSubElement(rawX, rawY);
              if (sub.dim) {
                hoveredDimRef.current = { shapeId: sub.dim.shape.id, axis: sub.dim.axis };
                hoveredShapeIdRef.current = sub.dim.shape.id;
                nextCursor = "pointer";
                if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
                scheduleDraw();
                return;
              }
              if (activeShapeId) {
                const sel = shapes.find((s) => s.id === activeShapeId);
                if (sel) {
                  const { w, h } = canvasSizeRef.current;
                  const hTol = Math.max(1.6, 9 / Math.max(0.2, getScalePxPerMm(w, h)));
                  const hitHandle = getHandlesForShape(sel).find((hd) => Math.hypot(rawX - hd.wx, rawY - hd.wy) <= hTol);
                  if (hitHandle) {
                    hoveredHandleIdRef.current = hitHandle.id;
                    hoveredShapeIdRef.current = sel.id;
                    nextCursor = "grab";
                    if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
                    scheduleDraw();
                    return;
                  }
                }
              }
              if (sub.center) {
                hoveredShapeIdRef.current = sub.center.id;
                nextCursor = "move";
                if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
                scheduleDraw();
                return;
              }
              if (sub.edge) {
                hoveredEdgeRef.current = { shapeId: sub.edge.shape.id, edge: sub.edge.edge, segIdx: sub.edge.segIdx };
                hoveredShapeIdRef.current = sub.edge.shape.id;
                nextCursor =
                  sub.edge.edge === "top" || sub.edge.edge === "bottom"
                    ? "ns-resize"
                    : sub.edge.edge === "left" || sub.edge.edge === "right"
                    ? "ew-resize"
                    : sub.edge.edge === "rim"
                    ? "nesw-resize"
                    : "move";
                if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
                scheduleDraw();
                return;
              }
            }

            // Highlight decomposed Fusion planar region (Intersection A∩B, split half, outer frame, or unsplit profile!)
            const hitReg = hitTestRegion(rawX, rawY);
            if (hitReg) {
              hoveredRegionIdRef.current = hitReg.id;
              hoveredShapeIdRef.current = hitReg.isDerivedRegion ? "" : hitReg.id;
              if (toolMode === "select") nextCursor = "pointer";
              if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
              scheduleDraw();
              return;
            }

            const hit = hitTestShape(rawX, rawY);
            hoveredShapeIdRef.current = hit ? hit.shape.id : "";
            if (hit && toolMode === "select") nextCursor = "pointer";
            if (nextCursor !== cursorStyle) setCursorStyle(nextCursor);
          }

          scheduleDraw();
        }}
        onPointerUp={(e) => {
          if (e.button === 2 && rightClickStart.current) {
            const moved = Math.hypot(e.clientX - rightClickStart.current.x, e.clientY - rightClickStart.current.y);
            rightClickStart.current = null;
            if (moved < 5 && onSketchContextMenu) {
              dragState.current = "none";
              onSketchContextMenu(e.clientX, e.clientY);
              return;
            }
          }

          // Commit Fusion Window (L->R) vs Crossing (R->L) Box Selection!
          if (dragState.current === "boxSelect" && boxSelectRef.current) {
            const bs = boxSelectRef.current;
            const dragPx = Math.hypot(bs.x1 - bs.x0, bs.y1 - bs.y0);
            if (dragPx >= 6) {
              const isCrossing = bs.x1 < bs.x0;
              const { w, h } = canvasSizeRef.current;
              const pxPerMm = getScalePxPerMm(w, h);
              const cx = w * 0.5 + viewPanRef.current.x;
              const cy = h * 0.5 + viewPanRef.current.y;
              const wx0 = (Math.min(bs.x0, bs.x1) - cx) / pxPerMm;
              const wx1 = (Math.max(bs.x0, bs.x1) - cx) / pxPerMm;
              const wy0 = -(Math.max(bs.y0, bs.y1) - cy) / pxPerMm;
              const wy1 = -(Math.min(bs.y0, bs.y1) - cy) / pxPerMm;
              const matched: string[] = [];
              for (const reg of sketchRegions) {
                const inside = reg.minX >= wx0 && reg.maxX <= wx1 && reg.minY >= wy0 && reg.maxY <= wy1;
                const overlaps = reg.maxX >= wx0 && reg.minX <= wx1 && reg.maxY >= wy0 && reg.minY <= wy1;
                if (isCrossing ? overlaps : inside) matched.push(reg.id);
              }
              for (const { shape, minX, maxX, minY, maxY } of cachedShapes) {
                if (matched.includes(shape.id)) continue;
                const inside = minX >= wx0 && maxX <= wx1 && minY >= wy0 && maxY <= wy1;
                const overlaps = maxX >= wx0 && minX <= wx1 && maxY >= wy0 && minY <= wy1;
                if (isCrossing ? overlaps : inside) matched.push(shape.id);
              }
              if (matched.length > 0) {
                for (const id of matched) multiSelectedIdsRef.current.add(id);
                if (onSetSelectedRegions) onSetSelectedRegions(matched);
                else onSelectShape(matched[matched.length - 1]);
              }
            }
            boxSelectRef.current = null;
          }

          if (dragState.current === "drawDrag" && activeDrawRef.current && pointerDownScreen.current) {
            const movedPx = Math.hypot(e.clientX - pointerDownScreen.current.x, e.clientY - pointerDownScreen.current.y);
            if (movedPx >= 12) {
              const cur = activeDrawRef.current;
              const wVal = parseFloat(cur.wStr) || 0;
              const hVal = cur.tool === "circle" ? wVal : parseFloat(cur.hStr) || 0;
              if (wVal >= 1.0 && hVal >= 1.0) {
                setActiveDraw({ ...cur, awaitingConfirm: true });
              } else {
                setActiveDraw(null);
              }
            }
          }

          dragState.current = "none";
          moveStart.current = null;
          handleDragRef.current = null;
          edgeDragRef.current = null;
          rotateDragRef.current = null;
          pointerDownScreen.current = null;
          scheduleDraw();
        }}
        onDoubleClick={(e) => {
          if (toolMode === "polyline" || toolMode === "spline") {
            finishPolyline();
            return;
          }
          if (toolMode === "select") {
            const [rawX, rawY] = screenToWorld(e.clientX, e.clientY);
            const hit = hitTestShape(rawX, rawY);
            if (hit) openInlineDimForShape(hit.shape);
          }
        }}
        style={{ width: "100%", height: "100%", display: "block", cursor: cursorStyle }}
      />

      {/* Clean Fusion Bottom-Left Status + Live Coordinates Bar */}
      <div
        style={{
          position: "absolute",
          bottom: 14,
          left: 14,
          padding: "5px 10px",
          borderRadius: 6,
          background: "rgba(18, 22, 30, 0.92)",
          border: "1px solid #334155",
          fontSize: 11.5,
          color: "#cbd5e1",
          display: "flex",
          alignItems: "center",
          gap: 10,
          pointerEvents: "auto",
        }}
      >
        <span ref={coordHudRef} style={{ fontFamily: "monospace", fontWeight: 700, color: "#38bdf8", minWidth: 132 }}>
          X: 0.0  Y: 0.0 mm
        </span>
        <button
          type="button"
          title="Fit Sketch to View (Home / F6)"
          onClick={fitSketchToView}
          style={{
            padding: "2px 7px",
            borderRadius: 4,
            border: "1px solid #334155",
            background: "#1e293b",
            color: "#e2e8f0",
            fontSize: 10.5,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          ⛶ Fit
        </button>
        <span style={{ color: "#475569" }}>|</span>
        <span>
          {sketchPlaneLabel ? `${sketchPlaneLabel} · ` : ""}
          {toolMode === "select"
            ? "Drag shapes/handles · Double-click to edit size"
            : toolMode === "polyline" || toolMode === "spline"
            ? "Click points or type Length · Enter to finish"
            : toolMode === "arc"
            ? draftArcPts.length === 0
              ? "3-Pt Arc: Click Start"
              : draftArcPts.length === 1
              ? "3-Pt Arc: Click End"
              : "3-Pt Arc: Move to curve & Click"
            : toolMode === "trim"
            ? "Hover segment (red) & Click to Trim"
            : toolMode === "dimension"
            ? "Click any shape to edit dimensions"
            : toolMode === "measure"
            ? "Click any 2 snap points to measure Distance, ΔX, ΔY & Angle · Esc clears"
            : "Click start → Move or type mm (Tab switches) → Click / Enter"}
        </span>
        {(toolMode === "polyline" || toolMode === "spline") && draftPoly.length >= 2 && (
          <button
            type="button"
            onClick={() => finishPolyline()}
            style={{ padding: "2px 9px", borderRadius: 4, border: "none", background: "#16a34a", color: "#fff", fontWeight: 700, cursor: "pointer" }}
          >
            ✓ Finish (Enter)
          </button>
        )}
      </div>

      {/* Floating Green Checkmark next to active Line/Spline endpoint */}
      {(toolMode === "polyline" || toolMode === "spline") && draftPoly.length >= 2 && (() => {
        const last = draftPoly[draftPoly.length - 1];
        const pt = worldToScreen(last[0], last[1]);
        const { w: cw, h: ch } = canvasSizeRef.current;
        const left = Math.max(12, Math.min(cw - 44, pt.x + 14));
        const top = Math.max(96, Math.min(ch - 56, pt.y - 14));
        return (
          <button
            type="button"
            title="Finish Line (Enter / Esc)"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => finishPolyline()}
            style={{
              position: "absolute",
              left,
              top,
              zIndex: 22,
              width: 26,
              height: 26,
              borderRadius: "50%",
              border: "2px solid #ffffff",
              background: "#16a34a",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
            }}
          >
            ✓
          </button>
        );
      })()}

      {/* Live Typed Length / Angle Box for Line / Spline */}
      {polyTyping && draftPoly.length >= 1 && (() => {
        const prev = draftPoly[draftPoly.length - 1];
        const hp = hoverPtRef.current;
        const pt = worldToScreen(hp ? (prev[0] + hp[0]) * 0.5 : prev[0], hp ? (prev[1] + hp[1]) * 0.5 : prev[1]);
        const { w: cw, h: ch } = canvasSizeRef.current;
        const left = Math.max(12, Math.min(cw - 220, pt.x + 10));
        const top = Math.max(94, Math.min(ch - 60, pt.y - 24));
        const cleanNum = (s: string) => s.replace(/,/g, ".").replace(/[^0-9.-]/g, "");
        const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
          e.stopPropagation();
          if (e.key === "Tab") {
            e.preventDefault();
            const next = polyField === "len" ? "ang" : "len";
            setPolyField(next);
            window.setTimeout(() => {
              (next === "len" ? polyLenRef.current : polyAngRef.current)?.focus();
              (next === "len" ? polyLenRef.current : polyAngRef.current)?.select();
            }, 0);
          } else if (e.key === "Enter" || e.code === "NumpadEnter") {
            e.preventDefault();
            commitTypedPolySegment();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setPolyTyping(false);
          }
        };
        const boxIn: React.CSSProperties = {
          width: 56,
          padding: "3px 5px",
          borderRadius: 4,
          border: "1px solid #38bdf8",
          background: "#0f172a",
          color: "#f8fafc",
          fontSize: 12,
          fontWeight: 600,
          outline: "none",
        };
        return (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              left,
              top,
              zIndex: 25,
              padding: "6px 8px",
              borderRadius: 7,
              background: "rgba(15, 23, 42, 0.96)",
              border: "1px solid #38bdf8",
              boxShadow: "0 8px 22px rgba(0,0,0,0.55)",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
              <span>L</span>
              <input ref={polyLenRef} type="text" inputMode="decimal" value={polyLenStr} onChange={(e) => setPolyLenStr(cleanNum(e.target.value))} onKeyDown={onKey} style={boxIn} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
              <span>∠°</span>
              <input ref={polyAngRef} type="text" inputMode="decimal" value={polyAngStr} onChange={(e) => setPolyAngStr(cleanNum(e.target.value))} onKeyDown={onKey} style={boxIn} />
            </label>
          </div>
        );
      })()}

      {/* Sleek Fusion Live Floating Dimension Pill (GPU-translated via drawHudRef; zero React stutter!) */}
      {activeDraw && (() => {
        const cleanNum = (s: string) => s.replace(/,/g, ".").replace(/[^0-9.]/g, "");
        const handleDimKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
          e.stopPropagation();
          if (e.key === "Tab") {
            e.preventDefault();
            const refs =
              activeDraw.tool === "circle"
                ? [widthInputRef.current]
                : activeDraw.tool === "polygon"
                ? [widthInputRef.current, heightInputRef.current, sidesInputRef.current]
                : [widthInputRef.current, heightInputRef.current];
            const validRefs = refs.filter((el): el is HTMLInputElement => el !== null);
            const idx = validRefs.indexOf(e.currentTarget);
            if (validRefs.length > 0) {
              const nextIdx = (idx + (e.shiftKey ? -1 : 1) + validRefs.length) % validRefs.length;
              validRefs[nextIdx].focus();
              validRefs[nextIdx].select();
            }
          } else if (e.key === "Enter" || e.code === "NumpadEnter") {
            e.preventDefault();
            commitActiveDraw(activeDrawRef.current ?? activeDraw);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setActiveDraw(null);
          }
        };
        const inputStyle = (locked: boolean): React.CSSProperties => ({
          width: 54,
          padding: "2px 5px",
          borderRadius: 4,
          border: `1px solid ${locked ? "#4ade80" : "#38bdf8"}`,
          background: "#0f172a",
          color: "#f8fafc",
          fontSize: 12,
          fontWeight: 600,
          outline: "none",
        });
        return (
          <div
            ref={drawHudRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              zIndex: 24,
              padding: "5px 8px",
              borderRadius: 6,
              background: "rgba(15, 23, 42, 0.94)",
              border: "1px solid #0696d7",
              boxShadow: "0 8px 22px rgba(0,0,0,0.5)",
              display: "flex",
              alignItems: "center",
              gap: 6,
              willChange: "transform",
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
              <span>{activeDraw.tool === "circle" ? "Ø" : "W"}</span>
              <input
                ref={widthInputRef}
                type="text"
                inputMode="decimal"
                value={activeDraw.wStr}
                onFocus={() => setActiveDraw((p) => (p ? { ...p, activeField: "w" } : null))}
                onChange={(e) => updateActiveDrawField({ wStr: cleanNum(e.target.value), lockW: true })}
                onKeyDown={handleDimKeyDown}
                style={inputStyle(activeDraw.lockW)}
              />
            </label>
            {activeDraw.tool !== "circle" && (
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
                <span>H</span>
                <input
                  ref={heightInputRef}
                  type="text"
                  inputMode="decimal"
                  value={activeDraw.hStr}
                  onFocus={() => setActiveDraw((p) => (p ? { ...p, activeField: "h" } : null))}
                  onChange={(e) => updateActiveDrawField({ hStr: cleanNum(e.target.value), lockH: true })}
                  onKeyDown={handleDimKeyDown}
                  style={inputStyle(activeDraw.lockH)}
                />
              </label>
            )}
            {activeDraw.tool === "polygon" && (
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
                <span>S</span>
                <input
                  ref={sidesInputRef}
                  type="text"
                  inputMode="numeric"
                  value={activeDraw.sidesStr}
                  onFocus={() => setActiveDraw((p) => (p ? { ...p, activeField: "sides" } : null))}
                  onChange={(e) => updateActiveDrawField({ sidesStr: e.target.value.replace(/[^0-9]/g, "") })}
                  onKeyDown={handleDimKeyDown}
                  style={{ ...inputStyle(false), width: 38 }}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => commitActiveDraw(activeDrawRef.current ?? activeDraw)}
              style={{ padding: "2px 7px", borderRadius: 4, border: "none", background: "#16a34a", color: "#fff", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
            >
              OK
            </button>
          </div>
        );
      })()}

      {/* Fusion Inline Sketch Dimension (D) / Double-Click Editor */}
      {inlineEditDim && (() => {
        const sh = shapes.find((s) => s.id === inlineEditDim.shapeId);
        if (!sh) return null;
        const anchor = worldToScreen(sh.xMm, sh.yMm + sh.heightMm * 0.5);
        const { w: cw, h: ch } = canvasSizeRef.current;
        const left = Math.max(12, Math.min(cw - 252, anchor.x - 115));
        const top = Math.max(94, Math.min(ch - 130, anchor.y - 96));
        const cleanNum = (s: string) => s.replace(/,/g, ".").replace(/[^0-9.-]/g, "");
        const inSty: React.CSSProperties = {
          width: 62,
          padding: "3px 6px",
          borderRadius: 4,
          border: "1px solid #fbbf24",
          background: "#0f172a",
          color: "#f8fafc",
          fontSize: 12,
          fontWeight: 600,
          outline: "none",
        };
        const onDimKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
          e.stopPropagation();
          if (e.key === "Enter" || e.code === "NumpadEnter") {
            e.preventDefault();
            commitInlineEditDim();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setInlineEditDim(null);
          }
        };
        return (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              left,
              top,
              zIndex: 28,
              padding: "8px 10px",
              borderRadius: 8,
              background: "rgba(15, 23, 42, 0.97)",
              border: "1px solid #fbbf24",
              boxShadow: "0 12px 28px rgba(0,0,0,0.65)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              color: "#e2e8f0",
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: "#fbbf24", letterSpacing: "0.05em" }}>
              ↔ DIMENSION — {sh.name}
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
                <span>{inlineEditDim.isCircle ? "Ø" : "W"}</span>
                <input ref={editDimWRef} type="text" inputMode="decimal" value={inlineEditDim.wStr} onChange={(e) => setInlineEditDim((d) => (d ? { ...d, wStr: cleanNum(e.target.value) } : null))} onKeyDown={onDimKey} style={inSty} />
              </label>
              {!inlineEditDim.isCircle && (
                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
                  <span>H</span>
                  <input type="text" inputMode="decimal" value={inlineEditDim.hStr} onChange={(e) => setInlineEditDim((d) => (d ? { ...d, hStr: cleanNum(e.target.value) } : null))} onKeyDown={onDimKey} style={inSty} />
                </label>
              )}
              {sh.kind === "rect" && (
                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
                  <span>R</span>
                  <input type="text" inputMode="decimal" value={inlineEditDim.rStr} onChange={(e) => setInlineEditDim((d) => (d ? { ...d, rStr: cleanNum(e.target.value) } : null))} onKeyDown={onDimKey} style={{ ...inSty, width: 48 }} />
                </label>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: 6 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "#94a3b8" }}>
                  <span>X</span>
                  <input type="text" inputMode="decimal" value={inlineEditDim.xStr} onChange={(e) => setInlineEditDim((d) => (d ? { ...d, xStr: cleanNum(e.target.value) } : null))} onKeyDown={onDimKey} style={{ ...inSty, width: 52, borderColor: "#475569", fontSize: 11 }} />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "#94a3b8" }}>
                  <span>Y</span>
                  <input type="text" inputMode="decimal" value={inlineEditDim.yStr} onChange={(e) => setInlineEditDim((d) => (d ? { ...d, yStr: cleanNum(e.target.value) } : null))} onKeyDown={onDimKey} style={{ ...inSty, width: 52, borderColor: "#475569", fontSize: 11 }} />
                </label>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button type="button" onClick={() => setInlineEditDim(null)} style={{ padding: "2px 6px", borderRadius: 4, border: "1px solid #475569", background: "transparent", color: "#cbd5e1", fontSize: 10, cursor: "pointer" }}>Esc</button>
                <button type="button" onClick={commitInlineEditDim} style={{ padding: "2px 8px", borderRadius: 4, border: "none", background: "#16a34a", color: "#fff", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Apply</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
