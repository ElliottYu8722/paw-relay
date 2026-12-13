import { CRITICAL_VALUES, type CriticalValue } from "../data/triageRules.ts";
import { flagCriticals, type LabInput } from "./triage.ts";

export interface ParsedLab extends LabInput {
  name: string;
  unit: string;
  critical: boolean;
}

export interface ParsedMedbag {
  clinic: string;
  owner: string;
  animal: string;
  petName: string;
  weightKg: string;
  visitDate: string;
  /** 原文裡有病名或用藥，但不把內容交回畫面 */
  hidClinicalText: boolean;
}

export interface ParsedRecord {
  kind: "vaccine" | "deworm" | "flea" | "heartworm";
  label: string;
  date: string;
}

export interface ParsedDocument {
  rawText: string;
  redactedText: string;
  medbag: ParsedMedbag | null;
  labs: ParsedLab[];
  records: ParsedRecord[];
}

const HIDE_LINE = /診斷|藥品|藥名|用法|用量|天數|處方|Amoxicillin|amoxicillin|錠|mg\b|mL\b|毫升|片|膠囊/i;

/** 中文 OCR 常在每個字中間加空白，先收起來再抓欄位。 */
export function normalizeOcrText(text: string): string {
  return text.replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, "$1");
}

export function parseDocument(rawText: string): ParsedDocument {
  const cleaned = normalizeOcrText(rawText);
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const medbag = parseMedbag(lines, cleaned);
  const labs = parseLabs(lines);
  const records = parseRecords(cleaned);
  const redactedText = lines
    .map((line) => (HIDE_LINE.test(line) ? "［此行含病名或用藥，已隱藏。請把原件交給獸醫。］" : line))
    .join("\n");
  return { rawText, redactedText, medbag, labs, records };
}

