import React, { useEffect, useMemo, useRef, useState } from "react";
import { SolidModelNode } from "../solidCsg";
import { UI } from "../uiTheme";
import { parseDxfToVectorShapes, parseSvgToVectorShapes, shapeToPolylineMm, VectorShape } from "../vectorSketch";
import {
  buildTemplateJigResult,
  DEFAULT_TEMPLATE_CONFIG,
  TemplateJigConfig,
  TemplateSourcePreset,
  TemplateToolMode,
} from "./templatesEngine";
import { usePersistedWoodworkingState } from "./woodworkingStorage";
import { WoodworkingSendPayload } from "./woodworkingTypes";

interface TemplatesJigsPageProps {
  solidModels: SolidModelNode[];
  vectorShapes: VectorShape[];
  incomingSource?: { seq: number; preset: "activeSketches" | "activeSolids" } | null;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const MODE_CARDS: Array<{ id: TemplateToolMode; title: string; subtitle: string; badge: string }> = [
  { id: "slicer3d", title: "SVG / DXF / 3D Template", subtitle: "Import SVG/DXF + bushing offset", badge: "TEMPLATE" },
  { id: "bendingForm", title: "Bent-Lamination Form", subtitle: "Male + female curved MDF cauls", badge: "CURVE" },
  { id: "cornerRadiusJig", title: "Corner Radius Jig", subtitle: "4-in-1 R10/20/30/40 template", badge: "JIG" },
  { id: "euroHingeJig", title: "35mm Euro Hinge Jig", subtitle: "22.5mm setback + screw pilots", badge: "CABINET" },
  { id: "holdDownClamps", title: "Hold-Down Clamps", subtitle: "Slotted T-track CNC clamps", badge: "SHOP" },
  { id: "circleCompass", title: "Circle Router Compass", subtitle: "Stepped radius pivot baseplate", badge: "ROUTER" },
];

export const TemplatesJigsPage: React.FC<TemplatesJigsPageProps> = ({ solidModels, vectorShapes, incomingSource, onSendPayload }) => {
  const [cfg, setCfg] = usePersistedWoodworkingState<TemplateJigConfig>("templates.cfg", () => ({
    ...DEFAULT_TEMPLATE_CONFIG,
    ...(incomingSource ? { mode: "slicer3d" as const, sourcePreset: incomingSource.preset } : {}),
  }));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastIncomingSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!incomingSource || incomingSource.seq === lastIncomingSeqRef.current) return;
    lastIncomingSeqRef.current = incomingSource.seq;
    setCfg((c) => ({ ...c, mode: "slicer3d", sourcePreset: incomingSource.preset, customScalePct: 100 }));
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [incomingSource]);

  const patch = (p: Partial<TemplateJigConfig>) => setCfg((c) => ({ ...c, ...p }));
  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  const handleImportSvgDxf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const isDxf = file.name.toLowerCase().endsWith(".dxf");
    const parsed = isDxf ? parseDxfToVectorShapes(text, 320, 220) : parseSvgToVectorShapes(text, 320, 220);
    if (parsed.length > 0) {
      patch({
        mode: "slicer3d",
        sourcePreset: "customFile",
        customFileName: file.name,
        customShapes: parsed,
        customScalePct: 100,
      });
      resetView();
    }
    e.target.value = "";
  };

  const activeSolidCount = solidModels.filter((s) => s.visible && !s.suppressed && s.boolOp !== "subtract").length;
  const activeSketchCount = vectorShapes.filter((s) => s.visible && !s.construction && (s.sketchPlane ?? "XY") === "XY").length;
  const result = useMemo(() => buildTemplateJigResult(cfg, solidModels, vectorShapes), [cfg, solidModels, vectorShapes]);

  const padX = Math.max(36, result.boundsW * 0.16);
  const padY = Math.max(34, result.boundsD * 0.18);
  const fullW = result.boundsW + padX * 2;
  const fullH = result.boundsD + padY * 2;
  const vbW = fullW / zoom;
  const vbH = fullH / zoom;
  const vbX = -fullW * 0.5 + (fullW - vbW) * 0.5 - pan.x;
  const vbY = -fullH * 0.5 + (fullH - vbH) * 0.5 - pan.y;
  const dimFont = Math.max(8, result.boundsW * 0.024);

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
      {/* LEFT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            TEMPLATE ROUTING &amp; SHOP JIGS
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {MODE_CARDS.map((m) => {
              const active = cfg.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => { patch({ mode: m.id }); resetView(); }}
                  style={{
                    textAlign: "left",
                    padding: "7px 8px",
                    borderRadius: 7,
                    border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                    background: active ? "rgba(56, 189, 248, 0.14)" : "var(--hc-subpanel-bg, #11161f)",
                    color: active ? "#f8fafc" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                    <span style={{ fontSize: 11.2, fontWeight: 700 }}>{m.title}</span>
                    <span style={{ fontSize: 8.5, padding: "1px 4px", borderRadius: 4, background: active ? "var(--hc-accent, #2563eb)" : "#1f252e", color: "#fff", fontWeight: 700 }}>
                      {m.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 9.8, color: "#94a3b8", marginTop: 2 }}>{m.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Parameter Card */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            TEMPLATE / JIG PARAMETERS
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
              MDF / Acrylic Template Thickness (mm)
              <input type="number" min={6} max={25} step={0.5} value={cfg.templateThickMm} onChange={(e) => patch({ templateThickMm: Number(e.target.value) || 12 })} style={UI.input} />
            </label>

            {cfg.mode === "slicer3d" && (
              <>
                <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".svg,.dxf"
                    onChange={handleImportSvgDxf}
                    style={{ display: "none" }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      ...UI.btnSecondary,
                      flex: 1,
                      padding: "7px 10px",
                      fontSize: 11.5,
                      fontWeight: 700,
                      borderColor: "#38bdf8",
                      color: "#7dd3fc",
                    }}
                  >
                    + Import Custom SVG / DXF Contour
                  </button>
                </div>
                {cfg.customFileName && (
                  <div style={{ gridColumn: "1 / -1", fontSize: 10.5, color: "#4ade80", background: "rgba(34, 197, 94, 0.1)", border: "1px solid rgba(34, 197, 94, 0.35)", borderRadius: 6, padding: "4px 8px" }}>
                    Loaded: <strong>{cfg.customFileName}</strong> ({cfg.customShapes.length} shape{cfg.customShapes.length === 1 ? "" : "s"})
                  </div>
                )}

                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Source Shape / 3D Model
                  <select value={cfg.sourcePreset} onChange={(e) => patch({ sourcePreset: e.target.value as TemplateSourcePreset })} style={UI.input}>
                    <option value="customFile">
                      Imported SVG / DXF File {cfg.customFileName ? `(${cfg.customFileName})` : "(Click Import Above)"}
                    </option>
                    <option value="activeSketches">Active Design 2D Sketches ({activeSketchCount} shapes)</option>
                    <option value="activeSolids">Active Design 3D Solids ({activeSolidCount} bodies)</option>
                    <option value="charcuteriePaddle">Charcuterie Serving Paddle (420×190 mm)</option>
                    <option value="guitarBody">Electric Guitar Body Silhouette (400×310 mm)</option>
                    <option value="curvedApron">Arched Table Apron Rail (420×110 mm)</option>
                    <option value="ovalTable">Super-Ellipse Table Top (460×280 mm)</option>
                  </select>
                </label>

                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Template Scale (%)
                  <input
                    type="number"
                    min={10}
                    max={500}
                    step={5}
                    value={cfg.customScalePct}
                    onChange={(e) => patch({ customScalePct: Math.max(10, Math.min(500, Number(e.target.value) || 100)) })}
                    style={UI.input}
                  />
                </label>

                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                  <input type="checkbox" checked={cfg.useGuideBushing} onChange={(e) => patch({ useGuideBushing: e.target.checked })} />
                  Brass Guide-Bushing Offset Compensation
                </label>

                {cfg.useGuideBushing && (
                  <>
                    <label style={UI.label}>
                      Guide Bushing OD (mm)
                      <select value={cfg.bushingOdMm} onChange={(e) => patch({ bushingOdMm: Number(e.target.value) })} style={UI.input}>
                        <option value={11.11}>7/16&quot; (11.11 mm)</option>
                        <option value={12.7}>1/2&quot; (12.70 mm)</option>
                        <option value={15.88}>5/8&quot; (15.88 mm)</option>
                        <option value={19.05}>3/4&quot; (19.05 mm)</option>
                      </select>
                    </label>
                    <label style={UI.label}>
                      Router Bit Ø (mm)
                      <select value={cfg.routerBitDiamMm} onChange={(e) => patch({ routerBitDiamMm: Number(e.target.value) })} style={UI.input}>
                        <option value={3.175}>1/8&quot; (3.18 mm)</option>
                        <option value={6.35}>1/4&quot; (6.35 mm)</option>
                        <option value={9.525}>3/8&quot; (9.53 mm)</option>
                        <option value={12.7}>1/2&quot; (12.70 mm)</option>
                      </select>
                    </label>
                    <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                      Routing Cut Type
                      <select value={cfg.cutSide} onChange={(e) => patch({ cutSide: e.target.value as "outside" | "inside" })} style={UI.input}>
                        <option value="outside">Outside Profile (Shrinks Template by -{Math.abs(result.bushingOffsetMm)} mm)</option>
                        <option value="inside">Inside Pocket / Mortise (Expands Template by +{Math.abs(result.bushingOffsetMm)} mm)</option>
                      </select>
                    </label>
                  </>
                )}

                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
                  <input type="checkbox" checked={cfg.includePinHoles} onChange={(e) => patch({ includePinHoles: e.target.checked })} />
                  Registration Pin Holes
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
                  <input type="checkbox" checked={cfg.engraveCenterlines} onChange={(e) => patch({ engraveCenterlines: e.target.checked })} />
                  Score Centerlines
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1", gridColumn: "1 / -1" }}>
                  <input type="checkbox" checked={cfg.engraveSpecLabel} onChange={(e) => patch({ engraveSpecLabel: e.target.checked })} />
                  Engrave Bushing &amp; Bit Spec Label on MDF
                </label>
              </>
            )}

            {cfg.mode === "bendingForm" && (
              <>
                <label style={UI.label}>
                  Target Inner R (mm)
                  <input type="number" min={80} max={800} value={cfg.bendFormRadiusMm} onChange={(e) => patch({ bendFormRadiusMm: Number(e.target.value) || 220 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Bend Arc Angle (°)
                  <input type="number" min={40} max={160} step={5} value={cfg.bendFormAngleDeg} onChange={(e) => patch({ bendFormAngleDeg: Number(e.target.value) || 90 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Lamination Stack (mm)
                  <input type="number" min={3} max={35} value={cfg.bendFormLamThickMm} onChange={(e) => patch({ bendFormLamThickMm: Number(e.target.value) || 12 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Springback Comp (%)
                  <input type="number" min={0} max={20} step={1} value={cfg.bendFormSpringbackPct} onChange={(e) => patch({ bendFormSpringbackPct: Number(e.target.value) || 0 })} style={UI.input} />
                </label>
              </>
            )}

            {cfg.mode === "cornerRadiusJig" && (
              <>
                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Jig Square Size (mm)
                  <input type="number" min={110} max={280} value={cfg.cornerJigSizeMm} onChange={(e) => patch({ cornerJigSizeMm: Number(e.target.value) || 160 })} style={UI.input} />
                </label>
                {([0, 1, 2, 3] as const).map((idx) => (
                  <label key={idx} style={UI.label}>
                    Corner {idx + 1} R (mm)
                    <input
                      type="number"
                      min={5}
                      max={80}
                      value={cfg.cornerRadiiMm[idx]}
                      onChange={(e) => {
                        const next: [number, number, number, number] = [...cfg.cornerRadiiMm] as [number, number, number, number];
                        next[idx] = Number(e.target.value) || 10;
                        patch({ cornerRadiiMm: next });
                      }}
                      style={UI.input}
                    />
                  </label>
                ))}
              </>
            )}

            {cfg.mode === "euroHingeJig" && (
              <>
                <label style={UI.label}>
                  Edge Setback (mm)
                  <input type="number" min={18} max={28} step={0.5} value={cfg.hingeEdgeOffsetMm} onChange={(e) => patch({ hingeEdgeOffsetMm: Number(e.target.value) || 22.5 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Cup Bore Ø (mm)
                  <input type="number" min={26} max={40} value={cfg.hingeCupDiamMm} onChange={(e) => patch({ hingeCupDiamMm: Number(e.target.value) || 35 })} style={UI.input} />
                </label>
              </>
            )}

            {cfg.mode === "holdDownClamps" && (
              <>
                <label style={UI.label}>
                  Quantity
                  <input type="number" min={1} max={8} value={cfg.clampCount} onChange={(e) => patch({ clampCount: Number(e.target.value) || 4 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Clamp Length (mm)
                  <input type="number" min={90} max={220} value={cfg.clampLengthMm} onChange={(e) => patch({ clampLengthMm: Number(e.target.value) || 135 })} style={UI.input} />
                </label>
                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  T-Bolt Slot Width (mm)
                  <select value={cfg.clampBoltDiamMm} onChange={(e) => patch({ clampBoltDiamMm: Number(e.target.value) })} style={UI.input}>
                    <option value={6.8}>1/4&quot;-20 / M6 Bolt (6.8 mm slot)</option>
                    <option value={8.5}>5/16&quot;-18 / M8 Bolt (8.5 mm slot)</option>
                  </select>
                </label>
              </>
            )}

            {cfg.mode === "circleCompass" && (
              <>
                <label style={UI.label}>
                  Min Radius (mm)
                  <input type="number" min={55} max={250} value={cfg.compassMinRadiusMm} onChange={(e) => patch({ compassMinRadiusMm: Number(e.target.value) || 80 })} style={UI.input} />
                </label>
                <label style={UI.label}>
                  Max Radius (mm)
                  <input type="number" min={120} max={700} value={cfg.compassMaxRadiusMm} onChange={(e) => patch({ compassMaxRadiusMm: Number(e.target.value) || 340 })} style={UI.input} />
                </label>
                <label style={{ ...UI.label, gridColumn: "1 / -1" }}>
                  Radius Hole Increment (mm)
                  <input type="number" min={8} max={50} value={cfg.compassStepMm} onChange={(e) => patch({ compassStepMm: Number(e.target.value) || 15 })} style={UI.input} />
                </label>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSendPayload(result.payload)}
          style={{ ...UI.btnPrimary, padding: "11px 12px", fontWeight: 700, fontSize: 12.5 }}
        >
          Send Template / Jig to Toolpaths →
        </button>
      </div>

      {/* RIGHT PREVIEW */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#f8fafc" }}>{result.summary}</div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
              Generates <strong style={{ color: "#38bdf8" }}>{result.payload.shapes.length}</strong> vector(s) &amp;{" "}
              <strong style={{ color: "#4ade80" }}>{result.payload.operations.length}</strong> CNC operation(s)
              {cfg.mode === "slicer3d" && cfg.useGuideBushing && (
                <> · <strong style={{ color: "#fbbf24" }}>Amber dashed = Finished Workpiece</strong> · <strong style={{ color: "#38bdf8" }}>Cyan = Compensated MDF Template</strong></>
              )}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button type="button" onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))} style={miniBtn}>+</button>
            <span style={{ fontSize: 10.5, color: "#94a3b8", minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))} style={miniBtn}>−</button>
            <button type="button" onClick={resetView} style={miniBtn}>Fit</button>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 280, background: "#0c1018", borderRadius: 10, border: "1px solid var(--hc-border-strong, #1e293b)", overflow: "hidden" }}>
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
            onPointerUp={() => { dragRef.current = null; }}
          >
            <defs>
              <pattern id="tplMdf" width="32" height="32" patternUnits="userSpaceOnUse">
                <rect width="32" height="32" fill="#4b3a29" />
                <circle cx="8" cy="10" r="0.8" fill="#5e4934" />
                <circle cx="22" cy="24" r="0.9" fill="#3a2c1f" />
              </pattern>
            </defs>

            {/* Top Overall Dimension */}
            <g>
              <line x1={-result.boundsW * 0.5} y1={-result.boundsD * 0.5 - padY * 0.35} x2={result.boundsW * 0.5} y2={-result.boundsD * 0.5 - padY * 0.35} stroke="#64748b" strokeWidth={Math.max(0.8, result.boundsW * 0.002)} />
              <text x={0} y={-result.boundsD * 0.5 - padY * 0.46} fill="#94a3b8" fontSize={dimFont} fontWeight={700} textAnchor="middle">
                {result.boundsW} mm × {result.boundsD} mm · {cfg.templateThickMm} mm MDF/Acrylic
              </text>
            </g>

            <g transform="scale(1, -1)">
              {/* Ghost Finished Workpiece Outlines (when guide-bushing offset is active!) */}
              {result.workpieceOutlines && Math.abs(result.bushingOffsetMm) > 0.05 &&
                result.workpieceOutlines.map((ring, ri) =>
                  ring.length >= 3 ? (
                    <path
                      key={`wp-${ri}`}
                      d={ring.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ") + " Z"}
                      fill={ri === 0 ? "rgba(245, 158, 11, 0.1)" : "none"}
                      stroke="#f59e0b"
                      strokeDasharray="6 4"
                      strokeWidth={Math.max(1.2, result.boundsW * 0.0032)}
                    />
                  ) : null
                )}

              {/* Generated Template / Jig Shapes */}
              {result.shapes.map((s) => {
                if (s.kind === "text") return null;
                if (s.kind === "rect") {
                  const isCut = s.role === "cutout";
                  const isSlot = s.name.includes("Slot");
                  return (
                    <rect
                      key={s.id}
                      x={s.xMm - s.widthMm * 0.5}
                      y={s.yMm - s.heightMm * 0.5}
                      width={s.widthMm}
                      height={s.heightMm}
                      rx={s.cornerRadiusMm}
                      fill={isSlot ? "#0c1018" : isCut ? "url(#tplMdf)" : "rgba(245, 158, 11, 0.35)"}
                      stroke={isCut ? "#38bdf8" : "#fbbf24"}
                      strokeWidth={Math.max(1.2, result.boundsW * 0.0032)}
                    />
                  );
                }
                if (s.kind === "circle") {
                  const isThrough = s.role === "cutout";
                  return (
                    <circle
                      key={s.id}
                      cx={s.xMm}
                      cy={s.yMm}
                      r={s.widthMm * 0.5}
                      fill={isThrough ? "#0c1018" : "rgba(244, 63, 94, 0.35)"}
                      stroke={isThrough ? "#38bdf8" : "#fb7185"}
                      strokeWidth={Math.max(1.1, result.boundsW * 0.003)}
                    />
                  );
                }
                const pts = shapeToPolylineMm(s);
                if (pts.length < 2) return null;
                const isClosed = pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5;
                const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ") + (isClosed ? " Z" : "");
                if (s.role === "vcarve") {
                  return <path key={s.id} d={d} fill="none" stroke="#f472b6" strokeDasharray="5 3" strokeWidth={Math.max(0.9, result.boundsW * 0.0022)} />;
                }
                return (
                  <path
                    key={s.id}
                    d={d}
                    fill={isClosed ? "url(#tplMdf)" : "none"}
                    stroke="#38bdf8"
                    strokeWidth={Math.max(1.3, result.boundsW * 0.0035)}
                  />
                );
              })}
            </g>

            {/* Upright Engraved Labels */}
            {result.shapes
              .filter((s) => s.kind === "text" && s.text)
              .map((s) => (
                <text
                  key={s.id}
                  x={s.xMm}
                  y={-s.yMm}
                  fill="#f472b6"
                  fontSize={Math.max(7, s.heightMm * 0.95)}
                  fontWeight={700}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {s.text}
                </text>
              ))}
          </svg>
        </div>

        {/* Shop Notes Footer */}
        <div style={{ background: "rgba(56, 189, 248, 0.08)", border: "1px solid var(--hc-border-strong, #1e3a5f)", borderRadius: 8, padding: "8px 10px" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 3 }}>TEMPLATE ROUTING &amp; JIG NOTES</div>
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
