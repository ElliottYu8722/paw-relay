import { ADVICE_RANK, type AdviceLevel } from "../../data/dailyThresholds.ts";
import { formatLocalDate } from "../localDate.ts";
import { logDate, shiftDate, type DayPeriod } from "../recordTime.ts";

export type WeightMethod = "kitchen" | "pet" | "hold";
export type AppetitePortion = "all" | "half" | "most_left" | "almost_none";
export type ClumpSize = "small" | "medium" | "large";

export interface DailyLog {
  id: string;
  petId: string;
  date: string;
  species: "cat" | "dog";
  weightG: number | null;
  weightMethod: WeightMethod | null;
  appetite: AppetitePortion | null;
  foodG: number | null;
  waterMl: number | null;
  litterCount: number | null;
  litterSize: ClumpSize | null;
  urineCount: number | null;
  urineBlocked: boolean;
  stoolScore: number | null;
  stoolUnsure?: boolean;
  vomitCount: number | null;
  bcs: number | null;
  bcsScore?: number | null;
  bcsScale?: "band" | "wsava";
  bcsUnsure?: boolean;
  uncertainPet: boolean;
  note: string;
  recordDate?: string;
  period?: DayPeriod;
  exactTime?: string;
  savedAt?: string;
  backfilled?: boolean;
}

export interface DoseCheck {
  petId: string;
  medId: string;
  slot: string;
  date: string;
  done: boolean;
  checkedAt?: string;
}

export interface ThresholdHit {
  id: string;
  level: AdviceLevel;
  text: string;
  ruleId?: string;
}

export interface TokenUse {
  prompt: number;
  output: number;
  total: number;
}

const APPETITE_SCORE: Record<AppetitePortion, number> = {
  all: 10,
  half: 5,
  most_left: 2,
  almost_none: 0,
};

export const APPETITE_LABEL: Record<AppetitePortion, string> = {
  all: "全吃完",
  half: "剩約一半",
  most_left: "剩大半",
  almost_none: "幾乎沒吃",
};

export function toGrams(value: number, unit: "g" | "kg"): number | null {
  if (!Number.isFinite(value) || value < 0) return null;
  return unit === "kg" ? Math.round(value * 1000) : Math.round(value);
}

export function formatWeight(grams: number): string {
  if (grams >= 1000) return `${(grams / 1000).toFixed(2)} kg / ${grams} g`;
  return `${grams} g`;
}

export function appetiteScore(portion: AppetitePortion | null): number | null {
  if (!portion) return null;
  return APPETITE_SCORE[portion];
}

export function blankLog(petId: string, species: "cat" | "dog", date: string): DailyLog {
  return {
    id: `day-${petId}-${date}`,
    petId,
    date,
    species,
    weightG: null,
    weightMethod: null,
    appetite: null,
    foodG: null,
    waterMl: null,
    litterCount: null,
    litterSize: null,
    urineCount: null,
    urineBlocked: false,
    stoolScore: null,
    vomitCount: null,
    bcs: null,
    uncertainPet: false,
    note: "",
  };
}

export function copyYesterday(logs: DailyLog[], petId: string, today: string): DailyLog | null {
  const prior = logs
    .filter((item) => item.petId === petId && logDate(item) < today)
    .sort((a, b) => logDate(b).localeCompare(logDate(a)))[0];
  if (!prior) return null;
  return { ...prior, id: `day-${petId}-${today}`, date: today, recordDate: today, exactTime: "", backfilled: false, savedAt: undefined };
}

export function usableLogs(logs: DailyLog[], petId: string): DailyLog[] {
  return logs
    .filter((item) => item.petId === petId && !item.uncertainPet)
    .sort((a, b) => logDate(a).localeCompare(logDate(b)));
}

function daysBetween(older: string, newer: string): number {
  const a = Date.parse(`${older}T00:00:00`);
  const b = Date.parse(`${newer}T00:00:00`);
  return Math.round((b - a) / 86_400_000);
}

function lowAppetite(portion: AppetitePortion | null): boolean {
  return portion === "most_left" || portion === "almost_none";
}

