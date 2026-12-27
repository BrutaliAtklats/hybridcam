export type WoodMaterialId =
  | "balticBirch"
  | "mdf"
  | "walnut"
  | "maple"
  | "whiteOak"
  | "softwood"
  | "acrylic"
  | "hdpe";

export type RouterBitStyle =
  | "upcut"
  | "downcut"
  | "compression"
  | "ballnose"
  | "vbit"
  | "flycutter"
  | "oflute";

export type MachineRigidity = "hobby" | "prosumer" | "rigid";

export interface WoodMaterialProfile {
  id: WoodMaterialId;
  name: string;
  category: "Sheet Goods" | "Hardwood" | "Softwood" | "Plastics";
  /** Target chip load range in mm/tooth for a 1/4" (6.35 mm) reference bit */
  chipLoadMinMm: number;
  chipLoadMaxMm: number;
  /** Safe DOC multiplier relative to bit diameter (for prosumer machine) */
  docFactor: number;
  recommendedBit: string;
  shopTip: string;
}

export const WOOD_MATERIALS: WoodMaterialProfile[] = [
  { id: "balticBirch", name: "Baltic Birch Plywood", category: "Sheet Goods", chipLoadMinMm: 0.08, chipLoadMaxMm: 0.16, docFactor: 0.75, recommendedBit: "1/4\" Compression or Downcut", shopTip: "Downcut prevents top-veneer tearout; compression keeps BOTH top and bottom veneers razor clean on full-depth cuts." },
  { id: "mdf", name: "MDF / HDF", category: "Sheet Goods", chipLoadMinMm: 0.1, chipLoadMaxMm: 0.2, docFactor: 1.0, recommendedBit: "1/4\" Downcut or Straight", shopTip: "MDF dulls bits if feed rate is too slow (rubbing). Keep chip load ≥ 0.10 mm/tooth and use strong dust collection." },
  { id: "walnut", name: "Black Walnut", category: "Hardwood", chipLoadMinMm: 0.06, chipLoadMaxMm: 0.13, docFactor: 0.65, recommendedBit: "1/4\" Upcut / Ballnose", shopTip: "Walnut machines like butter with sharp carbide. Take a 0.25 mm climb finishing pass for a glass-smooth glue edge." },
  { id: "maple", name: "Hard Maple / Hickory", category: "Hardwood", chipLoadMinMm: 0.05, chipLoadMaxMm: 0.11, docFactor: 0.5, recommendedBit: "1/4\" 2-Flute Upcut", shopTip: "Hard maple burns easily if RPM is too high or feed is too slow. Drop RPM to 14–16k or increase feed to prevent scorch marks!" },
  { id: "whiteOak", name: "White Oak / Ash", category: "Hardwood", chipLoadMinMm: 0.06, chipLoadMaxMm: 0.12, docFactor: 0.6, recommendedBit: "1/4\" Downcut / Upcut", shopTip: "Open-grain oak splinters along cross-grain edges; ramp entries and use downcut spirals on top profiles." },
  { id: "softwood", name: "Pine / Cedar / Fir", category: "Softwood", chipLoadMinMm: 0.1, chipLoadMaxMm: 0.22, docFactor: 0.9, recommendedBit: "1/4\" Downcut Spiral", shopTip: "Use sharp downcut spirals to prevent fuzzy tearout in soft resinous fibers." },
  { id: "acrylic", name: "Cast Acrylic (Templates)", category: "Plastics", chipLoadMinMm: 0.05, chipLoadMaxMm: 0.12, docFactor: 0.45, recommendedBit: "Single O-Flute Upcut", shopTip: "Always use a single O-flute bit at 14–18k RPM so chips evacuate cold instead of melting and welding to the cutter!" },
  { id: "hdpe", name: "HDPE / Starboard (Jigs)", category: "Plastics", chipLoadMinMm: 0.09, chipLoadMaxMm: 0.18, docFactor: 0.75, recommendedBit: "Single O-Flute Upcut", shopTip: "HDPE cuts effortlessly into long ribbons — great for zero-friction router templates and hold-down clamps." },
];

export interface FeedsSpeedsInput {
  materialId: WoodMaterialId;
  bitStyle: RouterBitStyle;
  bitDiamMm: number;
  flutes: number;
  rpm: number;
  rigidity: MachineRigidity;
  customFeedMmMin?: number; // optional manual override to inspect chip load gauge!
}

export interface FeedsSpeedsResult {
  material: WoodMaterialProfile;
  targetChipLoadMm: number;
  minSafeChipLoadMm: number;
  maxSafeChipLoadMm: number;
  actualChipLoadMm: number;
  feedMmMin: number;
  feedIpm: number;
  plungeMmMin: number;
  maxPassDepthMm: number;
  stepoverPct: number;
  surfaceSpeedMMin: number;
  surfaceSpeedSfm: number;
  zone: "rubbing" | "sweetSpot" | "overload";
  zoneLabel: string;
  warnings: string[];
}

