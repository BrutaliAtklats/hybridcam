import { VectorShape } from "../vectorSketch";
import { WoodworkingSendPayload } from "./woodworkingTypes";

export interface EdgeBandFlags {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface CutListItem {
  id: string;
  label: string;
  widthMm: number;
  depthMm: number;
  thicknessMm: number;
  qty: number;
  material: string;
  grainLocked: boolean;
  edgeBand: EdgeBandFlags;
}

export interface CutListSheetConfig {
  sheetWidthMm: number;
  sheetDepthMm: number;
  kerfMm: number;
  sheetMarginMm: number;
  sheetPrice: number;
  edgeBandPricePerM: number;
  hardwareCost: number;
  currency: string;
}

export interface CutListPlacement {
  itemId: string;
  instanceIdx: number;
  label: string;
  sheetIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  depthMm: number;
  rotated90: boolean;
  edgeBand: EdgeBandFlags;
}

export interface CutListOffcut {
  sheetIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  depthMm: number;
  areaMm2: number;
}

export interface CutListSheetResult {
  sheetIndex: number;
  placements: CutListPlacement[];
  offcuts: CutListOffcut[];
  usedAreaMm2: number;
  utilizationPct: number;
}

export interface CutListOptimizationResult {
  sheets: CutListSheetResult[];
  totalParts: number;
  placedParts: number;
  unplacedCount: number;
  totalYieldPct: number;
  totalWastePct: number;
  edgeBandMeters: number;
  sheetsCost: number;
  edgeBandCost: number;
  hardwareCost: number;
  totalCost: number;
  costPerPart: number;
  reusableOffcuts: CutListOffcut[];
}

export const DEFAULT_CUTLIST_CONFIG: CutListSheetConfig = {
  sheetWidthMm: 2440,
  sheetDepthMm: 1220,
  kerfMm: 6.35,
  sheetMarginMm: 12,
  sheetPrice: 68,
  edgeBandPricePerM: 1.5,
  hardwareCost: 24,
  currency: "$",
};

export const DEFAULT_CUTLIST_ITEMS: CutListItem[] = [
  { id: "cl-1", label: "Cabinet Side", widthMm: 720, depthMm: 450, thicknessMm: 18, qty: 2, material: "Baltic Birch 18mm", grainLocked: true, edgeBand: { top: false, bottom: false, left: true, right: false } },
  { id: "cl-2", label: "Top / Bottom", widthMm: 564, depthMm: 444, thicknessMm: 18, qty: 2, material: "Baltic Birch 18mm", grainLocked: true, edgeBand: { top: false, bottom: true, left: false, right: false } },
  { id: "cl-3", label: "Adjustable Shelf", widthMm: 562, depthMm: 430, thicknessMm: 18, qty: 3, material: "Baltic Birch 18mm", grainLocked: true, edgeBand: { top: false, bottom: true, left: false, right: false } },
  { id: "cl-4", label: "Shaker Door", widthMm: 596, depthMm: 716, thicknessMm: 18, qty: 1, material: "Baltic Birch 18mm", grainLocked: true, edgeBand: { top: true, bottom: true, left: true, right: true } },
  { id: "cl-5", label: "Toe-Kick Plinth", widthMm: 564, depthMm: 95, thicknessMm: 18, qty: 2, material: "Baltic Birch 18mm", grainLocked: false, edgeBand: { top: true, bottom: false, left: false, right: false } },
];

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/** Rotate edge-banding flags when a part is rotated 90 deg CCW on the sheet */
function rotateEdgeBand(eb: EdgeBandFlags, rotated90: boolean): EdgeBandFlags {
  if (!rotated90) return eb;
  return {
    top: eb.right,
    right: eb.bottom,
    bottom: eb.left,
    left: eb.top,
  };
}

/**
 * Multi-Sheet Shelf-Packing Cut-List Optimizer with Kerf Compensation,
 * Grain Locking, Edge-Banding Length, Sheet Costing & Reusable Offcut Detection.
 */
export function optimizeCutList(
  items: CutListItem[],
  cfg: CutListSheetConfig
): CutListOptimizationResult {
  const sheetW = Math.max(150, cfg.sheetWidthMm);
  const sheetD = Math.max(150, cfg.sheetDepthMm);
  const margin = Math.max(0, Math.min(Math.min(sheetW, sheetD) * 0.2, cfg.sheetMarginMm));
  const kerf = Math.max(0, cfg.kerfMm);
  const usableW = Math.max(40, sheetW - margin * 2);
  const usableD = Math.max(40, sheetD - margin * 2);

  interface ExpandedPart {
    itemId: string;
    instanceIdx: number;
    label: string;
    w: number;
    d: number;
    grainLocked: boolean;
    edgeBand: EdgeBandFlags;
  }

  const expanded: ExpandedPart[] = [];
  let totalEdgeBandMm = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.min(200, Math.round(item.qty)));
    const w = Math.max(10, item.widthMm);
    const d = Math.max(10, item.depthMm);
    const perPartEb =
      (item.edgeBand.top ? w : 0) +
      (item.edgeBand.bottom ? w : 0) +
      (item.edgeBand.left ? d : 0) +
      (item.edgeBand.right ? d : 0);
    totalEdgeBandMm += perPartEb * qty;