export function evaluateThresholds(logs: DailyLog[], petId: string): ThresholdHit[] {
  const rows = usableLogs(logs, petId);
  const latest = rows[rows.length - 1];
  if (!latest) return [];
  const hits: ThresholdHit[] = [];

  const weights = rows.filter((item) => item.weightG && item.weightMethod !== "hold");
  const currentWeight = weights[weights.length - 1];
  const weekAgo = [...weights].reverse().find((item) => item !== currentWeight && daysBetween(logDate(item), logDate(currentWeight || latest)) >= 6);
  if (currentWeight?.weightG && weekAgo?.weightG) {
    const change = Math.abs(currentWeight.weightG - weekAgo.weightG) / weekAgo.weightG;
    if (change >= 0.1) {
      hits.push({ id: "WT-WEEK", level: "triage", text: "體重和大約一週前比，變化超過一成。這是草案提醒，不是診斷。" });
    } else if (change >= 0.05) {
      hits.push({ id: "WT-WEEK", level: "recheck", text: "體重和大約一週前比，變化超過半成。這是草案提醒，不是診斷。" });
    }
  }

  let lowStreak = 0;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (!lowAppetite(rows[i].appetite)) break;
    lowStreak += 1;
  }
  if (lowStreak >= 3) hits.push({ id: "AP-LOW", level: "triage", text: "連續三天吃得很少。這是草案提醒，不是診斷。" });
  else if (lowStreak >= 2) hits.push({ id: "AP-LOW", level: "recheck", text: "連續兩天吃得很少。這是草案提醒，不是診斷。" });

  if (latest.species === "cat" && latest.litterCount !== null) {
    const recent = rows.slice(-7).map((item) => item.litterCount).filter((value): value is number => value !== null);
    if (recent.length >= 3) {
      const average = recent.slice(0, -1).reduce((sum, value) => sum + value, 0) / Math.max(1, recent.length - 1);
      if (average >= 2 && latest.litterCount <= average / 2) {
        hits.push({ id: "LITTER-DROP", level: "recheck", text: "今天的貓砂結塊比前幾天少。這是草案提醒，不是診斷。" });
      }
    }
  }

  const vomitToday = latest.vomitCount || 0;
  const vomitYesterday = rows.length >= 2 ? rows[rows.length - 2].vomitCount || 0 : 0;
  if (vomitToday >= 3 || (vomitToday > 0 && vomitYesterday > 0)) {
    hits.push({ id: "VOMIT", level: "triage", text: "嘔吐次數達到草案門檻。這不是診斷。" });
  } else if (vomitToday >= 2) {
    hits.push({ id: "VOMIT", level: "recheck", text: "今天嘔吐超過一次。這是草案提醒，不是診斷。" });
  }

  if (latest.urineBlocked) {
    hits.push({
      id: "URINE-BLOCK",
      level: "triage",
      ruleId: "R04",
      text: "有勾選一直蹲砂盆或尿不出來。請打開急診清單核對，這不是診斷。",
    });
  }
  return hits;
}

export function strongestLevel(levels: AdviceLevel[]): AdviceLevel {
  return levels.reduce<AdviceLevel>((best, level) => (ADVICE_RANK[level] > ADVICE_RANK[best] ? level : best), "watch");
}

/** 規則的嚴重程度優先。AI 不能把建議往下修。 */
export function mergeAdvice(ruleLevel: AdviceLevel, aiLevel: AdviceLevel | null): AdviceLevel {
  if (!aiLevel) return ruleLevel;
  return ADVICE_RANK[aiLevel] > ADVICE_RANK[ruleLevel] ? aiLevel : ruleLevel;
}

export function parseAdviceLevel(value: unknown): AdviceLevel | null {
  if (value === "watch" || value === "recheck" || value === "triage") return value;
  return null;
}

export function trendPoints(logs: DailyLog[], petId: string, days: number, today: string) {
  const start = new Date(`${today}T00:00:00`);
  start.setDate(start.getDate() - (days - 1));
  const from = formatLocalDate(start);
  return usableLogs(logs, petId)
    .filter((item) => logDate(item) >= from && logDate(item) <= today)
    .map((item) => ({
      date: item.date.slice(5),
      weightKg: item.weightG ? Number((item.weightG / 1000).toFixed(3)) : null,
      appetite: appetiteScore(item.appetite),
      waterMl: item.waterMl,
      litter: item.litterCount,
      urine: item.urineCount,
      stool: item.stoolScore,
      vomit: item.vomitCount,
    }));
}

export function doseCompletion(checks: DoseCheck[], petId: string, expectedPerDay: number, days: number): number | null {
  if (expectedPerDay <= 0 || days <= 0) return null;
  const done = checks.filter((item) => item.petId === petId && item.done).length;
  return Math.round((done / (expectedPerDay * days)) * 100);
}

export function nutritionBlurb(input: { ageYears: number | null; weightG: number | null; bcs: number | null }): string {
  const lines = ["一般衛教，不取代獸醫建議。這裡不推薦任何品牌或商品。"];
  if (input.weightG && input.weightG > 0) {
    const kg = input.weightG / 1000;
    const rer = Math.round(70 * kg ** 0.75);
    lines.push(`以現在約 ${formatWeight(input.weightG)} 粗估，靜息熱量大約每天 ${rer} 大卡。實際份量請照獸醫或包裝上的餵食建議，不要自行極端加減。`);
  } else {
    lines.push("先記一次體重，才好用一般公式粗估熱量。");
  }
  if (input.ageYears !== null && input.ageYears < 1) {
    lines.push("未滿一歲的飲食和成犬成貓不同，換糧或減量前先問獸醫。");
  }
  if (input.bcs !== null && input.bcs >= 7) {
    lines.push("體態偏圓時，一般做法是和獸醫一起看份量與零食，不要自己突然大減。");
  } else if (input.bcs !== null && input.bcs <= 3) {
    lines.push("體態偏瘦時，不要自己一直加量，先讓獸醫看過原因。");
  }
  lines.push("換糧用大約一週慢慢混，新糧比例逐日增加。");
  return lines.join("\n");
}

