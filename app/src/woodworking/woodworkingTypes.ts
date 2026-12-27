import { StrategyKey, ToolPreset } from "../camEngine";
import { SolidModelNode } from "../solidCsg";
import { VectorShape } from "../vectorSketch";

export type WoodworkingSubTab = "plywood" | "cutlist" | "templates" | "inlay" | "wizards" | "feeds";

export type WoodworkingImportTarget =
  | "templateFromSketch"
  | "templateFrom3d"
  | "inlayFromSketch"
  | "waffleFrom3d"
  | "cutlistFromDesign";

export interface WoodworkingHandoffRequest {
  seq: number;
  target: WoodworkingImportTarget;
}

export type DogboneStyle = "none" | "dogbone" | "tbone";

export interface WoodworkingOperationSpec {
  name: string;
  strategy: StrategyKey;
  toolNumber: number;
  maxCutDepthMm: number;
  /** Optional start depth below top surface (used for V-Carve Inlay male plugs!) */
  startDepthMm?: number;
  stockToLeaveMm?: number;
  tabsEnabled?: boolean;
  tabCount?: number;
  tabHeightMm?: number;
  rampEnabled?: boolean;
  overrides?: Partial<ToolPreset>;
  /** Exact VectorShape IDs assigned to this operation */
  selectedSketchIds?: string[];
  /** Optional custom metadata for special strategies (e.g. Surfacing pattern or Fluted ramp) */
  surfacingPattern?: "rasterX" | "rasterY" | "spiral";
  fluteDepthMm?: number;
  fluteRampPct?: number;
}

export interface WoodworkingSendPayload {
  /** Human-readable job label */
  title: string;
  /** Whether to update job sheet dimensions/thickness to match */
  jobPatch?: {
    widthMm?: number;
    depthMm?: number;
    thicknessMm?: number;
    material?: "Hardwood" | "Softwood" | "MdfPlywood";
  };
  /** Generated 2D VectorShape geometries */
  shapes: VectorShape[];
  /** Optional 3D SolidModelNode assembled preview bodies */
  solids?: SolidModelNode[];
  /** Ordered pre-configured CAM operations */
  operations: WoodworkingOperationSpec[];
  /** Whether to replace existing shapes/ops or append */
  replaceExisting?: boolean;
  /** Target step after sending ("toolpaths" | "layout") */
  targetStep?: "toolpaths" | "layout";
}

export interface NestedPartPlacement {
  partId: string;
  label: string;
  sheetIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotated90: boolean;
}

export interface SheetNestingResult {
  sheetCount: number;
  sheetWidthMm: number;
  sheetDepthMm: number;
  utilizationPct: number;
  placements: NestedPartPlacement[];
  unplacedCount: number;
}
