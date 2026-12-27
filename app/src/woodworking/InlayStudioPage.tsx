import React, { useMemo, useState } from "react";
import { UI } from "../uiTheme";
import { parseDxfToVectorShapes, parseSvgToVectorShapes, shapeToPolylineMm, VectorShape } from "../vectorSketch";
import {
  buildInlaySendPayload,
  computeVCarveInlayMetrics,
  DEFAULT_INLAY_CONFIG,
  InlayConfig,
  InlayMethod,
  resolveInlayArtworkShapes,
  WOOD_SPECIES,
} from "./inlayEngine";
import { WoodworkingSendPayload } from "./woodworkingTypes";

interface InlayStudioPageProps {
  vectorShapes: VectorShape[];
  onImportShapes: (shapes: VectorShape[]) => void;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

export const InlayStudioPage: React.FC<InlayStudioPageProps> = ({
  vectorShapes,
  onImportShapes,
  onSendPayload,
}) => {
  const [cfg, setCfg] = useState<InlayConfig>(DEFAULT_INLAY_CONFIG);
  const [previewTab, setPreviewTab] = useState<"assembled" | "male">("assembled");
  const patch = (p: Partial<InlayConfig>) => setCfg((c) => ({ ...c, ...p }));

  const metrics = useMemo(() => computeVCarveInlayMetrics(cfg), [cfg]);
  const artwork = useMemo(() => resolveInlayArtworkShapes(cfg, vectorShapes), [cfg, vectorShapes]);
  const baseWood = WOOD_SPECIES.find((w) => w.id === cfg.baseWoodId) ?? WOOD_SPECIES[0];
  const plugWood = WOOD_SPECIES.find((w) => w.id === cfg.plugWoodId) ?? WOOD_SPECIES[1];

  const apply321Preset = (pocketMm: number) => {
    patch({
      pocketDepthMm: Number(pocketMm.toFixed(2)),
      plugStartDepthMm: Number(((pocketMm * 2) / 3).toFixed(2)),
      plugFlatDepthMm: Number((pocketMm / 3).toFixed(2)),
    });
  };

  const handleImportArtFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const txt = await file.text();
    const isDxf = file.name.toLowerCase().endsWith(".dxf");
    const parsed = isDxf ? parseDxfToVectorShapes(txt, 220, 160) : parseSvgToVectorShapes(txt, 220, 160);
    if (parsed.length > 0) {
      onImportShapes(parsed);
      patch({ artSource: "sketches" });
    }
    e.target.value = "";
  };

