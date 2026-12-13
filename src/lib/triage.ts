import {
  ACTION_COPY,
  CRITICAL_VALUES,
  NUMERIC_RULES,
  OVERLOOKED,
  RED_RULES,
  SAFETY_TIPS,
  TOXINS,
  YELLOW_RULES,
  EXOTIC_RULES,
  type CriticalValue,
  type OverlookedHint,
  type Species,
  type YesNoRule,
  visibleYesNoRules,
} from "../data/triageRules.ts";

export type Level = "red" | "yellow" | "green";

export interface LabInput {
  code: string;
  name?: string;
  value: number;
  unit?: string;
}

export interface TriggeredItem {
  id: string;
  ownerText: string;
  band: "red" | "yellow";
}

export interface CriticalFlag {
  code: string;
  name: string;
  value: number;
  unit: string;
  /** 給獸醫看的門檻，不含病名 */
  threshold: string;
  ownerText: string;
}

export interface TriageResult {
  level: Level;
  title: string;
  body: string;
  triggered: TriggeredItem[];
  criticals: CriticalFlag[];
  safetyTips: string[];
  hints: string[];
}

export interface EvaluateInput {
  species: Species;
  ageYears?: number | null;
  yesIds: string[];
  toxinIds?: string[];
  temperatureC?: number | null;
  restingRr?: number | null;
  labs?: LabInput[];
  uncertain?: boolean;
}

const ALL_YESNO: YesNoRule[] = [...RED_RULES, ...YELLOW_RULES, ...EXOTIC_RULES];

export function evaluateTriage(input: EvaluateInput): TriageResult {
  const yes = new Set(input.yesIds);
  const triggered: TriggeredItem[] = [];

  for (const rule of ALL_YESNO) {
    if (!yes.has(rule.id)) continue;
    let band: "red" | "yellow" = rule.band;
    if (band === "yellow" && rule.yesIsRedForSpecies?.includes(input.species)) band = "red";
    if (band === "yellow" && rule.yesIsRedWith?.some((id) => yes.has(id))) band = "red";
    triggered.push({ id: rule.id, ownerText: rule.ownerText, band });
  }

  for (const id of input.toxinIds ?? []) {
    const toxin = TOXINS.find((item) => item.id === id);
    if (!toxin) continue;
    triggered.push({ id: toxin.id, ownerText: `可能吃到：${toxin.ownerText}`, band: "red" });
  }

  const temp = input.temperatureC;
  if (typeof temp === "number" && !Number.isNaN(temp)) {
    for (const rule of NUMERIC_RULES.filter((item) => item.measure === "tempC")) {
      if (inRange(temp, rule.min, rule.max)) {
        triggered.push({ id: rule.id, ownerText: rule.ownerText, band: rule.band });
      }
    }
  }

  const rr = input.restingRr;
  if (typeof rr === "number" && !Number.isNaN(rr)) {
    for (const rule of NUMERIC_RULES.filter((item) => item.measure === "restingRr")) {
      if (inRange(rr, rule.min, rule.max)) {
        triggered.push({ id: rule.id, ownerText: rule.ownerText, band: rule.band });
      }
    }
  }

  const criticals = flagCriticals(input.labs ?? []);
  for (const flag of criticals) {
    triggered.push({ id: `CV-${flag.code}`, ownerText: flag.ownerText, band: "red" });
  }

  let level: Level = "green";
  if (triggered.some((item) => item.band === "red")) level = "red";
  else if (triggered.some((item) => item.band === "yellow")) level = "yellow";

  if (level === "green" && input.uncertain) {
    level = "yellow";
    triggered.push({
      id: "UNC",
      ownerText: "有狀況不確定，先請獸醫今天看過",
      band: "yellow",
    });
  }

  const toxinHit =
    (input.toxinIds?.length ?? 0) > 0 || triggered.some((item) => item.id === "R09" || item.id.startsWith("TX-"));
  const safetyTips =
    level === "red"
      ? SAFETY_TIPS.filter((tip) => tip.when === "red" || (tip.when === "toxin" && toxinHit)).map(
          (tip) => tip.ownerText
        )
      : [];

  const copy = ACTION_COPY[level];
  return {
    level,
    title: copy.title,
    body: copy.body,
    triggered,
    criticals,
    safetyTips,
    hints: selectHints(input.species, input.ageYears ?? null, triggered.map((item) => item.id)),
  };
}

function inRange(value: number, min?: number, max?: number): boolean {
  if (min !== undefined && max !== undefined) return value >= min && value <= max;
  if (min !== undefined) return value >= min;
  if (max !== undefined) return value <= max;
  return false;
}