    for (let i = 0; i < qty; i++) {
      expanded.push({
        itemId: item.id,
        instanceIdx: i + 1,
        label: qty > 1 ? `${item.label} #${i + 1}` : item.label,
        w,
        d,
        grainLocked: item.grainLocked,
        edgeBand: item.edgeBand,
      });
    }
  }

  // Sort tallest/largest first (First-Fit Decreasing Height)
  expanded.sort((a, b) => Math.max(b.d, b.w) - Math.max(a.d, a.w) || b.w * b.d - a.w * a.d);

  interface Shelf {
    y: number;
    h: number;
    cursorX: number;
  }
  interface SheetBin {
    index: number;
    shelves: Shelf[];
    usedY: number;
    placements: CutListPlacement[];
  }

  const bins: SheetBin[] = [];
  let unplacedCount = 0;

  const tryPlace = (bin: SheetBin, p: ExpandedPart): boolean => {
    const tries: Array<{ w: number; d: number; rot: boolean }> = [{ w: p.w, d: p.d, rot: false }];
    if (!p.grainLocked && Math.abs(p.w - p.d) > 0.5) {
      tries.push({ w: p.d, d: p.w, rot: true });
    }
    for (const c of tries) {
      if (c.w > usableW + 0.01 || c.d > usableD + 0.01) continue;
      for (const sh of bin.shelves) {
        if (c.d <= sh.h + 0.01 && sh.cursorX + c.w <= usableW + 0.01) {
          bin.placements.push({
            itemId: p.itemId,
            instanceIdx: p.instanceIdx,
            label: p.label,
            sheetIndex: bin.index,
            xMm: round2(margin + sh.cursorX),
            yMm: round2(margin + sh.y),
            widthMm: round2(c.w),
            depthMm: round2(c.d),
            rotated90: c.rot,
            edgeBand: rotateEdgeBand(p.edgeBand, c.rot),
          });
          sh.cursorX += c.w + kerf;
          return true;
        }
      }
      const nextY = bin.usedY === 0 ? 0 : bin.usedY + kerf;
      if (nextY + c.d <= usableD + 0.01) {
        const sh: Shelf = { y: nextY, h: c.d, cursorX: c.w + kerf };
        bin.shelves.push(sh);
        bin.usedY = nextY + c.d;
        bin.placements.push({
          itemId: p.itemId,
          instanceIdx: p.instanceIdx,
          label: p.label,
          sheetIndex: bin.index,
          xMm: round2(margin),
          yMm: round2(margin + nextY),
          widthMm: round2(c.w),
          depthMm: round2(c.d),
          rotated90: c.rot,
          edgeBand: rotateEdgeBand(p.edgeBand, c.rot),
        });
        return true;
      }
    }
    return false;
  };

  for (const p of expanded) {
    let placed = false;
    for (const b of bins) {
      if (tryPlace(b, p)) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      const nb: SheetBin = { index: bins.length, shelves: [], usedY: 0, placements: [] };
      if (tryPlace(nb, p)) {
        bins.push(nb);
      } else {
        unplacedCount++;
      }
    }
  }

  const sheetArea = sheetW * sheetD;
  const reusableOffcuts: CutListOffcut[] = [];
  let totalUsedArea = 0;

  const sheets: CutListSheetResult[] = bins.map((b) => {
    const usedAreaMm2 = b.placements.reduce((acc, pl) => acc + pl.widthMm * pl.depthMm, 0);
    totalUsedArea += usedAreaMm2;
    const offcuts: CutListOffcut[] = [];

    // Right-hand remnant of each shelf
    for (const sh of b.shelves) {
      const remW = round2(usableW - sh.cursorX);
      const remH = round2(sh.h);
      if (remW >= 120 && remH >= 120) {
        offcuts.push({
          sheetIndex: b.index,
          xMm: round2(margin + sh.cursorX),
          yMm: round2(margin + sh.y),
          widthMm: remW,
          depthMm: remH,
          areaMm2: round2(remW * remH),
        });
      }
    }
    // Top full-width remnant above last shelf
    const topRemH = round2(usableD - (b.usedY > 0 ? b.usedY + kerf : 0));
    if (topRemH >= 120) {
      offcuts.push({
        sheetIndex: b.index,
        xMm: round2(margin),
        yMm: round2(margin + (b.usedY > 0 ? b.usedY + kerf : 0)),
        widthMm: round2(usableW),
        depthMm: topRemH,
        areaMm2: round2(usableW * topRemH),
      });
    }
    reusableOffcuts.push(...offcuts);

    return {
      sheetIndex: b.index,
      placements: b.placements,
      offcuts,
      usedAreaMm2: round2(usedAreaMm2),
      utilizationPct: round2((usedAreaMm2 / Math.max(1, sheetArea)) * 100),
    };
  });

  reusableOffcuts.sort((a, b) => b.areaMm2 - a.areaMm2);

  const sheetCount = sheets.length;
  const totalYieldPct = sheetCount > 0 ? round2((totalUsedArea / (sheetCount * sheetArea)) * 100) : 0;
  const totalWastePct = sheetCount > 0 ? round2(Math.max(0, 100 - totalYieldPct)) : 0;
  const edgeBandMeters = round2(totalEdgeBandMm / 1000);
  const sheetsCost = round2(sheetCount * Math.max(0, cfg.sheetPrice));
  const edgeBandCost = round2(edgeBandMeters * Math.max(0, cfg.edgeBandPricePerM));
  const hardwareCost = round2(Math.max(0, cfg.hardwareCost));
  const totalCost = round2(sheetsCost + edgeBandCost + hardwareCost);
  const placedParts = expanded.length - unplacedCount;
  const costPerPart = placedParts > 0 ? round2(totalCost / placedParts) : 0;

  return {
    sheets,
    totalParts: expanded.length,
    placedParts,
    unplacedCount,
    totalYieldPct,
    totalWastePct,
    edgeBandMeters,
    sheetsCost,
    edgeBandCost,
    hardwareCost,
    totalCost,
    costPerPart,
    reusableOffcuts,
  };
}