export const DEFAULT_FEEDS_INPUT: FeedsSpeedsInput = {
  materialId: "balticBirch",
  bitStyle: "compression",
  bitDiamMm: 6.35,
  flutes: 2,
  rpm: 18000,
  rigidity: "prosumer",
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function computeFeedsAndSpeeds(inp: FeedsSpeedsInput): FeedsSpeedsResult {
  const material = WOOD_MATERIALS.find((m) => m.id === inp.materialId) ?? WOOD_MATERIALS[0];
  const d = Math.max(1.0, inp.bitDiamMm);
  const flutes = Math.max(1, Math.min(4, Math.round(inp.flutes)));
  const rpm = Math.max(5000, Math.min(30000, Math.round(inp.rpm)));

  // Scale reference 6.35 mm chip load proportionally to bit diameter (clamped for tiny/huge cutters)
  const diamScale = Math.max(0.28, Math.min(1.65, d / 6.35));
  const rigScale = inp.rigidity === "hobby" ? 0.65 : inp.rigidity === "rigid" ? 1.2 : 1.0;
  const styleFactor =
    inp.bitStyle === "flycutter"
      ? 0.55
      : inp.bitStyle === "vbit"
      ? 0.72
      : inp.bitStyle === "ballnose"
      ? 0.85
      : inp.bitStyle === "oflute"
      ? 1.15
      : 1.0;

  const minSafeChipLoadMm = round2(material.chipLoadMinMm * diamScale * styleFactor * 0.8);
  const maxSafeChipLoadMm = round2(material.chipLoadMaxMm * diamScale * styleFactor * 1.15);
  const midTarget = (material.chipLoadMinMm + material.chipLoadMaxMm) * 0.5 * diamScale * rigScale * styleFactor;
  const targetChipLoadMm = Number(Math.max(0.015, midTarget).toFixed(3));

  const recommendedFeed = Math.round(rpm * flutes * targetChipLoadMm);
  const feedMmMin = inp.customFeedMmMin && inp.customFeedMmMin > 50 ? Math.round(inp.customFeedMmMin) : recommendedFeed;
  const actualChipLoadMm = Number((feedMmMin / Math.max(1, rpm * flutes)).toFixed(3));
  const feedIpm = round2(feedMmMin / 25.4);

  const plungeFactor = inp.bitStyle === "flycutter" ? 0.15 : inp.bitStyle === "downcut" ? 0.25 : 0.35;
  const plungeMmMin = Math.max(120, Math.round(feedMmMin * plungeFactor));

  const docStyleMult =
    inp.bitStyle === "flycutter"
      ? 0.04
      : inp.bitStyle === "vbit"
      ? 0.45
      : inp.bitStyle === "ballnose"
      ? 0.55
      : 1.0;
  const maxPassDepthMm =
    inp.bitStyle === "flycutter"
      ? round2(Math.min(1.5, Math.max(0.3, 0.6 * rigScale)))
      : round2(Math.max(0.5, Math.min(d * 1.5, d * material.docFactor * rigScale * docStyleMult)));

  const stepoverPct =
    inp.bitStyle === "ballnose" ? 14 : inp.bitStyle === "flycutter" ? 50 : inp.bitStyle === "vbit" ? 25 : 42;

  const surfaceSpeedMMin = round2((Math.PI * d * rpm) / 1000);
  const surfaceSpeedSfm = round2(surfaceSpeedMMin * 3.28084);

  let zone: "rubbing" | "sweetSpot" | "overload" = "sweetSpot";
  let zoneLabel = "Sweet Spot — Clean Chips & Cool Cutter";
  if (actualChipLoadMm < minSafeChipLoadMm) {
    zone = "rubbing";
    zoneLabel = "Too Slow (Rubbing / Burning Risk — Raise Feed or Lower RPM)";
  } else if (actualChipLoadMm > maxSafeChipLoadMm) {
    zone = "overload";
    zoneLabel = "Heavy Load (Deflection / Chatter Risk — Lower Feed or DOC)";
  }

  const warnings: string[] = [];
  if (inp.bitStyle === "flycutter" && rpm > 16000) {
    warnings.push(`Flycutter safety: drop spindle RPM to 12,000–16,000 RPM for large Ø${d} mm surfacing bits!`);
  }
  if ((inp.materialId === "acrylic" || inp.materialId === "hdpe") && flutes > 1) {
    warnings.push("Plastics melt easily with 2+ flute wood bits — switch to a Single O-Flute (1 flute) cutter!");
  }
  if (inp.bitStyle === "compression" && maxPassDepthMm < 5.0) {
    warnings.push("Compression bits must cut deeper than their bottom upcut zone (~5 mm) on pass 1 to protect the top veneer.");
  }

  return {
    material,
    targetChipLoadMm,
    minSafeChipLoadMm,
    maxSafeChipLoadMm,
    actualChipLoadMm,
    feedMmMin,
    feedIpm,
    plungeMmMin,
    maxPassDepthMm,
    stepoverPct,
    surfaceSpeedMMin,
    surfaceSpeedSfm,
    zone,
    zoneLabel,
    warnings,
  };
}
