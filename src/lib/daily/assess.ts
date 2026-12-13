import { filterOwnerText } from "../ai/safety.ts";
import { ADVICE_LABEL, ADVICE_RANK, type AdviceLevel } from "../../data/dailyThresholds.ts";
import { logDate, shiftDate } from "../recordTime.ts";
import { APPETITE_LABEL, assessmentPrompt, dailyGenerationConfig, parseAdviceLevel, readUsage, strongestLevel, type DailyLog, type ThresholdHit, type TokenUse } from "./model.ts";

export function ruleLevel(hits: ThresholdHit[]): AdviceLevel {
  return strongestLevel(hits.map((item) => item.level));
}

export function assessmentSummary(logs: DailyLog[]): string {
  return logs
    .map((item) => {
      const bits = [
        logDate(item),
        item.weightG ? `體重${item.weightG}g${item.weightMethod === "hold" ? "估計" : ""}` : "",
        item.appetite && APPETITE_LABEL[item.appetite] ? `食慾${APPETITE_LABEL[item.appetite]}` : "",
        item.waterMl ? `水${item.waterMl}ml` : "",
        item.litterCount !== null ? `結塊${item.litterCount}` : "",
        item.urineCount !== null ? `尿尿${item.urineCount}` : "",
        item.urineBlocked ? "尿不出來" : "",
        item.stoolScore ? `便便軟硬分數 ${item.stoolScore}/7（1 乾硬、2 理想、7 水狀；不是次數）` : "",
        item.vomitCount ? `吐${item.vomitCount}次` : "",
        (item.bcsScore ?? item.bcs) ? `體態分數 ${item.bcsScore ?? item.bcs}/9（不是次數）` : "",
      ].filter(Boolean);
      return bits.join(" ");
    })
    .join("\n");
}

export function logsOnOrBefore(logs: DailyLog[], recordDate: string): DailyLog[] {
  return logs.filter((item) => logDate(item) <= recordDate).sort((a, b) => logDate(a).localeCompare(logDate(b)));
}

function shortDay(day: string): string {
  const [, month, date] = day.split("-");
  return `${month}/${date}`;
}

function scoreArrow(name: string, previousDay: string, previous: number | null, recordDay: string, current: number | null, scale: string): string {
  const left = shortDay(previousDay);
  const right = shortDay(recordDay);
  if (previous == null && current == null) return "";
  if (previous == null) return `${name}：${right} 是 ${current} 分（${scale}）。${left} 沒有這項。`;
  if (current == null) return `${name}：${left} 是 ${previous} 分，${right} 沒有記（${scale}）。`;
  return `${name}：${left} 是 ${previous} 分 → ${right} 是 ${current} 分（${scale}）。`;
}

function countArrow(name: string, previousDay: string, previous: number | null, recordDay: string, current: number | null, unit: string): string {
  const left = shortDay(previousDay);
  const right = shortDay(recordDay);
  if (previous == null && current == null) return "";
  if (previous == null) return `${name}：${right} 是 ${current} ${unit}。${left} 沒有這項。`;
  if (current == null) return `${name}：${left} 是 ${previous} ${unit}，${right} 沒有記。`;
  return `${name}：${left} 是 ${previous} ${unit} → ${right} 是 ${current} ${unit}。`;
}

function labelArrow(name: string, previousDay: string, previous: string, recordDay: string, current: string): string {
  if (!previous && !current) return "";
  const left = shortDay(previousDay);
  const right = shortDay(recordDay);
  if (!previous) return `${name}：${right} 是 ${current}。${left} 沒有這項。`;
  if (!current) return `${name}：${left} 是 ${previous}，${right} 沒有記。`;
  return `${name}：${left} 是 ${previous} → ${right} 是 ${current}。`;
}

/** The closest earlier log, not the calendar day before. */
export function earlierRecord(logs: DailyLog[], recordDate: string): DailyLog | null {
  return logs
    .filter((item) => logDate(item) < recordDate)
    .sort((a, b) => logDate(b).localeCompare(logDate(a)))[0] || null;
}

/** Saving one day can change the next recorded day's comparison. Never walk past that day. */
export function affectedRecordDays(logs: DailyLog[], savedDate: string): string[] {
  const next = logs
    .map((item) => logDate(item))
    .filter((day) => day > savedDate)
    .sort()[0];
  return next ? [savedDate, next] : [savedDate];
}

