import React, { useEffect, useMemo, useRef, useState } from "react";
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
import { usePersistedWoodworkingState } from "./woodworkingStorage";
import { WoodworkingSendPayload } from "./woodworkingTypes";

interface InlayStudioPageProps {
  vectorShapes: VectorShape[];
  incomingSketchesSeq?: number;
  onImportShapes: (shapes: VectorShape[]) => void;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

export const InlayStudioPage: React.FC<InlayStudioPageProps> = ({
  vectorShapes,
  incomingSketchesSeq = 0,
  onImportShapes,
  onSendPayload,
}) => {
  const [cfg, setCfg] = usePersistedWoodworkingState<InlayConfig>("inlay.cfg", () => ({
    ...DEFAULT_INLAY_CONFIG,
    ...(incomingSketchesSeq > 0 ? { artSource: "sketches" as const } : {}),
  }));
  const lastSeqRef = useRef<number>(0);
  useEffect(() => {
    if (incomingSketchesSeq > 0 && incomingSketchesSeq !== lastSeqRef.current) {
      lastSeqRef.current = incomingSketchesSeq;
      setCfg((c) => ({ ...c, artSource: "sketches" }));
    }
  }, [incomingSketchesSeq]);
  const [previewTab, setPreviewTab] = usePersistedWoodworkingState<"assembled" | "male">("inlay.previewTab", "assembled");
  // Interactive dry-fit cutaway slider: 0 = fully seated, 1 = lifted above pocket to inspect taper
  const [cutawayLift, setCutawayLift] = useState(0);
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

  // Compute artwork bounds & SVG paths
  const artPreview = useMemo(() => {
    const polys = artwork.map((s) => shapeToPolylineMm(s)).filter((p) => p.length >= 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of artwork) {
      if (s.kind === "text") {
        minX = Math.min(minX, s.xMm - s.widthMm * 0.5);
        maxX = Math.max(maxX, s.xMm + s.widthMm * 0.5);
        minY = Math.min(minY, s.yMm - s.heightMm * 0.5);
        maxY = Math.max(maxY, s.yMm + s.heightMm * 0.5);
      }
    }
    for (const poly of polys) {
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (!Number.isFinite(minX)) {
      minX = -55; maxX = 55; minY = -22; maxY = 22;
    }
    const artW = Math.max(24, maxX - minX);
    const artH = Math.max(18, maxY - minY);
    const padX = Math.max(24, artW * 0.28);
    const padY = Math.max(20, artH * 0.48);
    return {
      polys,
      artW: Number(artW.toFixed(1)),
      artH: Number(artH.toFixed(1)),
      boardMinX: minX - padX,
      boardMinY: minY - padY,
      boardW: artW + padX * 2,
      boardH: artH + padY * 2,
      minX: minX - padX - 10,
      minY: minY - padY - 12,
      w: artW + padX * 2 + 20,
      h: artH + padY * 2 + 26,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
    };
  }, [artwork]);

  // Precision Engineering Cross-Section Diagram (640 x 215 viewBox — zero text overlap!)
  const crossSec = useMemo(() => {
    const cx = 320;
    const topY = 92;
    const maxD = Math.max(cfg.pocketDepthMm, cfg.plugStartDepthMm + cfg.plugFlatDepthMm, 5);
    const scale = Math.min(14, 72 / maxD); // auto-fit cleanly even for deep 10mm inlays!
    const pocketD = cfg.pocketDepthMm * scale;
    const plugStartD = cfg.plugStartDepthMm * scale;
    const plugFlatD = cfg.plugFlatDepthMm * scale;
    const halfAngleRad = ((cfg.vBitAngleDeg * 0.5) * Math.PI) / 180;
    const tanHalf = Math.tan(halfAngleRad);
    const baseTopHalf = 92;

    const fLTop = cx - baseTopHalf;
    const fRTop = cx + baseTopHalf;
    const fLBot = cx - Math.max(18, baseTopHalf - pocketD * tanHalf);
    const fRBot = cx + Math.max(18, baseTopHalf - pocketD * tanHalf);
    const fBotY = topY + pocketD;

    const liftPx = cutawayLift * 36;
    const pTopY = topY - plugFlatD - liftPx;
    const pBotY = topY + plugStartD - liftPx;
    const pLTop = cx - (baseTopHalf + plugFlatD * tanHalf);
    const pRTop = cx + (baseTopHalf + plugFlatD * tanHalf);
    const pLBot = cx - Math.max(14, baseTopHalf - plugStartD * tanHalf);
    const pRBot = cx + Math.max(14, baseTopHalf - plugStartD * tanHalf);

    // V-bit silhouette resting along left pocket wall
    const bitTipX = fLBot;
    const bitTipY = fBotY;
    const bitH = 54;
    const bitHalfW = bitH * tanHalf;

    return {
      cx, topY, fBotY, fLTop, fRTop, fLBot, fRBot,
      pTopY, pBotY, pLTop, pRTop, pLBot, pRBot,
      liftPx, bitTipX, bitTipY, bitH, bitHalfW,
    };
  }, [cfg.pocketDepthMm, cfg.plugStartDepthMm, cfg.plugFlatDepthMm, cfg.vBitAngleDeg, cutawayLift]);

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

  return (
    <div style={{ display: "grid", gridTemplateColumns: "345px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT CONTROLS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        {/* Inlay Method */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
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
                    border: active ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                    background: active ? "rgba(56, 189, 248, 0.14)" : "var(--hc-subpanel-bg, #11161f)",
                    color: active ? "#fff" : "var(--hc-muted, #cbd5e1)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700 }}>{title}</div>
                  <div style={{ fontSize: 9.5, color: "var(--hc-muted, #94a3b8)", marginTop: 2 }}>{sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Artwork Source */}
        <div style={UI.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6 }}>ARTWORK SOURCE</span>
            <label style={{ fontSize: 10.5, color: "var(--hc-accent-secondary, #38bdf8)", cursor: "pointer", fontWeight: 700 }}>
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
                    fontWeight: 700,
                    border: cfg.artSource === src ? "1px solid var(--hc-accent-secondary, #38bdf8)" : "1px solid var(--hc-border-strong, #30363d)",
                    background: cfg.artSource === src ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #11161f)",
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
              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6 }}>V-CARVE DEPTH CALCULATOR</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button type="button" onClick={() => apply321Preset(4.5)} style={{ fontSize: 9.5, padding: "2px 6px", borderRadius: 4, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #161b22)", color: "#38bdf8", cursor: "pointer" }}>
                  3:2:1 (4.5mm)
                </button>
                <button type="button" onClick={() => apply321Preset(5.08)} style={{ fontSize: 9.5, padding: "2px 6px", borderRadius: 4, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #161b22)", color: "#38bdf8", cursor: "pointer" }}>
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
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--hc-text, #cbd5e1)", marginTop: 8 }}>
              <input type="checkbox" checked={cfg.useClearingBit} onChange={(e) => patch({ useClearingBit: e.target.checked })} />
              Add 1/8&quot; Flat Endmill Clearing Pass (faster centers)
            </label>

            {/* Fit Troubleshooter */}
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--hc-border, #21262d)" }}>
              <div style={{ fontSize: 10, color: "var(--hc-muted, #94a3b8)", fontWeight: 700, marginBottom: 5 }}>TEST-FIT TROUBLESHOOTER</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      plugStartDepthMm: Number(Math.min(cfg.pocketDepthMm - 0.5, cfg.plugStartDepthMm + 0.25).toFixed(2)),
                      plugFlatDepthMm: Number(Math.max(0.8, cfg.plugFlatDepthMm - 0.25).toFixed(2)),
                    })
                  }
                  style={{ padding: "5px 6px", fontSize: 10.5, fontWeight: 600, borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #161b22)", color: "#fbbf24", cursor: "pointer" }}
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
                  style={{ padding: "5px 6px", fontSize: 10.5, fontWeight: 600, borderRadius: 6, border: "1px solid var(--hc-border-strong, #30363d)", background: "var(--hc-subpanel-bg, #161b22)", color: "#38bdf8", cursor: "pointer" }}
                >
                  Too Loose / Sinks Deep
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div style={UI.panel}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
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
            <div style={{ fontSize: 10.5, color: "var(--hc-muted, #94a3b8)", marginTop: 6 }}>
              Auto-rounds sharp corners to <strong style={{ color: "#38bdf8" }}>R ≥ {(cfg.straightBitDiamMm * 0.5 + 0.15).toFixed(2)} mm</strong> so plug drops directly into pocket.
            </div>
          </div>
        )}

        {/* Wood Species Contrast */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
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
      <div style={{ display: "grid", gridTemplateRows: cfg.method === "vcarve" ? "1.08fr 0.92fr" : "1fr", gap: 12, minHeight: 0 }}>
        {/* TOP: Realistic Dual-Wood Artwork Preview */}
        <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--hc-text, #f8fafc)" }}>
                {previewTab === "assembled"
                  ? `Assembled Look · ${plugWood.name} inlaid in ${baseWood.name}`
                  : `Male Plug Cut Sheet · Horizontally Mirrored (Cut Face-Up, Flip to Glue)`}
              </div>
              <div style={{ fontSize: 11, color: "var(--hc-muted, #94a3b8)" }}>
                Artwork: <strong style={{ color: "#f8fafc" }}>{artPreview.artW} × {artPreview.artH} mm</strong> ·{" "}
                {cfg.method === "vcarve"
                  ? `${cfg.vBitAngleDeg}° V-Bit · Pocket ${cfg.pocketDepthMm} mm · Glue Gap ${metrics.bottomGlueGapMm} mm`
                  : `${cfg.straightBitDiamMm} mm Flat Bit · Depth ${cfg.straightDepthMm} mm · Fit -${cfg.radialClearanceMm} mm`}
              </div>
            </div>
            <div style={{ display: "flex", background: "var(--hc-bg, #0d1117)", padding: 3, borderRadius: 8, border: "1px solid var(--hc-border-strong, #30363d)" }}>
              <button type="button" onClick={() => setPreviewTab("assembled")} style={segBtn(previewTab === "assembled")}>
                Assembled Look
              </button>
              <button type="button" onClick={() => setPreviewTab("male")} style={segBtn(previewTab === "male")}>
                Mirrored Male Plug
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 190, background: "#0c1018", borderRadius: 10, border: "1px solid var(--hc-border-strong, #1e293b)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}>
            <svg
              viewBox={`${artPreview.minX} ${artPreview.minY} ${artPreview.w} ${artPreview.h}`}
              style={{ width: "100%", height: "100%" }}
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                {/* Organic Wood-Grain Pattern for Base Board */}
                <pattern id="inlayBaseWood" width="120" height="22" patternUnits="userSpaceOnUse">
                  <rect width="120" height="22" fill={baseWood.fillHex} />
                  <path d="M0 5 Q30 2 60 5 T120 5" stroke={baseWood.grainHex} strokeWidth="1.4" fill="none" opacity="0.55" />
                  <path d="M0 12 Q35 15 70 12 T120 12" stroke={baseWood.grainHex} strokeWidth="1.1" fill="none" opacity="0.45" />
                  <path d="M0 18 Q25 16 55 19 T120 18" stroke="#ffffff" strokeWidth="0.6" fill="none" opacity="0.08" />
                </pattern>
                {/* Organic Wood-Grain Pattern for Inlay Plug */}
                <pattern id="inlayPlugWood" width="110" height="18" patternUnits="userSpaceOnUse">
                  <rect width="110" height="18" fill={plugWood.fillHex} />
                  <path d="M0 4 Q28 6 55 4 T110 4" stroke={plugWood.grainHex} strokeWidth="1.2" fill="none" opacity="0.5" />
                  <path d="M0 11 Q32 9 65 12 T110 11" stroke={plugWood.grainHex} strokeWidth="1.0" fill="none" opacity="0.4" />
                  <path d="M0 15 Q20 14 55 16 T110 15" stroke="#ffffff" strokeWidth="0.5" fill="none" opacity="0.1" />
                </pattern>
                <filter id="inlayShadow" x="-10%" y="-10%" width="120%" height="120%">
                  <feDropShadow dx="0" dy="0.8" stdDeviation="0.9" floodColor="#000000" floodOpacity="0.55" />
                </filter>
              </defs>

              {/* Soft Board Drop Shadow */}
              <rect
                x={artPreview.boardMinX + 2}
                y={artPreview.boardMinY + 2.5}
                width={artPreview.boardW}
                height={artPreview.boardH}
                rx={5}
                fill="rgba(0,0,0,0.48)"
              />

              {/* Wood Slab */}
              <rect
                x={artPreview.boardMinX}
                y={artPreview.boardMinY}
                width={artPreview.boardW}
                height={artPreview.boardH}
                rx={4}
                fill={previewTab === "assembled" ? "url(#inlayBaseWood)" : "url(#inlayPlugWood)"}
                stroke={previewTab === "assembled" ? baseWood.grainHex : "#38bdf8"}
                strokeWidth={1.3}
              />

              {/* For Male Plug View: show Waste Clearing Zone, Cutout Frame & Holding Tabs! */}
              {previewTab === "male" && (
                <g>
                  <rect
                    x={artPreview.boardMinX + 6}
                    y={artPreview.boardMinY + 6}
                    width={artPreview.boardW - 12}
                    height={artPreview.boardH - 12}
                    rx={3}
                    fill="rgba(15, 23, 42, 0.42)"
                    stroke="#38bdf8"
                    strokeDasharray="4 2.5"
                    strokeWidth={1.1}
                  />
                  {/* 4 Holding Tabs on Outer Cutout Frame */}
                  <rect x={artPreview.cx - 5} y={artPreview.boardMinY + 4.5} width={10} height={3} rx={1} fill="#f59e0b" />
                  <rect x={artPreview.cx - 5} y={artPreview.boardMinY + artPreview.boardH - 7.5} width={10} height={3} rx={1} fill="#f59e0b" />
                  <rect x={artPreview.boardMinX + 4.5} y={artPreview.cy - 5} width={3} height={10} rx={1} fill="#f59e0b" />
                  <rect x={artPreview.boardMinX + artPreview.boardW - 7.5} y={artPreview.cy - 5} width={3} height={10} rx={1} fill="#f59e0b" />
                </g>
              )}

              {/* For Bowtie Assembled Look: show realistic slab crack stabilized by the key! */}
              {previewTab === "assembled" && cfg.method === "bowtie" && (
                <path
                  d={`M ${artPreview.cx - 2} ${artPreview.boardMinY} L ${artPreview.cx + 3} ${artPreview.cy - 18} L ${artPreview.cx - 1} ${artPreview.cy} L ${artPreview.cx + 2} ${artPreview.cy + 16} L ${artPreview.cx - 3} ${artPreview.boardMinY + artPreview.boardH}`}
                  fill="none"
                  stroke="#120a05"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  opacity={0.85}
                />
              )}

              {/* Artwork (Crisp Serif Carved Text OR Vector Polylines) */}
              {artwork.some((a) => a.kind === "text") ? (
                <g
                  filter="url(#inlayShadow)"
                  transform={previewTab === "male" ? `translate(${artPreview.cx * 2}, 0) scale(-1, 1)` : undefined}
                >
                  {artwork.map((a) =>
                    a.kind === "text" ? (
                      <text
                        key={a.id}
                        x={a.xMm}
                        y={-a.yMm}
                        fill="url(#inlayPlugWood)"
                        stroke={previewTab === "assembled" ? baseWood.grainHex : "#fbbf24"}
                        strokeWidth={previewTab === "assembled" ? 0.7 : 0.9}
                        fontSize={Math.max(12, a.heightMm * 0.95)}
                        fontWeight={900}
                        fontFamily="Georgia, 'Times New Roman', serif"
                        letterSpacing="1.8"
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
                  filter="url(#inlayShadow)"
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
                        fill={isClosed ? "url(#inlayPlugWood)" : "none"}
                        stroke={previewTab === "assembled" ? baseWood.grainHex : "#fbbf24"}
                        strokeWidth={isClosed ? 0.9 : 2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}
                </g>
              )}

              {/* Clean Dimension Footer Below Board */}
              <text
                x={artPreview.cx}
                y={artPreview.boardMinY + artPreview.boardH + 10}
                fill="#94a3b8"
                fontSize={Math.max(4.5, artPreview.w * 0.025)}
                fontWeight={600}
                textAnchor="middle"
              >
                {previewTab === "male"
                  ? `Mirrored Plug Blank · Cyan = Outer Cutout · Orange = Holding Tabs`
                  : `Artwork Span: ${artPreview.artW} × ${artPreview.artH} mm`}
              </text>
            </svg>
          </div>
        </div>

        {/* BOTTOM: Precision Engineering V-Carve Cross-Section Cutaway (Zero Text Overlap!) */}
        {cfg.method === "vcarve" && (
          <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--hc-text, #f8fafc)" }}>
                Engineering Cross-Section · {cfg.vBitAngleDeg}° V-Bit Tapered Wedge
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, color: "var(--hc-muted, #94a3b8)" }}>
                  <span>Dry-Fit Lift:</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={cutawayLift}
                    onChange={(e) => setCutawayLift(Number(e.target.value))}
                    style={{ width: 80, accentColor: "#38bdf8" }}
                  />
                </label>
                <span
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: metrics.bottomGlueGapMm >= 0.5 ? "rgba(34,197,94,0.16)" : "rgba(239,68,68,0.18)",
                    color: metrics.bottomGlueGapMm >= 0.5 ? "#4ade80" : "#f87171",
                    fontWeight: 700,
                  }}
                >
                  Glue Gap: {metrics.bottomGlueGapMm} mm · Tip Comp: +{metrics.tipFlatCompMm} mm
                </span>
              </div>
            </div>

            {metrics.warnings.length > 0 && (
              <div style={{ background: "rgba(239, 68, 68, 0.14)", border: "1px solid #ef4444", borderRadius: 6, padding: "5px 9px", fontSize: 10.5, color: "#fecaca" }}>
                {metrics.warnings.map((w, i) => (
                  <div key={i}>⚠ {w}</div>
                ))}
              </div>
            )}

            <div style={{ flex: 1, minHeight: 165, background: "#0c1018", borderRadius: 10, border: "1px solid var(--hc-border-strong, #1e293b)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              <svg viewBox="0 0 640 215" style={{ width: "100%", height: "100%", maxHeight: 230 }}>
                {/* Subtle Engineering Grid Background */}
                <defs>
                  <pattern id="cutawayGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M20 0 L0 0 0 20" fill="none" stroke="#1e293b" strokeWidth="0.6" />
                  </pattern>
                </defs>
                <rect width="640" height="215" fill="url(#cutawayGrid)" />

                {/* Flush-Trim Reference Plane (Z = 0) */}
                <line x1="16" y1={crossSec.topY} x2="624" y2={crossSec.topY} stroke="#22c55e" strokeWidth="1.2" strokeDasharray="6 4" />
                <text x="20" y={crossSec.topY - 6} fill="#4ade80" fontSize="10" fontWeight="700">
                  Z = 0 · Flush Trim Surface
                </text>

                {/* Female Base Board Slab (centered at x=320, width 290) */}
                <path
                  d={`M 175 ${crossSec.topY} H ${crossSec.fLTop} L ${crossSec.fLBot} ${crossSec.fBotY} H ${crossSec.fRBot} L ${crossSec.fRTop} ${crossSec.topY} H 465 V 192 H 175 Z`}
                  fill={baseWood.fillHex}
                  stroke="#94a3b8"
                  strokeWidth="1.4"
                />

                {/* Bottom Glue Gap Highlight Zone (when seated) */}
                {metrics.bottomGlueGapMm > 0 && cutawayLift < 0.15 && (
                  <polygon
                    points={`${crossSec.pLBot},${crossSec.pBotY} ${crossSec.pRBot},${crossSec.pBotY} ${crossSec.fRBot},${crossSec.fBotY} ${crossSec.fLBot},${crossSec.fBotY}`}
                    fill="rgba(56, 189, 248, 0.36)"
                    stroke="#38bdf8"
                    strokeDasharray="4 2"
                    strokeWidth="1.2"
                  />
                )}

                {/* Semi-transparent V-Bit Tool Silhouette on Left Taper */}
                <g opacity="0.32">
                  <polygon
                    points={`${crossSec.bitTipX},${crossSec.bitTipY} ${crossSec.bitTipX - crossSec.bitHalfW},${crossSec.bitTipY - crossSec.bitH} ${crossSec.bitTipX + crossSec.bitHalfW},${crossSec.bitTipY - crossSec.bitH}`}
                    fill="#94a3b8"
                    stroke="#e2e8f0"
                    strokeWidth="1"
                  />
                  <rect x={crossSec.bitTipX - 6} y={crossSec.bitTipY - crossSec.bitH - 18} width="12" height="18" fill="#64748b" />
                </g>

                {/* Male Plug Backing Plate + Tapered Wedge */}
                <path
                  d={`M 192 ${Math.max(12, crossSec.pTopY - 22)} H 448 V ${crossSec.pTopY} H ${crossSec.pRTop} L ${crossSec.pRBot} ${crossSec.pBotY} H ${crossSec.pLBot} L ${crossSec.pLTop} ${crossSec.pTopY} H 192 Z`}
                  fill={plugWood.fillHex}
                  fillOpacity="0.93"
                  stroke="#f59e0b"
                  strokeWidth="1.6"
                />
                <text
                  x={crossSec.cx}
                  y={Math.max(25, crossSec.pTopY - 7)}
                  fill="#1e293b"
                  fontSize="10.5"
                  fontWeight="800"
                  textAnchor="middle"
                >
                  MALE PLUG ({plugWood.name}) · Backing Plate
                </text>

                {/* Base Wood Label cleanly at bottom of slab */}
                <text x={crossSec.cx} y={182} fill="#e2e8f0" fontSize="10" fontWeight="600" textAnchor="middle">
                  BASE BOARD ({baseWood.name})
                </text>

                {/* Bottom Glue Gap Center Callout */}
                {metrics.bottomGlueGapMm > 0 && (
                  <text
                    x={crossSec.cx}
                    y={Math.min(168, (crossSec.pBotY + crossSec.fBotY) * 0.5 + 3.5)}
                    fill={metrics.bottomGlueGapMm >= 0.5 ? "#e0f2fe" : "#fecaca"}
                    fontSize="10"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    Glue Gap: {metrics.bottomGlueGapMm} mm
                  </text>
                )}

                {/* LEFT ENGINEERING DIMENSION: Female Pocket Depth */}
                <g stroke="#38bdf8" strokeWidth="1.2">
                  <line x1="156" y1={crossSec.topY} x2="156" y2={crossSec.fBotY} />
                  <line x1="150" y1={crossSec.topY} x2="174" y2={crossSec.topY} />
                  <line x1="150" y1={crossSec.fBotY} x2={crossSec.fLBot} y2={crossSec.fBotY} strokeDasharray="3 3" opacity="0.6" />
                  <line x1="150" y1={crossSec.fBotY} x2="162" y2={crossSec.fBotY} />
                </g>
                <text x="146" y={(crossSec.topY + crossSec.fBotY) * 0.5 + 3} fill="#7dd3fc" fontSize="10.5" fontWeight="700" textAnchor="end">
                  Pocket: {cfg.pocketDepthMm} mm
                </text>

                {/* RIGHT ENGINEERING DIMENSION 1: Proud / Plug Flat Depth */}
                <g stroke="#fbbf24" strokeWidth="1.2">
                  <line x1="486" y1={crossSec.pTopY} x2="486" y2={crossSec.topY - crossSec.liftPx} />
                  <line x1="450" y1={crossSec.pTopY} x2="492" y2={crossSec.pTopY} strokeDasharray="3 3" opacity="0.6" />
                  <line x1="480" y1={crossSec.pTopY} x2="492" y2={crossSec.pTopY} />
                  <line x1="480" y1={crossSec.topY - crossSec.liftPx} x2="492" y2={crossSec.topY - crossSec.liftPx} />
                </g>
                <text x="500" y={(crossSec.pTopY + (crossSec.topY - crossSec.liftPx)) * 0.5 + 3} fill="#fde68a" fontSize="10.5" fontWeight="700" textAnchor="start">
                  Proud (Flat): {cfg.plugFlatDepthMm} mm
                </text>

                {/* RIGHT ENGINEERING DIMENSION 2: Plug Start Depth */}
                <g stroke="#4ade80" strokeWidth="1.2">
                  <line x1="486" y1={crossSec.topY - crossSec.liftPx} x2="486" y2={crossSec.pBotY} />
                  <line x1={crossSec.pRBot} y1={crossSec.pBotY} x2="492" y2={crossSec.pBotY} strokeDasharray="3 3" opacity="0.6" />
                  <line x1="480" y1={crossSec.pBotY} x2="492" y2={crossSec.pBotY} />
                </g>
                <text x="500" y={((crossSec.topY - crossSec.liftPx) + crossSec.pBotY) * 0.5 + 4} fill="#86efac" fontSize="10.5" fontWeight="700" textAnchor="start">
                  Plug Start: {cfg.plugStartDepthMm} mm
                </text>
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
