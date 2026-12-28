import React, { useMemo, useRef, useState } from "react";
import { JobConfig } from "../camEngine";
import { UI } from "../uiTheme";
import { shapeToPolylineMm } from "../vectorSketch";
import {
  buildWizardResult,
  DEFAULT_WIZARD_CONFIG,
  WizardConfig,
  WizardKind,
} from "./wizardsEngine";
import { usePersistedWoodworkingState } from "./woodworkingStorage";
import { WoodworkingSendPayload } from "./woodworkingTypes";

interface WoodworkingWizardsPageProps {
  job: JobConfig;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const WIZARD_CARDS: Array<{ id: WizardKind; title: string; subtitle: string; badge: string }> = [
  { id: "spoilboard", title: "Spoilboard & Slab", subtitle: "Flattening + 20mm MFT dog grid", badge: "SHOP" },
  { id: "cuttingBoard", title: "Board & Serving Tray", subtitle: "Juice groove, dish & handles", badge: "KITCHEN" },
  { id: "valetTray", title: "EDC & Valet Tray", subtitle: "Multi-bay + MagSafe puck", badge: "GIFT" },
  { id: "endGrainBoard", title: "End-Grain Planner", subtitle: "Strip glue-up + CNC groove", badge: "BOARD" },
  { id: "bitOrganizer", title: "Router-Bit Tray", subtitle: '1/4" & 1/2" sockets + wrench', badge: "RACK" },
  { id: "pictureFrame", title: "Picture Frame", subtitle: "Artwork rabbet + spline/half-lap", badge: "FRAME" },
  { id: "cncDovetail", title: "CNC Dovetails", subtitle: "Half-blind & through overhang", badge: "DOVETAIL" },
  { id: "signPlaque", title: "Sign Plaque Builder", subtitle: "Arch/Oval/Shield raised frame", badge: "SIGN" },
  { id: "keyhole", title: "Keyhole Wall Slots", subtitle: "Safe entry-retract T-slot path", badge: "SAFE" },
  { id: "flutedPanel", title: "Fluted & Wave Panels", subtitle: "Reeded, scalloped & wave textures", badge: "TEXTURE" },
  { id: "joinery", title: "CNC Joinery Library", subtitle: "Mortise & tenon, sliding dovetail", badge: "JOINTS" },
  { id: "twoSidedFlip", title: "Two-Sided Flip Pins", subtitle: "Foolproof dowel-pin alignment", badge: "2-SIDED" },
];

export const WoodworkingWizardsPage: React.FC<WoodworkingWizardsPageProps> = ({ job, onSendPayload }) => {
  const [cfg, setCfg] = usePersistedWoodworkingState<WizardConfig>("wizards.cfg", () => ({
    ...DEFAULT_WIZARD_CONFIG,
    surfWidthMm: Math.max(150, job.widthMm),
    surfDepthMm: Math.max(150, job.depthMm),
  }));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [boardFace, setBoardFace] = usePersistedWoodworkingState<"top" | "back">("wizards.boardFace", "top");
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  const patch = (p: Partial<WizardConfig>) => setCfg((c) => ({ ...c, ...p }));
  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const result = useMemo(
    () => buildWizardResult(cfg, job.widthMm, job.depthMm, job.thicknessMm),
    [cfg, job.widthMm, job.depthMm, job.thicknessMm]
  );

  // Build actual Spoilboard Surfacing toolpath preview points (Raster X / Raster Y / Spiral-In)
  const surfacingPath = useMemo(() => {
    if (cfg.kind !== "spoilboard") return { d: "", bitDiam: 25.4, passes: 0 };
    const W = Math.max(80, cfg.surfWidthMm);
    const D = Math.max(80, cfg.surfDepthMm);
    const bitDiam = cfg.surfBitToolNumber === 20 ? 38.1 : 25.4;
    const step = Math.max(6, bitDiam * (Math.max(15, Math.min(85, cfg.surfStepoverPct)) / 100));
    const pts: [number, number][] = [];
    const x0 = -W * 0.5, x1 = W * 0.5, y0 = -D * 0.5, y1 = D * 0.5;
    let passes = 0;

    if (cfg.surfPattern === "spiral") {
      let ax = x0, bx = x1, ay = y0, by = y1;
      pts.push([ax, ay]);
      while (bx > ax && by > ay && passes < 90) {
        pts.push([bx, ay], [bx, by], [ax, by]);
        ay += step;
        passes++;
        if (ay >= by) break;
        pts.push([ax, ay]);
        ax += step;
        bx -= step;
        by -= step;
      }
    } else if (cfg.surfPattern === "rasterY") {
      for (let x = x0; x <= x1 + 0.1 && passes < 120; x = Math.min(x1, x + step), passes++) {
        const fwd = passes % 2 === 0;
        pts.push([x, fwd ? y0 : y1], [x, fwd ? y1 : y0]);
        if (x >= x1 - 0.1) break;
      }
    } else {
      for (let y = y0; y <= y1 + 0.1 && passes < 120; y = Math.min(y1, y + step), passes++) {
        const fwd = passes % 2 === 0;
        pts.push([fwd ? x0 : x1, y], [fwd ? x1 : x0, y]);
        if (y >= y1 - 0.1) break;
      }
    }
    const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
    return { d, bitDiam, passes };
  }, [cfg.kind, cfg.surfWidthMm, cfg.surfDepthMm, cfg.surfBitToolNumber, cfg.surfStepoverPct, cfg.surfPattern]);

  const padX = Math.max(36, result.boundsW * 0.14);
  const padY = Math.max(34, result.boundsD * 0.14);
  const fullW = result.boundsW + padX * 2;
  const fullH = result.boundsD + padY * 2;
  const vbW = fullW / zoom;
  const vbH = fullH / zoom;
  const vbX = -fullW * 0.5 + (fullW - vbW) * 0.5 - pan.x;
  const vbY = -fullH * 0.5 + (fullH - vbH) * 0.5 - pan.y;
  const dimFont = Math.max(8, result.boundsW * 0.025);

  const miniBtn: React.CSSProperties = {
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
    <div style={{ display: "grid", gridTemplateColumns: "355px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT WIZARD PICKER & PARAMETERS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            WOODWORKING WIZARDS &amp; SHOP UTILITIES
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {WIZARD_CARDS.map((w) => {
              const active = cfg.kind === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    patch({ kind: w.id });
                    resetView();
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
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{w.title}</span>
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
                      {w.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: "var(--hc-muted, #94a3b8)", marginTop: 2 }}>{w.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Parameter Card (Full-width dropdowns so text never clips!) */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            WIZARD PARAMETERS
          </div>

          {cfg.kind === "spoilboard" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Area Width X (mm)
                <input type="number" min={80} max={2500} value={cfg.surfWidthMm} onChange={(e) => patch({ surfWidthMm: Number(e.target.value) || 300 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Area Depth Y (mm)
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
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Surfacing Bit
                <select value={cfg.surfBitToolNumber} onChange={(e) => patch({ surfBitToolNumber: Number(e.target.value) as 19 | 20 })} style={UI.input}>
                  <option value={19}>1&quot; (25.4 mm) Spoilboard Flycutter</option>
                  <option value={20}>1.5&quot; (38.1 mm) Slab Flattening Bit</option>
                </select>
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Surfacing Path Pattern
                <select value={cfg.surfPattern} onChange={(e) => patch({ surfPattern: e.target.value as WizardConfig["surfPattern"] })} style={UI.input}>
                  <option value="rasterX">Raster Along X (Horizontal Passes)</option>
                  <option value="rasterY">Raster Along Y (Vertical Passes)</option>
                  <option value="spiral">Spiral-In (Continuous Perimeter)</option>
                </select>
              </label>
              <label style={{ ...UI.label, gridColumn: cfg.surfGridType === "none" ? "1 / -1" : undefined }}>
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
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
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
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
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
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input
                  type="checkbox"
                  checked={cfg.includeFingerHandles}
                  onChange={(e) => {
                    patch({ includeFingerHandles: e.target.checked });
                    if (!e.target.checked) setBoardFace("top");
                  }}
                />
                Include Recessed Underside Finger Handles
              </label>
            </div>
          )}

          {cfg.kind === "valetTray" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Tray W (mm)
                <input type="number" min={160} max={500} value={cfg.valetWidthMm} onChange={(e) => patch({ valetWidthMm: Number(e.target.value) || 260 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Tray D (mm)
                <input type="number" min={120} max={400} value={cfg.valetDepthMm} onChange={(e) => patch({ valetDepthMm: Number(e.target.value) || 180 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Stock Thick (mm)
                <input type="number" min={16} max={45} value={cfg.valetThickMm} onChange={(e) => patch({ valetThickMm: Number(e.target.value) || 22 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Bay Depth (mm)
                <input type="number" min={5} max={25} value={cfg.valetPocketDepthMm} onChange={(e) => patch({ valetPocketDepthMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.valetIncludeMagSafe} onChange={(e) => patch({ valetIncludeMagSafe: e.target.checked })} />
                Include Ø56.4 mm MagSafe Puck Recess + USB-C Cord Channel
              </label>
            </div>
          )}

          {cfg.kind === "endGrainBoard" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                End-Grain Pattern
                <select value={cfg.egPattern} onChange={(e) => patch({ egPattern: e.target.value as WizardConfig["egPattern"] })} style={UI.input}>
                  <option value="brick">Running-Bond Brick Pattern</option>
                  <option value="checkerboard">Classic Checkerboard</option>
                  <option value="chevron">Diagonal Chevron / Herringbone</option>
                  <option value="chaos">Chaos Random Strips</option>
                </select>
              </label>
              <label style={UI.label}>
                Board W (mm)
                <input type="number" min={200} max={700} value={cfg.egWidthMm} onChange={(e) => patch({ egWidthMm: Number(e.target.value) || 380 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Board D (mm)
                <input type="number" min={160} max={500} value={cfg.egDepthMm} onChange={(e) => patch({ egDepthMm: Number(e.target.value) || 260 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Thickness (mm)
                <input type="number" min={24} max={75} value={cfg.egThickMm} onChange={(e) => patch({ egThickMm: Number(e.target.value) || 38 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Strip Width (mm)
                <input type="number" min={18} max={70} value={cfg.egStripWidthMm} onChange={(e) => patch({ egStripWidthMm: Number(e.target.value) || 38 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dark Species
                <select value={cfg.egPrimaryWood} onChange={(e) => patch({ egPrimaryWood: e.target.value as WizardConfig["egPrimaryWood"] })} style={UI.input}>
                  <option value="walnut">Black Walnut</option>
                  <option value="cherry">American Cherry</option>
                  <option value="padauk">African Padauk</option>
                </select>
              </label>
              <label style={UI.label}>
                Accent Species
                <select value={cfg.egSecondaryWood} onChange={(e) => patch({ egSecondaryWood: e.target.value as WizardConfig["egSecondaryWood"] })} style={UI.input}>
                  <option value="maple">Hard Maple</option>
                  <option value="oak">White Oak</option>
                </select>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.egIncludeJuiceGroove} onChange={(e) => patch({ egIncludeJuiceGroove: e.target.checked })} />
                Include CNC Juice Groove after Flattening
              </label>
            </div>
          )}

          {cfg.kind === "bitOrganizer" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Router Bit Shank Sizes
                <select value={cfg.bitOrgShankMode} onChange={(e) => patch({ bitOrgShankMode: e.target.value as WizardConfig["bitOrgShankMode"] })} style={UI.input}>
                  <option value="mixed">Mixed (Front 1/4&quot; + Rear 1/2&quot; Shanks)</option>
                  <option value="quarter">All 1/4&quot; Shanks (Ø6.8 mm sockets)</option>
                  <option value="half">All 1/2&quot; Shanks (Ø13.2 mm sockets)</option>
                </select>
              </label>
              <label style={UI.label}>
                Columns
                <input type="number" min={3} max={14} value={cfg.bitOrgCols} onChange={(e) => patch({ bitOrgCols: Number(e.target.value) || 8 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Rows
                <input type="number" min={1} max={6} value={cfg.bitOrgRows} onChange={(e) => patch({ bitOrgRows: Number(e.target.value) || 3 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.bitOrgIncludeWrenchPocket} onChange={(e) => patch({ bitOrgIncludeWrenchPocket: e.target.checked })} />
                Include Collet Wrench &amp; Bearings Pocket
              </label>
            </div>
          )}

          {cfg.kind === "pictureFrame" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Corner Construction
                <select value={cfg.frameCornerStyle} onChange={(e) => patch({ frameCornerStyle: e.target.value as WizardConfig["frameCornerStyle"] })} style={UI.input}>
                  <option value="onePiece">One-Piece CNC Carved Frame (Solid Board)</option>
                  <option value="halfLap">4-Piece Half-Lap CNC Corners</option>
                  <option value="miterSpline">45° Mitered Corners + Spline Slots</option>
                </select>
              </label>
              <label style={UI.label}>
                Artwork W (mm)
                <input type="number" min={80} max={900} value={cfg.frameArtWidthMm} onChange={(e) => patch({ frameArtWidthMm: Number(e.target.value) || 210 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Artwork H (mm)
                <input type="number" min={80} max={1100} value={cfg.frameArtHeightMm} onChange={(e) => patch({ frameArtHeightMm: Number(e.target.value) || 297 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Frame Rail W (mm)
                <input type="number" min={18} max={90} value={cfg.frameRailWidthMm} onChange={(e) => patch({ frameRailWidthMm: Number(e.target.value) || 36 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Rabbet Depth (mm)
                <input type="number" min={4} max={20} value={cfg.frameRabbetDepthMm} onChange={(e) => patch({ frameRabbetDepthMm: Number(e.target.value) || 9 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "cncDovetail" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Dovetail Joint Style
                <select value={cfg.dtStyle} onChange={(e) => patch({ dtStyle: e.target.value as "through" | "halfBlind" })} style={UI.input}>
                  <option value="through">Through Dovetails (Vertical Fixture)</option>
                  <option value="halfBlind">Half-Blind Drawer Dovetails (72% depth)</option>
                </select>
              </label>
              <label style={UI.label}>
                Board Width (mm)
                <input type="number" min={80} max={500} value={cfg.dtBoardWidthMm} onChange={(e) => patch({ dtBoardWidthMm: Number(e.target.value) || 160 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Board Thick (mm)
                <input type="number" min={10} max={32} value={cfg.dtBoardThickMm} onChange={(e) => patch({ dtBoardThickMm: Number(e.target.value) || 18 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dovetail Bit Angle
                <select value={cfg.dtBitAngleDeg} onChange={(e) => patch({ dtBitAngleDeg: Number(e.target.value) as 7 | 8 | 14 })} style={UI.input}>
                  <option value={7}>7° (Hardwood Fine)</option>
                  <option value={8}>8° (Traditional)</option>
                  <option value={14}>14° (Standard Router Bit)</option>
                </select>
              </label>
              <label style={UI.label}>
                Tail Count
                <input type="number" min={2} max={10} value={cfg.dtTailCount} onChange={(e) => patch({ dtTailCount: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Fit Clearance (mm)
                <input type="number" min={-0.1} max={0.4} step={0.05} value={cfg.dtFitMm} onChange={(e) => patch({ dtFitMm: Number(e.target.value) })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "signPlaque" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Plaque Silhouette
                <select value={cfg.signShape} onChange={(e) => patch({ signShape: e.target.value as WizardConfig["signShape"] })} style={UI.input}>
                  <option value="arch">Arch / Tombstone Sign</option>
                  <option value="oval">Classic Oval Plaque</option>
                  <option value="shield">Heraldic Shield / Crest</option>
                  <option value="tavern">Scalloped Hanging Tavern Sign</option>
                  <option value="rect">Rounded Shop Rectangle</option>
                </select>
              </label>
              <label style={UI.label}>
                Sign W (mm)
                <input type="number" min={140} max={900} value={cfg.signWidthMm} onChange={(e) => patch({ signWidthMm: Number(e.target.value) || 340 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Sign H (mm)
                <input type="number" min={90} max={600} value={cfg.signHeightMm} onChange={(e) => patch({ signHeightMm: Number(e.target.value) || 200 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Headline Text
                <input type="text" value={cfg.signHeadline} onChange={(e) => patch({ signHeadline: e.target.value })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Subtitle (optional)
                <input type="text" value={cfg.signSubtitle} onChange={(e) => patch({ signSubtitle: e.target.value })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.signIncludeKeyhole} onChange={(e) => patch({ signIncludeKeyhole: e.target.checked })} />
                Add Back-Side Keyhole Hanging Slot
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
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Texture Style
                <select value={cfg.panelPattern} onChange={(e) => patch({ panelPattern: e.target.value as WizardConfig["panelPattern"] })} style={UI.input}>
                  <option value="fluted">Fluted / Reeded Architectural Slats</option>
                  <option value="wave">Organic Flowing Sine Wave</option>
                  <option value="scallop">Hand-Carved Scallop Gouges</option>
                  <option value="basketweave">Cross-Hatched Basketweave</option>
                </select>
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
                Flute Spacing (mm)
                <input type="number" min={5} max={50} value={cfg.fluteSpacingMm} onChange={(e) => patch({ fluteSpacingMm: Number(e.target.value) || 14 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Max Depth (mm)
                <input type="number" min={1} max={15} step={0.5} value={cfg.fluteDepthMm} onChange={(e) => patch({ fluteDepthMm: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Smooth End-Ramp (%)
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
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Flip Axis
                <select value={cfg.flipAxis} onChange={(e) => patch({ flipAxis: e.target.value as "X" | "Y" })} style={UI.input}>
                  <option value="X">Flip Over X-Axis (Top ↔ Bottom)</option>
                  <option value="Y">Flip Over Y-Axis (Left ↔ Right)</option>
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
                  <option value={6.35}>1/4&quot; (6.35 mm)</option>
                  <option value={8.0}>8.0 mm Dowel</option>
                </select>
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Hole Depth (mm)
                <input type="number" min={5} max={25} value={cfg.dowelDepthMm} onChange={(e) => patch({ dowelDepthMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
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

      {/* RIGHT TAILORED PREVIEW WORKBENCH */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--hc-text, #f8fafc)" }}>{result.summary}</div>
            <div style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)", marginTop: 2 }}>
              Generates <strong style={{ color: "#38bdf8" }}>{result.payload.shapes.length}</strong> vector element(s) &amp;{" "}
              <strong style={{ color: "#4ade80" }}>{result.payload.operations.length}</strong> pre-configured CNC operation(s)
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {cfg.kind === "cuttingBoard" && cfg.includeFingerHandles && (
              <div style={{ display: "flex", gap: 3, background: "var(--hc-subpanel-bg, #11161f)", padding: 3, borderRadius: 8, border: "1px solid var(--hc-border-strong, #30363d)" }}>
                <button
                  type="button"
                  onClick={() => setBoardFace("top")}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: "none",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: boardFace === "top" ? "var(--hc-accent, #2563eb)" : "transparent",
                    color: boardFace === "top" ? "#fff" : "var(--hc-muted, #94a3b8)",
                  }}
                >
                  Top Face
                </button>
                <button
                  type="button"
                  onClick={() => setBoardFace("back")}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: "none",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: boardFace === "back" ? "var(--hc-accent, #2563eb)" : "transparent",
                    color: boardFace === "back" ? "#fff" : "var(--hc-muted, #94a3b8)",
                  }}
                >
                  Underside (Handles)
                </button>
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button type="button" onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))} style={miniBtn}>+</button>
              <span style={{ fontSize: 10.5, color: "#94a3b8", minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))} style={miniBtn}>−</button>
              <button type="button" onClick={resetView} style={miniBtn}>Fit</button>
            </div>
          </div>
        </div>

        {/* Main Interactive Canvas */}
        <div style={{ flex: 1, minHeight: 270, background: "#0c1018", borderRadius: 10, border: "1px solid var(--hc-border-strong, #1e293b)", position: "relative", overflow: "hidden" }}>
          <svg
            viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
            style={{ width: "100%", height: "100%", display: "block", cursor: dragRef.current ? "grabbing" : "grab", userSelect: "none" }}
            preserveAspectRatio="xMidYMid meet"
            onWheel={(e) => {
              e.preventDefault();
              const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
              setZoom((z) => Math.max(0.6, Math.min(6, Number((z * f).toFixed(3)))));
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
              const s = Math.max(vbW / Math.max(1, rect.width), vbH / Math.max(1, rect.height));
              setPan({ x: d.px + (e.clientX - d.sx) * s, y: d.py + (e.clientY - d.sy) * s });
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
          >
            <defs>
              {/* Warm Hardwood Grain Pattern */}
              <pattern id="wizWoodGrain" width="120" height="24" patternUnits="userSpaceOnUse">
                <rect width="120" height="24" fill="#6b4426" />
                <path d="M0 6 Q30 3 60 6 T120 6" stroke="#53331b" strokeWidth="1.4" fill="none" opacity="0.65" />
                <path d="M0 15 Q35 18 70 15 T120 15" stroke="#7d5230" strokeWidth="1.1" fill="none" opacity="0.5" />
              </pattern>
              {/* MDF Spoilboard Texture */}
              <pattern id="wizMdf" width="40" height="40" patternUnits="userSpaceOnUse">
                <rect width="40" height="40" fill="#3a2f24" />
                <path d="M40 0 L0 0 0 40" fill="none" stroke="#473a2c" strokeWidth="0.8" />
              </pattern>
              {/* Soft Dish Pocket Gradient */}
              <radialGradient id="wizDishGrad" cx="50%" cy="50%" r="65%">
                <stop offset="0%" stopColor="#462b16" />
                <stop offset="82%" stopColor="#5a381d" />
                <stop offset="100%" stopColor="#2e1b0d" />
              </radialGradient>
            </defs>

            {/* Stock / Board Base Backdrop */}
            {cfg.kind !== "cuttingBoard" && cfg.kind !== "valetTray" && cfg.kind !== "endGrainBoard" && cfg.kind !== "bitOrganizer" && cfg.kind !== "pictureFrame" && cfg.kind !== "signPlaque" && (
              <rect
                x={-result.boundsW * 0.5}
                y={-result.boundsD * 0.5}
                width={result.boundsW}
                height={result.boundsD}
                rx={cfg.kind === "flutedPanel" ? 4 : 2}
                fill={cfg.kind === "spoilboard" ? "url(#wizMdf)" : "url(#wizWoodGrain)"}
                stroke={cfg.kind === "spoilboard" ? "#92400e" : "#a16207"}
                strokeWidth={Math.max(1.2, result.boundsW * 0.003)}
              />
            )}

            {/* Top Overall Width Dimension Arrow */}
            <g>
              <line
                x1={-result.boundsW * 0.5}
                y1={-result.boundsD * 0.5 - padY * 0.36}
                x2={result.boundsW * 0.5}
                y2={-result.boundsD * 0.5 - padY * 0.36}
                stroke="#64748b"
                strokeWidth={Math.max(0.8, result.boundsW * 0.002)}
              />
              <text
                x={0}
                y={-result.boundsD * 0.5 - padY * 0.48}
                fill="#94a3b8"
                fontSize={dimFont}
                fontWeight={700}
                textAnchor="middle"
              >
                {result.boundsW} mm × {result.boundsD} mm
              </text>
            </g>

            {/* SPECIALIZED RENDERERS PER WIZARD */}
            <g transform="scale(1, -1)">
              {/* 1. SPOILBOARD SURFACING: Actual Flycutter Swath + Centerline Passes + MFT Holes! */}
              {cfg.kind === "signPlaque" &&
              result.shapes
                .filter((s) => s.kind === "text" && s.text)
                .map((s, idx) => (
                  <text
                    key={s.id}
                    x={s.xMm}
                    y={-s.yMm}
                    fill={idx === 0 ? "#f3d8a8" : "#d9b382"}
                    stroke="#1c0f06"
                    strokeWidth={0.8}
                    fontFamily="Georgia, serif"
                    fontSize={Math.max(10, s.heightMm * 0.92)}
                    fontWeight={800}
                    letterSpacing={2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {s.text}
                  </text>
                ))}
            {cfg.kind === "cncDovetail" && (
              <>
                <text x={0} y={-34 - cfg.dtBoardThickMm * 0.5 - 18} fill="#fbbf24" fontSize={dimFont * 0.86} fontWeight={700} textAnchor="middle">
                  TAILS BOARD ({cfg.dtBitAngleDeg}° Dovetail Bit · Air Entry/Return)
                </text>
                <text x={0} y={34 + cfg.dtBoardThickMm * 0.5 + 16} fill="#7dd3fc" fontSize={dimFont * 0.86} fontWeight={700} textAnchor="middle">
                  MATING PINS BOARD ({cfg.dtStyle === "halfBlind" ? "72% Half-Blind" : "100% Through"})
                </text>
              </>
            )}
            {cfg.kind === "spoilboard" && (
                <>
                  <path
                    d={surfacingPath.d}
                    fill="none"
                    stroke="rgba(56, 189, 248, 0.2)"
                    strokeWidth={surfacingPath.bitDiam}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={surfacingPath.d}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={Math.max(1.1, result.boundsW * 0.0035)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {result.shapes
                    .filter((s) => s.kind === "circle")
                    .map((s) => (
                      <g key={s.id}>
                        <circle
                          cx={s.xMm}
                          cy={s.yMm}
                          r={s.widthMm * 0.5}
                          fill="#0f172a"
                          stroke="#fb7185"
                          strokeWidth={Math.max(1.1, result.boundsW * 0.003)}
                        />
                        <circle cx={s.xMm} cy={s.yMm} r={Math.max(1.2, s.widthMm * 0.14)} fill="#fb7185" />
                      </g>
                    ))}
                  {/* Origin marker */}
                  <circle cx={-cfg.surfWidthMm * 0.5} cy={-cfg.surfDepthMm * 0.5} r={Math.max(5, result.boundsW * 0.015)} fill="#22c55e" stroke="#fff" strokeWidth={1.2} />
                </>
              )}

              {/* 2. CUTTING BOARD & SERVING TRAY: Clean Top Face OR Flipped Underside Finger Handles */}
              {cfg.kind === "cuttingBoard" &&
                result.shapes.map((s) => {
                  const isOuter = s.name.includes("Outer");
                  const isJuice = s.name.includes("Juice");
                  const isDish = s.name.includes("Dish");
                  const isHandle = s.name.includes("Handle");
                  const showBack = cfg.includeFingerHandles && boardFace === "back";
                  if (isOuter) {
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill="url(#wizWoodGrain)"
                        stroke="#38bdf8"
                        strokeWidth={Math.max(1.4, result.boundsW * 0.004)}
                      />
                    );
                  }
                  if (isJuice && !showBack) {
                    return (
                      <g key={s.id}>
                        <rect
                          x={s.xMm - s.widthMm * 0.5}
                          y={s.yMm - s.heightMm * 0.5}
                          width={s.widthMm}
                          height={s.heightMm}
                          rx={s.cornerRadiusMm}
                          fill="none"
                          stroke="#2b190c"
                          strokeWidth={Math.max(6, result.boundsW * 0.024)}
                        />
                        <rect
                          x={s.xMm - s.widthMm * 0.5}
                          y={s.yMm - s.heightMm * 0.5}
                          width={s.widthMm}
                          height={s.heightMm}
                          rx={s.cornerRadiusMm}
                          fill="none"
                          stroke="#d99b62"
                          strokeOpacity={0.55}
                          strokeWidth={Math.max(2, result.boundsW * 0.008)}
                        />
                      </g>
                    );
                  }
                  if (isDish && !showBack) {
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill="url(#wizDishGrad)"
                        stroke="#2b190c"
                        strokeWidth={Math.max(2.2, result.boundsW * 0.007)}
                      />
                    );
                  }
                  if (isHandle && showBack) {
                    return (
                      <g key={s.id}>
                        <rect
                          x={s.xMm - s.widthMm * 0.5}
                          y={s.yMm - s.heightMm * 0.5}
                          width={s.widthMm}
                          height={s.heightMm}
                          rx={s.cornerRadiusMm}
                          fill="#2b190c"
                          stroke="#d99b62"
                          strokeWidth={Math.max(1.6, result.boundsW * 0.0045)}
                        />
                        <rect
                          x={s.xMm - s.widthMm * 0.5 + 2.5}
                          y={s.yMm - s.heightMm * 0.5 + 2.5}
                          width={Math.max(2, s.widthMm - 5)}
                          height={Math.max(2, s.heightMm - 5)}
                          rx={Math.max(1, s.cornerRadiusMm - 2)}
                          fill="#1c0f06"
                          stroke="#38bdf8"
                          strokeOpacity={0.5}
                          strokeWidth={Math.max(0.8, result.boundsW * 0.0022)}
                        />
                      </g>
                    );
                  }
                  return null;
                })}

              {/* 2B. EDC & VALET TRAY: Hardwood Body + Scooped Bays + Optional MagSafe Puck Recess */}
              {cfg.kind === "valetTray" &&
                result.shapes.map((s) => {
                  const isOuter = s.name.includes("Outer");
                  const isMag = s.name.includes("MagSafe") || s.name.includes("Cord");
                  if (isOuter) {
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill="url(#wizWoodGrain)"
                        stroke="#38bdf8"
                        strokeWidth={Math.max(1.4, result.boundsW * 0.005)}
                      />
                    );
                  }
                  if (s.kind === "circle") {
                    return (
                      <g key={s.id}>
                        <circle cx={s.xMm} cy={s.yMm} r={s.widthMm * 0.5} fill="#1d1108" stroke="#38bdf8" strokeWidth={1.3} />
                        <circle cx={s.xMm} cy={s.yMm} r={s.widthMm * 0.36} fill="none" stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={0.9} />
                      </g>
                    );
                  }
                  return (
                    <rect
                      key={s.id}
                      x={s.xMm - s.widthMm * 0.5}
                      y={s.yMm - s.heightMm * 0.5}
                      width={s.widthMm}
                      height={s.heightMm}
                      rx={s.cornerRadiusMm}
                      fill={isMag ? "#1d1108" : "url(#wizDishGrad)"}
                      stroke={isMag ? "#38bdf8" : "#2b190c"}
                      strokeWidth={Math.max(1.4, result.boundsW * 0.006)}
                    />
                  );
                })}

              {/* 2C. END-GRAIN CUTTING BOARD PLANNER: Clipped Multi-Species Wood Tiles + CNC Juice Groove */}
              {cfg.kind === "endGrainBoard" && (
                <>
                  <defs>
                    <clipPath id="wizEgClip">
                      <rect x={-result.boundsW * 0.5} y={-result.boundsD * 0.5} width={result.boundsW} height={result.boundsD} rx={14} />
                    </clipPath>
                  </defs>
                  <g clipPath="url(#wizEgClip)">
                    {result.endGrainTiles?.map((tile, ti) => (
                      <rect key={ti} x={tile.xMm} y={tile.yMm} width={tile.wMm} height={tile.hMm} fill={tile.fillHex} stroke="rgba(0,0,0,0.22)" strokeWidth={0.7} />
                    ))}
                  </g>
                  <rect x={-result.boundsW * 0.5} y={-result.boundsD * 0.5} width={result.boundsW} height={result.boundsD} rx={14} fill="none" stroke="#38bdf8" strokeWidth={Math.max(1.6, result.boundsW * 0.004)} />
                  {result.shapes
                    .filter((s) => s.name.includes("Juice"))
                    .map((s) => (
                      <g key={s.id}>
                        <rect x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={s.cornerRadiusMm} fill="none" stroke="#1c0f06" strokeWidth={Math.max(5.5, result.boundsW * 0.02)} />
                        <rect x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={s.cornerRadiusMm} fill="none" stroke="#e6c999" strokeOpacity={0.5} strokeWidth={Math.max(1.8, result.boundsW * 0.006)} />
                      </g>
                    ))}
                </>
              )}

              {/* 2D. ROUTER-BIT & TOOL ORGANIZER TRAY */}
              {cfg.kind === "bitOrganizer" &&
                result.shapes.map((s) => {
                  if (s.role === "cutout") {
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill="url(#wizWoodGrain)"
                        stroke="#38bdf8"
                        strokeWidth={Math.max(1.4, result.boundsW * 0.004)}
                      />
                    );
                  }
                  if (s.kind === "rect") {
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill="url(#wizDishGrad)"
                        stroke="#f59e0b"
                        strokeWidth={1.3}
                      />
                    );
                  }
                  if (s.kind === "circle") {
                    const isHalf = s.widthMm > 10;
                    return (
                      <g key={s.id}>
                        <circle cx={s.xMm} cy={s.yMm} r={s.widthMm * 0.5} fill="#0c1018" stroke={isHalf ? "#f59e0b" : "#38bdf8"} strokeWidth={1.4} />
                        <circle cx={s.xMm} cy={s.yMm} r={s.widthMm * 0.16} fill={isHalf ? "#fbbf24" : "#7dd3fc"} />
                      </g>
                    );
                  }
                  return null;
                })}

              {/* 2E. PICTURE FRAME: Hardwood Frame + Rear Artwork Rabbet + Sight Opening + Corner Joinery */}
              {cfg.kind === "pictureFrame" &&
                result.shapes.map((s) => {
                  if (s.name.includes("Outer")) {
                    return <rect key={s.id} x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={s.cornerRadiusMm} fill="url(#wizWoodGrain)" stroke="#38bdf8" strokeWidth={Math.max(1.5, result.boundsW * 0.004)} />;
                  }
                  if (s.name.includes("Rabbet")) {
                    return <rect key={s.id} x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={s.cornerRadiusMm} fill="rgba(245,158,11,0.22)" stroke="#fbbf24" strokeDasharray="5 3" strokeWidth={Math.max(1.2, result.boundsW * 0.0032)} />;
                  }
                  if (s.name.includes("Opening")) {
                    return <rect key={s.id} x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={s.cornerRadiusMm} fill="#0c1018" stroke="#38bdf8" strokeWidth={Math.max(1.3, result.boundsW * 0.0035)} />;
                  }
                  if (s.name.includes("Half-Lap")) {
                    return <rect key={s.id} x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={2} fill="rgba(245,158,11,0.34)" stroke="#f59e0b" strokeWidth={1.2} />;
                  }
                  const pts = shapeToPolylineMm(s);
                  if (pts.length >= 2) {
                    const isKh = s.name.includes("Keyhole");
                    return (
                      <g key={s.id}>
                        <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke={isKh ? "#f59e0b" : "#38bdf8"} strokeWidth={isKh ? 5 : 3.5} strokeLinecap="round" />
                        {isKh && <circle cx={pts[0][0]} cy={pts[0][1]} r={4.5} fill="#0c1018" stroke="#fbbf24" strokeWidth={1.5} />}
                      </g>
                    );
                  }
                  return null;
                })}

              {/* 2F. CNC DOVETAILS: Upper Tails Board (Safe Air Lead-In/Out) + Lower Mating Pins Board */}
              {cfg.kind === "cncDovetail" &&
                result.shapes.map((s) => {
                  if (s.kind === "rect") {
                    return <rect key={s.id} x={s.xMm - s.widthMm * 0.5} y={s.yMm - s.heightMm * 0.5} width={s.widthMm} height={s.heightMm} rx={2} fill="#1f1208" stroke="#38bdf8" strokeWidth={1.3} />;
                  }
                  const pts = shapeToPolylineMm(s);
                  if (pts.length >= 2) {
                    return (
                      <g key={s.id}>
                        <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke="#1f1208" strokeWidth={Math.max(7, s.widthMm * 0.85)} />
                        <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke="#f59e0b" strokeWidth={1.6} strokeDasharray="4 2" />
                        <circle cx={pts[0][0]} cy={pts[0][1]} r={3.5} fill="#22c55e" />
                        <circle cx={pts[1][0]} cy={pts[1][1]} r={3.5} fill="#38bdf8" />
                      </g>
                    );
                  }
                  return null;
                })}

              {/* 2G. 3D RELIEF SIGN PLAQUE: Shaped Blank + Recessed Field + Raised Border + Keyhole */}
              {cfg.kind === "signPlaque" &&
                result.shapes.map((s) => {
                  if (s.kind === "text") return null;
                  const pts = shapeToPolylineMm(s);
                  if (pts.length < 2) return null;
                  if (s.name.includes("Keyhole")) {
                    return (
                      <g key={s.id}>
                        <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke="#f59e0b" strokeDasharray="3 2" strokeWidth={3} strokeLinecap="round" />
                        <circle cx={pts[0][0]} cy={pts[0][1]} r={4} fill="#0c1018" stroke="#fbbf24" strokeWidth={1.4} />
                      </g>
                    );
                  }
                  const isOuter = s.name.includes("Outline");
                  const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ") + " Z";
                  return (
                    <path
                      key={s.id}
                      d={d}
                      fill={isOuter ? "url(#wizWoodGrain)" : "url(#wizDishGrad)"}
                      stroke={isOuter ? "#38bdf8" : "#deb887"}
                      strokeWidth={Math.max(1.5, result.boundsW * 0.004)}
                    />
                  );
                })}

              {/* 3. KEYHOLE WALL SLOTS: Shaded T-Slot Undercut + Entry Bore + Return Motion Arrows */}
              {cfg.kind === "keyhole" &&
                result.shapes.map((s) => {
                  const pts = shapeToPolylineMm(s);
                  if (pts.length < 2) return null;
                  const [sx, sy] = pts[0];
                  const [ex, ey] = pts[pts.length - 1];
                  return (
                    <g key={s.id}>
                      {/* Hidden undercut T-slot shadow */}
                      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="rgba(56,189,248,0.28)" strokeWidth={13} strokeLinecap="round" />
                      {/* Narrow top slot */}
                      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#0f172a" strokeWidth={6} strokeLinecap="round" />
                      {/* Entry Plunge Bore */}
                      <circle cx={sx} cy={sy} r={7.5} fill="#0f172a" stroke="#f59e0b" strokeWidth={2.2} />
                      <circle cx={sx} cy={sy} r={2.5} fill="#fbbf24" />
                      {/* Bidirectional safe path line */}
                      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#38bdf8" strokeWidth={1.6} strokeDasharray="3 2" />
                    </g>
                  );
                })}

              {/* 4. FLUTED / WAVE / SCALLOP / BASKETWEAVE: 3D-Lit Concave Shaded Grooves! */}
              {cfg.kind === "flutedPanel" &&
                result.shapes.map((s) => {
                  const pts = shapeToPolylineMm(s);
                  if (pts.length < 2) return null;
                  const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ");
                  const grooveW = Math.max(4, Math.min(12, cfg.fluteSpacingMm * 0.68));
                  return (
                    <g key={s.id}>
                      {/* Dark carved trough */}
                      <path d={d} fill="none" stroke="#26160b" strokeWidth={grooveW} strokeLinecap="round" strokeLinejoin="round" />
                      {/* Soft lit inner bevel */}
                      <path d={d} fill="none" stroke="#9a683f" strokeWidth={grooveW * 0.42} strokeLinecap="round" strokeLinejoin="round" opacity={0.65} />
                      {/* Subtle centerline */}
                      <path d={d} fill="none" stroke="#38bdf8" strokeWidth={0.7} strokeOpacity={0.55} />
                    </g>
                  );
                })}

              {/* 5. JOINERY LIBRARY: Mortise/Loose Tenon OR Sliding Dovetail with Air Lead-In/Out */}
              {cfg.kind === "joinery" &&
                result.shapes.map((s) => {
                  if (s.kind === "rect") {
                    const isMortise = s.name.includes("Mortise");
                    return (
                      <rect
                        key={s.id}
                        x={s.xMm - s.widthMm * 0.5}
                        y={s.yMm - s.heightMm * 0.5}
                        width={s.widthMm}
                        height={s.heightMm}
                        rx={s.cornerRadiusMm}
                        fill={isMortise ? "#231409" : "#d9b382"}
                        stroke={isMortise ? "#f59e0b" : "#38bdf8"}
                        strokeWidth={Math.max(1.2, result.boundsW * 0.004)}
                      />
                    );
                  }
                  const pts = shapeToPolylineMm(s);
                  if (pts.length < 2) return null;
                  const [sx, sy] = pts[0];
                  const [ex, ey] = pts[pts.length - 1];
                  return (
                    <g key={s.id}>
                      {/* Dovetail channel */}
                      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#231409" strokeWidth={cfg.jointWidthMm} />
                      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#f59e0b" strokeWidth={1.6} strokeDasharray="4 3" />
                      {/* Air lead-in & lead-out circles */}
                      <circle cx={sx} cy={sy} r={4.5} fill="#22c55e" stroke="#fff" strokeWidth={1} />
                      <circle cx={ex} cy={ey} r={4.5} fill="#38bdf8" stroke="#fff" strokeWidth={1} />
                    </g>
                  );
                })}

              {/* 6. TWO-SIDED FLIP DOWELS: Flip Axis + Symmetrical Pins + Highlighted Foolproof Pin */}
              {cfg.kind === "twoSidedFlip" &&
                result.shapes.map((s, idx) => {
                  if (s.construction) {
                    const pts = shapeToPolylineMm(s);
                    if (pts.length < 2) return null;
                    return (
                      <line
                        key={s.id}
                        x1={pts[0][0]}
                        y1={pts[0][1]}
                        x2={pts[1][0]}
                        y2={pts[1][1]}
                        stroke="#fb923c"
                        strokeDasharray="8 5"
                        strokeWidth={Math.max(1.4, result.boundsW * 0.004)}
                      />
                    );
                  }
                  if (s.kind === "circle") {
                    const isFoolproof = cfg.asymmetricFoolproofPin && idx === 1;
                    return (
                      <g key={s.id}>
                        <circle
                          cx={s.xMm}
                          cy={s.yMm}
                          r={Math.max(4, s.widthMm * 0.8)}
                          fill={isFoolproof ? "rgba(250, 204, 21, 0.22)" : "rgba(56, 189, 248, 0.2)"}
                          stroke={isFoolproof ? "#facc15" : "#38bdf8"}
                          strokeWidth={1.4}
                        />
                        <circle cx={s.xMm} cy={s.yMm} r={Math.max(2.5, s.widthMm * 0.45)} fill={isFoolproof ? "#facc15" : "#fb7185"} />
                      </g>
                    );
                  }
                  return null;
                })}
            </g>

            {/* Upright Unflipped Contextual Annotations */}
            {cfg.kind === "twoSidedFlip" && (
              <text
                x={0}
                y={result.boundsD * 0.5 + padY * 0.55}
                fill="#fb923c"
                fontSize={dimFont}
                fontWeight={700}
                textAnchor="middle"
              >
                ↻ Flip Workpiece Over {cfg.flipAxis}-Axis Centerline {cfg.asymmetricFoolproofPin ? "· Yellow = Foolproof Offset Pin" : ""}
              </text>
            )}
            {cfg.kind === "joinery" && cfg.joineryKind === "mortiseTenon" && (
              <>
                <text x={0} y={-28 - cfg.jointWidthMm * 0.75 - 5} fill="#fbbf24" fontSize={dimFont * 0.88} fontWeight={700} textAnchor="middle">
                  MORTISE POCKETS (+{cfg.jointClearanceMm} mm)
                </text>
                <text x={0} y={28 + cfg.jointWidthMm * 0.75 + 11} fill="#7dd3fc" fontSize={dimFont * 0.88} fontWeight={700} textAnchor="middle">
                  MATCHING LOOSE TENONS (-{cfg.jointClearanceMm} mm)
                </text>
              </>
            )}
            {cfg.kind === "signPlaque" &&
              result.shapes
                .filter((s) => s.kind === "text" && s.text)
                .map((s, idx) => (
                  <text
                    key={s.id}
                    x={s.xMm}
                    y={-s.yMm}
                    fill={idx === 0 ? "#f3d8a8" : "#d9b382"}
                    stroke="#1c0f06"
                    strokeWidth={0.8}
                    fontFamily="Georgia, serif"
                    fontSize={Math.max(10, s.heightMm * 0.92)}
                    fontWeight={800}
                    letterSpacing={2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {s.text}
                  </text>
                ))}
            {cfg.kind === "cncDovetail" && (
              <>
                <text x={0} y={-34 - cfg.dtBoardThickMm * 0.5 - 18} fill="#fbbf24" fontSize={dimFont * 0.86} fontWeight={700} textAnchor="middle">
                  TAILS BOARD ({cfg.dtBitAngleDeg}° Dovetail Bit · Air Entry/Return)
                </text>
                <text x={0} y={34 + cfg.dtBoardThickMm * 0.5 + 16} fill="#7dd3fc" fontSize={dimFont * 0.86} fontWeight={700} textAnchor="middle">
                  MATING PINS BOARD ({cfg.dtStyle === "halfBlind" ? "72% Half-Blind" : "100% Through"})
                </text>
              </>
            )}
            {cfg.kind === "spoilboard" && (
              <text x={0} y={result.boundsD * 0.5 + padY * 0.55} fill="#7dd3fc" fontSize={dimFont * 0.92} fontWeight={700} textAnchor="middle">
                {surfacingPath.passes} Surfacing Passes · Ø{surfacingPath.bitDiam} mm Flycutter · {cfg.surfStepoverPct}% Stepover
              </text>
            )}
            {cfg.kind === "cuttingBoard" && cfg.includeFingerHandles && (
              <text x={0} y={result.boundsD * 0.5 + padY * 0.55} fill="#7dd3fc" fontSize={dimFont * 0.88} fontWeight={700} textAnchor="middle">
                {boardFace === "back"
                  ? "UNDERSIDE (FLIPPED) · Two 9 mm Deep Recessed Finger Handle Pockets"
                  : "TOP FACE · Switch to 'Underside (Handles)' above to inspect recessed back-side grips"}
              </text>
            )}
          </svg>

          {/* Keyhole Side-View Safe-Retract Mini Diagram Overlay (Bottom-Right) */}
          {cfg.kind === "valetTray" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Tray W (mm)
                <input type="number" min={160} max={500} value={cfg.valetWidthMm} onChange={(e) => patch({ valetWidthMm: Number(e.target.value) || 260 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Tray D (mm)
                <input type="number" min={120} max={400} value={cfg.valetDepthMm} onChange={(e) => patch({ valetDepthMm: Number(e.target.value) || 180 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Stock Thick (mm)
                <input type="number" min={16} max={45} value={cfg.valetThickMm} onChange={(e) => patch({ valetThickMm: Number(e.target.value) || 22 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Bay Depth (mm)
                <input type="number" min={5} max={25} value={cfg.valetPocketDepthMm} onChange={(e) => patch({ valetPocketDepthMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.valetIncludeMagSafe} onChange={(e) => patch({ valetIncludeMagSafe: e.target.checked })} />
                Include Ø56.4 mm MagSafe Puck Recess + USB-C Cord Channel
              </label>
            </div>
          )}

          {cfg.kind === "endGrainBoard" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                End-Grain Pattern
                <select value={cfg.egPattern} onChange={(e) => patch({ egPattern: e.target.value as WizardConfig["egPattern"] })} style={UI.input}>
                  <option value="brick">Running-Bond Brick Pattern</option>
                  <option value="checkerboard">Classic Checkerboard</option>
                  <option value="chevron">Diagonal Chevron / Herringbone</option>
                  <option value="chaos">Chaos Random Strips</option>
                </select>
              </label>
              <label style={UI.label}>
                Board W (mm)
                <input type="number" min={200} max={700} value={cfg.egWidthMm} onChange={(e) => patch({ egWidthMm: Number(e.target.value) || 380 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Board D (mm)
                <input type="number" min={160} max={500} value={cfg.egDepthMm} onChange={(e) => patch({ egDepthMm: Number(e.target.value) || 260 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Thickness (mm)
                <input type="number" min={24} max={75} value={cfg.egThickMm} onChange={(e) => patch({ egThickMm: Number(e.target.value) || 38 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Strip Width (mm)
                <input type="number" min={18} max={70} value={cfg.egStripWidthMm} onChange={(e) => patch({ egStripWidthMm: Number(e.target.value) || 38 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dark Species
                <select value={cfg.egPrimaryWood} onChange={(e) => patch({ egPrimaryWood: e.target.value as WizardConfig["egPrimaryWood"] })} style={UI.input}>
                  <option value="walnut">Black Walnut</option>
                  <option value="cherry">American Cherry</option>
                  <option value="padauk">African Padauk</option>
                </select>
              </label>
              <label style={UI.label}>
                Accent Species
                <select value={cfg.egSecondaryWood} onChange={(e) => patch({ egSecondaryWood: e.target.value as WizardConfig["egSecondaryWood"] })} style={UI.input}>
                  <option value="maple">Hard Maple</option>
                  <option value="oak">White Oak</option>
                </select>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.egIncludeJuiceGroove} onChange={(e) => patch({ egIncludeJuiceGroove: e.target.checked })} />
                Include CNC Juice Groove after Flattening
              </label>
            </div>
          )}

          {cfg.kind === "bitOrganizer" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Router Bit Shank Sizes
                <select value={cfg.bitOrgShankMode} onChange={(e) => patch({ bitOrgShankMode: e.target.value as WizardConfig["bitOrgShankMode"] })} style={UI.input}>
                  <option value="mixed">Mixed (Front 1/4&quot; + Rear 1/2&quot; Shanks)</option>
                  <option value="quarter">All 1/4&quot; Shanks (Ø6.8 mm sockets)</option>
                  <option value="half">All 1/2&quot; Shanks (Ø13.2 mm sockets)</option>
                </select>
              </label>
              <label style={UI.label}>
                Columns
                <input type="number" min={3} max={14} value={cfg.bitOrgCols} onChange={(e) => patch({ bitOrgCols: Number(e.target.value) || 8 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Rows
                <input type="number" min={1} max={6} value={cfg.bitOrgRows} onChange={(e) => patch({ bitOrgRows: Number(e.target.value) || 3 })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.bitOrgIncludeWrenchPocket} onChange={(e) => patch({ bitOrgIncludeWrenchPocket: e.target.checked })} />
                Include Collet Wrench &amp; Bearings Pocket
              </label>
            </div>
          )}

          {cfg.kind === "pictureFrame" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Corner Construction
                <select value={cfg.frameCornerStyle} onChange={(e) => patch({ frameCornerStyle: e.target.value as WizardConfig["frameCornerStyle"] })} style={UI.input}>
                  <option value="onePiece">One-Piece CNC Carved Frame (Solid Board)</option>
                  <option value="halfLap">4-Piece Half-Lap CNC Corners</option>
                  <option value="miterSpline">45° Mitered Corners + Spline Slots</option>
                </select>
              </label>
              <label style={UI.label}>
                Artwork W (mm)
                <input type="number" min={80} max={900} value={cfg.frameArtWidthMm} onChange={(e) => patch({ frameArtWidthMm: Number(e.target.value) || 210 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Artwork H (mm)
                <input type="number" min={80} max={1100} value={cfg.frameArtHeightMm} onChange={(e) => patch({ frameArtHeightMm: Number(e.target.value) || 297 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Frame Rail W (mm)
                <input type="number" min={18} max={90} value={cfg.frameRailWidthMm} onChange={(e) => patch({ frameRailWidthMm: Number(e.target.value) || 36 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Rabbet Depth (mm)
                <input type="number" min={4} max={20} value={cfg.frameRabbetDepthMm} onChange={(e) => patch({ frameRabbetDepthMm: Number(e.target.value) || 9 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "cncDovetail" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Dovetail Joint Style
                <select value={cfg.dtStyle} onChange={(e) => patch({ dtStyle: e.target.value as "through" | "halfBlind" })} style={UI.input}>
                  <option value="through">Through Dovetails (Vertical Fixture)</option>
                  <option value="halfBlind">Half-Blind Drawer Dovetails (72% depth)</option>
                </select>
              </label>
              <label style={UI.label}>
                Board Width (mm)
                <input type="number" min={80} max={500} value={cfg.dtBoardWidthMm} onChange={(e) => patch({ dtBoardWidthMm: Number(e.target.value) || 160 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Board Thick (mm)
                <input type="number" min={10} max={32} value={cfg.dtBoardThickMm} onChange={(e) => patch({ dtBoardThickMm: Number(e.target.value) || 18 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Dovetail Bit Angle
                <select value={cfg.dtBitAngleDeg} onChange={(e) => patch({ dtBitAngleDeg: Number(e.target.value) as 7 | 8 | 14 })} style={UI.input}>
                  <option value={7}>7° (Hardwood Fine)</option>
                  <option value={8}>8° (Traditional)</option>
                  <option value={14}>14° (Standard Router Bit)</option>
                </select>
              </label>
              <label style={UI.label}>
                Tail Count
                <input type="number" min={2} max={10} value={cfg.dtTailCount} onChange={(e) => patch({ dtTailCount: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Fit Clearance (mm)
                <input type="number" min={-0.1} max={0.4} step={0.05} value={cfg.dtFitMm} onChange={(e) => patch({ dtFitMm: Number(e.target.value) })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.kind === "signPlaque" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Plaque Silhouette
                <select value={cfg.signShape} onChange={(e) => patch({ signShape: e.target.value as WizardConfig["signShape"] })} style={UI.input}>
                  <option value="arch">Arch / Tombstone Sign</option>
                  <option value="oval">Classic Oval Plaque</option>
                  <option value="shield">Heraldic Shield / Crest</option>
                  <option value="tavern">Scalloped Hanging Tavern Sign</option>
                  <option value="rect">Rounded Shop Rectangle</option>
                </select>
              </label>
              <label style={UI.label}>
                Sign W (mm)
                <input type="number" min={140} max={900} value={cfg.signWidthMm} onChange={(e) => patch({ signWidthMm: Number(e.target.value) || 340 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Sign H (mm)
                <input type="number" min={90} max={600} value={cfg.signHeightMm} onChange={(e) => patch({ signHeightMm: Number(e.target.value) || 200 })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Headline Text
                <input type="text" value={cfg.signHeadline} onChange={(e) => patch({ signHeadline: e.target.value })} style={UI.input} />
              </label>
              <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                Subtitle (optional)
                <input type="text" value={cfg.signSubtitle} onChange={(e) => patch({ signSubtitle: e.target.value })} style={UI.input} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--hc-text, #cbd5e1)", gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={cfg.signIncludeKeyhole} onChange={(e) => patch({ signIncludeKeyhole: e.target.checked })} />
                Add Back-Side Keyhole Hanging Slot
              </label>
            </div>
          )}

          {cfg.kind === "keyhole" && (
            <div
              style={{
                position: "absolute",
                bottom: 10,
                right: 10,
                background: "rgba(13, 17, 23, 0.94)",
                border: "1px solid #22c55e",
                borderRadius: 8,
                padding: "6px 10px",
                width: 235,
              }}
            >
              <div style={{ fontSize: 9.5, fontWeight: 700, color: "#4ade80", marginBottom: 4 }}>
                SIDE-VIEW SAFE RETRACT MOTION
              </div>
              <svg viewBox="0 0 215 62" style={{ width: "100%", height: 58, display: "block" }}>
                <rect x="4" y="20" width="207" height="38" fill="#4b2e1e" stroke="#94a3b8" strokeWidth="1" />
                {/* Entry bore + undercut pocket */}
                <rect x="34" y="20" width="22" height="24" fill="#0c1018" />
                <rect x="46" y="34" width="125" height="12" fill="#0c1018" />
                {/* Motion path: Down -> Right -> Left back to bore -> Up */}
                <path d="M 45 6 V 40 H 162" fill="none" stroke="#38bdf8" strokeWidth="2" />
                <path d="M 162 43 H 45 V 6" fill="none" stroke="#4ade80" strokeWidth="1.6" strokeDasharray="4 2" />
                <circle cx="45" cy="40" r="3.2" fill="#f59e0b" />
                <text x="64" y="14" fill="#7dd3fc" fontSize="8.5" fontWeight="700">1. Plunge → 2. Cut</text>
                <text x="64" y="54" fill="#4ade80" fontSize="8.5" fontWeight="700">3. Return to Bore → 4. Retract</text>
              </svg>
            </div>
          )}
        </div>

        {/* Shop Notes Footer */}
        <div style={{ background: "rgba(56, 189, 248, 0.08)", border: "1px solid var(--hc-border-strong, #1e3a5f)", borderRadius: 8, padding: "8px 10px" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--hc-section-title, #7dd3fc)", marginBottom: 3 }}>WORKSHOP NOTES</div>
          {result.notes.map((n, i) => (
            <div key={i} style={{ fontSize: 11, color: "var(--hc-text, #cbd5e1)", lineHeight: 1.45 }}>
              • {n}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