export function hasScoredFields(log: DailyLog | null | undefined): boolean {
  if (!log) return false;
  return [log.stoolScore, log.bcs, log.bcsScore, log.appetite, log.weightG, log.waterMl, log.litterCount, log.urineCount, log.vomitCount].some((value) => value != null);
}

/** Drop a model line that compares dates when this save has nothing to compare. */
export function withoutDateComparison(text: string): string {
  return text
    .split("\n")
    .filter((line) => line.trim() && !/相比|比較|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{1,2}\/\d{1,2}/.test(line))
    .join("\n");
}

/** Scores are written here so the model cannot turn them into ratios. */
export function scoreChangeSentences(logs: DailyLog[], recordDate: string): string {
  const current = logs.find((item) => logDate(item) === recordDate);
  if (!hasScoredFields(current)) return "";
  const previous = earlierRecord(logs, recordDate);
  if (!previous) return "之前沒有紀錄。";
  const previousDay = logDate(previous);
  const species = current?.species || previous.species;
  const lines = [
    scoreArrow("便便軟硬", previousDay, previous.stoolScore, recordDate, current?.stoolScore ?? null, "滿分 7，2 分最理想"),
    scoreArrow(
      "體態",
      previousDay,
      previous.bcsScore ?? previous.bcs,
      recordDate,
      current?.bcsScore ?? current?.bcs ?? null,
      species === "dog" ? "滿分 9，4 或 5 分最理想" : "滿分 9，5 分最理想"
    ),
    labelArrow("食慾", previousDay, appetiteName(previous.appetite), recordDate, appetiteName(current?.appetite ?? null)),
    countArrow("體重", previousDay, previous.weightG, recordDate, current?.weightG ?? null, "克"),
    countArrow("喝水", previousDay, previous.waterMl, recordDate, current?.waterMl ?? null, "毫升"),
    countArrow("結塊", previousDay, previous.litterCount, recordDate, current?.litterCount ?? null, "個"),
    countArrow("尿尿", previousDay, previous.urineCount, recordDate, current?.urineCount ?? null, "次"),
    countArrow("嘔吐", previousDay, previous.vomitCount, recordDate, current?.vomitCount ?? null, "次"),
  ];
  return lines.filter(Boolean).join("\n");
}

function appetiteName(value: DailyLog["appetite"] | null): string {
  if (!value) return "";
  return APPETITE_LABEL[value] || "";
}

/** Drop model lines that restate a score as a ratio or fraction. */
export function stripScoreRestatement(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/\d+\s*比\s*\d+|\d+\s*\/\s*\d+|分數為/.test(line))
    .join("\n");
}

/** A back-dated note must not speak as if that day were today. */
export function phraseForRecordDate(text: string, recordDate: string, today: string): string {
  if (!recordDate || recordDate === today) return text;
  const previous = shortDay(shiftDate(recordDate, -1));
  const current = shortDay(recordDate);
  return text.replace(/昨天|昨日/g, previous).replace(/今天|今日/g, current);
}

export function localAdvice(hits: ThresholdHit[]): { level: AdviceLevel; text: string } {
  const level = ruleLevel(hits);
  const text = hits.length ? hits.map((item) => item.text).join("\n") : "這幾天的紀錄沒有踩到草案門檻。可以繼續觀察。";
  return { level, text };
}

const REASSURANCE = /一切正常|沒事|不用擔心|沒問題|都很好|不必緊張/;

/** 沒有句號的半句丟掉，例如被截斷的「達到最低」。 */
export function completeSentences(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[。！？!?])/))
    .map((line) => line.trim())
    .filter((line) => line && /[。！？!?]$/.test(line))
    .join("\n");
}

export function stripReassurance(text: string, level: AdviceLevel): string {
  if (level === "watch") return text;
  return text
    .split("\n")
    .filter((line) => !REASSURANCE.test(line))
    .join("\n")
    .trim();
}