/** Generate an Excel-ready UTF-8 CSV cut-list with edge-banding codes & cost breakdown. */
export function exportCutListCsv(
  items: CutListItem[],
  result: CutListOptimizationResult,
  cfg: CutListSheetConfig
): string {
  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const lines: string[] = [
    ["Part Name", "Qty", "Width (mm)", "Depth (mm)", "Thickness (mm)", "Material", "Grain Locked", "Edge Banding", "Area Each (m2)"].join(","),
  ];
  for (const it of items) {
    const eb = [
      it.edgeBand.top ? "T" : "",
      it.edgeBand.bottom ? "B" : "",
      it.edgeBand.left ? "L" : "",
      it.edgeBand.right ? "R" : "",
    ]
      .filter(Boolean)
      .join("+") || "None";
    lines.push(
      [
        esc(it.label),
        it.qty,
        it.widthMm,
        it.depthMm,
        it.thicknessMm,
        esc(it.material),
        it.grainLocked ? "Yes" : "No",
        esc(eb),
        ((it.widthMm * it.depthMm) / 1_000_000).toFixed(3),
      ].join(",")
    );
  }
  lines.push("");
  lines.push(`"SUMMARY","Sheets (${cfg.sheetWidthMm}x${cfg.sheetDepthMm}mm)",${result.sheets.length},"Yield %",${result.totalYieldPct},"Edge Banding (m)",${result.edgeBandMeters},"Total Cost (${cfg.currency})",${result.totalCost}`);
  return "\uFEFF" + lines.join("\r\n");
}

