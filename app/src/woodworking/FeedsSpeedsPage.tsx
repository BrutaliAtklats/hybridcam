import React, { useMemo, useState } from "react";
import { UI } from "../uiTheme";
import {
  computeFeedsAndSpeeds,
  DEFAULT_FEEDS_INPUT,
  FeedsSpeedsInput,
  MachineRigidity,
  RouterBitStyle,
  WOOD_MATERIALS,
  WoodMaterialId,
} from "./feedsEngine";
import { usePersistedWoodworkingState } from "./woodworkingStorage";

interface FeedsSpeedsPageProps {
  onApplyFeedsToOps?: (feeds: { feedMmMin: number; plungeMmMin: number; rpm: number; stepdownMm: number; label: string }) => void;
}

const BIT_PRESETS: Array<{ label: string; style: RouterBitStyle; diamMm: number; flutes: number; rpm: number }> = [
  { label: '1/4" Compression (Plywood)', style: "compression", diamMm: 6.35, flutes: 2, rpm: 18000 },
  { label: '1/4" Downcut (Crisp Top)', style: "downcut", diamMm: 6.35, flutes: 2, rpm: 18000 },
  { label: '1/8" Upcut (Detail/Inlay)', style: "upcut", diamMm: 3.175, flutes: 2, rpm: 18000 },
  { label: '1/4" Ballnose (3D/Flutes)', style: "ballnose", diamMm: 6.35, flutes: 2, rpm: 18000 },
  { label: "60° V-Bit (Carving/Inlay)", style: "vbit", diamMm: 12.7, flutes: 2, rpm: 16000 },
  { label: '1" Spoilboard Flycutter', style: "flycutter", diamMm: 25.4, flutes: 3, rpm: 14000 },
  { label: '1/4" O-Flute (Acrylic/HDPE)', style: "oflute", diamMm: 6.35, flutes: 1, rpm: 16000 },
];

