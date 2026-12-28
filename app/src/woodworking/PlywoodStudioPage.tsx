import React, { useEffect, useMemo, useRef, useState } from "react";
import { JobConfig } from "../camEngine";
import { SolidModelNode } from "../solidCsg";
import { UI } from "../uiTheme";
import {
  buildPlywoodDesign,
  buildPlywoodSendPayload,
  DEFAULT_PLYWOOD_CONFIG,
  nestPlywoodParts,
  PlywoodBuilderKind,
  PlywoodConfig,
} from "./plywoodEngine";
import { Plywood3DPreview } from "./Plywood3DPreview";
import { usePersistedWoodworkingState } from "./woodworkingStorage";
import { DogboneStyle, WoodworkingSendPayload } from "./woodworkingTypes";

interface PlywoodStudioPageProps {
  job: JobConfig;
  solidModels: SolidModelNode[];
  incomingBuilder?: { seq: number; builder: PlywoodBuilderKind } | null;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
  onOpenCutList?: (items: Array<{ label: string; widthMm: number; depthMm: number; thicknessMm: number; qty: number }>, sheetW: number, sheetD: number) => void;
}

const BUILDER_CARDS: Array<{ id: PlywoodBuilderKind; title: string; subtitle: string; badge: string }> = [
  { id: "fingerBox", title: "Finger-Joint Box", subtitle: "Interlocking tabs, lid & dividers", badge: "JOINERY" },
  { id: "cabinet", title: "Cabinet Carcass", subtitle: "Stopped dados + 32mm shelf pins", badge: "CABINET" },
  { id: "drawerBox", title: "Drawer Box", subtitle: "Bottom groove + Blum notches", badge: "DRAWER" },
  { id: "shakerDoor", title: "Shaker Door", subtitle: "Stepped panel + 35mm hinges", badge: "DOOR" },
  { id: "frenchCleat", title: "French Cleat Rack", subtitle: "45° wall cleat + drill/clamp bays", badge: "STORAGE" },
  { id: "tambourDoor", title: "Tambour Roll-Top", subtitle: "Linked slats + 90° curved track", badge: "ROLLTOP" },
  { id: "slottedFurniture", title: "Slotted Furniture", subtitle: "Cross-lap stool, stand & organizer", badge: "FLAT-PACK" },
  { id: "waffleSlicer", title: "3D Waffle Slicer", subtitle: "Ribbed interlocking 3D slices", badge: "SLICER" },
  { id: "vFoldBox", title: "90° V-Groove Fold", subtitle: "Seamless grain-wrapped mitre box", badge: "V-FOLD" },
  { id: "kerfBend", title: "Kerf / Living Hinge", subtitle: "V-groove kerf bend & flex slits", badge: "FLEX" },
  { id: "toleranceComb", title: "Fit Tolerance Comb", subtitle: "5-slot scrap plywood gauge", badge: "TEST" },
];

const SHEET_PRESETS: Array<{ label: string; w: number; d: number }> = [
  { label: "Sync Job", w: 0, d: 0 },
  { label: "600 × 600", w: 600, d: 600 },
  { label: "610 × 1220", w: 1220, d: 610 },
  { label: "1220 × 1220", w: 1220, d: 1220 },
  { label: "1525 × 1525", w: 1525, d: 1525 },
  { label: "2440 × 1220", w: 2440, d: 1220 },
];