/** Generate a clean black-on-white printable Shop Sheet HTML (save or print to PDF in any browser). */
export function buildPrintableShopSheetHtml(
  items: CutListItem[],
  result: CutListOptimizationResult,
  cfg: CutListSheetConfig
): string {
  const rows = items
    .map((it) => {
      const eb = [
        it.edgeBand.top ? "Top" : "",
        it.edgeBand.bottom ? "Bottom" : "",
        it.edgeBand.left ? "Left" : "",
        it.edgeBand.right ? "Right" : "",
      ]
        .filter(Boolean)
        .join(", ") || "—";
      return `<tr>
        <td><strong>${it.label.replace(/</g, "&lt;")}</strong></td>
        <td style="text-align:center">${it.qty}</td>
        <td>${it.widthMm} × ${it.depthMm} × ${it.thicknessMm} mm</td>
        <td>${it.material.replace(/</g, "&lt;")}</td>
        <td>${it.grainLocked ? "Locked" : "Free"}</td>
        <td>${eb}</td>
      </tr>`;
    })
    .join("\n");

  const sheetSvgs = result.sheets
    .map((sh) => {
      const rects = sh.placements
        .map((pl) => {
          const sy = cfg.sheetDepthMm - pl.yMm - pl.depthMm;
          const fs = Math.max(18, Math.min(44, Math.min(pl.widthMm, pl.depthMm) * 0.14));
          return `<g>
            <rect x="${pl.xMm}" y="${sy}" width="${pl.widthMm}" height="${pl.depthMm}" fill="#f1f5f9" stroke="#0f172a" stroke-width="3" />
            ${pl.edgeBand.top ? `<line x1="${pl.xMm}" y1="${sy + 4}" x2="${pl.xMm + pl.widthMm}" y2="${sy + 4}" stroke="#d97706" stroke-width="8" />` : ""}
            ${pl.edgeBand.bottom ? `<line x1="${pl.xMm}" y1="${sy + pl.depthMm - 4}" x2="${pl.xMm + pl.widthMm}" y2="${sy + pl.depthMm - 4}" stroke="#d97706" stroke-width="8" />` : ""}
            ${pl.edgeBand.left ? `<line x1="${pl.xMm + 4}" y1="${sy}" x2="${pl.xMm + 4}" y2="${sy + pl.depthMm}" stroke="#d97706" stroke-width="8" />` : ""}
            ${pl.edgeBand.right ? `<line x1="${pl.xMm + pl.widthMm - 4}" y1="${sy}" x2="${pl.xMm + pl.widthMm - 4}" y2="${sy + pl.depthMm}" stroke="#d97706" stroke-width="8" />` : ""}
            <text x="${pl.xMm + pl.widthMm * 0.5}" y="${sy + pl.depthMm * 0.46}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="#0f172a">${pl.label.replace(/</g, "&lt;")}</text>
            <text x="${pl.xMm + pl.widthMm * 0.5}" y="${sy + pl.depthMm * 0.46 + fs * 1.15}" font-size="${fs * 0.72}" text-anchor="middle" fill="#475569">${pl.widthMm}×${pl.depthMm} mm${pl.rotated90 ? " ↻" : ""}</text>
          </g>`;
        })
        .join("");

      const offcuts = sh.offcuts
        .map((oc) => {
          const sy = cfg.sheetDepthMm - oc.yMm - oc.depthMm;
          return `<rect x="${oc.xMm}" y="${sy}" width="${oc.widthMm}" height="${oc.depthMm}" fill="none" stroke="#94a3b8" stroke-dasharray="14 8" stroke-width="2.5" />`;
        })
        .join("");

      return `<div class="sheet-card">
        <h3>Sheet #${sh.sheetIndex + 1} — ${cfg.sheetWidthMm} × ${cfg.sheetDepthMm} mm · Yield ${sh.utilizationPct}% (${sh.placements.length} parts)</h3>
        <svg viewBox="-20 -20 ${cfg.sheetWidthMm + 40} ${cfg.sheetDepthMm + 40}" style="width:100%;max-height:420px;border:1px solid #cbd5e1;background:#fff">
          <rect x="0" y="0" width="${cfg.sheetWidthMm}" height="${cfg.sheetDepthMm}" fill="#fafafa" stroke="#334155" stroke-width="4" />
          ${offcuts}
          ${rects}
        </svg>
      </div>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>HybridCAM Workshop Cut-List &amp; Shop Sheet</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 24px; }
  h1 { margin: 0 0 6px; font-size: 22px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
  .kpi .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; }
  .kpi .val { font-size: 18px; font-weight: 700; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 22px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  th { background: #f1f5f9; }
  .sheet-card { page-break-inside: avoid; margin-bottom: 22px; }
  .note { font-size: 12px; color: #b45309; margin-bottom: 14px; }
  @media print { .no-print { display: none; } body { margin: 12px; } }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center">
    <div>
      <h1>HybridCAM Workshop Cut-List &amp; Sheet Plan</h1>
      <div class="meta">Stock Sheet: ${cfg.sheetWidthMm} × ${cfg.sheetDepthMm} mm · Kerf: ${cfg.kerfMm} mm · Orange edge lines = Edge-Banding</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer">Print / Save PDF</button>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="lbl">Sheets Needed</div><div class="val">${result.sheets.length}</div></div>
    <div class="kpi"><div class="lbl">Material Yield</div><div class="val">${result.totalYieldPct}%</div></div>
    <div class="kpi"><div class="lbl">Edge-Banding</div><div class="val">${result.edgeBandMeters} m</div></div>
    <div class="kpi"><div class="lbl">Est. Total Cost</div><div class="val">${cfg.currency}${result.totalCost.toFixed(2)}</div></div>
  </div>
  <table>
    <thead><tr><th>Part</th><th style="text-align:center">Qty</th><th>Dimensions</th><th>Material</th><th>Grain</th><th>Edge-Banding</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="note">Legend: Solid orange border inside parts indicates edges requiring edge-banding. Dashed grey boxes show reusable offcuts (≥ 120×120 mm).</div>
  ${sheetSvgs}
</body>
</html>`;
}

/** Convert a single Cut-List sheet directly into ready-to-run HybridCAM CNC Toolpaths. */
export function buildCutListSheetPayload(
  sheet: CutListSheetResult,
  cfg: CutListSheetConfig,
  thicknessMm: number
): WoodworkingSendPayload {
  const stamp = Date.now();
  const shapes: VectorShape[] = [];
  const cutIds: string[] = [];
  const labelIds: string[] = [];
  let seq = 1;

  for (const pl of sheet.placements) {
    const cx = round2(pl.xMm + pl.widthMm * 0.5 - cfg.sheetWidthMm * 0.5);
    const cy = round2(pl.yMm + pl.depthMm * 0.5 - cfg.sheetDepthMm * 0.5);
    const id = `cl-cut-${stamp}-${seq++}`;
    shapes.push({
      id,
      name: pl.label,
      kind: "rect",
      visible: true,
      xMm: cx,
      yMm: cy,
      widthMm: pl.widthMm,
      heightMm: pl.depthMm,
      rotationDeg: 0,
      cornerRadiusMm: 0,
      sides: 4,
      depthMm: thicknessMm,
      role: "cutout",
      sketchPlane: "XY",
      sketchZMm: 0,
    });
    cutIds.push(id);

    if (pl.widthMm >= 60 && pl.depthMm >= 35) {
      const lid = `cl-lbl-${stamp}-${seq++}`;
      shapes.push({
        id: lid,
        name: `Label: ${pl.label}`,
        kind: "text",
        visible: true,
        xMm: cx,
        yMm: cy,
        widthMm: Math.min(pl.widthMm * 0.7, 70),
        heightMm: Math.min(10, pl.depthMm * 0.25),
        rotationDeg: 0,
        cornerRadiusMm: 0,
        sides: 4,
        text: pl.label,
        depthMm: 0.6,
        role: "vcarve",
        sketchPlane: "XY",
        sketchZMm: 0,
      });
      labelIds.push(lid);
    }
  }

  const ops = [];
  if (labelIds.length > 0) {
    ops.push({
      name: "1. Engrave Cut-List Part IDs (60° V-Bit)",
      strategy: "VCarve" as const,
      toolNumber: 15,
      maxCutDepthMm: 0.6,
      selectedSketchIds: labelIds,
    });
  }
  ops.push({
    name: `2. Cut Sheet #${sheet.sheetIndex + 1} Panels (${thicknessMm} mm + Tabs)`,
    strategy: "Contour2D" as const,
    toolNumber: 1,
    maxCutDepthMm: round2(thicknessMm + 0.3),
    tabsEnabled: true,
    tabCount: 4,
    tabHeightMm: 2.5,
    rampEnabled: true,
    selectedSketchIds: cutIds,
  });

  return {
    title: `Cut-List Sheet #${sheet.sheetIndex + 1} (${sheet.placements.length} panels)`,
    jobPatch: {
      widthMm: cfg.sheetWidthMm,
      depthMm: cfg.sheetDepthMm,
      thicknessMm,
      material: "MdfPlywood",
    },
    shapes,
    operations: ops,
    replaceExisting: true,
    targetStep: "toolpaths",
  };
}

// ============================================================================
// SOLID HARDWOOD LUMBER & BOARD-FOOT (S4S) YIELD CALCULATOR
// ============================================================================

export type LumberThicknessQuarter = "4/4" | "5/4" | "6/4" | "8/4";

export interface LumberPartItem {
  id: string;
  label: string;
  species: string;
  lengthMm: number;
  widthMm: number;
  finishedThickMm: number;
  roughQuarter: LumberThicknessQuarter;
  qty: number;
  pricePerBf: number;
}

export interface LumberSummary {
  rows: Array<{
    item: LumberPartItem;
    netBfEach: number;
    netBfTotal: number;
    grossBfTotal: number;
    glueUpStrips: number;
    estCost: number;
  }>;
  totalNetBf: number;
  totalGrossBf: number;
  totalCost: number;
  bySpecies: Array<{ species: string; grossBf: number; cost: number }>;
}

export const LUMBER_SPECIES_PRICES: Record<string, number> = {
  "Black Walnut": 12.5,
  "Hard Maple": 7.5,
  "White Oak": 9.0,
  "American Cherry": 8.0,
  "Red Oak": 5.5,
  "Ash / Poplar": 4.75,
  "African Padauk": 15.0,
};

export const DEFAULT_LUMBER_ITEMS: LumberPartItem[] = [
  { id: "lb-1", label: "Tabletop Panel", species: "Black Walnut", lengthMm: 1400, widthMm: 760, finishedThickMm: 32, roughQuarter: "6/4", qty: 1, pricePerBf: 12.5 },
  { id: "lb-2", label: "Long Apron Rails", species: "Black Walnut", lengthMm: 1180, widthMm: 85, finishedThickMm: 20, roughQuarter: "4/4", qty: 2, pricePerBf: 12.5 },
  { id: "lb-3", label: "Short Apron Rails", species: "Black Walnut", lengthMm: 560, widthMm: 85, finishedThickMm: 20, roughQuarter: "4/4", qty: 2, pricePerBf: 12.5 },
  { id: "lb-4", label: "Tapered Legs", species: "Black Walnut", lengthMm: 730, widthMm: 48, finishedThickMm: 45, roughQuarter: "8/4", qty: 4, pricePerBf: 12.5 },
  { id: "lb-5", label: "Accent Drawer Fronts", species: "Hard Maple", lengthMm: 460, widthMm: 130, finishedThickMm: 19, roughQuarter: "4/4", qty: 2, pricePerBf: 7.5 },
];

const QUARTER_TO_INCHES: Record<LumberThicknessQuarter, number> = {
  "4/4": 1.0,
  "5/4": 1.25,
  "6/4": 1.5,
  "8/4": 2.0,
};

/**
 * Compute exact Board-Feet (BF = L_in * W_in * T_rough_in / 144), rough-to-S4S milling waste,
 * glue-up rip strip count (for wide panels > 150 mm), and species shopping list.
 */
export function computeLumberBoardFeet(
  items: LumberPartItem[],
  wastePct: number,
  maxRipStripMm = 140
): LumberSummary {
  const wasteMult = 1 + Math.max(0, Math.min(80, wastePct)) / 100;
  const speciesMap = new Map<string, { grossBf: number; cost: number }>();

  let totalNetBf = 0;
  let totalGrossBf = 0;
  let totalCost = 0;

  const rows = items.map((item) => {
    const qty = Math.max(1, Math.round(item.qty));
    const lenIn = Math.max(1, item.lengthMm) / 25.4;
    const widIn = Math.max(1, item.widthMm) / 25.4;
    const roughIn = QUARTER_TO_INCHES[item.roughQuarter] ?? 1.0;
    const netBfEach = round2((lenIn * widIn * roughIn) / 144);
    const netBfTotal = round2(netBfEach * qty);
    const grossBfTotal = round2(netBfTotal * wasteMult);
    const estCost = round2(grossBfTotal * Math.max(0, item.pricePerBf));
    const glueUpStrips = Math.max(1, Math.ceil(item.widthMm / Math.max(60, maxRipStripMm)));

    totalNetBf += netBfTotal;
    totalGrossBf += grossBfTotal;
    totalCost += estCost;

    const prev = speciesMap.get(item.species) ?? { grossBf: 0, cost: 0 };
    speciesMap.set(item.species, {
      grossBf: round2(prev.grossBf + grossBfTotal),
      cost: round2(prev.cost + estCost),
    });

    return { item, netBfEach, netBfTotal, grossBfTotal, glueUpStrips, estCost };
  });

  const bySpecies = Array.from(speciesMap.entries()).map(([species, v]) => ({
    species,
    grossBf: v.grossBf,
    cost: v.cost,
  }));

  return {
    rows,
    totalNetBf: round2(totalNetBf),
    totalGrossBf: round2(totalGrossBf),
    totalCost: round2(totalCost),
    bySpecies,
  };
}

