import React, { useMemo, useState } from "react";
import { JobConfig } from "../camEngine";
import { UI } from "../uiTheme";
import { shapeToPolylineMm } from "../vectorSketch";
import {
  buildWizardResult,
  DEFAULT_WIZARD_CONFIG,
  WizardConfig,
  WizardKind,
} from "./wizardsEngine";
import { WoodworkingSendPayload } from "./woodworkingTypes";

interface WoodworkingWizardsPageProps {
  job: JobConfig;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const WIZARD_CARDS: Array<{ id: WizardKind; title: string; subtitle: string; badge: string }> = [
  { id: "spoilboard", title: "Spoilboard & Slab", subtitle: "Flattening + 20mm MFT dog grid", badge: "SHOP" },
  { id: "cuttingBoard", title: "Board & Serving Tray", subtitle: "Juice groove, dish & handles", badge: "KITCHEN" },
  { id: "keyhole", title: "Keyhole Wall Slots", subtitle: "Safe entry-retract T-slot path", badge: "SAFE" },
  { id: "flutedPanel", title: "Fluted & Wave Panels", subtitle: "Reeded, scalloped & wave textures", badge: "TEXTURE" },
  { id: "joinery", title: "CNC Joinery Library", subtitle: "Mortise & tenon, sliding dovetail", badge: "JOINTS" },
  { id: "twoSidedFlip", title: "Two-Sided Flip Pins", subtitle: "Foolproof dowel-pin alignment", badge: "2-SIDED" },
];

export const WoodworkingWizardsPage: React.FC<WoodworkingWizardsPageProps> = ({ job, onSendPayload }) => {
  const [cfg, setCfg] = useState<WizardConfig>(() => ({
    ...DEFAULT_WIZARD_CONFIG,
    surfWidthMm: Math.max(150, job.widthMm),
    surfDepthMm: Math.max(150, job.depthMm),
  }));
  const patch = (p: Partial<WizardConfig>) => setCfg((c) => ({ ...c, ...p }));

  const result = useMemo(
    () => buildWizardResult(cfg, job.widthMm, job.depthMm, job.thicknessMm),
    [cfg, job.widthMm, job.depthMm, job.thicknessMm]
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT WIZARD PICKER & PARAMETERS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            WOODWORKING WIZARDS &amp; SHOP UTILITIES
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {WIZARD_CARDS.map((w) => {
              const active = cfg.kind === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => patch({ kind: w.id })}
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
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{w.title}</span>
                    <span style={{ fontSize: 8.5, padding: "1px 4px", borderRadius: 4, background: active ? "#0284c7" : "#21262d", color: "#e2e8f0" }}>
                      {w.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>{w.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Parameter Card */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            WIZARD PARAMETERS
          </div>

          {cfg.kind === "spoilboard" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Area Width (mm)
                <input type="number" min={80} max={2500} value={cfg.surfWidthMm} onChange={(e) => patch({ surfWidthMm: Number(e.target.value) || 300 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Area Depth (mm)
                <input type="number" min={80} max={2500} value={cfg.surfDepthMm} onChange={(e) => patch({ surfDepthMm: Number(e.target.value) || 300 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Skim Depth (mm)
                <input type="number" min={0.1} max={3.0} step={0.1} value={cfg.surfSkimMm} onChange={(e) => patch({ surfSkimMm: Number(e.target.value) || 0.5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Stepover (%)
                <input type="number" min={20} max={85} value={cfg.surfStepoverPct} onChange={(e) => patch({ surfStepoverPct: Number(e.target.value) || 45 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Surfacing Bit
                <select value={cfg.surfBitToolNumber} onChange={(e) => patch({ surfBitToolNumber: Number(e.target.value) as 19 | 20 })} style={UI.input}>
                  <option value={19}>1&quot; (25.4 mm) Flycutter</option>
                  <option value={20}>1.5&quot; (38.1 mm) Slab Bit</option>
                </select>
              </label>
              <label style={UI.label}>
                Path Pattern
                <select value={cfg.surfPattern} onChange={(e) => patch({ surfPattern: e.target.value as WizardConfig["surfPattern"] })} style={UI.input}>
                  <option value="rasterX">Raster Along X</option>
                  <option value="rasterY">Raster Along Y</option>
                  <option value="spiral">Spiral-In</option>
                </select>
              </label>
              <label style={UI.label}>
                Hole Grid Add-On
                <select value={cfg.surfGridType} onChange={(e) => patch({ surfGridType: e.target.value as WizardConfig["surfGridType"] })} style={UI.input}>
                  <option value="none">None (Flatten Only)</option>
                  <option value="mft20">MFT 20mm Bench Dogs</option>
                  <option value="inserts">Threaded Insert Grid</option>
                </select>
              </label>
              {cfg.surfGridType !== "none" && (
                <label style={UI.label}>
                  Grid Spacing (mm)
                  <input type="number" min={40} max={250} value={cfg.surfGridSpacingMm} onChange={(e) => patch({ surfGridSpacingMm: Number(e.target.value) || 96 })} style={UI.input} />
                </label>
              )}
            </div>
          )}

          {cfg.kind === "cuttingBoard" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Board W (mm)
                <input type="number" min={120} max={900} value={cfg.boardWidthMm} onChange={(e) => patch({ boardWidthMm: Number(e.target.value) || 360 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Board D (mm)
                <input type="number" min={100} max={600} value={cfg.boardDepthMm} onChange={(e) => patch({ boardDepthMm: Number(e.target.value) || 240 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Thickness (mm)
                <input type="number" min={12} max={65} value={cfg.boardThickMm} onChange={(e) => patch({ boardThickMm: Number(e.target.value) || 28 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Corner Radius (mm)
                <input type="number" min={0} max={80} value={cfg.boardCornerRadiusMm} onChange={(e) => patch({ boardCornerRadiusMm: Number(e.target.value) || 15 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.includeJuiceGroove} onChange={(e) => patch({ includeJuiceGroove: e.target.checked })} />
                Include Juice Groove (Ballnose / Core-Box)
              </label>
              {cfg.includeJuiceGroove && (
                <>
                  <label style={UI.label}>
                    Edge Inset (mm)
                    <input type="number" min={10} max={50} value={cfg.juiceInsetMm} onChange={(e) => patch({ juiceInsetMm: Number(e.target.value) || 20 })} style={UI.input} />
                  </label>
                  <label style={UI.label}>
                    Groove Depth (mm)
                    <input type="number" min={2} max={12} step={0.5} value={cfg.juiceDepthMm} onChange={(e) => patch({ juiceDepthMm: Number(e.target.value) || 4.5 })} style={UI.input} />
                  </label>
                </>
              )}
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.includeDishPocket} onChange={(e) => patch({ includeDishPocket: e.target.checked })} />
                Carve Serving Tray / Catch-All Dish Pocket
              </label>
              {cfg.includeDishPocket && (
                <>
                  <label style={UI.label}>
                    Dish Depth (mm)
                    <input type="number" min={4} max={40} value={cfg.dishDepthMm} onChange={(e) => patch({ dishDepthMm: Number(e.target.value) || 12 })} style={UI.input} />
                  </label>
                  <label style={UI.label}>
                    Rim Wall (mm)
                    <input type="number" min={12} max={60} value={cfg.dishWallMm} onChange={(e) => patch({ dishWallMm: Number(e.target.value) || 24 })} style={UI.input} />
                  </label>
                </>
              )}
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.includeFingerHandles} onChange={(e) => patch({ includeFingerHandles: e.target.checked })} />
                Include Recessed Underside Finger Handles
              </label>
            </div>
          )}

          {cfg.kind === "keyhole" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Slot Count
                <select value={cfg.keyholeCount} onChange={(e) => patch({ keyholeCount: Number(e.target.value) as 1 | 2 })} style={UI.input}>
                  <option value={1}>1 Center Slot</option>
                  <option value={2}>2 Symmetrical Slots</option>
                </select>
              </label>
              <label style={UI.label}>
                Direction
                <select value={cfg.keyholeOrientation} onChange={(e) => patch({ keyholeOrientation: e.target.value as "up" | "right" })} style={UI.input}>
                  <option value="up">Vertical (Up)</option>
                  <option value="right">Horizontal (Right)</option>
                </select>
              </label>
              {cfg.keyholeCount === 2 && (
                <label style={UI.label}>
                  Center Spacing (mm)
                  <input type="number" min={40} max={1000} value={cfg.keyholeSpacingMm} onChange={(e) => patch({ keyholeSpacingMm: Number(e.target.value) || 200 })} style={UI.input} />
                </label>
              )}
              <label style={UI.label}>
                Slot Length (mm)
                <input type="number" min={8} max={45} value={cfg.keyholeSlotLengthMm} onChange={(e) => patch({ keyholeSlotLengthMm: Number(e.target.value) || 18 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plunge Depth (mm)
                <input type="number" min={4} max={16} step={0.5} value={cfg.keyholeDepthMm} onChange={(e) => patch({ keyholeDepthMm: Number(e.target.value) || 9.5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Y Offset from Center
                <input type="number" min={-300} max={300} value={cfg.keyholeYOffsetMm} onChange={(e) => patch({ keyholeYOffsetMm: Number(e.target.value) })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "flutedPanel" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Texture Style
                <select value={cfg.panelPattern} onChange={(e) => patch({ panelPattern: e.target.value as WizardConfig["panelPattern"] })} style={UI.input}>
                  <option value="fluted">Fluted / Reeded</option>
                  <option value="wave">Organic Sine Wave</option>
                  <option value="scallop">Hand-Carved Scallop</option>
                  <option value="basketweave">Basketweave</option>
                </select>
              </label>
              <label style={UI.label}>
                Flute Spacing (mm)
                <input type="number" min={5} max={50} value={cfg.fluteSpacingMm} onChange={(e) => patch({ fluteSpacingMm: Number(e.target.value) || 14 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Panel W (mm)
                <input type="number" min={80} max={1500} value={cfg.panelWidthMm} onChange={(e) => patch({ panelWidthMm: Number(e.target.value) || 320 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Panel D (mm)
                <input type="number" min={80} max={1500} value={cfg.panelDepthMm} onChange={(e) => patch({ panelDepthMm: Number(e.target.value) || 220 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Max Depth (mm)
                <input type="number" min={1} max={15} step={0.5} value={cfg.fluteDepthMm} onChange={(e) => patch({ fluteDepthMm: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                End Ramp (%)
                <input type="number" min={0} max={45} value={cfg.fluteRampPct} onChange={(e) => patch({ fluteRampPct: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "joinery" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Joint Type
                <select value={cfg.joineryKind} onChange={(e) => patch({ joineryKind: e.target.value as WizardConfig["joineryKind"] })} style={UI.input}>
                  <option value="mortiseTenon">Mortise &amp; Loose Tenon (Domino-Style)</option>
                  <option value="slidingDovetail">Sliding Dovetail Channel (Safe Lead-In)</option>
                </select>
              </label>
              <label style={UI.label}>
                Joint Length (mm)
                <input type="number" min={18} max={300} value={cfg.jointLengthMm} onChange={(e) => patch({ jointLengthMm: Number(e.target.value) || 50 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Width / Slot (mm)
                <input type="number" min={6} max={40} value={cfg.jointWidthMm} onChange={(e) => patch({ jointWidthMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Depth (mm)
                <input type="number" min={4} max={40} value={cfg.jointDepthMm} onChange={(e) => patch({ jointDepthMm: Number(e.target.value) || 15 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Quantity
                <input type="number" min={1} max={6} value={cfg.jointCount} onChange={(e) => patch({ jointCount: Number(e.target.value) || 2 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Pitch Spacing (mm)
                <input type="number" min={30} max={400} value={cfg.jointPitchMm} onChange={(e) => patch({ jointPitchMm: Number(e.target.value) || 90 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Fit Clearance (mm)
                <input type="number" min={0} max={0.5} step={0.05} value={cfg.jointClearanceMm} onChange={(e) => patch({ jointClearanceMm: Number(e.target.value) || 0.15 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "twoSidedFlip" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Flip Axis
                <select value={cfg.flipAxis} onChange={(e) => patch({ flipAxis: e.target.value as "X" | "Y" })} style={UI.input}>
                  <option value="X">Flip Over X-Axis (Top↔Bottom)</option>
                  <option value="Y">Flip Over Y-Axis (Left↔Right)</option>
                </select>
              </label>
              <label style={UI.label}>
                Dowel Count
                <select value={cfg.dowelCount} onChange={(e) => patch({ dowelCount: Number(e.target.value) as 2 | 3 | 4 })} style={UI.input}>
                  <option value={2}>2 Dowels</option>
                  <option value={3}>3 Dowels (Recommended)</option>
                  <option value={4}>4 Dowels</option>
                </select>
              </label>
              <label style={UI.label}>
                Dowel Ø (mm)
                <select value={cfg.dowelDiamMm} onChange={(e) => patch({ dowelDiamMm: Number(e.target.value) })} style={UI.input}>
                  <option value={6.0}>6.0 mm Dowel</option>
                  <option value={6.35}>1/4&quot; (6.35 mm) Dowel</option>
                  <option value={8.0}>8.0 mm Dowel</option>
                </select>
              </label>
              <label style={UI.label}>
                Hole Depth (mm)
                <input type="number" min={5} max={25} value={cfg.dowelDepthMm} onChange={(e) => patch({ dowelDepthMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.asymmetricFoolproofPin} onChange={(e) => patch({ asymmetricFoolproofPin: e.target.checked })} />
                Foolproof Asymmetric Center Pin (prevents 180° flip error)
              </label>
            </div>
          )}
        </div>

        {/* Send Action */}
        <button
          type="button"
          onClick={() => onSendPayload(result.payload)}
          style={{ ...UI.btnPrimary, padding: "11px 12px", fontWeight: 700, fontSize: 12.5 }}
        >
          Send Wizard Job to Toolpaths →
        </button>
      </div>

      {/* RIGHT PREVIEW */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>{result.summary}</div>
          <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
            Generates {result.payload.shapes.length} vector element(s) &amp; {result.payload.operations.length} pre-configured CNC operation(s)
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 260, background: "#0b0f17", borderRadius: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <svg
            viewBox={`${-result.boundsW * 0.56} ${-result.boundsD * 0.56} ${result.boundsW * 1.12} ${result.boundsD * 1.12}`}
            style={{ width: "100%", height: "100%" }}
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Stock Outline */}
            <rect
              x={-result.boundsW * 0.5}
              y={-result.boundsD * 0.5}
              width={result.boundsW}
              height={result.boundsD}
              fill="#231c15"
              stroke="#64748b"
              strokeDasharray="4 3"
              strokeWidth={Math.max(1, result.boundsW * 0.0025)}
            />
            <g transform="scale(1, -1)">
              {result.shapes.map((s) => {
                if (s.kind === "circle") {
                  return (
                    <circle
                      key={s.id}
                      cx={s.xMm}
                      cy={s.yMm}
                      r={Math.max(1.5, s.widthMm * 0.5)}
                      fill="rgba(244, 63, 94, 0.35)"
                      stroke="#fb7185"
                      strokeWidth={Math.max(0.8, result.boundsW * 0.002)}
                    />
                  );
                }
                const pts = shapeToPolylineMm(s);
                if (pts.length < 2) return null;
                const d = pts.map(([px, py], pi) => `${pi === 0 ? "M" : "L"}${px} ${py}`).join(" ");
                const strokeCol = s.construction
                  ? "#fb923c"
                  : s.role === "cutout"
                  ? "#38bdf8"
                  : cfg.kind === "keyhole"
                  ? "#f59e0b"
                  : "#4ade80";
                return (
                  <g key={s.id}>
                    <path
                      d={d}
                      fill={s.kind === "rect" && !s.construction ? "rgba(56, 189, 248, 0.12)" : "none"}
                      stroke={strokeCol}
                      strokeDasharray={s.construction ? "5 3" : undefined}
                      strokeWidth={Math.max(1.1, result.boundsW * 0.003)}
                      strokeLinecap="round"
                    />
                    {cfg.kind === "keyhole" && pts.length >= 2 && (
                      <circle cx={pts[0][0]} cy={pts[0][1]} r={5} fill="#f59e0b" stroke="#fff" strokeWidth={1} />
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* Shop Notes */}
        <div style={{ marginTop: 10, background: "rgba(56, 189, 248, 0.08)", border: "1px solid #1e3a5f", borderRadius: 7, padding: "8px 10px" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 4 }}>WORKSHOP NOTES</div>
          {result.notes.map((n, i) => (
            <div key={i} style={{ fontSize: 11, color: "#cbd5e1", lineHeight: 1.45 }}>
              • {n}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