export const PlywoodStudioPage: React.FC<PlywoodStudioPageProps> = ({ job, solidModels, incomingBuilder, onSendPayload, onOpenCutList }) => {
  const [cfg, setCfg] = usePersistedWoodworkingState<PlywoodConfig>("plywood.cfg", () => ({
    ...DEFAULT_PLYWOOD_CONFIG,
    sheetWidthMm: Math.max(300, job.widthMm),
    sheetDepthMm: Math.max(300, job.depthMm),
    thicknessMm: Math.max(3, Math.min(30, job.thicknessMm)),
    ...(incomingBuilder ? { builder: incomingBuilder.builder } : {}),
  }));
  const lastIncomingBuilderRef = useRef<number>(0);
  useEffect(() => {
    if (!incomingBuilder || incomingBuilder.seq === lastIncomingBuilderRef.current) return;
    lastIncomingBuilderRef.current = incomingBuilder.seq;
    setCfg((c) => ({ ...c, builder: incomingBuilder.builder }));
    setActiveSheetIdx(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [incomingBuilder]);
  const [viewMode, setViewMode] = usePersistedWoodworkingState<"sheet" | "iso3d">("plywood.viewMode", "sheet");
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [camTrigger, setCamTrigger] = useState<{ preset: "iso" | "front" | "top"; seq: number }>({ preset: "iso", seq: 0 });

  // Interactive Pan & Zoom for Flat Cut-Sheet Canvas
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  const patch = (p: Partial<PlywoodConfig>) => setCfg((c) => ({ ...c, ...p }));
  const resetSheetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const buildOut = useMemo(() => buildPlywoodDesign(cfg, solidModels), [cfg, solidModels]);
  const nesting = useMemo(
    () =>
      nestPlywoodParts(
        buildOut.parts,
        cfg.sheetWidthMm,
        cfg.sheetDepthMm,
        cfg.partSpacingMm,
        cfg.sheetMarginMm,
        cfg.grainLocked
      ),
    [buildOut.parts, cfg.sheetWidthMm, cfg.sheetDepthMm, cfg.partSpacingMm, cfg.sheetMarginMm, cfg.grainLocked]
  );

  const safeSheetIdx = Math.min(activeSheetIdx, Math.max(0, nesting.sheetCount - 1));
  const currentSheetPlacements = useMemo(
    () => nesting.placements.filter((p) => p.sheetIndex === safeSheetIdx),
    [nesting.placements, safeSheetIdx]
  );

  const hoveredPlacement = hoveredPartId
    ? currentSheetPlacements.find((p) => p.partId === hoveredPartId) ?? null
    : null;
  const hoveredPart = hoveredPlacement
    ? buildOut.parts.find((p) => p.id === hoveredPlacement.partId) ?? null
    : null;

  const handleSend = (targetStep: "toolpaths" | "layout") => {
    const payload = buildPlywoodSendPayload(cfg, buildOut, nesting, safeSheetIdx, targetStep);
    onSendPayload(payload);
  };

  // Compute clean SVG viewBox with zoom & pan + space for dimension rulers
  const padL = Math.max(36, cfg.sheetWidthMm * 0.065);
  const padT = Math.max(30, cfg.sheetDepthMm * 0.055);
  const padR = Math.max(24, cfg.sheetWidthMm * 0.04);
  const padB = Math.max(28, cfg.sheetDepthMm * 0.05);
  const fullW = cfg.sheetWidthMm + padL + padR;
  const fullH = cfg.sheetDepthMm + padT + padB;
  const vbW = fullW / zoom;
  const vbH = fullH / zoom;
  const vbX = -padL + (fullW - vbW) * 0.5 - pan.x;
  const vbY = -padT + (fullH - vbH) * 0.5 - pan.y;

  // Dynamic ruler tick interval (50 / 100 / 200 / 500 mm)
  const tickStep = cfg.sheetWidthMm > 1400 ? 250 : cfg.sheetWidthMm > 700 ? 100 : 50;
  const xTicks: number[] = [];
  for (let x = 0; x <= cfg.sheetWidthMm; x += tickStep) xTicks.push(x);
  const yTicks: number[] = [];
  for (let y = 0; y <= cfg.sheetDepthMm; y += tickStep) yTicks.push(y);
  const baseFont = Math.max(8, cfg.sheetWidthMm * 0.0155);

  const segBtn = (active: boolean): React.CSSProperties => ({
    padding: "4px 11px",
    borderRadius: 6,
    border: "none",
    fontSize: 11.5,
    fontWeight: 700,
    cursor: "pointer",
    background: active ? "var(--hc-accent, #2563eb)" : "transparent",
    color: active ? "#fff" : "var(--hc-muted, #94a3b8)",
  });

  const miniToolBtn: React.CSSProperties = {
    padding: "4px 8px",
    borderRadius: 6,
    border: "1px solid var(--hc-border-strong, #30363d)",
    background: "var(--hc-subpanel-bg, #11161f)",
    color: "var(--hc-text, #e2e8f0)",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        {/* Builder Selector */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            PLYWOOD &amp; FLAT-PACK BUILDER
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {BUILDER_CARDS.map((b) => {
              const active = cfg.builder === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    if (b.id === "cabinet" && cfg.boxHeightMm < 240) {
                      patch({
                        builder: b.id,
                        boxWidthMm: Math.max(cfg.boxWidthMm, 360),
                        boxDepthMm: Math.max(cfg.boxDepthMm, 220),
                        boxHeightMm: 420,
                      });
                    } else if (b.id === "drawerBox") {
                      patch({
                        builder: b.id,
                        boxWidthMm: 380,
                        boxDepthMm: 420,
                        boxHeightMm: 140,
                      });
                    } else if (b.id === "shakerDoor") {
                      patch({
                        builder: b.id,
                        boxWidthMm: 380,
                        boxHeightMm: 520,
                        thicknessMm: Math.max(18, cfg.thicknessMm),
                      });
                    } else if (b.id === "frenchCleat") {
                      patch({
                        builder: b.id,
                        boxWidthMm: 420,
                        boxDepthMm: 180,
                        boxHeightMm: 220,
                      });
                    } else if (b.id === "tambourDoor") {
                      patch({
                        builder: b.id,
                        boxWidthMm: 340,
                        boxDepthMm: 260,
                        boxHeightMm: 280,
                      });
                    } else {
                      patch({ builder: b.id });
                    }
                    setActiveSheetIdx(0);
                    resetSheetView();
                  }}
                  style={{
                    textAlign: "left",
                    padding: "7px 8px",
                    borderRadius: 7,
                    border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                    background: active ? "rgba(56, 189, 248, 0.14)" : "var(--hc-subpanel-bg, #11161f)",
                    color: active ? "var(--hc-text, #f8fafc)" : "var(--hc-muted, #cbd5e1)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{b.title}</span>
                    <span
                      style={{
                        fontSize: 8.5,
                        padding: "1px 4px",
                        borderRadius: 4,
                        background: active ? "var(--hc-accent, #2563eb)" : "var(--hc-panel-bg, #1f252e)",
                        color: "#fff",
                        fontWeight: 700,
                      }}
                    >
                      {b.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: "var(--hc-muted, #94a3b8)", marginTop: 2 }}>{b.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sheet & Caliper Thickness */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            SHEET GOODS &amp; CALIPER FIT
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
            {SHEET_PRESETS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => {
                  patch({
                    sheetWidthMm: sp.w === 0 ? job.widthMm : sp.w,
                    sheetDepthMm: sp.d === 0 ? job.depthMm : sp.d,
                  });
                  resetSheetView();
                }}
                style={{
                  fontSize: 10,
                  padding: "3px 7px",
                  borderRadius: 5,
                  border: "1px solid var(--hc-border-strong, #30363d)",
                  background: "var(--hc-subpanel-bg, #11161f)",
                  color: "var(--hc-text, #cbd5e1)",
                  cursor: "pointer",
                }}
              >
                {sp.label}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={UI.label}>
              Sheet W (mm)
              <input type="number" min={150} max={3000} value={cfg.sheetWidthMm} onChange={(e) => patch({ sheetWidthMm: Number(e.target.value) || 600 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Sheet D (mm)
              <input type="number" min={150} max={3000} value={cfg.sheetDepthMm} onChange={(e) => patch({ sheetDepthMm: Number(e.target.value) || 600 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Measured Thick (mm)
              <input type="number" min={2} max={40} step={0.1} value={cfg.thicknessMm} onChange={(e) => patch({ thicknessMm: Number(e.target.value) || 12 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Joint Tolerance (mm)
              <input type="number" min={-0.2} max={1.0} step={0.05} value={cfg.toleranceMm} onChange={(e) => patch({ toleranceMm: Number(e.target.value) })} style={UI.input} />
            </label>
          </div>
        </div>

        {/* Builder-Specific Parameters */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            DIMENSIONS &amp; JOINERY
          </div>
          {cfg.builder !== "toleranceComb" && (
            <div style={{ display: "grid", gridTemplateColumns: cfg.builder === "shakerDoor" || cfg.builder === "kerfBend" ? "1fr 1fr" : "1fr 1fr 1fr", gap: 6, marginBottom: 8 }}>
              <label style={UI.label}>
                W (mm)
                <input type="number" min={40} max={2400} value={cfg.boxWidthMm} onChange={(e) => patch({ boxWidthMm: Number(e.target.value) || 200 })} style={UI.input} />
              </label>
              {cfg.builder !== "shakerDoor" && (
                <label style={UI.label}>
                  D (mm)
                  <input type="number" min={40} max={2400} value={cfg.boxDepthMm} onChange={(e) => patch({ boxDepthMm: Number(e.target.value) || 150 })} style={UI.input} />
                </label>
              )}
              {cfg.builder !== "kerfBend" && (
                <label style={UI.label}>
                  H (mm)
                  <input type="number" min={30} max={2400} value={cfg.boxHeightMm} onChange={(e) => patch({ boxHeightMm: Number(e.target.value) || 120 })} style={UI.input} />
                </label>
              )}
            </div>
          )}

          {cfg.builder === "drawerBox" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Corner Joinery
                <select value={cfg.drawerJoint} onChange={(e) => patch({ drawerJoint: e.target.value as "rabbet" | "finger" })} style={UI.input}>
                  <option value="rabbet">CNC Rabbeted</option>
                  <option value="finger">Finger-Jointed</option>
                </select>
              </label>
              <label style={UI.label}>
                Bottom Ply (mm)
                <input type="number" min={4} max={12} step={0.5} value={cfg.drawerBottomThickMm} onChange={(e) => patch({ drawerBottomThickMm: Number(e.target.value) || 6 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Pull Spacing (mm, 0=off)
                <input type="number" min={0} max={320} step={16} value={cfg.drawerPullSpacingMm} onChange={(e) => patch({ drawerPullSpacingMm: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--hc-text, #cbd5e1)" }}>
                <input type="checkbox" checked={cfg.drawerUndermountNotches} onChange={(e) => patch({ drawerUndermountNotches: e.target.checked })} />
                Blum Undermount Notches
              </label>
            </div>
          )}

          {cfg.builder === "shakerDoor" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Stile / Rail W (mm)
                <input type="number" min={30} max={120} value={cfg.shakerStileWidthMm} onChange={(e) => patch({ shakerStileWidthMm: Number(e.target.value) || 58 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Panel Pocket Depth
                <input type="number" min={2} max={14} step={0.5} value={cfg.shakerPanelDepthMm} onChange={(e) => patch({ shakerPanelDepthMm: Number(e.target.value) || 6.5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Hinge Edge
                <select value={cfg.shakerHingeSide} onChange={(e) => patch({ shakerHingeSide: e.target.value as "left" | "right" })} style={UI.input}>
                  <option value="left">Left Hinged</option>
                  <option value="right">Right Hinged</option>
                </select>
              </label>
              <label style={UI.label}>
                Pull Spacing (mm)
                <input type="number" min={0} max={320} step={16} value={cfg.shakerPullSpacingMm} onChange={(e) => patch({ shakerPullSpacingMm: Number(e.target.value) })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.shakerEuroHinges} onChange={(e) => patch({ shakerEuroHinges: e.target.checked })} />
                Bore Back-Side 35 mm European Cup Hinges (+ pilot holes)
              </label>
            </div>
          )}

          {cfg.builder === "fingerBox" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Fingers (odd)
                <input type="number" min={3} max={15} step={2} value={cfg.fingerCount} onChange={(e) => patch({ fingerCount: Number(e.target.value) || 5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dividers
                <input type="number" min={0} max={4} value={cfg.dividerCount} onChange={(e) => patch({ dividerCount: Number(e.target.value) || 0 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.includeLid} onChange={(e) => patch({ includeLid: e.target.checked })} />
                Include Interlocking Top Lid
              </label>
            </div>
          )}

          {cfg.builder === "cabinet" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Shelves
                <input type="number" min={0} max={8} value={cfg.shelfCount} onChange={(e) => patch({ shelfCount: Number(e.target.value) || 0 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dado Depth (mm)
                <input type="number" min={2} max={12} step={0.5} value={cfg.dadoDepthMm} onChange={(e) => patch({ dadoDepthMm: Number(e.target.value) || 5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Toe-Kick H (mm)
                <input type="number" min={0} max={150} value={cfg.toeKickHeightMm} onChange={(e) => patch({ toeKickHeightMm: Number(e.target.value) || 0 })} style={UI.input} />
              </label>
              <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 4 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--hc-text, #cbd5e1)" }}>
                  <input type="checkbox" checked={cfg.includeBackPanel} onChange={(e) => patch({ includeBackPanel: e.target.checked })} />
                  Back Panel Rabbet
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--hc-text, #cbd5e1)" }}>
                  <input type="checkbox" checked={cfg.includeShelfPins32mm} onChange={(e) => patch({ includeShelfPins32mm: e.target.checked })} />
                  32mm Shelf Pins
                </label>
              </div>
            </div>
          )}

          {cfg.builder === "frenchCleat" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Tool Storage Style
                <select value={cfg.cleatRackPreset} onChange={(e) => patch({ cleatRackPreset: e.target.value as PlywoodConfig["cleatRackPreset"] })} style={UI.input}>
                  <option value="drillHolster">Cordless Drill / Driver Holster Rack</option>
                  <option value="clampRack">Parallel / F-Clamp &amp; Mallet Rack</option>
                  <option value="shopShelf">Heavy-Duty French Cleat Shop Shelf</option>
                </select>
              </label>
              {cfg.cleatRackPreset !== "shopShelf" && (
                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Tool Bays / Slots
                  <input type="number" min={2} max={8} value={cfg.cleatSlotCount} onChange={(e) => patch({ cleatSlotCount: Number(e.target.value) || 4 })} style={UI.input} />
                </label>
              )}
            </div>
          )}

          {cfg.builder === "tambourDoor" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Slat Width (mm)
                <input type="number" min={10} max={32} value={cfg.tambourSlatWidthMm} onChange={(e) => patch({ tambourSlatWidthMm: Number(e.target.value) || 18 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Slat Count
                <input type="number" min={6} max={28} value={cfg.tambourSlatCount} onChange={(e) => patch({ tambourSlatCount: Number(e.target.value) || 14 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                90° Curved Track Radius (mm)
                <input type="number" min={30} max={140} value={cfg.tambourTrackRadiusMm} onChange={(e) => patch({ tambourTrackRadiusMm: Number(e.target.value) || 65 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.builder === "slottedFurniture" && (
            <div style={{ display: "flex", gap: 6 }}>
              {(
                [
                  ["stool", "Cross Stool"],
                  ["laptopStand", "Laptop Stand"],
                  ["organizer", "Desk Organizer"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => patch({ furniturePreset: id })}
                  style={{
                    flex: 1,
                    padding: "6px 4px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    border: cfg.furniturePreset === id ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                    background: cfg.furniturePreset === id ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #11161f)",
                    color: "#f8fafc",
                    cursor: "pointer",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {cfg.builder === "waffleSlicer" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                X-Ribs
                <input type="number" min={2} max={8} value={cfg.waffleRibsX} onChange={(e) => patch({ waffleRibsX: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Y-Ribs
                <input type="number" min={2} max={8} value={cfg.waffleRibsY} onChange={(e) => patch({ waffleRibsY: Number(e.target.value) || 3 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.builder === "vFoldBox" && (
            <label style={UI.label}>
              Remaining Veneer Hinge Skin (mm)
              <input type="number" min={0.2} max={1.5} step={0.1} value={cfg.vFoldSkinMm} onChange={(e) => patch({ vFoldSkinMm: Number(e.target.value) || 0.4 })} style={UI.input} />
            </label>
          )}

          {cfg.builder === "kerfBend" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Kerf-Bend Bit &amp; Pattern
                <select value={cfg.kerfPattern} onChange={(e) => patch({ kerfPattern: e.target.value as PlywoodConfig["kerfPattern"] })} style={UI.input}>
                  <option value="vGrooveBend">Back-Side V-Groove Kerf Bit (Seamless Front)</option>
                  <option value="flatGrooveBend">Back-Side Straight Relief Kerf Grooves</option>
                  <option value="straight">Through Living Hinge: Straight Slits</option>
                  <option value="wave">Through Living Hinge: Wave Slits</option>
                  <option value="honeycomb">Through Living Hinge: Honeycomb Flex</option>
                </select>
              </label>

              {cfg.kerfPattern === "vGrooveBend" && (
                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Kerf-Bending V-Bit Angle
                  <select value={cfg.kerfVBitAngleDeg} onChange={(e) => patch({ kerfVBitAngleDeg: Number(e.target.value) as PlywoodConfig["kerfVBitAngleDeg"] })} style={UI.input}>
                    <option value={15}>15° Kerf-Bend V-Bit (Ultra-Smooth Curve)</option>
                    <option value={20}>20° Kerf-Bend V-Bit</option>
                    <option value={30}>30° V-Bit (Standard Plywood Bend)</option>
                    <option value={45}>45° V-Bit (Tight Corner Bend)</option>
                    <option value={60}>60° V-Bit</option>
                    <option value={90}>90° V-Bit (Sharp Mitre Fold)</option>
                  </select>
                </label>
              )}

              <label style={UI.label}>
                Target Bend Angle (°)
                <input type="number" min={15} max={220} step={5} value={cfg.kerfBendAngleDeg} onChange={(e) => patch({ kerfBendAngleDeg: Number(e.target.value) || 90 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Target Bend R (mm)
                <input type="number" min={20} max={500} value={cfg.kerfBendRadiusMm} onChange={(e) => patch({ kerfBendRadiusMm: Number(e.target.value) || 90 })} style={UI.input} />
              </label>

              {(cfg.kerfPattern === "vGrooveBend" || cfg.kerfPattern === "flatGrooveBend") ? (
                <>
                  <label style={UI.label}>
                    Remaining Skin (mm)
                    <input type="number" min={0.5} max={5} step={0.1} value={cfg.kerfSkinMm} onChange={(e) => patch({ kerfSkinMm: Number(e.target.value) || 1.5 })} style={UI.input} />
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--hc-text, #cbd5e1)" }}>
                    <input type="checkbox" checked={cfg.kerfAutoCalc} onChange={(e) => patch({ kerfAutoCalc: e.target.checked })} />
                    Auto-Calc Groove Pitch
                  </label>
                  {!cfg.kerfAutoCalc && (
                    <>
                      <label style={UI.label}>
                        Flex Zone W (mm)
                        <input type="number" min={20} max={800} value={cfg.kerfBendZoneMm} onChange={(e) => patch({ kerfBendZoneMm: Number(e.target.value) || 140 })} style={UI.input} />
                      </label>
                      <label style={UI.label}>
                        Groove Pitch (mm)
                        <input type="number" min={3} max={40} step={0.5} value={cfg.kerfSlitPitchMm} onChange={(e) => patch({ kerfSlitPitchMm: Number(e.target.value) || 8 })} style={UI.input} />
                      </label>
                    </>
                  )}
                </>
              ) : (
                <>
                  <label style={UI.label}>
                    Flex Zone W (mm)
                    <input type="number" min={20} max={800} value={cfg.kerfBendZoneMm} onChange={(e) => patch({ kerfBendZoneMm: Number(e.target.value) || 120 })} style={UI.input} />
                  </label>
                  <label style={UI.label}>
                    Slit Pitch (mm)
                    <input type="number" min={3} max={25} step={0.5} value={cfg.kerfSlitPitchMm} onChange={(e) => patch({ kerfSlitPitchMm: Number(e.target.value) || 6 })} style={UI.input} />
                  </label>
                </>
              )}
            </div>
          )}

          {cfg.builder === "toleranceComb" && (
            <div style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", lineHeight: 1.45 }}>
              Cuts 5 engraved test slots from <strong style={{ color: "var(--hc-text, #f8fafc)" }}>{(cfg.thicknessMm - 0.1).toFixed(1)} mm</strong> to{" "}
              <strong style={{ color: "var(--hc-text, #f8fafc)" }}>{(cfg.thicknessMm + 0.3).toFixed(1)} mm</strong> plus a mating test tab out of scrap plywood.
            </div>
          )}
        </div>

        {/* Dogbones, Grain & Nesting */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            DOGBONES, GRAIN &amp; NESTING
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <label style={UI.label}>
              Corner Relief
              <select value={cfg.dogboneStyle} onChange={(e) => patch({ dogboneStyle: e.target.value as DogboneStyle })} style={UI.input}>
                <option value="dogbone">Dogbone (45°)</option>
                <option value="tbone">T-Bone (Hidden)</option>
                <option value="none">None (Sharp)</option>
              </select>
            </label>
            <label style={UI.label}>
              Router Bit Ø (mm)
              <select value={cfg.bitDiamMm} onChange={(e) => patch({ bitDiamMm: Number(e.target.value) })} style={UI.input}>
                <option value={3.175}>1/8&quot; (3.18 mm)</option>
                <option value={6.0}>6.0 mm</option>
                <option value={6.35}>1/4&quot; (6.35 mm)</option>
                <option value={8.0}>8.0 mm</option>
              </select>
            </label>
            <label style={UI.label}>
              Part Spacing (mm)
              <input type="number" min={4} max={40} value={cfg.partSpacingMm} onChange={(e) => patch({ partSpacingMm: Number(e.target.value) || 12 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Face Grain Axis
              <select value={cfg.grainAxis} onChange={(e) => patch({ grainAxis: e.target.value as "X" | "Y" })} style={UI.input}>
                <option value="X">Along X (Horiz)</option>
                <option value="Y">Along Y (Vert)</option>
              </select>
            </label>
          </div>
          <div style={{ display: "flex", gap: 12, fontSize: 11, color: "var(--hc-text, #cbd5e1)" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <input type="checkbox" checked={cfg.grainLocked} onChange={(e) => patch({ grainLocked: e.target.checked })} />
              Lock Grain
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <input type="checkbox" checked={cfg.engraveLabels} onChange={(e) => patch({ engraveLabels: e.target.checked })} />
              Engrave Labels
            </label>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            type="button"
            onClick={() => handleSend("toolpaths")}
            style={{ ...UI.btnPrimary, padding: "10px 12px", fontWeight: 700, fontSize: 12.5 }}
          >
            Send Sheet {safeSheetIdx + 1} to Toolpaths (Auto Ops) →
          </button>
          <button
            type="button"
            onClick={() => handleSend("layout")}
            style={{ ...UI.btnSecondary, padding: "8px 12px", fontSize: 11.5 }}
          >
            Send to 2D/3D Design Workspace (Editable)
          </button>
          {onOpenCutList && (
            <button
              type="button"
              onClick={() =>
                onOpenCutList(
                  buildOut.parts.map((p) => ({
                    label: p.label,
                    widthMm: p.widthMm,
                    depthMm: p.heightMm,
                    thicknessMm: p.assembly3d?.thicknessMm ?? cfg.thicknessMm,
                    qty: 1,
                  })),
                  cfg.sheetWidthMm,
                  cfg.sheetDepthMm
                )
              }
              style={{ ...UI.btnSecondary, padding: "8px 12px", fontSize: 11.5, borderColor: "var(--hc-accent-secondary, #38bdf8)", color: "#7dd3fc" }}
            >
              Open in Cut-List &amp; Cost Optimizer →
            </button>
          )}
        </div>
      </div>

      {/* RIGHT PRECISION VIEWPORT */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", gap: 8 }}>
        {/* Viewport Header Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--hc-text, #f8fafc)" }}>{buildOut.cutListSummary}</div>
            <div style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <span>
                Sheets: <strong style={{ color: "#38bdf8" }}>{nesting.sheetCount}</strong>
              </span>
              <span>
                Utilization: <strong style={{ color: "#4ade80" }}>{nesting.utilizationPct}%</strong>
              </span>
              <span>
                Grain: <strong style={{ color: "#fbbf24" }}>{cfg.grainAxis === "X" ? "Horizontal (X)" : "Vertical (Y)"}</strong>
              </span>
              {nesting.unplacedCount > 0 && (
                <span style={{ color: "#f87171", fontWeight: 700 }}>
                  ⚠ {nesting.unplacedCount} part(s) exceed sheet size!
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {nesting.sheetCount > 1 && viewMode === "sheet" && (
              <div style={{ display: "flex", gap: 3 }}>
                {Array.from({ length: nesting.sheetCount }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActiveSheetIdx(i)}
                    style={{
                      padding: "4px 8px",
                      borderRadius: 5,
                      fontSize: 11,
                      fontWeight: 700,
                      border: safeSheetIdx === i ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                      background: safeSheetIdx === i ? "var(--hc-accent, #0284c7)" : "var(--hc-subpanel-bg, #161b22)",
                      color: "#fff",
                      cursor: "pointer",
                    }}
                  >
                    Sheet {i + 1}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: "flex", background: "var(--hc-bg, #0d1117)", padding: 3, borderRadius: 8, border: "1px solid var(--hc-border-strong, #30363d)" }}>
              <button type="button" onClick={() => setViewMode("sheet")} style={segBtn(viewMode === "sheet")}>
                Flat Cut-Sheet
              </button>
              <button type="button" onClick={() => setViewMode("iso3d")} style={segBtn(viewMode === "iso3d")}>
                3D Interactive
              </button>
            </div>
          </div>
        </div>

        {/* Warnings */}
        {buildOut.warnings.length > 0 && (
          <div style={{ background: "rgba(245, 158, 11, 0.14)", border: "1px solid #f59e0b", borderRadius: 7, padding: "6px 10px", fontSize: 11, color: "#fde68a" }}>
            {buildOut.warnings.map((w, i) => (
              <div key={i}>⚠ {w}</div>
            ))}
          </div>
        )}

        {/* Main Viewport Canvas Container */}
        <div
          style={{
            flex: 1,
            minHeight: 300,
            background: "#0c1018",
            borderRadius: 10,
            border: "1px solid var(--hc-border-strong, #1e293b)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Floating Viewport Controls (Top-Right) */}
          <div
            style={{
              position: "absolute",
              top: 10,
              right: 10,
              zIndex: 10,
              display: "flex",
              alignItems: "center",
              gap: 5,
              background: "rgba(13, 17, 23, 0.88)",
              backdropFilter: "blur(6px)",
              padding: "4px 6px",
              borderRadius: 8,
              border: "1px solid var(--hc-border-strong, #30363d)",
            }}
          >
            {viewMode === "sheet" ? (
              <>
                <button type="button" onClick={() => setZoom((z) => Math.min(6, Number((z * 1.25).toFixed(2))))} style={miniToolBtn} title="Zoom In">
                  +
                </button>
                <span style={{ fontSize: 10.5, color: "#94a3b8", minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))} style={miniToolBtn} title="Zoom Out">
                  −
                </button>
                <button type="button" onClick={resetSheetView} style={miniToolBtn} title="Fit Sheet">
                  Fit
                </button>
              </>
            ) : (
              <>
                <span style={{ fontSize: 10.5, color: "#94a3b8", marginLeft: 2 }}>
                  {cfg.builder === "vFoldBox" ? "Unfold:" : cfg.builder === "kerfBend" ? "Bend:" : "Explode:"}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeAmount}
                  onChange={(e) => setExplodeAmount(Number(e.target.value))}
                  style={{ width: 80, accentColor: "#38bdf8" }}
                  title="Exploded Assembly View"
                />
                <button type="button" onClick={() => setCamTrigger((t) => ({ preset: "iso", seq: t.seq + 1 }))} style={miniToolBtn}>
                  Iso
                </button>
                <button type="button" onClick={() => setCamTrigger((t) => ({ preset: "front", seq: t.seq + 1 }))} style={miniToolBtn}>
                  Front
                </button>
                <button type="button" onClick={() => setCamTrigger((t) => ({ preset: "top", seq: t.seq + 1 }))} style={miniToolBtn}>
                  Top
                </button>
              </>
            )}
          </div>

          {/* Floating Hovered Part Inspector Pill (Top-Left in Flat Cut-Sheet mode) */}
          {viewMode === "sheet" && hoveredPlacement && hoveredPart && (
            <div
              style={{
                position: "absolute",
                top: 10,
                left: 10,
                zIndex: 10,
                background: "rgba(13, 17, 23, 0.92)",
                border: "1px solid #38bdf8",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 11,
                color: "#f8fafc",
                pointerEvents: "none",
              }}
            >
              <div style={{ fontWeight: 700, color: "#7dd3fc" }}>{hoveredPlacement.label}</div>
              <div style={{ color: "#cbd5e1", marginTop: 1 }}>
                Size: <strong>{hoveredPlacement.widthMm} × {hoveredPlacement.heightMm} mm</strong>
                {hoveredPlacement.rotated90 ? " · Rotated 90°" : ""}
              </div>
              {hoveredPart.features.length > 0 && (
                <div style={{ color: "#fbbf24", fontSize: 10.5 }}>
                  Features: {hoveredPart.features.length} internal ops (dados / pins / slots)
                </div>
              )}
            </div>
          )}

          {viewMode === "sheet" ? (
            <svg
              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
              style={{
                width: "100%",
                height: "100%",
                display: "block",
                cursor: dragRef.current ? "grabbing" : "grab",
                userSelect: "none",
              }}
              preserveAspectRatio="xMidYMid meet"
              onWheel={(e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
                setZoom((z) => Math.max(0.6, Math.min(8, Number((z * factor).toFixed(3)))));
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                dragRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                if (!d) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const scaleX = vbW / Math.max(1, rect.width);
                const scaleY = vbH / Math.max(1, rect.height);
                const scale = Math.max(scaleX, scaleY);
                setPan({
                  x: d.px + (e.clientX - d.sx) * scale,
                  y: d.py + (e.clientY - d.sy) * scale,
                });
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
            >
              <defs>
                {/* Procedural Baltic Birch Grain Pattern */}
                <pattern
                  id="plyBirchGrain"
                  width={cfg.grainAxis === "X" ? 90 : 24}
                  height={cfg.grainAxis === "X" ? 24 : 90}
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="100%" height="100%" fill="#35281c" />
                  {cfg.grainAxis === "X" ? (
                    <>
                      <path d="M0 6 Q22 4 45 6 T90 6" stroke="#473524" strokeWidth="1.2" fill="none" />
                      <path d="M0 14 Q25 16 50 14 T90 14" stroke="#2c2015" strokeWidth="1" fill="none" />
                      <path d="M0 20 Q20 19 45 21 T90 20" stroke="#4d3a27" strokeWidth="0.9" fill="none" />
                    </>
                  ) : (
                    <>
                      <path d="M6 0 Q4 22 6 45 T6 90" stroke="#473524" strokeWidth="1.2" fill="none" />
                      <path d="M14 0 Q16 25 14 50 T14 90" stroke="#2c2015" strokeWidth="1" fill="none" />
                      <path d="M20 0 Q19 20 21 45 T20 90" stroke="#4d3a27" strokeWidth="0.9" fill="none" />
                    </>
                  )}
                </pattern>
                <pattern
                  id="partBirchFill"
                  width={cfg.grainAxis === "X" ? 80 : 20}
                  height={cfg.grainAxis === "X" ? 20 : 80}
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="100%" height="100%" fill="#a87c4f" fillOpacity="0.44" />
                  {cfg.grainAxis === "X" ? (
                    <path d="M0 7 Q20 5 40 7 T80 7 M0 15 Q25 17 50 15 T80 15" stroke="#deb887" strokeOpacity="0.22" strokeWidth="1" fill="none" />
                  ) : (
                    <path d="M7 0 Q5 20 7 40 T7 80 M15 0 Q17 25 15 50 T15 80" stroke="#deb887" strokeOpacity="0.22" strokeWidth="1" fill="none" />
                  )}
                </pattern>
              </defs>

              {/* Sheet Drop Shadow & Stock Plate */}
              <rect
                x={3}
                y={3}
                width={cfg.sheetWidthMm}
                height={cfg.sheetDepthMm}
                fill="rgba(0,0,0,0.45)"
                rx={2}
              />
              <rect
                x={0}
                y={0}
                width={cfg.sheetWidthMm}
                height={cfg.sheetDepthMm}
                fill="url(#plyBirchGrain)"
                stroke="#b45309"
                strokeWidth={Math.max(1.2, cfg.sheetWidthMm * 0.0024)}
              />

              {/* Safe Sheet Margin Dashed Guide */}
              <rect
                x={cfg.sheetMarginMm}
                y={cfg.sheetMarginMm}
                width={Math.max(10, cfg.sheetWidthMm - cfg.sheetMarginMm * 2)}
                height={Math.max(10, cfg.sheetDepthMm - cfg.sheetMarginMm * 2)}
                fill="none"
                stroke="#64748b"
                strokeOpacity={0.4}
                strokeDasharray="6 4"
                strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0014)}
              />

              {/* Precision Top (X) Ruler */}
              <g>
                <line x1={0} y1={-padT * 0.35} x2={cfg.sheetWidthMm} y2={-padT * 0.35} stroke="#475569" strokeWidth={Math.max(0.8, cfg.sheetWidthMm * 0.0015)} />
                {xTicks.map((x) => (
                  <g key={`xt-${x}`}>
                    <line x1={x} y1={-padT * 0.35} x2={x} y2={-padT * 0.14} stroke="#64748b" strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0014)} />
                    <text x={x} y={-padT * 0.48} fill="#94a3b8" fontSize={baseFont * 0.85} textAnchor="middle">
                      {x}
                    </text>
                  </g>
                ))}
                <text x={cfg.sheetWidthMm * 0.5} y={cfg.sheetDepthMm + padB * 0.68} fill="#fbbf24" fontSize={baseFont * 0.9} fontWeight={700} textAnchor="middle">
                  {cfg.sheetWidthMm} mm × {cfg.sheetDepthMm} mm × {cfg.thicknessMm} mm · Face Grain: {cfg.grainAxis === "X" ? "↔ X" : "↕ Y"}
                </text>
              </g>

              {/* Precision Left (Y) Ruler */}
              <g>
                <line x1={-padL * 0.25} y1={0} x2={-padL * 0.25} y2={cfg.sheetDepthMm} stroke="#475569" strokeWidth={Math.max(0.8, cfg.sheetWidthMm * 0.0015)} />
                {yTicks.map((y) => {
                  const sy = cfg.sheetDepthMm - y;
                  return (
                    <g key={`yt-${y}`}>
                      <line x1={-padL * 0.25} y1={sy} x2={-padL * 0.08} y2={sy} stroke="#64748b" strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0014)} />
                      <text x={-padL * 0.34} y={sy + baseFont * 0.3} fill="#94a3b8" fontSize={baseFont * 0.85} textAnchor="end">
                        {y}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Origin Marker (Bottom-Left 0,0) */}
              <g transform={`translate(0, ${cfg.sheetDepthMm})`}>
                <circle r={Math.max(3.5, cfg.sheetWidthMm * 0.007)} fill="#22c55e" stroke="#fff" strokeWidth={1} />
              </g>

              {/* Nested Parts */}
              {currentSheetPlacements.map((pl) => {
                const part = buildOut.parts.find((p) => p.id === pl.partId);
                if (!part) return null;
                const isHov = hoveredPartId === pl.partId;
                const mapPt = (lx: number, ly: number): [number, number] => {
                  const rx = pl.rotated90 ? part.heightMm - ly : lx;
                  const ry = pl.rotated90 ? lx : ly;
                  return [pl.xMm + rx, cfg.sheetDepthMm - (pl.yMm + ry)];
                };
                const polyStr = part.outerRing.map(([lx, ly]) => mapPt(lx, ly).join(",")).join(" ");
                const [cx, cy] = mapPt(part.widthMm * 0.5, part.heightMm * 0.5);
                const labelSize = Math.max(7, Math.min(16, pl.widthMm * 0.11, pl.heightMm * 0.18));
                return (
                  <g
                    key={pl.partId}
                    onMouseEnter={() => setHoveredPartId(pl.partId)}
                    onMouseLeave={() => setHoveredPartId(null)}
                    style={{ cursor: "pointer" }}
                  >
                    <polygon
                      points={polyStr}
                      fill={isHov ? "rgba(56, 189, 248, 0.28)" : "url(#partBirchFill)"}
                      stroke={isHov ? "#7dd3fc" : "#38bdf8"}
                      strokeWidth={Math.max(isHov ? 1.5 : 0.9, cfg.sheetWidthMm * (isHov ? 0.0028 : 0.0018))}
                    />
                    {part.features.map((f, fi) => {
                      if (f.kind === "rect" && f.cx !== undefined && f.cy !== undefined && f.wMm && f.hMm) {
                        const [fx, fy] = mapPt(f.cx, f.cy);
                        const rw = pl.rotated90 ? f.hMm : f.wMm;
                        const rh = pl.rotated90 ? f.wMm : f.hMm;
                        return (
                          <rect
                            key={fi}
                            x={fx - rw * 0.5}
                            y={fy - rh * 0.5}
                            width={rw}
                            height={rh}
                            fill="rgba(245, 158, 11, 0.36)"
                            stroke="#fbbf24"
                            strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0013)}
                          />
                        );
                      }
                      if (f.kind === "circle" && f.cx !== undefined && f.cy !== undefined && f.diamMm) {
                        const [fx, fy] = mapPt(f.cx, f.cy);
                        return (
                          <circle
                            key={fi}
                            cx={fx}
                            cy={fy}
                            r={Math.max(1.5, f.diamMm * 0.5)}
                            fill="rgba(244, 63, 94, 0.42)"
                            stroke="#fb7185"
                            strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0013)}
                          />
                        );
                      }
                      if (f.kind === "polyline" && f.points && f.points.length >= 2) {
                        const d = f.points
                          .map(([px, py], pi) => `${pi === 0 ? "M" : "L"}${mapPt(px, py).join(" ")}`)
                          .join(" ");
                        return (
                          <path
                            key={fi}
                            d={d}
                            fill="none"
                            stroke={f.role === "vcarve" ? "#f472b6" : "#4ade80"}
                            strokeWidth={Math.max(0.9, cfg.sheetWidthMm * 0.0017)}
                          />
                        );
                      }
                      if (f.kind === "text" && f.cx !== undefined && f.cy !== undefined && f.text) {
                        const [fx, fy] = mapPt(f.cx, f.cy);
                        return (
                          <text key={fi} x={fx} y={fy} fill="#f472b6" fontSize={Math.max(6, f.hMm ?? 7)} fontWeight={700} textAnchor="middle" dominantBaseline="middle">
                            {f.text}
                          </text>
                        );
                      }
                      return null;
                    })}
                    {/* Crisp Part Label + Dimensions */}
                    <text
                      x={cx}
                      y={cy - labelSize * 0.35}
                      fill="#f8fafc"
                      fontSize={labelSize}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      style={{ pointerEvents: "none" }}
                    >
                      {pl.label}
                    </text>
                    {pl.heightMm >= 34 && pl.widthMm >= 48 && (
                      <text
                        x={cx}
                        y={cy + labelSize * 0.72}
                        fill="#cbd5e1"
                        fontSize={Math.max(5.5, labelSize * 0.68)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        style={{ pointerEvents: "none" }}
                      >
                        {pl.widthMm} × {pl.heightMm} mm
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          ) : (
            <Plywood3DPreview
              parts={buildOut.parts}
              builder={cfg.builder}
              thicknessMm={cfg.thicknessMm}
              vFoldMeta={
                cfg.builder === "vFoldBox"
                  ? {
                      W: Math.max(50, cfg.boxWidthMm),
                      D: Math.max(50, cfg.boxDepthMm),
                      H: Math.max(30, cfg.boxHeightMm),
                      t: Math.max(3, cfg.thicknessMm),
                      skinMm: cfg.vFoldSkinMm,
                    }
                  : undefined
              }
              kerfMeta={buildOut.kerfBend3dMeta}
              explodeAmount={explodeAmount}
              cameraTrigger={camTrigger}
            />
          )}
        </div>

        {/* Bottom Legend & Compact Cut-List Chips */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 10.5, color: "var(--hc-muted, #94a3b8)" }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span><span style={{ color: "#38bdf8" }}>■</span> Cutout + Dogbones</span>
            <span><span style={{ color: "#fbbf24" }}>■</span> Dados / Rabbets</span>
            <span><span style={{ color: "#fb7185" }}>●</span> 32mm Pins / Drills</span>
            <span><span style={{ color: "#f472b6" }}>━</span> 90° V-Fold / Labels</span>
            <span><span style={{ color: "#4ade80" }}>━</span> Kerf Slits</span>
          </div>
          <div style={{ fontSize: 10, color: "#64748b" }}>
            {viewMode === "sheet" ? "Scroll to zoom · Drag to pan · Hover panel for specs" : "Drag to orbit · Scroll to zoom · Use Explode slider to inspect joints"}
          </div>
        </div>
      </div>
    </div>
  );
};