function parseMedbag(lines: string[], raw: string): ParsedMedbag | null {
  const joined = lines.join("\n");
  const looksLike =
    /藥袋|飼主|就診日期/.test(joined) && (/動物|體重/.test(joined) || /醫院/.test(joined));
  if (!looksLike) return null;
  const owner = fieldBetween(joined, "飼主").replace(/\s/g, "");
  const animalRaw = fieldBetween(joined, "動物");
  const animal = animalRaw.replace(/[（(].*$/, "").replace(/\s/g, "");
  const petName = (animalRaw.match(/[（(]\s*([^）)]+)/) || [])[1]?.trim() || "";
  const weightKg = (fieldBetween(joined, "體重").match(/[0-9]+(?:\.[0-9]+)?/) || [])[0] || "";
  const visitDate = (fieldBetween(joined, "就診日期").match(/[0-9]{4}[./-][0-9]{1,2}[./-][0-9]{1,2}/) || [])[0] || "";
  const clinicLine = lines.find((line) => /醫院|診所/.test(line) && !/診斷|藥品/.test(line)) || "";
  const clinic = clinicLine.replace(/[【】\[\]藥袋測試用範例資料]/g, "").trim();
  return {
    clinic,
    owner,
    animal,
    petName,
    weightKg,
    visitDate,
    hidClinicalText: HIDE_LINE.test(raw),
  };
}

const MEDBAG_LABELS = ["飼主", "動物", "體重", "就診日期", "診斷", "藥品", "用法", "用量", "天數", "醫師"];

function fieldBetween(text: string, label: string): string {
  const next = MEDBAG_LABELS.filter((item) => item !== label).join("|");
  const match = text.match(new RegExp(`${label}\\s*[:：]\\s*([\\s\\S]*?)(?=(?:${next})\\s*[:：]|$)`));
  return match?.[1]?.trim() || "";
}

function parseLabs(lines: string[]): ParsedLab[] {
  const found: ParsedLab[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (HIDE_LINE.test(line) && !/GLU|BUN|CREA|WBC|HCT|PLT|KET|SODIUM|POTASSIUM/i.test(line)) {
      continue;
    }
    for (const spec of CRITICAL_VALUES) {
      if (seen.has(spec.code)) continue;
      const hit = readLabLine(line, spec);
      if (!hit) continue;
      seen.add(spec.code);
      const critical = flagCriticals([hit]).length > 0;
      found.push({ ...hit, critical });
    }
    const extra = readNamedExtra(line);
    if (extra && !seen.has(extra.code)) {
      seen.add(extra.code);
      found.push({ ...extra, critical: false });
    }
  }
  return found;
}

const EXTRA_ANALYTES: { code: string; name: string; aliases: string[]; unit: string }[] = [
  { code: "ALT", name: "ALT", aliases: ["ALT", "GPT"], unit: "U/L" },
  { code: "ALKP", name: "ALKP", aliases: ["ALKP", "ALP"], unit: "U/L" },
  { code: "TBIL", name: "總膽紅素", aliases: ["TBIL", "BILIRUBIN"], unit: "mg/dL" },
  { code: "ALB", name: "白蛋白", aliases: ["ALB", "ALBUMIN"], unit: "g/dL" },
  { code: "TP", name: "總蛋白", aliases: ["TP", "TOTAL PROTEIN"], unit: "g/dL" },
  { code: "PHOS", name: "磷", aliases: ["PHOS", "PHOSPHORUS"], unit: "mg/dL" },
  { code: "USG", name: "尿比重", aliases: ["USG", "SG", "尿比重"], unit: "" },
  { code: "UPH", name: "尿液酸鹼", aliases: ["PH", "尿液pH"], unit: "" },
  { code: "UPRO", name: "尿蛋白", aliases: ["PRO", "PROTEIN"], unit: "" },
  { code: "RBC", name: "紅血球", aliases: ["RBC", "紅血球"], unit: "M/µL" },
];

function readNamedExtra(line: string): LabInput & { name: string; unit: string } | null {
  for (const spec of EXTRA_ANALYTES) {
    if (spec.code === "UPH" || spec.aliases.includes("PH")) {
      if (!/尿|USG|SediVue|URINE|pH/i.test(line)) continue;
    }
    const hit = readAliasLine(line, spec.aliases, spec.unit, spec.code, spec.name);
    if (hit) return hit;
  }
  return null;
}

function readLabLine(line: string, spec: CriticalValue): (LabInput & { name: string; unit: string }) | null {
  return readAliasLine(line, spec.aliases, spec.unit, spec.code, spec.name);
}

function readAliasLine(
  line: string,
  aliases: string[],
  defaultUnit: string,
  code: string,
  name: string
): (LabInput & { name: string; unit: string }) | null {
  for (const alias of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^A-Za-z0-9])${escaped}(?:[^A-Za-z0-9]|$)`, "i");
    if (!re.test(line)) continue;
    const qual = line.match(/\b(negative|neg|positive|pos|trace|small|moderate|large|3\+|2\+|1\+)\b/i);
    if (code === "KET" && qual) {
      const token = qual[1].toLowerCase();
      const value = token === "large" || token === "3+" ? 80 : token === "moderate" || token === "2+" ? 40 : 0;
      return { code, name, value, unit: defaultUnit || "mg/dL" };
    }
    const numbers = [...line.matchAll(/[<>]?\s*(\d+(?:\.\d+)?)/g)].map((match) => Number(match[1]));
    const value = numbers.find((n) => n < 100000);
    if (value === undefined) continue;
    const unitMatch = line.match(/mg\/dL|mmol\/L|g\/dL|U\/L|%|K\/µL|K\/uL|10\^3\/µL|mEq\/L/i);
    return {
      code,
      name,
      value,
      unit: unitMatch?.[0] || defaultUnit,
    };
  }
  return null;
}

function parseRecords(text: string): ParsedRecord[] {
  const records: ParsedRecord[] = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const date = line.match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
    if (!date) continue;
    const iso = `${date[1]}-${date[2].padStart(2, "0")}-${date[3].padStart(2, "0")}`;
    let kind: ParsedRecord["kind"] | null = null;
    if (/心絲蟲/.test(line)) kind = "heartworm";
    else if (/跳蚤|体外|體外|蚤/.test(line)) kind = "flea";
    else if (/驅蟲|驱虫|體內蟲/.test(line)) kind = "deworm";
    else if (/疫苗|狂犬|預防針/.test(line)) kind = "vaccine";
    if (!kind) continue;
    const label = line.replace(date[0], "").replace(/[:：]/g, " ").trim().slice(0, 40);
    records.push({ kind, label: label || "預防紀錄", date: iso });
  }
  return records;
}

export function parseCsvLabs(text: string): ParsedLab[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].split(/[,;\t]/).map((cell) => cell.trim().toLowerCase());
  const hasHeader = header.some((cell) => /test|analyte|項目|name|result|value|結果/.test(cell));
  const rows = hasHeader ? lines.slice(1) : lines;
  const nameIdx = hasHeader ? header.findIndex((cell) => /test|analyte|項目|name|assay/.test(cell)) : 0;
  const valueIdx = hasHeader ? header.findIndex((cell) => /result|value|結果|數值/.test(cell)) : 1;
  const unitIdx = hasHeader ? header.findIndex((cell) => /unit|單位/.test(cell)) : 2;
  const rebuilt = rows.map((row) => {
    const cells = row.split(/[,;\t]/).map((cell) => cell.trim());
    const name = cells[nameIdx] || cells[0] || "";
    const value = cells[valueIdx] || cells[1] || "";
    const unit = unitIdx >= 0 ? cells[unitIdx] || "" : "";
    return `${name} ${value} ${unit}`.trim();
  });
  return parseLabs(rebuilt);
}