export function buildReminders(input: {
  today: string;
  petId: string;
  prevention: { label: string; nextDue: string }[];
  visits: { clinicName: string; nextFollowUpDate?: string }[];
  meds: { name: string; slots: string[] }[];
  checks: DoseCheck[];
}): { kind: string; text: string }[] {
  const items: { kind: string; text: string }[] = [];
  for (const row of input.prevention) {
    if (!row.nextDue) continue;
    if (row.nextDue <= addDays(input.today, 30)) {
      items.push({ kind: "預防", text: `${row.label} 下次大約 ${row.nextDue}` });
    }
  }
  for (const visit of input.visits) {
    if (visit.nextFollowUpDate && visit.nextFollowUpDate <= addDays(input.today, 30)) {
      items.push({ kind: "回診", text: `${visit.clinicName || "回診"} ${visit.nextFollowUpDate}` });
    }
  }
  for (const med of input.meds) {
    for (const slot of med.slots) {
      const done = input.checks.some((item) => item.petId === input.petId && item.medId === med.name && item.slot === slot && item.date === input.today && item.done);
      if (!done) items.push({ kind: "用藥", text: `今天${slot} ${med.name} 還沒勾` });
    }
  }
  return items;
}

function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + count);
  return formatLocalDate(date);
}

export const APPOINTMENT_TEMPLATE = "想預約\n希望日期：\n時段：\n原因：\n（這只是留言，沒有付款，也不是處方）";

export const DAILY_MAX_OUTPUT_TOKENS = 1024;

export const DAILY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    level: { type: "STRING", enum: ["watch", "recheck", "triage"] },
    text: { type: "STRING" },
  },
  required: ["level", "text"],
};

export function dailyGenerationConfig(): {
  temperature: number;
  responseMimeType: string;
  responseSchema: typeof DAILY_RESPONSE_SCHEMA;
  maxOutputTokens: number;
} {
  return {
    temperature: 0.2,
    responseMimeType: "application/json",
    responseSchema: DAILY_RESPONSE_SCHEMA,
    maxOutputTokens: DAILY_MAX_OUTPUT_TOKENS,
  };
}

export function assessmentPrompt(summary: string, ruleLevel: AdviceLevel, recordDate?: string, today?: string, earlierDay?: string | null): string {
  const dated = earlierDay === null
    ? "沒有更早的可比紀錄。不要和任何日期比較，不要寫相比、昨天、之前。"
    : recordDate
      ? (() => {
          const previous = (earlierDay || shiftDate(recordDate, -1)).slice(5).replace("-", "/");
          const current = recordDate.slice(5).replace("-", "/");
          return recordDate === today
            ? `這次描述的是今天（${current}）。跟 ${previous} 比時寫成日期。`
            : `這次描述的是 ${current}，不是今天。只跟 ${previous} 比，寫成 ${previous} → ${current}。禁止寫今天、昨天、昨日、今日。`;
        })()
      : "";
  return `你是寵物日常紀錄的描述助手。只描述數字和變化，不要下診斷，不要寫病名，不要寫藥名。
不要寫一切正常、沒事、不用擔心。
便便軟硬分數是 1 到 7 的軟硬程度，不是排便次數。體態分數是 1 到 9，不是次數。不要把這些分數說成次數。
${dated}
分數和次數已由程式寫成完整句子。不要重寫分數，不要把分數寫成比例或分式，例如 3比7 或 5/7。text 只加一句短的白話觀察。
規則已經給出最低建議：${ruleLevel}。你不能把它改得更輕。建議那一句由程式自己寫，text 只寫變化說明。
變化說明最多 3 句。每一句都要寫完，並以句號結尾。不要在詞的中間停下，不要留下沒有句號的半句。
只回 JSON：{"level":"watch|recheck|triage","text":"完整句子。"}
level 只能是 watch、recheck、triage。
紀錄：${summary}`;
}

export function readUsage(body: { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number } }): TokenUse | null {
  const usage = body.usageMetadata;
  if (!usage) return null;
  return {
    prompt: usage.promptTokenCount || 0,
    output: usage.candidatesTokenCount || 0,
    total: usage.totalTokenCount || 0,
  };
}

export function demoWeek(today = "2026-12-08"): DailyLog[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    const log = blankLog("demo-cat", "cat", date);
    log.weightG = 4300 - index * 40;
    log.weightMethod = "pet";
    log.appetite = index < 2 ? "all" : index < 4 ? "half" : "almost_none";
    log.litterCount = index === 6 ? 1 : 4;
    log.litterSize = "medium";
    log.vomitCount = index === 2 ? 1 : index >= 5 ? 2 : 0;
    log.waterMl = 180;
    log.stoolScore = [2, 3, 2, 4, 3, 2, 2][index];
    log.bcs = [5, 5, 6, 5, 6, 5, 5][index];
    log.urineBlocked = index === 6;
    return log;
  });
}

export const PENDING_RULES_KEY = "paw-pending-rules";