/** The sentence under the rule label must not say the opposite of that label. */
export function withoutContradiction(text: string, level: AdviceLevel): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      if (level === "watch" && /建議打開急診清單|建議近期回診/.test(line)) return false;
      if (level !== "watch" && /沒有踩到草案門檻|可以繼續觀察/.test(line)) return false;
      return true;
    })
    .join("\n");
}

export function applyAiAdvice(
  hits: ThresholdHit[],
  ai: { level: AdviceLevel | null; text: string } | null
): { level: AdviceLevel; text: string; detailKind: "rules" | "changes" } {
  const base = localAdvice(hits);
  const rules = { level: base.level, text: base.text, detailKind: "rules" as const };
  if (!ai?.text.trim() || !ai.level) return rules;
  if (ADVICE_RANK[ai.level] < ADVICE_RANK[base.level]) return rules;
  const filtered = filterOwnerText(ai.text);
  const finished = completeSentences(filtered.text.startsWith("這段不能顯示") ? "" : filtered.text);
  const change = withoutContradiction(stripReassurance(finished, base.level), base.level);
  if (!change) return rules;
  return { level: base.level, text: change, detailKind: "changes" };
}

/** Pull a daily assessment object out of messy model text. Invalid input yields no level. */
export function parseDailyModelText(raw: string): { level: AdviceLevel | null; text: string } {
  let source = raw.replace(/```(?:json)?/gi, " ").trim();
  source = source.replace(/"\s*\.(?:trim|trimStart|trimEnd|strip|toString)\(\)/g, '"');
  source = source.replace(/\}\s*\.(?:trim|trimStart|trimEnd|strip|toString)\(\)/g, "}");
  source = source.replace(/,\s*([}\]])/g, "$1");
  const slice = firstJsonObject(source);
  if (!slice) return { level: null, text: "" };
  try {
    const parsed = JSON.parse(slice) as { level?: unknown; text?: unknown };
    const level = parseAdviceLevel(parsed.level);
    if (!level) return { level: null, text: "" };
    return { level, text: typeof parsed.text === "string" ? parsed.text : "" };
  } catch {
    return { level: null, text: "" };
  }
}

function firstJsonObject(source: string): string | null {
  const start = source.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let quote = false;
  let escape = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escape) {
        escape = false;
        continue;
      }
      if (char === "\\") {
        escape = true;
        continue;
      }
      if (char === '"') quote = false;
      continue;
    }
    if (char === '"') {
      quote = true;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

function comparisonDay(logs: DailyLog[], recordDate?: string): string | null | undefined {
  if (!recordDate) return undefined;
  const current = logs.find((item) => logDate(item) === recordDate);
  const earlier = earlierRecord(logs, recordDate);
  if (!hasScoredFields(current) || !earlier) return null;
  return logDate(earlier);
}

export async function askDailyAi(logs: DailyLog[], level: AdviceLevel, recordDate?: string, today?: string): Promise<{ level: AdviceLevel | null; text: string; tokens: TokenUse | null; unavailable: boolean }> {
  if (typeof localStorage !== "undefined" && localStorage.getItem("paw-demo-on") === "1") {
    return { level: "triage", text: "這週吃得變少，最後一天有勾選尿不出來。", tokens: { prompt: 0, output: 0, total: 0 }, unavailable: false };
  }
  try {
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: assessmentPrompt(assessmentSummary(logs), level, recordDate, today, comparisonDay(logs, recordDate)) }] }],
        generationConfig: dailyGenerationConfig(),
      }),
    });
    const body = (await response.json()) as {
      error?: string;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const tokens = readUsage(body);
    if (tokens) console.info(`daily tokens in ${tokens.prompt} out ${tokens.output}`);
    if (!response.ok || body.error) return { level: null, text: "", tokens, unavailable: true };
    const raw = body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
    const parsed = parseDailyModelText(raw);
    return { level: parsed.level, text: parsed.text, tokens, unavailable: false };
  } catch {
    return { level: null, text: "", tokens: null, unavailable: true };
  }
}

export function adviceSentence(level: AdviceLevel): string {
  return ADVICE_LABEL[level];
}

/** Plain saves stay quiet. The emergency or recheck line appears only when a rule actually fired. */
export function saveToastBody(level: AdviceLevel, hitCount: number): string {
  if (hitCount <= 0 || level === "watch") return "";
  return ADVICE_LABEL[level];
}