export const FeedsSpeedsPage: React.FC<FeedsSpeedsPageProps> = ({ onApplyFeedsToOps }) => {
  const [inp, setInp] = usePersistedWoodworkingState<FeedsSpeedsInput>("feeds.inp", DEFAULT_FEEDS_INPUT);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  const patch = (p: Partial<FeedsSpeedsInput>) => {
    setInp((c) => ({ ...c, ...p }));
    setAppliedBanner(null);
  };

  const res = useMemo(() => computeFeedsAndSpeeds(inp), [inp]);

  // Gauge needle position (0..100%)
  const gaugeMax = Math.max(0.05, res.maxSafeChipLoadMm * 1.45);
  const needlePct = Math.max(3, Math.min(97, (res.actualChipLoadMm / gaugeMax) * 100));
  const minZonePct = (res.minSafeChipLoadMm / gaugeMax) * 100;
  const maxZonePct = Math.min(96, (res.maxSafeChipLoadMm / gaugeMax) * 100);
  const zoneColor = res.zone === "sweetSpot" ? "#4ade80" : res.zone === "rubbing" ? "#fbbf24" : "#f87171";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "365px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT INPUT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            WOOD SPECIES &amp; MATERIAL
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
            {WOOD_MATERIALS.map((m) => {
              const active = inp.materialId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => patch({ materialId: m.id as WoodMaterialId, customFeedMmMin: undefined })}
                  style={{
                    textAlign: "left",
                    padding: "6px 8px",
                    borderRadius: 7,
                    border: active ? "1px solid #38bdf8" : "1px solid var(--hc-border-strong, #30363d)",
                    background: active ? "rgba(56, 189, 248, 0.14)" : "var(--hc-subpanel-bg, #11161f)",
                    color: active ? "#f8fafc" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 11.2, fontWeight: 700 }}>{m.name}</div>
                  <div style={{ fontSize: 9.5, color: "#94a3b8" }}>{m.category}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            ROUTER BIT &amp; SPINDLE SETUP
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
            {BIT_PRESETS.map((bp) => (
              <button
                key={bp.label}
                type="button"
                onClick={() => patch({ bitStyle: bp.style, bitDiamMm: bp.diamMm, flutes: bp.flutes, rpm: bp.rpm, customFeedMmMin: undefined })}
                style={{
                  fontSize: 9.8,
                  padding: "3px 7px",
                  borderRadius: 5,
                  border: "1px solid var(--hc-border-strong, #30363d)",
                  background: "var(--hc-subpanel-bg, #11161f)",
                  color: "#cbd5e1",
                  cursor: "pointer",
                }}
              >
                {bp.label}
              </button>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
              Cutter Geometry
              <select value={inp.bitStyle} onChange={(e) => patch({ bitStyle: e.target.value as RouterBitStyle, customFeedMmMin: undefined })} style={UI.input}>
                <option value="compression">Compression Spiral (Plywood)</option>
                <option value="downcut">Downcut Spiral (Crisp Top Edge)</option>
                <option value="upcut">Upcut Spiral (Deep Chip Clearing)</option>
                <option value="ballnose">Ballnose / Core-Box (3D &amp; Flutes)</option>
                <option value="vbit">V-Bit (V-Carve &amp; Inlays)</option>
                <option value="flycutter">Spoilboard Flycutter</option>
                <option value="oflute">Single O-Flute (Acrylic / HDPE)</option>
              </select>
            </label>
            <label style={UI.label}>
              Bit Ø (mm)
              <input type="number" min={1} max={55} step={0.1} value={inp.bitDiamMm} onChange={(e) => patch({ bitDiamMm: Number(e.target.value) || 6.35, customFeedMmMin: undefined })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Flutes
              <select value={inp.flutes} onChange={(e) => patch({ flutes: Number(e.target.value), customFeedMmMin: undefined })} style={UI.input}>
                <option value={1}>1 Flute (O-Flute)</option>
                <option value={2}>2 Flutes (Standard)</option>
                <option value={3}>3 Flutes (High-Feed / Fly)</option>
                <option value={4}>4 Flutes</option>
              </select>
            </label>
            <label style={UI.label}>
              Spindle RPM
              <input type="number" min={6000} max={28000} step={1000} value={inp.rpm} onChange={(e) => patch({ rpm: Number(e.target.value) || 18000 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              CNC Machine Rigidity
              <select value={inp.rigidity} onChange={(e) => patch({ rigidity: e.target.value as MachineRigidity, customFeedMmMin: undefined })} style={UI.input}>
                <option value="hobby">Hobby / Desktop (3018 / Trim Router)</option>
                <option value="prosumer">Prosumer (Shapeoko / Onefinity)</option>
                <option value="rigid">Rigid / Spindle (PrintNC / Avid)</option>
              </select>
            </label>
            <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
              Test Custom Feed Rate (mm/min · leave auto or dial to test chip load)
              <input
                type="number"
                min={100}
                max={15000}
                step={100}
                value={res.feedMmMin}
                onChange={(e) => patch({ customFeedMmMin: Number(e.target.value) || undefined })}
                style={UI.input}
              />
            </label>
          </div>
        </div>

        {onApplyFeedsToOps && (
          <button
            type="button"
            onClick={() => {
              onApplyFeedsToOps({
                feedMmMin: res.feedMmMin,
                plungeMmMin: res.plungeMmMin,
                rpm: inp.rpm,
                stepdownMm: res.maxPassDepthMm,
                label: `${res.material.name} (${res.feedMmMin} mm/min @ ${inp.rpm} RPM)`,
              });
              setAppliedBanner(`Applied ${res.feedMmMin} mm/min · ${inp.rpm} RPM · ${res.maxPassDepthMm} mm DOC to active toolpaths!`);
            }}
            style={{ ...UI.btnPrimary, padding: "11px 12px", fontWeight: 700, fontSize: 12.5 }}
          >
            Apply Feeds &amp; Speeds to Active Toolpaths →
          </button>
        )}
        {appliedBanner && (
          <div style={{ fontSize: 11, color: "#4ade80", background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.4)", borderRadius: 7, padding: "6px 8px" }}>
            ✓ {appliedBanner}
          </div>
        )}
      </div>

      {/* RIGHT LIVE CHIP-LOAD DASHBOARD */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#f8fafc" }}>
            {res.material.name} · Ø{inp.bitDiamMm} mm {inp.flutes}-Flute ({inp.bitStyle})
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 2 }}>
            Recommended cutter: <strong style={{ color: "#7dd3fc" }}>{res.material.recommendedBit}</strong>
          </div>
        </div>

        {/* Big CNC Readout Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid rgba(56,189,248,0.45)", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 10, color: "#7dd3fc", textTransform: "uppercase" }}>Feed Rate</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#38bdf8", marginTop: 2 }}>{res.feedMmMin}</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>mm/min ({res.feedIpm} IPM)</div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Plunge Rate</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#f8fafc", marginTop: 2 }}>{res.plungeMmMin}</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>mm/min (Ramp recommended)</div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Max Pass Depth (DOC)</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#4ade80", marginTop: 2 }}>{res.maxPassDepthMm} mm</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>Stepover: {res.stepoverPct}%</div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Actual Chip Load</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: zoneColor, marginTop: 2 }}>{res.actualChipLoadMm}</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>mm/tooth ({(res.actualChipLoadMm / 25.4).toFixed(4)}&quot;)</div>
          </div>
        </div>

        {/* Visual Chip-Load Gauge (Rubbing vs Sweet Spot vs Overload) */}
        <div style={{ background: "#0c1018", border: "1px solid var(--hc-border-strong, #1e293b)", borderRadius: 10, padding: "14px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#cbd5e1", letterSpacing: 0.5 }}>CHIP-LOAD HEALTH GAUGE</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: zoneColor }}>{res.zoneLabel}</span>
          </div>
          <div style={{ position: "relative", height: 22, borderRadius: 999, overflow: "hidden", background: "#1e293b", display: "flex" }}>
            <div style={{ width: `${minZonePct}%`, background: "rgba(245, 158, 11, 0.55)" }} title="Rubbing / Burning Zone" />
            <div style={{ width: `${Math.max(5, maxZonePct - minZonePct)}%`, background: "rgba(34, 197, 94, 0.65)" }} title="Sweet Spot" />
            <div style={{ flex: 1, background: "rgba(239, 68, 68, 0.55)" }} title="Overload / Chatter Zone" />
            <div
              style={{
                position: "absolute",
                left: `${needlePct}%`,
                top: -2,
                bottom: -2,
                width: 4,
                marginLeft: -2,
                background: "#fff",
                boxShadow: "0 0 8px #fff",
                borderRadius: 2,
              }}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#94a3b8", marginTop: 6 }}>
            <span>0.00 mm (Dust / Burn)</span>
            <span>Safe Window: {res.minSafeChipLoadMm} – {res.maxSafeChipLoadMm} mm/tooth</span>
            <span>Surface Speed: {res.surfaceSpeedMMin} m/min ({res.surfaceSpeedSfm} SFM)</span>
          </div>
        </div>

        {/* Safety Warnings if any */}
        {res.warnings.length > 0 && (
          <div style={{ background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.45)", borderRadius: 8, padding: "8px 12px" }}>
            {res.warnings.map((w, i) => (
              <div key={i} style={{ fontSize: 11.5, color: "#fcd34d", lineHeight: 1.45 }}>
                ⚠ {w}
              </div>
            ))}
          </div>
        )}

        {/* Workshop Tip */}
        <div style={{ background: "rgba(56, 189, 248, 0.08)", border: "1px solid var(--hc-border-strong, #1e3a5f)", borderRadius: 8, padding: "10px 12px" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 4 }}>WORKSHOP MACHINING TIP</div>
          <div style={{ fontSize: 12, color: "#e2e8f0", lineHeight: 1.5 }}>{res.material.shopTip}</div>
        </div>

        {/* Quick Multi-Material Reference Cheat Sheet */}
        <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 8, padding: "10px 12px" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#93c5fd", marginBottom: 6 }}>
            QUICK CHEAT SHEET — Ø{inp.bitDiamMm} mm ({inp.flutes}F @ {inp.rpm.toLocaleString()} RPM · {inp.rigidity})
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #30363d", color: "#94a3b8", textAlign: "left", fontSize: 10 }}>
                <th style={{ padding: "4px 6px" }}>MATERIAL</th>
                <th style={{ padding: "4px 6px" }}>FEED (mm/min)</th>
                <th style={{ padding: "4px 6px" }}>PLUNGE</th>
                <th style={{ padding: "4px 6px" }}>MAX DOC</th>
                <th style={{ padding: "4px 6px" }}>CHIP LOAD</th>
              </tr>
            </thead>
            <tbody>
              {WOOD_MATERIALS.map((m) => {
                const row = computeFeedsAndSpeeds({ ...inp, materialId: m.id, customFeedMmMin: undefined });
                const isCur = m.id === inp.materialId;
                return (
                  <tr
                    key={m.id}
                    onClick={() => patch({ materialId: m.id, customFeedMmMin: undefined })}
                    style={{
                      cursor: "pointer",
                      background: isCur ? "rgba(56,189,248,0.14)" : "transparent",
                      borderBottom: "1px solid rgba(51,65,85,0.35)",
                    }}
                  >
                    <td style={{ padding: "5px 6px", fontWeight: isCur ? 700 : 500, color: isCur ? "#f8fafc" : "#cbd5e1" }}>{m.name}</td>
                    <td style={{ padding: "5px 6px", color: "#38bdf8", fontWeight: 700 }}>{row.feedMmMin}</td>
                    <td style={{ padding: "5px 6px", color: "#cbd5e1" }}>{row.plungeMmMin}</td>
                    <td style={{ padding: "5px 6px", color: "#4ade80" }}>{row.maxPassDepthMm} mm</td>
                    <td style={{ padding: "5px 6px", color: "#94a3b8" }}>{row.targetChipLoadMm} mm/t</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
