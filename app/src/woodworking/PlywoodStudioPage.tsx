import React, { useMemo, useState } from "react";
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
import { DogboneStyle, WoodworkingSendPayload } from "./woodworkingTypes";

interface PlywoodStudioPageProps {
  job: JobConfig;
  solidModels: SolidModelNode[];
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const BUILDER_CARDS: Array<{ id: PlywoodBuilderKind; title: string; subtitle: string; badge: string }> = [
  { id: "fingerBox", title: "Finger-Joint Box", subtitle: "Interlocking tabs, lid & dividers", badge: "JOINERY" },
  { id: "cabinet", title: "Cabinet Carcass", subtitle: "Stopped dados + 32mm shelf pins", badge: "CABINET" },
  { id: "slottedFurniture", title: "Slotted Furniture", subtitle: "Cross-lap stool, stand & organizer", badge: "FLAT-PACK" },
  { id: "waffleSlicer", title: "3D Waffle Slicer", subtitle: "Ribbed interlocking 3D slices", badge: "SLICER" },
  { id: "vFoldBox", title: "90° V-Groove Fold", subtitle: "Seamless grain-wrapped mitre box", badge: "V-FOLD" },
  { id: "kerfBend", title: "Kerf / Living Hinge", subtitle: "Flexible bendable plywood slits", badge: "FLEX" },
  { id: "toleranceComb", title: "Fit Tolerance Comb", subtitle: "5-slot scrap plywood gauge", badge: "TEST" },
];

const SHEET_PRESETS: Array<{ label: string; w: number; d: number }> = [
  { label: "Sync Job", w: 0, d: 0 },
  { label: "600 × 600", w: 600, d: 600 },
  { label: "610 × 1220 (2×4')", w: 1220, d: 610 },
  { label: "1220 × 1220 (4×4')", w: 1220, d: 1220 },
  { label: "1525 × 1525 (Birch)", w: 1525, d: 1525 },
  { label: "2440 × 1220 (4×8')", w: 2440, d: 1220 },
];

export const PlywoodStudioPage: React.FC<PlywoodStudioPageProps> = ({ job, solidModels, onSendPayload }) => {
  const [cfg, setCfg] = useState<PlywoodConfig>(() => ({
    ...DEFAULT_PLYWOOD_CONFIG,
    sheetWidthMm: Math.max(300, job.widthMm),
    sheetDepthMm: Math.max(300, job.depthMm),
    thicknessMm: Math.max(3, Math.min(30, job.thicknessMm)),
  }));
  const [viewMode, setViewMode] = useState<"sheet" | "iso3d">("sheet");
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  const patch = (p: Partial<PlywoodConfig>) => setCfg((c) => ({ ...c, ...p }));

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

  const handleSend = (targetStep: "toolpaths" | "layout") => {
    const payload = buildPlywoodSendPayload(cfg, buildOut, nesting, safeSheetIdx, targetStep);
    onSendPayload(payload);
  };

  // Isometric 3D wireframe projection helper for assembled preview
  const isoView = useMemo(() => {
    const solids = buildOut.solids3d;
    const proj = (x: number, y: number, z: number): [number, number] => {
      const ix = (x - y) * 0.866;
      const iy = (x + y) * 0.42 - z * 0.92;
      return [ix, iy];
    };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const boxes = solids.map((s) => {
      const hx = s.widthMm * 0.5;
      const hy = s.depthMm * 0.5;
      const hz = s.heightMm * 0.5;
      const corners: [number, number, number][] = [
        [s.xMm - hx, s.yMm - hy, s.zMm - hz],
        [s.xMm + hx, s.yMm - hy, s.zMm - hz],
        [s.xMm + hx, s.yMm + hy, s.zMm - hz],
        [s.xMm - hx, s.yMm + hy, s.zMm - hz],
        [s.xMm - hx, s.yMm - hy, s.zMm + hz],
        [s.xMm + hx, s.yMm - hy, s.zMm + hz],
        [s.xMm + hx, s.yMm + hy, s.zMm + hz],
        [s.xMm - hx, s.yMm + hy, s.zMm + hz],
      ];
      const pts = corners.map(([x, y, z]) => proj(x, y, z));
      for (const [px, py] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      return { id: s.id, name: s.name, color: s.colorHex || "#d6a874", pts, zOrder: s.xMm + s.yMm + s.zMm };
    });
    boxes.sort((a, b) => a.zOrder - b.zOrder);
    const pad = 24;
    const vbW = Math.max(100, maxX - minX + pad * 2);
    const vbH = Math.max(100, maxY - minY + pad * 2);
    return { boxes, viewBox: `${minX - pad} ${minY - pad} ${vbW} ${vbH}` };
  }, [buildOut.solids3d]);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "330px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        {/* Builder Selector */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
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
                    patch({ builder: b.id });
                    setActiveSheetIdx(0);
                  }}
                  style={{
                    textAlign: "left",
                    padding: "7px 8px",
                    borderRadius: 7,
                    border: active ? "1px solid #38bdf8" : "1px solid #30363d",
                    background: active ? "rgba(37, 99, 235, 0.24)" : "#161b22",
                    color: active ? "#f8fafc" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{b.title}</span>
                    <span style={{ fontSize: 8.5, padding: "1px 4px", borderRadius: 4, background: active ? "#0284c7" : "#21262d", color: "#e2e8f0" }}>
                      {b.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>{b.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sheet & Caliper Thickness */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            SHEET GOODS &amp; CALIPER FIT
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
            {SHEET_PRESETS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() =>
                  patch({
                    sheetWidthMm: sp.w === 0 ? job.widthMm : sp.w,
                    sheetDepthMm: sp.d === 0 ? job.depthMm : sp.d,
                  })
                }
                style={{
                  fontSize: 10,
                  padding: "3px 6px",
                  borderRadius: 5,
                  border: "1px solid #30363d",
                  background: "#161b22",
                  color: "#cbd5e1",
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
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            DIMENSIONS &amp; JOINERY
          </div>
          {cfg.builder !== "toleranceComb" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 8 }}>
              <label style={UI.label}>
                W (mm)
                <input type="number" min={40} max={2400} value={cfg.boxWidthMm} onChange={(e) => patch({ boxWidthMm: Number(e.target.value) || 200 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                D (mm)
                <input type="number" min={40} max={2400} value={cfg.boxDepthMm} onChange={(e) => patch({ boxDepthMm: Number(e.target.value) || 150 })} style={UI.input} />
              </label>
              {cfg.builder !== "kerfBend" && (
                <label style={UI.label}>
                  H (mm)
                  <input type="number" min={30} max={2400} value={cfg.boxHeightMm} onChange={(e) => patch({ boxHeightMm: Number(e.target.value) || 120 })} style={UI.input} />
                </label>
              )}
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
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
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
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#cbd5e1" }}>
                  <input type="checkbox" checked={cfg.includeBackPanel} onChange={(e) => patch({ includeBackPanel: e.target.checked })} />
                  Back Panel Rabbet
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#cbd5e1" }}>
                  <input type="checkbox" checked={cfg.includeShelfPins32mm} onChange={(e) => patch({ includeShelfPins32mm: e.target.checked })} />
                  32mm Shelf Pins
                </label>
              </div>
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
                    border: cfg.furniturePreset === id ? "1px solid #38bdf8" : "1px solid #30363d",
                    background: cfg.furniturePreset === id ? "#1e3a8a" : "#161b22",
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
              <label style={UI.label}>
                Pattern
                <select value={cfg.kerfPattern} onChange={(e) => patch({ kerfPattern: e.target.value as PlywoodConfig["kerfPattern"] })} style={UI.input}>
                  <option value="straight">Straight Slits</option>
                  <option value="wave">Wave Slits</option>
                  <option value="honeycomb">Honeycomb Flex</option>
                </select>
              </label>
              <label style={UI.label}>
                Flex Zone W (mm)
                <input type="number" min={20} max={800} value={cfg.kerfBendZoneMm} onChange={(e) => patch({ kerfBendZoneMm: Number(e.target.value) || 100 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Target Bend R (mm)
                <input type="number" min={15} max={400} value={cfg.kerfBendRadiusMm} onChange={(e) => patch({ kerfBendRadiusMm: Number(e.target.value) || 55 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Slit Pitch (mm)
                <input type="number" min={3} max={25} step={0.5} value={cfg.kerfSlitPitchMm} onChange={(e) => patch({ kerfSlitPitchMm: Number(e.target.value) || 6 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.builder === "toleranceComb" && (
            <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.45 }}>
              Cuts 5 engraved test slots from <strong style={{ color: "#f8fafc" }}>{(cfg.thicknessMm - 0.1).toFixed(1)} mm</strong> to{" "}
              <strong style={{ color: "#f8fafc" }}>{(cfg.thicknessMm + 0.3).toFixed(1)} mm</strong> plus a mating test tab out of scrap plywood.
            </div>
          )}
        </div>

        {/* Dogbones, Grain & Nesting */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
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
                <option value="X">Along X (Horizontal)</option>
                <option value="Y">Along Y (Vertical)</option>
              </select>
            </label>
          </div>
          <div style={{ display: "flex", gap: 12, fontSize: 11, color: "#cbd5e1" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <input type="checkbox" checked={cfg.grainLocked} onChange={(e) => patch({ grainLocked: e.target.checked })} />
              Lock Grain (no 90° rot)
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
        </div>
      </div>

      {/* RIGHT PREVIEW CANVAS */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
        {/* Header Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>{buildOut.cutListSummary}</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              Nested across <strong style={{ color: "#38bdf8" }}>{nesting.sheetCount}</strong> sheet(s) · Utilization{" "}
              <strong style={{ color: "#4ade80" }}>{nesting.utilizationPct}%</strong>
              {nesting.unplacedCount > 0 && (
                <span style={{ color: "#f87171", marginLeft: 8 }}>
                  ⚠ {nesting.unplacedCount} part(s) exceed sheet size — increase Sheet W/D!
                </span>
              )}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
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
                      fontWeight: 600,
                      border: safeSheetIdx === i ? "1px solid #38bdf8" : "1px solid #30363d",
                      background: safeSheetIdx === i ? "#0284c7" : "#161b22",
                      color: "#fff",
                      cursor: "pointer",
                    }}
                  >
                    Sheet {i + 1}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: "flex", background: "#0d1117", padding: 3, borderRadius: 7, border: "1px solid #30363d" }}>
              <button
                type="button"
                onClick={() => setViewMode("sheet")}
                style={{
                  padding: "4px 10px",
                  borderRadius: 5,
                  border: "none",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: viewMode === "sheet" ? "#2563eb" : "transparent",
                  color: viewMode === "sheet" ? "#fff" : "#94a3b8",
                }}
              >
                Flat Cut-Sheet
              </button>
              <button
                type="button"
                onClick={() => setViewMode("iso3d")}
                style={{
                  padding: "4px 10px",
                  borderRadius: 5,
                  border: "none",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: viewMode === "iso3d" ? "#2563eb" : "transparent",
                  color: viewMode === "iso3d" ? "#fff" : "#94a3b8",
                }}
              >
                3D Assembled
              </button>
            </div>
          </div>
        </div>

        {/* Warnings */}
        {buildOut.warnings.length > 0 && (
          <div style={{ background: "rgba(245, 158, 11, 0.14)", border: "1px solid #f59e0b", borderRadius: 7, padding: "6px 10px", marginBottom: 8, fontSize: 11, color: "#fde68a" }}>
            {buildOut.warnings.map((w, i) => (
              <div key={i}>⚠ {w}</div>
            ))}
          </div>
        )}

        {/* Main SVG Preview */}
        <div style={{ flex: 1, minHeight: 300, background: "#0b0f17", borderRadius: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}>
          {viewMode === "sheet" ? (
            <svg
              viewBox={`-20 -20 ${cfg.sheetWidthMm + 40} ${cfg.sheetDepthMm + 40}`}
              style={{ width: "100%", height: "100%", maxHeight: "100%" }}
              preserveAspectRatio="xMidYMid meet"
            >
              {/* Plywood Sheet Background */}
              <rect
                x={0}
                y={0}
                width={cfg.sheetWidthMm}
                height={cfg.sheetDepthMm}
                fill="#2b2117"
                stroke="#854d0e"
                strokeWidth={Math.max(1.5, cfg.sheetWidthMm * 0.003)}
              />
              {/* Grain Direction Indicator */}
              {cfg.grainAxis === "X" ? (
                <g opacity={0.35}>
                  <line x1={20} y1={cfg.sheetDepthMm - 14} x2={cfg.sheetWidthMm - 20} y2={cfg.sheetDepthMm - 14} stroke="#fbbf24" strokeWidth={Math.max(1, cfg.sheetWidthMm * 0.002)} strokeDasharray="8 6" />
                  <text x={cfg.sheetWidthMm * 0.5} y={cfg.sheetDepthMm - 18} fill="#fbbf24" fontSize={Math.max(10, cfg.sheetWidthMm * 0.018)} textAnchor="middle">
                    ══ FACE GRAIN (X) ══
                  </text>
                </g>
              ) : (
                <g opacity={0.35}>
                  <line x1={18} y1={20} x2={18} y2={cfg.sheetDepthMm - 20} stroke="#fbbf24" strokeWidth={Math.max(1, cfg.sheetWidthMm * 0.002)} strokeDasharray="8 6" />
                  <text x={24} y={cfg.sheetDepthMm * 0.5} fill="#fbbf24" fontSize={Math.max(10, cfg.sheetWidthMm * 0.018)} transform={`rotate(-90 24 ${cfg.sheetDepthMm * 0.5})`} textAnchor="middle">
                    ══ FACE GRAIN (Y) ══
                  </text>
                </g>
              )}

              {/* Nested Parts */}
              {currentSheetPlacements.map((pl) => {
                const part = buildOut.parts.find((p) => p.id === pl.partId);
                if (!part) return null;
                const mapPt = (lx: number, ly: number): [number, number] => {
                  const rx = pl.rotated90 ? part.heightMm - ly : lx;
                  const ry = pl.rotated90 ? lx : ly;
                  // Flip Y for SVG screen coordinates (Y=0 at bottom of sheet)
                  return [pl.xMm + rx, cfg.sheetDepthMm - (pl.yMm + ry)];
                };
                const polyStr = part.outerRing.map(([lx, ly]) => mapPt(lx, ly).join(",")).join(" ");
                const [cx, cy] = mapPt(part.widthMm * 0.5, part.heightMm * 0.5);
                return (
                  <g key={pl.partId}>
                    <polygon
                      points={polyStr}
                      fill="rgba(214, 168, 116, 0.34)"
                      stroke="#38bdf8"
                      strokeWidth={Math.max(0.9, cfg.sheetWidthMm * 0.0018)}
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
                            fill="rgba(245, 158, 11, 0.32)"
                            stroke="#f59e0b"
                            strokeWidth={Math.max(0.7, cfg.sheetWidthMm * 0.0012)}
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
                            r={Math.max(1.2, f.diamMm * 0.5)}
                            fill="rgba(244, 63, 94, 0.35)"
                            stroke="#fb7185"
                            strokeWidth={Math.max(0.6, cfg.sheetWidthMm * 0.0012)}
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
                            strokeWidth={Math.max(0.8, cfg.sheetWidthMm * 0.0016)}
                          />
                        );
                      }
                      if (f.kind === "text" && f.cx !== undefined && f.cy !== undefined && f.text) {
                        const [fx, fy] = mapPt(f.cx, f.cy);
                        return (
                          <text key={fi} x={fx} y={fy} fill="#f472b6" fontSize={Math.max(6, f.hMm ?? 7)} textAnchor="middle" dominantBaseline="middle">
                            {f.text}
                          </text>
                        );
                      }
                      return null;
                    })}
                    <text
                      x={cx}
                      y={cy}
                      fill="#f8fafc"
                      fontSize={Math.max(9, Math.min(18, pl.widthMm * 0.12, pl.heightMm * 0.2))}
                      fontWeight={700}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      style={{ pointerEvents: "none" }}
                    >
                      {pl.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <svg viewBox={isoView.viewBox} style={{ width: "100%", height: "100%", maxHeight: "100%" }} preserveAspectRatio="xMidYMid meet">
              {isoView.boxes.map((b) => {
                const p = b.pts;
                const poly = (idxs: number[]) => idxs.map((i) => p[i].join(",")).join(" ");
                return (
                  <g key={b.id}>
                    <polygon points={poly([4, 5, 6, 7])} fill={b.color} fillOpacity={0.78} stroke="#0f172a" strokeWidth={1.2} />
                    <polygon points={poly([0, 1, 5, 4])} fill={b.color} fillOpacity={0.52} stroke="#0f172a" strokeWidth={1.2} />
                    <polygon points={poly([1, 2, 6, 5])} fill={b.color} fillOpacity={0.65} stroke="#0f172a" strokeWidth={1.2} />
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Legend Footer */}
        <div style={{ display: "flex", gap: 14, marginTop: 8, fontSize: 10.5, color: "#94a3b8", flexWrap: "wrap" }}>
          <span><span style={{ color: "#38bdf8" }}>■</span> Outside Cutout (Tabs + Dogbones)</span>
          <span><span style={{ color: "#f59e0b" }}>■</span> Stopped Dados / Rabbets</span>
          <span><span style={{ color: "#fb7185" }}>●</span> 32mm Shelf Pins / Drills</span>
          <span><span style={{ color: "#f472b6" }}>━</span> 90° V-Fold / Labels</span>
          <span><span style={{ color: "#4ade80" }}>━</span> Kerf Bend Slits</span>
        </div>
      </div>
    </div>
  );
};
