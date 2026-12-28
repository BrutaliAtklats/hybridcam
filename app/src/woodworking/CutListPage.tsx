import React, { useEffect, useMemo, useRef, useState } from "react";
import { UI } from "../uiTheme";
import {
  buildCutListSheetPayload,
  buildPrintableShopSheetHtml,
  computeLumberBoardFeet,
  CutListItem,
  CutListSheetConfig,
  DEFAULT_CUTLIST_CONFIG,
  DEFAULT_CUTLIST_ITEMS,
  DEFAULT_LUMBER_ITEMS,
  exportCutListCsv,
  LUMBER_SPECIES_PRICES,
  LumberPartItem,
  LumberThicknessQuarter,
  optimizeCutList,
} from "./cutlistEngine";
import { usePersistedWoodworkingState } from "./woodworkingStorage";
import { WoodworkingSendPayload } from "./woodworkingTypes";

export interface ImportedCutListSeed {
  seq: number;
  sheetW: number;
  sheetD: number;
  items: Array<{ label: string; widthMm: number; depthMm: number; thicknessMm: number; qty: number }>;
}

interface CutListPageProps {
  importedSeed: ImportedCutListSeed | null;
  onSendPayload: (payload: WoodworkingSendPayload) => void;
}

const SHEET_PRESETS: Array<{ label: string; w: number; d: number; price: number }> = [
  { label: "4×8' (2440×1220)", w: 2440, d: 1220, price: 68 },
  { label: "5×5' Birch (1525×1525)", w: 1525, d: 1525, price: 58 },
  { label: "4×4' (1220×1220)", w: 1220, d: 1220, price: 38 },
  { label: "600×600 CNC", w: 600, d: 600, price: 18 },
];

function triggerTextDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CutListPage: React.FC<CutListPageProps> = ({ importedSeed, onSendPayload }) => {
  const [mode, setMode] = usePersistedWoodworkingState<"sheets" | "lumber">("cutlist.mode", "sheets");
  const [cfg, setCfg] = usePersistedWoodworkingState<CutListSheetConfig>("cutlist.cfg", DEFAULT_CUTLIST_CONFIG);
  const [items, setItems] = usePersistedWoodworkingState<CutListItem[]>("cutlist.items", DEFAULT_CUTLIST_ITEMS);
  const [lumberItems, setLumberItems] = usePersistedWoodworkingState<LumberPartItem[]>("cutlist.lumberItems", DEFAULT_LUMBER_ITEMS);
  const [lumberWastePct, setLumberWastePct] = usePersistedWoodworkingState<number>("cutlist.lumberWastePct", 25);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);
  const lastSeedSeqRef = useRef<number>(0);

  const lumberSummary = useMemo(
    () => computeLumberBoardFeet(lumberItems, lumberWastePct),
    [lumberItems, lumberWastePct]
  );

  // Sync incoming parts when user clicks "Open in Cut-List & Cost Optimizer" from Plywood Studio
  useEffect(() => {
    if (!importedSeed || importedSeed.seq === lastSeedSeqRef.current) return;
    lastSeedSeqRef.current = importedSeed.seq;
    setMode("sheets");
    setCfg((c) => ({
      ...c,
      sheetWidthMm: Math.max(300, importedSeed.sheetW),
      sheetDepthMm: Math.max(300, importedSeed.sheetD),
    }));
    setItems(
      importedSeed.items.map((it, i) => ({
        id: `imp-${importedSeed.seq}-${i}`,
        label: it.label,
        widthMm: it.widthMm,
        depthMm: it.depthMm,
        thicknessMm: it.thicknessMm,
        qty: it.qty,
        material: `Plywood ${it.thicknessMm}mm`,
        grainLocked: true,
        edgeBand: { top: false, bottom: false, left: false, right: false },
      }))
    );
    setActiveSheetIdx(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [importedSeed]);

  const patchCfg = (p: Partial<CutListSheetConfig>) => setCfg((c) => ({ ...c, ...p }));
  const updateItem = (id: string, p: Partial<CutListItem>) =>
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...p } : it)));
  const toggleEdgeBand = (id: string, side: "top" | "bottom" | "left" | "right") =>
    setItems((list) =>
      list.map((it) => (it.id === id ? { ...it, edgeBand: { ...it.edgeBand, [side]: !it.edgeBand[side] } } : it))
    );
  const addItem = () =>
    setItems((list) => [
      ...list,
      {
        id: `cl-${Date.now()}`,
        label: `Panel ${list.length + 1}`,
        widthMm: 450,
        depthMm: 300,
        thicknessMm: 18,
        qty: 1,
        material: "Baltic Birch 18mm",
        grainLocked: true,
        edgeBand: { top: false, bottom: false, left: false, right: false },
      },
    ]);
  const removeItem = (id: string) => setItems((list) => list.filter((it) => it.id !== id));

  const result = useMemo(() => optimizeCutList(items, cfg), [items, cfg]);
  const safeSheetIdx = Math.min(activeSheetIdx, Math.max(0, result.sheets.length - 1));
  const activeSheet = result.sheets[safeSheetIdx] ?? null;

  const padL = Math.max(40, cfg.sheetWidthMm * 0.055);
  const padT = Math.max(32, cfg.sheetDepthMm * 0.05);
  const padR = Math.max(24, cfg.sheetWidthMm * 0.03);
  const padB = Math.max(30, cfg.sheetDepthMm * 0.045);
  const fullW = cfg.sheetWidthMm + padL + padR;
  const fullH = cfg.sheetDepthMm + padT + padB;
  const vbW = fullW / zoom;
  const vbH = fullH / zoom;
  const vbX = -padL + (fullW - vbW) * 0.5 - pan.x;
  const vbY = -padT + (fullH - vbH) * 0.5 - pan.y;
  const fontScale = Math.max(11, cfg.sheetWidthMm * 0.014);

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

  const ebPill = (active: boolean): React.CSSProperties => ({
    padding: "1px 4px",
    borderRadius: 3,
    fontSize: 9.5,
    fontWeight: 700,
    cursor: "pointer",
    border: active ? "1px solid #f59e0b" : "1px solid var(--hc-border-strong, #30363d)",
    background: active ? "rgba(245, 158, 11, 0.25)" : "transparent",
    color: active ? "#fbbf24" : "#64748b",
  });

  const handlePrintShopSheet = () => {
    const html = buildPrintableShopSheetHtml(items, result, cfg);
    const w = window.open("", "_blank");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    } else {
      triggerTextDownload("hybridcam-shop-sheet.html", html, "text/html;charset=utf-8");
    }
  };

  const exportLumberCsv = () => {
    const lines = [
      ["Part", "Species", "Qty", "Length (mm)", "Width (mm)", "Finished Thick (mm)", "Rough Grade", "Net BF", "Gross BF", "Glue-Up Strips", "$/BF", "Est Cost ($)"].join(","),
      ...lumberSummary.rows.map((r) =>
        [
          `"${r.item.label.replace(/"/g, '""')}"`,
          `"${r.item.species}"`,
          r.item.qty,
          r.item.lengthMm,
          r.item.widthMm,
          r.item.finishedThickMm,
          r.item.roughQuarter,
          r.netBfTotal,
          r.grossBfTotal,
          r.glueUpStrips,
          r.item.pricePerBf,
          r.estCost.toFixed(2),
        ].join(",")
      ),
      "",
      `"TOTAL","","",${lumberSummary.rows.length},"","","Waste ${lumberWastePct}%",${lumberSummary.totalNetBf},${lumberSummary.totalGrossBf},"","",${lumberSummary.totalCost.toFixed(2)}`,
    ];
    triggerTextDownload("hybridcam-lumber-boardfeet.csv", "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8");
  };

  if (mode === "lumber") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%", minHeight: 0 }}>
        {/* Mode Switcher Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 4, background: "var(--hc-panel-bg, #161b22)", padding: 4, borderRadius: 8, border: "1px solid var(--hc-border-strong, #30363d)" }}>
            <button type="button" onClick={() => setMode("sheets")} style={{ ...miniBtn, background: "transparent", border: "none", color: "#94a3b8" }}>
              Sheet Goods Optimizer
            </button>
            <button type="button" onClick={() => setMode("lumber")} style={{ ...miniBtn, background: "var(--hc-accent, #2563eb)", border: "none", color: "#fff" }}>
              Solid Lumber &amp; Board-Feet (S4S)
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#cbd5e1" }}>
              Rough-to-S4S Waste Factor (%):
              <input type="number" min={0} max={60} value={lumberWastePct} onChange={(e) => setLumberWastePct(Math.max(0, Number(e.target.value) || 0))} style={{ ...UI.input, width: 64, padding: "4px 6px" }} />
            </label>
            <button
              type="button"
              onClick={() =>
                setLumberItems((list) => [
                  ...list,
                  { id: `lb-${Date.now()}`, label: `Board ${list.length + 1}`, species: "Black Walnut", lengthMm: 900, widthMm: 140, finishedThickMm: 20, roughQuarter: "4/4", qty: 2, pricePerBf: 12.5 },
                ])
              }
              style={{ ...miniBtn, background: "rgba(56,189,248,0.16)", borderColor: "#38bdf8", color: "#7dd3fc" }}
            >
              + Add Hardwood Part
            </button>
            <button type="button" onClick={exportLumberCsv} style={{ ...miniBtn, borderColor: "#f59e0b", color: "#fbbf24" }}>
              Export Lumber List CSV
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          <div style={{ ...UI.panel, padding: "8px 12px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Net Finished Lumber</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#f8fafc", marginTop: 2 }}>{lumberSummary.totalNetBf.toFixed(1)} BF</div>
          </div>
          <div style={{ ...UI.panel, padding: "8px 12px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Gross to Buy (+{lumberWastePct}% Waste)</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#4ade80", marginTop: 2 }}>{lumberSummary.totalGrossBf.toFixed(1)} BF</div>
          </div>
          <div style={{ ...UI.panel, padding: "8px 12px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Species Breakdown</div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#fbbf24", marginTop: 4 }}>
              {lumberSummary.bySpecies.map((s) => `${s.species}: ${s.grossBf.toFixed(1)} BF`).join(" · ")}
            </div>
          </div>
          <div style={{ ...UI.panel, padding: "8px 12px", borderColor: "rgba(56,189,248,0.45)" }}>
            <div style={{ fontSize: 10, color: "#7dd3fc", textTransform: "uppercase" }}>Est. Lumberyard Cost</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#38bdf8", marginTop: 2 }}>${lumberSummary.totalCost.toFixed(2)}</div>
          </div>
        </div>

        {/* Interactive Rough Lumber Table */}
        <div style={{ ...UI.panel, flex: 1, minHeight: 0, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--hc-border-strong, #30363d)", color: "#94a3b8", textAlign: "left", fontSize: 10.5 }}>
                <th style={{ padding: "6px 8px" }}>PART NAME</th>
                <th style={{ padding: "6px 8px" }}>SPECIES</th>
                <th style={{ padding: "6px 8px" }}>QTY</th>
                <th style={{ padding: "6px 8px" }}>LENGTH (mm)</th>
                <th style={{ padding: "6px 8px" }}>WIDTH (mm)</th>
                <th style={{ padding: "6px 8px" }}>ROUGH GRADE</th>
                <th style={{ padding: "6px 8px" }}>$/BF</th>
                <th style={{ padding: "6px 8px" }}>GLUE-UP</th>
                <th style={{ padding: "6px 8px" }}>GROSS BF</th>
                <th style={{ padding: "6px 8px" }}>COST</th>
                <th style={{ padding: "6px 4px" }} />
              </tr>
            </thead>
            <tbody>
              {lumberSummary.rows.map(({ item, grossBfTotal, glueUpStrips, estCost }) => (
                <tr key={item.id} style={{ borderBottom: "1px solid rgba(51,65,85,0.45)" }}>
                  <td style={{ padding: "6px 6px" }}>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, label: e.target.value } : x)))}
                      style={{ ...UI.input, padding: "4px 6px", fontSize: 11.5 }}
                    />
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <select
                      value={item.species}
                      onChange={(e) => {
                        const sp = e.target.value;
                        const defPrice = LUMBER_SPECIES_PRICES[sp] ?? item.pricePerBf;
                        setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, species: sp, pricePerBf: defPrice } : x)));
                      }}
                      style={{ ...UI.input, padding: "4px 6px", fontSize: 11 }}
                    >
                      {Object.keys(LUMBER_SPECIES_PRICES).map((sp) => (
                        <option key={sp} value={sp}>{sp}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <input type="number" min={1} max={100} value={item.qty} onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} style={{ ...UI.input, width: 52, padding: "4px 5px", textAlign: "center" }} />
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <input type="number" min={50} max={4000} value={item.lengthMm} onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, lengthMm: Number(e.target.value) || 300 } : x)))} style={{ ...UI.input, width: 74, padding: "4px 5px" }} />
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <input type="number" min={20} max={1500} value={item.widthMm} onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, widthMm: Number(e.target.value) || 100 } : x)))} style={{ ...UI.input, width: 70, padding: "4px 5px" }} />
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <select value={item.roughQuarter} onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, roughQuarter: e.target.value as LumberThicknessQuarter } : x)))} style={{ ...UI.input, width: 68, padding: "4px 5px" }}>
                      <option value="4/4">4/4 (1&quot;)</option>
                      <option value="5/4">5/4 (1.25&quot;)</option>
                      <option value="6/4">6/4 (1.5&quot;)</option>
                      <option value="8/4">8/4 (2&quot;)</option>
                    </select>
                  </td>
                  <td style={{ padding: "6px 6px" }}>
                    <input type="number" min={0} step={0.25} value={item.pricePerBf} onChange={(e) => setLumberItems((l) => l.map((x) => (x.id === item.id ? { ...x, pricePerBf: Number(e.target.value) || 0 } : x)))} style={{ ...UI.input, width: 64, padding: "4px 5px" }} />
                  </td>
                  <td style={{ padding: "6px 8px", color: glueUpStrips > 1 ? "#fbbf24" : "#94a3b8", fontSize: 11 }}>
                    {glueUpStrips > 1 ? `${glueUpStrips} strips (~${Math.round(item.widthMm / glueUpStrips)} mm)` : "1 solid"}
                  </td>
                  <td style={{ padding: "6px 8px", fontWeight: 700, color: "#4ade80" }}>{grossBfTotal.toFixed(2)} BF</td>
                  <td style={{ padding: "6px 8px", fontWeight: 700, color: "#38bdf8" }}>${estCost.toFixed(2)}</td>
                  <td style={{ padding: "6px 4px" }}>
                    <button type="button" onClick={() => setLumberItems((l) => l.filter((x) => x.id !== item.id))} style={{ background: "transparent", border: "none", color: "#f87171", cursor: "pointer", fontSize: 15, fontWeight: 700 }}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "420px 1fr", gap: 14, height: "100%", minHeight: 0 }}>
      {/* LEFT PANEL: SHEET COSTING + INTERACTIVE PART TABLE */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", paddingRight: 4 }}>
        {/* Mode Switcher */}
        <div style={{ display: "flex", gap: 4, background: "var(--hc-panel-bg, #161b22)", padding: 4, borderRadius: 8, border: "1px solid var(--hc-border-strong, #30363d)" }}>
          <button type="button" onClick={() => setMode("sheets")} style={{ ...miniBtn, flex: 1, background: "var(--hc-accent, #2563eb)", border: "none", color: "#fff" }}>
            Sheet Goods Optimizer
          </button>
          <button type="button" onClick={() => setMode("lumber")} style={{ ...miniBtn, flex: 1, background: "transparent", border: "none", color: "#94a3b8" }}>
            Solid Lumber (Board-Feet)
          </button>
        </div>

        {/* Stock Sheet & Cost Settings */}
        <div style={UI.panel}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6, marginBottom: 8 }}>
            STOCK SHEET, KERF &amp; MATERIAL COSTING
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
            {SHEET_PRESETS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => patchCfg({ sheetWidthMm: sp.w, sheetDepthMm: sp.d, sheetPrice: sp.price })}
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
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
            <label style={UI.label}>
              Sheet W (mm)
              <input type="number" min={150} max={3200} value={cfg.sheetWidthMm} onChange={(e) => patchCfg({ sheetWidthMm: Number(e.target.value) || 2440 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Sheet D (mm)
              <input type="number" min={150} max={3200} value={cfg.sheetDepthMm} onChange={(e) => patchCfg({ sheetDepthMm: Number(e.target.value) || 1220 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Saw/CNC Kerf
              <input type="number" min={0} max={20} step={0.1} value={cfg.kerfMm} onChange={(e) => patchCfg({ kerfMm: Number(e.target.value) || 0 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Sheet Price ({cfg.currency})
              <input type="number" min={0} step={1} value={cfg.sheetPrice} onChange={(e) => patchCfg({ sheetPrice: Number(e.target.value) || 0 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Edge-Band ({cfg.currency}/m)
              <input type="number" min={0} step={0.25} value={cfg.edgeBandPricePerM} onChange={(e) => patchCfg({ edgeBandPricePerM: Number(e.target.value) || 0 })} style={UI.input} />
            </label>
            <label style={UI.label}>
              Hardware ({cfg.currency})
              <input type="number" min={0} step={1} value={cfg.hardwareCost} onChange={(e) => patchCfg({ hardwareCost: Number(e.target.value) || 0 })} style={UI.input} />
            </label>
          </div>
        </div>

        {/* Editable Cut-List Parts */}
        <div style={{ ...UI.panel, flex: 1, display: "flex", flexDirection: "column", minHeight: 220 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--hc-section-title, #93c5fd)", letterSpacing: 0.6 }}>
              CUT-LIST PARTS ({result.totalParts} PCS)
            </span>
            <button type="button" onClick={addItem} style={{ ...miniBtn, background: "rgba(56,189,248,0.16)", borderColor: "#38bdf8", color: "#7dd3fc" }}>
              + Add Part
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, overflowY: "auto", maxHeight: 330, paddingRight: 2 }}>
            {items.map((it) => (
              <div
                key={it.id}
                style={{
                  background: "var(--hc-subpanel-bg, #11161f)",
                  border: "1px solid var(--hc-border-strong, #30363d)",
                  borderRadius: 7,
                  padding: "6px 8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1fr 48px 24px", gap: 5, alignItems: "center" }}>
                  <input
                    type="text"
                    value={it.label}
                    onChange={(e) => updateItem(it.id, { label: e.target.value })}
                    style={{ ...UI.input, padding: "4px 6px", fontSize: 11.5, fontWeight: 600 }}
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={it.qty}
                    onChange={(e) => updateItem(it.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                    title="Quantity"
                    style={{ ...UI.input, padding: "4px 5px", fontSize: 11, textAlign: "center" }}
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(it.id)}
                    title="Delete Part"
                    style={{ background: "transparent", border: "none", color: "#f87171", cursor: "pointer", fontSize: 14, fontWeight: 700 }}
                  >
                    ×
                  </button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <input
                      type="number"
                      min={10}
                      max={3000}
                      value={it.widthMm}
                      onChange={(e) => updateItem(it.id, { widthMm: Number(e.target.value) || 100 })}
                      style={{ ...UI.input, width: 58, padding: "3px 5px", fontSize: 11 }}
                    />
                    <span style={{ fontSize: 10, color: "#64748b" }}>×</span>
                    <input
                      type="number"
                      min={10}
                      max={3000}
                      value={it.depthMm}
                      onChange={(e) => updateItem(it.id, { depthMm: Number(e.target.value) || 100 })}
                      style={{ ...UI.input, width: 58, padding: "3px 5px", fontSize: 11 }}
                    />
                    <span style={{ fontSize: 10, color: "#64748b" }}>mm</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <span style={{ fontSize: 9.5, color: "#94a3b8" }}>Band:</span>
                    {(["top", "bottom", "left", "right"] as const).map((side) => (
                      <button key={side} type="button" onClick={() => toggleEdgeBand(it.id, side)} style={ebPill(it.edgeBand[side])}>
                        {side[0].toUpperCase()}
                      </button>
                    ))}
                    <label style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 9.5, color: "#94a3b8", marginLeft: 4 }}>
                      <input type="checkbox" checked={it.grainLocked} onChange={(e) => updateItem(it.id, { grainLocked: e.target.checked })} />
                      Grain
                    </label>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Export & Send Actions */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <button
            type="button"
            onClick={() => triggerTextDownload("hybridcam-cutlist.csv", exportCutListCsv(items, result, cfg), "text/csv;charset=utf-8")}
            style={{ ...UI.btnSecondary, padding: "8px 10px", fontSize: 11.5, fontWeight: 700 }}
          >
            Export Cut-List CSV
          </button>
          <button
            type="button"
            onClick={handlePrintShopSheet}
            style={{ ...UI.btnSecondary, padding: "8px 10px", fontSize: 11.5, fontWeight: 700, borderColor: "#f59e0b", color: "#fbbf24" }}
          >
            Printable Shop Sheet (PDF)
          </button>
          {activeSheet && (
            <button
              type="button"
              onClick={() => onSendPayload(buildCutListSheetPayload(activeSheet, cfg, items[0]?.thicknessMm ?? 18))}
              style={{ ...UI.btnPrimary, gridColumn: "1 / -1", padding: "10px 12px", fontWeight: 700, fontSize: 12.5 }}
            >
              Send Sheet #{safeSheetIdx + 1} to CNC Toolpaths →
            </button>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: KPI COST SUMMARY + MULTI-SHEET CUT DIAGRAM + OFFCUTS */}
      <div style={{ ...UI.panel, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", gap: 10 }}>
        {/* Live KPI Strip */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Sheets Needed</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#f8fafc", marginTop: 2 }}>
              {result.sheets.length} <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8" }}>({result.placedParts} pcs)</span>
            </div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Material Yield</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#4ade80", marginTop: 2 }}>
              {result.totalYieldPct}% <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8" }}>({result.totalWastePct}% drop)</span>
            </div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid var(--hc-border-strong, #30363d)", borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>Edge-Banding</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#fbbf24", marginTop: 2 }}>
              {result.edgeBandMeters} m <span style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8" }}>({cfg.currency}{result.edgeBandCost.toFixed(2)})</span>
            </div>
          </div>
          <div style={{ background: "var(--hc-subpanel-bg, #11161f)", border: "1px solid rgba(56,189,248,0.45)", borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ fontSize: 10, color: "#7dd3fc", textTransform: "uppercase" }}>Est. Project Cost</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#38bdf8", marginTop: 2 }}>
              {cfg.currency}{result.totalCost.toFixed(2)} <span style={{ fontSize: 10.5, fontWeight: 500, color: "#94a3b8" }}>({cfg.currency}{result.costPerPart.toFixed(2)}/pc)</span>
            </div>
          </div>
        </div>

        {/* Sheet Switcher & Zoom Toolbar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {result.sheets.map((sh) => (
              <button
                key={sh.sheetIndex}
                type="button"
                onClick={() => setActiveSheetIdx(sh.sheetIndex)}
                style={{
                  ...miniBtn,
                  background: sh.sheetIndex === safeSheetIdx ? "var(--hc-accent, #2563eb)" : "var(--hc-subpanel-bg, #11161f)",
                  color: sh.sheetIndex === safeSheetIdx ? "#fff" : "#cbd5e1",
                  borderColor: sh.sheetIndex === safeSheetIdx ? "#38bdf8" : "var(--hc-border-strong, #30363d)",
                }}
              >
                Sheet {sh.sheetIndex + 1} ({sh.utilizationPct}%)
              </button>
            ))}
            {result.unplacedCount > 0 && (
              <span style={{ fontSize: 11, color: "#f87171", fontWeight: 700, alignSelf: "center", marginLeft: 6 }}>
                ⚠ {result.unplacedCount} part(s) exceed sheet size!
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button type="button" onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))} style={miniBtn}>+</button>
            <span style={{ fontSize: 10.5, color: "#94a3b8", minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.6, Number((z / 1.25).toFixed(2))))} style={miniBtn}>−</button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} style={miniBtn}>Fit</button>
          </div>
        </div>

        {/* Interactive Multi-Sheet Cut Diagram */}
        <div style={{ flex: 1, minHeight: 240, background: "#0c1018", borderRadius: 10, border: "1px solid var(--hc-border-strong, #1e293b)", overflow: "hidden" }}>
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
              <pattern id="clOffcutHatch" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="24" stroke="#334155" strokeWidth="2" />
              </pattern>
            </defs>

            {/* Stock Sheet */}
            <rect x={0} y={0} width={cfg.sheetWidthMm} height={cfg.sheetDepthMm} fill="#2d2217" stroke="#b45309" strokeWidth={Math.max(2, cfg.sheetWidthMm * 0.002)} />
            <text x={cfg.sheetWidthMm * 0.5} y={-padT * 0.35} fill="#94a3b8" fontSize={fontScale * 0.9} fontWeight={700} textAnchor="middle">
              {cfg.sheetWidthMm} mm × {cfg.sheetDepthMm} mm · Kerf {cfg.kerfMm} mm
            </text>

            {/* Reusable Offcut Zones */}
            {activeSheet?.offcuts.map((oc, oi) => {
              const sy = cfg.sheetDepthMm - oc.yMm - oc.depthMm;
              return (
                <g key={`oc-${oi}`}>
                  <rect x={oc.xMm} y={sy} width={oc.widthMm} height={oc.depthMm} fill="url(#clOffcutHatch)" stroke="#475569" strokeDasharray="10 6" strokeWidth={Math.max(1.2, cfg.sheetWidthMm * 0.0014)} />
                  {oc.widthMm >= 180 && oc.depthMm >= 140 && (
                    <text x={oc.xMm + oc.widthMm * 0.5} y={sy + oc.depthMm * 0.5} fill="#64748b" fontSize={fontScale * 0.78} textAnchor="middle" dominantBaseline="middle">
                      Offcut {Math.round(oc.widthMm)}×{Math.round(oc.depthMm)} mm
                    </text>
                  )}
                </g>
              );
            })}

            {/* Placed Cut-List Parts + Orange Edge-Banding Indicators */}
            {activeSheet?.placements.map((pl, pi) => {
              const sy = cfg.sheetDepthMm - pl.yMm - pl.depthMm;
              const lblSize = Math.max(fontScale * 0.65, Math.min(fontScale * 1.1, Math.min(pl.widthMm, pl.depthMm) * 0.14));
              const ebW = Math.max(3, cfg.sheetWidthMm * 0.003);
              return (
                <g key={`pl-${pi}`}>
                  <rect x={pl.xMm} y={sy} width={pl.widthMm} height={pl.depthMm} fill="rgba(168, 124, 79, 0.48)" stroke="#38bdf8" strokeWidth={Math.max(1.5, cfg.sheetWidthMm * 0.0016)} />
                  {pl.edgeBand.top && <line x1={pl.xMm} y1={sy + ebW * 0.7} x2={pl.xMm + pl.widthMm} y2={sy + ebW * 0.7} stroke="#f59e0b" strokeWidth={ebW} />}
                  {pl.edgeBand.bottom && <line x1={pl.xMm} y1={sy + pl.depthMm - ebW * 0.7} x2={pl.xMm + pl.widthMm} y2={sy + pl.depthMm - ebW * 0.7} stroke="#f59e0b" strokeWidth={ebW} />}
                  {pl.edgeBand.left && <line x1={pl.xMm + ebW * 0.7} y1={sy} x2={pl.xMm + ebW * 0.7} y2={sy + pl.depthMm} stroke="#f59e0b" strokeWidth={ebW} />}
                  {pl.edgeBand.right && <line x1={pl.xMm + pl.widthMm - ebW * 0.7} y1={sy} x2={pl.xMm + pl.widthMm - ebW * 0.7} y2={sy + pl.depthMm} stroke="#f59e0b" strokeWidth={ebW} />}
                  <text x={pl.xMm + pl.widthMm * 0.5} y={sy + pl.depthMm * 0.45} fill="#f8fafc" fontSize={lblSize} fontWeight={700} textAnchor="middle" dominantBaseline="middle">
                    {pl.label}
                  </text>
                  {pl.depthMm >= 55 && (
                    <text x={pl.xMm + pl.widthMm * 0.5} y={sy + pl.depthMm * 0.45 + lblSize * 1.15} fill="#cbd5e1" fontSize={lblSize * 0.72} textAnchor="middle" dominantBaseline="middle">
                      {pl.widthMm} × {pl.depthMm} mm{pl.rotated90 ? " ↻" : ""}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Reusable Offcuts Footer */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, color: "#94a3b8" }}>
          <div>
            <strong style={{ color: "#fbbf24" }}>■</strong> Orange border = Edge-banding · <strong style={{ color: "#38bdf8" }}>■</strong> Cut perimeter · Hatched = Reusable offcuts (≥ 120×120 mm)
          </div>
          {result.reusableOffcuts.length > 0 && (
            <div style={{ color: "#cbd5e1" }}>
              Largest offcut: <strong style={{ color: "#4ade80" }}>{Math.round(result.reusableOffcuts[0].widthMm)} × {Math.round(result.reusableOffcuts[0].depthMm)} mm</strong> (Sheet #{result.reusableOffcuts[0].sheetIndex + 1})
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