export function flagCriticals(labs: LabInput[]): CriticalFlag[] {
  const flags: CriticalFlag[] = [];
  for (const lab of labs) {
    const spec = matchCritical(lab.code || lab.name || "");
    if (!spec || Number.isNaN(lab.value)) continue;
    const value = normalizeLabValue(spec, lab.value, lab.unit || spec.unit);
    const unit = spec.code === "GLU" && /mmol/i.test(lab.unit || "") ? "mg/dL" : spec.unit;
    let hit = false;
    const parts: string[] = [];
    if (spec.low !== undefined && value <= spec.low) {
      hit = true;
      parts.push(`≤${spec.low}`);
    }
    if (spec.high !== undefined && value >= spec.high) {
      hit = true;
      parts.push(`≥${spec.high}`);
    }
    if (!hit) continue;
    const shown = roundLab(value);
    flags.push({
      code: spec.code,
      name: spec.name,
      value: shown,
      unit,
      threshold: `${spec.name} ${parts.join(" 或 ")} ${unit}`,
      ownerText: `${spec.name} ${shown} ${unit}，有檢驗值需要獸醫立即確認`,
    });
  }
  return flags;
}

function roundLab(value: number): number {
  return Math.round(value * 100) / 100;
}

function matchCritical(label: string): CriticalValue | undefined {
  const key = label.trim().toUpperCase();
  return CRITICAL_VALUES.find((spec) =>
    spec.aliases.some((alias) => alias.toUpperCase() === key)
  );
}

function normalizeLabValue(spec: CriticalValue, value: number, unit: string): number {
  if (spec.code === "GLU" && /mmol/i.test(unit)) return value * 18;
  if ((spec.code === "PLT" || spec.code === "WBC") && value >= 1000 && !/k\/|10\^3|千/i.test(unit)) {
    return value / 1000;
  }
  return value;
}

export function selectHints(species: Species, ageYears: number | null, triggerIds: string[]): string[] {
  const picked: OverlookedHint[] = [];
  const push = (id: string) => {
    const hint = OVERLOOKED.find((item) => item.id === id);
    if (!hint || picked.some((item) => item.id === id)) return;
    picked.push(hint);
  };
  if (triggerIds.includes("R04") || species === "cat") push("H01");
  if (triggerIds.includes("R05") || species === "dog") push("H02");
  if (triggerIds.includes("R01") || triggerIds.includes("RR-RED") || triggerIds.includes("RR-YEL")) {
    push("H03");
    if (species === "cat") push("H04");
  }
  if (triggerIds.includes("R08")) push("H05");
  if (triggerIds.includes("TX-LILY")) push("H06");
  if (triggerIds.includes("TX-ROD")) push("H07");
  if (triggerIds.includes("TX-XYL")) push("H08");
  if (species === "cat") push("H09");
  if (triggerIds.includes("R12")) push("H10");
  if (ageYears === null || ageYears < 1) push("H11");
  const applicable = OVERLOOKED.filter((hint) => hintApplies(hint, species));
  for (const hint of applicable) {
    if (picked.length >= 3) break;
    push(hint.id);
  }
  return picked
    .filter((hint) => hintApplies(hint, species))
    .slice(0, 3)
    .map((hint) => hint.ownerText);
}

function hintApplies(hint: OverlookedHint, species: Species): boolean {
  if (hint.appliesTo === "all") return true;
  if (hint.appliesTo === "dog_cat") return species === "dog" || species === "cat";
  if (hint.appliesTo === "exotic") {
    return species === "rabbit" || species === "bird" || species === "guinea_pig" || species === "other_exotic";
  }
  return hint.appliesTo === species;
}

export function redChecklist(species: Species, ageYears: number | null): YesNoRule[] {
  return visibleYesNoRules(species, ageYears).filter((rule) => rule.band === "red" && rule.id !== "R09");
}

export function yellowChecklist(species: Species, ageYears: number | null): YesNoRule[] {
  return visibleYesNoRules(species, ageYears).filter((rule) => rule.band === "yellow");
}

export function exoticChecklist(species: Species, ageYears: number | null): YesNoRule[] {
  return visibleYesNoRules(species, ageYears).filter((rule) => rule.id.startsWith("E"));
}

const BANNED_OWNER_WORDS = [
  "診斷",
  "膀胱炎",
  "胃擴張",
  "扭轉",
  "尿道阻塞",
  "栓塞",
  "血栓",
  "肝脂",
  "小病毒",
  "細小",
  "腎衰",
  "尿毒",
  "敗血",
  "子宮蓄膿",
  "處方",
  "劑量",
  "mg/kg",
  "毫克/公斤",
];

export function ownerFacingStrings(): string[] {
  const texts = [
    ...ALL_YESNO.map((rule) => rule.ownerText),
    ...NUMERIC_RULES.map((rule) => rule.ownerText),
    ...TOXINS.map((item) => item.ownerText),
    ...OVERLOOKED.map((item) => item.ownerText),
    ...SAFETY_TIPS.map((item) => item.ownerText),
    ...Object.values(ACTION_COPY).flatMap((item) => [item.title, item.body]),
    ...CRITICAL_VALUES.map((item) => `${item.name}，有檢驗值需要獸醫立即確認`),
  ];
  return texts;
}

export function findBannedOwnerWording(): string[] {
  const hits: string[] = [];
  for (const text of ownerFacingStrings()) {
    const visible = text.replaceAll("不是診斷", "");
    for (const word of BANNED_OWNER_WORDS) {
      if (visible.includes(word)) hits.push(`${word}｜${text}`);
    }
  }
  return hits;
}

export { TOXINS, OVERLOOKED };
