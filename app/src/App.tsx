import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import {
  buildGcode,
  generatePreviewToolpath,
  getToolsForMaterial,
  getXyOriginOffsetMm,
  JobConfig,
  MATERIAL_LABELS,
  PreviewPoint,
  StrategyKey,
  ToolCategory,
  ToolPreset,
} from "./camEngine";
import { JobSetupModal } from "./JobSetupModal";
import {
  CombineMode,
  computeAutoLevelTiltDeg,
  computeBaseMask,
  computeCombinedBoundsMm,
  createBuiltInShapeSource,
  createSampleDepthSource,
  DEFAULT_PLACEMENT,
  DEFAULT_RELIEF_SETTINGS,
  PictureLayer,
  PicturePlacement,
  processReliefLayers,
  ReliefSettings,
} from "./reliefProcessor";
import { LayoutToolMode, PictureLayoutView } from "./PictureLayoutView";
import { geometryTo3mf, geometryToBinaryStl } from "./meshExporter";
import { apply3dSculptBrush, SculptBrushKind, SculptFalloff } from "./sculptEngine";
import { buildSolidStockGeometry } from "./solidReliefMesh";
import { ZProfileWidget } from "./ZProfileWidget";
import { EndmillIcon, STRATEGY_DESCRIPTIONS, TOOL_DESCRIPTIONS, ToolpathIcon } from "./CamVisuals";
import { applyThemeToDocument, ThemeId, THEMES, UI } from "./uiTheme";
import { DesignIcon, DesignIconName, ToolTileButton } from "./DesignIcons";
import {
  applyCustomPostProcessor,
  CustomPostProcessor,
  DEFAULT_CUSTOM_POST_TEMPLATE,
} from "./postProcessor";
import { parseStlToDepthSource } from "./stlImporter";
import {
  applyMachineProfileToGcode,
  DEFAULT_MACHINE_PROFILE,
  getMachineLimitWarnings,
  MACHINE_PRESETS,
  MachineProfile,
  shiftGcodeXyOrigin,
} from "./machineProfile";
import { XyDatumSelector, ZZeroSelector } from "./XyDatumSelector";
import { WoodworkingHandoffRequest, WoodworkingImportTarget, WoodworkingSendPayload } from "./woodworking/woodworkingTypes";
import {
  applyWoodworkingFromParsedProject,
  decodeSparseSculpt,
  estimateRealisticMotionTimes,
  serializeHcamProject,
} from "./projectIo";
import { ReliefWorkerClient } from "./reliefWorkerClient";

const CncControlPanel = lazy(() =>
  import("./CncControlPanel").then((m) => ({ default: m.CncControlPanel }))
);
const WoodworkingWorkspace = lazy(() =>
  import("./woodworking/WoodworkingWorkspace").then((m) => ({ default: m.WoodworkingWorkspace }))
);

interface CamOpTemplate {
  id: string;
  name: string;
  ops: Array<{
    name: string;
    enabled: boolean;
    strategy: StrategyKey;
    toolNumber: number;
    overrides: Partial<ToolPreset>;
    stockToLeaveMm: number;
    maxCutDepthMm: number;
    rampEnabled?: boolean;
    tabsEnabled?: boolean;
    tabCount?: number;
    tabHeightMm?: number;
  }>;
}
import { SketchToolMode, SketchTraceImage, VectorSketchView } from "./VectorSketchView";
import {
  createOffsetVectorShape,
  exportVectorShapesToDxf,
  extractSketchRegions,
  isClosedSketchShape,
  parseDxfToVectorShapes,
  parseSvgToVectorShapes,
  rasterizeVectorShapesToGrid,
  resolveVectorShape,
  shapeToPolylineMm,
  SketchPlaneAxis,
  SketchRegion,
  VectorRole,
  VectorShape,
} from "./vectorSketch";
import {
  BooleanOp,
  buildPrimitiveGeometry,
  evaluateSolidCsgStack,
  parseStlToPositions,
  resolveSolidNode,
  sampleSolidToHeightfield,
  SolidModelNode,
  SolidPrimitiveKind,
  splitSolidGeometry,
} from "./solidCsg";
import { DEFAULT_USER_PARAMETERS, resolveParameterEnv, UserParameter } from "./parametricCad";
import { ParametricModal } from "./ParametricModal";
import { FusionBrowserTree } from "./cad/FusionBrowserTree";
import { ContextMenuItem, FusionContextMenu } from "./cad/FusionContextMenu";
import { FusionOperationDialog } from "./cad/FusionOperationDialog";
import { FusionShortcutBox, ShortcutCommand } from "./cad/FusionShortcutBox";
import { FusionShortcutsModal } from "./cad/FusionShortcutsModal";
import { FusionSketchPalette } from "./cad/FusionSketchPalette";
import { FusionTopRibbon } from "./cad/FusionTopRibbon";
import { FusionViewportControls } from "./cad/FusionViewportControls";
import {
  ConstructionPlane,
  FusionOpDialogState,
  OriginVisibility,
  SectionAnalysisState,
  SOLID_KIND_LABELS,
} from "./cad/fusionTypes";

type WorkflowStep = "layout" | "woodworking" | "relief" | "toolpaths" | "simulate" | "export" | "run" | "settings";
type DesignMode = "picture" | "model3d";
type ShadingMode = "clay" | "material" | "heatmap" | "wireframe";
type ViewportSource = "relief" | "carved";

const PREVIEW_MATERIALS = [
  { id: "walnut", label: "Black Walnut", color: 0x5c3d28, roughness: 0.42, metalness: 0.05 },
  { id: "oak", label: "Red Oak", color: 0xb07d4b, roughness: 0.45, metalness: 0.05 },
  { id: "maple", label: "Hard Maple", color: 0xd9be93, roughness: 0.40, metalness: 0.05 },
  { id: "cherry", label: "American Cherry", color: 0xa65a3a, roughness: 0.40, metalness: 0.06 },
  { id: "mahogany", label: "Mahogany", color: 0x733224, roughness: 0.38, metalness: 0.08 },
  { id: "pine", label: "Pine / Cedar", color: 0xd4a973, roughness: 0.50, metalness: 0.03 },
  { id: "mdf", label: "MDF / Baltic Birch", color: 0xb8966e, roughness: 0.58, metalness: 0.02 },
  { id: "acrylic", label: "Cast Acrylic (Blue)", color: 0x3b82f6, roughness: 0.15, metalness: 0.12 },
  { id: "hdpe", label: "Black HDPE / Richlite", color: 0x26292e, roughness: 0.35, metalness: 0.08 },
  { id: "aluminum", label: "Brushed Aluminum 6061", color: 0x9aa4b0, roughness: 0.28, metalness: 0.65 },
  { id: "brass", label: "Machined Brass", color: 0xc9a24b, roughness: 0.25, metalness: 0.75 },
  { id: "marble", label: "White Marble / Corian", color: 0xe5e7eb, roughness: 0.26, metalness: 0.05 },
] as const;

interface RustToolpathSegment {
  kind: "Rapid" | "Linear" | "ArcCW" | "ArcCCW";
  start: { x: number; y: number; z: number };
  end: { x: number; y: number; z: number };
  feed_mm_min: number;
}

interface RustToolpath {
  operation_id: string;
  tool_number: number;
  spindle_rpm: number;
  segments: RustToolpathSegment[];
  estimated_time_sec: number;
  total_cut_distance_mm: number;
  warnings: Array<{ code: string; message: string }>;
}

interface CamOperationItem {
  id: string;
  name: string;
  enabled: boolean;
  strategy: StrategyKey;
  toolNumber: number;
  overrides: Partial<ToolPreset>;
  stockToLeaveMm: number;
  maxCutDepthMm: number;
  /** Optional start depth below top surface (used for Tapered V-Carve Inlay male plugs) */
  startDepthMm?: number;
  /** Optional Woodworking Surfacing path pattern */
  surfacingPattern?: "rasterX" | "rasterY" | "spiral";
  /** Optional Fluted panel ramp percentage (0..45%) */
  fluteRampPct?: number;
  /** Optional list of specific VectorShape / SketchRegion IDs assigned to this 2D CAM operation */
  selectedSketchIds?: string[];
  restFromOpId?: string | null;
  tabsEnabled?: boolean;
  tabCount?: number;
  tabWidthMm?: number;
  tabHeightMm?: number;
  rampEnabled?: boolean;
  cutTimeSec?: number;
  rapidTimeSec?: number;
  zMinMm?: number;
  zMaxMm?: number;
  rustToolpath?: RustToolpath;
  previewPts: PreviewPoint[];
}

interface TaggedPreviewPoint extends PreviewPoint {
  opId: string;
  opName: string;
  opIndex: number;
  feedMmMin: number;
  rpm: number;
  toolDiamMm: number;
  isBall: boolean;
}

interface ClampZone {
  id: string;
  label: string;
  xMm: number;
  yMm: number;
  wMm: number;
  dMm: number;
  hMm: number;
}

interface CutProfile {
  id: string;
  label: string;
  feedMmMin: number;
  stepdownMm: number;
  rpm: number;
  stepoverPct: number;
  stockToLeaveMm: number;
}

const DEFAULT_CUT_PROFILES: CutProfile[] = [
  { id: "mpcnc-safe", label: "MPCNC Safe", feedMmMin: 900, stepdownMm: 1.2, rpm: 16000, stepoverPct: 30, stockToLeaveMm: 0.4 },
  { id: "hardwood-detail", label: "Hardwood Detail", feedMmMin: 1800, stepdownMm: 0.8, rpm: 18000, stepoverPct: 8, stockToLeaveMm: 0 },
  { id: "fast-rough", label: "Fast Roughing", feedMmMin: 2600, stepdownMm: 3.0, rpm: 18000, stepoverPct: 45, stockToLeaveMm: 0.6 },
  { id: "acrylic-1flute", label: "Acrylic 1-Flute", feedMmMin: 1100, stepdownMm: 1.0, rpm: 14000, stepoverPct: 25, stockToLeaveMm: 0.2 },
];

const HelpBubble: React.FC<{ text: string }> = ({ text }) => {
  const [hover, setHover] = useState(false);
  return (
    <span
      style={{ position: "relative", display: "inline-flex", alignItems: "center", marginLeft: 5 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span
        style={{
          width: 15,
          height: 15,
          borderRadius: "50%",
          background: hover ? "var(--hc-accent, #2563eb)" : "var(--hc-border-strong, #2d3542)",
          color: hover ? "#fff" : "var(--hc-muted, #cbd5e1)",
          fontSize: 10,
          fontWeight: 700,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "help",
          border: "1px solid #475569",
        }}
      >
        ?
      </span>
      {hover && (
        <span
          style={{
            position: "absolute",
            left: 20,
            top: "50%",
            transform: "translateY(-50%)",
            zIndex: 40,
            width: 210,
            padding: "7px 9px",
            borderRadius: 7,
            background: "#0b0e14",
            border: "1px solid #475569",
            color: "var(--hc-text, #f1f5f9)",
            fontSize: 11,
            lineHeight: 1.4,
            boxShadow: "0 8px 24px rgba(0,0,0,0.6)",
            pointerEvents: "none",
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
};

interface SliderRowProps {
  label: string;
  hint?: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, hint, unit = "", min, max, step, value, onChange }) => {
  const [draft, setDraft] = useState(String(Number(value.toFixed(2))));
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(Number(value.toFixed(2))));
    }
  }, [value]);

  const commitDraft = () => {
    const n = parseFloat(draft);
    if (Number.isFinite(n)) {
      const clamped = Math.min(max, Math.max(min, n));
      onChange(clamped);
      setDraft(String(Number(clamped.toFixed(2))));
    } else {
      setDraft(String(Number(value.toFixed(2))));
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
        <span style={{ color: "var(--hc-text, #f8fafc)", fontWeight: 600, display: "inline-flex", alignItems: "center" }}>
          {label}
          {hint && <HelpBubble text={hint} />}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            onFocus={() => {
              focusedRef.current = true;
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const n = parseFloat(raw);
              if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
            }}
            onBlur={() => {
              focusedRef.current = false;
              commitDraft();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            style={{
              width: 62,
              height: 26,
              boxSizing: "border-box",
              padding: "2px 7px",
              textAlign: "right",
              background: "var(--hc-input-bg, #111419)",
              color: "var(--hc-text, #f8fafc)",
              border: "1px solid var(--hc-border-strong, #374151)",
              borderRadius: 5,
              fontSize: 12,
              fontWeight: 600,
            }}
          />
          <span style={{ color: "var(--hc-muted, #9ca3af)", fontSize: 11, width: 42, textAlign: "left" }}>{unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: "var(--hc-accent, #3b82f6)", cursor: "pointer" }}
      />
    </div>
  );
};

interface NumericInputProps {
  value: number;
  min: number;
  max: number;
  decimals?: number;
  title?: string;
  style?: React.CSSProperties;
  onChange: (v: number) => void;
}

const NumericInput: React.FC<NumericInputProps> = ({ value, min, max, decimals = 2, title, style, onChange }) => {
  const [draft, setDraft] = useState(String(Number(value.toFixed(decimals))));
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(Number(value.toFixed(decimals))));
    }
  }, [value, decimals]);

  return (
    <input
      type="text"
      inputMode="decimal"
      title={title}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = parseFloat(raw);
        if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        focusedRef.current = false;
        const n = parseFloat(draft);
        if (Number.isFinite(n)) {
          const clamped = Math.min(max, Math.max(min, n));
          onChange(clamped);
          setDraft(String(Number(clamped.toFixed(decimals))));
        } else {
          setDraft(String(Number(value.toFixed(decimals))));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      style={style}
    />
  );
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ...fallback, ...parsed };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatHoursMinutes(sec: number): string {
  const totalMin = Math.ceil(Math.max(0, sec) / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneObjectsRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    dynamicGroup: THREE.Group;
    overlayGroup: THREE.Group;
    toolCone: THREE.Mesh;
    reliefMesh?: THREE.Mesh;
    brushRing?: THREE.Mesh;
    reliefGeo?: THREE.BufferGeometry;
    transformControls?: TransformControls;
    gizmoTarget?: THREE.Object3D;
  } | null>(null);
  const needsRenderRef = useRef(true);
  const activeSolidRef = useRef<{ id: string; topZ: number }>({ id: "", topZ: 0 });

  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = localStorage.getItem("hybridcam.theme") as ThemeId | null;
    return saved && THEMES[saved] ? saved : "midnight";
  });
  const activeTheme = THEMES[themeId] ?? THEMES.midnight;

  useLayoutEffect(() => {
    applyThemeToDocument(activeTheme);
    localStorage.setItem("hybridcam.theme", themeId);
    if (sceneObjectsRef.current) {
      sceneObjectsRef.current.scene.background = new THREE.Color(activeTheme.viewportBg);
      needsRenderRef.current = true;
    }
  }, [themeId, activeTheme]);

  const [customPosts, setCustomPosts] = useState<CustomPostProcessor[]>(() =>
    loadJson<CustomPostProcessor[]>("hybridcam.customPosts", [])
  );
  const [editingPostId, setEditingPostId] = useState<string>("");
  const [showAxesAndGrid, setShowAxesAndGrid] = useState<boolean>(
    () => localStorage.getItem("hybridcam.showAxesAndGrid") !== "false"
  );
  const [invertZoom, setInvertZoom] = useState<boolean>(
    () => localStorage.getItem("hybridcam.invertZoom") === "true"
  );
  const [uiScale, setUiScale] = useState<"compact" | "standard" | "large">(
    () => (localStorage.getItem("hybridcam.uiScale") as "compact" | "standard" | "large") || "standard"
  );
  const [defaultStartupStep, setDefaultStartupStep] = useState<"layout" | "relief">(
    () => (localStorage.getItem("hybridcam.startupStep") as "layout" | "relief") || "relief"
  );
  const [showSetupOnStartup, setShowSetupOnStartup] = useState<boolean>(
    () => localStorage.getItem("hybridcam.showSetupOnStartup") !== "false"
  );
  const [simResolution, setSimResolution] = useState<180 | 240 | 360>(() => {
    const n = Number(localStorage.getItem("hybridcam.simResolution"));
    return n === 180 || n === 360 ? n : 240;
  });
  const [snapStepMm, setSnapStepMm] = useState<number>(() => {
    const n = Number(localStorage.getItem("hybridcam.snapStepMm"));
    return [1, 2, 5, 10].includes(n) ? n : 5;
  });
  const [settingsTab, setSettingsTab] = useState<"themes" | "machine" | "posts" | "app">("themes");
  const [showCutProfiles, setShowCutProfiles] = useState(false);

  useEffect(() => {
    localStorage.setItem("hybridcam.customPosts", JSON.stringify(customPosts));
  }, [customPosts]);

  useEffect(() => {
    localStorage.setItem("hybridcam.showAxesAndGrid", String(showAxesAndGrid));
    localStorage.setItem("hybridcam.invertZoom", String(invertZoom));
    localStorage.setItem("hybridcam.uiScale", uiScale);
    localStorage.setItem("hybridcam.startupStep", defaultStartupStep);
    localStorage.setItem("hybridcam.showSetupOnStartup", String(showSetupOnStartup));
    localStorage.setItem("hybridcam.simResolution", String(simResolution));
    localStorage.setItem("hybridcam.snapStepMm", String(snapStepMm));
    if (sceneObjectsRef.current) {
      sceneObjectsRef.current.controls.zoomSpeed = invertZoom ? -1.0 : 1.0;
    }
  }, [showAxesAndGrid, invertZoom, uiScale, defaultStartupStep, showSetupOnStartup, simResolution, snapStepMm]);

  const isWebDemoRuntime = typeof window !== "undefined" && !(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  const [showWebDemoBanner, setShowWebDemoBanner] = useState(isWebDemoRuntime);
  const [showSetup, setShowSetup] = useState(() => !isWebDemoRuntime && localStorage.getItem("hybridcam.showSetupOnStartup") !== "false");
  const [step, setStep] = useState<WorkflowStep>(() => {
    if (isWebDemoRuntime && typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("tab");
      if (q === "layout" || q === "woodworking" || q === "relief" || q === "toolpaths" || q === "simulate" || q === "export") {
        return q;
      }
      return "woodworking";
    }
    return (localStorage.getItem("hybridcam.startupStep") as "layout" | "relief") || "relief";
  });
  const [designMode, setDesignMode] = useState<DesignMode>(isWebDemoRuntime ? "model3d" : "picture");
  const [enablePictureMode, setEnablePictureMode] = useState(true);
  const [enableVectorMode, setEnableVectorMode] = useState(true);
  const [enable3dModelMode, setEnable3dModelMode] = useState(true);
  const [vectorShapes, setVectorShapes] = useState<VectorShape[]>(() =>
    loadJson<VectorShape[]>("hybridcam.vectorShapes", [])
  );
  const [activeVectorId, setActiveVectorId] = useState<string>("");
  const [selectedRegionIds, setSelectedRegionIds] = useState<string[]>([]);
  const toggleRegionSelection = (id: string) => {
    setSelectedRegionIds((prev) => {
      const base = prev.length === 0 && activeVectorId && activeVectorId !== id ? [activeVectorId] : prev;
      if (base.includes(id)) {
        const next = base.filter((x) => x !== id);
        setActiveVectorId(next[next.length - 1] ?? "");
        return next;
      }
      setActiveVectorId(id);
      return [...base, id];
    });
  };
  const [sketchTool, setSketchTool] = useState<SketchToolMode>("select");
  const [isSketchingIn3d, setIsSketchingIn3d] = useState<boolean>(false);
  const [sketchPlaneZMm, setSketchPlaneZMm] = useState<number>(0);
  const [sketchPlaneAxis, setSketchPlaneAxis] = useState<SketchPlaneAxis>("XY");
  const [sketchTraceImage, setSketchTraceImage] = useState<SketchTraceImage | null>(null);
  const [snap3dToFloor, setSnap3dToFloor] = useState<boolean>(true);
  const snap3dToFloorRef = useRef<boolean>(true);
  snap3dToFloorRef.current = snap3dToFloor;
  const [solidModels, setSolidModels] = useState<SolidModelNode[]>(() =>
    loadJson<SolidModelNode[]>("hybridcam.solidModels", [])
  );
  const [activeSolidId, setActiveSolidId] = useState<string>("");
  const [userParams, setUserParams] = useState<UserParameter[]>(() =>
    loadJson<UserParameter[]>("hybridcam.userParams", DEFAULT_USER_PARAMETERS)
  );
  const [showParamsModal, setShowParamsModal] = useState<boolean>(false);
  const [fusionDialog, setFusionDialog] = useState<FusionOpDialogState | null>(null);
  const fusionDialogRef = useRef<FusionOpDialogState | null>(null);
  fusionDialogRef.current = fusionDialog;
  const [originVis, setOriginVis] = useState<OriginVisibility>({ master: false, xy: true, xz: true, yz: true, axes: true });
  const [constructionPlanes, setConstructionPlanes] = useState<ConstructionPlane[]>([]);
  const [showSketchDims, setShowSketchDims] = useState<boolean>(true);
  const [timelineRollback, setTimelineRollback] = useState<number | null>(null);
  const [showShortcutBox, setShowShortcutBox] = useState<boolean>(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState<boolean>(false);
  const cadClipboardRef = useRef<{ kind: "solid"; item: SolidModelNode } | { kind: "sketch"; item: VectorShape } | null>(null);
  const [showStockOverlay, setShowStockOverlay] = useState<boolean>(false);
  const [showVisibleEdges, setShowVisibleEdges] = useState<boolean>(true);
  const [isolatedSolidId, setIsolatedSolidId] = useState<string>("");
  const [measurePoints, setMeasurePoints] = useState<Array<[number, number, number]>>([]);
  useEffect(() => {
    if (fusionDialog?.kind !== "measure") setMeasurePoints([]);
  }, [fusionDialog?.kind]);
  const [hoveredPlaneLabel, setHoveredPlaneLabel] = useState<string>("");
  const [hoveredPlaneColor, setHoveredPlaneColor] = useState<string>("#f59e0b");
  const hoveredPlaneLabelRef = useRef<string>("");
  const [hovered3dInfo, setHovered3dInfo] = useState<string>("");
  const hovered3dInfoRef = useRef<string>("");
  const [hoveringExtrudeArrow, setHoveringExtrudeArrow] = useState<boolean>(false);
  const [extrudeDragHud, setExtrudeDragHud] = useState<{ x: number; y: number; dist: number; isCut: boolean } | null>(null);
  const [sketchTextPrompt, setSketchTextPrompt] = useState<{ text: string; heightMm: number } | null>(null);
  const [lastCadCmd, setLastCadCmd] = useState<{ label: string; run: () => void } | null>(null);
  const pickablePlanesRef = useRef<THREE.Mesh[]>([]);
  const pickableSolidsRef = useRef<THREE.Mesh[]>([]);
  const pickableSketchesRef = useRef<THREE.Object3D[]>([]);
  const extrudeArrowHitRef = useRef<THREE.Mesh[]>([]);
  const extrudeDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startSignedDist: number;
    baseOffset: number;
    planeAxis: SketchPlaneAxis;
    axisScreenX: number;
    axisScreenY: number;
    hasOtherBodies: boolean;
  } | null>(null);
  const cameraAnimRafRef = useRef<number>(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; mode: "solid" | "sketch" } | null>(null);
  const rightClick3dStart = useRef<{ x: number; y: number } | null>(null);
  const [sectionAnalysis, setSectionAnalysis] = useState<SectionAnalysisState>({
    enabled: false,
    axis: "x",
    offsetMm: 0,
    flipped: false,
  });
  const cadUndoRef = useRef<Array<{ solids: SolidModelNode[]; sketches: VectorShape[] }>>([]);
  const cadRedoRef = useRef<Array<{ solids: SolidModelNode[]; sketches: VectorShape[] }>>([]);
  const pushCadUndo = () => {
    cadUndoRef.current.push({
      solids: solidModels.map((m) => ({ ...m })),
      sketches: vectorShapes.map((s) => ({ ...s })),
    });
    if (cadUndoRef.current.length > 40) cadUndoRef.current.shift();
    cadRedoRef.current = [];
  };
  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.userParams", JSON.stringify(userParams));
    } catch {
      // ignore
    }
  }, [userParams]);
  const [shading, setShading] = useState<ShadingMode>(() => (localStorage.getItem("hybridcam.shading") as ShadingMode) || "material");
  const [previewMatId, setPreviewMatId] = useState<string>(() => localStorage.getItem("hybridcam.previewMat") || "walnut");
  const [viewportSource, setViewportSource] = useState<ViewportSource>("relief");

  const [machineProfile, setMachineProfile] = useState<MachineProfile>(() => {
    const savedBed = loadJson("hybridcam.machineBed", { widthMm: 200, depthMm: 150, thicknessMm: 20 });
    return loadJson<MachineProfile>("hybridcam.machineProfile", {
      ...DEFAULT_MACHINE_PROFILE,
      bedXMm: savedBed.widthMm,
      bedYMm: savedBed.depthMm,
      defaultThicknessMm: savedBed.thicknessMm,
    });
  });

  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.machineProfile", JSON.stringify(machineProfile));
    } catch {
      // ignore
    }
  }, [machineProfile]);

  const [machineBed, setMachineBed] = useState<{ widthMm: number; depthMm: number; thicknessMm: number }>(() =>
    loadJson("hybridcam.machineBed", { widthMm: 200, depthMm: 150, thicknessMm: 20 })
  );

  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.machineBed", JSON.stringify(machineBed));
    } catch {
      // ignore
    }
  }, [machineBed]);

  const [job, setJob] = useState<JobConfig>(() => {
    const savedJob = loadJson<JobConfig>("hybridcam.job", {
      name: "HybridCAM_Project",
      units: "mm",
      widthMm: 200,
      depthMm: 150,
      thicknessMm: 20,
      material: "Hardwood",
      zZero: "top",
      xyOrigin: "front-left",
      clearanceZMm: 15,
    });
    const savedBed = loadJson("hybridcam.machineBed", {
      widthMm: savedJob.widthMm,
      depthMm: savedJob.depthMm,
      thicknessMm: savedJob.thicknessMm,
    });
    const savedMachine = loadJson<MachineProfile>("hybridcam.machineProfile", DEFAULT_MACHINE_PROFILE);
    return {
      ...savedJob,
      widthMm: savedBed.widthMm,
      depthMm: savedBed.depthMm,
      thicknessMm: savedBed.thicknessMm,
      xyOrigin: savedMachine.defaultXyOrigin ?? savedJob.xyOrigin,
      zZero: savedMachine.defaultZZero ?? savedJob.zZero,
    };
  });

  const [skipClosePrompt, setSkipClosePrompt] = useState<boolean>(
    () => localStorage.getItem("hybridcam.skipClosePrompt") === "true"
  );
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closeDontAskDraft, setCloseDontAskDraft] = useState(false);
  const skipClosePromptRef = useRef(skipClosePrompt);
  skipClosePromptRef.current = skipClosePrompt;

  useEffect(() => {
    localStorage.setItem("hybridcam.skipClosePrompt", String(skipClosePrompt));
  }, [skipClosePrompt]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen("hybridcam://close-requested", () => {
      if (skipClosePromptRef.current) {
        invoke("force_close_window_ipc").catch(() => window.close());
        return;
      }
      setCloseDontAskDraft(false);
      setShowCloseModal(true);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const [layers, setLayers] = useState<PictureLayer[]>(() => [
    {
      id: "layer-1",
      name: "Built-in Rectangular Plaque",
      visible: true,
      combineMode: "mergeHigh",
      weight: 1.0,
      source: createSampleDepthSource(256),
      placement: loadJson<PicturePlacement>("hybridcam.placement", DEFAULT_PLACEMENT),
    },
  ]);
  const [activeLayerId, setActiveLayerId] = useState<string>("layer-1");
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];
  const placement = activeLayer?.placement ?? DEFAULT_PLACEMENT;

  const [toolMode, setToolMode] = useState<LayoutToolMode>("move");
  const [brushRadiusMm, setBrushRadiusMm] = useState<number>(10);
  const [brushStrength, setBrushStrength] = useState<number>(0.45);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [showMergedPreview, setShowMergedPreview] = useState(false);

  // 3D Viewport Sculpting State
  const [sculpt3dActive, setSculpt3dActive] = useState(false);
  const [sculptBrush, setSculptBrush] = useState<SculptBrushKind>("raise");
  const [sculptFalloff, setSculptFalloff] = useState<SculptFalloff>("smooth");
  const [sculptRadiusMm, setSculptRadiusMm] = useState<number>(12);
  const [sculptStrength, setSculptStrength] = useState<number>(0.5);
  const [sliceYPct, setSliceYPct] = useState<number>(50);

  const [reliefSettings, setReliefSettings] = useState<ReliefSettings>(() =>
    loadJson<ReliefSettings>("hybridcam.reliefSettings", DEFAULT_RELIEF_SETTINGS)
  );

  const maxAllowedCarvingDepthMm = Math.max(0.5, Number((job.thicknessMm - 0.5).toFixed(2)));
  const effectiveMaxZMm = Math.max(0.5, Math.min(reliefSettings.maxZMm, maxAllowedCarvingDepthMm));

  // Keep reliefSettings.maxZMm clamped whenever material thickness is lowered
  useEffect(() => {
    if (reliefSettings.maxZMm > maxAllowedCarvingDepthMm) {
      setReliefSettings((s) => ({ ...s, maxZMm: maxAllowedCarvingDepthMm }));
    }
  }, [maxAllowedCarvingDepthMm, reliefSettings.maxZMm]);

  // Debounce heavy CAD JSON serialization so sketch/3D dragging stays locked at 60 FPS
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem("hybridcam.vectorShapes", JSON.stringify(vectorShapes));
        localStorage.setItem("hybridcam.solidModels", JSON.stringify(solidModels));
      } catch {
        // ignore quota errors
      }
    }, 280);
    return () => window.clearTimeout(t);
  }, [vectorShapes, solidModels]);

  const [customOpTemplates, setCustomOpTemplates] = useState<CamOpTemplate[]>(() =>
    loadJson<CamOpTemplate[]>("hybridcam.opTemplates", [])
  );
  const [templateDraftName, setTemplateDraftName] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.opTemplates", JSON.stringify(customOpTemplates));
    } catch {
      // ignore
    }
  }, [customOpTemplates]);

  const sidebarRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (sidebarRef.current) {
      sidebarRef.current.scrollTop = 0;
    }
  }, [step, designMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
        return;
      }

      const key = e.key.toLowerCase();

      // ? or F1 opens the full Keyboard Shortcuts Reference Sheet
      if (e.key === "?" || e.key === "F1") {
        e.preventDefault();
        setShowShortcutsHelp((v) => !v);
        return;
      }

      // Ctrl / Cmd shortcuts (Undo, Redo, Duplicate, Copy, Paste)
      if (e.ctrlKey || e.metaKey) {
        if (step === "layout" && designMode !== "picture") {
          if (key === "z" && !e.shiftKey) {
            const prev = cadUndoRef.current.pop();
            if (prev) {
              e.preventDefault();
              cadRedoRef.current.push({ solids: solidModels, sketches: vectorShapes });
              setSolidModels(prev.solids);
              setVectorShapes(prev.sketches);
            }
            return;
          }
          if (key === "y" || (key === "z" && e.shiftKey)) {
            const next = cadRedoRef.current.pop();
            if (next) {
              e.preventDefault();
              cadUndoRef.current.push({ solids: solidModels, sketches: vectorShapes });
              setSolidModels(next.solids);
              setVectorShapes(next.sketches);
            }
            return;
          }
          // Ctrl+D: Duplicate active Sketch shape or 3D Solid body (+10mm X offset)
          if (key === "d") {
            e.preventDefault();
            if (isSketchingIn3d) {
              const sk = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
              if (sk) {
                pushCadUndo();
                const copy: VectorShape = {
                  ...sk,
                  id: `vec-${Date.now()}`,
                  name: `${sk.name} Copy`,
                  xMm: Number((sk.xMm + 10).toFixed(2)),
                  points: sk.points ? sk.points.map(([px, py]) => [px, py]) : undefined,
                  paramExprs: sk.paramExprs ? { ...sk.paramExprs } : undefined,
                };
                setVectorShapes((vs) => [...vs, copy]);
                setActiveVectorId(copy.id);
              }
            } else {
              const body = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
              if (body) {
                pushCadUndo();
                const copy: SolidModelNode = {
                  ...body,
                  id: `solid-${Date.now()}`,
                  name: `${body.name} Copy`,
                  xMm: Number((body.xMm + 10).toFixed(2)),
                  paramExprs: body.paramExprs ? { ...body.paramExprs } : undefined,
                };
                setSolidModels((ms) => [...ms, copy]);
                setActiveSolidId(copy.id);
              }
            }
            return;
          }
          // Ctrl+C: Copy active Sketch shape or 3D Solid body
          if (key === "c") {
            if (isSketchingIn3d) {
              const sk = vectorShapes.find((s) => s.id === activeVectorId);
              if (sk) {
                e.preventDefault();
                cadClipboardRef.current = { kind: "sketch", item: { ...sk } };
              }
            } else {
              const body = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
              if (body) {
                e.preventDefault();
                cadClipboardRef.current = { kind: "solid", item: { ...body } };
              }
            }
            return;
          }
          // Ctrl+V: Paste copied Sketch shape or 3D Solid body
          if (key === "v" && cadClipboardRef.current) {
            e.preventDefault();
            const clip = cadClipboardRef.current;
            if (clip.kind === "sketch") {
              pushCadUndo();
              const copy: VectorShape = {
                ...clip.item,
                id: `vec-${Date.now()}`,
                name: `${clip.item.name} Copy`,
                xMm: Number((clip.item.xMm + 10).toFixed(2)),
                sketchZMm: isSketchingIn3d ? sketchPlaneZMm : clip.item.sketchZMm,
                sketchPlane: isSketchingIn3d ? sketchPlaneAxis : clip.item.sketchPlane,
                points: clip.item.points ? clip.item.points.map(([px, py]) => [px, py]) : undefined,
              };
              setVectorShapes((vs) => [...vs, copy]);
              setActiveVectorId(copy.id);
            } else if (clip.kind === "solid") {
              pushCadUndo();
              const copy: SolidModelNode = {
                ...clip.item,
                id: `solid-${Date.now()}`,
                name: `${clip.item.name} Copy`,
                xMm: Number((clip.item.xMm + 10).toFixed(2)),
              };
              setSolidModels((ms) => [...ms, copy]);
              setActiveSolidId(copy.id);
            }
            return;
          }
        }
        return;
      }

      // Alt shortcuts (Parameters + Camera View Presets)
      if (e.altKey) {
        if (key === "p") {
          e.preventDefault();
          setShowParamsModal((v) => !v);
          return;
        }
        if (step === "layout" && designMode === "model3d" && isSketchingIn3d && key === "a") {
          e.preventDefault();
          const planeIds = resolvedVectorShapes
            .filter(
              (s) =>
                s.visible &&
                (s.sketchPlane ?? "XY") === sketchPlaneAxis &&
                Math.abs((s.sketchZMm ?? 0) - sketchPlaneZMm) < 0.2
            )
            .map((s) => s.id);
          setSelectedRegionIds(planeIds);
          setActiveVectorId(planeIds[planeIds.length - 1] ?? "");
          return;
        }
        if (step === "layout" && designMode === "model3d" && !isSketchingIn3d) {
          if (key === "t") { e.preventDefault(); setCameraPreset("top"); return; }
          if (key === "f") { e.preventDefault(); setCameraPreset("front"); return; }
          if (key === "r") { e.preventDefault(); setCameraPreset("side"); return; }
          if (key === "b") { e.preventDefault(); setCameraPreset("back"); return; }
          if (key === "l") { e.preventDefault(); setCameraPreset("left"); return; }
          if (key === "h") { e.preventDefault(); setCameraPreset("iso"); return; }
        }
        return;
      }

      if (step !== "layout") return;

      // S opens Design Shortcuts Search (unless Shift+S for Spline in Sketch mode!)
      if (key === "s" && !e.shiftKey && designMode !== "picture") {
        e.preventDefault();
        setShowShortcutBox(true);
        return;
      }
      // Never hijack Numpad keys or bare 1/2/3 digits while sketching (so typing dimensions works cleanly!)
      const isNumpadKey = e.code.startsWith("Numpad");
      if (!isNumpadKey && !isSketchingIn3d) {
        if (!e.shiftKey && key === "1") { setDesignMode("picture"); setIsSketchingIn3d(false); return; }
        if (!e.shiftKey && key === "2") { setDesignMode("model3d"); setIsSketchingIn3d(false); return; }
        if (!e.shiftKey && key === "3") { setDesignMode("model3d"); setSketchTool("rect"); setIsSketchingIn3d(true); return; }
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (designMode === "model3d" && isSketchingIn3d) {
          const toDelete = new Set<string>(selectedRegionIds.filter((id) => vectorShapes.some((s) => s.id === id)));
          if (activeVectorId && vectorShapes.some((s) => s.id === activeVectorId)) toDelete.add(activeVectorId);
          if (toDelete.size > 0) {
            e.preventDefault();
            pushCadUndo();
            setVectorShapes((vs) => {
              const next = vs.filter((x) => !toDelete.has(x.id));
              setActiveVectorId(next[0]?.id ?? "");
              setSelectedRegionIds([]);
              return next;
            });
          }
          return;
        }
        if (designMode === "model3d" && !isSketchingIn3d) {
          const targetSolidId = activeSolidId || solidModels[0]?.id;
          if (targetSolidId) {
            e.preventDefault();
            pushCadUndo();
            setSolidModels((ms) => {
              const next = ms.filter((x) => x.id !== targetSolidId);
              setActiveSolidId(next[0]?.id ?? "");
              return next;
            });
          }
          return;
        }
        if (designMode === "picture" && activeLayerId && layers.length > 0) {
          e.preventDefault();
          pushUndoSnapshot();
          setLayers((ls) => {
            const next = ls.filter((l) => l.id !== activeLayerId);
            setActiveLayerId(next[0]?.id ?? "");
            return next;
          });
          return;
        }
      }

      // 2D SKETCH MODE SHORTCUTS
      if (designMode === "model3d" && isSketchingIn3d) {
        if (e.shiftKey) {
          if (key === "r") { e.preventDefault(); setSketchTool("centerRect"); return; }
          if (key === "s") { e.preventDefault(); setSketchTool("spline"); return; }
          if (key === "g") { e.preventDefault(); setSketchTool("polygon"); return; }
          return;
        }
        if (key === "v") { setSketchTool("select"); return; }
        if (key === "l") { setSketchTool("polyline"); return; }
        if (key === "r") { setSketchTool("rect"); return; }
        if (key === "c") { setSketchTool("circle"); return; }
        if (key === "a") { setSketchTool("arc"); return; }
        if (key === "u") { setSketchTool("slot"); return; }
        if (key === "d") { setSketchTool("dimension"); return; }
        if (key === "t") { setSketchTool("trim"); return; }
        if (key === "o") {
          if (activeVectorId || vectorShapes.length > 0) {
            setFusionDialog({ kind: "sketchOffset", title: "Offset", sketchOffsetMm: 2 });
          }
          return;
        }
        if (key === "f") {
          const act = vectorShapes.find((s) => s.id === activeVectorId);
          if (act) {
            pushCadUndo();
            setVectorShapes((vs) =>
              vs.map((x) => (x.id === act.id ? { ...x, cornerRadiusMm: Number(((x.cornerRadiusMm || 0) + 2).toFixed(1)) } : x))
            );
          }
          return;
        }
        if (key === "m") {
          const act = vectorShapes.find((s) => s.id === activeVectorId);
          if (act) {
            pushCadUndo();
            setVectorShapes((vs) =>
              vs.map((x) => (x.id === act.id ? { ...x, xMm: Number((-x.xMm).toFixed(2)) } : x))
            );
          }
          return;
        }
        if (key === "p") { projectActiveSolidToSketch(); return; }
        if (key === "i") { setSketchTool("measure"); return; }
        if (key === "e") {
          const actReg = resolvedSketchRegions.find((r) => r.id === activeVectorId) ?? resolvedSketchRegions[0];
          const actShape = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes.find((s) => s.visible && !s.construction);
          if (selectedRegionIds.length >= 2 || actReg || actShape) {
            e.preventDefault();
            setDesignMode("model3d");
            setIsSketchingIn3d(false);
            openCreateSolidDialog("extrude", "union", selectedRegionIds.length >= 2 ? undefined : actReg ?? actShape);
          }
          return;
        }
        if (key === "x") {
          const act = vectorShapes.find((s) => s.id === activeVectorId);
          if (act) setVectorShapes((vs) => vs.map((x) => (x.id === act.id ? { ...x, construction: !x.construction } : x)));
          return;
        }
        if (key === "g") { setSnapToGrid((s) => !s); return; }
        if (e.key === "Escape") {
          if (sketchTool !== "select") setSketchTool("select");
          else if (activeVectorId || selectedRegionIds.length > 0) {
            setActiveVectorId("");
            setSelectedRegionIds([]);
          }
          else if (isSketchingIn3d) setIsSketchingIn3d(false);
          return;
        }
      } else if (designMode === "picture") {
        if (key === "v" || key === "m") { setToolMode("move"); return; }
        if (key === "b") { setToolMode("paintRaise"); return; }
        if (key === "n") { setToolMode("paintLower"); return; }
        if (key === "h") { setToolMode("paintSmooth"); return; }
      } else if (designMode === "model3d" && !isSketchingIn3d) {
        // 3D SOLID MODE SHORTCUTS
        const activeBody = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
        if (e.shiftKey) {
          if (key === "r") { e.preventDefault(); openCreateSolidDialog("revolve", "union"); return; }
          if (key === "l") { e.preventDefault(); openCreateSolidDialog("loft", "union"); return; }
          if (key === "w") { e.preventDefault(); openCreateSolidDialog("sweep", "union"); return; }
          if (key === "h") { e.preventDefault(); openCreateSolidDialog("shell", "union"); return; }
          if (key === "f" && activeBody) {
            e.preventDefault();
            setFusionDialog({
              kind: "chamfer",
              title: "Chamfer (45°)",
              draftSolid: { ...activeBody, bevelStyle: "chamfer", bevelMm: activeBody.bevelMm > 0 ? activeBody.bevelMm : 2 },
              editingSolidId: activeBody.id,
            });
            return;
          }
          if (key === "k" && activeBody) {
            e.preventDefault();
            setFusionDialog({
              kind: "scale",
              title: "Scale Body",
              draftSolid: { ...activeBody, scaleX: activeBody.scaleX ?? 1, scaleY: activeBody.scaleY ?? 1, scaleZ: activeBody.scaleZ ?? 1 },
              editingSolidId: activeBody.id,
              scaleUniform: true,
            });
            return;
          }
          if (key === "p" && activeBody) {
            e.preventDefault();
            setFusionDialog({ kind: "rectPattern", title: "Rectangular Pattern", countX: 3, countY: 1, spacingX: 25, spacingY: 25 });
            return;
          }
          if (key === "m" && activeBody) {
            e.preventDefault();
            setFusionDialog({ kind: "mirror", title: "Mirror Body", mirrorAxis: "X" });
            return;
          }
          if (key === "x") {
            e.preventDefault();
            setFusionDialog({ kind: "sectionAnalysis", title: "Section Analysis" });
            return;
          }
          return;
        }
        if (key === "k") { setFusionDialog({ kind: "sketchPlane", title: "Select Sketch Plane" }); return; }
        if (key === "e") { openCreateSolidDialog("extrude", "union"); return; }
        if (key === "q" && activeBody) { openEditSolidDialog(activeBody); return; }
        if (key === "h") { openCreateSolidDialog("hole", "subtract"); return; }
        if (key === "b") { openCreateSolidDialog("box", "union"); return; }
        if (key === "y") { openCreateSolidDialog("cylinder", "union"); return; }
        if (key === "m" && activeBody) { openMoveCopyDialog(); return; }
        if (key === "a" && activeBody) { setFusionDialog({ kind: "appearance", title: "Appearance / Material" }); return; }
        if (key === "j" && activeBody) {
          setFusionDialog({
            kind: "combine",
            title: "Combine Bodies",
            combineToolId: activeBody.id,
            combineOp: "subtract",
            combineKeepTools: false,
          });
          return;
        }
        if (key === "p") {
          setFusionDialog({
            kind: "offsetPlane",
            title: "Offset Plane",
            planeAxis: "XY",
            planeOffsetMm: 0,
            planeName: `Plane ${constructionPlanes.length + 1}`,
          });
          return;
        }
        if (key === "f" && activeBody) {
          setFusionDialog({
            kind: "fillet",
            title: "Fillet (Rounded)",
            draftSolid: { ...activeBody, bevelStyle: "fillet", bevelMm: activeBody.bevelMm > 0 ? activeBody.bevelMm : 2 },
            editingSolidId: activeBody.id,
          });
          return;
        }
        if (key === "i") { setFusionDialog({ kind: "measure", title: "Inspect / Measure" }); return; }
        if (key === "v" && activeBody) {
          setSolidModels((ms) => ms.map((x) => (x.id === activeBody.id ? { ...x, visible: !x.visible } : x)));
          return;
        }
        if (key === "g") { setShowAxesAndGrid((v) => !v); return; }
        if (key === "o") { setShowStockOverlay((v) => !v); return; }
        if (key === "w") {
          setShading((s) => (s === "material" ? "clay" : s === "clay" ? "wireframe" : "material"));
          return;
        }
        if (key === "r" || e.key === "Home") { setCameraPreset("iso"); return; }
        if (e.key === "F6") { e.preventDefault(); fitCameraToDesign(); return; }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step, designMode, isSketchingIn3d, sketchTool, sketchPlaneAxis, sketchPlaneZMm, activeVectorId, selectedRegionIds, activeSolidId, solidModels, activeLayerId, layers.length, vectorShapes, constructionPlanes.length]);

  const gridW = Math.max(640, reliefSettings.resolution);
  const gridH = Math.max(64, Math.round((gridW * job.depthMm) / Math.max(1, job.widthMm)));

  const [isDraftingRelief, setIsDraftingRelief] = useState(false);
  const didMountDraftRef = useRef(false);
  useEffect(() => {
    if (!didMountDraftRef.current) {
      didMountDraftRef.current = true;
      return;
    }
    if (reliefSettings.resolution <= 640 || sculpt3dActive) {
      setIsDraftingRelief(false);
      return;
    }
    setIsDraftingRelief(true);
    const t = setTimeout(() => setIsDraftingRelief(false), 180);
    return () => clearTimeout(t);
  }, [reliefSettings, sculpt3dActive]);

  const viewGridW = isDraftingRelief ? 384 : gridW;
  const viewGridH = Math.max(64, Math.round((viewGridW * job.depthMm) / Math.max(1, job.widthMm)));

  const pendingLoadedSculptRef = useRef<Float32Array | null>(null);
  const [sculptDelta, setSculptDelta] = useState<Float32Array>(() => new Float32Array(gridW * gridH));
  useEffect(() => {
    if (pendingLoadedSculptRef.current && pendingLoadedSculptRef.current.length === gridW * gridH) {
      setSculptDelta(pendingLoadedSculptRef.current);
      pendingLoadedSculptRef.current = null;
      return;
    }
    setSculptDelta((prev) => (prev.length === gridW * gridH ? prev : new Float32Array(gridW * gridH)));
  }, [gridW, gridH]);

  // Undo / Redo Stacks (for Picture Paint + 3D Sculpt)
  const undoStack = useRef<Array<{ layers: PictureLayer[]; sculpt: Float32Array }>>([]);
  const redoStack = useRef<Array<{ layers: PictureLayer[]; sculpt: Float32Array }>>([]);
  const pushUndoSnapshot = () => {
    undoStack.current.push({
      layers: layers.map((l) => ({
        ...l,
        source: { ...l.source, data: new Float32Array(l.source.data) },
        placement: { ...l.placement },
      })),
      sculpt: new Float32Array(sculptDelta),
    });
    if (undoStack.current.length > 25) undoStack.current.shift();
    redoStack.current = [];
  };
  const handleUndo = () => {
    const snap = undoStack.current.pop();
    if (!snap) return;
    redoStack.current.push({
      layers: layers.map((l) => ({
        ...l,
        source: { ...l.source, data: new Float32Array(l.source.data) },
        placement: { ...l.placement },
      })),
      sculpt: new Float32Array(sculptDelta),
    });
    setLayers(snap.layers);
    if (snap.sculpt.length === gridW * gridH) setSculptDelta(snap.sculpt);
  };
  const handleRedo = () => {
    const snap = redoStack.current.pop();
    if (!snap) return;
    undoStack.current.push({
      layers: layers.map((l) => ({
        ...l,
        source: { ...l.source, data: new Float32Array(l.source.data) },
        placement: { ...l.placement },
      })),
      sculpt: new Float32Array(sculptDelta),
    });
    setLayers(snap.layers);
    if (snap.sculpt.length === gridW * gridH) setSculptDelta(snap.sculpt);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveProject();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(step === "layout" && designMode === "model3d")) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !(step === "layout" && designMode === "model3d")) {
        e.preventDefault();
        handleRedo();
      } else if (!inInput && !e.ctrlKey && !e.metaKey && step !== "layout" && step !== "woodworking" && ["1", "2", "3", "4", "5", "6"].includes(e.key)) {
        const steps: WorkflowStep[] = ["layout", "woodworking", "relief", "toolpaths", "simulate", "export"];
        setStep(steps[Number(e.key) - 1]);
      } else if (!inInput && step !== "layout" && e.key.toLowerCase() === "r") {
        setCameraPreset("iso");
      } else if (!inInput && step === "simulate" && e.code === "Space") {
        e.preventDefault();
        setSimPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const paramEnv = useMemo(
    () => resolveParameterEnv(userParams, job),
    [userParams, job.widthMm, job.depthMm, job.thicknessMm]
  );

  const resolvedVectorShapes = useMemo(
    () => vectorShapes.map((s) => resolveVectorShape(s, paramEnv)),
    [vectorShapes, paramEnv]
  );

  // Fusion 360-style 2D Planar Arrangement: automatically splits overlapping/intersecting/nested sketch curves
  // into disjoint, independently highlightable & extrudable closed regions!
  const resolvedSketchRegions = useMemo(
    () => extractSketchRegions(resolvedVectorShapes),
    [resolvedVectorShapes]
  );

  const resolvedSolidModels = useMemo(
    () => solidModels.map((m) => resolveSolidNode(m, paramEnv)),
    [solidModels, paramEnv]
  );

  const effectiveSolidModels = useMemo(() => {
    const sliced = timelineRollback === null ? resolvedSolidModels : resolvedSolidModels.slice(0, timelineRollback);
    if (!fusionDialog?.draftSolid) return sliced;
    const draftResolved = resolveSolidNode(fusionDialog.draftSolid, paramEnv);
    if (fusionDialog.kind === "createSolid" || (fusionDialog.kind === "moveCopy" && fusionDialog.moveCreateCopy)) {
      return [...sliced, draftResolved];
    }
    if (
      (fusionDialog.kind === "editSolid" ||
        fusionDialog.kind === "fillet" ||
        fusionDialog.kind === "chamfer" ||
        fusionDialog.kind === "scale" ||
        (fusionDialog.kind === "moveCopy" && !fusionDialog.moveCreateCopy)) &&
      fusionDialog.editingSolidId
    ) {
      return sliced.map((m) => (m.id === fusionDialog.editingSolidId ? draftResolved : m));
    }
    return sliced;
  }, [resolvedSolidModels, timelineRollback, fusionDialog, paramEnv]);

  const isModel3dView = step === "layout" && designMode === "model3d";
  const isDraggingExtrude = extrudeDragHud !== null;

  // Defer heavy 3D BSP CSG evaluation while actively dragging the blue/red 3D Extrude pull arrow
  // (the translucent ghost mesh + arrow still update at 60fps; CSG commits on mouse release!)
  const csgSourceModels = useMemo(() => {
    if (!isDraggingExtrude) return effectiveSolidModels;
    return timelineRollback === null ? resolvedSolidModels : resolvedSolidModels.slice(0, timelineRollback);
  }, [isDraggingExtrude, effectiveSolidModels, resolvedSolidModels, timelineRollback]);

  const solidCsgGeo = useMemo(
    () =>
      enable3dModelMode && csgSourceModels.length > 0
        ? evaluateSolidCsgStack(csgSourceModels, resolvedVectorShapes)
        : null,
    [enable3dModelMode, csgSourceModels, resolvedVectorShapes]
  );

  // Live CNC Stock-Fit & Clearance Warning for 3D Solid parts
  const stockFitWarning = useMemo(() => {
    const activeBodies = effectiveSolidModels.filter((m) => m.visible && !m.suppressed && m.boolOp !== "subtract");
    if (activeBodies.length === 0) return "";
    const hw = job.widthMm * 0.5;
    const hd = job.depthMm * 0.5;
    let overX = 0;
    let overY = 0;
    let overTop = 0;
    let overBot = 0;
    for (const m of activeBodies) {
      const sx = m.widthMm * (m.scaleX ?? 1) * 0.5;
      const sy = m.depthMm * (m.scaleY ?? 1) * 0.5;
      const sz = m.heightMm * (m.scaleZ ?? 1) * 0.5;
      overX = Math.max(overX, Math.abs(m.xMm) + sx - hw);
      overY = Math.max(overY, Math.abs(m.yMm) + sy - hd);
      overTop = Math.max(overTop, m.zMm + sz);
      overBot = Math.max(overBot, -job.thicknessMm - (m.zMm - sz));
    }
    const issues: string[] = [];
    if (overX > 0.25) issues.push(`X +${overX.toFixed(1)}mm`);
    if (overY > 0.25) issues.push(`Y +${overY.toFixed(1)}mm`);
    if (overTop > 0.25) issues.push(`Z Top +${overTop.toFixed(1)}mm`);
    if (overBot > 0.25) issues.push(`Z Floor -${overBot.toFixed(1)}mm`);
    return issues.length > 0 ? `Part exceeds CNC stock (${issues.join(", ")})` : "";
  }, [effectiveSolidModels, job.widthMm, job.depthMm, job.thicknessMm]);

  // Offload multi-megapixel picture relief processing (640px..1536px Master 6K) to a dedicated Web Worker
  const reliefWorkerRef = useRef<ReliefWorkerClient | null>(null);
  const [workerPictureGrid, setWorkerPictureGrid] = useState<{
    w: number;
    h: number;
    heights: Float32Array;
  } | null>(null);

  useEffect(() => {
    const client = new ReliefWorkerClient((res) => {
      setWorkerPictureGrid({
        w: res.gridW,
        h: res.gridH,
        heights: res.heights,
      });
    });
    reliefWorkerRef.current = client;
    return () => {
      client.dispose();
      reliefWorkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isModel3dView || !enablePictureMode) return;
    // Only dispatch high-res settled grids (> 400px) when not actively painting 3D brush strokes
    if (viewGridW <= 400 || sculpt3dActive || !reliefWorkerRef.current?.isAvailable) return;
    const activeSculpt = viewGridW === gridW ? sculptDelta : undefined;
    const effSettings: ReliefSettings =
      reliefSettings.maxZMm === effectiveMaxZMm ? reliefSettings : { ...reliefSettings, maxZMm: effectiveMaxZMm };
    reliefWorkerRef.current.request({
      enablePictureMode: true,
      layers,
      gridW: viewGridW,
      gridH: viewGridH,
      settings: effSettings,
      widthMm: job.widthMm,
      depthMm: job.depthMm,
      sculptDelta: activeSculpt,
    });
  }, [
    isModel3dView,
    enablePictureMode,
    layers,
    gridW,
    viewGridW,
    viewGridH,
    reliefSettings,
    effectiveMaxZMm,
    job.widthMm,
    job.depthMm,
    sculptDelta,
    sculpt3dActive,
  ]);

  const reliefHeights = useMemo(() => {
    // Skip 409k-pixel heightfield & raycast sampling while actively modeling in Design 3D/Sketch mode!
    if (isModel3dView) return new Float32Array(0);
    const activeSculpt = viewGridW === gridW ? sculptDelta : undefined;
    const effSettings: ReliefSettings =
      reliefSettings.maxZMm === effectiveMaxZMm ? reliefSettings : { ...reliefSettings, maxZMm: effectiveMaxZMm };

    let base: Float32Array;
    if (!enablePictureMode) {
      base = new Float32Array(viewGridW * viewGridH);
    } else if (
      viewGridW > 400 &&
      !sculpt3dActive &&
      reliefWorkerRef.current?.isAvailable &&
      workerPictureGrid &&
      workerPictureGrid.w === viewGridW &&
      workerPictureGrid.h === viewGridH
    ) {
      // Clone worker buffer so downstream vector/CSG blending never mutates cached worker state
      base = new Float32Array(workerPictureGrid.heights);
    } else {
      base = processReliefLayers(layers, viewGridW, viewGridH, effSettings, job.widthMm, job.depthMm, activeSculpt);
    }

    if (enableVectorMode && resolvedVectorShapes.length > 0) {
      const vecGrid = rasterizeVectorShapesToGrid(resolvedVectorShapes, viewGridW, viewGridH, job.widthMm, job.depthMm, effectiveMaxZMm);
      if (vecGrid) {
        const hasCarve = resolvedVectorShapes.some((s) => s.visible && s.role === "carve");
        for (let i = 0; i < base.length; i++) {
          if (hasCarve) base[i] = Math.min(base[i], vecGrid[i]);
          else base[i] = Math.max(base[i], vecGrid[i]);
        }
      }
    }

    if (solidCsgGeo) {
      const solidGrid = sampleSolidToHeightfield(solidCsgGeo, viewGridW, viewGridH, job.widthMm, job.depthMm, effectiveMaxZMm);
      for (let i = 0; i < base.length; i++) {
        base[i] = Math.max(base[i], solidGrid[i]);
      }
    }
    return base;
  }, [
    isModel3dView,
    enablePictureMode,
    enableVectorMode,
    layers,
    resolvedVectorShapes,
    solidCsgGeo,
    gridW,
    viewGridW,
    viewGridH,
    reliefSettings,
    effectiveMaxZMm,
    job.widthMm,
    job.depthMm,
    sculptDelta,
    sculpt3dActive,
    workerPictureGrid,
  ]);

  const baseMask = useMemo(
    () => (reliefHeights.length === 0 ? new Uint8Array(0) : computeBaseMask(reliefHeights, viewGridW, viewGridH, reliefSettings)),
    [reliefHeights, viewGridW, viewGridH, reliefSettings]
  );

  const pictureBounds = useMemo(
    () => computeCombinedBoundsMm(layers, job.widthMm, job.depthMm, reliefSettings.preserveAspect),
    [layers, job.widthMm, job.depthMm, reliefSettings.preserveAspect]
  );

  const updateActivePlacement = (updater: (prev: PicturePlacement) => PicturePlacement) => {
    if (!activeLayer) return;
    setLayers((ls) =>
      ls.map((l) => (l.id === activeLayer.id ? { ...l, placement: updater(l.placement) } : l))
    );
  };

  const [customTools, setCustomTools] = useState<ToolPreset[]>(() => {
    try {
      const raw = localStorage.getItem("hybridcam.customTools");
      return raw ? (JSON.parse(raw) as ToolPreset[]) : [];
    } catch {
      return [];
    }
  });
  const [showAddTool, setShowAddTool] = useState(false);
  const [newToolCat, setNewToolCat] = useState<ToolCategory>("Flat");
  const [newToolSize, setNewToolSize] = useState("10 mm");
  const [newToolDiam, setNewToolDiam] = useState("10");
  const [newToolRpm, setNewToolRpm] = useState("18000");
  const [newToolFeed, setNewToolFeed] = useState("2500");
  const [newToolStepdown, setNewToolStepdown] = useState("4");
  const [newToolStepover, setNewToolStepover] = useState("40");

  const tools = useMemo(
    () => [...getToolsForMaterial(job.material), ...customTools],
    [job.material, customTools]
  );

  // Live CNC Machinability Check (inside corners, narrow pockets vs active endmill, 3-axis undercuts)
  const cncMachinabilityNote = useMemo(() => {
    const toolDiam = tools[0]?.diameterMm ?? 3.175;
    const hints: string[] = [];
    let narrowPockets = 0;
    let sharpPockets = 0;
    for (const sk of resolvedVectorShapes) {
      if (!sk.visible || sk.construction) continue;
      if (sk.role === "carve" || sk.role === "cutout") {
        if (Math.min(sk.widthMm, sk.heightMm) < toolDiam + 0.1) narrowPockets++;
        if (sk.kind === "rect" && sk.role === "carve" && (sk.cornerRadiusMm || 0) < 0.1 && (sk.chamferMm || 0) < 0.1 && (!sk.dogboneMode || sk.dogboneMode === "none")) {
          sharpPockets++;
        }
      }
    }
    if (narrowPockets > 0) hints.push(`${narrowPockets} sketch pocket(s) narrower than Ø${toolDiam.toFixed(2)}mm tool`);
    if (sharpPockets > 0) hints.push(`${sharpPockets} sharp inside pocket(s) — consider Dogbone Relief`);
    const undercutBodies = effectiveSolidModels.filter(
      (m) =>
        m.visible &&
        !m.suppressed &&
        m.boolOp !== "subtract" &&
        (m.kind === "torus" || Math.abs(m.rotXDeg) > 1 || Math.abs(m.rotYDeg) > 1)
    );
    if (undercutBodies.length > 0) hints.push(`${undercutBodies.length} tilted/torus body may have 3-axis undercuts`);
    return hints.join(" · ");
  }, [resolvedVectorShapes, effectiveSolidModels, tools]);

  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.customTools", JSON.stringify(customTools));
    } catch {
      // ignore storage errors
    }
  }, [customTools]);

  const [cutProfiles, setCutProfiles] = useState<CutProfile[]>(() => {
    try {
      const raw = localStorage.getItem("hybridcam.cutProfiles");
      if (raw) {
        const parsed = JSON.parse(raw) as CutProfile[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_CUT_PROFILES;
  });
  const [editingProfile, setEditingProfile] = useState<CutProfile | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.cutProfiles", JSON.stringify(cutProfiles));
    } catch {
      // ignore storage errors
    }
  }, [cutProfiles]);

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = parseInt(localStorage.getItem("hybridcam.sidebarWidth") || "390", 10);
    return Number.isFinite(saved) ? Math.max(300, Math.min(680, saved)) : 390;
  });

  useEffect(() => {
    try {
      localStorage.setItem("hybridcam.sidebarWidth", String(sidebarWidth));
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("resize"));
  }, [sidebarWidth]);

  const startSidebarResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const onMove = (ev: PointerEvent) => {
      setSidebarWidth(Math.max(300, Math.min(680, ev.clientX)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Multi-operation job stack (e.g. Roughing + Finishing)
  const [operations, setOperations] = useState<CamOperationItem[]>([
    {
      id: "op-1",
      name: "Op 1: 3D Relief Finishing",
      enabled: true,
      strategy: "ReliefFinish3D",
      toolNumber: 11,
      overrides: {},
      stockToLeaveMm: 0,
      maxCutDepthMm: 8,
      previewPts: [],
    },
  ]);
  const [activeOpId, setActiveOpId] = useState<string>("op-1");
  const activeOp = operations.find((o) => o.id === activeOpId) ?? operations[0];
  const baseTool = tools.find((t) => t.number === activeOp.toolNumber) ?? tools[0];
  const activeTool: ToolPreset = useMemo(
    () => ({ ...baseTool, ...activeOp.overrides }),
    [baseTool, activeOp.overrides]
  );

  const [computing, setComputing] = useState(false);
  const [calcProgress, setCalcProgress] = useState(0);
  const [calcLabel, setCalcLabel] = useState("");
  const [carvedStock, setCarvedStock] = useState<{ w: number; h: number; heights: Float32Array } | null>(null);
  const [simCollisions, setSimCollisions] = useState<Array<{ kind: string; message: string }>>([]);
  const [totalTimeSec, setTotalTimeSec] = useState<number>(0);

  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0);
  const [simSpeed, setSimSpeed] = useState(1);
  const [showCutLines, setShowCutLines] = useState(true);
  const [showRapidLines, setShowRapidLines] = useState(true);
  const [showSimTool, setShowSimTool] = useState(true);
  const [simColorMode, setSimColorMode] = useState<"stock" | "heatmap">("stock");
  const [simTargetOverlay, setSimTargetOverlay] = useState(false);
  const [simTargetOpacity, setSimTargetOpacity] = useState(0.38);
  const [simSliceAxis, setSimSliceAxis] = useState<"none" | "x" | "y">("none");
  const [simSlicePct, setSimSlicePct] = useState(50);
  const [clampsEnabled, setClampsEnabled] = useState(false);
  const [clampPreset, setClampPreset] = useState<"corners" | "edges">("corners");
  const [clampHeightMm, setClampHeightMm] = useState(8);
  const [dialect, setDialect] = useState(() => localStorage.getItem("hybridcam.dialect") || "Grbl");
  const [gcodeExt, setGcodeExt] = useState(() => localStorage.getItem("hybridcam.gcodeExt") || "gcode");
  const [exportSafeZ, setExportSafeZ] = useState<number>(() => {
    const v = parseFloat(localStorage.getItem("hybridcam.exportSafeZ") || "15");
    return Number.isFinite(v) ? v : 15;
  });
  const [exportEmitM6, setExportEmitM6] = useState<boolean>(() => localStorage.getItem("hybridcam.exportEmitM6") !== "false");
  const [exportProgramName, setExportProgramName] = useState<string>(() => localStorage.getItem("hybridcam.exportProgramName") || "HybridCAM_Job");
  const [lastSavedMsg, setLastSavedMsg] = useState<string>("");
  const [gcodeText, setGcodeText] = useState("");
  const [showTextBar, setShowTextBar] = useState(false);
  const [textDraft, setTextDraft] = useState("HybridCAM");

  useEffect(() => {
    if (!lastSavedMsg) return;
    const t = setTimeout(() => setLastSavedMsg(""), 6000);
    return () => clearTimeout(t);
  }, [lastSavedMsg]);

  useEffect(() => {
    if (!showAddTool && !showTextBar) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowAddTool(false);
        setShowTextBar(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAddTool, showTextBar]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem("hybridcam.job", JSON.stringify(job));
        localStorage.setItem("hybridcam.reliefSettings", JSON.stringify(reliefSettings));
        localStorage.setItem("hybridcam.placement", JSON.stringify(placement));
        localStorage.setItem("hybridcam.shading", shading);
        localStorage.setItem("hybridcam.previewMat", previewMatId);
        localStorage.setItem("hybridcam.dialect", dialect);
        localStorage.setItem("hybridcam.gcodeExt", gcodeExt);
        localStorage.setItem("hybridcam.exportSafeZ", String(exportSafeZ));
        localStorage.setItem("hybridcam.exportEmitM6", String(exportEmitM6));
        localStorage.setItem("hybridcam.exportProgramName", exportProgramName);
      } catch {
        // ignore storage quota errors
      }
    }, 240);
    return () => window.clearTimeout(t);
  }, [job, reliefSettings, placement, shading, previewMatId, dialect, gcodeExt, exportSafeZ, exportEmitM6, exportProgramName]);

  const updateActiveOp = (patch: Partial<CamOperationItem>) => {
    setOperations((ops) => ops.map((o) => (o.id === activeOp.id ? { ...o, ...patch } : o)));
  };

  const moveOperation = (id: string, dir: -1 | 1) => {
    setOperations((ops) => {
      const idx = ops.findIndex((o) => o.id === id);
      if (idx < 0) return ops;
      const target = idx + dir;
      if (target < 0 || target >= ops.length) return ops;
      const next = [...ops];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addOperation = (strategy: StrategyKey) => {
    const defaultTool =
      strategy === "Adaptive2D" || strategy === "AdaptiveOffset2D" || strategy === "Pocket2D" || strategy === "Contour2D" || strategy === "ReliefRough3D" || strategy === "Drilling"
        ? 1
        : strategy === "VCarve"
        ? 15
        : strategy === "PhotoVCarve"
        ? 18
        : 11;
    const id = `op-${Date.now()}`;
    const labelMap: Record<StrategyKey, string> = {
      Adaptive2D: "2D Adaptive Clearing",
      AdaptiveOffset2D: "2D Offset + Arcs (G2/G3)",
      Pocket2D: "2D Pocket",
      Contour2D: "2D Contour + Tabs",
      VCarve: "True / 3D V-Carving",
      PhotoVCarve: "PhotoVCarve / Lithophane",
      ReliefRough3D: "3D Relief Roughing",
      ReliefFinish3D: "3D Parallel Finishing",
      SteepShallow3D: "3D Steep & Shallow",
      Spiral3D: "3D Spiral Finishing",
      Pencil3D: "3D Pencil / Valley Cleanup",
      Drilling: "Peck Drilling (Holes)",
      Keyhole: "Keyhole Wall Slot (Safe Retract)",
      Surfacing: "Spoilboard / Slab Surfacing",
      Fluted: "Fluted / Wave Panel Texture",
    };
    const nextOp: CamOperationItem = {
      id,
      name: `Op ${operations.length + 1}: ${labelMap[strategy]}`,
      enabled: true,
      strategy,
      toolNumber: defaultTool,
      overrides: {},
      stockToLeaveMm: strategy === "ReliefRough3D" ? 0.6 : 0,
      maxCutDepthMm: reliefSettings.maxZMm,
      restFromOpId: null,
      tabsEnabled: strategy === "Contour2D",
      tabCount: 4,
      tabWidthMm: 8,
      tabHeightMm: 2.5,
      rampEnabled: strategy === "Adaptive2D" || strategy === "Pocket2D" || strategy === "Contour2D",
      previewPts: [],
    };
    setOperations((ops) => [...ops, nextOp]);
    setActiveOpId(id);
  };

  // Add imported PNG/TIFF/JPG/BMP depth map via Rust 16-bit decoder (with canvas fallback)
  const handleDepthMapUpload = async (e: React.ChangeEvent<HTMLInputElement>, replaceCurrent = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    let newSrc: { width: number; height: number; data: Float32Array; label: string } | null = null;
    try {
      const buf = await file.arrayBuffer();
      const res = await invoke<{ width: number; height: number; data: number[] }>("import_depth_map_bytes_ipc", {
        bytes: Array.from(new Uint8Array(buf)),
      });
      newSrc = { width: res.width, height: res.height, data: new Float32Array(res.data), label: file.name };
    } catch {
      // Fallback to 8-bit browser decoder if running outside Tauri
      newSrc = await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const maxSrc = 1024;
          const scale = Math.min(1, maxSrc / Math.max(img.width, img.height));
          const w = Math.max(32, Math.round(img.width * scale));
          const h = Math.max(32, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          const out = new Float32Array(w * h);
          for (let i = 0; i < w * h; i++) {
            out[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
          }
          resolve({ width: w, height: h, data: out, label: file.name });
        };
        img.src = URL.createObjectURL(file);
      });
    }

    if (!newSrc) return;
    if (job.widthMm !== machineBed.widthMm || job.depthMm !== machineBed.depthMm) {
      setJob((j) => ({ ...j, widthMm: machineBed.widthMm, depthMm: machineBed.depthMm }));
      setOriginalBedSize(null);
    }
    const isOnlyDefault =
      layers.length === 1 && layers[0].id === "layer-1" && layers[0].name === "Built-in Rectangular Plaque";

    if (replaceCurrent && activeLayer) {
      setLayers((ls) =>
        ls.map((l) =>
          l.id === activeLayer.id
            ? { ...l, name: file.name, source: newSrc!, placement: { ...DEFAULT_PLACEMENT, scale: 1.0 } }
            : l
        )
      );
    } else if (isOnlyDefault) {
      const id = `layer-${Date.now()}`;
      setLayers([
        {
          id,
          name: file.name,
          visible: true,
          combineMode: "mergeHigh",
          weight: 1.0,
          source: newSrc,
          placement: { ...DEFAULT_PLACEMENT, scale: 1.0 },
        },
      ]);
      setActiveLayerId(id);
    } else {
      const id = `layer-${Date.now()}`;
      setLayers((ls) => [
        ...ls,
        {
          id,
          name: file.name,
          visible: true,
          combineMode: "mergeHigh",
          weight: 1.0,
          source: newSrc!,
          placement: { ...DEFAULT_PLACEMENT, scale: 1.0 },
        },
      ]);
      setActiveLayerId(id);
    }
  };

  const [originalBedSize, setOriginalBedSize] = useState<{ widthMm: number; depthMm: number } | null>(null);

  const restoreOriginalBed = () => {
    const targetW = originalBedSize?.widthMm ?? machineBed.widthMm;
    const targetD = originalBedSize?.depthMm ?? machineBed.depthMm;
    const changed = job.widthMm !== targetW || job.depthMm !== targetD;
    if (changed) {
      setJob((j) => ({ ...j, widthMm: targetW, depthMm: targetD }));
    }
    setOriginalBedSize(null);
    return changed;
  };

  // Trim stock/bed dimensions to the exact bounding box used by visible picture(s)
  const handleTrimUnusedBed = () => {
    const visible = layers.filter((l) => l.visible);
    if (visible.length === 0) return;
    pushUndoSnapshot();
    if (!originalBedSize) {
      setOriginalBedSize({ widthMm: job.widthMm, depthMm: job.depthMm });
    }
    const bounds = computeCombinedBoundsMm(layers, job.widthMm, job.depthMm, reliefSettings.preserveAspect);
    const newW = Math.max(10, Math.round(bounds.picW * 10) / 10);
    const newD = Math.max(10, Math.round(bounds.picH * 10) / 10);
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cy = (bounds.minY + bounds.maxY) * 0.5;
    setJob((j) => ({ ...j, widthMm: newW, depthMm: newD }));
    setLayers((ls) =>
      ls.map((l) => {
        if (!l.visible) return l;
        if (visible.length === 1) {
          return { ...l, placement: { ...l.placement, offsetXMm: 0, offsetYMm: 0, scale: 1.0 } };
        }
        return {
          ...l,
          placement: {
            ...l.placement,
            offsetXMm: l.placement.offsetXMm - cx,
            offsetYMm: l.placement.offsetYMm - cy,
          },
        };
      })
    );
    setLastSavedMsg(`Bed trimmed to ${newW}×${newD} mm`);
  };

  // Compute all enabled operations via the CAM kernel, then run Dexel simulation
  const handleComputeAndSimulateAll = async () => {
    setComputing(true);
    setCalcProgress(5);
    setCalcLabel("Preparing geometry...");
    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    const bottomZ = job.zZero === "top" ? -job.thicknessMm : 0;
    const tiltSlope = Math.tan(((reliefSettings.tiltDeg || 0) * Math.PI) / 180);
    // Guarantee an exact gridW × gridH relief heightfield even if user clicked Calculate from 3D Design mode or during a 384px draft slider drag!
    let camHeights: Float32Array;
    if (reliefHeights.length === gridW * gridH) {
      camHeights = reliefHeights;
    } else {
      const effSettings: ReliefSettings =
        reliefSettings.maxZMm === effectiveMaxZMm ? reliefSettings : { ...reliefSettings, maxZMm: effectiveMaxZMm };
      camHeights = enablePictureMode
        ? processReliefLayers(
            layers,
            gridW,
            gridH,
            effSettings,
            job.widthMm,
            job.depthMm,
            sculptDelta.length === gridW * gridH ? sculptDelta : undefined
          )
        : new Float32Array(gridW * gridH);
      if (enableVectorMode && resolvedVectorShapes.length > 0) {
        const vecGrid = rasterizeVectorShapesToGrid(resolvedVectorShapes, gridW, gridH, job.widthMm, job.depthMm, effectiveMaxZMm);
        if (vecGrid) {
          const hasCarve = resolvedVectorShapes.some((s) => s.visible && s.role === "carve");
          for (let i = 0; i < camHeights.length; i++) {
            camHeights[i] = hasCarve ? Math.min(camHeights[i], vecGrid[i]) : Math.max(camHeights[i], vecGrid[i]);
          }
        }
      }
      if (solidCsgGeo) {
        const solidGrid = sampleSolidToHeightfield(solidCsgGeo, gridW, gridH, job.widthMm, job.depthMm, effectiveMaxZMm);
        for (let i = 0; i < camHeights.length; i++) {
          camHeights[i] = Math.max(camHeights[i], solidGrid[i]);
        }
      }
    }

    const physicalHeights = new Array<number>(gridW * gridH);
    for (let y = 0; y < gridH; y++) {
      const rustY = gridH - 1 - y;
      for (let x = 0; x < gridW; x++) {
        const i = y * gridW + x;
        const xMm = ((x / Math.max(1, gridW - 1)) - 0.5) * job.widthMm;
        const rawZ =
          topZ + reliefSettings.baseHeightMm - effectiveMaxZMm + (camHeights[i] || 0) * effectiveMaxZMm + xMm * tiltSlope;
        physicalHeights[rustY * gridW + x] = Math.max(bottomZ, Math.min(topZ, rawZ));
      }
    }

    const enabledCount = Math.max(1, operations.filter((o) => o.enabled).length);
    let doneCount = 0;
    const updatedOps: CamOperationItem[] = [];
    for (const op of operations) {
      if (!op.enabled) {
        updatedOps.push(op);
        continue;
      }
      setCalcLabel(`Calculating ${op.name} (${doneCount + 1}/${enabledCount})...`);
      setCalcProgress(Math.round(10 + (doneCount / enabledCount) * 60));
      const bTool = tools.find((t) => t.number === op.toolNumber) ?? tools[0];
      const effTool: ToolPreset = { ...bTool, ...op.overrides };

    const activeVectorPolys: [number, number][][] = [];
    const hasExplicitSketches = Boolean(op.selectedSketchIds && op.selectedSketchIds.length > 0);
    if ((enableVectorMode || hasExplicitSketches) && (resolvedVectorShapes.length > 0 || resolvedSketchRegions.length > 0)) {
      if (op.selectedSketchIds && op.selectedSketchIds.length > 0) {
        for (const sid of op.selectedSketchIds) {
          const reg = resolvedSketchRegions.find((r) => r.id === sid);
          if (reg && reg.outer.length >= 2) {
            activeVectorPolys.push(reg.outer);
            continue;
          }
          const sh = resolvedVectorShapes.find((s) => s.id === sid);
          if (sh) {
            const p = shapeToPolylineMm(sh);
            if (p.length >= 2) activeVectorPolys.push(p);
          }
        }
      } else {
        for (const s of resolvedVectorShapes) {
          if (s.visible && !s.construction && (s.sketchPlane ?? "XY") === "XY" && opStrategyForVectors(op.strategy, s.role)) {
            const p = shapeToPolylineMm(s);
            if (p.length >= 2) activeVectorPolys.push(p);
          }
        }
      }
    }
    function opStrategyForVectors(strat: StrategyKey, role: VectorRole): boolean {
      if (strat === "Contour2D") return role === "cutout" || role === "carve";
      if (strat === "VCarve") return role === "vcarve" || role === "cutout";
      if (strat === "Pocket2D" || strat === "Adaptive2D" || strat === "AdaptiveOffset2D") return role === "carve" || role === "cutout";
      return false;
    }

      let rawPts: PreviewPoint[] = [];
      let rustTp: RustToolpath | undefined;
      if (op.strategy === "Drilling") {
        const holes: Array<[number, number, number]> = [];
        const filterSet = op.selectedSketchIds && op.selectedSketchIds.length > 0 ? new Set(op.selectedSketchIds) : null;
        for (const vs of vectorShapes) {
          if (vs.visible && vs.kind === "circle" && (!filterSet || filterSet.has(vs.id))) {
            holes.push([vs.xMm, vs.yMm, Math.min(op.maxCutDepthMm, vs.depthMm || op.maxCutDepthMm)]);
          }
        }
        if (!filterSet) {
          for (const sm of solidModels) {
            if (sm.visible && sm.kind === "hole") {
              holes.push([sm.xMm, sm.yMm, Math.min(op.maxCutDepthMm, sm.heightMm)]);
            }
          }
        }
        if (holes.length === 0) holes.push([0, 0, Math.min(op.maxCutDepthMm, job.thicknessMm)]);
        const peck = Math.max(0.5, effTool.stepdownMm);
        const safeZ = topZ + Math.max(2, exportSafeZ);
        const segments: RustToolpathSegment[] = [];
        let curPos = { x: holes[0][0], y: holes[0][1], z: safeZ };
        let cutDist = 0;
        const pushSeg = (kind: "Rapid" | "Linear", nx: number, ny: number, nz: number, feed: number) => {
          const end = { x: nx, y: ny, z: nz };
          segments.push({ kind, start: { ...curPos }, end, feed_mm_min: feed });
          if (kind === "Linear") cutDist += Math.hypot(nx - curPos.x, ny - curPos.y, nz - curPos.z);
          curPos = end;
        };
        for (const [hx, hy, depth] of holes) {
          rawPts.push({ x: hx, y: hy, z: safeZ, rapid: true });
          pushSeg("Rapid", hx, hy, safeZ, machineProfile.maxRapidMmMin);
          const targetZ = topZ - depth;
          let curZ = topZ;
          while (curZ > targetZ + 1e-4) {
            curZ = Math.max(targetZ, curZ - peck);
            rawPts.push({ x: hx, y: hy, z: curZ, rapid: false });
            pushSeg("Linear", hx, hy, curZ, effTool.plungeMmMin);
            rawPts.push({ x: hx, y: hy, z: topZ + 1.5, rapid: true });
            pushSeg("Rapid", hx, hy, topZ + 1.5, machineProfile.maxRapidMmMin);
          }
          rawPts.push({ x: hx, y: hy, z: safeZ, rapid: true });
          pushSeg("Rapid", hx, hy, safeZ, machineProfile.maxRapidMmMin);
        }
        rustTp = {
          operation_id: op.id,
          tool_number: effTool.number,
          spindle_rpm: effTool.rpm,
          segments,
          estimated_time_sec: (cutDist / Math.max(50, effTool.plungeMmMin)) * 60 + holes.length * 1.5,
          total_cut_distance_mm: cutDist,
          warnings: [],
        };
      } else if (op.strategy === "Keyhole") {
        // GUARANTEED SAFE KEYHOLE SLOT MOTION: Plunge at entry -> Feed slot -> Return to entry at full depth -> Retract!
        const safeZ = topZ + Math.max(2, exportSafeZ);
        const depth = Math.min(job.thicknessMm - 1, Math.max(1, op.maxCutDepthMm));
        const targetZ = topZ - depth;
        const slots: Array<[[number, number], [number, number]]> = [];
        for (const poly of activeVectorPolys) {
          if (poly.length >= 2) slots.push([poly[0], poly[poly.length - 1]]);
        }
        if (slots.length === 0) {
          slots.push([[0, -9], [0, 9]]);
        }
        const segments: RustToolpathSegment[] = [];
        let curPos = { x: slots[0][0][0], y: slots[0][0][1], z: safeZ };
        let cutDist = 0;
        const emit = (rapid: boolean, nx: number, ny: number, nz: number, feed: number) => {
          rawPts.push({ x: nx, y: ny, z: nz, rapid });
          const end = { x: nx, y: ny, z: nz };
          segments.push({ kind: rapid ? "Rapid" : "Linear", start: { ...curPos }, end, feed_mm_min: feed });
          if (!rapid) cutDist += Math.hypot(nx - curPos.x, ny - curPos.y, nz - curPos.z);
          curPos = end;
        };
        for (const [entry, endPt] of slots) {
          emit(true, entry[0], entry[1], safeZ, machineProfile.maxRapidMmMin);
          emit(false, entry[0], entry[1], targetZ, effTool.plungeMmMin);
          emit(false, endPt[0], endPt[1], targetZ, Math.min(effTool.feedMmMin, 700));
          // Return strictly along the slot back to the entry hole at full depth before retracting!
          emit(false, entry[0], entry[1], targetZ, Math.min(effTool.feedMmMin, 900));
          emit(true, entry[0], entry[1], safeZ, machineProfile.maxRapidMmMin);
        }
        rustTp = {
          operation_id: op.id,
          tool_number: effTool.number,
          spindle_rpm: effTool.rpm,
          segments,
          estimated_time_sec: (cutDist / Math.max(100, effTool.feedMmMin)) * 60 + slots.length * 2,
          total_cut_distance_mm: cutDist,
          warnings: [],
        };
      } else if (op.strategy === "Surfacing") {
        // Spoilboard Surfacing & Slab Flattening (Raster X, Raster Y, or Spiral-In)
        const safeZ = topZ + Math.max(2, exportSafeZ);
        let minX = -job.widthMm * 0.5, maxX = job.widthMm * 0.5, minY = -job.depthMm * 0.5, maxY = job.depthMm * 0.5;
        if (activeVectorPolys.length > 0) {
          let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
          for (const poly of activeVectorPolys) {
            for (const [px, py] of poly) {
              if (px < bx0) bx0 = px;
              if (px > bx1) bx1 = px;
              if (py < by0) by0 = py;
              if (py > by1) by1 = py;
            }
          }
          if (bx1 > bx0 + 5 && by1 > by0 + 5) {
            minX = bx0; maxX = bx1; minY = by0; maxY = by1;
          }
        }
        const step = Math.max(2, effTool.diameterMm * (Math.max(10, Math.min(90, effTool.stepoverPct)) / 100));
        const totalDepth = Math.max(0.1, op.maxCutDepthMm);
        const passStep = Math.max(0.1, Math.min(totalDepth, effTool.stepdownMm));
        const passes = Math.max(1, Math.ceil(totalDepth / passStep));
        const pattern = op.surfacingPattern ?? "rasterX";
        const segments: RustToolpathSegment[] = [];
        let curPos = { x: minX, y: minY, z: safeZ };
        let cutDist = 0;
        const emit = (rapid: boolean, nx: number, ny: number, nz: number, feed: number) => {
          rawPts.push({ x: nx, y: ny, z: nz, rapid });
          const end = { x: nx, y: ny, z: nz };
          segments.push({ kind: rapid ? "Rapid" : "Linear", start: { ...curPos }, end, feed_mm_min: feed });
          if (!rapid) cutDist += Math.hypot(nx - curPos.x, ny - curPos.y, nz - curPos.z);
          curPos = end;
        };
        for (let p = 1; p <= passes; p++) {
          const zCut = topZ - Math.min(totalDepth, p * passStep);
          if (pattern === "spiral") {
            let x0 = minX, x1 = maxX, y0 = minY, y1 = maxY;
            emit(true, x0, y0, safeZ, machineProfile.maxRapidMmMin);
            emit(false, x0, y0, zCut, effTool.plungeMmMin);
            while (x1 > x0 && y1 > y0) {
              emit(false, x1, y0, zCut, effTool.feedMmMin);
              emit(false, x1, y1, zCut, effTool.feedMmMin);
              emit(false, x0, y1, zCut, effTool.feedMmMin);
              y0 += step;
              if (y0 >= y1) break;
              emit(false, x0, y0, zCut, effTool.feedMmMin);
              x0 += step;
              x1 -= step;
              y1 -= step;
            }
            emit(true, curPos.x, curPos.y, safeZ, machineProfile.maxRapidMmMin);
          } else if (pattern === "rasterY") {
            let col = 0;
            for (let x = minX; x <= maxX + 0.01; x = Math.min(maxX, x + step), col++) {
              const fwd = col % 2 === 0;
              const sy = fwd ? minY : maxY;
              const ey = fwd ? maxY : minY;
              if (col === 0) {
                emit(true, x, sy, safeZ, machineProfile.maxRapidMmMin);
                emit(false, x, sy, zCut, effTool.plungeMmMin);
              } else {
                emit(false, x, sy, zCut, effTool.feedMmMin);
              }
              emit(false, x, ey, zCut, effTool.feedMmMin);
              if (x >= maxX - 1e-4) break;
            }
            emit(true, curPos.x, curPos.y, safeZ, machineProfile.maxRapidMmMin);
          } else {
            let row = 0;
            for (let y = minY; y <= maxY + 0.01; y = Math.min(maxY, y + step), row++) {
              const fwd = row % 2 === 0;
              const sx = fwd ? minX : maxX;
              const ex = fwd ? maxX : minX;
              if (row === 0) {
                emit(true, sx, y, safeZ, machineProfile.maxRapidMmMin);
                emit(false, sx, y, zCut, effTool.plungeMmMin);
              } else {
                emit(false, sx, y, zCut, effTool.feedMmMin);
              }
              emit(false, ex, y, zCut, effTool.feedMmMin);
              if (y >= maxY - 1e-4) break;
            }
            emit(true, curPos.x, curPos.y, safeZ, machineProfile.maxRapidMmMin);
          }
        }
        rustTp = {
          operation_id: op.id,
          tool_number: effTool.number,
          spindle_rpm: effTool.rpm,
          segments,
          estimated_time_sec: (cutDist / Math.max(100, effTool.feedMmMin)) * 60 + 2,
          total_cut_distance_mm: cutDist,
          warnings: [],
        };
      } else if (op.strategy === "Fluted") {
        // Ramped Fluted / Reeded / Wave Textured Panel strokes
        const safeZ = topZ + Math.max(2, exportSafeZ);
        const maxD = Math.min(job.thicknessMm - 1, Math.max(0.5, op.maxCutDepthMm));
        const rampFrac = Math.max(0.02, Math.min(0.45, (op.fluteRampPct ?? 12) / 100));
        const strokes = activeVectorPolys.length > 0 ? activeVectorPolys : [[[-job.widthMm * 0.4, 0], [job.widthMm * 0.4, 0]] as [number, number][]];
        const segments: RustToolpathSegment[] = [];
        let curPos = { x: strokes[0][0][0], y: strokes[0][0][1], z: safeZ };
        let cutDist = 0;
        const emit = (rapid: boolean, nx: number, ny: number, nz: number, feed: number) => {
          rawPts.push({ x: nx, y: ny, z: nz, rapid });
          const end = { x: nx, y: ny, z: nz };
          segments.push({ kind: rapid ? "Rapid" : "Linear", start: { ...curPos }, end, feed_mm_min: feed });
          if (!rapid) cutDist += Math.hypot(nx - curPos.x, ny - curPos.y, nz - curPos.z);
          curPos = end;
        };
        for (const poly of strokes) {
          if (poly.length < 2) continue;
          // Resample along polyline length for smooth ramp-in and ramp-out
          const cumLen: number[] = [0];
          for (let i = 1; i < poly.length; i++) {
            cumLen.push(cumLen[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
          }
          const totalL = Math.max(1, cumLen[cumLen.length - 1]);
          const samples = Math.max(16, Math.min(60, Math.ceil(totalL / 6)));
          const sampleAt = (dist: number): [number, number] => {
            for (let i = 1; i < cumLen.length; i++) {
              if (dist <= cumLen[i] || i === cumLen.length - 1) {
                const segL = Math.max(1e-6, cumLen[i] - cumLen[i - 1]);
                const f = Math.max(0, Math.min(1, (dist - cumLen[i - 1]) / segL));
                return [poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * f, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * f];
              }
            }
            return poly[poly.length - 1];
          };
          const [sx, sy] = poly[0];
          emit(true, sx, sy, safeZ, machineProfile.maxRapidMmMin);
          for (let s = 0; s <= samples; s++) {
            const frac = s / samples;
            const [px, py] = sampleAt(frac * totalL);
            let depthScale = 1;
            if (frac < rampFrac) depthScale = Math.sin((frac / rampFrac) * Math.PI * 0.5);
            else if (frac > 1 - rampFrac) depthScale = Math.sin(((1 - frac) / rampFrac) * Math.PI * 0.5);
            const z = topZ - maxD * depthScale;
            emit(false, px, py, z, effTool.feedMmMin);
          }
          const [ex, ey] = poly[poly.length - 1];
          emit(true, ex, ey, safeZ, machineProfile.maxRapidMmMin);
        }
        rustTp = {
          operation_id: op.id,
          tool_number: effTool.number,
          spindle_rpm: effTool.rpm,
          segments,
          estimated_time_sec: (cutDist / Math.max(100, effTool.feedMmMin)) * 60 + strokes.length * 0.6,
          total_cut_distance_mm: cutDist,
          warnings: [],
        };
      } else {
      try {
        const isCustomBit = customTools.some((ct) => ct.number === op.toolNumber);
        const customToolPayload = isCustomBit
          ? {
              name: effTool.name,
              category: effTool.category,
              diameter_mm: effTool.diameterMm,
              rpm: effTool.rpm,
              feed_mm_min: effTool.feedMmMin,
              plunge_mm_min: effTool.plungeMmMin,
              stepdown_mm: effTool.stepdownMm,
              stepover_fraction: effTool.stepoverPct / 100,
            }
          : null;
        const res = await invoke<{ toolpath: RustToolpath }>("compute_operation_ipc", {
          req: {
            strategy: op.strategy,
            material: job.material,
            tool_number: op.toolNumber,
            custom_tool: customToolPayload,
            rpm_override: op.overrides.rpm ?? null,
            feed_override: op.overrides.feedMmMin ?? null,
            plunge_override: op.overrides.plungeMmMin ?? null,
            stepdown_override: op.overrides.stepdownMm ?? null,
            stepover_fraction_override:
              op.overrides.stepoverPct !== undefined ? op.overrides.stepoverPct / 100 : null,
            tabs_enabled: Boolean(op.tabsEnabled),
            tab_count: op.tabCount ?? 4,
            tab_length_mm: op.tabWidthMm ?? 6.0,
            tab_height_mm: op.tabHeightMm ?? 2.5,
            width_mm: job.widthMm,
            depth_mm: job.depthMm,
            thickness_mm: job.thicknessMm,
            z_zero_top: job.zZero === "top",
            clearance_z_mm: job.clearanceZMm,
            relief_w: gridW,
            relief_h: gridH,
            relief_heights_mm: physicalHeights,
            raw_luma: Array.from(camHeights),
            max_cut_depth_mm: op.maxCutDepthMm,
            stock_to_leave_mm: op.stockToLeaveMm,
            carve_bounds_mm: [pictureBounds.minX, pictureBounds.minY, pictureBounds.maxX, pictureBounds.maxY],
            vector_polylines: activeVectorPolys.length > 0 ? activeVectorPolys : null,
          },
        });
        rustTp = res.toolpath;
        rawPts = res.toolpath.segments.map((s) => ({
          x: s.end.x,
          y: s.end.y,
          z: s.end.z,
          rapid: s.kind === "Rapid",
        }));
      } catch {
        // Fallback for non-Tauri browser preview
        rawPts = generatePreviewToolpath(job, op.strategy, effTool, camHeights, gridW, gridH, reliefSettings.maxZMm);
      }
      }

      // Apply Start Depth offset (for Tapered V-Carve Inlay male plugs!) + Ramp Entry & Holding Tabs
      let finalPts = rawPts;
      const startDepthShift = Math.max(0, op.startDepthMm ?? 0);
      if (startDepthShift > 0.01 && finalPts.length > 0 && (op.strategy === "VCarve" || op.strategy === "Pocket2D" || op.strategy === "Contour2D")) {
        finalPts = finalPts.map((p) => (p.rapid ? p : { ...p, z: Math.max(bottomZ, p.z - startDepthShift) }));
      }
      if (op.rampEnabled && finalPts.length > 2) {
        const ramped: PreviewPoint[] = [finalPts[0]];
        for (let i = 1; i < finalPts.length; i++) {
          const prev = ramped[ramped.length - 1];
          const cur = finalPts[i];
          const isVerticalPlunge = !cur.rapid && Math.hypot(cur.x - prev.x, cur.y - prev.y) < 0.05 && cur.z < prev.z - 0.3;
          if (isVerticalPlunge && i + 1 < finalPts.length && !finalPts[i + 1].rapid) {
            const next = finalPts[i + 1];
            const dx = next.x - cur.x;
            const dy = next.y - cur.y;
            const len = Math.hypot(dx, dy);
            if (len > 2) {
              const rampDist = Math.min(len * 0.5, 10);
              const rx = cur.x + (dx / len) * rampDist;
              const ry = cur.y + (dy / len) * rampDist;
              ramped.push({ x: rx, y: ry, z: cur.z, rapid: false });
              ramped.push({ x: cur.x, y: cur.y, z: cur.z, rapid: false });
              continue;
            }
          }
          ramped.push(cur);
        }
        finalPts = ramped;
      }

      // Contour2D holding tabs are already generated as exact-width flat bridges in Rust when rustTp succeeded;
      // only run JS fallback tab insertion for browser preview or Pocket2D/Adaptive2D.
      const needsJsTabs =
        Boolean(op.tabsEnabled) &&
        !(rustTp && op.strategy === "Contour2D") &&
        (op.strategy === "Contour2D" || op.strategy === "Pocket2D" || op.strategy === "Adaptive2D") &&
        finalPts.length > 4;

      if (needsJsTabs) {
        const tabCount = Math.max(1, op.tabCount ?? 4);
        const tabHeight = Math.max(0.5, op.tabHeightMm ?? 2.5);
        let minZ = Infinity;
        for (const p of finalPts) if (!p.rapid && p.z < minZ) minZ = p.z;
        const cutIndices: number[] = [];
        for (let i = 0; i < finalPts.length; i++) {
          if (!finalPts[i].rapid && finalPts[i].z <= minZ + 0.15) cutIndices.push(i);
        }
        if (cutIndices.length > tabCount * 2) {
          const cloned = finalPts.map((p) => ({ ...p }));
          for (let t = 0; t < tabCount; t++) {
            const pick = cutIndices[Math.floor(((t + 0.5) / tabCount) * cutIndices.length)];
            cloned[pick].z = Math.min(topZ, cloned[pick].z + tabHeight);
          }
          finalPts = cloned;
        }
      }

      // Apply Rest Machining envelope filter if linked to a previous operation
      if (op.restFromOpId) {
        const prevOp = updatedOps.find((o) => o.id === op.restFromOpId);
        if (prevOp && prevOp.previewPts.length > 0) {
          const rw = 120;
          const rh = 90;
          const roughGrid = new Float32Array(rw * rh).fill(topZ);
          const prevBaseTool = tools.find((t) => t.number === prevOp.toolNumber) ?? tools[0];
          const prevRadius = Math.max(0.5, prevBaseTool.diameterMm * 0.5);
          const rxCells = Math.ceil((prevRadius / Math.max(1, job.widthMm)) * (rw - 1));
          const ryCells = Math.ceil((prevRadius / Math.max(1, job.depthMm)) * (rh - 1));
          for (const p of prevOp.previewPts) {
            if (p.rapid) continue;
            const gx = Math.max(0, Math.min(rw - 1, Math.round(((p.x + job.widthMm * 0.5) / job.widthMm) * (rw - 1))));
            const gy = Math.max(0, Math.min(rh - 1, Math.round(((p.y + job.depthMm * 0.5) / job.depthMm) * (rh - 1))));
            for (let dy = -ryCells; dy <= ryCells; dy++) {
              const yy = gy + dy;
              if (yy < 0 || yy >= rh) continue;
              for (let dx = -rxCells; dx <= rxCells; dx++) {
                const xx = gx + dx;
                if (xx < 0 || xx >= rw) continue;
                const idx = yy * rw + xx;
                if (p.z < roughGrid[idx]) roughGrid[idx] = p.z;
              }
            }
          }
          const safeZ = topZ + job.clearanceZMm;
          const restFiltered: PreviewPoint[] = [];
          let lastKept: PreviewPoint | null = null;
          for (const p of finalPts) {
            if (p.rapid) continue;
            const gx = Math.max(0, Math.min(rw - 1, Math.round(((p.x + job.widthMm * 0.5) / job.widthMm) * (rw - 1))));
            const gy = Math.max(0, Math.min(rh - 1, Math.round(((p.y + job.depthMm * 0.5) / job.depthMm) * (rh - 1))));
            const rem = roughGrid[gy * rw + gx] - p.z;
            if (rem > 0.15) {
              if (!lastKept || Math.hypot(p.x - lastKept.x, p.y - lastKept.y) > 3.0) {
                if (lastKept) {
                  restFiltered.push({ x: lastKept.x, y: lastKept.y, z: safeZ, rapid: true });
                }
                restFiltered.push({ x: p.x, y: p.y, z: safeZ, rapid: true });
                restFiltered.push({ x: p.x, y: p.y, z: Math.min(safeZ, topZ + 2.0), rapid: true });
              }
              restFiltered.push(p);
              lastKept = p;
            }
          }
          if (lastKept) {
            restFiltered.push({ x: lastKept.x, y: lastKept.y, z: safeZ, rapid: true });
          }
          finalPts = restFiltered;
        }
      }

      // Acceleration-aware realistic CNC cycle-time & Z-bounds estimation
      const motionStats = estimateRealisticMotionTimes(
        finalPts,
        effTool.feedMmMin,
        effTool.plungeMmMin,
        machineProfile.maxRapidMmMin
      );
      const cutTimeSec = motionStats.cutTimeSec;
      const rapidTimeSec = motionStats.rapidTimeSec;
      const zMin = motionStats.zMinMm;
      const zMax = motionStats.zMaxMm;

      if (rustTp && finalPts.length > 1 && (startDepthShift > 0.01 || op.rampEnabled || needsJsTabs || op.restFromOpId)) {
        const segs: RustToolpathSegment[] = [];
        const safePlunge = Math.max(30, effTool.plungeMmMin || effTool.feedMmMin * 0.32);
        for (let i = 1; i < finalPts.length; i++) {
          const a = finalPts[i - 1];
          const b = finalPts[i];
          const isPlunge = !b.rapid && Math.hypot(b.x - a.x, b.y - a.y) < 0.05 && b.z < a.z - 0.01;
          segs.push({
            kind: b.rapid ? "Rapid" : "Linear",
            start: { x: a.x, y: a.y, z: a.z },
            end: { x: b.x, y: b.y, z: b.z },
            feed_mm_min: b.rapid ? machineProfile.maxRapidMmMin : isPlunge ? safePlunge : effTool.feedMmMin,
          });
        }
        rustTp = {
          ...rustTp,
          segments: segs,
          total_cut_distance_mm: motionStats.cutDistMm,
          estimated_time_sec: cutTimeSec + rapidTimeSec,
        };
      }

      updatedOps.push({
        ...op,
        rustToolpath: rustTp,
        previewPts: finalPts,
        cutTimeSec,
        rapidTimeSec,
        zMinMm: zMin,
        zMaxMm: zMax,
      });
      doneCount += 1;
      setCalcProgress(Math.round(10 + (doneCount / enabledCount) * 60));
    }

    setOperations(updatedOps);
    setCalcLabel("Simulating carved stock...");
    setCalcProgress(78);

    // Run Rust DexelStock Simulation (including custom user tool definitions!)
    const simItems = updatedOps
      .filter((o) => o.enabled && o.rustToolpath)
      .map((o) => {
        const ct = customTools.find((t) => t.number === o.toolNumber);
        return {
          toolpath: o.rustToolpath!,
          tool_number: o.toolNumber,
          custom_tool: ct
            ? {
                name: ct.name,
                category: ct.category,
                diameter_mm: ct.diameterMm,
                rpm: ct.rpm,
                feed_mm_min: ct.feedMmMin,
                plunge_mm_min: ct.plungeMmMin,
                stepdown_mm: ct.stepdownMm,
                stepover_fraction: ct.stepoverPct / 100,
              }
            : null,
        };
      });

    if (simItems.length > 0) {
      try {
        const simRes = await invoke<{
          width_px: number;
          height_px: number;
          stock_heights_mm: number[];
          collisions: Array<{ kind: string; message: string }>;
          total_time_sec: number;
        }>("simulate_stack_ipc", {
          req: {
            width_mm: job.widthMm,
            depth_mm: job.depthMm,
            top_z_mm: topZ,
            grid_w: Math.min(520, Math.max(360, gridW)),
            grid_h: Math.min(420, Math.max(280, gridH)),
            operations: simItems,
          },
        });
        setCarvedStock({
          w: simRes.width_px,
          h: simRes.height_px,
          heights: new Float32Array(simRes.stock_heights_mm),
        });
        setSimCollisions(simRes.collisions);
        setTotalTimeSec(simRes.total_time_sec);
        setViewportSource("carved");
      } catch {
        setCarvedStock(null);
      }
    }

    setCalcProgress(100);
    setComputing(false);
    setCalcLabel("");
    setSimProgress(0);
    setStep("simulate");
    setSimPlaying(true);
  };

  // Lazy combined G-code generation via async Rust Post-Processor (only when on Export or Run CNC tab)
  useEffect(() => {
    if (step !== "export" && step !== "run") return;
    let cancelled = false;
    const customPost = customPosts.find((p) => p.id === dialect);
    const effectiveDialect = customPost ? customPost.baseDialect : dialect;
    const postCtx = {
      programName: exportProgramName || job.name,
      toolLabel: `T${activeTool.number} ${activeTool.name}`,
      rpm: activeTool.rpm,
      safeZ: exportSafeZ,
      units: job.units,
    };
    const [ox, oy] = getXyOriginOffsetMm(job);
    const finalize = (raw: string, fromRust: boolean) => {
      const shifted = fromRust && raw ? shiftGcodeXyOrigin(raw, ox, oy) : raw;
      const postOut = customPost && shifted ? applyCustomPostProcessor(shifted, customPost, postCtx) : shifted;
      return postOut ? applyMachineProfileToGcode(postOut, machineProfile) : postOut;
    };
    const rustTps = operations.filter((o) => o.enabled && o.rustToolpath).map((o) => o.rustToolpath!);
    if (rustTps.length > 0) {
      invoke<string>("export_gcode_text", {
        toolpaths: rustTps,
        dialect: effectiveDialect,
        programName: exportProgramName || job.name,
        safeZMm: exportSafeZ,
        emitM6: exportEmitM6,
        units: job.units,
      })
        .then((txt) => {
          if (!cancelled) setGcodeText(finalize(txt, true));
        })
        .catch(() => {
          if (!cancelled) {
            const allPts = operations.flatMap((o) => (o.enabled ? o.previewPts : []));
            setGcodeText(allPts.length ? finalize(buildGcode(job, activeTool, allPts, effectiveDialect), false) : "");
          }
        });
    } else {
      const allPts = operations.flatMap((o) => (o.enabled ? o.previewPts : []));
      setGcodeText(allPts.length ? finalize(buildGcode(job, activeTool, allPts, effectiveDialect), false) : "");
    }
    return () => {
      cancelled = true;
    };
  }, [step, operations, dialect, customPosts, machineProfile, job, activeTool, exportProgramName, exportSafeZ, exportEmitM6]);

  const { gcodePreviewText, gcodeLineCount, gcodeSizeLabel } = useMemo(() => {
    if (!gcodeText) {
      return {
        gcodePreviewText: "Calculate toolpaths first to generate G-code.",
        gcodeLineCount: 0,
        gcodeSizeLabel: "0 KB",
      };
    }
    const lines = gcodeText.split("\n");
    const bytes = gcodeText.length;
    const sizeLabel = bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
    const maxPreview = 400;
    const preview =
      lines.length > maxPreview
        ? `${lines.slice(0, maxPreview).join("\n")}\n\n... (Showing first ${maxPreview} of ${lines.length.toLocaleString()} lines — Save G-Code exports the complete file)`
        : gcodeText;
    return { gcodePreviewText: preview, gcodeLineCount: lines.length, gcodeSizeLabel: sizeLabel };
  }, [gcodeText]);

  const handleDownloadGcode = async () => {
    const fileName = `${exportProgramName || job.name}.${gcodeExt}`;
    const bytes = Array.from(new TextEncoder().encode(gcodeText));
    try {
      const savedPath = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: fileName,
        filterName: `G-Code (*.${gcodeExt})`,
        extension: gcodeExt,
        bytes,
      });
      if (savedPath) setLastSavedMsg(`Saved: ${savedPath}`);
    } catch {
      const blob = new Blob([gcodeText], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
    }
  };

  const { allTaggedPts, opStartMarkers } = useMemo(() => {
    const tagged: TaggedPreviewPoint[] = [];
    const markers: Array<{ opId: string; opName: string; startIdx: number; pct: number }> = [];
    let opIdx = 0;
    for (const op of operations) {
      if (!op.enabled || op.previewPts.length === 0) continue;
      const bTool = tools.find((t) => t.number === op.toolNumber) ?? tools[0];
      const effTool: ToolPreset = { ...bTool, ...op.overrides };
      const isBall = effTool.category === "Ballnose" || effTool.category === "Tapered";
      const startIdx = tagged.length;
      markers.push({ opId: op.id, opName: op.name, startIdx, pct: 0 });
      for (const p of op.previewPts) {
        tagged.push({
          ...p,
          opId: op.id,
          opName: op.name,
          opIndex: opIdx,
          feedMmMin: effTool.feedMmMin,
          rpm: effTool.rpm,
          toolDiamMm: effTool.diameterMm,
          isBall,
        });
      }
      opIdx += 1;
    }
    const denom = Math.max(1, tagged.length - 1);
    for (const m of markers) {
      m.pct = (m.startIdx / denom) * 100;
    }
    return { allTaggedPts: tagged, opStartMarkers: markers };
  }, [operations, tools]);

  const allPreviewPts = allTaggedPts;

  const clampZones: ClampZone[] = useMemo(() => {
    if (!clampsEnabled) return [];
    const cw = Math.min(24, job.widthMm * 0.14);
    const cd = Math.min(24, job.depthMm * 0.14);
    const hw = job.widthMm * 0.5;
    const hd = job.depthMm * 0.5;
    if (clampPreset === "corners") {
      return [
        { id: "c1", label: "Front-Left Clamp", xMm: -hw + cw * 0.5, yMm: -hd + cd * 0.5, wMm: cw, dMm: cd, hMm: clampHeightMm },
        { id: "c2", label: "Front-Right Clamp", xMm: hw - cw * 0.5, yMm: -hd + cd * 0.5, wMm: cw, dMm: cd, hMm: clampHeightMm },
        { id: "c3", label: "Back-Left Clamp", xMm: -hw + cw * 0.5, yMm: hd - cd * 0.5, wMm: cw, dMm: cd, hMm: clampHeightMm },
        { id: "c4", label: "Back-Right Clamp", xMm: hw - cw * 0.5, yMm: hd - cd * 0.5, wMm: cw, dMm: cd, hMm: clampHeightMm },
      ];
    }
    return [
      { id: "e1", label: "Front Edge Clamp", xMm: 0, yMm: -hd + cd * 0.45, wMm: cw * 1.4, dMm: cd * 0.9, hMm: clampHeightMm },
      { id: "e2", label: "Back Edge Clamp", xMm: 0, yMm: hd - cd * 0.45, wMm: cw * 1.4, dMm: cd * 0.9, hMm: clampHeightMm },
    ];
  }, [clampsEnabled, clampPreset, clampHeightMm, job.widthMm, job.depthMm]);

  const clampCollisions = useMemo(() => {
    const hits: string[] = [];
    if (allTaggedPts.length === 0) return hits;
    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    let lowRapidCount = 0;
    const hitClamps = new Set<string>();
    for (let i = 1; i < allTaggedPts.length; i++) {
      const a = allTaggedPts[i - 1];
      const b = allTaggedPts[i];
      if (b.rapid && Math.hypot(b.x - a.x, b.y - a.y) > 1 && a.z <= topZ + 0.05 && b.z <= topZ + 0.05) {
        lowRapidCount += 1;
      }
      for (const c of clampZones) {
        const tr = b.toolDiamMm * 0.5;
        const inX = b.x >= c.xMm - c.wMm * 0.5 - tr && b.x <= c.xMm + c.wMm * 0.5 + tr;
        const inY = b.y >= c.yMm - c.dMm * 0.5 - tr && b.y <= c.yMm + c.dMm * 0.5 + tr;
        if (inX && inY && b.z < topZ + c.hMm) {
          hitClamps.add(c.label);
        }
      }
    }
    if (lowRapidCount > 0) hits.push(`${lowRapidCount} rapid move(s) near/below stock top`);
    hitClamps.forEach((lbl) => hits.push(`Tool enters ${lbl}`));
    return hits;
  }, [allTaggedPts, clampZones, job.zZero, job.thicknessMm]);

  // Incremental zero-stride simulation cache so live material removal never skips rapid retracts or flickers
  const incSimRef = useRef<{
    key: string;
    w: number;
    h: number;
    heights: Float32Array;
    lastIdx: number;
  } | null>(null);

  // Progressive live material removal up to current simProgress (so user watches the material being carved!)
  const liveCarvedStock = useMemo(() => {
    if (allTaggedPts.length === 0 || (viewportSource !== "carved" && step !== "simulate")) {
      return null;
    }
    // At 100%, use the exact high-res Rust DexelStock result if available
    if (simProgress >= 99.5 && carvedStock) {
      return carvedStock;
    }
    const simW = simResolution;
    const simH = Math.max(100, Math.round((simResolution * job.depthMm) / Math.max(1, job.widthMm)));
    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    const key = `${allTaggedPts.length}-${job.widthMm}-${job.depthMm}-${job.thicknessMm}-${job.zZero}`;
    const endIdx = Math.min(allTaggedPts.length - 1, Math.floor((simProgress / 100) * (allTaggedPts.length - 1)));

    let cache = incSimRef.current;
    if (!cache || cache.key !== key || endIdx < cache.lastIdx) {
      const heights = new Float32Array(simW * simH);
      heights.fill(topZ);
      cache = { key, w: simW, h: simH, heights, lastIdx: 0 };
      incSimRef.current = cache;
    }

    const heights = cache.heights;
    const pitchMm = Math.max(job.widthMm / Math.max(1, simW - 1), job.depthMm / Math.max(1, simH - 1));

    for (let s = cache.lastIdx + 1; s <= endIdx; s++) {
      const a = allTaggedPts[s - 1];
      const b = allTaggedPts[s];
      if (b.rapid) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > 25) continue;
      const r = Math.max(pitchMm * 0.9, b.toolDiamMm * 0.5);
      const isBall = b.isBall;
      const subSteps = Math.max(1, Math.ceil(dist / Math.max(0.45, r * 0.6)));
      for (let k = 0; k <= subSteps; k++) {
        const t = k / subSteps;
        const tx = a.x + (b.x - a.x) * t;
        const ty = a.y + (b.y - a.y) * t;
        const tz = a.z + (b.z - a.z) * t;

        const px0 = Math.max(0, Math.floor(((tx - r + job.widthMm * 0.5) / job.widthMm) * (simW - 1)));
        const px1 = Math.min(simW - 1, Math.ceil(((tx + r + job.widthMm * 0.5) / job.widthMm) * (simW - 1)));
        // Dexel row 0 = -Y (bottom), row simH-1 = +Y (top)
        const py0 = Math.max(0, Math.floor(((ty - r + job.depthMm * 0.5) / job.depthMm) * (simH - 1)));
        const py1 = Math.min(simH - 1, Math.ceil(((ty + r + job.depthMm * 0.5) / job.depthMm) * (simH - 1)));

        for (let py = py0; py <= py1; py++) {
          const wy = (py / (simH - 1) - 0.5) * job.depthMm;
          for (let px = px0; px <= px1; px++) {
            const wx = (px / (simW - 1) - 0.5) * job.widthMm;
            const d = Math.hypot(wx - tx, wy - ty);
            if (d <= r) {
              const dEff = Math.max(0, d - pitchMm * 0.45);
              const dz = isBall ? r - Math.sqrt(Math.max(0, r * r - dEff * dEff)) : 0;
              const cutZ = tz + dz;
              const idx = py * simW + px;
              if (cutZ < heights[idx]) heights[idx] = cutZ;
            }
          }
        }
      }
    }
    cache.lastIdx = endIdx;
    return { w: simW, h: simH, heights: new Float32Array(heights) };
  }, [allTaggedPts, simProgress, viewportSource, step, carvedStock, job]);

  // Toggle OrbitControls left-click when 3D Sculpt Mode is active
  useEffect(() => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    const isSculpting = sculpt3dActive && step === "relief";
    ctx.controls.mouseButtons = isSculpting
      ? { LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    if (!isSculpting && ctx.brushRing) ctx.brushRing.visible = false;
  }, [sculpt3dActive, step]);

  // Attach 3D TransformControls gizmo ONLY when Move/Copy (M) is active — synced live with Move dialog X/Y/Z & Rotate!
  useEffect(() => {
    const ctx = sceneObjectsRef.current;
    if (!ctx || !ctx.transformControls || !ctx.gizmoTarget) return;
    const moveTarget = fusionDialog?.kind === "moveCopy" ? (fusionDialog.draftSolid ?? solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]) : null;
    if (step === "layout" && designMode === "model3d" && !isSketchingIn3d && fusionDialog?.kind === "moveCopy" && moveTarget) {
      const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
      activeSolidRef.current = { id: moveTarget.id, topZ };
      ctx.transformControls.setMode(fusionDialog.moveMode === "rotate" ? "rotate" : "translate");
      ctx.gizmoTarget.position.set(moveTarget.xMm, moveTarget.yMm, topZ + moveTarget.zMm);
      ctx.gizmoTarget.rotation.set(
        ((moveTarget.rotXDeg || 0) * Math.PI) / 180,
        ((moveTarget.rotYDeg || 0) * Math.PI) / 180,
        ((moveTarget.rotZDeg || 0) * Math.PI) / 180
      );
      ctx.transformControls.attach(ctx.gizmoTarget);
    } else {
      activeSolidRef.current = { id: "", topZ: 0 };
      ctx.transformControls.detach();
    }
    needsRenderRef.current = true;
  }, [step, designMode, isSketchingIn3d, activeSolidId, solidModels, job.zZero, job.thicknessMm, fusionDialog]);

  const sculptingNow = useRef(false);
  const flattenTargetRef = useRef(0.5);
  const raycasterRef = useRef(new THREE.Raycaster());

  const raycastSculpt = (clientX: number, clientY: number, applyStroke: boolean, isStart: boolean) => {
    const ctx = sceneObjectsRef.current;
    const el = mountRef.current;
    if (!ctx || !el || !ctx.reliefMesh) return;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycasterRef.current.setFromCamera(ndc, ctx.camera);
    const hits = raycasterRef.current.intersectObject(ctx.reliefMesh, false);
    if (hits.length === 0) {
      if (ctx.brushRing) ctx.brushRing.visible = false;
      return;
    }
    const pt = hits[0].point;
    if (ctx.brushRing) {
      ctx.brushRing.visible = true;
      ctx.brushRing.position.set(pt.x, pt.y, pt.z + 0.25);
      ctx.brushRing.scale.set(sculptRadiusMm, sculptRadiusMm, 1);
    }
    if (applyStroke) {
      if (isStart) {
        pushUndoSnapshot();
        const px = Math.min(gridW - 1, Math.max(0, Math.round(((pt.x + job.widthMm * 0.5) / job.widthMm) * (gridW - 1))));
        const py = Math.min(gridH - 1, Math.max(0, Math.round((0.5 - pt.y / job.depthMm) * (gridH - 1))));
        flattenTargetRef.current = reliefHeights[py * gridW + px] ?? 0.5;
      }
      setSculptDelta((prev) =>
        apply3dSculptBrush(prev, reliefHeights, gridW, gridH, job.widthMm, job.depthMm, pt.x, pt.y, {
          kind: sculptBrush,
          falloff: sculptFalloff,
          radiusMm: sculptRadiusMm,
          strength: sculptStrength,
          flattenTargetNorm: flattenTargetRef.current,
        })
      );
    }
  };

  // 1. Initialize persistent Three.js scene ONCE
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(activeTheme.viewportBg);

    const initW = el.clientWidth || 800;
    const initH = el.clientHeight || 600;
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 8000);
    camera.position.set(180, -210, 175);
    camera.up.set(0, 0, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(initW, initH);
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.zoomSpeed = invertZoom ? -1.0 : 1.0;
    controls.addEventListener("change", () => {
      needsRenderRef.current = true;
    });

    // Raking 3-point studio lighting so relief micro-details show crisp highlights
    const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.85);
    keyLight.position.set(280, -220, 130);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x9ec5ff, 0.4);
    fillLight.position.set(-240, 180, 100);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
    rimLight.position.set(0, 260, 70);
    scene.add(rimLight);

    scene.add(new THREE.AmbientLight(0x3a4352, 0.35));

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    const toolCone = new THREE.Mesh(
      new THREE.ConeGeometry(3, 18, 20),
      new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.45, roughness: 0.3 })
    );
    toolCone.rotation.x = -Math.PI / 2;
    toolCone.visible = false;
    scene.add(toolCone);

    const brushRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    brushRing.visible = false;
    scene.add(brushRing);

    const gizmoTarget = new THREE.Object3D();
    scene.add(gizmoTarget);
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.75);
    transformControls.addEventListener("change", () => {
      needsRenderRef.current = true;
    });
    transformControls.addEventListener("dragging-changed", (ev) => {
      controls.enabled = !ev.value;
      if (!ev.value) {
        const { id, topZ } = activeSolidRef.current;
        const dlg = fusionDialogRef.current;
        if (dlg?.kind === "moveCopy" && dlg.origSolid && dlg.draftSolid) {
          const orig = dlg.origSolid;
          const nx = Math.round(gizmoTarget.position.x * 2) / 2;
          const ny = Math.round(gizmoTarget.position.y * 2) / 2;
          const nz = Math.round((gizmoTarget.position.z - topZ) * 2) / 2;
          const nrx = Math.round(((gizmoTarget.rotation.x * 180) / Math.PI) / 5) * 5;
          const nry = Math.round(((gizmoTarget.rotation.y * 180) / Math.PI) / 5) * 5;
          const nrz = Math.round(((gizmoTarget.rotation.z * 180) / Math.PI) / 5) * 5;
          setFusionDialog({
            ...dlg,
            moveDx: Number((nx - orig.xMm).toFixed(2)),
            moveDy: Number((ny - orig.yMm).toFixed(2)),
            moveDz: Number((nz - orig.zMm).toFixed(2)),
            moveRx: Number((nrx - orig.rotXDeg).toFixed(1)),
            moveRy: Number((nry - orig.rotYDeg).toFixed(1)),
            moveRz: Number((nrz - orig.rotZDeg).toFixed(1)),
            draftSolid: {
              ...dlg.draftSolid,
              xMm: nx,
              yMm: ny,
              zMm: nz,
              rotXDeg: nrx,
              rotYDeg: nry,
              rotZDeg: nrz,
            },
          });
        } else if (id) {
          const nx = Math.round(gizmoTarget.position.x * 2) / 2;
          const ny = Math.round(gizmoTarget.position.y * 2) / 2;
          const nz = Math.round((gizmoTarget.position.z - topZ) * 2) / 2;
          setSolidModels((ms) =>
            ms.map((m) =>
              m.id === id
                ? {
                    ...m,
                    xMm: nx,
                    yMm: ny,
                    zMm: snap3dToFloorRef.current ? -job.thicknessMm + m.heightMm * 0.5 : nz,
                  }
                : m
            )
          );
        }
      }
    });
    scene.add(transformControls.getHelper());

    sceneObjectsRef.current = { scene, camera, controls, dynamicGroup, overlayGroup, toolCone, brushRing, transformControls, gizmoTarget };

    const onResize = () => {
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      needsRenderRef.current = true;
    };
    window.addEventListener("resize", onResize);
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(el);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const camMoved = controls.update();
      if (camMoved || needsRenderRef.current) {
        needsRenderRef.current = false;
        renderer.render(scene, camera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      window.removeEventListener("resize", onResize);
      transformControls.disconnect();
      transformControls.getHelper().traverse((child: any) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m: any) => m.dispose());
          else child.material.dispose();
        }
      });
      controls.dispose();
      renderer.dispose();
      sceneObjectsRef.current = null;
    };
  }, []);

  const isSimulatingView = step === "simulate";
  const clipPlanesRef = useRef<THREE.Plane[]>([]);

  // Update simulation cross-section clipping planes in-place (0 ms, no mesh rebuild!)
  useEffect(() => {
    const planes = clipPlanesRef.current;
    planes.length = 0;
    if (isSimulatingView && simSliceAxis === "x") {
      const cutX = ((simSlicePct / 100) - 0.5) * job.widthMm;
      planes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), cutX));
    } else if (isSimulatingView && simSliceAxis === "y") {
      const cutY = ((simSlicePct / 100) - 0.5) * job.depthMm;
      planes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), cutY));
    } else if (isModel3dView && sectionAnalysis.enabled) {
      const sign = sectionAnalysis.flipped ? 1 : -1;
      const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
      if (sectionAnalysis.axis === "x") {
        planes.push(new THREE.Plane(new THREE.Vector3(sign, 0, 0), -sign * sectionAnalysis.offsetMm));
      } else if (sectionAnalysis.axis === "y") {
        planes.push(new THREE.Plane(new THREE.Vector3(0, sign, 0), -sign * sectionAnalysis.offsetMm));
      } else {
        planes.push(new THREE.Plane(new THREE.Vector3(0, 0, sign), -sign * (topZ + sectionAnalysis.offsetMm)));
      }
    }
    const ctx = sceneObjectsRef.current;
    if (ctx) {
      for (const child of ctx.dynamicGroup.children) {
        const mesh = child as THREE.Mesh;
        if (mesh.material && !Array.isArray(mesh.material)) {
          mesh.material.clippingPlanes = planes.length > 0 ? planes : null;
          mesh.material.needsUpdate = true;
        }
      }
      needsRenderRef.current = true;
    }
  }, [isSimulatingView, isModel3dView, simSliceAxis, simSlicePct, sectionAnalysis, job.widthMm, job.depthMm, job.zZero, job.thicknessMm]);

  // 2. Update 3D mesh (Relief Design OR Carved Dexel Stock) + Toolpaths in-place
  useEffect(() => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    const { dynamicGroup } = ctx;

    while (dynamicGroup.children.length > 0) {
      const child = dynamicGroup.children[0] as THREE.Mesh;
      dynamicGroup.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
    }

    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    const bottomZ = job.zZero === "top" ? -job.thicknessMm : 0;

    // When in 3D Solid Modeling mode on the Design tab, render the true full-solid CSG mesh directly
    if (step === "layout" && designMode === "model3d") {
      pickableSolidsRef.current = [];
      pickableSketchesRef.current = [];
      const visSolids = effectiveSolidModels.filter((m) => m.visible && !m.suppressed);
      const hasBooleans = visSolids.some((m, idx) => idx > 0 && m.boolOp !== "union");
      const hasMultiColors = new Set(visSolids.map((m) => m.colorHex || "")).size > 1;

      if (!hasBooleans && hasMultiColors && shading !== "wireframe") {
        // True Per-Body Multi-Material Rendering when bodies have distinct Appearances!
        const previewMat = PREVIEW_MATERIALS.find((m) => m.id === previewMatId) ?? PREVIEW_MATERIALS[0];
        for (const m of visSolids) {
          const g = buildPrimitiveGeometry(m, resolvedVectorShapes, visSolids);
          const mat = new THREE.MeshStandardMaterial({
            color: shading === "clay" ? 0xc2c8d2 : m.colorHex || previewMat.color,
            roughness: shading === "material" ? previewMat.roughness : 0.36,
            metalness: shading === "material" ? previewMat.metalness : 0.08,
            side: THREE.DoubleSide,
            clippingPlanes: clipPlanesRef.current.length > 0 ? clipPlanesRef.current : undefined,
          });
          const mesh = new THREE.Mesh(g, mat);
          mesh.position.set(0, 0, topZ);
          mesh.userData = { solidId: m.id };
          dynamicGroup.add(mesh);
          pickableSolidsRef.current.push(mesh);
          if (showVisibleEdges) {
            const creaseLines = new THREE.LineSegments(
              new THREE.EdgesGeometry(g, 28),
              new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.55 })
            );
            creaseLines.position.set(0, 0, topZ);
            dynamicGroup.add(creaseLines);
          }
          if (m.id === activeSolidId) {
            ctx.reliefGeo = g;
            ctx.reliefMesh = mesh;
          }
        }
      } else if (solidCsgGeo) {
        const previewMat = PREVIEW_MATERIALS.find((m) => m.id === previewMatId) ?? PREVIEW_MATERIALS[0];
        if (shading === "wireframe") {
          const coreMat = new THREE.MeshBasicMaterial({
            color: 0x0b1220,
            transparent: true,
            opacity: 0.35,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
            side: THREE.DoubleSide,
          });
          const solidMesh = new THREE.Mesh(solidCsgGeo.clone(), coreMat);
          solidMesh.position.set(0, 0, topZ);
          ctx.reliefGeo = solidMesh.geometry;
          ctx.reliefMesh = solidMesh;
          dynamicGroup.add(solidMesh);

          const wireMat = new THREE.MeshBasicMaterial({
            color: activeTheme.accentSecondary,
            wireframe: true,
            transparent: true,
            opacity: 0.35,
          });
          const wireMesh = new THREE.Mesh(solidCsgGeo.clone(), wireMat);
          wireMesh.position.set(0, 0, topZ);
          dynamicGroup.add(wireMesh);

          const edgeGeo = new THREE.EdgesGeometry(solidCsgGeo, 45);
          const edgeMat = new THREE.LineBasicMaterial({ color: activeTheme.accentSecondary });
          const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
          edgeLines.position.set(0, 0, topZ);
          dynamicGroup.add(edgeLines);
        } else {
          const baseSolidColor =
            (effectiveSolidModels.find((m) => m.id === activeSolidId) ?? effectiveSolidModels[0])?.colorHex;
          const mat = new THREE.MeshStandardMaterial({
            color: shading === "clay" ? 0xc2c8d2 : baseSolidColor ? baseSolidColor : previewMat.color,
            roughness: shading === "material" ? previewMat.roughness : 0.36,
            metalness: shading === "material" ? previewMat.metalness : 0.08,
            side: THREE.DoubleSide,
            clippingPlanes: clipPlanesRef.current.length > 0 ? clipPlanesRef.current : undefined,
          });
          const solidMesh = new THREE.Mesh(solidCsgGeo.clone(), mat);
          solidMesh.position.set(0, 0, topZ);
          ctx.reliefGeo = solidMesh.geometry;
          ctx.reliefMesh = solidMesh;
          dynamicGroup.add(solidMesh);
          if (showVisibleEdges) {
            const creaseLines = new THREE.LineSegments(
              new THREE.EdgesGeometry(solidCsgGeo, 28),
              new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.55 })
            );
            creaseLines.position.set(0, 0, topZ);
            dynamicGroup.add(creaseLines);
          }
        }
        // Add invisible raycast hit proxies so Click-to-Select & Double-Click-to-Edit work on every body!
        for (const m of visSolids) {
          const hg = buildPrimitiveGeometry(m, resolvedVectorShapes, visSolids);
          const hm = new THREE.MeshBasicMaterial({ visible: false });
          const hitMesh = new THREE.Mesh(hg, hm);
          hitMesh.position.set(0, 0, topZ);
          hitMesh.userData = { solidId: m.id };
          dynamicGroup.add(hitMesh);
          pickableSolidsRef.current.push(hitMesh);
        }
      }
      const previewTarget = fusionDialog?.draftSolid
        ? resolveSolidNode(fusionDialog.draftSolid, paramEnv)
        : effectiveSolidModels.find((m) => m.id === activeSolidId) ?? effectiveSolidModels[0];
      if (previewTarget && previewTarget.visible && !previewTarget.suppressed) {
        const ghostGeo = buildPrimitiveGeometry(previewTarget, resolvedVectorShapes, visSolids);
        const ghostColor =
          previewTarget.boolOp === "subtract" ? 0xf87171 : previewTarget.boolOp === "intersect" ? 0xfbbf24 : 0x38bdf8;
        const ghostMat = new THREE.MeshBasicMaterial({
          color: ghostColor,
          transparent: true,
          opacity: previewTarget.boolOp === "subtract" ? 0.28 : 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ghostMesh = new THREE.Mesh(ghostGeo, ghostMat);
        ghostMesh.position.set(0, 0, topZ);
        dynamicGroup.add(ghostMesh);

        const edgeGeo = new THREE.EdgesGeometry(ghostGeo, 45);
        const edgeMat = new THREE.LineBasicMaterial({ color: ghostColor, transparent: true, opacity: 0.85 });
        const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
        edgeLines.position.set(0, 0, topZ);
        dynamicGroup.add(edgeLines);

        // Fusion 360 Interactive Blue/Red 3D Extrude / Pull Arrow Handle (aligned to XY/+Z, XZ/+Y, or YZ/+X!)
        extrudeArrowHitRef.current = [];
        if (fusionDialog?.draftSolid && (fusionDialog.kind === "createSolid" || fusionDialog.kind === "editSolid")) {
          const isCut = previewTarget.boolOp === "subtract";
          const dir = isCut ? -1 : 1;
          const pPlane = previewTarget.sketchPlane ?? "XY";
          const shaftColor = isCut ? 0xef4444 : 0x0696d7;
          const coneColor = isCut ? 0xf87171 : 0x38bdf8;
          const arrowShaft = new THREE.Mesh(
            new THREE.CylinderGeometry(1.1, 1.1, 14, 16),
            new THREE.MeshBasicMaterial({ color: shaftColor })
          );
          const arrowCone = new THREE.Mesh(
            new THREE.ConeGeometry(3.4, 8, 20),
            new THREE.MeshBasicMaterial({ color: coneColor })
          );
          const hitCyl = new THREE.Mesh(
            new THREE.CylinderGeometry(6.5, 6.5, 24, 12),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          if (pPlane === "XZ") {
            // Horizontal extrusion along Y!
            const tipBaseY = previewTarget.yMm + dir * (previewTarget.heightMm * 0.5);
            arrowShaft.position.set(previewTarget.xMm, tipBaseY + dir * 7, topZ + previewTarget.zMm);
            arrowCone.rotation.z = isCut ? Math.PI : 0;
            arrowCone.position.set(previewTarget.xMm, tipBaseY + dir * 16, topZ + previewTarget.zMm);
            hitCyl.position.set(previewTarget.xMm, tipBaseY + dir * 11, topZ + previewTarget.zMm);
          } else if (pPlane === "YZ") {
            // Horizontal extrusion along X!
            const tipBaseX = previewTarget.xMm + dir * (previewTarget.heightMm * 0.5);
            arrowShaft.rotation.z = Math.PI / 2;
            arrowShaft.position.set(tipBaseX + dir * 7, previewTarget.yMm, topZ + previewTarget.zMm);
            arrowCone.rotation.z = isCut ? Math.PI / 2 : -Math.PI / 2;
            arrowCone.position.set(tipBaseX + dir * 16, previewTarget.yMm, topZ + previewTarget.zMm);
            hitCyl.rotation.z = Math.PI / 2;
            hitCyl.position.set(tipBaseX + dir * 11, previewTarget.yMm, topZ + previewTarget.zMm);
          } else {
            // Vertical extrusion along Z (XY plane)
            const tipBaseZ = topZ + previewTarget.zMm + dir * (previewTarget.heightMm * 0.5);
            arrowShaft.rotation.x = Math.PI / 2;
            arrowShaft.position.set(previewTarget.xMm, previewTarget.yMm, tipBaseZ + dir * 7);
            arrowCone.rotation.x = isCut ? -Math.PI / 2 : Math.PI / 2;
            arrowCone.position.set(previewTarget.xMm, previewTarget.yMm, tipBaseZ + dir * 16);
            hitCyl.rotation.x = Math.PI / 2;
            hitCyl.position.set(previewTarget.xMm, previewTarget.yMm, tipBaseZ + dir * 11);
          }
          arrowShaft.userData = { isExtrudeArrow: true, baseColor: shaftColor };
          arrowCone.userData = { isExtrudeArrow: true, baseColor: coneColor };
          hitCyl.userData = { isExtrudeArrow: true };
          dynamicGroup.add(arrowShaft, arrowCone, hitCyl);
          extrudeArrowHitRef.current.push(hitCyl, arrowShaft, arrowCone);
        }
      } else {
        extrudeArrowHitRef.current = [];
      }

      // Translucent CNC Stock & Clearance Envelope Overlay
      if (showStockOverlay) {
        const sGeo = new THREE.BoxGeometry(job.widthMm, job.depthMm, job.thicknessMm);
        const sMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const sMesh = new THREE.Mesh(sGeo, sMat);
        sMesh.position.set(0, 0, (topZ + bottomZ) * 0.5);
        dynamicGroup.add(sMesh);
        const sEdges = new THREE.LineSegments(
          new THREE.EdgesGeometry(sGeo),
          new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.65 })
        );
        sEdges.position.set(0, 0, (topZ + bottomZ) * 0.5);
        dynamicGroup.add(sEdges);
      }

      // Helper: map 2D sketch (u, v) onto its exact 3D plane (XY, XZ Front, or YZ Right)
      const sketchPtTo3d = (u: number, v: number, plane: SketchPlaneAxis, off: number, nudge: number) =>
        plane === "XZ"
          ? new THREE.Vector3(u, off + nudge, topZ + v)
          : plane === "YZ"
          ? new THREE.Vector3(off + nudge, u, topZ + v)
          : new THREE.Vector3(u, v, topZ + off + nudge);

      // Render visible 2D sketch outlines + decomposed non-overlapping Fusion planar regions (XY, XZ, & YZ!)
      for (let idx = 0; idx < resolvedVectorShapes.length; idx++) {
        const vs = resolvedVectorShapes[idx];
        if (!vs.visible) continue;
        const pts2d = shapeToPolylineMm(vs);
        if (pts2d.length < 2) continue;
        const pAxis: SketchPlaneAxis = vs.sketchPlane ?? "XY";
        const pOff = vs.sketchZMm ?? 0;
        const pts3d = pts2d.map(([u, v]) => sketchPtTo3d(u, v, pAxis, pOff, 0.38));
        const skGeo = new THREE.BufferGeometry().setFromPoints(pts3d);
        const isSel = vs.id === activeVectorId;
        const skMat = new THREE.LineBasicMaterial({
          color: vs.construction ? 0xf59e0b : isSel ? 0x38bdf8 : pAxis === "XZ" ? 0x06b6d4 : pAxis === "YZ" ? 0xec4899 : 0x60a5fa,
          transparent: true,
          opacity: isSel ? 1.0 : 0.88,
        });
        const closed = isClosedSketchShape(vs);
        const skObj = closed ? new THREE.LineLoop(skGeo, skMat) : new THREE.Line(skGeo, skMat);
        skObj.renderOrder = 32 + idx;
        skObj.userData = { sketchId: vs.id, sketchName: vs.name, sketchArea: 1e9 };
        dynamicGroup.add(skObj);
        pickableSketchesRef.current.push(skObj);
      }

      // Render every decomposed SketchRegion as its own crisp, non-overlapping clickable & extrudable 3D profile face!
      for (let idx = 0; idx < resolvedSketchRegions.length; idx++) {
        const reg = resolvedSketchRegions[idx];
        if (reg.outer.length < 3) continue;
        const pAxis: SketchPlaneAxis = reg.sketchPlane ?? "XY";
        const zStagger = idx * 0.015;
        const isSel = reg.id === activeVectorId || selectedRegionIds.includes(reg.id);
        try {
          const shape2d = new THREE.Shape();
          shape2d.moveTo(reg.outer[0][0], reg.outer[0][1]);
          for (let pi = 1; pi < reg.outer.length; pi++) {
            shape2d.lineTo(reg.outer[pi][0], reg.outer[pi][1]);
          }
          shape2d.closePath();

          for (const hLoop of reg.holes) {
            if (hLoop.length < 3) continue;
            const hole = new THREE.Path();
            hole.moveTo(hLoop[0][0], hLoop[0][1]);
            for (let pi = 1; pi < hLoop.length; pi++) {
              hole.lineTo(hLoop[pi][0], hLoop[pi][1]);
            }
            hole.closePath();
            shape2d.holes.push(hole);
          }

          const fillGeo = new THREE.ShapeGeometry(shape2d);
          const fillMat = new THREE.MeshBasicMaterial({
            color: isSel ? 0x0696d7 : pAxis === "XZ" ? 0x06b6d4 : pAxis === "YZ" ? 0xec4899 : 0x38bdf8,
            transparent: true,
            opacity: isSel ? 0.38 : 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          const fillMesh = new THREE.Mesh(fillGeo, fillMat);
          if (pAxis === "XZ") {
            fillMesh.rotation.set(Math.PI / 2, 0, 0);
            fillMesh.position.set(0, reg.sketchZMm + 0.15 + zStagger, topZ);
          } else if (pAxis === "YZ") {
            fillMesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
            fillMesh.position.set(reg.sketchZMm + 0.15 + zStagger, 0, topZ);
          } else {
            fillMesh.position.set(0, 0, topZ + reg.sketchZMm + 0.30 + zStagger);
          }
          fillMesh.renderOrder = 20 + idx;
          fillMesh.userData = {
            sketchId: reg.id,
            sketchName: reg.name,
            isSketchFill: true,
            sketchArea: reg.area,
            baseOpacity: isSel ? 0.38 : 0.16,
          };
          dynamicGroup.add(fillMesh);
          pickableSketchesRef.current.push(fillMesh);

          // Highlight selected derived intersection/split region perimeter in bright sky blue!
          if (isSel && reg.isDerivedRegion) {
            const borderPts = reg.outer.map(([u, v]) => sketchPtTo3d(u, v, pAxis, reg.sketchZMm, 0.42 + zStagger));
            const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
            const borderLoop = new THREE.LineLoop(
              borderGeo,
              new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 1.0 })
            );
            borderLoop.renderOrder = 40 + idx;
            dynamicGroup.add(borderLoop);
          }
        } catch {
          // ignore self-intersecting fallback
        }
      }

      // Render Fusion Origin Planes (XY / XZ / YZ) with DISTINCT high-contrast colors so every plane is unmistakable!
      pickablePlanesRef.current = [];
      const pickingSketchPlane = fusionDialog?.kind === "sketchPlane";
      if (originVis.master || pickingSketchPlane) {
        const pSize = Math.min(job.widthMm, job.depthMm) * (pickingSketchPlane ? 0.54 : 0.45);
        const makePlane = (
          rx: number,
          ry: number,
          zOff: number,
          color: number,
          label: string,
          sketchZ: number,
          sizeScale = 1.0,
          planeAxis: SketchPlaneAxis = "XY"
        ) => {
          const pg = new THREE.PlaneGeometry(pSize * sizeScale, pSize * sizeScale);
          const pm = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: pickingSketchPlane ? 0.28 : 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const meshP = new THREE.Mesh(pg, pm);
          meshP.rotation.set(rx, ry, 0);
          meshP.position.set(0, 0, topZ + zOff);
          const pe = new THREE.LineSegments(
            new THREE.EdgesGeometry(pg),
            new THREE.LineBasicMaterial({ color, transparent: true, opacity: pickingSketchPlane ? 0.95 : 0.72 })
          );
          pe.rotation.set(rx, ry, 0);
          pe.position.set(0, 0, topZ + zOff);
          meshP.userData = {
            isPickableSketchPlane: pickingSketchPlane,
            sketchPlaneZ: sketchZ,
            sketchPlaneAxis: planeAxis,
            sketchPlaneLabel: label,
            baseColor: color,
            baseOpacity: pickingSketchPlane ? 0.28 : 0.16,
            edgeLine: pe,
          };
          dynamicGroup.add(meshP);
          if (pickingSketchPlane) pickablePlanesRef.current.push(meshP);
          dynamicGroup.add(pe);
        };
        if (originVis.xy || pickingSketchPlane) {
          // Gold / Amber — Top of Stock (Z = 0)
          makePlane(0, 0, 0, 0xf59e0b, "XY Top of Stock (Z = 0.0 mm)", 0, 1.0, "XY");
        }
        if (pickingSketchPlane) {
          // Violet / Purple — Midplane (Z = -thickness/2)
          makePlane(
            0,
            0,
            -job.thicknessMm * 0.5,
            0xa855f7,
            `XY Midplane (Z = ${(-job.thicknessMm * 0.5).toFixed(1)} mm)`,
            Number((-job.thicknessMm * 0.5).toFixed(2)),
            0.92,
            "XY"
          );
          // Coral / Rose Red — Stock Floor (Z = -thickness)
          makePlane(
            0,
            0,
            -job.thicknessMm,
            0xf43f5e,
            `XY Stock Floor (Z = ${(-job.thicknessMm).toFixed(1)} mm)`,
            -job.thicknessMm,
            1.0,
            "XY"
          );
        }
        if (originVis.xz || pickingSketchPlane) {
          // Cyan / Sky Blue — XZ Front Vertical Plane (Y = 0)
          makePlane(Math.PI / 2, 0, 0, 0x06b6d4, "XZ Front Vertical Plane (Y = 0.0 mm)", 0, 0.96, "XZ");
        }
        if (originVis.yz || pickingSketchPlane) {
          // Magenta / Pink — YZ Right Vertical Plane (X = 0)
          makePlane(0, Math.PI / 2, 0, 0xec4899, "YZ Right Vertical Plane (X = 0.0 mm)", 0, 0.96, "YZ");
        }
        // Make EVERY visible solid body's top face clickable in 3D with distinct Emerald/Teal/Lime colors!
        if (pickingSketchPlane) {
          const bodyFacePalette = [0x22c55e, 0x14b8a6, 0x84cc16, 0x10b981];
          let bodyIdx = 0;
          for (const body of effectiveSolidModels) {
            if (!body.visible || body.suppressed || body.boolOp === "subtract") continue;
            const faceCol = bodyFacePalette[bodyIdx++ % bodyFacePalette.length];
            const faceZ = Number((body.zMm + body.heightMm * 0.5).toFixed(2));
            const fg = new THREE.PlaneGeometry(body.widthMm, body.depthMm);
            const fm = new THREE.MeshBasicMaterial({
              color: faceCol,
              transparent: true,
              opacity: 0.34,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const fMesh = new THREE.Mesh(fg, fm);
            fMesh.position.set(body.xMm, body.yMm, topZ + faceZ + 0.25);
            const fe = new THREE.LineSegments(
              new THREE.EdgesGeometry(fg),
              new THREE.LineBasicMaterial({ color: faceCol, transparent: true, opacity: 0.95 })
            );
            fe.position.set(body.xMm, body.yMm, topZ + faceZ + 0.26);
            fMesh.userData = {
              isPickableSketchPlane: true,
              sketchPlaneZ: faceZ,
              sketchPlaneLabel: `${body.name} Top Face (Z = ${faceZ} mm)`,
              baseColor: faceCol,
              baseOpacity: 0.34,
              edgeLine: fe,
            };
            dynamicGroup.add(fMesh);
            pickablePlanesRef.current.push(fMesh);
            dynamicGroup.add(fe);
          }
        }
      }

      // Render user Construction Offset Planes with distinct Electric Orange / Indigo / Yellow hues!
      const cpPalette = [0xfb923c, 0x38bdf8, 0xe879f9, 0xfacc15];
      for (let cpi = 0; cpi < constructionPlanes.length; cpi++) {
        const cp = constructionPlanes[cpi];
        if (!cp.visible && !pickingSketchPlane) continue;
        const cpCol = cpPalette[cpi % cpPalette.length];
        const cpW = cp.axis === "YZ" ? job.depthMm * 0.85 : job.widthMm * 0.85;
        const cpH = cp.axis === "XY" ? job.depthMm * 0.85 : Math.max(40, job.thicknessMm * 3);
        const pg = new THREE.PlaneGeometry(cpW, cpH);
        const pm = new THREE.MeshBasicMaterial({
          color: cpCol,
          transparent: true,
          opacity: pickingSketchPlane ? 0.26 : 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const meshP = new THREE.Mesh(pg, pm);
        const pe = new THREE.LineSegments(
          new THREE.EdgesGeometry(pg),
          new THREE.LineBasicMaterial({ color: cpCol, transparent: true, opacity: pickingSketchPlane ? 0.9 : 0.7 })
        );
        if (cp.axis === "XZ") {
          meshP.rotation.set(Math.PI / 2, 0, 0);
          meshP.position.set(0, cp.offsetMm, topZ);
          pe.rotation.set(Math.PI / 2, 0, 0);
          pe.position.set(0, cp.offsetMm, topZ);
        } else if (cp.axis === "YZ") {
          meshP.rotation.set(Math.PI / 2, 0, Math.PI / 2);
          meshP.position.set(cp.offsetMm, 0, topZ);
          pe.rotation.set(Math.PI / 2, 0, Math.PI / 2);
          pe.position.set(cp.offsetMm, 0, topZ);
        } else {
          meshP.position.set(0, 0, topZ + cp.offsetMm);
          pe.position.set(0, 0, topZ + cp.offsetMm);
        }
        const axisLbl = cp.axis === "XZ" ? "Y" : cp.axis === "YZ" ? "X" : "Z";
        meshP.userData = {
          isPickableSketchPlane: pickingSketchPlane,
          sketchPlaneZ: cp.offsetMm,
          sketchPlaneAxis: cp.axis,
          sketchPlaneLabel: `${cp.name} (${cp.axis} · ${axisLbl} = ${cp.offsetMm.toFixed(1)} mm)`,
          baseColor: cpCol,
          baseOpacity: pickingSketchPlane ? 0.26 : 0.1,
          edgeLine: pe,
        };
        dynamicGroup.add(meshP);
        if (pickingSketchPlane) pickablePlanesRef.current.push(meshP);
        dynamicGroup.add(pe);
      }

      // Render 2-Point 3D Measure Tool Pins & Connecting Line
      if (fusionDialog?.kind === "measure" && measurePoints.length > 0) {
        for (let mi = 0; mi < measurePoints.length; mi++) {
          const [mx, my, mz] = measurePoints[mi];
          const pin = new THREE.Mesh(
            new THREE.SphereGeometry(2.1, 16, 16),
            new THREE.MeshBasicMaterial({ color: mi === 0 ? 0xfbbf24 : 0x4ade80, depthTest: false })
          );
          pin.position.set(mx, my, topZ + mz);
          pin.renderOrder = 999;
          dynamicGroup.add(pin);
        }
        if (measurePoints.length >= 2) {
          const [a, b] = measurePoints;
          const mGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(a[0], a[1], topZ + a[2]),
            new THREE.Vector3(b[0], b[1], topZ + b[2]),
          ]);
          const mLine = new THREE.Line(
            mGeo,
            new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false })
          );
          mLine.renderOrder = 998;
          dynamicGroup.add(mLine);
        }
      }

      needsRenderRef.current = true;
      return;
    }

    const activeCarved = liveCarvedStock ?? carvedStock;
    const useCarved = (viewportSource === "carved" || step === "simulate") && activeCarved !== null;
    const mw = useCarved ? activeCarved.w : viewGridW;
    const mh = useCarved ? activeCarved.h : viewGridH;

    const tiltSlope = Math.tan(((reliefSettings.tiltDeg || 0) * Math.PI) / 180);
    const reliefFloorZ = Math.max(
      bottomZ,
      Math.min(topZ, topZ + reliefSettings.baseHeightMm - effectiveMaxZMm)
    );
    const activeBaseMask = useCarved ? undefined : baseMask;
    // When Base Removal is active, close the isolated 3D relief at its carved relief floor (not down to bottomZ),
    // so removing the flat background doesn't extrude a full-stock-height pedestal underneath the relief.
    const meshBottomZ = activeBaseMask ? reliefFloorZ : bottomZ;
    const getZ = (i: number) => {
      if (useCarved) {
        const col = i % mw;
        const row = (i - col) / mw;
        const dexelIdx = (mh - 1 - row) * mw + col;
        return Math.max(bottomZ, Math.min(topZ, activeCarved.heights[dexelIdx] ?? topZ));
      }
      const normH = reliefHeights[i] ?? 0;
      const col = i % mw;
      const xMm = ((col / Math.max(1, mw - 1)) - 0.5) * job.widthMm;
      const rawZ = topZ + reliefSettings.baseHeightMm - effectiveMaxZMm + normH * effectiveMaxZMm + xMm * tiltSlope;
      return Math.max(meshBottomZ, Math.min(topZ, rawZ));
    };
    const getNormH = (i: number) => {
      if (useCarved) {
        const col = i % mw;
        const row = (i - col) / mw;
        const dexelIdx = (mh - 1 - row) * mw + col;
        const z = activeCarved.heights[dexelIdx] ?? topZ;
        return Math.max(0, Math.min(1, (z - (topZ - effectiveMaxZMm)) / Math.max(0.1, effectiveMaxZMm)));
      }
      return reliefHeights[i] ?? 0;
    };

    const previewMat = PREVIEW_MATERIALS.find((m) => m.id === previewMatId) ?? PREVIEW_MATERIALS[0];

    const heatmapColorFn =
      useCarved && step === "simulate" && simColorMode === "heatmap"
        ? (i: number): [number, number, number] => {
            const carvedZ = getZ(i);
            const col = i % mw;
            const row = (i - col) / mw;
            const rx = Math.min(gridW - 1, Math.round((col / Math.max(1, mw - 1)) * (gridW - 1)));
            const ry = Math.min(gridH - 1, Math.round((row / Math.max(1, mh - 1)) * (gridH - 1)));
            const rIdx = ry * gridW + rx;
            const normH = reliefHeights[rIdx] ?? 0;
            const xMm = ((col / Math.max(1, mw - 1)) - 0.5) * job.widthMm;
            const targetZ = Math.max(
              bottomZ,
              Math.min(topZ, topZ + reliefSettings.baseHeightMm - effectiveMaxZMm + normH * effectiveMaxZMm + xMm * tiltSlope)
            );
            const diff = carvedZ - targetZ;
            if (diff > 0.35) return [0.22, 0.52, 0.96]; // Blue = Uncut stock
            if (diff < -0.15) return [0.95, 0.24, 0.24]; // Red = Gouge / overcut
            return [0.22, 0.82, 0.42]; // Green = On target
          }
        : undefined;

    const clipPlanes = clipPlanesRef.current;

    const solidGeo = buildSolidStockGeometry(
      job.widthMm,
      job.depthMm,
      mw,
      mh,
      meshBottomZ,
      getZ,
      getNormH,
      shading,
      previewMat.color,
      activeBaseMask,
      heatmapColorFn
    );

    const reliefMat =
      shading === "wireframe"
        ? new THREE.MeshBasicMaterial({
            color: activeTheme.isLight ? 0xe2e8f0 : 0x0b1220,
            transparent: true,
            opacity: 0.45,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
            side: THREE.DoubleSide,
            clippingPlanes: clipPlanes,
          })
        : new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: shading === "material" ? previewMat.roughness : 0.36,
            metalness: shading === "material" ? previewMat.metalness : 0.08,
            side: THREE.DoubleSide,
            clippingPlanes: clipPlanes,
          });

    const mesh = new THREE.Mesh(solidGeo, reliefMat);
    ctx.reliefGeo = solidGeo;
    ctx.reliefMesh = mesh;
    dynamicGroup.add(mesh);

    if (shading === "wireframe") {
      const wireW = Math.min(mw, 72);
      const wireH = Math.max(16, Math.round((wireW * mh) / Math.max(1, mw)));
      const wireMask = activeBaseMask
        ? (() => {
            const m = new Uint8Array(wireW * wireH);
            for (let wr = 0; wr < wireH; wr++) {
              const sr = Math.min(mh - 1, Math.round((wr / Math.max(1, wireH - 1)) * (mh - 1)));
              for (let wc = 0; wc < wireW; wc++) {
                const sc = Math.min(mw - 1, Math.round((wc / Math.max(1, wireW - 1)) * (mw - 1)));
                m[wr * wireW + wc] = activeBaseMask[sr * mw + sc];
              }
            }
            return m;
          })()
        : undefined;
      const wireGeo = buildSolidStockGeometry(
        job.widthMm,
        job.depthMm,
        wireW,
        wireH,
        meshBottomZ,
        (idx) => {
          const wc = idx % wireW;
          const wr = (idx - wc) / wireW;
          const sc = Math.min(mw - 1, Math.round((wc / Math.max(1, wireW - 1)) * (mw - 1)));
          const sr = Math.min(mh - 1, Math.round((wr / Math.max(1, wireH - 1)) * (mh - 1)));
          return getZ(sr * mw + sc);
        },
        (idx) => {
          const wc = idx % wireW;
          const wr = (idx - wc) / wireW;
          const sc = Math.min(mw - 1, Math.round((wc / Math.max(1, wireW - 1)) * (mw - 1)));
          const sr = Math.min(mh - 1, Math.round((wr / Math.max(1, wireH - 1)) * (mh - 1)));
          return getNormH(sr * mw + sc);
        },
        "clay",
        previewMat.color,
        wireMask
      );
      const wireMat = new THREE.MeshBasicMaterial({
        color: activeTheme.accentSecondary,
        wireframe: true,
        transparent: true,
        opacity: 0.85,
        clippingPlanes: clipPlanes,
      });
      dynamicGroup.add(new THREE.Mesh(wireGeo, wireMat));
    }

    // Optional Semi-Transparent Target Design Overlay in Simulation
    if (useCarved && step === "simulate" && simTargetOverlay) {
      const targetBottomZ = baseMask ? reliefFloorZ : bottomZ;
      const targetGeo = buildSolidStockGeometry(
        job.widthMm,
        job.depthMm,
        gridW,
        gridH,
        targetBottomZ,
        (i) => {
          const normH = reliefHeights[i] ?? 0;
          const col = i % gridW;
          const xMm = ((col / Math.max(1, gridW - 1)) - 0.5) * job.widthMm;
          const rawZ = topZ + reliefSettings.baseHeightMm - effectiveMaxZMm + normH * effectiveMaxZMm + xMm * tiltSlope;
          return Math.max(targetBottomZ, Math.min(topZ, rawZ));
        },
        (i) => reliefHeights[i] ?? 0,
        "clay",
        0x38bdf8,
        baseMask
      );
      const targetMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: simTargetOpacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        clippingPlanes: clipPlanes,
      });
      dynamicGroup.add(new THREE.Mesh(targetGeo, targetMat));
    }

    needsRenderRef.current = true;
  }, [
    job.widthMm,
    job.depthMm,
    job.thicknessMm,
    job.zZero,
    reliefHeights,
    viewGridW,
    viewGridH,
    effectiveMaxZMm,
    reliefSettings.baseHeightMm,
    reliefSettings.tiltDeg,
    baseMask,
    shading,
    previewMatId,
    viewportSource,
    isSimulatingView,
    isModel3dView,
    carvedStock,
    liveCarvedStock,
    simColorMode,
    simTargetOverlay,
    simTargetOpacity,
    solidCsgGeo,
    isModel3dView ? effectiveSolidModels : null,
    isModel3dView ? activeSolidId : "",
    isModel3dView ? resolvedVectorShapes : null,
    isModel3dView ? resolvedSketchRegions : null,
    isModel3dView ? activeVectorId : "",
    isModel3dView ? selectedRegionIds : null,
    isModel3dView ? fusionDialog : null,
    isModel3dView ? originVis : null,
    isModel3dView ? constructionPlanes : null,
    isModel3dView ? showStockOverlay : false,
    isModel3dView ? showVisibleEdges : true,
    isModel3dView && fusionDialog?.kind === "measure" ? measurePoints : null,
  ]);

  // 2b. Static / Semi-static 3D Overlays (Stock wire, Clamps, Axes, Grid, Toolpath lines)
  // Separated so simulation playback frames never rebuild 100k+ toolpath line segments!
  useEffect(() => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    const { overlayGroup } = ctx;

    while (overlayGroup.children.length > 0) {
      const child = overlayGroup.children[0] as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      overlayGroup.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
    }

    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    const bottomZ = job.zZero === "top" ? -job.thicknessMm : 0;
    const maxDim = Math.max(job.widthMm, job.depthMm, 120);

    const boxGeo = new THREE.BoxGeometry(job.widthMm, job.depthMm, job.thicknessMm);
    const stockWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(boxGeo),
      new THREE.LineBasicMaterial({ color: 0x4b5563 })
    );
    boxGeo.dispose();
    stockWire.position.set(0, 0, (topZ + bottomZ) * 0.5);
    overlayGroup.add(stockWire);

    if (step === "simulate" && clampsEnabled && clampZones.length > 0) {
      for (const c of clampZones) {
        const cGeo = new THREE.BoxGeometry(c.wMm, c.dMm, c.hMm);
        const cMat = new THREE.MeshStandardMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.45,
          roughness: 0.4,
        });
        const cMesh = new THREE.Mesh(cGeo, cMat);
        cMesh.position.set(c.xMm, c.yMm, topZ + c.hMm * 0.5);
        overlayGroup.add(cMesh);
      }
    }

    if (showAxesAndGrid) {
      const [ox, oy] = getXyOriginOffsetMm(job);
      const axes = new THREE.AxesHelper(Math.min(40, maxDim * 0.2));
      axes.position.set(-ox, -oy, topZ);
      overlayGroup.add(axes);

      const gridColor = new THREE.Color(activeTheme.gridColor).getHex();
      const grid = new THREE.GridHelper(maxDim * 2, 24, gridColor, gridColor);
      grid.rotation.x = Math.PI / 2;
      grid.position.z = bottomZ - 0.2;
      overlayGroup.add(grid);
    }

    if (allPreviewPts.length > 1) {
      const cutPos: number[] = [];
      const rapidPos: number[] = [];
      for (let i = 1; i < allPreviewPts.length; i++) {
        const a = allPreviewPts[i - 1];
        const b = allPreviewPts[i];
        const target = b.rapid ? rapidPos : cutPos;
        target.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      if (showCutLines && cutPos.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(cutPos, 3));
        overlayGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x38bdf8 })));
      }
      if (showRapidLines && rapidPos.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(rapidPos, 3));
        overlayGroup.add(
          new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45 }))
        );
      }
    }
    needsRenderRef.current = true;
  }, [job, allPreviewPts, showCutLines, showRapidLines, isSimulatingView, clampsEnabled, clampZones, showAxesAndGrid, activeTheme]);

  useEffect(() => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    if (allTaggedPts.length === 0 || !showSimTool) {
      ctx.toolCone.visible = false;
      needsRenderRef.current = true;
      return;
    }
    ctx.toolCone.visible = true;
    const idx = Math.min(allTaggedPts.length - 1, Math.floor((simProgress / 100) * (allTaggedPts.length - 1)));
    const p = allTaggedPts[idx];
    const rScale = Math.max(0.35, p.toolDiamMm / 6.0);
    ctx.toolCone.scale.set(rScale, 1, rScale);
    ctx.toolCone.position.set(p.x, p.y, p.z + 9);
    needsRenderRef.current = true;
  }, [allTaggedPts, simProgress, showSimTool]);

  useEffect(() => {
    if (simPlaying && simProgress >= 100) {
      setSimPlaying(false);
    }
  }, [simPlaying, simProgress]);

  useEffect(() => {
    if (!simPlaying || allPreviewPts.length === 0) return;
    const id = setInterval(() => {
      setSimProgress((p) => (p >= 100 ? 100 : Math.min(100, p + 0.9 * simSpeed)));
    }, 80);
    return () => clearInterval(id);
  }, [simPlaying, allPreviewPts.length, simSpeed]);

  const handleExportMesh = async (format: "stl" | "3mf") => {
    const geom = sceneObjectsRef.current?.reliefGeo;
    if (!geom) return;
    if (format === "stl") {
      const buf = geometryToBinaryStl(geom);
      const bytes = Array.from(new Uint8Array(buf));
      try {
        await invoke<string | null>("save_file_dialog_ipc", {
          defaultName: `${job.name}_3d_model.stl`,
          filterName: "STL 3D Mesh (*.stl)",
          extension: "stl",
          bytes,
        });
      } catch {
        const blob = new Blob([buf], { type: "application/octet-stream" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${job.name}_3d_model.stl`;
        a.click();
      }
    } else {
      const buf = geometryTo3mf(geom);
      const bytes = Array.from(buf);
      try {
        await invoke<string | null>("save_file_dialog_ipc", {
          defaultName: `${job.name}_3d_model.3mf`,
          filterName: "3MF Model (*.3mf)",
          extension: "3mf",
          bytes,
        });
      } catch {
        const blob = new Blob([buf.buffer as ArrayBuffer], { type: "application/vnd.ms-package.3dmanufacturing-3dmodel+xml" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${job.name}_3d_model.3mf`;
        a.click();
      }
    }
  };

  const setCameraPreset = (preset: "iso" | "top" | "bottom" | "front" | "back" | "left" | "side") => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    if (cameraAnimRafRef.current) {
      cancelAnimationFrame(cameraAnimRafRef.current);
      cameraAnimRafRef.current = 0;
    }
    const maxDim = Math.max(job.widthMm, job.depthMm, 100);
    const tz = job.zZero === "top" ? -job.thicknessMm * 0.25 : job.thicknessMm * 0.5;
    const endTarget = new THREE.Vector3(0, 0, tz);
    const endPos =
      preset === "iso"
        ? new THREE.Vector3(maxDim * 0.9, -maxDim * 1.05, maxDim * 0.85)
        : preset === "top"
        ? new THREE.Vector3(0, -0.01, maxDim * 1.55)
        : preset === "bottom"
        ? new THREE.Vector3(0, 0.01, -maxDim * 1.55)
        : preset === "front"
        ? new THREE.Vector3(0, -maxDim * 1.55, tz + maxDim * 0.12)
        : preset === "back"
        ? new THREE.Vector3(0, maxDim * 1.55, tz + maxDim * 0.12)
        : preset === "left"
        ? new THREE.Vector3(-maxDim * 1.55, 0, tz + maxDim * 0.12)
        : new THREE.Vector3(maxDim * 1.55, 0, tz + maxDim * 0.12);

    const startPos = ctx.camera.position.clone();
    const startTarget = ctx.controls.target.clone();
    const startTime = performance.now();
    const durationMs = 240;

    const animateStep = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Cubic ease-out like Autodesk Fusion ViewCube transitions
      const ease = 1 - Math.pow(1 - t, 3);
      ctx.camera.position.lerpVectors(startPos, endPos, ease);
      ctx.controls.target.lerpVectors(startTarget, endTarget, ease);
      ctx.controls.update();
      needsRenderRef.current = true;
      if (t < 1) {
        cameraAnimRafRef.current = requestAnimationFrame(animateStep);
      } else {
        cameraAnimRafRef.current = 0;
      }
    };
    cameraAnimRafRef.current = requestAnimationFrame(animateStep);
  };

  // True Bounding-Box Camera Fit (frames all visible 3D bodies & 2D sketches, falling back to stock when empty!)
  const fitCameraToDesign = () => {
    const ctx = sceneObjectsRef.current;
    if (!ctx) return;
    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const expand = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      if (x0 < minX) minX = x0;
      if (x1 > maxX) maxX = x1;
      if (y0 < minY) minY = y0;
      if (y1 > maxY) maxY = y1;
      if (z0 < minZ) minZ = z0;
      if (z1 > maxZ) maxZ = z1;
    };
    for (const m of effectiveSolidModels) {
      if (!m.visible || m.suppressed) continue;
      const hw = m.widthMm * (m.scaleX ?? 1) * 0.5;
      const hd = m.depthMm * (m.scaleY ?? 1) * 0.5;
      const hh = m.heightMm * (m.scaleZ ?? 1) * 0.5;
      expand(m.xMm - hw, m.xMm + hw, m.yMm - hd, m.yMm + hd, topZ + m.zMm - hh, topZ + m.zMm + hh);
    }
    for (const sk of resolvedVectorShapes) {
      if (!sk.visible) continue;
      const hw = sk.widthMm * 0.5;
      const hd = sk.heightMm * 0.5;
      const z = topZ + (sk.sketchZMm ?? 0);
      expand(sk.xMm - hw, sk.xMm + hw, sk.yMm - hd, sk.yMm + hd, z - 1, z + 1);
    }
    if (!Number.isFinite(minX)) {
      setCameraPreset("iso");
      return;
    }
    if (cameraAnimRafRef.current) {
      cancelAnimationFrame(cameraAnimRafRef.current);
      cameraAnimRafRef.current = 0;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const radius = Math.max(25, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
    const fovRad = ((ctx.camera.fov || 45) * Math.PI) / 180;
    const dist = (radius / Math.sin(fovRad * 0.5)) * 1.15;
    const endTarget = new THREE.Vector3(cx, cy, cz);
    const dir = new THREE.Vector3(0.62, -0.74, 0.58).normalize();
    const endPos = endTarget.clone().addScaledVector(dir, dist);
    const startPos = ctx.camera.position.clone();
    const startTarget = ctx.controls.target.clone();
    const startTime = performance.now();
    const animateStep = (now: number) => {
      const t = Math.min(1, (now - startTime) / 240);
      const ease = 1 - Math.pow(1 - t, 3);
      ctx.camera.position.lerpVectors(startPos, endPos, ease);
      ctx.controls.target.lerpVectors(startTarget, endTarget, ease);
      ctx.controls.update();
      needsRenderRef.current = true;
      if (t < 1) cameraAnimRafRef.current = requestAnimationFrame(animateStep);
      else cameraAnimRafRef.current = 0;
    };
    cameraAnimRafRef.current = requestAnimationFrame(animateStep);
  };

  const handleSaveProject = async () => {
    const json = serializeHcamProject({
      job,
      reliefSettings,
      layers,
      sculptDelta,
      sculptGridW: gridW,
      sculptGridH: gridH,
      operations,
      customTools,
      cutProfiles,
      customPosts,
      customOpTemplates,
      vectorShapes,
      solidModels,
      constructionPlanes,
      userParams,
      exportSettings: { dialect, gcodeExt, exportSafeZ, exportEmitM6, exportProgramName },
      workspaceState: {
        designMode,
        enablePictureMode,
        enableVectorMode,
        enable3dModelMode,
        viewportSource,
        step,
      },
    });
    const bytes = Array.from(new TextEncoder().encode(json));
    try {
      const saved = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: `${exportProgramName || job.name}.hcam`,
        filterName: "HybridCAM Project (*.hcam)",
        extension: "hcam",
        bytes,
      });
      if (saved) setLastSavedMsg(`Project saved: ${saved}`);
    } catch {
      const blob = new Blob([json], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${exportProgramName || job.name}.hcam`;
      a.click();
    }
  };

  const handleLoadProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const nextJob: JobConfig = parsed.job ?? job;
      const nextRelief: ReliefSettings = parsed.reliefSettings ?? reliefSettings;
      if (parsed.job) {
        setJob(parsed.job);
        setMachineBed({
          widthMm: parsed.job.widthMm,
          depthMm: parsed.job.depthMm,
          thicknessMm: parsed.job.thicknessMm,
        });
      }
      if (parsed.reliefSettings) setReliefSettings(parsed.reliefSettings);
      if (Array.isArray(parsed.layers) && parsed.layers.length > 0) {
        const restored = parsed.layers.map((l: PictureLayer & { source: { data: number[] } }) => ({
          ...l,
          source: { ...l.source, data: new Float32Array(l.source.data) },
        }));
        setLayers(restored);
        setActiveLayerId(restored[0].id);
      }
      // Restore 3D clay sculpting strokes across resolution/aspect changes
      const targetW = nextRelief.resolution || gridW;
      const targetH = Math.max(64, Math.round((targetW * nextJob.depthMm) / Math.max(1, nextJob.widthMm)));
      const restoredSculpt = decodeSparseSculpt(parsed.sculptSparse, targetW, targetH);
      pendingLoadedSculptRef.current = restoredSculpt;
      if (targetW === gridW && targetH === gridH) {
        setSculptDelta(restoredSculpt);
      }
      if (Array.isArray(parsed.operations) && parsed.operations.length > 0) {
        setOperations(parsed.operations);
        setActiveOpId(parsed.operations[0].id);
      }
      if (Array.isArray(parsed.customTools)) setCustomTools(parsed.customTools);
      if (Array.isArray(parsed.cutProfiles) && parsed.cutProfiles.length > 0) setCutProfiles(parsed.cutProfiles);
      if (Array.isArray(parsed.customPosts)) setCustomPosts(parsed.customPosts);
      if (Array.isArray(parsed.customOpTemplates)) setCustomOpTemplates(parsed.customOpTemplates);
      if (Array.isArray(parsed.vectorShapes)) {
        setVectorShapes(parsed.vectorShapes);
        setActiveVectorId(parsed.vectorShapes[0]?.id ?? "");
      }
      if (Array.isArray(parsed.solidModels)) {
        setSolidModels(parsed.solidModels);
        setActiveSolidId(parsed.solidModels[0]?.id ?? "");
      }
      if (Array.isArray(parsed.constructionPlanes)) {
        setConstructionPlanes(parsed.constructionPlanes);
      }
      if (Array.isArray(parsed.userParams) && parsed.userParams.length > 0) {
        setUserParams(parsed.userParams);
      }
      if (parsed.exportSettings) {
        if (parsed.exportSettings.dialect) setDialect(parsed.exportSettings.dialect);
        if (parsed.exportSettings.gcodeExt) setGcodeExt(parsed.exportSettings.gcodeExt);
        if (typeof parsed.exportSettings.exportSafeZ === "number") setExportSafeZ(parsed.exportSettings.exportSafeZ);
        if (typeof parsed.exportSettings.exportEmitM6 === "boolean") setExportEmitM6(parsed.exportSettings.exportEmitM6);
        if (parsed.exportSettings.exportProgramName) setExportProgramName(parsed.exportSettings.exportProgramName);
      }
      if (parsed.workspaceState) {
        const ws = parsed.workspaceState;
        if (typeof ws.enablePictureMode === "boolean") setEnablePictureMode(ws.enablePictureMode);
        if (typeof ws.enableVectorMode === "boolean") setEnableVectorMode(ws.enableVectorMode);
        if (typeof ws.enable3dModelMode === "boolean") setEnable3dModelMode(ws.enable3dModelMode);
        if (ws.designMode === "picture" || ws.designMode === "vector" || ws.designMode === "model3d") {
          setDesignMode(ws.designMode);
        }
        if (
          ws.step === "layout" ||
          ws.step === "woodworking" ||
          ws.step === "relief" ||
          ws.step === "ops" ||
          ws.step === "simulate" ||
          ws.step === "export" ||
          ws.step === "run"
        ) {
          setStep(ws.step);
        }
      }
      applyWoodworkingFromParsedProject(parsed);
      setCarvedStock(null);
      setViewportSource("relief");
      setLastSavedMsg(`Loaded: ${file.name}`);
    } catch {
      setLastSavedMsg("Could not read project file.");
    }
  };

  const handleAddTextLayer = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    pushUndoSnapshot();
    const w = 512;
    const h = 256;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fontSize = 110;
    ctx.font = `bold ${fontSize}px Georgia, serif`;
    while (ctx.measureText(clean).width > w * 0.88 && fontSize > 24) {
      fontSize -= 6;
      ctx.font = `bold ${fontSize}px Georgia, serif`;
    }
    ctx.fillText(clean, w * 0.5, h * 0.5);
    const img = ctx.getImageData(0, 0, w, h).data;
    const data = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) data[i] = img[i * 4] / 255;
    const id = `layer-${Date.now()}`;
    setLayers((ls) => [
      ...ls,
      {
        id,
        name: `Text: ${clean.slice(0, 18)}`,
        visible: true,
        combineMode: "mergeHigh",
        weight: 1.0,
        source: { width: w, height: h, data, label: clean },
        placement: { ...DEFAULT_PLACEMENT, scale: 0.75 },
      },
    ]);
    setActiveLayerId(id);
  };

  const handleImportSvg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const svgText = await file.text();
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const w = 512;
      const h = 512;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, w, h);
        const scale = Math.min((w * 0.88) / Math.max(1, img.width), (h * 0.88) / Math.max(1, img.height));
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        const px = ctx.getImageData(0, 0, w, h).data;
        const data = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) {
          data[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
        }
        pushUndoSnapshot();
        const id = `layer-${Date.now()}`;
        setLayers((ls) => [
          ...ls,
          {
            id,
            name: file.name,
            visible: true,
            combineMode: "mergeHigh",
            weight: 1.0,
            source: { width: w, height: h, data, label: file.name },
            placement: { ...DEFAULT_PLACEMENT, scale: 0.85 },
          },
        ]);
        setActiveLayerId(id);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleAddSurfaceStock = () => {
    const id = `op-${Date.now()}`;
    const surfaceOp: CamOperationItem = {
      id,
      name: `Op ${operations.length + 1}: Surface / Flatten Stock`,
      enabled: true,
      strategy: "Pocket2D",
      toolNumber: 19,
      overrides: { stepdownMm: 0.5 },
      stockToLeaveMm: 0,
      maxCutDepthMm: 0.5,
      rampEnabled: false,
      tabsEnabled: false,
      previewPts: [],
    };
    setOperations((ops) => [surfaceOp, ...ops]);
    setActiveOpId(id);
  };

  const handleAddFlipDowels = () => {
    const id = `op-${Date.now()}`;
    const dowelOp: CamOperationItem = {
      id,
      name: `Op ${operations.length + 1}: 2-Sided Alignment Dowels`,
      enabled: true,
      strategy: "Contour2D",
      toolNumber: 5,
      overrides: { stepdownMm: 2.0 },
      stockToLeaveMm: 0,
      maxCutDepthMm: Math.min(job.thicknessMm, 10),
      rampEnabled: true,
      tabsEnabled: false,
      previewPts: [],
    };
    setOperations((ops) => [...ops, dowelOp]);
    setActiveOpId(id);
  };

  const handleSplitExportByTool = async () => {
    const enabled = operations.filter((o) => o.enabled && o.previewPts.length > 0);
    if (enabled.length === 0) return;
    let savedCount = 0;
    for (let i = 0; i < enabled.length; i++) {
      const op = enabled[i];
      const opTool = tools.find((t) => t.number === op.toolNumber) ?? tools[0];
      const customPost = customPosts.find((p) => p.id === dialect);
      const effectiveDialect = customPost ? customPost.baseDialect : dialect;
      const [ox, oy] = getXyOriginOffsetMm(job);
      let text = "";
      let fromRust = false;
      if (op.rustToolpath) {
        try {
          text = await invoke<string>("export_gcode_text", {
            toolpaths: [op.rustToolpath],
            dialect: effectiveDialect,
            programName: `${exportProgramName || job.name}_Op${i + 1}_T${op.toolNumber}`,
            safeZMm: exportSafeZ,
            emitM6: exportEmitM6,
            units: job.units,
          });
          fromRust = true;
        } catch {
          text = buildGcode(job, { ...opTool, ...op.overrides }, op.previewPts, effectiveDialect);
        }
      } else {
        text = buildGcode(job, { ...opTool, ...op.overrides }, op.previewPts, effectiveDialect);
      }
      if (fromRust && text) {
        text = shiftGcodeXyOrigin(text, ox, oy);
      }
      if (customPost && text) {
        text = applyCustomPostProcessor(text, customPost, {
          programName: `${exportProgramName || job.name}_Op${i + 1}`,
          toolLabel: `T${opTool.number} ${opTool.name}`,
          rpm: op.overrides?.rpm ?? opTool.rpm,
          safeZ: exportSafeZ,
          units: job.units,
        });
      }
      if (text) {
        text = applyMachineProfileToGcode(text, machineProfile);
      }
      const fileName = `${String(i + 1).padStart(2, "0")}_${exportProgramName || job.name}_T${op.toolNumber}.${gcodeExt}`;
      const bytes = Array.from(new TextEncoder().encode(text));
      try {
        const res = await invoke<string | null>("save_file_dialog_ipc", {
          defaultName: fileName,
          filterName: `G-Code (*.${gcodeExt})`,
          extension: gcodeExt,
          bytes,
        });
        if (res) savedCount += 1;
      } catch {
        const blob = new Blob([text], { type: "text/plain" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
        savedCount += 1;
      }
    }
    if (savedCount > 0) setLastSavedMsg(`Exported ${savedCount} separate tool file(s).`);
  };

  const handleExportSetupSheet = async () => {
    const rows = operations
      .filter((o) => o.enabled)
      .map((op, i) => {
        const t = tools.find((x) => x.number === op.toolNumber) ?? tools[0];
        const eff = { ...t, ...op.overrides };
        return `<tr><td>#${i + 1}</td><td>${op.name}</td><td>T${eff.number} — ${eff.sizeLabel} ${eff.category}</td><td>${eff.rpm} RPM / ${eff.feedMmMin} mm/min</td><td>${op.zMinMm !== undefined ? `${op.zMinMm.toFixed(2)} mm` : `${op.maxCutDepthMm} mm`}</td><td>${op.cutTimeSec !== undefined ? formatDuration(op.cutTimeSec + (op.rapidTimeSec ?? 0)) : "—"}</td></tr>`;
      })
      .join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Setup Sheet - ${exportProgramName || job.name}</title><style>body{font-family:Segoe UI,Arial,sans-serif;padding:28px;color:#111}h1{margin:0 0 6px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:13px}th{background:#f1f5f9}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px;background:#f8fafc;padding:12px;border:1px solid #e2e8f0;border-radius:6px;font-size:13px}</style></head><body><h1>HybridCAM Job Setup Sheet</h1><div>Program: <strong>${exportProgramName || job.name}.${gcodeExt}</strong> · Post: <strong>${dialect}</strong></div><div class="grid"><div><strong>Stock Size:</strong> ${job.widthMm} × ${job.depthMm} × ${job.thicknessMm} mm</div><div><strong>Material:</strong> ${MATERIAL_LABELS[job.material].title}</div><div><strong>Z-Zero:</strong> ${job.zZero === "top" ? "Top of Stock" : "Spoilboard"}</div><div><strong>XY Origin:</strong> ${job.xyOrigin}</div><div><strong>Safe Z:</strong> ${exportSafeZ} mm</div><div><strong>Est. Total Time:</strong> ${formatDuration(totalTimeSec)}</div></div><table><thead><tr><th>#</th><th>Operation</th><th>Tool</th><th>Speeds</th><th>Min Z / Depth</th><th>Est. Time</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const bytes = Array.from(new TextEncoder().encode(html));
    try {
      const saved = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: `${exportProgramName || job.name}_SetupSheet.html`,
        filterName: "Setup Sheet (*.html)",
        extension: "html",
        bytes,
      });
      if (saved) setLastSavedMsg(`Setup Sheet saved: ${saved}`);
    } catch {
      const blob = new Blob([html], { type: "text/html" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${exportProgramName || job.name}_SetupSheet.html`;
      a.click();
    }
  };

  const handleConfirmSetup = (finalJob: JobConfig) => {
    setJob(finalJob);
    const clampedMaxZ = Math.max(0.5, Number((finalJob.thicknessMm - 0.5).toFixed(2)));
    setReliefSettings((s) => (s.maxZMm > clampedMaxZ ? { ...s, maxZMm: clampedMaxZ } : s));
    setMachineBed({
      widthMm: finalJob.widthMm,
      depthMm: finalJob.depthMm,
      thicknessMm: finalJob.thicknessMm,
    });
    setMachineProfile((mp) => ({
      ...mp,
      bedXMm: finalJob.widthMm,
      bedYMm: finalJob.depthMm,
      defaultThicknessMm: finalJob.thicknessMm,
      defaultXyOrigin: finalJob.xyOrigin,
      defaultZZero: finalJob.zZero,
    }));
    setOriginalBedSize(null);
    setShowSetup(false);
    setCarvedStock(null);
    setViewportSource("relief");
    // Frame 3D camera cleanly to fit the newly sized plate
    const ctx = sceneObjectsRef.current;
    if (ctx) {
      const maxDim = Math.max(finalJob.widthMm, finalJob.depthMm, 100);
      ctx.camera.position.set(maxDim * 0.9, -maxDim * 1.05, maxDim * 0.85);
      ctx.controls.target.set(0, 0, finalJob.zZero === "top" ? -finalJob.thicknessMm * 0.3 : finalJob.thicknessMm * 0.5);
      ctx.controls.update();
      needsRenderRef.current = true;
    }
  };

  const handleAddCustomTool = () => {
    const diam = Math.max(0.1, parseFloat(newToolDiam) || 6);
    const rpm = Math.max(1000, parseInt(newToolRpm, 10) || 18000);
    const feed = Math.max(50, parseFloat(newToolFeed) || 1800);
    const sd = Math.max(0.1, parseFloat(newToolStepdown) || 2);
    const so = Math.max(1, Math.min(90, parseFloat(newToolStepover) || 35));
    const nextNum = tools.reduce((m, t) => Math.max(m, t.number), 25) + 1;
    const label = newToolSize.trim() || `${diam} mm`;
    const created: ToolPreset = {
      number: nextNum,
      name: `${label} Custom ${newToolCat}`,
      sizeLabel: label,
      category: newToolCat,
      diameterMm: diam,
      rpm,
      feedMmMin: feed,
      plungeMmMin: Math.round(feed * 0.35),
      stepdownMm: sd,
      stepoverPct: so,
    };
    setCustomTools((ct) => [...ct, created]);
    updateActiveOp({ toolNumber: nextNum, overrides: {} });
    setShowAddTool(false);
  };

  // ---------- Autodesk Fusion-Style Unified CAD Handlers ----------
  const regionToCustomProfile = (reg: SketchRegion) => ({
    outer: reg.outer.map(([px, py]): [number, number] => [px - reg.xMm, py - reg.yMm]),
    holes: reg.holes.map((h) => h.map(([px, py]): [number, number] => [px - reg.xMm, py - reg.yMm])),
  });

  // Build a single unified Extrude SolidModelNode from 1 OR N selected SketchRegions!
  const buildExtrudeDraftFromRegions = (
    regs: SketchRegion[],
    base?: Partial<SolidModelNode>,
    defaultOp: BooleanOp = "union"
  ): SolidModelNode => {
    const first = regs[0];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const r of regs) {
      if (r.minX < minX) minX = r.minX;
      if (r.maxX > maxX) maxX = r.maxX;
      if (r.minY < minY) minY = r.minY;
      if (r.maxY > maxY) maxY = r.maxY;
    }
    const cx = Number(((minX + maxX) * 0.5).toFixed(2));
    const cy = Number(((minY + maxY) * 0.5).toFixed(2));
    const wAll = Math.max(1, Number((maxX - minX).toFixed(2)));
    const dAll = Math.max(1, Number((maxY - minY).toFixed(2)));
    const boolOp = base?.boolOp ?? (solidModels.length === 0 ? "union" : defaultOp);
    const hVal = Math.max(0.5, base?.heightMm ?? Math.max(1, first.depthMm || 5));
    const planeZ = first.sketchZMm;
    const isMulti = regs.length >= 2;
    const customProfiles = isMulti
      ? regs.map((r) => ({
          outer: r.outer.map(([px, py]): [number, number] => [px - cx, py - cy]),
          holes: r.holes.map((h) => h.map(([px, py]): [number, number] => [px - cx, py - cy])),
        }))
      : undefined;
    const customProfile = !isMulti && first.isDerivedRegion ? regionToCustomProfile(first) : undefined;
    const pAxis: SketchPlaneAxis = first.sketchPlane ?? "XY";
    const worldX =
      pAxis === "YZ"
        ? Number((planeZ + (boolOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
        : isMulti
        ? cx
        : first.xMm;
    const worldY =
      pAxis === "XZ"
        ? Number((planeZ + (boolOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
        : pAxis === "YZ"
        ? isMulti
          ? cx
          : first.xMm
        : isMulti
        ? cy
        : first.yMm;
    const worldZ =
      pAxis === "XY"
        ? Number((planeZ + (boolOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
        : isMulti
        ? cy
        : first.yMm;
    return {
      id: base?.id ?? `solid-${Date.now()}`,
      name: isMulti ? `Extrude (${regs.length} Profiles)` : `Extrude ${first.name}`,
      kind: "extrude",
      visible: true,
      boolOp,
      xMm: worldX,
      yMm: worldY,
      zMm: worldZ,
      widthMm: isMulti ? wAll : first.widthMm,
      depthMm: isMulti ? dAll : first.heightMm,
      heightMm: hVal,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
      bevelMm: base?.bevelMm ?? 0,
      bevelStyle: base?.bevelStyle,
      extrudeDir: base?.extrudeDir,
      heightMm2: base?.heightMm2,
      sketchId: first.id,
      sketchPlane: pAxis,
      customProfile,
      customProfiles,
      taperDeg: base?.taperDeg ?? 0,
      revolveDeg: 360,
    };
  };

  const openCreateSolidDialog = (
    kind: SolidPrimitiveKind,
    defaultOp: BooleanOp,
    targetProfile?: VectorShape | SketchRegion
  ) => {
    const isHole = kind === "hole";
    const isShell = kind === "shell";
    const shellBody = isShell
      ? solidModels.find((m) => m.id === activeSolidId && m.boolOp !== "subtract") ??
        solidModels.find((m) => m.boolOp !== "subtract")
      : undefined;

    // Multi-Region Ctrl+Click / Shift+Click / Box-Select Extrude: combine all selected regions into ONE multi-profile Extrude!
    const multiRegs =
      kind === "extrude" && !targetProfile && selectedRegionIds.length >= 2
        ? selectedRegionIds
            .map((rid) => resolvedSketchRegions.find((r) => r.id === rid))
            .filter((r): r is SketchRegion => Boolean(r))
        : [];

    if (multiRegs.length >= 2) {
      const draft = buildExtrudeDraftFromRegions(multiRegs, undefined, defaultOp);
      setFusionDialog({ kind: "createSolid", title: `Extrude (${multiRegs.length} Profiles)`, draftSolid: draft });
      return;
    }

    const resolvedTarget: VectorShape | SketchRegion | undefined =
      targetProfile ??
      (kind === "extrude"
        ? resolvedSketchRegions.find((r) => r.id === activeVectorId) ??
          resolvedSketchRegions[0] ??
          vectorShapes.find((s) => s.id === activeVectorId) ??
          vectorShapes[0]
        : kind === "revolve" || kind === "loft" || kind === "sweep"
        ? vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0]
        : undefined);
    const isRegion = Boolean(resolvedTarget && "outer" in resolvedTarget);
    const regTarget = isRegion ? (resolvedTarget as SketchRegion) : undefined;
    const skTarget = !isRegion ? (resolvedTarget as VectorShape | undefined) : undefined;
    if (kind === "extrude" && regTarget) {
      setSelectedRegionIds([regTarget.id]);
      setActiveVectorId(regTarget.id);
    }
    const profX = shellBody ? shellBody.xMm : regTarget ? regTarget.xMm : skTarget ? skTarget.xMm : 0;
    const profY = shellBody ? shellBody.yMm : regTarget ? regTarget.yMm : skTarget ? skTarget.yMm : 0;
    const profW = shellBody ? shellBody.widthMm : regTarget ? regTarget.widthMm : skTarget ? skTarget.widthMm : isHole ? 12 : 50;
    const profH = shellBody ? shellBody.depthMm : regTarget ? regTarget.heightMm : skTarget ? skTarget.heightMm : isHole ? 12 : 50;
    const profZ = regTarget ? regTarget.sketchZMm : skTarget?.sketchZMm;
    const profDepth = shellBody ? shellBody.heightMm : regTarget ? regTarget.depthMm : skTarget ? skTarget.depthMm : 5;
    const profName = shellBody ? shellBody.name : regTarget ? regTarget.name : skTarget?.name;
    const profId = regTarget ? regTarget.id : skTarget?.id;

    const extH = shellBody ? shellBody.heightMm : resolvedTarget ? Math.max(1, profDepth || 5) : 10;
    const hVal = shellBody ? shellBody.heightMm : resolvedTarget ? extH : isHole ? job.thicknessMm + 2 : 10;
    const lbl = SOLID_KIND_LABELS[kind] ?? kind;
    const targetPlaneAxis: SketchPlaneAxis = regTarget?.sketchPlane ?? skTarget?.sketchPlane ?? "XY";
    const effOp: BooleanOp = solidModels.length === 0 ? "union" : defaultOp;
    const mappedX =
      kind === "extrude" && targetPlaneAxis === "YZ"
        ? Number(((profZ ?? 0) + (effOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
        : profX;
    const mappedY =
      kind === "extrude" && targetPlaneAxis === "XZ"
        ? Number(((profZ ?? 0) + (effOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
        : kind === "extrude" && targetPlaneAxis === "YZ"
        ? profX
        : profY;
    const mappedZ = shellBody
      ? shellBody.zMm
      : isHole
      ? -job.thicknessMm * 0.5
      : kind === "extrude" && targetPlaneAxis !== "XY"
      ? profY
      : profZ !== undefined
      ? Number((profZ + (effOp === "subtract" ? -hVal * 0.5 : hVal * 0.5)).toFixed(2))
      : snap3dToFloor
      ? Number((-job.thicknessMm + hVal * 0.5).toFixed(2))
      : 0;
    const draft: SolidModelNode = {
      id: `solid-${Date.now()}`,
      name: profName ? `${lbl} ${profName}` : `${lbl} ${solidModels.length + 1}`,
      kind,
      visible: true,
      boolOp: effOp,
      xMm: mappedX,
      yMm: mappedY,
      zMm: mappedZ,
      widthMm: profW,
      depthMm: profH,
      heightMm: hVal,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: shellBody ? shellBody.rotZDeg : skTarget ? skTarget.rotationDeg : 0,
      bevelMm: 0,
      sketchId: profId ?? vectorShapes[0]?.id,
      sketchPlane: kind === "extrude" ? targetPlaneAxis : undefined,
      customProfile: kind === "extrude" && regTarget?.isDerivedRegion ? regionToCustomProfile(regTarget) : undefined,
      shellTargetId: shellBody?.id,
      revolveAxis: kind === "revolve" ? "Y" : undefined,
      wallThicknessMm: kind === "shell" ? 3 : kind === "sweep" ? 5 : undefined,
      taperDeg: 0,
      revolveDeg: 360,
    };
    setLastCadCmd({
      label: lbl,
      run: () => openCreateSolidDialog(kind, defaultOp),
    });
    setFusionDialog({
      kind: "createSolid",
      title: lbl,
      draftSolid: draft,
    });
  };

  const openEditSolidDialog = (node: SolidModelNode) => {
    setActiveSolidId(node.id);
    setFusionDialog({
      kind: "editSolid",
      title: `Edit ${SOLID_KIND_LABELS[node.kind] ?? node.kind}`,
      draftSolid: { ...node, paramExprs: node.paramExprs ? { ...node.paramExprs } : undefined },
      editingSolidId: node.id,
    });
  };

  const insertStockBlank = () => {
    const id = `solid-${Date.now()}`;
    setSolidModels((ms) => [
      {
        id,
        name: "Stock Blank",
        kind: "box",
        visible: true,
        boolOp: "union",
        xMm: 0,
        yMm: 0,
        zMm: -job.thicknessMm * 0.5,
        widthMm: job.widthMm,
        depthMm: job.depthMm,
        heightMm: job.thicknessMm,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
        bevelMm: 0,
      },
      ...ms,
    ]);
    setActiveSolidId(id);
  };

  const openMoveCopyDialog = () => {
    const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
    if (!act) return;
    setFusionDialog({
      kind: "moveCopy",
      title: "Move / Copy",
      draftSolid: { ...act },
      origSolid: { ...act },
      editingSolidId: act.id,
      moveMode: "free",
      moveDx: 0,
      moveDy: 0,
      moveDz: 0,
      moveRx: 0,
      moveRy: 0,
      moveRz: 0,
      moveCreateCopy: false,
    });
  };

  const exportSolidToStl = async (node: SolidModelNode) => {
    const geo = buildPrimitiveGeometry(resolveSolidNode(node, paramEnv), resolvedVectorShapes);
    const buf = geometryToBinaryStl(geo);
    geo.dispose();
    const bytes = Array.from(new Uint8Array(buf));
    const safeName = `${node.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.stl`;
    try {
      const res = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: safeName,
        filterName: "STL 3D Mesh (*.stl)",
        extension: "stl",
        bytes,
      });
      if (res) setLastSavedMsg(`Exported Body STL: ${res}`);
    } catch {
      const blob = new Blob([buf], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = safeName;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const exportAssemblyMesh = async (fmt: "stl" | "3mf") => {
    if (!solidCsgGeo) {
      setLastSavedMsg("Create a 3D Solid body first before exporting");
      return;
    }
    const buf = fmt === "stl" ? geometryToBinaryStl(solidCsgGeo) : geometryTo3mf(solidCsgGeo);
    const bytes = Array.from(new Uint8Array(buf));
    const safeName = `hybridcam_assembly.${fmt}`;
    try {
      const res = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: safeName,
        filterName: fmt === "stl" ? "STL 3D Mesh (*.stl)" : "3MF 3D Model (*.3mf)",
        extension: fmt,
        bytes,
      });
      if (res) setLastSavedMsg(`Exported Assembly ${fmt.toUpperCase()}: ${res}`);
    } catch {
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = safeName;
      a.click();
      URL.revokeObjectURL(url);
      setLastSavedMsg(`Downloaded ${safeName}`);
    }
  };

  const exportVisibleSketchDxf = async () => {
    const dxf = exportVectorShapesToDxf(resolvedVectorShapes);
    const bytes = Array.from(new TextEncoder().encode(dxf));
    const safeName = "hybridcam_sketch.dxf";
    try {
      const res = await invoke<string | null>("save_file_dialog_ipc", {
        defaultName: safeName,
        filterName: "AutoCAD DXF (*.dxf)",
        extension: "dxf",
        bytes,
      });
      if (res) setLastSavedMsg(`Exported Sketch DXF: ${res}`);
    } catch {
      const blob = new Blob([dxf], { type: "application/dxf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = safeName;
      a.click();
      URL.revokeObjectURL(url);
      setLastSavedMsg(`Downloaded ${safeName}`);
    }
  };

  const applySketchConstraint = (kind: "concentric" | "equal" | "alignH" | "alignV") => {
    // Respect Ctrl+Click / Shift+Click multi-selection: 1st selected shape is the anchor, remaining shapes align to it!
    const selectedShapes = selectedRegionIds
      .map((id) => vectorShapes.find((s) => s.id === id))
      .filter((s): s is VectorShape => Boolean(s));
    const act = vectorShapes.find((s) => s.id === activeVectorId);
    if (selectedShapes.length >= 2) {
      const anchor = selectedShapes[0];
      const targets = new Set(selectedShapes.slice(1).map((s) => s.id));
      pushCadUndo();
      setVectorShapes((vs) =>
        vs.map((x) => {
          if (!targets.has(x.id)) return x;
          if (kind === "concentric") return { ...x, xMm: anchor.xMm, yMm: anchor.yMm };
          if (kind === "equal") return { ...x, widthMm: anchor.widthMm, heightMm: anchor.heightMm };
          if (kind === "alignH") return { ...x, yMm: anchor.yMm };
          return { ...x, xMm: anchor.xMm };
        })
      );
      return;
    }
    if (!act) return;
    const ref =
      vectorShapes.find((s) => s.id !== act.id && s.visible && Math.abs((s.sketchZMm ?? 0) - (act.sketchZMm ?? 0)) < 0.2) ??
      null;
    pushCadUndo();
    setVectorShapes((vs) =>
      vs.map((x) => {
        if (x.id !== act.id) return x;
        if (kind === "concentric") return { ...x, xMm: ref ? ref.xMm : 0, yMm: ref ? ref.yMm : 0 };
        if (kind === "equal") return ref ? { ...x, widthMm: ref.widthMm, heightMm: ref.heightMm } : { ...x, heightMm: x.widthMm };
        if (kind === "alignH") return { ...x, yMm: ref ? ref.yMm : 0 };
        return { ...x, xMm: ref ? ref.xMm : 0 };
      })
    );
  };

  const projectActiveSolidToSketch = () => {
    const act = resolvedSolidModels.find((m) => m.id === activeSolidId) ?? resolvedSolidModels[0];
    if (!act) return;
    pushCadUndo();
    const id = `vec-${Date.now()}-proj`;
    // Accurate Project 3D: if the active solid is an extruded sketch on the same plane, project its EXACT contour polygon!
    if (act.kind === "extrude" && (act.sketchPlane ?? "XY") === sketchPlaneAxis) {
      let localPts: [number, number][] | null = null;
      if (act.customProfile && act.customProfile.outer.length >= 3) {
        localPts = [...act.customProfile.outer, act.customProfile.outer[0]].map(([x, y]): [number, number] => [x, y]);
      } else if (act.sketchId) {
        const srcSk = resolvedVectorShapes.find((s) => s.id === act.sketchId);
        if (srcSk) {
          const pts = shapeToPolylineMm(srcSk);
          if (pts.length >= 3) {
            localPts = [...pts, pts[0]].map(([x, y]): [number, number] => [x - srcSk.xMm, y - srcSk.yMm]);
          }
        }
      }
      if (localPts && localPts.length >= 4) {
        setVectorShapes((vs) => [
          ...vs,
          {
            id,
            name: `Projected ${act.name}`,
            kind: "polyline",
            visible: true,
            construction: true,
            xMm: act.xMm,
            yMm: act.yMm,
            widthMm: act.widthMm,
            heightMm: act.depthMm,
            rotationDeg: act.rotZDeg,
            cornerRadiusMm: 0,
            sides: localPts!.length,
            points: localPts!,
            depthMm: act.heightMm,
            role: "cutout",
            sketchPlane: sketchPlaneAxis,
            sketchZMm: sketchPlaneZMm,
          },
        ]);
        setActiveVectorId(id);
        setLastSavedMsg(`Projected exact silhouette of ${act.name} onto ${sketchPlaneAxis} plane`);
        return;
      }
    }
    const isRound = act.kind === "cylinder" || act.kind === "hole" || act.kind === "pipe" || act.kind === "sphere" || act.kind === "torus";
    setVectorShapes((vs) => [
      ...vs,
      {
        id,
        name: `Projected ${act.name}`,
        kind: isRound ? "circle" : "rect",
        visible: true,
        construction: true,
        xMm: sketchPlaneAxis === "YZ" ? act.yMm : act.xMm,
        yMm: sketchPlaneAxis === "XY" ? act.yMm : act.zMm,
        widthMm: sketchPlaneAxis === "YZ" ? act.depthMm : act.widthMm,
        heightMm: sketchPlaneAxis === "XY" ? act.depthMm : act.heightMm,
        rotationDeg: sketchPlaneAxis === "XY" ? act.rotZDeg : 0,
        cornerRadiusMm: 0,
        sides: 4,
        depthMm: act.heightMm,
        role: "cutout",
        sketchPlane: sketchPlaneAxis,
        sketchZMm: sketchPlaneZMm,
      },
    ]);
    setActiveVectorId(id);
    setLastSavedMsg(`Projected ${act.name} onto ${sketchPlaneAxis} sketch plane`);
  };

  const confirmFusionDialog = () => {
    if (!fusionDialog) return;
    pushCadUndo();
    if (fusionDialog.kind === "createSolid" && fusionDialog.draftSolid) {
      const created = fusionDialog.draftSolid;
      setSolidModels((ms) => {
        // When Shell targets an existing body, hide the original solid so the hollowed shell replaces it cleanly!
        if (created.kind === "shell" && created.shellTargetId) {
          return [...ms.map((x) => (x.id === created.shellTargetId ? { ...x, visible: false } : x)), created];
        }
        return [...ms, created];
      });
      setActiveSolidId(created.id);
      setSelectedRegionIds([]);
      setTimelineRollback(null);
      // Match Autodesk Fusion: auto-hide a single unsplit sketch consumed by Extrude,
      // but keep multi-region intersecting sketches visible so you can immediately extrude the remaining regions too!
      if (created.kind === "extrude" && created.sketchId && !created.customProfile && !created.customProfiles) {
        const consumedId = created.sketchId;
        setVectorShapes((vs) => vs.map((s) => (s.id === consumedId ? { ...s, visible: false } : s)));
      }
    } else if (fusionDialog.kind === "moveCopy" && fusionDialog.draftSolid) {
      const moved = fusionDialog.draftSolid;
      if (fusionDialog.moveCreateCopy) {
        setSolidModels((ms) => [...ms, moved]);
        setActiveSolidId(moved.id);
      } else if (fusionDialog.editingSolidId) {
        const eid = fusionDialog.editingSolidId;
        setSolidModels((ms) => ms.map((x) => (x.id === eid ? moved : x)));
      }
    } else if (
      (fusionDialog.kind === "editSolid" ||
        fusionDialog.kind === "fillet" ||
        fusionDialog.kind === "chamfer" ||
        fusionDialog.kind === "scale") &&
      fusionDialog.draftSolid &&
      fusionDialog.editingSolidId
    ) {
      const updated = fusionDialog.draftSolid;
      const eid = fusionDialog.editingSolidId;
      setSolidModels((ms) => ms.map((x) => (x.id === eid ? updated : x)));
    } else if (fusionDialog.kind === "align") {
      const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
      const tgt = solidModels.find((m) => m.id === fusionDialog.alignTargetId) ?? solidModels[0];
      if (act) {
        const mode = fusionDialog.alignMode ?? "floor";
        setSolidModels((ms) =>
          ms.map((x) => {
            if (x.id !== act.id) return x;
            if (mode === "floor") return { ...x, zMm: Number((-job.thicknessMm + x.heightMm * 0.5).toFixed(2)) };
            if (mode === "centerXY") return { ...x, xMm: 0, yMm: 0 };
            if (mode === "topOfTarget" && tgt && tgt.id !== act.id) {
              return { ...x, zMm: Number((tgt.zMm + tgt.heightMm * 0.5 + x.heightMm * 0.5).toFixed(2)) };
            }
            if (mode === "centerOfTarget" && tgt && tgt.id !== act.id) {
              return { ...x, xMm: tgt.xMm, yMm: tgt.yMm };
            }
            return x;
          })
        );
      }
    } else if (fusionDialog.kind === "combine") {
      const toolId = fusionDialog.combineToolId || activeSolidId;
      const op = fusionDialog.combineOp ?? "subtract";
      setSolidModels((ms) => {
        const tool = ms.find((x) => x.id === toolId);
        if (!tool) return ms;
        const updated = ms.map((x) => (x.id === toolId ? { ...x, boolOp: op } : x));
        if (fusionDialog.combineKeepTools) {
          return [...updated, { ...tool, id: `solid-${Date.now()}-kept`, name: `${tool.name} (Kept)`, boolOp: "union" }];
        }
        return updated;
      });
    } else if (fusionDialog.kind === "splitBody") {
      const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
      if (act) {
        const ax = fusionDialog.splitAxis ?? "X";
        const sp = fusionDialog.splitPosMm ?? 0;
        const resolvedAct = resolveSolidNode(act, paramEnv);
        const [halfA, halfB] = splitSolidGeometry(resolvedAct, resolvedVectorShapes, resolvedSolidModels, ax, sp);
        if (halfA && halfB) {
          const idB = `solid-${Date.now()}-splitB`;
          const lblA = ax === "X" ? "Left" : ax === "Y" ? "Front" : "Bottom";
          const lblB = ax === "X" ? "Right" : ax === "Y" ? "Back" : "Top";
          setSolidModels((ms) => {
            const out: SolidModelNode[] = [];
            for (const m of ms) {
              if (m.id !== act.id) {
                out.push(m);
                continue;
              }
              out.push({
                ...m,
                kind: "stlMesh",
                name: `${m.name} (${lblA})`,
                xMm: halfA.xMm,
                yMm: halfA.yMm,
                zMm: halfA.zMm,
                widthMm: halfA.widthMm,
                depthMm: halfA.depthMm,
                heightMm: halfA.heightMm,
                rotXDeg: 0,
                rotYDeg: 0,
                rotZDeg: 0,
                scaleX: 1,
                scaleY: 1,
                scaleZ: 1,
                customStlPositions: halfA.positions,
                customProfile: undefined,
                customProfiles: undefined,
              });
              out.push({
                ...m,
                id: idB,
                kind: "stlMesh",
                name: `${m.name} (${lblB})`,
                xMm: halfB.xMm,
                yMm: halfB.yMm,
                zMm: halfB.zMm,
                widthMm: halfB.widthMm,
                depthMm: halfB.depthMm,
                heightMm: halfB.heightMm,
                rotXDeg: 0,
                rotYDeg: 0,
                rotZDeg: 0,
                scaleX: 1,
                scaleY: 1,
                scaleZ: 1,
                customStlPositions: halfB.positions,
                customProfile: undefined,
                customProfiles: undefined,
              });
            }
            return out;
          });
          setLastSavedMsg(`Split ${act.name} cleanly along ${ax} = ${sp} mm`);
        } else {
          setLastSavedMsg(`Split plane ${ax} = ${sp} mm does not intersect ${act.name}`);
        }
      }
    } else if (fusionDialog.kind === "sketchPattern") {
      const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
      if (act) {
        const clonePts = (pts?: [number, number][]) => (pts ? pts.map(([px, py]): [number, number] => [px, py]) : undefined);
        const copies: VectorShape[] = [];
        if ((fusionDialog.sketchPatternType ?? "rect") === "rect") {
          const cx = Math.max(1, fusionDialog.countX ?? 3);
          const cy = Math.max(1, fusionDialog.countY ?? 2);
          const sx = fusionDialog.spacingX ?? 20;
          const sy = fusionDialog.spacingY ?? 20;
          for (let ix = 0; ix < cx; ix++) {
            for (let iy = 0; iy < cy; iy++) {
              if (ix === 0 && iy === 0) continue;
              copies.push({
                ...act,
                id: `vec-${Date.now()}-sp-${ix}-${iy}`,
                name: `${act.name} (${ix + 1},${iy + 1})`,
                xMm: Number((act.xMm + ix * sx).toFixed(2)),
                yMm: Number((act.yMm + iy * sy).toFixed(2)),
                points: clonePts(act.points),
              });
            }
          }
          setVectorShapes((vs) => [...vs, ...copies]);
        } else {
          const count = Math.max(2, fusionDialog.circCount ?? 6);
          const r = Math.max(2, fusionDialog.circRadius ?? 25);
          // Place exact `count` bolt-circle instances cleanly (repositioning original to i=0 so no stranded N+1 hole!)
          for (let i = 1; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            copies.push({
              ...act,
              id: `vec-${Date.now()}-scp-${i}`,
              name: `${act.name} Bolt ${i + 1}`,
              xMm: Number((Math.cos(a) * r).toFixed(2)),
              yMm: Number((Math.sin(a) * r).toFixed(2)),
              points: clonePts(act.points),
            });
          }
          setVectorShapes((vs) => [
            ...vs.map((x) => (x.id === act.id ? { ...x, xMm: Number(r.toFixed(2)), yMm: 0 } : x)),
            ...copies,
          ]);
        }
      }
    } else if (fusionDialog.kind === "sketchOffset") {
      const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
      if (act) {
        const off = createOffsetVectorShape(act, fusionDialog.sketchOffsetMm ?? 2);
        setVectorShapes((vs) => [...vs, off]);
        setActiveVectorId(off.id);
      }
    } else if (fusionDialog.kind === "offsetPlane") {
      const pl: ConstructionPlane = {
        id: `plane-${Date.now()}`,
        name: (fusionDialog.planeName || `Plane ${constructionPlanes.length + 1}`).trim(),
        axis: fusionDialog.planeAxis ?? "XY",
        offsetMm: fusionDialog.planeOffsetMm ?? 0,
        visible: true,
      };
      setConstructionPlanes((ps) => [...ps, pl]);
    } else if (fusionDialog.kind === "rectPattern") {
      const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
      if (act) {
        const cx = Math.max(1, fusionDialog.countX ?? 3);
        const cy = Math.max(1, fusionDialog.countY ?? 1);
        const sx = fusionDialog.spacingX ?? 25;
        const sy = fusionDialog.spacingY ?? 25;
        const copies: SolidModelNode[] = [];
        for (let ix = 0; ix < cx; ix++) {
          for (let iy = 0; iy < cy; iy++) {
            if (ix === 0 && iy === 0) continue;
            copies.push({
              ...act,
              id: `solid-${Date.now()}-rp-${ix}-${iy}`,
              name: `${act.name} (${ix + 1},${iy + 1})`,
              xMm: Number((act.xMm + ix * sx).toFixed(2)),
              yMm: Number((act.yMm + iy * sy).toFixed(2)),
            });
          }
        }
        setSolidModels((ms) => [...ms, ...copies]);
      }
    } else if (fusionDialog.kind === "circPattern") {
      const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
      if (act) {
        const count = Math.max(2, fusionDialog.circCount ?? 6);
        const r = Math.max(1, fusionDialog.circRadius ?? 30);
        const baseAng = Math.atan2(act.yMm, act.xMm);
        const copies: SolidModelNode[] = [];
        for (let i = 1; i < count; i++) {
          const a = baseAng + (i / count) * Math.PI * 2;
          copies.push({
            ...act,
            id: `solid-${Date.now()}-cp-${i}`,
            name: `${act.name} Circ${i}`,
            xMm: Number((Math.cos(a) * r).toFixed(2)),
            yMm: Number((Math.sin(a) * r).toFixed(2)),
            rotZDeg: Number((act.rotZDeg + (i / count) * 360).toFixed(1)),
          });
        }
        setSolidModels((ms) => [...ms, ...copies]);
      }
    } else if (fusionDialog.kind === "mirror") {
      const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
      if (act) {
        const ax = fusionDialog.mirrorAxis ?? "X";
        const id = `solid-${Date.now()}-mir`;
        const flipLoop = (loop: [number, number][]): [number, number][] =>
          loop.map(([px, py]): [number, number] => (ax === "X" ? [-px, py] : [px, -py])).reverse();
        const flipProfile = (p?: { outer: [number, number][]; holes?: [number, number][][] }) =>
          p ? { outer: flipLoop(p.outer), holes: p.holes?.map(flipLoop) } : undefined;
        // Also flip asymmetric sketch-based extrudes that don't have customProfile yet!
        let mirroredCustomProfile = flipProfile(act.customProfile);
        if (!mirroredCustomProfile && !act.customProfiles && act.kind === "extrude" && act.sketchId) {
          const sk = resolvedVectorShapes.find((s) => s.id === act.sketchId);
          if (sk) {
            const localPts = shapeToPolylineMm(sk).map(([px, py]): [number, number] => [px - sk.xMm, py - sk.yMm]);
            if (localPts.length >= 3) mirroredCustomProfile = { outer: flipLoop(localPts), holes: undefined };
          }
        }
        const mirroredCustomProfiles = act.customProfiles?.map((p) => ({
          outer: flipLoop(p.outer),
          holes: p.holes?.map(flipLoop),
        }));
        const copy: SolidModelNode =
          ax === "X"
            ? {
                ...act,
                id,
                name: `${act.name} MirX`,
                xMm: -act.xMm,
                rotYDeg: -act.rotYDeg,
                rotZDeg: -act.rotZDeg,
                customProfile: mirroredCustomProfile,
                customProfiles: mirroredCustomProfiles,
              }
            : {
                ...act,
                id,
                name: `${act.name} MirY`,
                yMm: -act.yMm,
                rotXDeg: -act.rotXDeg,
                rotZDeg: -act.rotZDeg,
                customProfile: mirroredCustomProfile,
                customProfiles: mirroredCustomProfiles,
              };
        setSolidModels((ms) => [...ms, copy]);
        setActiveSolidId(id);
      }
    }
    setFusionDialog(null);
  };

  const [woodworkingHandoff, setWoodworkingHandoff] = useState<WoodworkingHandoffRequest | null>(null);

  const handleSendDesignToWoodworking = (target: WoodworkingImportTarget) => {
    setIsSketchingIn3d(false);
    setWoodworkingHandoff((prev) => ({ seq: (prev?.seq ?? 0) + 1, target }));
    setStep("woodworking");
  };

  const handleWoodworkingPayload = (payload: WoodworkingSendPayload) => {
    pushCadUndo();
    if (payload.jobPatch) {
      setJob((prev) => ({
        ...prev,
        ...(payload.jobPatch?.widthMm ? { widthMm: payload.jobPatch.widthMm } : {}),
        ...(payload.jobPatch?.depthMm ? { depthMm: payload.jobPatch.depthMm } : {}),
        ...(payload.jobPatch?.thicknessMm ? { thicknessMm: payload.jobPatch.thicknessMm } : {}),
        ...(payload.jobPatch?.material ? { material: payload.jobPatch.material } : {}),
      }));
    }
    setDesignMode("model3d");
    setIsSketchingIn3d(false);
    setVectorShapes((prev) => (payload.replaceExisting ? payload.shapes : [...prev, ...payload.shapes]));
    if (payload.solids && payload.solids.length > 0) {
      setSolidModels((prev) => (payload.replaceExisting ? payload.solids! : [...prev, ...payload.solids!]));
      setActiveSolidId(payload.solids[0].id);
    } else if (payload.replaceExisting) {
      setSolidModels([]);
      setActiveSolidId("");
    }
    if (payload.shapes.length > 0) {
      setActiveVectorId(payload.shapes[0].id);
      setSelectedRegionIds([]);
    }
    if (payload.operations.length > 0) {
      const stamp = Date.now();
      const newOps: CamOperationItem[] = payload.operations.map((spec, idx) => ({
        id: `op-ww-${stamp}-${idx}`,
        name: spec.name,
        enabled: true,
        strategy: spec.strategy,
        toolNumber: spec.toolNumber,
        overrides: spec.overrides ?? {},
        stockToLeaveMm: spec.stockToLeaveMm ?? 0,
        maxCutDepthMm: spec.maxCutDepthMm,
        startDepthMm: spec.startDepthMm,
        surfacingPattern: spec.surfacingPattern,
        fluteRampPct: spec.fluteRampPct,
        selectedSketchIds: spec.selectedSketchIds,
        tabsEnabled: spec.tabsEnabled,
        tabCount: spec.tabCount,
        tabHeightMm: spec.tabHeightMm,
        rampEnabled: spec.rampEnabled,
        previewPts: [],
      }));
      setOperations((prev) => (payload.replaceExisting ? newOps : [...prev, ...newOps]));
      setActiveOpId(newOps[0].id);
    }
    setStep(payload.targetStep ?? "toolpaths");
    setLastSavedMsg(`Loaded ${payload.title} (${payload.shapes.length} shapes, ${payload.operations.length} ops)`);
  };

  const handleImportSvgSketch = async (file: File) => {
    const txt = await file.text();
    const parsed = parseSvgToVectorShapes(txt, job.widthMm, job.depthMm);
    if (parsed.length > 0) {
      pushCadUndo();
      const targetZ = isSketchingIn3d ? sketchPlaneZMm : 0;
      const targetPlane: SketchPlaneAxis = isSketchingIn3d ? sketchPlaneAxis : "XY";
      const tagged = parsed.map((s) => ({ ...s, sketchZMm: targetZ, sketchPlane: targetPlane }));
      setVectorShapes((vs) => [...vs, ...tagged]);
      setActiveVectorId(tagged[0].id);
      setLastSavedMsg(`Imported ${tagged.length} SVG sketch shape(s)`);
    }
  };

  const handleImportDxfSketch = async (file: File) => {
    const txt = await file.text();
    const parsed = parseDxfToVectorShapes(txt, job.widthMm, job.depthMm);
    if (parsed.length > 0) {
      pushCadUndo();
      const targetZ = isSketchingIn3d ? sketchPlaneZMm : 0;
      const targetPlane: SketchPlaneAxis = isSketchingIn3d ? sketchPlaneAxis : "XY";
      const tagged = parsed.map((s) => ({ ...s, sketchZMm: targetZ, sketchPlane: targetPlane }));
      setVectorShapes((vs) => [...vs, ...tagged]);
      setActiveVectorId(tagged[0].id);
      setLastSavedMsg(`Imported ${tagged.length} DXF sketch shape(s)`);
    }
  };

  const handleImportStlSolidFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    const parsed = parseStlToPositions(buf);
    if (parsed.positions.length < 9) {
      setLastSavedMsg("No valid triangles found in STL file");
      return;
    }
    pushCadUndo();
    const id = `solid-${Date.now()}-stl`;
    const fitScale = Math.min(1, (job.widthMm * 0.85) / parsed.widthMm, (job.depthMm * 0.85) / parsed.depthMm);
    const w = Number((parsed.widthMm * fitScale).toFixed(1));
    const d = Number((parsed.depthMm * fitScale).toFixed(1));
    const h = Number((parsed.heightMm * fitScale).toFixed(1));
    const node: SolidModelNode = {
      id,
      name: file.name.replace(/\.stl$/i, ""),
      kind: "stlMesh",
      visible: true,
      boolOp: "union",
      xMm: 0,
      yMm: 0,
      zMm: snap3dToFloor ? Number((-job.thicknessMm + h * 0.5).toFixed(2)) : 0,
      widthMm: w,
      depthMm: d,
      heightMm: h,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
      bevelMm: 0,
      customStlPositions: parsed.positions,
    };
    setSolidModels((ms) => [...ms, node]);
    setActiveSolidId(id);
    setLastSavedMsg(`Imported STL Solid: ${node.name} (${w}×${d}×${h}mm)`);
  };

  const handleSendSolidToCam = () => {
    const visibleSolids = resolvedSolidModels.filter((m) => m.visible && !m.suppressed);
    const holeSolids = visibleSolids.filter((m) => m.kind === "hole");
    const cutSolids = visibleSolids.filter((m) => m.boolOp === "subtract" && m.kind !== "hole");
    const addSolids = visibleSolids.filter((m) => m.boolOp !== "subtract");
    if (visibleSolids.length === 0 && vectorShapes.length === 0) {
      setLastSavedMsg("Create a 3D Solid or Sketch first before sending to CAM");
      return;
    }

    // Sync any 3D Hole features into vectorShapes as exact drill circles so Peck Drilling hits exact CAD centers!
    if (holeSolids.length > 0) {
      setVectorShapes((prev) => {
        const additions: VectorShape[] = [];
        for (const h of holeSolids) {
          const exists = prev.some(
            (s) =>
              s.kind === "circle" &&
              Math.hypot(s.xMm - h.xMm, s.yMm - h.yMm) < 0.25 &&
              Math.abs(s.widthMm - h.widthMm) < 0.25
          );
          if (!exists) {
            additions.push({
              id: `vec-hole-${h.id}`,
              name: `Drill: ${h.name}`,
              kind: "circle",
              visible: true,
              xMm: Number(h.xMm.toFixed(2)),
              yMm: Number(h.yMm.toFixed(2)),
              widthMm: Number(h.widthMm.toFixed(2)),
              heightMm: Number(h.depthMm.toFixed(2)),
              rotationDeg: 0,
              cornerRadiusMm: 0,
              sides: 32,
              depthMm: Math.min(job.thicknessMm, Number(h.heightMm.toFixed(2))),
              role: "cutout",
              sketchZMm: Number((h.zMm + h.heightMm * 0.5).toFixed(2)),
            });
          }
        }
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    }

    const baseOp = operations[0];
    const nextOps: CamOperationItem[] = [];

    // 1. Exact Peck Drilling op sized to actual hole depths & smallest hole diameter
    if (holeSolids.length > 0) {
      const maxHoleDepth = Math.min(
        job.thicknessMm,
        Math.max(...holeSolids.map((h) => Math.max(1, h.heightMm)))
      );
      const minHoleDiam = Math.min(...holeSolids.map((h) => h.widthMm));
      const matchingDrill =
        tools
          .filter((t) => t.diameterMm <= minHoleDiam + 0.05)
          .sort((a, b) => b.diameterMm - a.diameterMm)[0] ?? tools[0];
      nextOps.push({
        id: `op-drill-${Date.now()}`,
        name: `Auto: Peck Drilling (${holeSolids.length} Hole${holeSolids.length > 1 ? "s" : ""})`,
        enabled: true,
        strategy: "Drilling",
        toolNumber: matchingDrill?.number ?? baseOp?.toolNumber ?? 1,
        overrides: {},
        stockToLeaveMm: 0,
        maxCutDepthMm: Number(maxHoleDepth.toFixed(2)),
        rampEnabled: false,
        tabsEnabled: false,
        tabCount: 0,
        tabHeightMm: 0,
        previewPts: [],
      });
    }

    // 2. Exact 2D Adaptive Pocket for subtract cutouts using actual cutout depth
    if (cutSolids.length > 0) {
      const maxCutDepth = Math.min(
        job.thicknessMm,
        Math.max(...cutSolids.map((c) => Math.max(1, c.heightMm)))
      );
      nextOps.push({
        id: `op-pocket-${Date.now() + 1}`,
        name: `Auto: 2D Adaptive Pocket (${cutSolids.length} Cutout${cutSolids.length > 1 ? "s" : ""})`,
        enabled: true,
        strategy: "Adaptive2D",
        toolNumber: baseOp?.toolNumber ?? 1,
        overrides: {},
        stockToLeaveMm: 0.2,
        maxCutDepthMm: Number(maxCutDepth.toFixed(2)),
        rampEnabled: true,
        tabsEnabled: false,
        tabCount: 0,
        tabHeightMm: 0,
        previewPts: [],
      });
    }

    // 3. 3D Roughing + Finishing sized to actual additive solid depth
    if (addSolids.length > 0 || visibleSolids.length > 0) {
      const maxSolidDepth = Math.min(
        job.thicknessMm,
        Math.max(1, ...visibleSolids.map((s) => Math.abs(s.zMm - s.heightMm * 0.5)))
      );
      nextOps.push({
        id: `op-rough-${Date.now() + 2}`,
        name: "Auto: 3D Solid Roughing",
        enabled: true,
        strategy: "ReliefRough3D",
        toolNumber: baseOp?.toolNumber ?? 1,
        overrides: {},
        stockToLeaveMm: 0.5,
        maxCutDepthMm: Number(maxSolidDepth.toFixed(2)),
        rampEnabled: true,
        tabsEnabled: false,
        tabCount: 0,
        tabHeightMm: 0,
        previewPts: [],
      });
      nextOps.push({
        id: `op-finish-${Date.now() + 3}`,
        name: "Auto: 3D Solid Parallel Finish",
        enabled: true,
        strategy: "ReliefFinish3D",
        toolNumber: baseOp?.toolNumber ?? 1,
        overrides: {},
        stockToLeaveMm: 0,
        maxCutDepthMm: Number(maxSolidDepth.toFixed(2)),
        rampEnabled: false,
        tabsEnabled: false,
        tabCount: 0,
        tabHeightMm: 0,
        previewPts: [],
      });
    }
    setEnable3dModelMode(true);
    setEnableVectorMode(true);
    setOperations(nextOps);
    setActiveOpId(nextOps[0].id);
    setStep("toolpaths");
    setLastSavedMsg(`Generated ${nextOps.length} feature-aware CAM op(s) from SOLID model`);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--hc-bg, #0d1015)", color: "var(--hc-text, #e6edf3)" }}>
      {showSetup && <JobSetupModal job={job} onConfirm={handleConfirmSetup} />}
      {showCloseModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 70,
            background: "rgba(10,12,16,0.82)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 400,
              background: "var(--hc-panel-bg, #181c23)",
              border: "1px solid var(--hc-border-strong, #334155)",
              borderRadius: 12,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              color: "var(--hc-text, #f8fafc)",
            }}
          >
            <h3 style={{ margin: 0, fontSize: 16 }}>Save Project Before Closing?</h3>
            <div style={{ fontSize: 13, color: "var(--hc-muted, #cbd5e1)", lineHeight: 1.45 }}>
              Do you want to save your project (<code>.hcam</code>) before closing HybridCAM?
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer", color: "var(--hc-muted, #cbd5e1)" }}>
              <input
                type="checkbox"
                checked={closeDontAskDraft}
                onChange={(e) => setCloseDontAskDraft(e.target.checked)}
              />
              Don&apos;t ask again (can be re-enabled in Settings)
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                style={UI.btnSecondary}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (closeDontAskDraft) setSkipClosePrompt(true);
                  setShowCloseModal(false);
                  try {
                    await invoke("force_close_window_ipc");
                  } catch {
                    window.close();
                  }
                }}
                style={{ ...UI.btnSecondary, borderColor: "#7f1d1d", color: "#fca5a5" }}
              >
                Close Without Saving
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (closeDontAskDraft) setSkipClosePrompt(true);
                  await handleSaveProject();
                  setShowCloseModal(false);
                  try {
                    await invoke("force_close_window_ipc");
                  } catch {
                    window.close();
                  }
                }}
                style={UI.btnAccentSmall}
              >
                Save &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
      {showAddTool && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(10,12,16,0.8)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ width: 380, background: "#181c23", border: "1px solid var(--hc-border-strong, #334155)", borderRadius: 12, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Add Custom Endmill</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
              <div>
                <label style={UI.label}>Endmill Type</label>
                <select value={newToolCat} onChange={(e) => setNewToolCat(e.target.value as ToolCategory)} style={{ ...UI.input, marginTop: 4 }}>
                  <option value="Flat">Flat Endmill</option>
                  <option value="O-Flute">O-Flute</option>
                  <option value="Ballnose">Ballnose</option>
                  <option value="Tapered">Tapered Ballnose</option>
                  <option value="V-Bit">V-Bit</option>
                  <option value="Engraving">Engraving</option>
                  <option value="Surfacing">Surfacing</option>
                </select>
              </div>
              <div>
                <label style={UI.label}>Size Label</label>
                <input value={newToolSize} onChange={(e) => setNewToolSize(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
              <div>
                <label style={UI.label}>Diameter / Tip (mm)</label>
                <input value={newToolDiam} onChange={(e) => setNewToolDiam(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
              <div>
                <label style={UI.label}>Spindle (RPM)</label>
                <input value={newToolRpm} onChange={(e) => setNewToolRpm(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
              <div>
                <label style={UI.label}>Feed (mm/min)</label>
                <input value={newToolFeed} onChange={(e) => setNewToolFeed(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
              <div>
                <label style={UI.label}>Stepdown (mm)</label>
                <input value={newToolStepdown} onChange={(e) => setNewToolStepdown(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
              <div>
                <label style={UI.label}>Stepover (%)</label>
                <input value={newToolStepover} onChange={(e) => setNewToolStepover(e.target.value)} style={{ ...UI.input, marginTop: 4 }} />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button onClick={() => setShowAddTool(false)} style={UI.btnSecondary}>
                Cancel
              </button>
              <button onClick={handleAddCustomTool} style={UI.btnAccentSmall}>
                Save Endmill
              </button>
            </div>
          </div>
        </div>
      )}

      {showWebDemoBanner && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            padding: "5px 14px",
            background: "linear-gradient(90deg, #0c4a6e 0%, #1e3a8a 50%, #78350f 100%)",
            borderBottom: "1px solid #38bdf8",
            color: "#f8fafc",
            fontSize: 12,
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>Live Browser Demo</strong> — Try Plywood Nesting, V-Carve Inlays &amp; 3D Parametric CAD right here. For Rust 3D Dexel Simulation &amp; direct USB GRBL CNC control:
          </span>
          <a
            href="https://github.com/BrutaliAtklats/hybridcam/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: "3px 10px",
              borderRadius: 6,
              background: "#f59e0b",
              color: "#0b0f17",
              fontWeight: 800,
              textDecoration: "none",
              fontSize: 11.5,
            }}
          >
            ⬇ Download Free Windows App (64-bit &amp; 32-bit)
          </a>
          <button
            type="button"
            onClick={() => setShowWebDemoBanner(false)}
            aria-label="Dismiss demo banner"
            style={{
              background: "transparent",
              border: "none",
              color: "#cbd5e1",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 700,
              marginLeft: 4,
            }}
          >
            ✕
          </button>
        </div>
      )}

      <header
        style={{
          height: 54,
          borderBottom: "1px solid var(--hc-border, #242a34)",
          background: "var(--hc-header-bg, #151921)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <strong style={{ fontSize: 15, letterSpacing: 0.3, color: "var(--hc-text, #f8fafc)" }}>HybridCAM</strong>
          <button
            onClick={() => setShowSetup(true)}
            style={{
              padding: "6px 12px",
              borderRadius: 7,
              border: "1px solid var(--hc-accent-secondary, #3b82f6)",
              background: "var(--hc-panel-bg, rgba(37, 99, 235, 0.18))",
              color: "var(--hc-text, #f8fafc)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            ✎ {job.widthMm}×{job.depthMm}×{job.thicknessMm} mm · {MATERIAL_LABELS[job.material].title}
          </button>
        </div>

        <nav style={{ display: "flex", gap: 4 }}>
          {(
            [
              ["layout", "Design", "navDesign"],
              ["woodworking", "Woodworking", "model3d"],
              ["relief", "Relief", "navRelief"],
              ["toolpaths", "Toolpaths", "navToolpaths"],
              ["simulate", "Simulate", "navSimulate"],
              ["export", "Export", "navExport"],
              ["run", "Run CNC", "play"],
            ] as [WorkflowStep, string, DesignIconName][]
          ).map(([k, label, ic]) => (
            <button
              key={k}
              onClick={() => setStep(k)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 10px",
                borderRadius: 7,
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: 12,
                background: step === k ? "var(--hc-accent, #2563eb)" : "var(--hc-panel-bg, #1f252e)",
                color: step === k ? "#fff" : "var(--hc-muted, #9ca3af)",
              }}
            >
              <DesignIcon name={ic} size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <button onClick={handleSaveProject} title="Save Project (.hcam) · Ctrl+S" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-panel-bg, #1f252e)", color: "var(--hc-text, #e2e8f0)", fontSize: 12, cursor: "pointer" }}>
            <DesignIcon name="save" size={14} />
            <span>Save</span>
          </button>
          <label title="Open Project (.hcam)" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-panel-bg, #1f252e)", color: "var(--hc-text, #e2e8f0)", fontSize: 12, cursor: "pointer" }}>
            <DesignIcon name="folderOpen" size={14} />
            <span>Open</span>
            <input type="file" accept=".hcam,.json" onChange={handleLoadProject} style={{ display: "none" }} />
          </label>
          <button onClick={handleUndo} title="Undo (Ctrl+Z)" style={{ display: "inline-flex", alignItems: "center", padding: "5px 7px", borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-panel-bg, #1f252e)", color: "var(--hc-text, #e2e8f0)", cursor: "pointer" }}>
            <DesignIcon name="undo" size={14} />
          </button>
          <button onClick={handleRedo} title="Redo (Ctrl+Y)" style={{ display: "inline-flex", alignItems: "center", padding: "5px 7px", borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-panel-bg, #1f252e)", color: "var(--hc-text, #e2e8f0)", cursor: "pointer" }}>
            <DesignIcon name="redo" size={14} />
          </button>
          <button
            onClick={() => setStep("settings")}
            title="App Settings & Themes"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 10px",
              borderRadius: 6,
              border: step === "settings" ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
              background: step === "settings" ? "var(--hc-accent, #2563eb)" : "var(--hc-panel-bg, #1f252e)",
              color: step === "settings" ? "#fff" : "var(--hc-text, #e2e8f0)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <DesignIcon name="settings" size={15} />
            <span>Settings</span>
          </button>
          {carvedStock && (
            <div style={{ display: "flex", background: "var(--hc-bg, #0d1015)", padding: 3, borderRadius: 7, border: "1px solid var(--hc-border-strong, #30363d)" }}>
              {(
                [
                  ["relief", "Design"],
                  ["carved", "Carved Stock"],
                ] as [ViewportSource, string][]
              ).map(([src, lbl]) => (
                <button
                  key={src}
                  onClick={() => setViewportSource(src)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 5,
                    border: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: viewportSource === src ? "#16a34a" : "transparent",
                    color: viewportSource === src ? "#fff" : "var(--hc-muted, #cbd5e1)",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
          {lastSavedMsg && (
            <span style={{ padding: "4px 10px", borderRadius: 6, background: "rgba(34,197,94,0.18)", border: "1px solid #22c55e", color: "#4ade80", fontSize: 12, fontWeight: 600, maxWidth: 220, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={lastSavedMsg}>
              {lastSavedMsg}
            </span>
          )}
        </div>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: step === "woodworking" ? "1fr" : `${sidebarWidth}px 6px 1fr`, flex: 1, minHeight: 0 }}>
        <aside
          ref={sidebarRef}
          style={{
            background: "var(--hc-sidebar-bg, #141820)",
            padding: step === "woodworking" ? 0 : 16,
            overflowY: "auto",
            display: step === "woodworking" ? "none" : "flex",
            flexDirection: "column",
            gap: 12,
            zoom: uiScale === "compact" ? 0.92 : uiScale === "large" ? 1.08 : 1,
          }}
        >
          {step === "layout" && (
            <>
              {designMode === "picture" && (
              <>
              <div style={UI.pageHeader}>
                <h3 style={UI.pageTitle}>Pictures & 3D Merge</h3>
                <div style={{ display: "flex", gap: 4 }}>
                  <select
                    value=""
                    onChange={(e) => {
                      const k = e.target.value as "ovalDish" | "rectFrame" | "raisedDome";
                      if (!k) return;
                      pushUndoSnapshot();
                      const src = createBuiltInShapeSource(k, 256);
                      const id = `layer-${Date.now()}`;
                      setLayers((ls) => [
                        ...ls,
                        { id, name: src.label, visible: true, combineMode: "mergeHigh", weight: 1.0, source: src, placement: { ...DEFAULT_PLACEMENT, scale: 0.9 } },
                      ]);
                      setActiveLayerId(id);
                    }}
                    style={{ ...UI.btnSecondary, padding: "4px 6px" }}
                  >
                    <option value="">+ Shape</option>
                    <option value="ovalDish">Oval Dish</option>
                    <option value="rectFrame">Rect Frame</option>
                    <option value="raisedDome">Raised Dome</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 6 }}>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 10px", background: "var(--hc-accent, #2563eb)", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 12, color: "#fff" }}>
                  <DesignIcon name="picture" size={15} />
                  <span>Add Depth Map</span>
                  <input type="file" accept="image/*,.tif,.tiff,.exr" onChange={(e) => handleDepthMapUpload(e, false)} style={{ display: "none" }} />
                </label>
                <label style={{ ...UI.btnSecondary, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 10px", borderRadius: 8 }}>
                  <DesignIcon name="model3d" size={15} />
                  <span>Import .STL</span>
                  <input
                    type="file"
                    accept=".stl"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      e.target.value = "";
                      const buf = await f.arrayBuffer();
                      const src = parseStlToDepthSource(buf, f.name.replace(/\.stl$/i, ""), 384);
                      pushUndoSnapshot();
                      const id = `layer-${Date.now()}`;
                      setLayers((ls) => [
                        ...ls,
                        { id, name: src.label, visible: true, combineMode: "mergeHigh", weight: 1.0, source: src, placement: { ...DEFAULT_PLACEMENT, scale: 1.0 } },
                      ]);
                      setActiveLayerId(id);
                      setLastSavedMsg(`Imported STL: ${f.name}`);
                    }}
                    style={{ display: "none" }}
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <button
                  onClick={() => setShowTextBar((s) => !s)}
                  style={{ ...UI.btnSecondary, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                >
                  <DesignIcon name="text" size={15} />
                  <span>Add Text</span>
                </button>
                <label style={{ ...UI.btnSecondary, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  <DesignIcon name="svg" size={15} />
                  <span>Import .SVG</span>
                  <input type="file" accept=".svg" onChange={handleImportSvg} style={{ display: "none" }} />
                </label>
              </div>
              {showTextBar && (
                <div style={{ ...UI.subPanel, display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && textDraft.trim()) {
                        handleAddTextLayer(textDraft);
                        setShowTextBar(false);
                      }
                    }}
                    placeholder="Enter text..."
                    style={{ ...UI.input, flex: 1 }}
                    autoFocus
                  />
                  <button
                    onClick={() => {
                      if (textDraft.trim()) {
                        handleAddTextLayer(textDraft);
                        setShowTextBar(false);
                      }
                    }}
                    style={UI.btnAccentSmall}
                  >
                    Add
                  </button>
                </div>
              )}

              {/* Duplicate & Trim Toolbar */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                <ToolTileButton
                  icon="duplicate"
                  label="Duplicate"
                  disabled={!activeLayer}
                  onClick={() => {
                    if (!activeLayer) return;
                    pushUndoSnapshot();
                    const id = `layer-${Date.now()}`;
                    setLayers((ls) => [
                      ...ls,
                      {
                        ...activeLayer,
                        id,
                        name: `${activeLayer.name} (Copy)`,
                        source: { ...activeLayer.source, data: new Float32Array(activeLayer.source.data) },
                        placement: { ...activeLayer.placement, offsetXMm: activeLayer.placement.offsetXMm + 15 },
                      },
                    ]);
                    setActiveLayerId(id);
                  }}
                />
                <ToolTileButton
                  icon="baseRemoval"
                  label="Trim Bed"
                  title="Remove unused bed margins by sizing stock to the picture"
                  disabled={layers.filter((l) => l.visible).length === 0}
                  onClick={handleTrimUnusedBed}
                />
              </div>
              <div style={{ display: "flex", gap: 10, fontSize: 11, color: "var(--hc-muted, #cbd5e1)" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="checkbox" checked={snapToGrid} onChange={(e) => setSnapToGrid(e.target.checked)} />
                  Snap {snapStepMm}mm
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="checkbox" checked={showMergedPreview} onChange={(e) => setShowMergedPreview(e.target.checked)} />
                  Merged 2D Preview
                </label>
              </div>

              {/* Multi-Picture Layer Stack with Merge Modes */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {layers.map((layer) => (
                  <div
                    key={layer.id}
                    onClick={() => setActiveLayerId(layer.id)}
                    style={{
                      padding: "7px 9px",
                      borderRadius: 7,
                      cursor: "pointer",
                      border: layer.id === activeLayer.id ? "1px solid var(--hc-accent, #3b82f6)" : "1px solid var(--hc-border, #262c36)",
                      background: layer.id === activeLayer.id ? "color-mix(in srgb, var(--hc-accent, #2563eb) 20%, transparent)" : "var(--hc-panel-bg, #1b2028)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={layer.visible}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setLayers((ls) => ls.map((x) => (x.id === layer.id ? { ...x, visible: e.target.checked } : x)))
                        }
                      />
                      <span style={{ flex: 1, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {layer.name}
                      </span>
                      <select
                        value={layer.combineMode}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setLayers((ls) =>
                            ls.map((x) => (x.id === layer.id ? { ...x, combineMode: e.target.value as CombineMode } : x))
                          )
                        }
                        style={{ padding: "2px 5px", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-section-title, #93c5fd)", border: "1px solid var(--hc-border-strong, #374151)", borderRadius: 4, fontSize: 10 }}
                      >
                        <option value="mergeHigh">Merge High</option>
                        <option value="add">Add (+)</option>
                        <option value="subtract">Subtract (-)</option>
                        <option value="mergeLow">Merge Low</option>
                      </select>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          pushUndoSnapshot();
                          setLayers((ls) => {
                            const next = ls.filter((x) => x.id !== layer.id);
                            if (activeLayerId === layer.id) setActiveLayerId(next[0]?.id ?? "");
                            return next;
                          });
                        }}
                        title="Delete Picture (or press Delete)"
                        style={{ background: "transparent", border: "none", color: "var(--hc-muted, #9ca3af)", cursor: "pointer", fontSize: 12 }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Brush Settings (when painting) */}
              {toolMode !== "move" && (
                <div style={{ padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--hc-text, #e6edf3)" }}>Brush Settings</div>
                  <SliderRow label="Brush Size" hint="Radius of the paint brush on the board." unit="mm" min={1} max={40} step={1} value={brushRadiusMm} onChange={setBrushRadiusMm} />
                  <SliderRow label="Brush Strength" hint="How strongly each stroke raises, lowers, or smooths." unit="%" min={5} max={100} step={5} value={Math.round(brushStrength * 100)} onChange={(v) => setBrushStrength(v / 100)} />
                </div>
              )}

              {/* Active Layer Controls */}
              {activeLayer && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--hc-section-title, #93c5fd)" }}>Selected: {activeLayer.name}</span>
                  <button onClick={() => { restoreOriginalBed(); updateActivePlacement(() => DEFAULT_PLACEMENT); }} style={{ padding: "2px 7px", fontSize: 10, borderRadius: 4, border: "1px solid var(--hc-border-strong, #374151)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-muted, #cbd5e1)", cursor: "pointer" }}>Reset</button>
                </div>
                <SliderRow label="Layer Height Weight" hint="Scales this picture's Z contribution when merging." unit="×" min={0.1} max={1.5} step={0.05} value={activeLayer.weight} onChange={(v) => setLayers((ls) => ls.map((l) => (l.id === activeLayer.id ? { ...l, weight: v } : l)))} />
                <SliderRow label="Picture Scale" hint="Resize the depth map relative to your board (up to 10×)." unit="×" min={0.05} max={10} step={0.05} value={placement.scale} onChange={(v) => updateActivePlacement((p) => ({ ...p, scale: v }))} />
                <SliderRow label="Position X" hint="Horizontal offset from board center." unit="mm" min={-Math.max(job.widthMm, pictureBounds.picW) * 0.75} max={Math.max(job.widthMm, pictureBounds.picW) * 0.75} step={1} value={placement.offsetXMm} onChange={(v) => updateActivePlacement((p) => ({ ...p, offsetXMm: v }))} />
                <SliderRow label="Position Y" hint="Vertical offset from board center." unit="mm" min={-Math.max(job.depthMm, pictureBounds.picH) * 0.75} max={Math.max(job.depthMm, pictureBounds.picH) * 0.75} step={1} value={placement.offsetYMm} onChange={(v) => updateActivePlacement((p) => ({ ...p, offsetYMm: v }))} />
                <SliderRow label="Rotation" hint="Rotate the depth map on the board." unit="°" min={-180} max={180} step={1} value={placement.rotationDeg ?? 0} onChange={(v) => updateActivePlacement((p) => ({ ...p, rotationDeg: v }))} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: 4 }}>
                  <ToolTileButton icon="rotLeft" label="-90°" onClick={() => updateActivePlacement((p) => ({ ...p, rotationDeg: ((p.rotationDeg || 0) - 90 + 540) % 360 - 180 }))} />
                  <ToolTileButton icon="rotZero" label="0°" onClick={() => updateActivePlacement((p) => ({ ...p, rotationDeg: 0 }))} />
                  <ToolTileButton icon="rotRight" label="+90°" onClick={() => updateActivePlacement((p) => ({ ...p, rotationDeg: ((p.rotationDeg || 0) + 90 + 540) % 360 - 180 }))} />
                  <ToolTileButton icon="flipH" label="Flip H" active={!!placement.flipX} onClick={() => updateActivePlacement((p) => ({ ...p, flipX: !p.flipX }))} />
                  <ToolTileButton icon="flipV" label="Flip V" active={!!placement.flipY} onClick={() => updateActivePlacement((p) => ({ ...p, flipY: !p.flipY }))} />
                </div>
                <SliderRow label="Edge Fade (Feather)" hint="Smoothly blends the outer border of the picture into the wood." unit="%" min={0} max={30} step={1} value={Math.round((placement.edgeFade ?? 0) * 100)} onChange={(v) => updateActivePlacement((p) => ({ ...p, edgeFade: v / 100 }))} />
                <SliderRow label="Brightness" hint="Shifts overall image height up or down." unit="%" min={-30} max={30} step={1} value={Math.round((placement.brightness ?? 0) * 100)} onChange={(v) => updateActivePlacement((p) => ({ ...p, brightness: v / 100 }))} />
                <SliderRow label="Shadow Clip (Black)" hint="Crushes dark background noise to pure flat." unit="%" min={0} max={45} step={1} value={Math.round((placement.shadowClip ?? 0) * 100)} onChange={(v) => updateActivePlacement((p) => ({ ...p, shadowClip: v / 100 }))} />
                <SliderRow label="Highlight Clip (White)" hint="Clamps bright peaks to flat top height." unit="%" min={55} max={100} step={1} value={Math.round((placement.highlightClip ?? 1) * 100)} onChange={(v) => updateActivePlacement((p) => ({ ...p, highlightClip: v / 100 }))} />
              </div>
              )}
              </>
              )}

              {designMode !== "picture" && (
                <FusionBrowserTree
                  stock={{ widthMm: job.widthMm, depthMm: job.depthMm, thicknessMm: job.thicknessMm }}
                  originVis={originVis}
                  constructionPlanes={constructionPlanes}
                  solidModels={solidModels}
                  activeSolidId={activeSolidId}
                  vectorShapes={vectorShapes}
                  activeVectorId={activeVectorId}
                  paramCount={userParams.length}
                  onToggleOrigin={(patch) => setOriginVis((o) => ({ ...o, ...patch }))}
                  onSetCameraPreset={setCameraPreset}
                  onOpenParameters={() => setShowParamsModal(true)}
                  onSelectSolid={(id) => setActiveSolidId(id)}
                  onEditSolid={(node) => openEditSolidDialog(node)}
                  onRenameSolid={(id, name) => {
                    pushCadUndo();
                    setSolidModels((ms) => ms.map((x) => (x.id === id ? { ...x, name } : x)));
                  }}
                  onReorderSolid={(id, dir) => {
                    pushCadUndo();
                    setSolidModels((ms) => {
                      const i = ms.findIndex((x) => x.id === id);
                      const j = i + dir;
                      if (i < 0 || j < 0 || j >= ms.length) return ms;
                      const copy = ms.slice();
                      const [item] = copy.splice(i, 1);
                      copy.splice(j, 0, item);
                      return copy;
                    });
                  }}
                  onExportSolidStl={(node) => exportSolidToStl(node)}
                  onToggleSolidVis={(id) =>
                    setSolidModels((ms) => ms.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)))
                  }
                  isolatedSolidId={isolatedSolidId}
                  onIsolateSolid={(id) => {
                    if (isolatedSolidId === id) {
                      setIsolatedSolidId("");
                      setSolidModels((ms) => ms.map((x) => ({ ...x, visible: true })));
                    } else {
                      setIsolatedSolidId(id);
                      setSolidModels((ms) => ms.map((x) => ({ ...x, visible: x.id === id })));
                    }
                  }}
                  onShowAllSolids={() => {
                    setIsolatedSolidId("");
                    setSolidModels((ms) => ms.map((x) => ({ ...x, visible: true })));
                  }}
                  onDeleteSolid={(id) => {
                    pushCadUndo();
                    setSolidModels((ms) => {
                      const next = ms.filter((x) => x.id !== id);
                      if (activeSolidId === id) setActiveSolidId(next[0]?.id ?? "");
                      return next;
                    });
                  }}
                  onSelectSketch={(id) => setActiveVectorId(id)}
                  onEditSketch={(sk) => {
                    if (!sk.visible) {
                      setVectorShapes((vs) => vs.map((x) => (x.id === sk.id ? { ...x, visible: true } : x)));
                    }
                    setActiveVectorId(sk.id);
                    setSketchPlaneAxis(sk.sketchPlane ?? "XY");
                    setSketchPlaneZMm(sk.sketchZMm ?? 0);
                    setDesignMode("model3d");
                    setIsSketchingIn3d(true);
                  }}
                  onRenameSketch={(id, name) => {
                    pushCadUndo();
                    setVectorShapes((vs) => vs.map((x) => (x.id === id ? { ...x, name } : x)));
                  }}
                  onExtrudeSketch={(sk) => {
                    setDesignMode("model3d");
                    setIsSketchingIn3d(false);
                    openCreateSolidDialog("extrude", "union", sk);
                  }}
                  onToggleSketchVis={(id) =>
                    setVectorShapes((vs) => vs.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)))
                  }
                  onDeleteSketch={(id) => {
                    pushCadUndo();
                    setVectorShapes((vs) => {
                      const next = vs.filter((x) => x.id !== id);
                      if (activeVectorId === id) setActiveVectorId(next[0]?.id ?? "");
                      return next;
                    });
                  }}
                  onSketchOnPlane={(zMm, plane = "XY") => {
                    setSketchPlaneAxis(plane);
                    setSketchPlaneZMm(zMm);
                    setSketchTool("rect");
                    setDesignMode("model3d");
                    setIsSketchingIn3d(true);
                  }}
                  onTogglePlaneVis={(id) =>
                    setConstructionPlanes((ps) => ps.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)))
                  }
                  onDeletePlane={(id) => setConstructionPlanes((ps) => ps.filter((p) => p.id !== id))}
                  onOpenOffsetPlaneDialog={() =>
                    setFusionDialog({
                      kind: "offsetPlane",
                      title: "Offset Plane",
                      planeAxis: "XY",
                      planeOffsetMm: 0,
                      planeName: `Plane ${constructionPlanes.length + 1}`,
                    })
                  }
                />
              )}
              <button onClick={() => setStep("relief")} style={UI.btnPrimary}>
                Next: 3D Relief Settings →
              </button>
            </>
          )}

          {step === "relief" && (
            <>
              <div style={UI.pageHeader}>
                <h3 style={UI.pageTitle}>3D Relief & Depth Map</h3>
                <div style={{ display: "flex", gap: 5 }}>
                  <button
                    onClick={handleTrimUnusedBed}
                    title="Resize stock/bed to the exact picture footprint, removing unused bed margins"
                    style={{ ...UI.btnSecondary, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <DesignIcon name="baseRemoval" size={14} />
                    <span>Trim Bed</span>
                  </button>
                  <button
                    onClick={() => {
                      const restored = restoreOriginalBed();
                      setReliefSettings(DEFAULT_RELIEF_SETTINGS);
                      setViewportSource("relief");
                      if (restored) setLastSavedMsg("Restored original workarea & relief defaults");
                    }}
                    style={{ ...UI.btnSecondary, display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <DesignIcon name="reset" size={14} />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 6 }}>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 10px", background: "var(--hc-accent, #2563eb)", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 12, color: "#fff" }}>
                  <DesignIcon name="picture" size={15} />
                  <span>Depth Map</span>
                  <input type="file" accept="image/*,.tif,.tiff,.exr" onChange={handleDepthMapUpload} style={{ display: "none" }} />
                </label>
                <label style={{ ...UI.btnSecondary, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 10px", borderRadius: 8 }}>
                  <DesignIcon name="model3d" size={15} />
                  <span>Import .STL</span>
                  <input
                    type="file"
                    accept=".stl"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      e.target.value = "";
                      const buf = await f.arrayBuffer();
                      const src = parseStlToDepthSource(buf, f.name.replace(/\.stl$/i, ""), 384);
                      pushUndoSnapshot();
                      const id = `layer-${Date.now()}`;
                      setLayers((ls) => [
                        ...ls,
                        { id, name: src.label, visible: true, combineMode: "mergeHigh", weight: 1.0, source: src, placement: { ...DEFAULT_PLACEMENT, scale: 0.9 } },
                      ]);
                      setActiveLayerId(id);
                      setLastSavedMsg(`Imported STL: ${f.name}`);
                    }}
                    style={{ display: "none" }}
                  />
                </label>
              </div>

              <div style={{ fontSize: 11, color: "var(--hc-muted, #8b949e)" }}>
                Merged Layers: <strong style={{ color: "var(--hc-text, #e6edf3)" }}>{layers.filter((l) => l.visible).length}</strong> → 3D Mesh {gridW}×{gridH}
              </div>

              <div style={{ ...UI.panel, gap: 11, padding: 12 }}>
                <SliderRow label="Carving Depth (Z Height)" hint="Total depth from highest peak to deepest valley." unit="mm" min={0.5} max={maxAllowedCarvingDepthMm} step={0.5} value={effectiveMaxZMm} onChange={(v) => setReliefSettings((s) => ({ ...s, maxZMm: Math.min(v, maxAllowedCarvingDepthMm) }))} />
                <SliderRow label="Base Height Offset" hint="Raises or recesses the entire carving relative to stock top." unit="mm" min={-5} max={5} step={0.25} value={reliefSettings.baseHeightMm} onChange={(v) => setReliefSettings((s) => ({ ...s, baseHeightMm: v }))} />
                <SliderRow label="Detail Sharpen" hint="Boosts crisp edges and fine textures on depth maps." unit="×" min={0} max={1} step={0.05} value={reliefSettings.sharpen} onChange={(v) => setReliefSettings((s) => ({ ...s, sharpen: v }))} />
                <SliderRow label="Micro-Contrast" hint="Pops fine local details (feathers, hair, fabric) without blowing out highlights." unit="%" min={0} max={100} step={5} value={Math.round((reliefSettings.microContrast ?? 0.2) * 100)} onChange={(v) => setReliefSettings((s) => ({ ...s, microContrast: v / 100 }))} />
                <SliderRow label="Pillow Rounding" hint="Rounds flat-topped regions into smooth, sculpted domed forms." unit="%" min={0} max={100} step={5} value={Math.round((reliefSettings.pillowRound ?? 0) * 100)} onChange={(v) => setReliefSettings((s) => ({ ...s, pillowRound: v / 100 }))} />
                <SliderRow label="Contrast" hint="Increases separation between raised and recessed areas." unit="×" min={0.5} max={2.0} step={0.05} value={reliefSettings.contrast} onChange={(v) => setReliefSettings((s) => ({ ...s, contrast: v }))} />
                <SliderRow label="Gamma Curve" hint="Adjusts midtone height (<1 lifts details, >1 deepens)." min={0.4} max={2.5} step={0.05} value={reliefSettings.gamma} onChange={(v) => setReliefSettings((s) => ({ ...s, gamma: v }))} />
                <SliderRow label="JPG De-Blocking" hint="Removes 8-bit banding and JPG compression blocks while keeping sharp edges." unit="pass" min={0} max={3} step={1} value={reliefSettings.debandPasses ?? 0} onChange={(v) => setReliefSettings((s) => ({ ...s, debandPasses: v }))} />
                <SliderRow label="Smoothing (De-noise)" hint="Softens rough steps or grain from low-bit images." unit="pass" min={0} max={6} step={1} value={reliefSettings.smoothPasses} onChange={(v) => setReliefSettings((s) => ({ ...s, smoothPasses: v }))} />
                <SliderRow label="Detail Protection" hint="Shields sharp edges and fine features (eyes, feathers, text) from being blurred when smoothing." unit="%" min={0} max={100} step={5} value={Math.round((reliefSettings.detailProtection ?? 0.45) * 100)} onChange={(v) => setReliefSettings((s) => ({ ...s, detailProtection: v / 100 }))} />
                <SliderRow label="Draft Angle (Wall Taper)" hint="Slopes steep 90° vertical cliffs into smooth, machinable tapered walls (0° = vertical)." unit="°" min={0} max={20} step={1} value={reliefSettings.draftAngleDeg ?? 0} onChange={(v) => setReliefSettings((s) => ({ ...s, draftAngleDeg: v }))} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
                  <span style={{ fontSize: 12, color: "var(--hc-text, #e6edf3)", fontWeight: 500, display: "inline-flex", alignItems: "center" }}>
                    Mesh Detail
                    <HelpBubble text="Controls 3D preview triangle density. Higher values show finer carving detail." />
                  </span>
                  <select value={reliefSettings.resolution < 640 ? 640 : reliefSettings.resolution} onChange={(e) => setReliefSettings((s) => ({ ...s, resolution: Number(e.target.value) }))} style={{ padding: "5px 8px", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #fff)", border: "1px solid var(--hc-border-strong, #374151)", borderRadius: 6, fontSize: 12 }}>
                    <option value={640}>High (640px)</option>
                    <option value={768}>Ultra HD (768px)</option>
                    <option value={1024}>Extreme (1024px)</option>
                    <option value={1280}>Studio 4K (1280px)</option>
                    <option value={1536}>Master 6K (1536px)</option>
                  </select>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 2 }}>
                  <span style={{ fontSize: 12, color: "var(--hc-text, #e6edf3)", fontWeight: 500, display: "inline-flex", alignItems: "center" }}>
                    Tilt Model ({(reliefSettings.tiltDeg || 0).toFixed(1)}°)
                    <HelpBubble text="Tilts the entire relief plane by 0.1° increments to compensate for uneven beds or fade one side." />
                  </span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      onClick={() => setReliefSettings((s) => ({ ...s, tiltDeg: Number(((s.tiltDeg || 0) - 0.1).toFixed(1)) }))}
                      style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid var(--hc-border-strong, #374151)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #e6edf3)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                    >
                      -0.1°
                    </button>
                    <button
                      onClick={() => setReliefSettings((s) => ({ ...s, tiltDeg: 0 }))}
                      style={{ padding: "4px 7px", borderRadius: 5, border: "1px solid var(--hc-border-strong, #374151)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-muted, #9ca3af)", fontSize: 11, cursor: "pointer" }}
                    >
                      0°
                    </button>
                    <button
                      onClick={() => setReliefSettings((s) => ({ ...s, tiltDeg: Number(((s.tiltDeg || 0) + 0.1).toFixed(2)) }))}
                      style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid var(--hc-border-strong, #374151)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #e6edf3)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                    >
                      +0.1°
                    </button>
                    <button
                      onClick={() => {
                        const deg = computeAutoLevelTiltDeg(reliefHeights, gridW, gridH, job.widthMm, reliefSettings.maxZMm);
                        setReliefSettings((s) => ({ ...s, tiltDeg: deg }));
                      }}
                      title="Automatically level tilted depth maps flat using least-squares plane fit"
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 5, border: "none", background: "var(--hc-accent, #2563eb)", color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                    >
                      <DesignIcon name="autoFlat" size={13} />
                      <span>Auto Flat</span>
                    </button>
                  </div>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={reliefSettings.preserveAspect} onChange={(e) => setReliefSettings((s) => ({ ...s, preserveAspect: e.target.checked }))} />
                  Preserve Aspect Ratio (keeps image proportions)
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={reliefSettings.invert} onChange={(e) => setReliefSettings((s) => ({ ...s, invert: e.target.checked }))} />
                  Invert Depth (swaps raised and carved areas)
                </label>

                {/* Base Removal Options */}
                <div style={{ borderTop: "1px solid var(--hc-border, #2d3542)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 12, color: "var(--hc-text, #e6edf3)", fontWeight: 500, display: "inline-flex", alignItems: "center" }}>
                    Base Options
                    <HelpBubble text="Keep the full rectangular stock block (Solid) or isolate the 3D subject by removing the flat background (Base Removal)." />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    {(
                      [
                        ["solid", "Solid Block", "solidBlock"],
                        ["baseRemoval", "Base Removal", "baseRemoval"],
                      ] as const
                    ).map(([m, lbl, ic]) => (
                      <ToolTileButton
                        key={m}
                        icon={ic}
                        label={lbl}
                        active={reliefSettings.baseMode === m}
                        onClick={() => setReliefSettings((s) => ({ ...s, baseMode: m }))}
                      />
                    ))}
                  </div>
                  {reliefSettings.baseMode === "baseRemoval" && (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        {(
                          [
                            ["edgeConnected", "Edge Connected"],
                            ["allFlat", "All Flat Base"],
                          ] as const
                        ).map(([t, lbl]) => (
                          <button
                            key={t}
                            onClick={() => setReliefSettings((s) => ({ ...s, baseRemovalType: t }))}
                            style={{
                              padding: "6px 8px",
                              borderRadius: 6,
                              border: reliefSettings.baseRemovalType === t ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                              background: reliefSettings.baseRemovalType === t ? "rgba(56,189,248,0.16)" : "var(--hc-subpanel-bg, #111419)",
                              color: "var(--hc-text, #e2e8f0)",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <SliderRow
                        label="Base Threshold"
                        hint="Height cutoff below which background is removed."
                        unit="%"
                        min={1}
                        max={35}
                        step={1}
                        value={Math.round((reliefSettings.baseThreshold ?? 0.08) * 100)}
                        onChange={(v) => setReliefSettings((s) => ({ ...s, baseThreshold: v / 100 }))}
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Direct 3D Sculpting Tools */}
              <div style={{ padding: 12, background: "var(--hc-panel-bg, #1a1f28)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 9, border: sculpt3dActive ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid transparent" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--hc-text, #e6edf3)", display: "inline-flex", alignItems: "center" }}>
                    3D Viewport Sculpting
                    <HelpBubble text="Enable to sculpt directly on the 3D model with left-click (right-drag to orbit)." />
                  </span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      onClick={() => setSculpt3dActive((a) => !a)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 6,
                        border: "none",
                        background: sculpt3dActive ? "var(--hc-success, #16a34a)" : "var(--hc-accent, #2563eb)",
                        color: "#fff",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <DesignIcon name="sculptMode" size={14} />
                      <span>{sculpt3dActive ? "Sculpting ON" : "Enable Sculpt"}</span>
                    </button>
                    <button
                      onClick={() => {
                        pushUndoSnapshot();
                        setSculptDelta(new Float32Array(gridW * gridH));
                      }}
                      title="Clear all 3D sculpt strokes"
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 7px", borderRadius: 6, border: "1px solid var(--hc-border-strong, #374151)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-muted, #9ca3af)", fontSize: 11, cursor: "pointer" }}
                    >
                      <DesignIcon name="clear" size={13} />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>
                {sculpt3dActive && (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
                      {(
                        [
                          ["raise", "Raise (+)", "paintRaise"],
                          ["lower", "Carve (-)", "paintLower"],
                          ["smooth", "Smooth", "paintSmooth"],
                          ["flatten", "Flatten", "sculptFlatten"],
                          ["pinch", "Pinch", "sculptPinch"],
                          ["inflate", "Inflate", "sculptInflate"],
                        ] as [SculptBrushKind, string, DesignIconName][]
                      ).map(([b, lbl, ic]) => (
                        <ToolTileButton
                          key={b}
                          icon={ic}
                          label={lbl}
                          active={sculptBrush === b}
                          onClick={() => setSculptBrush(b)}
                        />
                      ))}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
                      <span style={{ color: "var(--hc-muted, #9ca3af)" }}>Brush Falloff</span>
                      <div style={{ display: "flex", gap: 4 }}>
                        {(["smooth", "sharp", "flat"] as SculptFalloff[]).map((f) => (
                          <button
                            key={f}
                            onClick={() => setSculptFalloff(f)}
                            style={{
                              padding: "3px 8px",
                              borderRadius: 4,
                              border: sculptFalloff === f ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                              background: sculptFalloff === f ? "var(--hc-panel-bg, #1e293b)" : "var(--hc-subpanel-bg, #111419)",
                              color: "var(--hc-text, #e2e8f0)",
                              fontSize: 10,
                              cursor: "pointer",
                              textTransform: "capitalize",
                            }}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SliderRow label="Brush Size" hint="Radius of the 3D sculpting brush." unit="mm" min={2} max={45} step={1} value={sculptRadiusMm} onChange={setSculptRadiusMm} />
                    <SliderRow label="Brush Strength" hint="Intensity of each sculpt stroke." unit="%" min={5} max={100} step={5} value={Math.round(sculptStrength * 100)} onChange={(v) => setSculptStrength(v / 100)} />
                  </>
                )}
              </div>

              {/* Live Cross-Section Z-Profile Slice */}
              <ZProfileWidget
                heights={reliefHeights}
                gridW={gridW}
                gridH={gridH}
                sliceYPct={sliceYPct}
                widthMm={job.widthMm}
                thicknessMm={job.thicknessMm}
                maxZMm={reliefSettings.maxZMm}
                baseHeightMm={reliefSettings.baseHeightMm}
                onChangeSliceY={setSliceYPct}
              />

              <button onClick={() => setStep("toolpaths")} style={UI.btnPrimary}>
                Next: Multi-Op Toolpaths →
              </button>
            </>
          )}

          {step === "toolpaths" && (
            <>
              <div style={UI.pageHeader}>
                <h3 style={UI.pageTitle}>Operation Stack (Cut Order)</h3>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) addOperation(e.target.value as StrategyKey);
                  }}
                  style={UI.btnAccentSmall}
                >
                  <option value="">+ Add Op</option>
                  <optgroup label="1. Roughing (Bulk Clear)">
                    <option value="ReliefRough3D">3D Relief Roughing</option>
                    <option value="Adaptive2D">2D Adaptive Clearing</option>
                    <option value="AdaptiveOffset2D">2D Offset + Arcs (G2/G3)</option>
                  </optgroup>
                  <optgroup label="2. 3D Finishing (Surface)">
                    <option value="ReliefFinish3D">3D Parallel Finishing</option>
                    <option value="Spiral3D">3D Spiral Finishing</option>
                    <option value="SteepShallow3D">3D Steep &amp; Shallow</option>
                  </optgroup>
                  <optgroup label="3. Detail &amp; Carving">
                    <option value="Pencil3D">3D Pencil / Valley Cleanup</option>
                    <option value="VCarve">True / 3D V-Carving</option>
                    <option value="PhotoVCarve">PhotoVCarve / Lithophane</option>
                  </optgroup>
                  <optgroup label="4. 2D Pocket, Cutout &amp; Drilling">
                    <option value="Pocket2D">2D Pocket</option>
                    <option value="Contour2D">2D Contour + Tabs</option>
                    <option value="Drilling">Peck Drilling (Holes)</option>
                  </optgroup>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <ToolTileButton
                  icon="surfaceStock"
                  label="Surface Stock"
                  title="Add 1-inch flattening pass across full stock"
                  onClick={handleAddSurfaceStock}
                />
                <ToolTileButton
                  icon="flipDowels"
                  label="Flip Dowels"
                  title="Add 2-sided alignment dowel holes"
                  onClick={handleAddFlipDowels}
                />
              </div>

              {/* 1-Click CAM Operation Templates (Built-In + Custom) */}
              <div style={UI.panel}>
                <span style={UI.sectionTitle}>1-Click CAM Templates</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
                  {(
                    [
                      {
                        label: "3D Rough+Fin",
                        title: "3D Relief Roughing + Parallel Ballnose Finishing",
                        ops: [
                          { name: "3D Roughing", enabled: true, strategy: "ReliefRough3D" as StrategyKey, toolNumber: tools.find((t) => t.category === "Flat")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0.5, maxCutDepthMm: Math.min(12, job.thicknessMm - 1), rampEnabled: true },
                          { name: "3D Parallel Finish", enabled: true, strategy: "ReliefFinish3D" as StrategyKey, toolNumber: tools.find((t) => t.category === "Ballnose")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0, maxCutDepthMm: Math.min(12, job.thicknessMm - 1) },
                        ],
                      },
                      {
                        label: "V-Carve+Cut",
                        title: "V-Carving + 2D Contour Cutout with Holding Tabs",
                        ops: [
                          { name: "V-Carving", enabled: true, strategy: "VCarve" as StrategyKey, toolNumber: tools.find((t) => t.category === "V-Bit")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0, maxCutDepthMm: 5 },
                          { name: "Cutout + Tabs", enabled: true, strategy: "Contour2D" as StrategyKey, toolNumber: tools.find((t) => t.category === "Flat")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0, maxCutDepthMm: job.thicknessMm, tabsEnabled: true, tabCount: 4, tabHeightMm: 2.5, rampEnabled: true },
                        ],
                      },
                      {
                        label: "Pocket+Cut",
                        title: "2D Pocket + 2D Contour Cutout with Tabs",
                        ops: [
                          { name: "2D Pocket", enabled: true, strategy: "Pocket2D" as StrategyKey, toolNumber: tools.find((t) => t.category === "Flat")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0, maxCutDepthMm: Math.min(8, job.thicknessMm * 0.5), rampEnabled: true },
                          { name: "Cutout + Tabs", enabled: true, strategy: "Contour2D" as StrategyKey, toolNumber: tools.find((t) => t.category === "Flat")?.number ?? tools[0].number, overrides: {}, stockToLeaveMm: 0, maxCutDepthMm: job.thicknessMm, tabsEnabled: true, tabCount: 4, tabHeightMm: 2.5, rampEnabled: true },
                        ],
                      },
                    ]
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      title={preset.title}
                      onClick={() => {
                        const baseTs = Date.now();
                        const built: CamOperationItem[] = preset.ops.map((o, i) => ({
                          ...o,
                          id: `op-${baseTs}-${i}`,
                          name: `Op ${i + 1}: ${o.name}`,
                          previewPts: [],
                        }));
                        setOperations(built);
                        setActiveOpId(built[0].id);
                        setLastSavedMsg(`Applied template: ${preset.label}`);
                      }}
                      style={{ ...UI.btnSecondary, fontSize: 11, padding: "5px 4px" }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {customOpTemplates.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {customOpTemplates.map((tpl) => (
                      <div
                        key={tpl.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          borderRadius: 6,
                          border: "1px solid var(--hc-accent-secondary, #38bdf8)",
                          background: "var(--hc-subpanel-bg, #111419)",
                          overflow: "hidden",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const baseTs = Date.now();
                            const built: CamOperationItem[] = tpl.ops.map((o, i) => ({
                              ...o,
                              id: `op-${baseTs}-${i}`,
                              previewPts: [],
                            }));
                            if (built.length > 0) {
                              setOperations(built);
                              setActiveOpId(built[0].id);
                              setLastSavedMsg(`Applied custom template: ${tpl.name}`);
                            }
                          }}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "var(--hc-text, #f1f5f9)",
                            padding: "4px 8px",
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          {tpl.name} ({tpl.ops.length})
                        </button>
                        <button
                          type="button"
                          title="Delete custom template"
                          onClick={() => setCustomOpTemplates((ts) => ts.filter((x) => x.id !== tpl.id))}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "var(--hc-muted, #9ca3af)",
                            padding: "4px 6px 4px 2px",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: "flex", gap: 5 }}>
                  <input
                    type="text"
                    value={templateDraftName}
                    onChange={(e) => setTemplateDraftName(e.target.value)}
                    placeholder="My custom 1-click template name..."
                    style={{ ...UI.input, flex: 1, padding: "5px 8px", fontSize: 11 }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (operations.length === 0) return;
                      const name = templateDraftName.trim() || `Custom Setup ${customOpTemplates.length + 1}`;
                      const tpl: CamOpTemplate = {
                        id: `tpl-${Date.now()}`,
                        name,
                        ops: operations.map(({ id: _id, previewPts: _pts, rustToolpath: _rtp, ...rest }) => rest),
                      };
                      setCustomOpTemplates((ts) => [...ts, tpl]);
                      setTemplateDraftName("");
                      setLastSavedMsg(`Saved 1-click template: ${name}`);
                    }}
                    style={UI.btnAccentSmall}
                  >
                    + Save
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {operations.map((op, opIdx) => {
                  const opTool = tools.find((t) => t.number === op.toolNumber) ?? tools[0];
                  const stageBadge =
                    op.strategy === "ReliefRough3D" || op.strategy === "Adaptive2D" || op.strategy === "AdaptiveOffset2D"
                      ? { text: "ROUGH", bg: "rgba(245,158,11,0.18)", fg: "#fbbf24" }
                      : op.strategy === "ReliefFinish3D" || op.strategy === "Spiral3D" || op.strategy === "SteepShallow3D"
                      ? { text: "FINISH", bg: "rgba(34,197,94,0.18)", fg: "#4ade80" }
                      : op.strategy === "Contour2D" || op.strategy === "Pocket2D"
                      ? { text: "2D/CUT", bg: "rgba(56,189,248,0.18)", fg: "var(--hc-accent-secondary, #38bdf8)" }
                      : { text: "DETAIL", bg: "rgba(244,114,182,0.18)", fg: "#f472b6" };
                  return (
                    <div
                      key={op.id}
                      onClick={() => setActiveOpId(op.id)}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        padding: "10px 12px",
                        borderRadius: 8,
                        cursor: "pointer",
                        border: activeOp.id === op.id ? "2px solid var(--hc-accent, #3b82f6)" : "1px solid var(--hc-border-strong, #30363d)",
                        background: activeOp.id === op.id ? "color-mix(in srgb, var(--hc-accent, #2563eb) 26%, transparent)" : "var(--hc-panel-bg, #1b2028)",
                        fontSize: 14,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <label style={{ display: "flex", alignItems: "center", cursor: "pointer" }} onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" style={{ width: 16, height: 16 }} checked={op.enabled} onChange={(e) => setOperations((ops) => ops.map((x) => (x.id === op.id ? { ...x, enabled: e.target.checked } : x)))} />
                        </label>
                        <span style={{ fontSize: 12, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#0f172a", color: "var(--hc-section-title, #93c5fd)" }}>
                          #{opIdx + 1}
                        </span>
                        <ToolpathIcon strategy={op.strategy} size={24} />
                        <div style={{ flex: 1, minWidth: 0, opacity: op.enabled ? 1 : 0.45 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, color: "var(--hc-text, #f8fafc)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {op.name.replace(/^Op \d+:\s*/, "")}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--hc-text, #e2e8f0)", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                            <span style={{ padding: "1px 5px", borderRadius: 4, background: stageBadge.bg, color: stageBadge.fg, fontWeight: 700, fontSize: 11 }}>
                              {stageBadge.text}
                            </span>
                            <span>{opTool.sizeLabel} {opTool.category}</span>
                            {op.previewPts.length > 1 && (() => {
                              let opLen = 0;
                              let minZ = Infinity;
                              for (let pi = 0; pi < op.previewPts.length; pi++) {
                                const pt = op.previewPts[pi];
                                if (pt.z < minZ) minZ = pt.z;
                                if (pi > 0) {
                                  const prev = op.previewPts[pi - 1];
                                  opLen += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z);
                                }
                              }
                              const feed = Math.max(100, op.overrides.feedMmMin ?? opTool.feedMmMin);
                              const opSec = (opLen / feed) * 60;
                              return (
                                <span style={{ fontSize: 10.5, color: "var(--hc-muted, #9ca3af)" }}>
                                  · {formatDuration(opSec)} · Z {minZ.toFixed(1)}mm
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                          <button
                            disabled={opIdx === 0}
                            onClick={() => moveOperation(op.id, -1)}
                            title="Run Earlier"
                            style={{ background: "transparent", border: "none", color: opIdx === 0 ? "#475569" : "var(--hc-text, #e2e8f0)", cursor: opIdx === 0 ? "default" : "pointer", fontSize: 15, fontWeight: 700, padding: "2px 4px" }}
                          >
                            ↑
                          </button>
                          <button
                            disabled={opIdx === operations.length - 1}
                            onClick={() => moveOperation(op.id, 1)}
                            title="Run Later"
                            style={{ background: "transparent", border: "none", color: opIdx === operations.length - 1 ? "#475569" : "var(--hc-text, #e2e8f0)", cursor: opIdx === operations.length - 1 ? "default" : "pointer", fontSize: 15, fontWeight: 700, padding: "2px 4px" }}
                          >
                            ↓
                          </button>
                          {operations.length > 1 && (
                            <button
                              onClick={() => setOperations((ops) => ops.filter((x) => x.id !== op.id))}
                              title="Delete Operation"
                              style={{ background: "transparent", border: "none", color: "var(--hc-muted, #cbd5e1)", cursor: "pointer", fontSize: 15, fontWeight: 700, padding: "2px 4px" }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                      {(op.cutTimeSec !== undefined || op.restFromOpId) && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12, color: "var(--hc-muted, #cbd5e1)", paddingLeft: 28 }}>
                          {op.cutTimeSec !== undefined && (
                            <span>Cut {formatDuration(op.cutTimeSec)} · Rapid {formatDuration(op.rapidTimeSec ?? 0)}</span>
                          )}
                          {op.zMinMm !== undefined && (
                            <span style={{ color: "var(--hc-section-title, #93c5fd)", fontWeight: 600 }}>Z [{op.zMinMm.toFixed(1)}..{op.zMaxMm?.toFixed(1)}]</span>
                          )}
                          {op.restFromOpId && (
                            <span style={{ color: "#4ade80", fontWeight: 700 }}>Rest Machining</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Step 1: Endmill Type */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)" }}>1. Endmill Type</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button onClick={() => setShowAddTool(true)} style={UI.btnAccentSmall}>
                      + Add Endmill
                    </button>
                    <button onClick={() => updateActiveOp({ overrides: {} })} style={UI.btnSecondary}>
                      Reset Feeds
                    </button>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                  {(
                    [
                      ["Flat", "Flat Endmill"],
                      ["O-Flute", "O-Flute (Alu/Acrylic)"],
                      ["Ballnose", "Ballnose (3D)"],
                      ["Tapered", "Tapered Ballnose"],
                      ["V-Bit", "V-Bit"],
                      ["Engraving", "Engraving"],
                      ["Surfacing", "Surfacing"],
                    ] as [ToolCategory, string][]
                  ).map(([cat, lbl]) => {
                    const active = activeTool.category === cat;
                    return (
                      <button
                        key={cat}
                        onClick={() => {
                          const firstInCat = tools.find((t) => t.category === cat);
                          if (firstInCat) updateActiveOp({ toolNumber: firstInCat.number, overrides: {} });
                        }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 7,
                          padding: "5px 7px",
                          borderRadius: 6,
                          border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                          background: active ? "rgba(37,99,235,0.25)" : "var(--hc-subpanel-bg, #111419)",
                          color: "var(--hc-text, #f8fafc)",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <EndmillIcon category={cat} size={22} />
                        <span>{lbl}</span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6, background: "var(--hc-subpanel-bg, #111419)", border: "1px solid var(--hc-border, #262c36)", fontSize: 11, color: "var(--hc-muted, #cbd5e1)", lineHeight: 1.35 }}>
                  <EndmillIcon category={activeTool.category} size={28} />
                  <span>{TOOL_DESCRIPTIONS[activeTool.category]}</span>
                </div>

                {/* Step 2: Size (filtered by selected Endmill Type) */}
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--hc-section-title, #93c5fd)", marginTop: 4 }}>2. Size ({activeTool.category})</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {tools
                    .filter((t) => t.category === activeTool.category)
                    .map((t) => {
                      const active = t.number === activeTool.number;
                      const isCustom = customTools.some((ct) => ct.number === t.number);
                      return (
                        <div
                          key={t.number}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            borderRadius: 6,
                            border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                            background: active ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #111419)",
                          }}
                        >
                          <button
                            onClick={() => updateActiveOp({ toolNumber: t.number, overrides: {} })}
                            title={t.name}
                            style={{
                              padding: "5px 9px",
                              border: "none",
                              background: "transparent",
                              color: "var(--hc-text, #fff)",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {t.sizeLabel}
                          </button>
                          {isCustom && (
                            <button
                              type="button"
                              title={`Delete custom endmill ${t.name}`}
                              onClick={() => {
                                setCustomTools((ct) => ct.filter((x) => x.number !== t.number));
                                if (activeOp.toolNumber === t.number) {
                                  updateActiveOp({ toolNumber: tools[0].number, overrides: {} });
                                }
                              }}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: "var(--hc-muted, #9ca3af)",
                                padding: "4px 6px 4px 0",
                                fontSize: 11,
                                cursor: "pointer",
                              }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>

                {/* Step 3: Operation (Grouped by Machining Order) */}
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--hc-section-title, #93c5fd)", marginTop: 4 }}>3. Operation (Machining Order)</div>
                {(
                  [
                    {
                      stage: "A. Roughing — Remove Bulk Stock First",
                      color: "#fbbf24",
                      items: [
                        ["ReliefRough3D", "3D Roughing", "Bulk 3D clear"],
                        ["Adaptive2D", "2D Adaptive", "Fast trochoidal"],
                        ["AdaptiveOffset2D", "2D Offset+Arcs", "Smooth G2/G3"],
                      ],
                    },
                    {
                      stage: "B. 3D Finishing — Smooth Surface",
                      color: "#4ade80",
                      items: [
                        ["ReliefFinish3D", "3D Parallel", "Raster lines"],
                        ["Spiral3D", "3D Spiral", "Center-out spiral"],
                        ["SteepShallow3D", "3D Steep/Shallow", "Top + steep walls"],
                      ],
                    },
                    {
                      stage: "C. Detail & Corners — Fine Cleanup",
                      color: "#f472b6",
                      items: [
                        ["Pencil3D", "3D Pencil Valley", "Inside creases"],
                        ["VCarve", "True V-Carve", "Sharp V-grooves"],
                        ["PhotoVCarve", "PhotoVCarve", "Photo / litho"],
                      ],
                    },
                    {
                      stage: "D. 2D Pocket & Final Cutout",
                      color: "var(--hc-accent-secondary, #38bdf8)",
                      items: [
                        ["Pocket2D", "2D Pocket", "Flat pocket"],
                        ["Contour2D", "2D Contour+Tabs", "Final cutout"],
                        ["Drilling", "Peck Drilling", "Drill holes"],
                      ],
                    },
                    {
                      stage: "E. Woodworking & Specialty",
                      color: "#fbbf24",
                      items: [
                        ["Surfacing", "Spoilboard / Slab", "Flatten raster"],
                        ["Keyhole", "Keyhole Slot", "Safe retract"],
                        ["Fluted", "Fluted / Wave", "Ramped strokes"],
                      ],
                    },
                  ] as Array<{ stage: string; color: string; items: [StrategyKey, string, string][] }>
                ).map((grp) => (
                  <div key={grp.stage} style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 2 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: grp.color, letterSpacing: 0.2 }}>
                      {grp.stage}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                      {grp.items.map(([strat, lbl, sub]) => {
                        const active = activeOp.strategy === strat;
                        return (
                          <button
                            key={strat}
                            onClick={() =>
                              updateActiveOp({
                                strategy: strat,
                                name: `${activeOp.name.split(":")[0]}: ${lbl}`,
                                stockToLeaveMm: strat === "ReliefRough3D" ? 0.6 : 0,
                              })
                            }
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 7,
                              padding: "5px 7px",
                              borderRadius: 6,
                              border: active ? `1px solid ${grp.color}` : "1px solid var(--hc-border-strong, #30363d)",
                              background: active ? "rgba(22,163,74,0.2)" : "var(--hc-subpanel-bg, #111419)",
                              color: "var(--hc-text, #f8fafc)",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <ToolpathIcon strategy={strat} size={24} />
                            <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                              <span>{lbl}</span>
                              <span style={{ fontSize: 9, color: "var(--hc-muted, #9ca3af)", fontWeight: 400 }}>{sub}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6, background: "var(--hc-subpanel-bg, #111419)", border: "1px solid var(--hc-border, #262c36)", fontSize: 11, color: "var(--hc-muted, #cbd5e1)", lineHeight: 1.35 }}>
                  <ToolpathIcon strategy={activeOp.strategy} size={28} />
                  <span>{STRATEGY_DESCRIPTIONS[activeOp.strategy]}</span>
                </div>
              </div>

              {/* Customizable Cut Profiles (Collapsible) */}
              <div style={UI.panel}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowCutProfiles((v) => !v)}
                    style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", gap: 5, ...UI.sectionTitle }}
                  >
                    <span>{showCutProfiles ? "▾" : "▸"} Cut Profiles ({cutProfiles.length})</span>
                  </button>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      onClick={() => {
                        setShowCutProfiles(true);
                        setEditingProfile({
                          id: `prof-${Date.now()}`,
                          label: `My ${job.material} Profile`,
                          feedMmMin: activeTool.feedMmMin,
                          stepdownMm: activeTool.stepdownMm,
                          rpm: activeTool.rpm,
                          stepoverPct: activeTool.stepoverPct,
                          stockToLeaveMm: activeOp.stockToLeaveMm,
                        });
                      }}
                      style={UI.btnAccentSmall}
                    >
                      + Save Current
                    </button>
                    {showCutProfiles && (
                      <button
                        onClick={() => {
                          setCutProfiles(DEFAULT_CUT_PROFILES);
                          setEditingProfile(null);
                        }}
                        title="Restore default profiles"
                        style={{ ...UI.btnSecondary, padding: "4px 6px" }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {showCutProfiles && (
                  <>

                {editingProfile && (
                  <div style={{ ...UI.subPanel, display: "flex", flexDirection: "column", gap: 6, fontSize: 11 }}>
                    <input
                      type="text"
                      value={editingProfile.label}
                      placeholder="Profile name..."
                      onChange={(e) => setEditingProfile({ ...editingProfile, label: e.target.value })}
                      style={UI.input}
                    />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                      <label style={UI.label}>
                        Feed (mm/min)
                        <NumericInput min={100} max={10000} decimals={0} value={editingProfile.feedMmMin} onChange={(v) => setEditingProfile({ ...editingProfile, feedMmMin: v })} style={{ ...UI.input, marginTop: 2, padding: "4px 6px" }} />
                      </label>
                      <label style={UI.label}>
                        Stepdown (mm)
                        <NumericInput min={0.1} max={15} decimals={2} value={editingProfile.stepdownMm} onChange={(v) => setEditingProfile({ ...editingProfile, stepdownMm: v })} style={{ ...UI.input, marginTop: 2, padding: "4px 6px" }} />
                      </label>
                      <label style={UI.label}>
                        Spindle (RPM)
                        <NumericInput min={5000} max={30000} decimals={0} value={editingProfile.rpm} onChange={(v) => setEditingProfile({ ...editingProfile, rpm: v })} style={{ ...UI.input, marginTop: 2, padding: "4px 6px" }} />
                      </label>
                      <label style={UI.label}>
                        Stepover (%)
                        <NumericInput min={1} max={90} decimals={0} value={editingProfile.stepoverPct} onChange={(v) => setEditingProfile({ ...editingProfile, stepoverPct: v })} style={{ ...UI.input, marginTop: 2, padding: "4px 6px" }} />
                      </label>
                    </div>
                    <label style={UI.label}>
                      Stock to Leave (mm)
                      <NumericInput min={0} max={5} decimals={2} value={editingProfile.stockToLeaveMm} onChange={(v) => setEditingProfile({ ...editingProfile, stockToLeaveMm: v })} style={{ ...UI.input, marginTop: 2, padding: "4px 6px" }} />
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                      <button
                        onClick={() => {
                          const cleanLabel = editingProfile.label.trim() || "Custom Profile";
                          const saved = { ...editingProfile, label: cleanLabel };
                          setCutProfiles((prev) =>
                            prev.some((x) => x.id === saved.id)
                              ? prev.map((x) => (x.id === saved.id ? saved : x))
                              : [...prev, saved]
                          );
                          updateActiveOp({
                            overrides: {
                              ...activeOp.overrides,
                              feedMmMin: saved.feedMmMin,
                              stepdownMm: saved.stepdownMm,
                              rpm: saved.rpm,
                              stepoverPct: saved.stepoverPct,
                            },
                            stockToLeaveMm: saved.stockToLeaveMm,
                          });
                          setEditingProfile(null);
                        }}
                        style={{ ...UI.btnAccentSmall, background: "#16a34a", padding: "6px" }}
                      >
                        Save &amp; Apply
                      </button>
                      <button onClick={() => setEditingProfile(null)} style={UI.btnSecondary}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                  {cutProfiles.map((pr) => (
                    <div
                      key={pr.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "4px 6px",
                        borderRadius: 6,
                        border: "1px solid var(--hc-border-strong, #30363d)",
                        background: "var(--hc-subpanel-bg, #111419)",
                        gap: 3,
                      }}
                    >
                      <button
                        onClick={() =>
                          updateActiveOp({
                            overrides: {
                              ...activeOp.overrides,
                              feedMmMin: pr.feedMmMin,
                              stepdownMm: pr.stepdownMm,
                              rpm: pr.rpm,
                              stepoverPct: pr.stepoverPct,
                            },
                            stockToLeaveMm: pr.stockToLeaveMm,
                          })
                        }
                        title={`${pr.feedMmMin} mm/min · ${pr.stepdownMm}mm Z · ${pr.stepoverPct}% · ${pr.rpm} RPM`}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          textAlign: "left",
                          background: "transparent",
                          border: "none",
                          color: "var(--hc-text, #e2e8f0)",
                          fontSize: 11,
                          fontWeight: 500,
                          cursor: "pointer",
                          padding: "2px 0",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {pr.label}
                      </button>
                      <button
                        onClick={() => setEditingProfile({ ...pr })}
                        title="Edit Profile"
                        style={{ background: "transparent", border: "none", color: "var(--hc-section-title, #93c5fd)", cursor: "pointer", fontSize: 10, padding: "0 2px" }}
                      >
                        ✎
                      </button>
                      {cutProfiles.length > 1 && (
                        <button
                          onClick={() => setCutProfiles((prev) => prev.filter((x) => x.id !== pr.id))}
                          title="Delete Profile"
                          style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", fontSize: 10, padding: "0 2px" }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                </>
                )}
              </div>

              {/* Live Cut Telemetry & Safety Badge */}
              {(() => {
                const flutes = activeTool.category === "O-Flute" || activeTool.category === "V-Bit" || activeTool.category === "Engraving" ? 1 : 2;
                const chipLoad = activeTool.feedMmMin / Math.max(1, activeTool.rpm * flutes);
                const stepoverMm = activeTool.diameterMm * (activeTool.stepoverPct / 100);
                const mrr = (activeTool.feedMmMin * activeTool.stepdownMm * stepoverMm) / 1000;
                const r = activeTool.diameterMm * 0.5;
                const isBall = activeTool.category === "Ballnose" || activeTool.category === "Tapered";
                const scallop = isBall && stepoverMm < activeTool.diameterMm
                  ? r - Math.sqrt(Math.max(0, r * r - (stepoverMm * 0.5) ** 2))
                  : 0;
                const maxSafeChip = job.material === "Aluminum6061" ? 0.045 : job.material === "AcrylicHdpe" ? 0.07 : 0.12;
                const status =
                  chipLoad > maxSafeChip * 1.4 || activeTool.stepdownMm > activeTool.diameterMm * 1.1
                    ? { label: "Too Heavy", color: "#f87171", bg: "rgba(239,68,68,0.16)" }
                    : chipLoad > maxSafeChip || activeTool.stepdownMm > activeTool.diameterMm * 0.75
                    ? { label: "Aggressive", color: "#fbbf24", bg: "rgba(245,158,11,0.16)" }
                    : { label: "Safe Cut", color: "#4ade80", bg: "rgba(34,197,94,0.16)" };
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, fontSize: 11 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 600, color: "var(--hc-section-title, #93c5fd)" }}>Cut Telemetry & Safety</span>
                      <span style={{ padding: "2px 8px", borderRadius: 999, background: status.bg, color: status.color, fontWeight: 700, fontSize: 10 }}>
                        {status.label}
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, color: "var(--hc-muted, #cbd5e1)" }}>
                      <div><span style={{ color: "var(--hc-muted, #8b949e)" }}>Chip Load:</span><br /><strong>{chipLoad.toFixed(3)}</strong> mm/t</div>
                      <div><span style={{ color: "var(--hc-muted, #8b949e)" }}>MRR:</span><br /><strong>{mrr.toFixed(1)}</strong> cm³/m</div>
                      <div><span style={{ color: "var(--hc-muted, #8b949e)" }}>Scallop:</span><br /><strong>{isBall ? `${scallop.toFixed(3)} mm` : "Flat"}</strong></div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--hc-muted, #9ca3af)" }}>
                        <span>Stepover Overlap ({activeTool.stepoverPct}% = {stepoverMm.toFixed(2)} mm)</span>
                        <span>{activeTool.stepoverPct <= 12 ? "Fine Finish" : activeTool.stepoverPct <= 35 ? "Balanced" : "Fast Rough"}</span>
                      </div>
                      <div style={{ height: 5, borderRadius: 999, background: "var(--hc-subpanel-bg, #111419)", overflow: "hidden" }}>
                        <div style={{ width: `${Math.min(100, (activeTool.stepoverPct / 60) * 100)}%`, height: "100%", background: activeTool.stepoverPct <= 15 ? "#22c55e" : activeTool.stepoverPct <= 35 ? "var(--hc-accent-secondary, #38bdf8)" : "#f59e0b" }} />
                      </div>
                    </div>
                    {(() => {
                      const flutes = activeTool.category === "O-Flute" ? 1 : 2;
                      const chipLoadMm = activeTool.feedMmMin / Math.max(1, activeTool.rpm * flutes);
                      const [minCl, maxCl] =
                        job.material === "Aluminum6061"
                          ? [0.015, 0.06]
                          : job.material === "AcrylicHdpe"
                          ? [0.04, 0.14]
                          : [0.025, 0.16];
                      const status =
                        chipLoadMm < minCl
                          ? { text: "Low (Rubbing / Heat Risk)", color: "#f59e0b" }
                          : chipLoadMm > maxCl
                          ? { text: "High (Bit Overload Risk)", color: "#f87171" }
                          : { text: "Optimal Chip Load", color: "#4ade80" };
                      return (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10.5, borderTop: "1px solid var(--hc-border, #262c36)", paddingTop: 5 }}>
                          <span style={{ color: "var(--hc-muted, #94a3b8)" }}>
                            Chip Load: <strong style={{ color: "#f8fafc" }}>{chipLoadMm.toFixed(3)} mm/tooth</strong>
                          </span>
                          <span style={{ color: status.color, fontWeight: 700 }}>{status.text}</span>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* Per-Operation 2D Sketch / Region Filter */}
              {(activeOp.strategy === "Contour2D" ||
                activeOp.strategy === "Pocket2D" ||
                activeOp.strategy === "Adaptive2D" ||
                activeOp.strategy === "AdaptiveOffset2D" ||
                activeOp.strategy === "VCarve") &&
                (resolvedVectorShapes.length > 0 || resolvedSketchRegions.length > 0) && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)" }}>
                        Target Sketches / Regions
                      </span>
                      <button
                        type="button"
                        onClick={() => updateActiveOp({ selectedSketchIds: undefined })}
                        style={{ background: "transparent", border: "none", color: !activeOp.selectedSketchIds?.length ? "#4ade80" : "#94a3b8", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
                      >
                        {!activeOp.selectedSketchIds?.length ? "✓ All Matching" : "Reset to All"}
                      </button>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {resolvedSketchRegions
                        .filter((r) => r.sketchPlane === "XY")
                        .map((reg) => {
                          const picked = Boolean(activeOp.selectedSketchIds?.includes(reg.id));
                          return (
                            <button
                              key={reg.id}
                              type="button"
                              onClick={() => {
                                const cur = activeOp.selectedSketchIds ?? [];
                                const next = cur.includes(reg.id) ? cur.filter((x) => x !== reg.id) : [...cur, reg.id];
                                updateActiveOp({ selectedSketchIds: next.length > 0 ? next : undefined });
                              }}
                              style={{
                                padding: "3px 7px",
                                borderRadius: 4,
                                border: `1px solid ${picked ? "#0696d7" : "#334155"}`,
                                background: picked ? "rgba(6, 150, 215, 0.25)" : "#0f172a",
                                color: picked ? "#ffffff" : "#94a3b8",
                                fontSize: 10,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              {picked ? "✓ " : ""}{reg.name}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

              <div style={{ display: "flex", flexDirection: "column", gap: 11, padding: 12, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8 }}>
                <SliderRow label="Stepover" hint="Sideways step between passes (8% = smooth 3D finish)." unit="%" min={4} max={60} step={1} value={activeTool.stepoverPct} onChange={(v) => updateActiveOp({ overrides: { ...activeOp.overrides, stepoverPct: v } })} />
                <SliderRow label="Stepdown" hint="Maximum depth cut per pass." unit="mm" min={0.2} max={8} step={0.1} value={activeTool.stepdownMm} onChange={(v) => updateActiveOp({ overrides: { ...activeOp.overrides, stepdownMm: v } })} />
                <SliderRow label="Feed Rate" hint="Horizontal cutting speed across the material." unit="mm/min" min={200} max={5000} step={50} value={activeTool.feedMmMin} onChange={(v) => updateActiveOp({ overrides: { ...activeOp.overrides, feedMmMin: v } })} />
                <SliderRow label="Spindle Speed" hint="Router/spindle rotation speed." unit="RPM" min={8000} max={24000} step={500} value={activeTool.rpm} onChange={(v) => updateActiveOp({ overrides: { ...activeOp.overrides, rpm: v } })} />
                <SliderRow label="Stock to Leave" hint="Material left behind for a later finishing pass." unit="mm" min={0} max={2} step={0.05} value={activeOp.stockToLeaveMm} onChange={(v) => updateActiveOp({ stockToLeaveMm: v })} />
                {(activeOp.strategy === "VCarve" || activeOp.strategy === "Pocket2D" || activeOp.strategy === "Contour2D") && (
                  <SliderRow
                    label="Start Depth (Inlay Plug)"
                    hint="Shift cut downward below Z=0 (used for tapered V-Carve Inlay male plugs)."
                    unit="mm"
                    min={0}
                    max={Math.max(10, job.thicknessMm * 0.8)}
                    step={0.1}
                    value={activeOp.startDepthMm ?? 0}
                    onChange={(v) => updateActiveOp({ startDepthMm: v })}
                  />
                )}
              </div>

              {/* Rest Machining & Tabs/Ramp Entry */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, fontSize: 12 }}>
                <div>
                  <label style={{ color: "var(--hc-section-title, #93c5fd)", fontSize: 11, fontWeight: 600 }}>Rest Machining (Skip Air Cuts)</label>
                  <select
                    value={activeOp.restFromOpId ?? ""}
                    onChange={(e) => updateActiveOp({ restFromOpId: e.target.value || null })}
                    style={{ width: "100%", marginTop: 3, padding: 6, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 6, fontSize: 11 }}
                  >
                    <option value="">Disabled (Carve Full Region)</option>
                    {operations
                      .filter((o) => o.id !== activeOp.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          Rest from: {o.name}
                        </option>
                      ))}
                  </select>
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(activeOp.rampEnabled)}
                    onChange={(e) => updateActiveOp({ rampEnabled: e.target.checked })}
                  />
                  Ramp Entry (Avoid straight vertical plunges)
                </label>

                {(activeOp.strategy === "Contour2D" || activeOp.strategy === "Pocket2D" || activeOp.strategy === "Adaptive2D") && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--hc-border, #262c36)", paddingTop: 6 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11, fontWeight: 600, color: "var(--hc-section-title, #93c5fd)" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(activeOp.tabsEnabled)}
                        onChange={(e) => updateActiveOp({ tabsEnabled: e.target.checked })}
                      />
                      Holding Tabs (Keep cutout attached)
                    </label>
                    {activeOp.tabsEnabled && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11 }}>
                        <label style={{ color: "var(--hc-muted, #9ca3af)" }}>
                          Tab Count
                          <NumericInput
                            min={1}
                            max={12}
                            decimals={0}
                            value={activeOp.tabCount ?? 4}
                            onChange={(v) => updateActiveOp({ tabCount: Math.round(v) })}
                            style={{ width: "100%", marginTop: 2, padding: 4, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 4 }}
                          />
                        </label>
                        <label style={{ color: "var(--hc-muted, #9ca3af)" }}>
                          Tab Height (mm)
                          <NumericInput
                            min={0.5}
                            max={10}
                            decimals={1}
                            value={activeOp.tabHeightMm ?? 2.5}
                            onChange={(v) => updateActiveOp({ tabHeightMm: v })}
                            style={{ width: "100%", marginTop: 2, padding: 4, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 4 }}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {computing && (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--hc-section-title, #93c5fd)" }}>
                    <span>{calcLabel || "Calculating..."}</span>
                    <span>{calcProgress}%</span>
                  </div>
                  <div style={{ height: 7, borderRadius: 999, background: "var(--hc-panel-bg, #1e293b)", overflow: "hidden" }}>
                    <div style={{ width: `${calcProgress}%`, height: "100%", background: "#22c55e", transition: "width 150ms ease" }} />
                  </div>
                </div>
              )}

              {(() => {
                const limitWarnings = getMachineLimitWarnings(job, activeTool, machineProfile);
                if (limitWarnings.length === 0) return null;
                return (
                  <div style={{ padding: "8px 10px", borderRadius: 7, background: "rgba(239,68,68,0.14)", border: "1px solid #7f1d1d", fontSize: 11, color: "#fca5a5", display: "flex", flexDirection: "column", gap: 2 }}>
                    <strong style={{ color: "#f87171" }}>Machine Limit Warning ({machineProfile.name}):</strong>
                    {limitWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                );
              })()}

              <button
                disabled={computing}
                onClick={handleComputeAndSimulateAll}
                style={{ ...UI.btnSuccess, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: computing ? "var(--hc-border-strong, #374151)" : "#16a34a" }}
              >
                <DesignIcon name="play" size={15} />
                <span>{computing ? "Calculating..." : "Calculate & Simulate"}</span>
              </button>
            </>
          )}

          {step === "simulate" && (
            <>
              <div style={UI.pageHeader}>
                <h3 style={UI.pageTitle}>CNC Simulation & Telemetry</h3>
              </div>
              {allTaggedPts.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--hc-muted, #8b949e)" }}>Click "Calculate & Simulate" in Toolpaths first.</p>
              ) : (
                <>
                  {(() => {
                    const segIdx = Math.min(
                      allTaggedPts.length - 1,
                      Math.floor((simProgress / 100) * (allTaggedPts.length - 1))
                    );
                    const cur = allTaggedPts[segIdx];
                    const gcodeLine = cur.rapid
                      ? `G0 X${cur.x.toFixed(2)} Y${cur.y.toFixed(2)} Z${cur.z.toFixed(2)}`
                      : `G1 X${cur.x.toFixed(2)} Y${cur.y.toFixed(2)} Z${cur.z.toFixed(2)} F${cur.feedMmMin}`;
                    const totalCollisions = simCollisions.length + clampCollisions.length;
                    const remainingSec = Math.max(0, totalTimeSec * (1 - simProgress / 100));
                    return (
                      <div style={{ padding: 11, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, fontSize: 13, lineHeight: 1.65 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                          <strong style={{ color: "var(--hc-section-title, #93c5fd)", fontSize: 13 }}>{cur.opName}</strong>
                          <span style={{ fontSize: 12, color: "var(--hc-muted, #cbd5e1)" }}>Ø{cur.toolDiamMm}mm · {cur.rpm} RPM</span>
                        </div>
                        <div style={{ padding: "5px 7px", borderRadius: 5, background: "var(--hc-bg, #0d1117)", border: "1px solid var(--hc-border, #262c36)", fontFamily: "monospace", fontSize: 12, color: cur.rapid ? "#fbbf24" : "var(--hc-accent-secondary, #38bdf8)", marginBottom: 5 }}>
                          {gcodeLine}
                        </div>
                        <div>
                          <strong>Segment:</strong> {segIdx + 1} / {allTaggedPts.length.toLocaleString()}
                        </div>
                        <div>
                          <strong>Remaining Time:</strong>{" "}
                          <span style={{ color: "var(--hc-section-title, #93c5fd)", fontWeight: 700 }}>{formatHoursMinutes(remainingSec)}</span>{" "}
                          <span style={{ fontSize: 12, color: "var(--hc-muted, #9ca3af)" }}>(Total {formatHoursMinutes(totalTimeSec)})</span>
                        </div>
                        <div>
                          <strong>Safety Check:</strong>{" "}
                          <span style={{ color: totalCollisions === 0 ? "#4ade80" : "#f87171", fontWeight: 600 }}>
                            {totalCollisions === 0 ? "✓ 0 Collisions / Gouges" : `⚠ ${totalCollisions} Warning(s)`}
                          </span>
                        </div>
                        {clampCollisions.length > 0 && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "#fca5a5" }}>
                            {clampCollisions.map((msg, i) => (
                              <div key={i}>• {msg}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Timeline + Jump to Operation */}
                  <div style={{ padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--hc-muted, #9ca3af)" }}>
                      <span>Timeline ({simProgress.toFixed(1)}%)</span>
                      <span>Speed: {simSpeed}×</span>
                    </div>
                    <input type="range" min={0} max={100} step={0.1} value={simProgress} onChange={(e) => setSimProgress(Number(e.target.value))} style={{ accentColor: "var(--hc-accent, #3b82f6)" }} />
                    {opStartMarkers.length > 1 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {opStartMarkers.map((m, idx) => (
                          <button
                            key={m.opId}
                            onClick={() => {
                              setSimPlaying(false);
                              setSimProgress(m.pct);
                            }}
                            style={{ padding: "4px 8px", fontSize: 12, borderRadius: 5, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-section-title, #93c5fd)", fontWeight: 600, cursor: "pointer" }}
                          >
                            Jump Op {idx + 1}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr 1fr 1fr", gap: 4 }}>
                      <button onClick={() => { setSimPlaying(false); setSimProgress((p) => Math.max(0, p - 2)); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, padding: 7, borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #e6edf3)", fontSize: 11, cursor: "pointer" }}>
                        <DesignIcon name="stepBack" size={13} />
                        <span>-2%</span>
                      </button>
                      <button onClick={() => setSimPlaying((p) => !p)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: 7, borderRadius: 6, border: "none", background: "var(--hc-accent, #2563eb)", color: "#fff", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                        <DesignIcon name={simPlaying ? "pause" : "play"} size={14} />
                        <span>{simPlaying ? "Pause" : "Play"}</span>
                      </button>
                      <button onClick={() => { setSimPlaying(false); setSimProgress((p) => Math.min(100, p + 2)); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, padding: 7, borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #e6edf3)", fontSize: 11, cursor: "pointer" }}>
                        <span>+2%</span>
                        <DesignIcon name="stepForward" size={13} />
                      </button>
                      <button onClick={() => { setSimPlaying(false); setSimProgress(0); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, padding: 7, borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #111419)", color: "var(--hc-muted, #9ca3af)", fontSize: 11, cursor: "pointer" }}>
                        <DesignIcon name="reset" size={13} />
                        <span>Reset</span>
                      </button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 4 }}>
                      {[0.5, 1, 3, 10].map((sp) => (
                        <button
                          key={sp}
                          onClick={() => setSimSpeed(sp)}
                          style={{
                            padding: "4px",
                            borderRadius: 5,
                            border: simSpeed === sp ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                            background: simSpeed === sp ? "var(--hc-panel-bg, #1e293b)" : "var(--hc-subpanel-bg, #111419)",
                            color: "var(--hc-text, #e2e8f0)",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Stock Inspection: Heatmap, Overlay & Cross-Section */}
                  <div style={{ padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }}>
                    <div style={{ fontWeight: 600, color: "var(--hc-section-title, #93c5fd)" }}>Stock Inspection</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                      <ToolTileButton
                        icon="materialView"
                        label="Material View"
                        active={simColorMode === "stock"}
                        onClick={() => setSimColorMode("stock")}
                      />
                      <ToolTileButton
                        icon="heatmap"
                        label="Stock Heatmap"
                        active={simColorMode === "heatmap"}
                        onClick={() => setSimColorMode("heatmap")}
                      />
                    </div>
                    {simColorMode === "heatmap" && (
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "5px 8px", borderRadius: 5, background: "var(--hc-subpanel-bg, #111419)", fontWeight: 600 }}>
                        <span style={{ color: "var(--hc-accent-secondary, #60a5fa)" }}>■ Uncut Stock</span>
                        <span style={{ color: "#4ade80" }}>■ On Target</span>
                        <span style={{ color: "#f87171" }}>■ Gouge</span>
                      </div>
                    )}

                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                      <input type="checkbox" checked={simTargetOverlay} onChange={(e) => setSimTargetOverlay(e.target.checked)} />
                      Target Design Overlay (Blue)
                    </label>
                    {simTargetOverlay && (
                      <SliderRow label="Overlay Opacity" unit="%" min={10} max={90} step={5} value={Math.round(simTargetOpacity * 100)} onChange={(v) => setSimTargetOpacity(v / 100)} />
                    )}

                    <div style={{ borderTop: "1px solid var(--hc-border, #262c36)", paddingTop: 6, display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
                        <span style={{ color: "var(--hc-muted, #9ca3af)" }}>Cross-Section Slice</span>
                        <div style={{ display: "flex", gap: 4 }}>
                          {(
                            [
                              ["none", "Off", "sliceOff"],
                              ["x", "X", "sliceX"],
                              ["y", "Y", "sliceY"],
                            ] as const
                          ).map(([ax, lbl, ic]) => (
                            <button
                              key={ax}
                              onClick={() => setSimSliceAxis(ax)}
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 11, borderRadius: 5, border: simSliceAxis === ax ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)", background: simSliceAxis === ax ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #111419)", color: "var(--hc-text, #fff)", fontWeight: 600, cursor: "pointer" }}
                            >
                              <DesignIcon name={ic} size={13} />
                              <span>{lbl}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      {simSliceAxis !== "none" && (
                        <SliderRow label={`Slice ${simSliceAxis.toUpperCase()} Position`} unit="%" min={5} max={95} step={1} value={simSlicePct} onChange={setSimSlicePct} />
                      )}
                    </div>
                  </div>

                  {/* Clamps & Toolpath Visibility */}
                  <div style={{ padding: 10, background: "var(--hc-panel-bg, #1a1f28)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
                    <div style={{ fontWeight: 600, color: "var(--hc-section-title, #93c5fd)" }}>Display & Clamps</div>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                      <input type="checkbox" checked={clampsEnabled} onChange={(e) => setClampsEnabled(e.target.checked)} />
                      Show Hold-Down Clamp Zones
                    </label>
                    {clampsEnabled && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11 }}>
                        <select value={clampPreset} onChange={(e) => setClampPreset(e.target.value as "corners" | "edges")} style={{ padding: 4, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 4 }}>
                          <option value="corners">4 Corner Clamps</option>
                          <option value="edges">Front/Back Edges</option>
                        </select>
                        <NumericInput min={2} max={30} decimals={1} value={clampHeightMm} onChange={setClampHeightMm} title="Clamp Height (mm)" style={{ padding: 4, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 4 }} />
                      </div>
                    )}
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                      <input type="checkbox" checked={showCutLines} onChange={(e) => setShowCutLines(e.target.checked)} />
                      Show Cut Toolpaths (Blue)
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                      <input type="checkbox" checked={showRapidLines} onChange={(e) => setShowRapidLines(e.target.checked)} />
                      Show Rapid Moves (Orange)
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 11 }}>
                      <input type="checkbox" checked={showSimTool} onChange={(e) => setShowSimTool(e.target.checked)} />
                      Show Animated Spindle Tool
                    </label>
                  </div>
                </>
              )}
              <button onClick={() => setStep("export")} style={UI.btnPrimary}>
                Next: Export G-Code →
              </button>
            </>
          )}

          {step === "export" && (
            <>
              <div style={UI.pageHeader}>
                <h3 style={UI.pageTitle}>Post-Processor & G-Code</h3>
                <span style={{ fontSize: 10, color: "#4ade80", fontWeight: 600 }}>Auto-Saved</span>
              </div>

              <div style={{ ...UI.panel, fontSize: 12 }}>
                <div>
                  <label style={{ color: "var(--hc-muted, #9ca3af)", fontSize: 11 }}>Machine Firmware / Post-Processor</label>
                  <select
                    value={dialect}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDialect(val);
                      const cp = customPosts.find((p) => p.id === val);
                      if (cp) setGcodeExt(cp.fileExt);
                    }}
                    style={{ ...UI.input, marginTop: 3 }}
                  >
                    <optgroup label="Built-In Post-Processors">
                      <option value="Grbl">GRBL (Shapeoko / 3018 / X-Carve)</option>
                      <option value="Marlin">Marlin (MPCNC / LowRider)</option>
                      <option value="LinuxCnc">LinuxCNC</option>
                      <option value="Mach34">Mach3 / Mach4</option>
                      <option value="Masso">Masso G3</option>
                      <option value="FanucIso">Generic Fanuc / ISO</option>
                    </optgroup>
                    {customPosts.length > 0 && (
                      <optgroup label="Custom Post-Processors">
                        {customPosts.map((cp) => (
                          <option key={cp.id} value={cp.id}>{cp.name} (.{cp.fileExt})</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div>
                    <label style={{ color: "var(--hc-muted, #9ca3af)", fontSize: 11 }}>File Extension</label>
                    <select value={gcodeExt} onChange={(e) => setGcodeExt(e.target.value)} style={{ width: "100%", marginTop: 3, padding: 7, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 6 }}>
                      <option value="gcode">.gcode</option>
                      <option value="nc">.nc</option>
                      <option value="ngc">.ngc (LinuxCNC)</option>
                      <option value="tap">.tap (Mach3)</option>
                      <option value="cnc">.cnc</option>
                      <option value="txt">.txt</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ color: "var(--hc-muted, #9ca3af)", fontSize: 11 }}>Safe Retract Z (mm)</label>
                    <NumericInput
                      min={1}
                      max={100}
                      decimals={1}
                      value={exportSafeZ}
                      onChange={setExportSafeZ}
                      style={{ width: "100%", boxSizing: "border-box", marginTop: 3, padding: 7, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 6 }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ color: "var(--hc-muted, #9ca3af)", fontSize: 11 }}>Program / File Name</label>
                  <input
                    type="text"
                    value={exportProgramName}
                    onChange={(e) => setExportProgramName(e.target.value)}
                    style={{ width: "100%", boxSizing: "border-box", marginTop: 3, padding: 7, background: "var(--hc-subpanel-bg, #111419)", color: "#fff", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 6 }}
                  />
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", paddingTop: 2 }}>
                  <input type="checkbox" checked={exportEmitM6} onChange={(e) => setExportEmitM6(e.target.checked)} />
                  Emit M6 Tool Change Commands
                </label>
              </div>

              <div style={{ ...UI.subPanel, display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--hc-muted, #cbd5e1)" }}>
                <span><strong>{gcodeLineCount.toLocaleString()}</strong> lines · <strong>{gcodeSizeLabel}</strong></span>
                <span><strong>{operations.filter((o) => o.enabled).length}</strong> op(s) · <strong>{formatHoursMinutes(totalTimeSec)}</strong></span>
              </div>

              <textarea
                readOnly
                value={gcodePreviewText}
                style={{ flex: 1, minHeight: 160, background: "var(--hc-bg, #0b0e13)", color: "var(--hc-section-title, #93c5fd)", border: "1px solid var(--hc-border, #262c36)", borderRadius: 8, padding: 10, fontFamily: "monospace", fontSize: 12 }}
              />
              {lastSavedMsg && (
                <div style={{ fontSize: 11, color: "#4ade80", wordBreak: "break-all" }}>{lastSavedMsg}</div>
              )}
              <button disabled={!gcodeText} onClick={handleDownloadGcode} style={{ ...UI.btnSuccess, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 0, background: gcodeText ? "#16a34a" : "var(--hc-border-strong, #374151)" }}>
                <DesignIcon name="navExport" size={16} />
                <span>Save Combined G-Code (.{gcodeExt})...</span>
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <ToolTileButton
                  icon="splitTool"
                  label={`Split by Tool (.${gcodeExt})`}
                  disabled={!gcodeText}
                  onClick={handleSplitExportByTool}
                />
                <ToolTileButton
                  icon="setupSheet"
                  label="Setup Sheet (.html)"
                  onClick={handleExportSetupSheet}
                />
              </div>
            </>
          )}

          {step === "settings" && (
            <>
              <div style={UI.pageHeader}>
                <h3 style={{ ...UI.pageTitle, display: "flex", alignItems: "center", gap: 8 }}>
                  <DesignIcon name="settings" size={18} />
                  <span>Settings</span>
                </h3>
              </div>

              {/* Category Sub-Tabs */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 4, background: "var(--hc-subpanel-bg, #0d1015)", padding: 4, borderRadius: 8, border: "1px solid var(--hc-border, #262c36)" }}>
                {(
                  [
                    ["themes", "Themes"],
                    ["machine", "Machine"],
                    ["posts", "Posts"],
                    ["app", "General"],
                  ] as const
                ).map(([tid, lbl]) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSettingsTab(tid)}
                    style={{
                      padding: "6px 4px",
                      borderRadius: 6,
                      border: "none",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      background: settingsTab === tid ? "var(--hc-accent, #2563eb)" : "transparent",
                      color: settingsTab === tid ? "#fff" : "var(--hc-muted, #9ca3af)",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Theme Picker */}
              {settingsTab === "themes" && (
              <div style={UI.panel}>
                <span style={UI.sectionTitle}>Color Theme</span>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {(Object.values(THEMES) as typeof THEMES[ThemeId][]).map((t) => {
                    const selected = themeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setThemeId(t.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "9px 10px",
                          borderRadius: 8,
                          border: selected ? `2px solid ${t.accentSecondary}` : "1px solid var(--hc-border-strong, #30363d)",
                          background: selected ? t.panelBg : "var(--hc-subpanel-bg, #111419)",
                          color: selected ? t.text : "var(--hc-text, #f1f5f9)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>{t.name}</span>
                          <span style={{ fontSize: 11, color: selected ? t.textMuted : "var(--hc-muted, #9ca3af)" }}>{t.subtitle}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          {t.swatches.map((hex, i) => (
                            <span
                              key={i}
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 4,
                                background: hex,
                                border: "1px solid rgba(255,255,255,0.22)",
                              }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Custom Post-Processors */}
              {settingsTab === "posts" && (
              <div style={UI.panel}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={UI.sectionTitle}>Custom Post-Processors ({customPosts.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      const id = `custom-${Date.now()}`;
                      const next: CustomPostProcessor = {
                        ...DEFAULT_CUSTOM_POST_TEMPLATE,
                        id,
                        name: `Custom Post ${customPosts.length + 1}`,
                      };
                      setCustomPosts((ps) => [...ps, next]);
                      setEditingPostId(id);
                    }}
                    style={UI.btnAccentSmall}
                  >
                    + New Post
                  </button>
                </div>

                {customPosts.length === 0 ? (
                  <div style={{ fontSize: 11, color: "var(--hc-muted, #9ca3af)" }}>
                    Create custom G-code headers, footers, comment styles, and line numbering for your CNC controller.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {customPosts.map((cp) => (
                      <div
                        key={cp.id}
                        onClick={() => setEditingPostId(cp.id === editingPostId ? "" : cp.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          borderRadius: 6,
                          cursor: "pointer",
                          border: editingPostId === cp.id ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border, #262c36)",
                          background: "var(--hc-subpanel-bg, #111419)",
                          fontSize: 12,
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>{cp.name} <span style={{ fontSize: 10, color: "var(--hc-muted, #9ca3af)" }}>({cp.baseDialect} · .{cp.fileExt})</span></span>
                        <div style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              setDialect(cp.id);
                              setGcodeExt(cp.fileExt);
                              setLastSavedMsg(`Active post: ${cp.name}`);
                            }}
                            style={{ ...UI.btnSecondary, padding: "2px 6px", fontSize: 10 }}
                          >
                            {dialect === cp.id ? "Active" : "Use"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomPosts((ps) => ps.filter((x) => x.id !== cp.id));
                              if (editingPostId === cp.id) setEditingPostId("");
                              if (dialect === cp.id) setDialect("Grbl");
                            }}
                            style={{ background: "transparent", border: "none", color: "var(--hc-muted, #9ca3af)", cursor: "pointer" }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(() => {
                  const ep = customPosts.find((p) => p.id === editingPostId);
                  if (!ep) return null;
                  const patchPost = (patch: Partial<CustomPostProcessor>) =>
                    setCustomPosts((ps) => ps.map((x) => (x.id === ep.id ? { ...x, ...patch } : x)));
                  return (
                    <div style={{ ...UI.subPanel, display: "flex", flexDirection: "column", gap: 7, padding: 9 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)" }}>
                        Edit Post: {ep.name}
                      </div>
                      <input
                        type="text"
                        value={ep.name}
                        onChange={(e) => patchPost({ name: e.target.value })}
                        placeholder="Post-Processor Name"
                        style={UI.input}
                      />
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <div>
                          <label style={UI.label}>Motion Base</label>
                          <select
                            value={ep.baseDialect}
                            onChange={(e) => patchPost({ baseDialect: e.target.value as CustomPostProcessor["baseDialect"] })}
                            style={{ ...UI.input, marginTop: 2 }}
                          >
                            <option value="Grbl">GRBL</option>
                            <option value="Marlin">Marlin</option>
                            <option value="LinuxCnc">LinuxCNC</option>
                            <option value="Mach34">Mach3 / Mach4</option>
                            <option value="Masso">Masso G3</option>
                            <option value="FanucIso">Fanuc / ISO</option>
                          </select>
                        </div>
                        <div>
                          <label style={UI.label}>Extension</label>
                          <input
                            type="text"
                            value={ep.fileExt}
                            onChange={(e) => patchPost({ fileExt: e.target.value.replace(/^\./, "") || "nc" })}
                            style={{ ...UI.input, marginTop: 2 }}
                          />
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <div>
                          <label style={UI.label}>Comments</label>
                          <select
                            value={ep.commentStyle}
                            onChange={(e) => patchPost({ commentStyle: e.target.value as "paren" | "semicolon" })}
                            style={{ ...UI.input, marginTop: 2 }}
                          >
                            <option value="paren">( Parentheses )</option>
                            <option value="semicolon">; Semicolon</option>
                          </select>
                        </div>
                        <div>
                          <label style={UI.label}>Decimals</label>
                          <select
                            value={ep.decimals}
                            onChange={(e) => patchPost({ decimals: Number(e.target.value) as 2 | 3 | 4 })}
                            style={{ ...UI.input, marginTop: 2 }}
                          >
                            <option value={2}>2 (0.01)</option>
                            <option value={3}>3 (0.001)</option>
                            <option value={4}>4 (0.0001)</option>
                          </select>
                        </div>
                      </div>
                      <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={ep.emitLineNumbers}
                          onChange={(e) => patchPost({ emitLineNumbers: e.target.checked })}
                        />
                        Emit N-Line Numbers (N10, N20...)
                      </label>
                      <div>
                        <label style={UI.label}>Header G-Code (tokens: {`{PROGRAM} {TOOL} {RPM} {SAFE_Z} {UNITS}`})</label>
                        <textarea
                          rows={4}
                          value={ep.headerLines}
                          onChange={(e) => patchPost({ headerLines: e.target.value })}
                          style={{ ...UI.input, marginTop: 2, fontFamily: "monospace", fontSize: 11 }}
                        />
                      </div>
                      <div>
                        <label style={UI.label}>Footer G-Code</label>
                        <textarea
                          rows={3}
                          value={ep.footerLines}
                          onChange={(e) => patchPost({ footerLines: e.target.value })}
                          style={{ ...UI.input, marginTop: 2, fontFamily: "monospace", fontSize: 11 }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>
              )}

              {/* Machine Setup & Limits (Independent & Saved) */}
              {settingsTab === "machine" && (
              <div style={UI.panel}>
                <span style={UI.sectionTitle}>Machine Setup &amp; Limits</span>
                <div style={{ fontSize: 11, color: "var(--hc-muted, #9ca3af)" }}>
                  Configure your CNC router once — saved independently from Trim Bed or Relief edits.
                </div>

                {/* Quick Machine Presets */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                  {MACHINE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const next = { ...machineProfile, ...preset.profile };
                        setMachineProfile(next);
                        setMachineBed({
                          widthMm: next.bedXMm,
                          depthMm: next.bedYMm,
                          thicknessMm: next.defaultThicknessMm,
                        });
                        setDialect(next.controllerDialect);
                        setLastSavedMsg(`Loaded preset: ${preset.label}`);
                      }}
                      style={{ ...UI.btnSecondary, fontSize: 11, padding: "5px 6px" }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div>
                  <label style={UI.label}>Machine Name</label>
                  <input
                    type="text"
                    value={machineProfile.name}
                    onChange={(e) => setMachineProfile((mp) => ({ ...mp, name: e.target.value }))}
                    style={{ ...UI.input, marginTop: 3 }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={UI.label}>Bed Width X (mm)</label>
                    <NumericInput
                      min={20}
                      max={3000}
                      decimals={1}
                      value={machineProfile.bedXMm}
                      onChange={(v) => {
                        setMachineProfile((mp) => ({ ...mp, bedXMm: v }));
                        setMachineBed((b) => ({ ...b, widthMm: v }));
                      }}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Bed Depth Y (mm)</label>
                    <NumericInput
                      min={20}
                      max={3000}
                      decimals={1}
                      value={machineProfile.bedYMm}
                      onChange={(v) => {
                        setMachineProfile((mp) => ({ ...mp, bedYMm: v }));
                        setMachineBed((b) => ({ ...b, depthMm: v }));
                      }}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Max Z Travel (mm)</label>
                    <NumericInput
                      min={10}
                      max={500}
                      decimals={1}
                      value={machineProfile.maxZTravelMm}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, maxZTravelMm: v }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Default Stock Z (mm)</label>
                    <NumericInput
                      min={1}
                      max={500}
                      decimals={1}
                      value={machineProfile.defaultThicknessMm}
                      onChange={(v) => {
                        setMachineProfile((mp) => ({ ...mp, defaultThicknessMm: v }));
                        setMachineBed((b) => ({ ...b, thicknessMm: v }));
                      }}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={UI.label}>Min RPM</label>
                    <NumericInput
                      min={0}
                      max={20000}
                      decimals={0}
                      value={machineProfile.minRpm}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, minRpm: Math.round(v) }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Max RPM</label>
                    <NumericInput
                      min={1000}
                      max={60000}
                      decimals={0}
                      value={machineProfile.maxRpm}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, maxRpm: Math.round(v) }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Dwell (sec)</label>
                    <NumericInput
                      min={0}
                      max={15}
                      decimals={1}
                      value={machineProfile.spindleDwellSec}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, spindleDwellSec: v }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={UI.label}>Max Rapid</label>
                    <NumericInput
                      min={200}
                      max={25000}
                      decimals={0}
                      value={machineProfile.maxRapidMmMin}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, maxRapidMmMin: Math.round(v) }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Max Feed</label>
                    <NumericInput
                      min={100}
                      max={20000}
                      decimals={0}
                      value={machineProfile.maxFeedMmMin}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, maxFeedMmMin: Math.round(v) }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                  <div>
                    <label style={UI.label}>Max Plunge</label>
                    <NumericInput
                      min={50}
                      max={10000}
                      decimals={0}
                      value={machineProfile.maxPlungeMmMin}
                      onChange={(v) => setMachineProfile((mp) => ({ ...mp, maxPlungeMmMin: Math.round(v) }))}
                      style={{ ...UI.input, marginTop: 2 }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "start" }}>
                  <div>
                    <label style={UI.label}>XY Datum Position</label>
                    <div style={{ marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid var(--hc-border, #262c36)", background: "var(--hc-subpanel-bg, #111419)" }}>
                      <XyDatumSelector
                        value={machineProfile.defaultXyOrigin}
                        onChange={(mode) => setMachineProfile((mp) => ({ ...mp, defaultXyOrigin: mode }))}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={UI.label}>Z-Zero Position</label>
                    <div style={{ marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid var(--hc-border, #262c36)", background: "var(--hc-subpanel-bg, #111419)" }}>
                      <ZZeroSelector
                        value={machineProfile.defaultZZero}
                        onChange={(mode) => setMachineProfile((mp) => ({ ...mp, defaultZZero: mode }))}
                      />
                    </div>
                  </div>
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={machineProfile.hasHoming}
                    onChange={(e) => setMachineProfile((mp) => ({ ...mp, hasHoming: e.target.checked }))}
                  />
                  Machine Has Homing Limit Switches
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={machineProfile.emitCoolantM8}
                    onChange={(e) => setMachineProfile((mp) => ({ ...mp, emitCoolantM8: e.target.checked }))}
                  />
                  Auto Dust Collector / Coolant (M8 / M9)
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(machineProfile.autoClampLimits)}
                    onChange={(e) => setMachineProfile((mp) => ({ ...mp, autoClampLimits: e.target.checked }))}
                  />
                  Auto-Clamp Exported RPM &amp; Feedrate to Machine Limits
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={machineProfile.parkAtEnd}
                    onChange={(e) => setMachineProfile((mp) => ({ ...mp, parkAtEnd: e.target.checked }))}
                  />
                  Park Spindle at End of Job
                </label>
                {machineProfile.parkAtEnd && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <div>
                      <label style={UI.label}>Park X (mm)</label>
                      <NumericInput
                        min={-3000}
                        max={3000}
                        decimals={1}
                        value={machineProfile.parkXMm}
                        onChange={(v) => setMachineProfile((mp) => ({ ...mp, parkXMm: v }))}
                        style={{ ...UI.input, marginTop: 2 }}
                      />
                    </div>
                    <div>
                      <label style={UI.label}>Park Y (mm)</label>
                      <NumericInput
                        min={-3000}
                        max={3000}
                        decimals={1}
                        value={machineProfile.parkYMm}
                        onChange={(v) => setMachineProfile((mp) => ({ ...mp, parkYMm: v }))}
                        style={{ ...UI.input, marginTop: 2 }}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setJob((j) => ({
                      ...j,
                      widthMm: machineProfile.bedXMm,
                      depthMm: machineProfile.bedYMm,
                      thicknessMm: machineProfile.defaultThicknessMm,
                      xyOrigin: machineProfile.defaultXyOrigin,
                      zZero: machineProfile.defaultZZero,
                    }));
                    setOriginalBedSize(null);
                    setLastSavedMsg(`Applied ${machineProfile.name} (${machineProfile.bedXMm}×${machineProfile.bedYMm}×${machineProfile.defaultThicknessMm} mm)`);
                  }}
                  style={UI.btnAccentSmall}
                >
                  Apply Machine Settings to Current Job
                </button>
              </div>
              )}

              {/* Viewport & Navigation */}
              {settingsTab === "app" && (
              <>
              <div style={UI.panel}>
                <span style={UI.sectionTitle}>3D Viewport &amp; Navigation</span>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={showAxesAndGrid} onChange={(e) => setShowAxesAndGrid(e.target.checked)} />
                  Show XYZ Axes &amp; Floor Grid
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={invertZoom} onChange={(e) => setInvertZoom(e.target.checked)} />
                  Invert Mouse Wheel Zoom Direction
                </label>
                <div>
                  <label style={UI.label}>UI Control Scale</label>
                  <select
                    value={uiScale}
                    onChange={(e) => setUiScale(e.target.value as "compact" | "standard" | "large")}
                    style={{ ...UI.input, marginTop: 4 }}
                  >
                    <option value="compact">Compact (92%)</option>
                    <option value="standard">Standard (100%)</option>
                    <option value="large">Large / Touch (108%)</option>
                  </select>
                </div>
                <div>
                  <label style={UI.label}>Default Shading Mode</label>
                  <select
                    value={shading}
                    onChange={(e) => setShading(e.target.value as ShadingMode)}
                    style={{ ...UI.input, marginTop: 4 }}
                  >
                    <option value="material">Material Preview</option>
                    <option value="clay">Clay</option>
                    <option value="heatmap">Height Heatmap</option>
                    <option value="wireframe">Wireframe</option>
                  </select>
                </div>
                <div>
                  <label style={UI.label}>Default Stock Preview Material</label>
                  <select
                    value={previewMatId}
                    onChange={(e) => setPreviewMatId(e.target.value)}
                    style={{ ...UI.input, marginTop: 4 }}
                  >
                    {PREVIEW_MATERIALS.map((pm) => (
                      <option key={pm.id} value={pm.id}>{pm.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Workflow & Performance */}
              <div style={UI.panel}>
                <span style={UI.sectionTitle}>Workflow &amp; Performance</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <div>
                    <label style={UI.label}>Startup Page</label>
                    <select
                      value={defaultStartupStep}
                      onChange={(e) => setDefaultStartupStep(e.target.value as "layout" | "relief")}
                      style={{ ...UI.input, marginTop: 3 }}
                    >
                      <option value="layout">Design</option>
                      <option value="relief">Relief</option>
                    </select>
                  </div>
                  <div>
                    <label style={UI.label}>Sim Resolution</label>
                    <select
                      value={simResolution}
                      onChange={(e) => setSimResolution(Number(e.target.value) as 180 | 240 | 360)}
                      style={{ ...UI.input, marginTop: 3 }}
                    >
                      <option value={180}>Fast (180px)</option>
                      <option value={240}>Balanced (240px)</option>
                      <option value={360}>Ultra (360px)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label style={UI.label}>Snap Grid Step (mm)</label>
                  <select
                    value={snapStepMm}
                    onChange={(e) => setSnapStepMm(Number(e.target.value))}
                    style={{ ...UI.input, marginTop: 3 }}
                  >
                    <option value={1}>1 mm</option>
                    <option value={2}>2 mm</option>
                    <option value={5}>5 mm</option>
                    <option value={10}>10 mm</option>
                  </select>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={showSetupOnStartup} onChange={(e) => setShowSetupOnStartup(e.target.checked)} />
                  Show Job Setup Dialog on Startup
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={snapToGrid} onChange={(e) => setSnapToGrid(e.target.checked)} />
                  Snap to 5mm Grid in Design Canvas
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={exportEmitM6} onChange={(e) => setExportEmitM6(e.target.checked)} />
                  Auto-Emit M6 Tool Changes
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={!skipClosePrompt} onChange={(e) => setSkipClosePrompt(!e.target.checked)} />
                  Ask to Save Project Before Closing App
                </label>
                <SliderRow
                  label="Default Safe Retract Z"
                  unit="mm"
                  min={1}
                  max={50}
                  step={0.5}
                  value={exportSafeZ}
                  onChange={setExportSafeZ}
                />
              </div>

              <div style={UI.panel}>
                <span style={UI.sectionTitle}>Backup, Restore &amp; Reset</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const bundle = {
                        version: 1,
                        themeId,
                        machineProfile,
                        customPosts,
                        customTools,
                        cutProfiles,
                        customOpTemplates,
                      };
                      const bytes = Array.from(new TextEncoder().encode(JSON.stringify(bundle, null, 2)));
                      try {
                        const saved = await invoke<string | null>("save_file_dialog_ipc", {
                          defaultName: "HybridCAM_Setup_Backup.json",
                          filterName: "JSON Setup (*.json)",
                          extension: "json",
                          bytes,
                        });
                        if (saved) setLastSavedMsg(`Exported setup: ${saved}`);
                      } catch {
                        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "HybridCAM_Setup_Backup.json";
                        a.click();
                        URL.revokeObjectURL(url);
                      }
                    }}
                    style={UI.btnSecondary}
                  >
                    Export Setup (.json)
                  </button>
                  <label style={{ ...UI.btnSecondary, textAlign: "center" }}>
                    Import Setup (.json)
                    <input
                      type="file"
                      accept=".json"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        e.target.value = "";
                        try {
                          const parsed = JSON.parse(await f.text());
                          if (parsed.themeId && THEMES[parsed.themeId as ThemeId]) setThemeId(parsed.themeId);
                          if (parsed.machineProfile) {
                            setMachineProfile(parsed.machineProfile);
                            setMachineBed({
                              widthMm: parsed.machineProfile.bedXMm,
                              depthMm: parsed.machineProfile.bedYMm,
                              thicknessMm: parsed.machineProfile.defaultThicknessMm,
                            });
                          }
                          if (Array.isArray(parsed.customPosts)) setCustomPosts(parsed.customPosts);
                          if (Array.isArray(parsed.customTools)) setCustomTools(parsed.customTools);
                          if (Array.isArray(parsed.cutProfiles)) setCutProfiles(parsed.cutProfiles);
                          if (Array.isArray(parsed.customOpTemplates)) setCustomOpTemplates(parsed.customOpTemplates);
                          setLastSavedMsg(`Imported setup from ${f.name}`);
                        } catch {
                          setLastSavedMsg("Invalid setup .json file");
                        }
                      }}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setThemeId("midnight");
                    setShading("material");
                    setPreviewMatId("walnut");
                    setSnapToGrid(true);
                    setSnapStepMm(5);
                    setExportSafeZ(5);
                    setShowAxesAndGrid(true);
                    setInvertZoom(false);
                    setUiScale("standard");
                    setDefaultStartupStep("relief");
                    setShowSetupOnStartup(true);
                    setSimResolution(240);
                    setSkipClosePrompt(false);
                    setLastSavedMsg("Settings reset to defaults");
                  }}
                  style={{ ...UI.btnSecondary, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                >
                  <DesignIcon name="reset" size={14} />
                  <span>Reset Appearance &amp; Defaults</span>
                </button>
              </div>
              </>
              )}
            </>
          )}

          {step === "run" && (
            <Suspense fallback={<div style={{ padding: 14, fontSize: 12, color: "#94a3b8" }}>Loading CNC controller...</div>}>
              <CncControlPanel
                gcodeText={gcodeText}
                defaultRpm={activeTool.rpm}
                safeZMm={exportSafeZ}
                units={job.units}
                onStatusMsg={setLastSavedMsg}
                onLiveWpos={(wpos, connected) => {
                  const ctx = sceneObjectsRef.current;
                  if (!ctx) return;
                  if (connected) {
                    const [ox, oy] = getXyOriginOffsetMm(job);
                    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
                    ctx.toolCone.visible = true;
                    ctx.toolCone.position.set(wpos[0] - ox, wpos[1] - oy, topZ + wpos[2] + 9);
                    needsRenderRef.current = true;
                  } else if (ctx.toolCone.visible) {
                    ctx.toolCone.visible = false;
                    needsRenderRef.current = true;
                  }
                }}
              />
            </Suspense>
          )}
        </aside>

        <div
          className="sidebar-resizer"
          onPointerDown={startSidebarResize}
          onDoubleClick={() => setSidebarWidth(390)}
          title="Drag to resize sidebar (double-click to reset)"
          style={{
            width: 6,
            cursor: "col-resize",
            background: "#1c222d",
            borderLeft: "1px solid var(--hc-border, #242a34)",
            borderRight: "1px solid var(--hc-border, #242a34)",
            display: step === "woodworking" ? "none" : "flex",
            alignItems: "center",
            justifyContent: "center",
            userSelect: "none",
          }}
        >
          <div style={{ width: 2, height: 36, borderRadius: 999, background: "#475569" }} />
        </div>

        <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
          {step === "woodworking" && (
            <div style={{ position: "absolute", inset: 0, zIndex: 35, background: "var(--hc-bg, #0d1015)", overflow: "hidden" }}>
              <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>Loading Woodworking Workbench...</div>}>
                <WoodworkingWorkspace
                  job={job}
                  vectorShapes={resolvedVectorShapes}
                  solidModels={solidModels}
                  handoff={woodworkingHandoff}
                  onImportShapes={(imported) => {
                    pushCadUndo();
                    setVectorShapes((prev) => [...prev, ...imported]);
                    setLastSavedMsg(`Imported ${imported.length} inlay vector(s)`);
                  }}
                  onSendPayload={handleWoodworkingPayload}
                  onApplyFeedsToOps={(feeds) => {
                    setOperations((prev) =>
                      prev.map((op) => ({
                        ...op,
                        overrides: {
                          ...op.overrides,
                          feedMmMin: feeds.feedMmMin,
                          plungeMmMin: feeds.plungeMmMin,
                          rpm: feeds.rpm,
                          stepdownMm: feeds.stepdownMm,
                        },
                      }))
                    );
                    setLastSavedMsg(`Applied Feeds & Speeds: ${feeds.label}`);
                  }}
                />
              </Suspense>
            </div>
          )}
          {step === "layout" && designMode === "picture" && (
            <PictureLayoutView
              job={job}
              layers={layers}
              activeLayerId={activeLayer?.id ?? ""}
              preserveAspect={reliefSettings.preserveAspect}
              toolMode={toolMode}
              brushRadiusMm={brushRadiusMm}
              brushStrength={brushStrength}
              snapToGrid={snapToGrid}
              showMergedPreview={showMergedPreview}
              mergedGrid={reliefHeights}
              mergedW={gridW}
              mergedH={gridH}
              onStrokeStart={pushUndoSnapshot}
              onSelectLayer={setActiveLayerId}
              onChangePlacement={(id, next) =>
                setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, placement: next } : l)))
              }
              onPaintLayer={(id, newData) =>
                setLayers((ls) =>
                  ls.map((l) => (l.id === id ? { ...l, source: { ...l.source, data: newData } } : l))
                )
              }
            />
          )}
          {step === "layout" && designMode === "model3d" && isSketchingIn3d && (
            <VectorSketchView
              job={job}
              shapes={resolvedVectorShapes.filter(
                (s) => (s.sketchPlane ?? "XY") === sketchPlaneAxis && Math.abs((s.sketchZMm ?? 0) - sketchPlaneZMm) < 0.2
              )}
              otherPlaneShapes={resolvedVectorShapes.filter(
                (s) => s.visible && ((s.sketchPlane ?? "XY") !== sketchPlaneAxis || Math.abs((s.sketchZMm ?? 0) - sketchPlaneZMm) >= 0.2)
              )}
              traceImage={sketchTraceImage}
              activeShapeId={activeVectorId}
              selectedRegionIds={selectedRegionIds}
              toolMode={sketchTool}
              snapToGrid={snapToGrid}
              snapStepMm={snapStepMm}
              showDimensions={showSketchDims}
              sketchPlaneLabel={
                isSketchingIn3d
                  ? `${sketchPlaneAxis} Plane (${sketchPlaneAxis === "XZ" ? "Y" : sketchPlaneAxis === "YZ" ? "X" : "Z"} = ${sketchPlaneZMm.toFixed(1)}mm)`
                  : undefined
              }
              referenceBodies={effectiveSolidModels
                .filter((m) => m.visible && !m.suppressed && m.boolOp !== "subtract")
                .map((m) => ({
                  xMm: sketchPlaneAxis === "YZ" ? m.yMm : m.xMm,
                  yMm: sketchPlaneAxis === "XY" ? m.yMm : m.zMm,
                  widthMm: sketchPlaneAxis === "YZ" ? m.depthMm : m.widthMm,
                  depthMm: sketchPlaneAxis === "XY" ? m.depthMm : m.heightMm,
                  isRound: sketchPlaneAxis === "XY" && (m.kind === "cylinder" || m.kind === "sphere" || m.kind === "pipe" || m.kind === "torus"),
                  name: m.name,
                }))}
              onSelectShape={(id) => {
                setSelectedRegionIds(id ? [id] : []);
                setActiveVectorId(id);
              }}
              onToggleRegionSelect={toggleRegionSelection}
              onSetSelectedRegions={(ids) => {
                setSelectedRegionIds(ids);
                setActiveVectorId(ids[ids.length - 1] ?? "");
              }}
              onAddShape={(s) => {
                pushCadUndo();
                const tagged = isSketchingIn3d ? { ...s, sketchPlane: sketchPlaneAxis, sketchZMm: sketchPlaneZMm } : s;
                setVectorShapes((vs) => [...vs, tagged]);
                setActiveVectorId(tagged.id);
                // Keep active sketch tool armed (like Autodesk Fusion!) so you can draw multiple holes/rects continuously; press Esc or V for Select
              }}
              onBeginModify={pushCadUndo}
              onUpdateShape={(id, patch) =>
                setVectorShapes((vs) => vs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
              }
              onDeleteShape={(id) => {
                pushCadUndo();
                setVectorShapes((vs) => {
                  const next = vs.filter((x) => x.id !== id);
                  if (activeVectorId === id) setActiveVectorId(next[0]?.id ?? "");
                  return next;
                });
              }}
              onSketchContextMenu={(x, y) => setContextMenu({ x, y, mode: "sketch" })}
            />
          )}
          {step === "layout" && (
            <FusionTopRibbon
              designMode={designMode}
              isSketching={isSketchingIn3d}
              enablePictureMode={enablePictureMode}
              enableVectorMode={enableVectorMode}
              enable3dModelMode={enable3dModelMode}
              paramCount={userParams.length}
              photoTool={toolMode}
              hasActiveLayer={Boolean(activeLayer)}
              onSetPhotoTool={setToolMode}
              onCenterPhotoX={() => {
                pushUndoSnapshot();
                updateActivePlacement((p) => ({ ...p, offsetXMm: 0 }));
              }}
              onCenterPhotoY={() => {
                pushUndoSnapshot();
                updateActivePlacement((p) => ({ ...p, offsetYMm: 0 }));
              }}
              onDeletePhotoLayer={() => {
                if (!activeLayer) return;
                pushUndoSnapshot();
                setLayers((ls) => {
                  const next = ls.filter((l) => l.id !== activeLayer.id);
                  setActiveLayerId(next[0]?.id ?? "");
                  return next;
                });
              }}
              sketchTool={sketchTool}
              hasActiveSketch={Boolean(activeVectorId || vectorShapes.length > 0)}
              onSetSketchTool={setSketchTool}
              onAddSketchText={() => setSketchTextPrompt({ text: textDraft.trim() || "HybridCAM", heightMm: 20 })}
              onOpenSketchOffsetDialog={() =>
                setFusionDialog({ kind: "sketchOffset", title: "Offset", sketchOffsetMm: 2 })
              }
              onMirrorSketchX={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act) return;
                pushCadUndo();
                const id = `vec-${Date.now()}`;
                setVectorShapes((vs) => [
                  ...vs,
                  {
                    ...act,
                    id,
                    name: `${act.name} MirX`,
                    xMm: -act.xMm,
                    points: act.points ? act.points.map(([px, py]): [number, number] => [-px, py]) : undefined,
                  },
                ]);
                setActiveVectorId(id);
              }}
              onMirrorSketchY={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act) return;
                pushCadUndo();
                const id = `vec-${Date.now()}`;
                setVectorShapes((vs) => [
                  ...vs,
                  {
                    ...act,
                    id,
                    name: `${act.name} MirY`,
                    yMm: -act.yMm,
                    points: act.points ? act.points.map(([px, py]): [number, number] => [px, -py]) : undefined,
                  },
                ]);
                setActiveVectorId(id);
              }}
              onCenterSketch={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act) return;
                pushCadUndo();
                setVectorShapes((vs) => vs.map((x) => (x.id === act.id ? { ...x, xMm: 0, yMm: 0 } : x)));
              }}
              onFilletSketchCorner={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act) return;
                pushCadUndo();
                setVectorShapes((vs) =>
                  vs.map((x) =>
                    x.id === act.id
                      ? { ...x, dogboneMode: "none", chamferMm: 0, cornerRadiusMm: Number(Math.min(Math.min(x.widthMm, x.heightMm) * 0.45, (x.cornerRadiusMm || 0) + 2).toFixed(1)) }
                      : x
                  )
                );
              }}
              onChamferSketchCorner={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act || (act.kind !== "rect" && act.kind !== "polygon" && act.kind !== "polyline")) {
                  setLastSavedMsg("Select a Rectangle, Polygon, or Polyline sketch to apply a 45° Corner Chamfer");
                  return;
                }
                pushCadUndo();
                setVectorShapes((vs) =>
                  vs.map((x) =>
                    x.id === act.id
                      ? { ...x, dogboneMode: "none", cornerRadiusMm: 0, chamferMm: Number(Math.min(Math.min(x.widthMm, x.heightMm) * 0.42, (x.chamferMm || 0) + 2).toFixed(1)) }
                      : x
                  )
                );
              }}
              activeDogboneMode={(vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0])?.dogboneMode ?? "none"}
              onCycleDogboneCorner={() => {
                const act = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!act || act.kind !== "rect") {
                  setLastSavedMsg("Select a Rectangle sketch to apply CNC Dogbone / T-Bone corner reliefs");
                  return;
                }
                pushCadUndo();
                const cur = act.dogboneMode ?? "none";
                const next: "none" | "dogbone" | "tbone" = cur === "none" ? "dogbone" : cur === "dogbone" ? "tbone" : "none";
                const toolDiam = activeTool?.diameterMm || 3.175;
                setVectorShapes((vs) =>
                  vs.map((x) =>
                    x.id === act.id
                      ? { ...x, dogboneMode: next, dogboneToolDiamMm: toolDiam, cornerRadiusMm: 0, chamferMm: 0 }
                      : x
                  )
                );
                setLastSavedMsg(
                  next === "none"
                    ? "Corner relief removed"
                    : `Applied ${next === "dogbone" ? "Dogbone" : "T-Bone"} corner relief (Ø${toolDiam.toFixed(2)}mm tool)`
                );
              }}
              onExportSketchDxf={exportVisibleSketchDxf}
              onExportAssemblyStl={() => exportAssemblyMesh("stl")}
              onExportAssembly3mf={() => exportAssemblyMesh("3mf")}
              onDeleteSketch={() => {
                const targetShape = vectorShapes.find((s) => s.id === activeVectorId) ?? vectorShapes[0];
                if (!targetShape) return;
                pushCadUndo();
                setVectorShapes((vs) => {
                  const next = vs.filter((x) => x.id !== targetShape.id);
                  setActiveVectorId(next[0]?.id ?? "");
                  return next;
                });
              }}
              onFinishSketch={() => {
                setDesignMode("model3d");
                setIsSketchingIn3d(false);
              }}
              onImportSvgFile={handleImportSvgSketch}
              onImportDxfFile={handleImportDxfSketch}
              onImportStlSolidFile={handleImportStlSolidFile}
              onSendSolidToCam={handleSendSolidToCam}
              hasActiveSolid={solidModels.length > 0}
              onSetDesignMode={(m) => {
                setDesignMode(m);
                if (m === "picture") {
                  setIsSketchingIn3d(false);
                  setFusionDialog(null);
                }
              }}
              onToggleInclude={(which, val) => {
                if (which === "picture") setEnablePictureMode(val);
                else if (which === "vector") setEnableVectorMode(val);
                else setEnable3dModelMode(val);
              }}
              onOpenSketchPlanePicker={() => setFusionDialog({ kind: "sketchPlane", title: "Select Sketch Plane" })}
              onOpenCreateSolid={(kind, defaultOp) => openCreateSolidDialog(kind, defaultOp)}
              onInsertStockBlank={insertStockBlank}
              onOpenFilletDialog={() => {
                const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
                if (!act) return;
                setFusionDialog({
                  kind: "fillet",
                  title: "Fillet (Rounded)",
                  draftSolid: { ...act, bevelStyle: "fillet", bevelMm: act.bevelMm > 0 ? act.bevelMm : 2 },
                  editingSolidId: act.id,
                });
              }}
              onOpenChamferDialog={() => {
                const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
                if (!act) return;
                setFusionDialog({
                  kind: "chamfer",
                  title: "Chamfer (45°)",
                  draftSolid: { ...act, bevelStyle: "chamfer", bevelMm: act.bevelMm > 0 ? act.bevelMm : 2 },
                  editingSolidId: act.id,
                });
              }}
              onOpenMoveCopyDialog={openMoveCopyDialog}
              onOpenScaleDialog={() => {
                const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
                if (!act) return;
                setFusionDialog({
                  kind: "scale",
                  title: "Scale Body",
                  draftSolid: { ...act, scaleX: act.scaleX ?? 1, scaleY: act.scaleY ?? 1, scaleZ: act.scaleZ ?? 1 },
                  editingSolidId: act.id,
                  scaleUniform: true,
                });
              }}
              onOpenAlignDialog={() =>
                setFusionDialog({
                  kind: "align",
                  title: "Align Body",
                  alignMode: "floor",
                  alignTargetId: solidModels.find((m) => m.id !== activeSolidId)?.id ?? solidModels[0]?.id,
                })
              }
              onOpenCombineDialog={() =>
                setFusionDialog({
                  kind: "combine",
                  title: "Combine Bodies",
                  combineToolId: activeSolidId || solidModels[0]?.id,
                  combineOp: "subtract",
                  combineKeepTools: false,
                })
              }
              onOpenSplitBodyDialog={() =>
                setFusionDialog({ kind: "splitBody", title: "Split Body", splitAxis: "X", splitPosMm: 0 })
              }
              onOpenAppearanceDialog={() =>
                setFusionDialog({ kind: "appearance", title: "Appearance / Material" })
              }
              onOpenSectionAnalysisDialog={() =>
                setFusionDialog({ kind: "sectionAnalysis", title: "Section Analysis" })
              }
              onOpenShortcutBox={() => setShowShortcutBox(true)}
              onOpenShortcutsHelp={() => setShowShortcutsHelp(true)}
              onOpenOffsetPlaneDialog={() =>
                setFusionDialog({
                  kind: "offsetPlane",
                  title: "Offset Plane",
                  planeAxis: "XY",
                  planeOffsetMm: 0,
                  planeName: `Plane ${constructionPlanes.length + 1}`,
                })
              }
              onOpenRectPatternDialog={() =>
                setFusionDialog({ kind: "rectPattern", title: "Rectangular Pattern", countX: 3, countY: 1, spacingX: 25, spacingY: 25 })
              }
              onOpenCircPatternDialog={() =>
                setFusionDialog({ kind: "circPattern", title: "Circular Pattern", circCount: 6, circRadius: 30 })
              }
              onOpenMirrorDialog={() => setFusionDialog({ kind: "mirror", title: "Mirror Body", mirrorAxis: "X" })}
              onOpenMeasureDialog={() => setFusionDialog({ kind: "measure", title: "Inspect / Measure" })}
              onSnapActiveToFloor={() => {
                const act = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0];
                if (!act) return;
                pushCadUndo();
                setSolidModels((ms) =>
                  ms.map((x) => (x.id === act.id ? { ...x, zMm: Number((-job.thicknessMm + x.heightMm * 0.5).toFixed(2)) } : x))
                );
              }}
              onOpenParameters={() => setShowParamsModal(true)}
              onOpenWoodworking={() => setStep("woodworking")}
              onSendToWoodworking={handleSendDesignToWoodworking}
              onDeleteActiveSolid={() => {
                const targetId = activeSolidId || solidModels[0]?.id;
                if (!targetId) return;
                pushCadUndo();
                setSolidModels((ms) => {
                  const next = ms.filter((x) => x.id !== targetId);
                  setActiveSolidId(next[0]?.id ?? "");
                  return next;
                });
              }}
            />
          )}

          {step === "layout" && designMode === "model3d" && isSketchingIn3d && sketchTextPrompt && (
            <div
              style={{
                position: "absolute",
                top: 94,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 42,
                padding: "10px 12px",
                borderRadius: 7,
                background: "#26282b",
                border: "1px solid #0696d7",
                boxShadow: "0 12px 30px rgba(0,0,0,0.65)",
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: "#f1f5f9",
                fontSize: 12,
              }}
            >
              <span style={{ fontWeight: 700, color: "#38bdf8" }}>Sketch Text</span>
              <input
                type="text"
                autoFocus
                value={sketchTextPrompt.text}
                onChange={(e) => setSketchTextPrompt({ ...sketchTextPrompt, text: e.target.value })}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") {
                    setSketchTextPrompt(null);
                  } else if (e.key === "Enter" && sketchTextPrompt.text.trim()) {
                    const t = sketchTextPrompt.text.trim();
                    const hMm = Math.max(4, sketchTextPrompt.heightMm || 20);
                    pushCadUndo();
                    const id = `vec-${Date.now()}`;
                    setVectorShapes((vs) => [
                      ...vs,
                      {
                        id,
                        name: `Text: ${t.slice(0, 14)}`,
                        kind: "text",
                        visible: true,
                        xMm: 0,
                        yMm: 0,
                        widthMm: Math.min(job.widthMm * 0.75, Math.max(20, t.length * hMm * 0.58)),
                        heightMm: hMm,
                        rotationDeg: 0,
                        cornerRadiusMm: 0,
                        sides: 4,
                        text: t,
                        depthMm: 3,
                        role: "vcarve",
                        sketchZMm: sketchPlaneZMm,
                        sketchPlane: sketchPlaneAxis,
                      },
                    ]);
                    setActiveVectorId(id);
                    setTextDraft(t);
                    setSketchTextPrompt(null);
                  }
                }}
                placeholder="Type sketch text..."
                style={{ ...UI.input, width: 170, fontSize: 12 }}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#94a3b8" }}>
                <span>H:</span>
                <input
                  type="number"
                  min={4}
                  max={200}
                  step={1}
                  value={sketchTextPrompt.heightMm}
                  onChange={(e) => setSketchTextPrompt({ ...sketchTextPrompt, heightMm: Number(e.target.value) || 20 })}
                  style={{ ...UI.input, width: 54, fontSize: 11 }}
                />
                <span>mm</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const t = sketchTextPrompt.text.trim();
                  if (!t) return;
                  const hMm = Math.max(4, sketchTextPrompt.heightMm || 20);
                  pushCadUndo();
                  const id = `vec-${Date.now()}`;
                  setVectorShapes((vs) => [
                    ...vs,
                    {
                      id,
                      name: `Text: ${t.slice(0, 14)}`,
                      kind: "text",
                      visible: true,
                      xMm: 0,
                      yMm: 0,
                      widthMm: Math.min(job.widthMm * 0.75, Math.max(20, t.length * hMm * 0.58)),
                      heightMm: hMm,
                      rotationDeg: 0,
                      cornerRadiusMm: 0,
                      sides: 4,
                      text: t,
                      depthMm: 3,
                      role: "vcarve",
                      sketchZMm: sketchPlaneZMm,
                      sketchPlane: sketchPlaneAxis,
                    },
                  ]);
                  setActiveVectorId(id);
                  setTextDraft(t);
                  setSketchTextPrompt(null);
                }}
                style={{ ...UI.btnAccentSmall, padding: "4px 10px" }}
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setSketchTextPrompt(null)}
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 13 }}
              >
                ✕
              </button>
            </div>
          )}

          {step === "layout" && designMode === "model3d" && isSketchingIn3d && (
            <FusionSketchPalette
              sketchPlaneAxis={sketchPlaneAxis}
              sketchPlaneZMm={sketchPlaneZMm}
              units={job.units}
              snapToGrid={snapToGrid}
              snapStepMm={snapStepMm}
              showDimensions={showSketchDims}
              traceImage={sketchTraceImage}
              onChangeTraceImage={setSketchTraceImage}
              activeShape={vectorShapes.find((s) => s.id === activeVectorId) ?? null}
              resolvedShape={resolvedVectorShapes.find((s) => s.id === activeVectorId) ?? null}
              activeRegion={resolvedSketchRegions.find((r) => r.id === activeVectorId) ?? null}
              selectedRegionCount={selectedRegionIds.length}
              paramEnv={paramEnv}
              onChangeSnap={setSnapToGrid}
              onChangeSnapStep={setSnapStepMm}
              onChangeShowDimensions={setShowSketchDims}
              onPatchShape={(id, patch) => setVectorShapes((vs) => vs.map((x) => (x.id === id ? { ...x, ...patch } : x)))}
              onExtrudeRegion={(reg) => {
                setDesignMode("model3d");
                setIsSketchingIn3d(false);
                openCreateSolidDialog("extrude", "union", reg);
              }}
              onExtrudeSelected={() => {
                setDesignMode("model3d");
                setIsSketchingIn3d(false);
                openCreateSolidDialog("extrude", "union");
              }}
              onClearMultiSelect={() => {
                setSelectedRegionIds([]);
                setActiveVectorId("");
              }}
              onApplyConstraint={applySketchConstraint}
              onProjectActiveSolid={projectActiveSolidToSketch}
              onOpenSketchPattern={() =>
                setFusionDialog({
                  kind: "sketchPattern",
                  title: "Sketch Pattern",
                  sketchPatternType: "circ",
                  countX: 3,
                  countY: 2,
                  spacingX: 20,
                  spacingY: 20,
                  circCount: 6,
                  circRadius: 25,
                })
              }
              onSendToWoodworking={handleSendDesignToWoodworking}
              onFinishSketch={() => {
                setDesignMode("model3d");
                setIsSketchingIn3d(false);
              }}
            />
          )}

          {step === "layout" && designMode !== "picture" && (
            <FusionOperationDialog
              dialog={fusionDialog}
              stock={{ widthMm: job.widthMm, depthMm: job.depthMm, thicknessMm: job.thicknessMm }}
              sketches={vectorShapes}
              sketchRegions={resolvedSketchRegions}
              solidModels={solidModels}
              constructionPlanes={constructionPlanes}
              activeSolid={resolvedSolidModels.find((m) => m.id === activeSolidId) ?? resolvedSolidModels[0] ?? null}
              sectionAnalysis={sectionAnalysis}
              paramEnv={paramEnv}
              snap3dToFloor={snap3dToFloor}
              measurePoints={measurePoints}
              onClearMeasurePoints={() => setMeasurePoints([])}
              onUpdateDialog={setFusionDialog}
              onChangeSectionAnalysis={setSectionAnalysis}
              onApplyAppearance={(hex) => {
                const targetId = activeSolidId || solidModels[0]?.id;
                if (!targetId) return;
                setSolidModels((ms) => ms.map((x) => (x.id === targetId ? { ...x, colorHex: hex } : x)));
              }}
              onConfirm={confirmFusionDialog}
              onCancel={() => setFusionDialog(null)}
              onPickSketchPlane={(zMm, plane = "XY") => {
                setFusionDialog(null);
                setActiveVectorId("");
                setSelectedRegionIds([]);
                setSketchPlaneAxis(plane);
                setSketchPlaneZMm(zMm);
                setSketchTool("rect");
                setIsSketchingIn3d(true);
              }}
            />
          )}

          {step === "layout" && designMode === "model3d" && !isSketchingIn3d && (
            <FusionViewportControls
                shading={shading}
                showVisibleEdges={showVisibleEdges}
                showAxesAndGrid={showAxesAndGrid}
                showStockOverlay={showStockOverlay}
                snap3dToFloor={snap3dToFloor}
                vectorShapes={vectorShapes}
                activeVectorId={activeVectorId}
                solidModels={solidModels}
                activeSolidId={activeSolidId}
                rollbackIndex={timelineRollback}
                onSetCameraPreset={setCameraPreset}
                onFitToDesign={fitCameraToDesign}
                onSetShading={setShading}
                onToggleVisibleEdges={() => setShowVisibleEdges((v) => !v)}
                onToggleAxesAndGrid={() => setShowAxesAndGrid((v) => !v)}
                onToggleStockOverlay={() => setShowStockOverlay((v) => !v)}
                onToggleFloorSnap={(on) => {
                  setSnap3dToFloor(on);
                  if (on) {
                    setSolidModels((ms) =>
                      ms.map((x) => (x.boolOp === "subtract" ? x : { ...x, zMm: Number((-job.thicknessMm + x.heightMm * 0.5).toFixed(2)) }))
                    );
                  }
                }}
                onEditSketch={(sk) => {
                  setActiveVectorId(sk.id);
                  setSketchPlaneAxis(sk.sketchPlane ?? "XY");
                  setSketchPlaneZMm(sk.sketchZMm ?? 0);
                  setIsSketchingIn3d(true);
                }}
                onSelectSolid={setActiveSolidId}
                onEditSolid={openEditSolidDialog}
                onToggleSuppress={(id) =>
                  setSolidModels((ms) => ms.map((x) => (x.id === id ? { ...x, suppressed: !x.suppressed } : x)))
                }
                onSetRollbackIndex={setTimelineRollback}
              />
          )}

          <FusionShortcutBox
            open={showShortcutBox}
            onClose={() => setShowShortcutBox(false)}
            commands={
              [
                { id: "sketch", label: "Create Sketch", category: "CREATE", shortcut: "K", run: () => setFusionDialog({ kind: "sketchPlane", title: "Select Sketch Plane" }) },
                { id: "move", label: "Move / Copy", category: "MODIFY", shortcut: "M", run: openMoveCopyDialog },
                { id: "extrude", label: "Extrude", category: "CREATE", shortcut: "E", run: () => openCreateSolidDialog("extrude", "union") },
                { id: "pressPull", label: "Press / Pull (Edit Body Height)", category: "MODIFY", shortcut: "Q", run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) openEditSolidDialog(a); } },
                { id: "revolve", label: "Revolve", category: "CREATE", run: () => openCreateSolidDialog("revolve", "union") },
                { id: "loft", label: "Loft", category: "CREATE", run: () => openCreateSolidDialog("loft", "union") },
                { id: "sweep", label: "Sweep", category: "CREATE", run: () => openCreateSolidDialog("sweep", "union") },
                { id: "rib", label: "Rib", category: "CREATE", run: () => openCreateSolidDialog("rib", "union") },
                { id: "hole", label: "Hole (Simple / Counterbore / Countersink)", category: "CREATE", shortcut: "H", run: () => openCreateSolidDialog("hole", "subtract") },
                { id: "box", label: "Box", category: "CREATE", run: () => openCreateSolidDialog("box", "union") },
                { id: "cylinder", label: "Cylinder", category: "CREATE", run: () => openCreateSolidDialog("cylinder", "union") },
                { id: "shell", label: "Shell (Hollow)", category: "MODIFY", run: () => openCreateSolidDialog("shell", "union") },
                { id: "fillet", label: "Fillet (Rounded)", category: "MODIFY", shortcut: "F", run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setFusionDialog({ kind: "fillet", title: "Fillet (Rounded)", draftSolid: { ...a, bevelStyle: "fillet", bevelMm: a.bevelMm > 0 ? a.bevelMm : 2 }, editingSolidId: a.id }); } },
                { id: "chamfer", label: "Chamfer (45°)", category: "MODIFY", run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setFusionDialog({ kind: "chamfer", title: "Chamfer (45°)", draftSolid: { ...a, bevelStyle: "chamfer", bevelMm: a.bevelMm > 0 ? a.bevelMm : 2 }, editingSolidId: a.id }); } },
                { id: "combine", label: "Combine (Join / Cut / Intersect)", category: "MODIFY", shortcut: "J", run: () => setFusionDialog({ kind: "combine", title: "Combine Bodies", combineToolId: activeSolidId || solidModels[0]?.id, combineOp: "subtract" }) },
                { id: "split", label: "Split Body", category: "MODIFY", run: () => setFusionDialog({ kind: "splitBody", title: "Split Body", splitAxis: "X", splitPosMm: 0 }) },
                { id: "scale", label: "Scale Body", category: "MODIFY", shortcut: "Shift+K", run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setFusionDialog({ kind: "scale", title: "Scale Body", draftSolid: { ...a, scaleX: a.scaleX ?? 1, scaleY: a.scaleY ?? 1, scaleZ: a.scaleZ ?? 1 }, editingSolidId: a.id, scaleUniform: true }); } },
                { id: "align", label: "Align Body", category: "MODIFY", run: () => setFusionDialog({ kind: "align", title: "Align Body", alignMode: "floor" }) },
                { id: "rpat", label: "Rectangular Pattern", category: "CREATE", shortcut: "Shift+P", run: () => setFusionDialog({ kind: "rectPattern", title: "Rectangular Pattern", countX: 3, countY: 1, spacingX: 25, spacingY: 25 }) },
                { id: "cpat", label: "Circular Pattern", category: "CREATE", run: () => setFusionDialog({ kind: "circPattern", title: "Circular Pattern", circCount: 6, circRadius: 30 }) },
                { id: "mirror", label: "Mirror Body", category: "CREATE", shortcut: "Shift+M", run: () => setFusionDialog({ kind: "mirror", title: "Mirror Body", mirrorAxis: "X" }) },
                { id: "plane", label: "Offset Construction Plane", category: "CONSTRUCT", shortcut: "P", run: () => setFusionDialog({ kind: "offsetPlane", title: "Offset Plane", planeAxis: "XY", planeOffsetMm: 0, planeName: `Plane ${constructionPlanes.length + 1}` }) },
                { id: "section", label: "Section Analysis (Cross-Section)", category: "INSPECT", shortcut: "Shift+X", run: () => setFusionDialog({ kind: "sectionAnalysis", title: "Section Analysis" }) },
                { id: "measure", label: "Measure / Bounding Box", category: "INSPECT", shortcut: "I", run: () => setFusionDialog({ kind: "measure", title: "Inspect / Measure" }) },
                { id: "appear", label: "Appearance / Material", category: "MODIFY", shortcut: "A", run: () => setFusionDialog({ kind: "appearance", title: "Appearance / Material" }) },
                { id: "params", label: "Change Parameters (fx)", category: "MODIFY", shortcut: "Alt+P", run: () => setShowParamsModal(true) },
                { id: "keys", label: "View All Keyboard Shortcuts", category: "HELP", shortcut: "?", run: () => setShowShortcutsHelp(true) },
              ] as ShortcutCommand[]
            }
          />
          <FusionShortcutsModal open={showShortcutsHelp} onClose={() => setShowShortcutsHelp(false)} />
          <ParametricModal
            open={showParamsModal}
            parameters={userParams}
            env={paramEnv}
            stock={{ widthMm: job.widthMm, depthMm: job.depthMm, thicknessMm: job.thicknessMm }}
            onChangeParameters={setUserParams}
            onClose={() => setShowParamsModal(false)}
          />

          {/* Subtle Empty-Canvas Onboarding Hint when starting a blank 3D Design */}
          {step === "layout" && designMode === "model3d" && !isSketchingIn3d && solidModels.length === 0 && vectorShapes.length === 0 && !fusionDialog && (
            <div
              style={{
                position: "absolute",
                bottom: 84,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 24,
                padding: "6px 14px",
                borderRadius: 6,
                background: "rgba(32, 34, 37, 0.88)",
                border: "1px solid #3c3f44",
                color: "#cbd5e1",
                fontSize: 11.5,
                pointerEvents: "none",
                whiteSpace: "nowrap",
              }}
            >
              Start modeling: Press <strong style={{ color: "#4ade80" }}>K</strong> to Create Sketch, <strong style={{ color: "#38bdf8" }}>B</strong> for Box, <strong style={{ color: "#38bdf8" }}>Y</strong> for Cylinder, or <strong style={{ color: "#fbbf24" }}>?</strong> for Shortcuts
            </div>
          )}

          {/* Live CNC Stock-Fit & Machinability Advisory Pills */}
          {step === "layout" && designMode === "model3d" && !isSketchingIn3d && (stockFitWarning || cncMachinabilityNote) && fusionDialog?.kind !== "sketchPlane" && (
            <div
              style={{
                position: "absolute",
                top: 94,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 31,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
              }}
            >
              {stockFitWarning && (
                <button
                  type="button"
                  onClick={() => setShowStockOverlay((v) => !v)}
                  title="Click to toggle the translucent amber CNC Stock Envelope Box"
                  style={{
                    padding: "5px 12px",
                    borderRadius: 6,
                    background: "rgba(120, 53, 15, 0.92)",
                    border: "1px solid #f59e0b",
                    boxShadow: "0 6px 18px rgba(0,0,0,0.45)",
                    color: "#fef3c7",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>⚠</span>
                  <span>{stockFitWarning} · Click to toggle Stock Box</span>
                </button>
              )}
              {cncMachinabilityNote && (
                <div
                  title="Live CNC Machinability Check against your active endmill"
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    background: "rgba(30, 41, 59, 0.92)",
                    border: "1px solid #38bdf8",
                    color: "#bae6fd",
                    fontSize: 11,
                    fontWeight: 600,
                    pointerEvents: "none",
                  }}
                >
                  ⚙ CNC Check: {cncMachinabilityNote}
                </div>
              )}
            </div>
          )}

          {/* Fusion-Style Top-Center 3D Plane Selection Prompt Banner */}
          {step === "layout" && designMode === "model3d" && !isSketchingIn3d && fusionDialog?.kind === "sketchPlane" && (
            <div
              style={{
                position: "absolute",
                top: 94,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 33,
                padding: "7px 14px",
                borderRadius: 6,
                background: "rgba(32, 34, 37, 0.95)",
                border: `1px solid ${hoveredPlaneLabel ? hoveredPlaneColor : "#0696d7"}`,
                boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
                color: "#f1f5f9",
                fontSize: 12,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 10,
                pointerEvents: "none",
              }}
            >
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 3,
                  background: hoveredPlaneLabel ? hoveredPlaneColor : "#f59e0b",
                  boxShadow: `0 0 8px ${hoveredPlaneLabel ? hoveredPlaneColor : "#f59e0b"}`,
                  flexShrink: 0,
                }}
              />
              <span>
                {hoveredPlaneLabel
                  ? `Click to sketch on: ${hoveredPlaneLabel}`
                  : "Hover & click any color-coded 3D plane (Gold=Top · Purple=Mid · Red=Floor · Cyan=XZ · Pink=YZ · Green=Body) · Esc to cancel"}
              </span>
            </div>
          )}

          {contextMenu && (
            <FusionContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              title={contextMenu.mode === "sketch" ? "Sketch Menu" : "Solid Design Menu"}
              onClose={() => setContextMenu(null)}
              items={
                contextMenu.mode === "sketch"
                  ? ([
                      { id: "sel", label: "Select / Drag", shortcut: "V", run: () => setSketchTool("select") },
                      { id: "line", label: "Line", shortcut: "L", dividerBefore: true, run: () => setSketchTool("polyline") },
                      { id: "rect", label: "2-Point Rectangle", shortcut: "R", run: () => setSketchTool("rect") },
                      { id: "crect", label: "Center Rectangle", shortcut: "Shift+R", run: () => setSketchTool("centerRect") },
                      { id: "circ", label: "Center Diameter Circle", shortcut: "C", run: () => setSketchTool("circle") },
                      { id: "arc", label: "3-Point Arc", shortcut: "A", run: () => setSketchTool("arc") },
                      { id: "dim", label: "Sketch Dimension", shortcut: "D", run: () => setSketchTool("dimension") },
                      { id: "off", label: "Offset (+ / -)", shortcut: "O", dividerBefore: true, disabled: !activeVectorId && vectorShapes.length === 0, run: () => setFusionDialog({ kind: "sketchOffset", title: "Offset", sketchOffsetMm: 2 }) },
                      { id: "trim", label: "Trim", shortcut: "T", run: () => setSketchTool("trim") },
                      { id: "constr", label: "Toggle Construction", shortcut: "X", disabled: !activeVectorId, run: () => { const a = vectorShapes.find((s) => s.id === activeVectorId); if (a) setVectorShapes((vs) => vs.map((x) => (x.id === a.id ? { ...x, construction: !x.construction } : x))); } },
                      { id: "proj", label: "Project 3D Body", shortcut: "P", run: projectActiveSolidToSketch },
                      { id: "dupSk", label: "Duplicate Sketch", shortcut: "Ctrl+D", disabled: !activeVectorId, run: () => { const sk = vectorShapes.find((s) => s.id === activeVectorId); if (!sk) return; pushCadUndo(); const copy: VectorShape = { ...sk, id: `vec-${Date.now()}`, name: `${sk.name} Copy`, xMm: Number((sk.xMm + 10).toFixed(2)), points: sk.points ? sk.points.map(([px, py]) => [px, py]) : undefined }; setVectorShapes((vs) => [...vs, copy]); setActiveVectorId(copy.id); } },
                      { id: "del", label: "Delete Selected", shortcut: "Del", accent: "red", dividerBefore: true, disabled: !activeVectorId, run: () => { if (!activeVectorId) return; pushCadUndo(); setVectorShapes((vs) => { const n = vs.filter((x) => x.id !== activeVectorId); setActiveVectorId(n[0]?.id ?? ""); return n; }); } },
                      { id: "fin", label: "✓ Finish Sketch", shortcut: "Esc", accent: "green", dividerBefore: true, run: () => { setDesignMode("model3d"); setIsSketchingIn3d(false); } },
                    ] as ContextMenuItem[])
                  : ([
                      ...(lastCadCmd
                        ? [{ id: "repeat", label: `↻ Repeat ${lastCadCmd.label}`, accent: "green" as const, run: lastCadCmd.run }]
                        : []),
                      { id: "csk", label: "Create Sketch", shortcut: "K", accent: "blue", dividerBefore: Boolean(lastCadCmd), run: () => setFusionDialog({ kind: "sketchPlane", title: "Select Sketch Plane" }) },
                      { id: "ext", label: "Extrude", shortcut: "E", run: () => openCreateSolidDialog("extrude", "union") },
                      { id: "edit", label: "Edit Feature", shortcut: "Q", dividerBefore: true, disabled: solidModels.length === 0, run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) openEditSolidDialog(a); } },
                      { id: "move", label: "Move / Copy", shortcut: "M", disabled: solidModels.length === 0, run: openMoveCopyDialog },
                      { id: "fillet", label: "Fillet (Rounded)", shortcut: "F", disabled: solidModels.length === 0, run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setFusionDialog({ kind: "fillet", title: "Fillet (Rounded)", draftSolid: { ...a, bevelStyle: "fillet", bevelMm: a.bevelMm > 0 ? a.bevelMm : 2 }, editingSolidId: a.id }); } },
                      { id: "chamfer", label: "Chamfer (45°)", shortcut: "Shift+F", disabled: solidModels.length === 0, run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setFusionDialog({ kind: "chamfer", title: "Chamfer (45°)", draftSolid: { ...a, bevelStyle: "chamfer", bevelMm: a.bevelMm > 0 ? a.bevelMm : 2 }, editingSolidId: a.id }); } },
                      { id: "hole", label: "Hole (Cut)", shortcut: "H", run: () => openCreateSolidDialog("hole", "subtract") },
                      { id: "appear", label: "Appearance / Material", shortcut: "A", dividerBefore: true, disabled: solidModels.length === 0, run: () => setFusionDialog({ kind: "appearance", title: "Appearance / Material" }) },
                      { id: "floor", label: "Snap to Floor", disabled: solidModels.length === 0, run: () => { const a = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (a) setSolidModels((ms) => ms.map((x) => (x.id === a.id ? { ...x, zMm: Number((-job.thicknessMm + x.heightMm * 0.5).toFixed(2)) } : x))); } },
                      { id: "dupBody", label: "Duplicate Body", shortcut: "Ctrl+D", disabled: solidModels.length === 0, run: () => { const b = solidModels.find((m) => m.id === activeSolidId) ?? solidModels[0]; if (!b) return; pushCadUndo(); const copy: SolidModelNode = { ...b, id: `solid-${Date.now()}`, name: `${b.name} Copy`, xMm: Number((b.xMm + 10).toFixed(2)) }; setSolidModels((ms) => [...ms, copy]); setActiveSolidId(copy.id); } },
                      { id: "del", label: "Delete Body", shortcut: "Del", accent: "red", dividerBefore: true, disabled: solidModels.length === 0, run: () => { const tid = activeSolidId || solidModels[0]?.id; if (!tid) return; pushCadUndo(); setSolidModels((ms) => { const n = ms.filter((x) => x.id !== tid); setActiveSolidId(n[0]?.id ?? ""); return n; }); } },
                    ] as ContextMenuItem[])
              }
            />
          )}

          <main
            ref={mountRef}
            onContextMenu={(e) => {
              if (step === "layout" && designMode === "model3d" && !isSketchingIn3d) {
                e.preventDefault();
              }
            }}
            onPointerDownCapture={(e) => {
              // Prevent Three.js OrbitControls from treating Ctrl+Left-Click (or clicking sketch profiles while Extrude is open) as a camera Pan/Orbit!
              if (
                e.button === 0 &&
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                pickableSketchesRef.current.length > 0 &&
                (e.ctrlKey ||
                  e.metaKey ||
                  e.shiftKey ||
                  (fusionDialog?.kind === "createSolid" && fusionDialog.draftSolid?.kind === "extrude"))
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const arrowHits = raycasterRef.current.intersectObjects(extrudeArrowHitRef.current, false);
                  if (arrowHits.length === 0) {
                    const skHits = raycasterRef.current.intersectObjects(pickableSketchesRef.current, false);
                    const hasFill = skHits.some((h) => h.object.userData?.isSketchFill && h.object.userData?.sketchId);
                    if (hasFill) {
                      ctx.controls.enabled = false;
                      window.setTimeout(() => {
                        if (!extrudeDragRef.current && sceneObjectsRef.current) {
                          sceneObjectsRef.current.controls.enabled = true;
                        }
                      }, 0);
                    }
                  }
                }
              }
            }}
            onPointerDown={(e) => {
              if (e.button === 2 && step === "layout" && designMode === "model3d" && !isSketchingIn3d) {
                rightClick3dStart.current = { x: e.clientX, y: e.clientY };
              }
              // 1. Grab & Drag Fusion 3D Blue/Red Pull Arrow when Extrude/Solid dialog is open!
              if (
                e.button === 0 &&
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                fusionDialog?.draftSolid &&
                extrudeArrowHitRef.current.length > 0
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const arrowHits = raycasterRef.current.intersectObjects(extrudeArrowHitRef.current, false);
                  if (arrowHits.length > 0) {
                    e.stopPropagation();
                    const d = resolveSolidNode(fusionDialog.draftSolid, paramEnv);
                    const isCut = d.boolOp === "subtract";
                    const pAxis: SketchPlaneAxis = d.sketchPlane ?? "XY";
                    const centerCoord = pAxis === "XZ" ? d.yMm : pAxis === "YZ" ? d.xMm : d.zMm;
                    const baseOffset = isCut ? centerCoord + d.heightMm * 0.5 : centerCoord - d.heightMm * 0.5;
                    const startSignedDist = isCut ? -d.heightMm : d.heightMm;
                    const hasOtherBodies = solidModels.some((m) => m.visible && !m.suppressed && m.id !== d.id);
                    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
                    const p0 = new THREE.Vector3(d.xMm, d.yMm, topZ + d.zMm);
                    const dir3 =
                      pAxis === "XZ"
                        ? new THREE.Vector3(0, 1, 0)
                        : pAxis === "YZ"
                        ? new THREE.Vector3(1, 0, 0)
                        : new THREE.Vector3(0, 0, 1);
                    const p1 = p0.clone().add(dir3);
                    p0.project(ctx.camera);
                    p1.project(ctx.camera);
                    const sx = (p1.x - p0.x) * rect.width * 0.5;
                    const sy = -(p1.y - p0.y) * rect.height * 0.5;
                    const sLen = Math.hypot(sx, sy);
                    const axisScreenX = sLen > 1e-4 ? sx / sLen : 0;
                    const axisScreenY = sLen > 1e-4 ? sy / sLen : -1;
                    extrudeDragRef.current = {
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startSignedDist,
                      baseOffset,
                      planeAxis: pAxis,
                      axisScreenX,
                      axisScreenY,
                      hasOtherBodies,
                    };
                    ctx.controls.enabled = false;
                    setExtrudeDragHud({ x: e.clientX, y: e.clientY, dist: startSignedDist, isCut });
                    return;
                  }
                }
              }
              // 1b. 2-Point 3D Measure Tool (click any 2 points on 3D bodies or sketches!)
              if (
                e.button === 0 &&
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                fusionDialog?.kind === "measure"
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const targets: THREE.Object3D[] = [...pickableSolidsRef.current, ...pickableSketchesRef.current];
                  const hits = raycasterRef.current.intersectObjects(targets, false);
                  if (hits.length > 0) {
                    const pt = hits[0].point;
                    const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
                    const picked: [number, number, number] = [
                      Number(pt.x.toFixed(2)),
                      Number(pt.y.toFixed(2)),
                      Number((pt.z - topZ).toFixed(2)),
                    ];
                    setMeasurePoints((prev) => (prev.length >= 2 ? [picked] : [...prev, picked]));
                    return;
                  }
                }
              }
              if (fusionDialog?.kind === "sketchPlane" && e.button === 0) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const planeHits = raycasterRef.current.intersectObjects(pickablePlanesRef.current, false);
                  if (planeHits.length > 0) {
                    const zVal = Number(planeHits[0].object.userData?.sketchPlaneZ ?? 0);
                    const pAxis = (planeHits[0].object.userData?.sketchPlaneAxis as SketchPlaneAxis) ?? "XY";
                    setHoveredPlaneLabel("");
                    setFusionDialog(null);
                    setActiveVectorId("");
                    setSelectedRegionIds([]);
                    setSketchPlaneAxis(pAxis);
                    setSketchPlaneZMm(zVal);
                    setSketchTool("rect");
                    setIsSketchingIn3d(true);
                    return;
                  }
                  const solidHits = raycasterRef.current.intersectObjects(pickableSolidsRef.current, false);
                  if (solidHits.length > 0) {
                    const sid = String(solidHits[0].object.userData?.solidId ?? "");
                    const body = effectiveSolidModels.find((m) => m.id === sid);
                    if (body) {
                      const faceZ = Number((body.zMm + body.heightMm * 0.5).toFixed(2));
                      setHoveredPlaneLabel("");
                      setFusionDialog(null);
                      setActiveVectorId("");
                      setSelectedRegionIds([]);
                      setSketchPlaneAxis("XY");
                      setSketchPlaneZMm(faceZ);
                      setSketchTool("rect");
                      setIsSketchingIn3d(true);
                      return;
                    }
                  }
                }
              }
              // Click-to-Place Hole (H): clicking ANY 3D solid body face drops the hole right at the clicked (X, Y) spot!
              if (
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                fusionDialog?.kind === "createSolid" &&
                fusionDialog.draftSolid?.kind === "hole" &&
                e.button === 0 &&
                !extrudeDragRef.current
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const arrowHits = raycasterRef.current.intersectObjects(extrudeArrowHitRef.current, false);
                  if (arrowHits.length === 0) {
                    const solidHits = raycasterRef.current.intersectObjects(pickableSolidsRef.current, false);
                    if (solidHits.length > 0) {
                      const pt = solidHits[0].point;
                      const topZ = job.zZero === "top" ? 0 : job.thicknessMm;
                      const snapInc = e.shiftKey ? 0.1 : 0.5;
                      const hx = Number((Math.round(pt.x / snapInc) * snapInc).toFixed(2));
                      const hy = Number((Math.round(pt.y / snapInc) * snapInc).toFixed(2));
                      const faceZ = pt.z - topZ;
                      const cur = fusionDialog.draftSolid;
                      const hVal = Math.max(1, cur.heightMm);
                      setFusionDialog({
                        ...fusionDialog,
                        draftSolid: {
                          ...cur,
                          xMm: hx,
                          yMm: hy,
                          zMm: Number((faceZ - hVal * 0.5).toFixed(2)),
                        },
                      });
                      setLastSavedMsg(`Hole placed at X=${hx}, Y=${hy} mm`);
                      return;
                    }
                  }
                }
              }
              // Allow clicking OR Ctrl/Shift+Clicking ANY decomposed sketch region in 3D while Extrude dialog is open (true Fusion multi-profile toggle!)
              if (
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                fusionDialog?.kind === "createSolid" &&
                fusionDialog.draftSolid?.kind === "extrude" &&
                e.button === 0 &&
                !extrudeDragRef.current
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const arrowHits = raycasterRef.current.intersectObjects(extrudeArrowHitRef.current, false);
                  if (arrowHits.length === 0) {
                    const skHits = raycasterRef.current.intersectObjects(pickableSketchesRef.current, false);
                    const fillHits = skHits.filter((h) => h.object.userData?.isSketchFill && h.object.userData?.sketchId);
                    if (fillHits.length > 0) {
                      const minD = fillHits[0].distance;
                      const nearFills = fillHits.filter((h) => h.distance - minD <= 0.8);
                      nearFills.sort((a, b) => Number(a.object.userData?.sketchArea ?? 1e9) - Number(b.object.userData?.sketchArea ?? 1e9));
                      const pickedId = String(nearFills[0]?.object.userData?.sketchId ?? "");
                      const pickedReg = resolvedSketchRegions.find((r) => r.id === pickedId);
                      if (pickedReg && fusionDialog.draftSolid) {
                        const cur = fusionDialog.draftSolid;
                        const existingIds =
                          selectedRegionIds.length > 0
                            ? selectedRegionIds
                            : cur.sketchId
                            ? [cur.sketchId]
                            : [];
                        // Toggle clicked profile in/out of the active Extrude (keep at least 1 profile active!)
                        let nextIds: string[];
                        if (existingIds.includes(pickedReg.id)) {
                          nextIds = existingIds.length > 1 ? existingIds.filter((x) => x !== pickedReg.id) : existingIds;
                        } else {
                          nextIds = [...existingIds, pickedReg.id];
                        }
                        const nextRegs = nextIds
                          .map((rid) => resolvedSketchRegions.find((r) => r.id === rid))
                          .filter((r): r is SketchRegion => Boolean(r));
                        if (nextRegs.length > 0) {
                          setSelectedRegionIds(nextRegs.map((r) => r.id));
                          setActiveVectorId(nextRegs[nextRegs.length - 1].id);
                          const updatedDraft = buildExtrudeDraftFromRegions(nextRegs, cur, cur.boolOp);
                          setFusionDialog({
                            ...fusionDialog,
                            title: nextRegs.length > 1 ? `Extrude (${nextRegs.length} Profiles)` : "Extrude",
                            draftSolid: updatedDraft,
                          });
                        }
                        return;
                      }
                    }
                  }
                }
              }
              if (
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                !fusionDialog &&
                e.button === 0 &&
                !sceneObjectsRef.current?.transformControls?.dragging
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  // Prioritize clickable sketch profile fills (deterministic innermost-first: zero coplanar flicker!)
                  raycasterRef.current.params.Line.threshold = 2.5;
                  const skHits = raycasterRef.current.intersectObjects(pickableSketchesRef.current, false);
                  if (skHits.length > 0) {
                    const minD = skHits[0].distance;
                    const nearHits = skHits.filter((h) => h.distance - minD <= 0.8 && h.object.userData?.sketchId);
                    const fillHits = nearHits.filter((h) => h.object.userData?.isSketchFill);
                    const pool = fillHits.length > 0 ? fillHits : nearHits;
                    pool.sort((a, b) => Number(a.object.userData?.sketchArea ?? 1e9) - Number(b.object.userData?.sketchArea ?? 1e9));
                    const skid = String(pool[0]?.object.userData?.sketchId ?? "");
                    if (skid) {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        toggleRegionSelection(skid);
                      } else {
                        setSelectedRegionIds([skid]);
                        setActiveVectorId(skid);
                      }
                      return;
                    }
                  }
                  const solidHits = raycasterRef.current.intersectObjects(pickableSolidsRef.current, false);
                  if (solidHits.length > 0) {
                    const sid = String(solidHits[0].object.userData?.solidId ?? "");
                    if (sid) setActiveSolidId(sid);
                  }
                }
              }
              if (sculpt3dActive && step === "relief" && e.button === 0) {
                sculptingNow.current = true;
                raycastSculpt(e.clientX, e.clientY, true, true);
              }
            }}
            onDoubleClick={(e) => {
              if (step === "layout" && designMode === "model3d" && !isSketchingIn3d && !fusionDialog) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el && pickableSolidsRef.current.length > 0) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const solidHits = raycasterRef.current.intersectObjects(pickableSolidsRef.current, false);
                  if (solidHits.length > 0) {
                    const sid = String(solidHits[0].object.userData?.solidId ?? "");
                    const found = solidModels.find((m) => m.id === sid);
                    if (found) openEditSolidDialog(found);
                  }
                }
              }
            }}
            onPointerMove={(e) => {
              // 1. Live Dragging of Fusion 3D Extrude Pull Arrow!
              if (extrudeDragRef.current && fusionDialog?.draftSolid) {
                const drag = extrudeDragRef.current;
                const ctx = sceneObjectsRef.current;
                const camDist = ctx ? ctx.camera.position.distanceTo(ctx.controls.target) : 250;
                const mmPerPx = Math.max(0.08, camDist / 750);
                const dxPx = e.clientX - drag.startClientX;
                const dyPx = e.clientY - drag.startClientY;
                const rawDelta = (dxPx * drag.axisScreenX + dyPx * drag.axisScreenY) * mmPerPx;
                const snapInc = e.shiftKey ? 0.1 : 0.5;
                let signed = Math.round((drag.startSignedDist + rawDelta) / snapInc) * snapInc;
                if (Math.abs(signed) < 0.5) signed = signed < 0 ? -0.5 : 0.5;
                if (!drag.hasOtherBodies && signed < 0.5) signed = 0.5;
                const isCut = drag.hasOtherBodies && signed < 0;
                const newHeight = Number(Math.abs(signed).toFixed(2));
                const newCenter = Number((drag.baseOffset + (isCut ? -newHeight * 0.5 : newHeight * 0.5)).toFixed(2));
                const nextExprs = { ...(fusionDialog.draftSolid.paramExprs ?? {}) };
                delete nextExprs.heightMm;
                if (drag.planeAxis === "XZ") delete nextExprs.yMm;
                else if (drag.planeAxis === "YZ") delete nextExprs.xMm;
                else delete nextExprs.zMm;
                setFusionDialog((prev) =>
                  prev && prev.draftSolid
                    ? {
                        ...prev,
                        draftSolid: {
                          ...prev.draftSolid,
                          heightMm: newHeight,
                          ...(drag.planeAxis === "XZ"
                            ? { yMm: newCenter }
                            : drag.planeAxis === "YZ"
                            ? { xMm: newCenter }
                            : { zMm: newCenter }),
                          boolOp: isCut ? "subtract" : "union",
                          paramExprs: Object.keys(nextExprs).length ? nextExprs : undefined,
                        },
                      }
                    : prev
                );
                setExtrudeDragHud({ x: e.clientX, y: e.clientY, dist: Number(signed.toFixed(1)), isCut });
                return;
              }

              // 2. Hover feedback on 3D Extrude Pull Arrow
              if (
                step === "layout" &&
                designMode === "model3d" &&
                !isSketchingIn3d &&
                fusionDialog?.draftSolid &&
                extrudeArrowHitRef.current.length > 0
              ) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const hit = raycasterRef.current.intersectObjects(extrudeArrowHitRef.current, false).length > 0;
                  if (hit !== hoveringExtrudeArrow) {
                    setHoveringExtrudeArrow(hit);
                    for (const obj of extrudeArrowHitRef.current) {
                      const mat = obj.material as THREE.MeshBasicMaterial;
                      if (mat.visible && obj.userData.baseColor) {
                        mat.color.setHex(hit ? 0xffffff : obj.userData.baseColor);
                      }
                    }
                    needsRenderRef.current = true;
                  }
                }
              }

              // 3. Hover highlighting on Sketch Planes when choosing a Sketch Plane
              if (e.buttons === 0 && fusionDialog?.kind === "sketchPlane" && pickablePlanesRef.current.length > 0) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  const hits = raycasterRef.current.intersectObjects(pickablePlanesRef.current, false);
                  const hitObj = hits[0]?.object ?? null;
                  let changed = false;
                  for (const pl of pickablePlanesRef.current) {
                    const mat = pl.material as THREE.MeshBasicMaterial;
                    const baseCol = pl.userData.baseColor ?? 0xf59e0b;
                    const baseOp = pl.userData.baseOpacity ?? 0.28;
                    const isHot = pl === hitObj;
                    // Keep each plane's unique color while making the hovered plane glow vividly & dimming other planes!
                    const wantColor = baseCol;
                    const wantOp = isHot ? 0.60 : hitObj ? Math.max(0.11, baseOp * 0.48) : baseOp;
                    if (mat.color.getHex() !== wantColor || Math.abs(mat.opacity - wantOp) > 0.01) {
                      mat.color.setHex(wantColor);
                      mat.opacity = wantOp;
                      changed = true;
                    }
                    const edgeLine = pl.userData.edgeLine as THREE.LineSegments | undefined;
                    if (edgeLine) {
                      const eMat = edgeLine.material as THREE.LineBasicMaterial;
                      const wantEdgeCol = isHot ? 0xffffff : baseCol;
                      const wantEdgeOp = isHot ? 1.0 : hitObj ? 0.55 : 0.95;
                      if (eMat.color.getHex() !== wantEdgeCol || Math.abs(eMat.opacity - wantEdgeOp) > 0.01) {
                        eMat.color.setHex(wantEdgeCol);
                        eMat.opacity = wantEdgeOp;
                        changed = true;
                      }
                    }
                  }
                  const nextLbl = hitObj ? String(hitObj.userData?.sketchPlaneLabel ?? "") : "";
                  if (nextLbl !== hoveredPlaneLabelRef.current) {
                    hoveredPlaneLabelRef.current = nextLbl;
                    setHoveredPlaneLabel(nextLbl);
                    if (hitObj && typeof hitObj.userData?.baseColor === "number") {
                      setHoveredPlaneColor(`#${hitObj.userData.baseColor.toString(16).padStart(6, "0")}`);
                    }
                  }
                  if (changed) needsRenderRef.current = true;
                }
              }

              // 4. Fusion-style 3D Hover Feedback (paused during orbit/drag; only updates React when target changes!)
              if (e.buttons === 0 && step === "layout" && designMode === "model3d" && !isSketchingIn3d && !fusionDialog) {
                const ctx = sceneObjectsRef.current;
                const el = mountRef.current;
                if (ctx && el) {
                  const rect = el.getBoundingClientRect();
                  const ndc = new THREE.Vector2(
                    ((e.clientX - rect.left) / rect.width) * 2 - 1,
                    -((e.clientY - rect.top) / rect.height) * 2 + 1
                  );
                  raycasterRef.current.setFromCamera(ndc, ctx.camera);
                  raycasterRef.current.params.Line.threshold = 2.5;
                  const skHits = raycasterRef.current.intersectObjects(pickableSketchesRef.current, false);
                  let hoveredSkId = "";
                  if (skHits.length > 0) {
                    const minD = skHits[0].distance;
                    const nearHits = skHits.filter((h) => h.distance - minD <= 0.8 && h.object.userData?.sketchId);
                    const fillHits = nearHits.filter((h) => h.object.userData?.isSketchFill);
                    const pool = fillHits.length > 0 ? fillHits : nearHits;
                    pool.sort((a, b) => Number(a.object.userData?.sketchArea ?? 1e9) - Number(b.object.userData?.sketchArea ?? 1e9));
                    hoveredSkId = String(pool[0]?.object.userData?.sketchId ?? "");
                  }
                  let changed = false;
                  for (const obj of pickableSketchesRef.current) {
                    if (obj.userData?.isSketchFill) {
                      const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
                      const targetOp = obj.userData.sketchId === hoveredSkId ? 0.44 : (obj.userData.baseOpacity ?? 0.14);
                      if (Math.abs(mat.opacity - targetOp) > 0.01) {
                        mat.opacity = targetOp;
                        changed = true;
                      }
                    }
                  }
                  if (changed) needsRenderRef.current = true;

                  let nextInfo = "";
                  if (hoveredSkId) {
                    const reg = resolvedSketchRegions.find((r) => r.id === hoveredSkId);
                    const sk = !reg ? resolvedVectorShapes.find((s) => s.id === hoveredSkId) : undefined;
                    if (reg) {
                      nextInfo = `Sketch Profile: ${reg.name} (${reg.widthMm.toFixed(1)}×${reg.heightMm.toFixed(1)} mm) · Click to select · E to Extrude`;
                    } else if (sk) {
                      nextInfo = `Sketch Profile: ${sk.name} (${sk.widthMm.toFixed(1)}×${sk.heightMm.toFixed(1)} mm) · Click to select · E to Extrude`;
                    }
                  } else {
                    const solidHits = raycasterRef.current.intersectObjects(pickableSolidsRef.current, false);
                    if (solidHits.length > 0) {
                      const sid = String(solidHits[0].object.userData?.solidId ?? "");
                      const body = effectiveSolidModels.find((m) => m.id === sid);
                      if (body) {
                        const topFaceZ = (body.zMm + body.heightMm * 0.5).toFixed(1);
                        nextInfo = `Body: ${body.name} (${body.widthMm.toFixed(1)}×${body.depthMm.toFixed(1)}×${body.heightMm.toFixed(1)} mm · Top Z=${topFaceZ}) · Double-click to Edit`;
                      }
                    }
                  }
                  if (nextInfo !== hovered3dInfoRef.current) {
                    hovered3dInfoRef.current = nextInfo;
                    setHovered3dInfo(nextInfo);
                  }
                }
              }

              if (sculpt3dActive && step === "relief") {
                raycastSculpt(e.clientX, e.clientY, sculptingNow.current, false);
              }
            }}
            onPointerUp={(e) => {
              sculptingNow.current = false;
              if (extrudeDragRef.current) {
                extrudeDragRef.current = null;
                setExtrudeDragHud(null);
                const ctx = sceneObjectsRef.current;
                if (ctx) ctx.controls.enabled = true;
                return;
              }
              if (e.button === 2 && rightClick3dStart.current && step === "layout" && designMode === "model3d" && !isSketchingIn3d) {
                const moved = Math.hypot(e.clientX - rightClick3dStart.current.x, e.clientY - rightClick3dStart.current.y);
                rightClick3dStart.current = null;
                if (moved < 5) {
                  setContextMenu({ x: e.clientX, y: e.clientY, mode: "solid" });
                }
              }
            }}
            onPointerLeave={() => {
              sculptingNow.current = false;
              setHoveredPlaneLabel("");
              setHovered3dInfo("");
              setHoveringExtrudeArrow(false);
              if (extrudeDragRef.current) {
                extrudeDragRef.current = null;
                setExtrudeDragHud(null);
                const ctx = sceneObjectsRef.current;
                if (ctx) ctx.controls.enabled = true;
              }
              if (sceneObjectsRef.current?.brushRing) sceneObjectsRef.current.brushRing.visible = false;
            }}
            style={{
              display: step === "layout" && (designMode !== "model3d" || isSketchingIn3d) ? "none" : "block",
              position: "relative",
              width: "100%",
              height: "100%",
              overflow: "hidden",
              cursor:
                extrudeDragHud || hoveringExtrudeArrow
                  ? "ns-resize"
                  : fusionDialog?.kind === "measure"
                  ? "crosshair"
                  : fusionDialog?.kind === "sketchPlane"
                  ? hoveredPlaneLabel
                    ? "pointer"
                    : "crosshair"
                  : hovered3dInfo
                  ? "pointer"
                  : sculpt3dActive && step === "relief"
                  ? "crosshair"
                  : "default",
            }}
          />

          {/* Floating Fusion 3D Hover Status Pill (Bottom-Left above Timeline) */}
          {step === "layout" && designMode === "model3d" && !isSketchingIn3d && hovered3dInfo && !extrudeDragHud && (
            <div
              style={{
                position: "absolute",
                bottom: 44,
                left: 14,
                zIndex: 28,
                padding: "4px 10px",
                borderRadius: 5,
                background: "rgba(32, 34, 37, 0.92)",
                border: "1px solid #0696d7",
                color: "#e2e8f0",
                fontSize: 11,
                fontWeight: 600,
                pointerEvents: "none",
                boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
              }}
            >
              {hovered3dInfo}
            </div>
          )}

          {/* Floating Live Distance Badge while dragging the 3D Blue/Red Extrude Pull Arrow */}
          {extrudeDragHud && (
            <div
              style={{
                position: "fixed",
                left: extrudeDragHud.x + 16,
                top: extrudeDragHud.y - 16,
                zIndex: 150,
                padding: "4px 9px",
                borderRadius: 5,
                background: "rgba(15, 23, 42, 0.95)",
                border: `1px solid ${extrudeDragHud.isCut ? "#ef4444" : "#38bdf8"}`,
                color: extrudeDragHud.isCut ? "#fca5a5" : "#e0f2fe",
                fontSize: 12,
                fontWeight: 700,
                pointerEvents: "none",
                boxShadow: "0 6px 18px rgba(0,0,0,0.6)",
              }}
            >
              {extrudeDragHud.dist >= 0 ? `+${extrudeDragHud.dist.toFixed(1)}` : extrudeDragHud.dist.toFixed(1)} mm · {extrudeDragHud.isCut ? "Cut" : "Join"}
            </div>
          )}

          {/* Floating Top-Right 3D Camera Preset Bar */}
          {step !== "layout" && step !== "woodworking" && (
            <div
              style={{
                position: "absolute",
                top: 14,
                right: 16,
                zIndex: 20,
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 6px",
                borderRadius: 10,
                background: "rgba(18, 22, 30, 0.9)",
                backdropFilter: "blur(8px)",
                border: "1px solid var(--hc-border-strong, #334155)",
              }}
            >
              {(["iso", "top", "front", "side"] as const).map((preset) => (
                <button
                  key={preset}
                  onClick={() => setCameraPreset(preset)}
                  style={{
                    padding: "4px 9px",
                    borderRadius: 6,
                    border: "none",
                    background: "var(--hc-panel-bg, #1e293b)",
                    color: "var(--hc-text, #e2e8f0)",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                    textTransform: "capitalize",
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          {/* Floating Bottom Display & Material Sphere Dock (Relief/Toolpaths/Simulate only; FusionViewportControls owns Design) */}
          {step !== "layout" && step !== "woodworking" && (
            <div
              style={{
                position: "absolute",
                bottom: 16,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 20,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 7,
                padding: "8px 16px",
                borderRadius: 14,
                background: "var(--hc-header-bg, rgba(18, 22, 30, 0.92))",
                backdropFilter: "blur(10px)",
                border: "1px solid var(--hc-border-strong, #334155)",
                boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", fontWeight: 600, marginRight: 2 }}>Display</span>
                {(
                  [
                    ["material", "Material"],
                    ["clay", "Clay"],
                    ["heatmap", "Height"],
                    ["wireframe", "Wire"],
                  ] as [ShadingMode, string][]
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    onClick={() => setShading(m)}
                    style={{
                      width: 68,
                      padding: "4px 0",
                      borderRadius: 999,
                      border: shading === m ? "1px solid var(--hc-accent-secondary, #60a5fa)" : "1px solid transparent",
                      background: shading === m ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #1e293b)",
                      color: shading === m ? "#fff" : "var(--hc-muted, #cbd5e1)",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                      textAlign: "center",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", fontWeight: 600, marginRight: 2 }}>Finish</span>
                {PREVIEW_MATERIALS.map((mat) => {
                  const hex = `#${mat.color.toString(16).padStart(6, "0")}`;
                  const active = shading === "material" && previewMatId === mat.id;
                  return (
                    <button
                      key={mat.id}
                      title={mat.label}
                      onClick={() => {
                        setShading("material");
                        setPreviewMatId(mat.id);
                      }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        padding: 0,
                        cursor: "pointer",
                        border: active ? "2px solid #60a5fa" : "1px solid rgba(255,255,255,0.22)",
                        boxShadow: active ? "0 0 0 2px rgba(59,130,246,0.45)" : "inset -3px -3px 6px rgba(0,0,0,0.5)",
                        background: `radial-gradient(circle at 32% 30%, #ffffff55 0%, ${hex} 48%, #00000099 100%)`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Lower-Right 3D Mesh Export Pill (.STL / .3MF) (Design uses top ribbon INSERT / EXPORT so timeline stays clear) */}
          {step !== "layout" && step !== "woodworking" && (
            <div
              style={{
                position: "absolute",
                bottom: 16,
                right: 16,
                zIndex: 20,
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 12px",
                borderRadius: 12,
                background: "var(--hc-header-bg, rgba(18, 22, 30, 0.92))",
                backdropFilter: "blur(10px)",
                border: "1px solid var(--hc-border-strong, #334155)",
                boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
              }}
            >
              <span style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", fontWeight: 600 }}>Export 3D:</span>
              <button
                onClick={() => handleExportMesh("stl")}
                style={{
                  padding: "5px 10px",
                  borderRadius: 7,
                  border: "none",
                  background: "var(--hc-accent, #2563eb)",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ↓ .STL
              </button>
              <button
                onClick={() => handleExportMesh("3mf")}
                style={{
                  padding: "5px 10px",
                  borderRadius: 7,
                  border: "none",
                  background: "#0284c7",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ↓ .3MF
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