  // Compute artwork SVG polylines for wood-contrast preview
  const artPreview = useMemo(() => {
    const polys = artwork.map((s) => shapeToPolylineMm(s)).filter((p) => p.length >= 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const poly of polys) {
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (!Number.isFinite(minX)) {
      minX = -50; maxX = 50; minY = -25; maxY = 25;
    }
    const pad = Math.max(18, (maxX - minX) * 0.22);
    return {
      polys,
      minX: minX - pad,
      minY: minY - pad,
      w: Math.max(60, maxX - minX + pad * 2),
      h: Math.max(40, maxY - minY + pad * 2),
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
    };
  }, [artwork]);

  // Cross-Section Diagram scaling (for V-Carve Inlay cutaway!)
  const crossSec = useMemo(() => {
    const scale = 14; // px per mm
    const topY = 58;
    const pocketD = cfg.pocketDepthMm * scale;
    const plugStartD = cfg.plugStartDepthMm * scale;
    const plugFlatD = cfg.plugFlatDepthMm * scale;
    const halfAngleRad = ((cfg.vBitAngleDeg * 0.5) * Math.PI) / 180;
    const taperDx = pocketD * Math.tan(halfAngleRad);
    const plugTaperDx = (plugStartD + plugFlatD) * Math.tan(halfAngleRad);
    const baseTopHalf = 68;
    const cx = 180;
    // Female pocket trapezoid
    const fLTop = cx - baseTopHalf;
    const fRTop = cx + baseTopHalf;
    const fLBot = cx - Math.max(10, baseTopHalf - taperDx);
    const fRBot = cx + Math.max(10, baseTopHalf - taperDx);
    const fBotY = topY + pocketD;

    // Male plug seated inside pocket (wedges right at topY, extends down by plugStartD, sticks proud above by plugFlatD!)
    const pTopY = topY - plugFlatD;
    const pBotY = topY + plugStartD;
    const pLTop = cx - (baseTopHalf + plugFlatD * Math.tan(halfAngleRad));
    const pRTop = cx + (baseTopHalf + plugFlatD * Math.tan(halfAngleRad));
    const pLBot = cx - Math.max(8, baseTopHalf - plugStartD * Math.tan(halfAngleRad));
    const pRBot = cx + Math.max(8, baseTopHalf - plugStartD * Math.tan(halfAngleRad));

    return { topY, fBotY, fLTop, fRTop, fLBot, fRBot, pTopY, pBotY, pLTop, pRTop, pLBot, pRBot, cx, plugTaperDx };
  }, [cfg.pocketDepthMm, cfg.plugStartDepthMm, cfg.plugFlatDepthMm, cfg.vBitAngleDeg]);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        {/* Inlay Method */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            INLAY METHOD
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
            {(
              [
                ["vcarve", "V-Carve", "Tapered wedge"],
                ["straight", "Straight Bit", "2D Flat pocket"],
                ["bowtie", "Bowtie Key", "Slab butterfly"],
              ] as [InlayMethod, string, string][]
            ).map(([id, title, sub]) => {
              const active = cfg.method === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => patch({ method: id, artSource: id === "bowtie" ? "bowtie" : cfg.artSource === "bowtie" ? "text" : cfg.artSource })}
                  style={{
                    padding: "7px 6px",
                    borderRadius: 7,
                    border: active ? "1px solid #38bdf8" : "1px solid #30363d",
                    background: active ? "rgba(37, 99, 235, 0.25)" : "#161b22",
                    color: active ? "#fff" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700 }}>{title}</div>
                  <div style={{ fontSize: 9.5, color: "#94a3b8", marginTop: 2 }}>{sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Artwork Source */}
        <div style={UI.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6 }}>ARTWORK SOURCE</span>
            <label style={{ fontSize: 10.5, color: "#38bdf8", cursor: "pointer", fontWeight: 600 }}>
              + Import SVG / DXF
              <input type="file" accept=".svg,.dxf" onChange={handleImportArtFile} style={{ display: "none" }} />
            </label>
          </div>
          {cfg.method !== "bowtie" && (
            <div style={{ display: "flex", gap: 5, marginBottom: 8 }}>
              {(
                [
                  ["text", "Text"],
                  ["star", "Star"],
                  ["sketches", `Sketches (${vectorShapes.filter((s) => s.visible && !s.construction).length})`],
                ] as const
              ).map(([src, lbl]) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => patch({ artSource: src })}
                  style={{
                    flex: 1,
                    padding: "5px 6px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    border: cfg.artSource === src ? "1px solid #38bdf8" : "1px solid #30363d",
                    background: cfg.artSource === src ? "#1e3a8a" : "#161b22",
                    color: "#f8fafc",
                    cursor: "pointer",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {cfg.method !== "bowtie" && cfg.artSource === "text" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 82px", gap: 8 }}>
              <label style={UI.label}>
                Inlay Text
                <input type="text" value={cfg.inlayText} onChange={(e) => patch({ inlayText: e.target.value })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Height (mm)
                <input type="number" min={10} max={180} value={cfg.inlayTextHeightMm} onChange={(e) => patch({ inlayTextHeightMm: Number(e.target.value) || 30 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.method !== "bowtie" && cfg.artSource === "star" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Points
                <input type="number" min={4} max={12} value={cfg.starPoints} onChange={(e) => patch({ starPoints: Number(e.target.value) || 5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Outer Ø (mm)
                <input type="number" min={20} max={300} value={cfg.starOuterDiamMm} onChange={(e) => patch({ starOuterDiamMm: Number(e.target.value) || 70 })} style={UI.input} />
              </label>
            </div>
          )}

          {cfg.method === "bowtie" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Key Length (mm)
                <input type="number" min={25} max={220} value={cfg.bowtieLengthMm} onChange={(e) => patch({ bowtieLengthMm: Number(e.target.value) || 75 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                End Width (mm)
                <input type="number" min={14} max={120} value={cfg.bowtieEndWidthMm} onChange={(e) => patch({ bowtieEndWidthMm: Number(e.target.value) || 36 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Waist Width (mm)
                <input type="number" min={8} max={90} value={cfg.bowtieWaistWidthMm} onChange={(e) => patch({ bowtieWaistWidthMm: Number(e.target.value) || 18 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plug Batch Qty
                <input type="number" min={1} max={12} value={cfg.bowtieBatchCount} onChange={(e) => patch({ bowtieBatchCount: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
            </div>
          )}
        </div>

        {/* Depth & Fit Calculator */}
        {cfg.method === "vcarve" ? (
          <div style={UI.panel}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6 }}>V-CARVE DEPTH CALCULATOR</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button type="button" onClick={() => apply321Preset(4.5)} style={{ fontSize: 9.5, padding: "2px 6px", borderRadius: 4, border: "1px solid #30363d", background: "#161b22", color: "#38bdf8", cursor: "pointer" }}>
                  3:2:1 (4.5mm)
                </button>
                <button type="button" onClick={() => apply321Preset(5.08)} style={{ fontSize: 9.5, padding: "2px 6px", borderRadius: 4, border: "1px solid #30363d", background: "#161b22", color: "#38bdf8", cursor: "pointer" }}>
                  0.20&quot; Board
                </button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                V-Bit Angle
                <select value={cfg.vBitAngleDeg} onChange={(e) => patch({ vBitAngleDeg: Number(e.target.value) as 30 | 60 | 90 })} style={UI.input}>
                  <option value={30}>30° (Fine Detail)</option>
                  <option value={60}>60° (All-Purpose)</option>
                  <option value={90}>90° (Bold Graphics)</option>
                </select>
              </label>
              <label style={UI.label}>
                V-Bit Flat Tip (mm)
                <input type="number" min={0} max={1.0} step={0.05} value={cfg.vBitTipFlatMm} onChange={(e) => patch({ vBitTipFlatMm: Number(e.target.value) || 0 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Female Pocket Depth (mm)
                <input type="number" min={1.5} max={12} step={0.1} value={cfg.pocketDepthMm} onChange={(e) => patch({ pocketDepthMm: Number(e.target.value) || 5 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plug Start Depth (mm)
                <input type="number" min={0.5} max={10} step={0.1} value={cfg.plugStartDepthMm} onChange={(e) => patch({ plugStartDepthMm: Number(e.target.value) || 3.3 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plug Flat Depth (mm)
                <input type="number" min={0.5} max={6} step={0.1} value={cfg.plugFlatDepthMm} onChange={(e) => patch({ plugFlatDepthMm: Number(e.target.value) || 1.7 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plug Stock Thick (mm)
                <input type="number" min={5} max={30} step={0.5} value={cfg.plugStockThickMm} onChange={(e) => patch({ plugStockThickMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1", marginTop: 8 }}>
              <input type="checkbox" checked={cfg.useClearingBit} onChange={(e) => patch({ useClearingBit: e.target.checked })} />
              Add 1/8&quot; Flat Endmill Clearing Pass (faster centers)
            </label>

            {/* Fit Troubleshooter */}
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid #21262d" }}>
              <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700, marginBottom: 5 }}>TEST-FIT TROUBLESHOOTER</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      plugStartDepthMm: Number(Math.min(cfg.pocketDepthMm - 0.5, cfg.plugStartDepthMm + 0.25).toFixed(2)),
                      plugFlatDepthMm: Number(Math.max(0.8, cfg.plugFlatDepthMm - 0.25).toFixed(2)),
                    })
                  }
                  style={{ padding: "5px 6px", fontSize: 10.5, borderRadius: 6, border: "1px solid #30363d", background: "#161b22", color: "#fbbf24", cursor: "pointer" }}
                >
                  Too Tight / Sits High
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      plugStartDepthMm: Number(Math.max(0.5, cfg.plugStartDepthMm - 0.25).toFixed(2)),
                      plugFlatDepthMm: Number((cfg.plugFlatDepthMm + 0.25).toFixed(2)),
                    })
                  }
                  style={{ padding: "5px 6px", fontSize: 10.5, borderRadius: 6, border: "1px solid #30363d", background: "#161b22", color: "#38bdf8", cursor: "pointer" }}
                >
                  Too Loose / Sinks Deep
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div style={UI.panel}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
              STRAIGHT-BIT FIT &amp; CLEARANCE
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={UI.label}>
                Endmill Ø (mm)
                <select value={cfg.straightBitDiamMm} onChange={(e) => patch({ straightBitDiamMm: Number(e.target.value) })} style={UI.input}>
                  <option value={3.0}>3.0 mm Flat</option>
                  <option value={3.175}>1/8&quot; (3.18 mm)</option>
                  <option value={6.35}>1/4&quot; (6.35 mm)</option>
                </select>
              </label>
              <label style={UI.label}>
                Pocket Depth (mm)
                <input type="number" min={1} max={25} step={0.5} value={cfg.straightDepthMm} onChange={(e) => patch({ straightDepthMm: Number(e.target.value) || 4 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Glue Clearance (mm)
                <input type="number" min={0} max={0.5} step={0.02} value={cfg.radialClearanceMm} onChange={(e) => patch({ radialClearanceMm: Number(e.target.value) || 0 })} style={UI.input} />
              </label>
              <label style={UI.label}>
                Plug Stock Thick (mm)
                <input type="number" min={4} max={30} step={0.5} value={cfg.plugStockThickMm} onChange={(e) => patch({ plugStockThickMm: Number(e.target.value) || 12 })} style={UI.input} />
              </label>
            </div>
            <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 6 }}>
              Auto-rounds sharp corners to <strong style={{ color: "#38bdf8" }}>R ≥ {(cfg.straightBitDiamMm * 0.5 + 0.15).toFixed(2)} mm</strong> so plug drops directly into pocket.
            </div>
          </div>
        )}

        {/* Wood Species Contrast */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", letterSpacing: 0.6, marginBottom: 8 }}>
            WOOD SPECIES PREVIEW
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={UI.label}>
              Base Board
              <select value={cfg.baseWoodId} onChange={(e) => patch({ baseWoodId: e.target.value })} style={UI.input}>
                {WOOD_SPECIES.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
            <label style={UI.label}>
              Inlay Plug Wood
              <select value={cfg.plugWoodId} onChange={(e) => patch({ plugWoodId: e.target.value })} style={UI.input}>
                {WOOD_SPECIES.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Dual-Job Export Buttons */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            type="button"
            onClick={() => onSendPayload(buildInlaySendPayload(cfg, vectorShapes, "female"))}
            style={{ ...UI.btnPrimary, padding: "10px 12px", fontWeight: 700, fontSize: 12 }}
          >
            1. Send FEMALE Base Pocket to Toolpaths →
          </button>
          <button
            type="button"
            onClick={() => onSendPayload(buildInlaySendPayload(cfg, vectorShapes, "male"))}
            style={{ ...UI.btnAccentSmall, padding: "10px 12px", fontWeight: 700, fontSize: 12 }}
          >
            2. Send MALE Plug (Auto-Mirrored) to Toolpaths →
          </button>
        </div>
      </div>

      {/* RIGHT VISUAL WORKBENCH */}
      <div style={{ display: "grid", gridTemplateRows: cfg.method === "vcarve" ? "1.1fr 0.9fr" : "1fr", gap: 12, minHeight: 0 }}>
        {/* TOP: Dual-Wood Artwork Preview */}
        <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
                {previewTab === "assembled"
                  ? `Assembled Preview · ${plugWood.name} in ${baseWood.name}`
                  : `Male Plug Cut Sheet (Horizontally Mirrored · Face Down)`}
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                {cfg.method === "vcarve"
                  ? `${cfg.vBitAngleDeg}° V-Bit · Pocket ${cfg.pocketDepthMm} mm · Glue Gap ${metrics.bottomGlueGapMm} mm · Proud ${metrics.proudSurfaceGapMm} mm`
                  : `${cfg.straightBitDiamMm} mm Flat Bit · Depth ${cfg.straightDepthMm} mm · Radial Fit -${cfg.radialClearanceMm} mm`}
              </div>
            </div>
            <div style={{ display: "flex", background: "#0d1117", padding: 3, borderRadius: 7, border: "1px solid #30363d" }}>
              <button
                type="button"
                onClick={() => setPreviewTab("assembled")}
                style={{
                  padding: "4px 10px", borderRadius: 5, border: "none", fontSize: 11, fontWeight: 600, cursor: "pointer",
                  background: previewTab === "assembled" ? "#2563eb" : "transparent",
                  color: previewTab === "assembled" ? "#fff" : "#94a3b8",
                }}
              >
                Assembled Look
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab("male")}
                style={{
                  padding: "4px 10px", borderRadius: 5, border: "none", fontSize: 11, fontWeight: 600, cursor: "pointer",
                  background: previewTab === "male" ? "#2563eb" : "transparent",
                  color: previewTab === "male" ? "#fff" : "#94a3b8",
                }}
              >
                Mirrored Male Plug
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 180, background: "#0b0f17", borderRadius: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            <svg
              viewBox={`${artPreview.minX} ${artPreview.minY} ${artPreview.w} ${artPreview.h}`}
              style={{ width: "100%", height: "100%" }}
              preserveAspectRatio="xMidYMid meet"
            >
              {/* Wood Board Background */}
              <rect
                x={artPreview.minX + 4}
                y={artPreview.minY + 4}
                width={artPreview.w - 8}
                height={artPreview.h - 8}
                rx={4}
                fill={previewTab === "assembled" ? baseWood.fillHex : plugWood.fillHex}
                stroke={previewTab === "assembled" ? baseWood.grainHex : "#38bdf8"}
                strokeWidth={1.2}
                strokeDasharray={previewTab === "male" ? "4 2" : undefined}
              />
              {/* Subtle Wood Grain Lines */}
              {Array.from({ length: 10 }, (_, i) => {
                const gy = artPreview.minY + 8 + ((artPreview.h - 16) * i) / 9;
                return (
                  <line
                    key={i}
                    x1={artPreview.minX + 6}
                    y1={gy}
                    x2={artPreview.minX + artPreview.w - 6}
                    y2={gy}
                    stroke={previewTab === "assembled" ? baseWood.grainHex : plugWood.grainHex}
                    strokeWidth={0.7}
                    opacity={0.45}
                  />
                );
              })}

              {/* Artwork Polylines + Crisp Text Preview (flip Y for SVG, flip X when viewing Male Plug!) */}
              {artwork.some((a) => a.kind === "text") ? (
                <g
                  transform={
                    previewTab === "male"
                      ? `translate(${artPreview.cx * 2}, 0) scale(-1, 1)`
                      : undefined
                  }
                >
                  {artwork.map((a) =>
                    a.kind === "text" ? (
                      <text
                        key={a.id}
                        x={a.xMm}
                        y={-a.yMm}
                        fill={previewTab === "assembled" ? plugWood.fillHex : "rgba(56,189,248,0.28)"}
                        stroke={previewTab === "assembled" ? plugWood.grainHex : "#38bdf8"}
                        strokeWidth={0.8}
                        fontSize={Math.max(10, a.heightMm * 0.92)}
                        fontWeight={900}
                        fontFamily="Georgia, 'Times New Roman', serif"
                        letterSpacing="1.5"
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {a.text || cfg.inlayText}
                      </text>
                    ) : null
                  )}
                </g>
              ) : (
                <g
                  transform={
                    previewTab === "male"
                      ? `translate(${artPreview.cx * 2}, ${artPreview.cy * 2}) scale(-1, -1)`
                      : `translate(0, ${artPreview.cy * 2}) scale(1, -1)`
                  }
                >
                  {artPreview.polys.map((poly, idx) => {
                    const d = poly.map(([px, py], pi) => `${pi === 0 ? "M" : "L"}${px} ${py}`).join(" ");
                    const isClosed =
                      poly.length >= 4 &&
                      Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 1.0;
                    return (
                      <path
                        key={idx}
                        d={d}
                        fill={isClosed ? (previewTab === "assembled" ? plugWood.fillHex : "rgba(56,189,248,0.22)") : "none"}
                        stroke={previewTab === "assembled" ? plugWood.fillHex : "#38bdf8"}
                        strokeWidth={isClosed ? 0.9 : 2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* BOTTOM: Live Interactive V-Carve Cross-Section Diagram */}
        {cfg.method === "vcarve" && (
          <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc" }}>
                Live V-Carve Cross-Section Geometry (Tapered Wedge Fit)
              </span>
              <span style={{ fontSize: 11, color: metrics.bottomGlueGapMm >= 0.5 ? "#4ade80" : "#f87171", fontWeight: 700 }}>
                Glue Gap: {metrics.bottomGlueGapMm} mm · Flat-Tip Comp: +{metrics.tipFlatCompMm} mm
              </span>
            </div>

            {metrics.warnings.length > 0 && (
              <div style={{ background: "rgba(239, 68, 68, 0.14)", border: "1px solid #ef4444", borderRadius: 6, padding: "5px 8px", marginBottom: 6, fontSize: 10.5, color: "#fecaca" }}>
                {metrics.warnings.map((w, i) => (
                  <div key={i}>⚠ {w}</div>
                ))}
              </div>
            )}

            <div style={{ flex: 1, minHeight: 150, background: "#0b0f17", borderRadius: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg viewBox="0 0 360 175" style={{ width: "100%", height: "100%", maxHeight: 220 }}>
                {/* Female Base Board Slab */}
                <path
                  d={`M 25 ${crossSec.topY} H ${crossSec.fLTop} L ${crossSec.fLBot} ${crossSec.fBotY} H ${crossSec.fRBot} L ${crossSec.fRTop} ${crossSec.topY} H 335 V 158 H 25 Z`}
                  fill={baseWood.fillHex}
                  stroke="#94a3b8"
                  strokeWidth={1.2}
                />
                {/* Bottom Glue Gap Highlight */}
                {metrics.bottomGlueGapMm > 0 && (
                  <polygon
                    points={`${crossSec.pLBot},${crossSec.pBotY} ${crossSec.pRBot},${crossSec.pBotY} ${crossSec.fRBot},${crossSec.fBotY} ${crossSec.fLBot},${crossSec.fBotY}`}
                    fill="rgba(56, 189, 248, 0.35)"
                    stroke="#38bdf8"
                    strokeDasharray="3 2"
                    strokeWidth={1}
                  />
                )}
                {/* Male Plug Backing Plate + Wedged Plug */}
                <path
                  d={`M 55 ${Math.max(10, crossSec.pTopY - 18)} H 305 V ${crossSec.pTopY} H ${crossSec.pRTop} L ${crossSec.pRBot} ${crossSec.pBotY} H ${crossSec.pLBot} L ${crossSec.pLTop} ${crossSec.pTopY} H 55 Z`}
                  fill={plugWood.fillHex}
                  fillOpacity={0.9}
                  stroke="#fbbf24"
                  strokeWidth={1.4}
                />
                {/* Flush-Trim Plane Line */}
                <line x1={20} y1={crossSec.topY} x2={340} y2={crossSec.topY} stroke="#4ade80" strokeWidth={1.1} strokeDasharray="5 3" />
                <text x={338} y={crossSec.topY - 4} fill="#4ade80" fontSize={8.5} textAnchor="end">
                  Flush Trim Surface (Z=0)
                </text>

                {/* Dimension Callouts */}
                <text x={180} y={Math.max(20, crossSec.pTopY - 6)} fill="#1e293b" fontSize={9} fontWeight={700} textAnchor="middle">
                  MALE PLUG ({plugWood.name}) · Backing Plate
                </text>
                <text x={180} y={(crossSec.pBotY + crossSec.fBotY) * 0.5 + 3} fill="#e0f2fe" fontSize={8.5} fontWeight={700} textAnchor="middle">
                  Glue Gap: {metrics.bottomGlueGapMm} mm
                </text>
                <text x={32} y={crossSec.fBotY + 18} fill="#e2e8f0" fontSize={8.5}>
                  Base ({baseWood.name}) · Pocket {cfg.pocketDepthMm} mm
                </text>
                <text x={335} y={crossSec.pTopY + 10} fill="#fde68a" fontSize={8.5} textAnchor="end">
                  Proud: {cfg.plugFlatDepthMm} mm
                </text>
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
