import assert from "node:assert/strict";
import test from "node:test";
import { ADVICE_LABEL, DAILY_THRESHOLDS } from "../../data/dailyThresholds.ts";
import { filterOwnerText } from "../ai/safety.ts";
import { affectedRecordDays, applyAiAdvice, assessmentSummary, completeSentences, logsOnOrBefore, parseDailyModelText, phraseForRecordDate, scoreChangeSentences, stripScoreRestatement, withoutDateComparison } from "./assess.ts";
import { clearDemoDaily, clearStaleDemo, DEMO_FLAG, demoBootAction, loadBag, saveAssessment, startDemoDaily } from "./store.ts";
import {
  assessmentPrompt,
  copyYesterday,
  DAILY_RESPONSE_SCHEMA,
  dailyGenerationConfig,
  demoWeek,
  doseCompletion,
  evaluateThresholds,
  formatWeight,
  mergeAdvice,
  nutritionBlurb,
  toGrams,
  trendPoints,
  blankLog,
  buildReminders,
  type DailyLog,
} from "./model.ts";

test("weight is stored as whole grams and shown with kilograms", () => {
  assert.equal(toGrams(4.35, "kg"), 4350);
  assert.equal(toGrams(4350, "g"), 4350);
  assert.equal(formatWeight(4350), "4.35 kg / 4350 g");
  assert.equal(formatWeight(850), "850 g");
});

test("draft thresholds flag a week of poor eating, vomit, litter drop and R04", () => {
  assert.ok(DAILY_THRESHOLDS.every((item) => item.reviewNote.includes("草案，待學姐/仁雋確認")));
  const hits = evaluateThresholds(demoWeek(), "demo-cat");
  const ids = hits.map((item) => item.id);
  assert.ok(ids.includes("AP-LOW"));
  assert.ok(ids.includes("VOMIT"));
  assert.ok(ids.includes("URINE-BLOCK"));
  assert.equal(hits.find((item) => item.id === "URINE-BLOCK")?.ruleId, "R04");
  assert.equal(mergeAdvice("triage", "watch"), "triage");
  const merged = applyAiAdvice(hits, { level: "watch", text: "一切正常。可能是尿道阻塞，給 Amoxicillin。" });
  assert.equal(merged.level, "triage");
  assert.equal(merged.detailKind, "rules");
  assert.match(merged.text, /蹲砂盆|尿不出來/);
  assert.match(merged.text, /吃得很少/);
  assert.doesNotMatch(merged.text, /一切正常|尿道阻塞|Amoxicillin/);
  const kept = applyAiAdvice(
    [{ id: "AP-LOW", level: "recheck", text: "連續兩天吃得很少。這是草案提醒，不是診斷。" }],
    { level: "recheck", text: "不用擔心。食量比前兩天少。達到最低" }
  );
  assert.equal(kept.level, "recheck");
  assert.equal(kept.detailKind, "changes");
  assert.equal(kept.text, "食量比前兩天少。");
  assert.equal(completeSentences("體重比上週少。達到最低"), "體重比上週少。");
  assert.match(assessmentPrompt("體重", "triage"), /句號結尾/);
  assert.equal(dailyGenerationConfig().maxOutputTokens, 1024);
  assert.equal(dailyGenerationConfig().responseMimeType, "application/json");
  assert.deepEqual(dailyGenerationConfig().responseSchema, DAILY_RESPONSE_SCHEMA);
});

test("daily model text tolerates fences and trailing trim junk", () => {
  const fenced = parseDailyModelText('```json\n{"level":"watch","text":"食量比前兩天少。"}.trim()\n```');
  assert.equal(fenced.level, "watch");
  assert.equal(fenced.text, "食量比前兩天少。");
  const inside = parseDailyModelText('{"level":"recheck","text":"結塊變少。".trim()}');
  assert.equal(inside.level, "recheck");
  assert.equal(inside.text, "結塊變少。");
  assert.deepEqual(parseDailyModelText('{"level":"fine","text":"食量變少。"}'), { level: null, text: "" });
  assert.deepEqual(parseDailyModelText("不是 JSON"), { level: null, text: "" });
  const lighter = applyAiAdvice(
    [{ id: "URINE-BLOCK", level: "triage", ruleId: "R04", text: "有勾選一直蹲砂盆或尿不出來。請打開急診清單核對，這不是診斷。" }],
    parseDailyModelText('{"level":"watch","text":"食量比前兩天少。".trim()}')
  );
  assert.equal(lighter.level, "triage");
  assert.match(lighter.text, /急診清單/);
  assert.doesNotMatch(lighter.text, /食量比前兩天少/);
});

test("daily prompt names stool and body scores instead of counts", () => {
  const log = blankLog("p", "cat", "2026-12-09");
  log.stoolScore = 4;
  log.bcs = 6;
  const summary = assessmentSummary([log]);
  assert.match(summary, /便便軟硬分數 4\/7（1 乾硬、2 理想、7 水狀；不是次數）/);
  assert.match(summary, /體態分數 6\/9（不是次數）/);
  const prompt = assessmentPrompt(summary, "watch");
  assert.match(prompt, /不是排便次數/);
  assert.match(prompt, /不要把這些分數說成次數/);
});

test("demo seed dates are relative to the given today and the note stays on that day", () => {
  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
    configurable: true,
  });
  startDemoDaily("pet-1", "2026-12-10");
  const bag = loadBag();
  assert.equal(bag.logs[0]?.date, "2026-12-04");
  assert.equal(bag.logs.at(-1)?.date, "2026-12-10");
  assert.equal(bag.assessments.length, 1);
  assert.equal(bag.assessments[0]?.recordDate, "2026-12-10");
});

test("re-saving the same day replaces the daily assessment", () => {
  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
    configurable: true,
  });
  const row = { petId: "p", recordDate: "2026-12-09", at: "2026-12-09T10:00:00", level: "watch" as const, text: "第一。", ruleIds: [], tokens: null };
  saveAssessment(row);
  saveAssessment({ ...row, at: "2026-12-09T11:00:00", level: "recheck", text: "第二。" });
  saveAssessment({ ...row, recordDate: "2026-12-08", at: "2026-12-08T09:00:00", text: "另一天。" });
  const rows = loadBag().assessments.filter((item) => item.petId === "p");
  assert.equal(rows.length, 2);
  assert.equal(rows.find((item) => item.recordDate === "2026-12-09")?.text, "第二。");
});

test("score changes are written as dates and points, not ratios", () => {
  const earlier = blankLog("p", "cat", "2026-12-08");
  earlier.stoolScore = 5;
  earlier.bcs = 6;
  earlier.appetite = "all";
  earlier.waterMl = 180;
  const day = blankLog("p", "cat", "2026-12-09");
  day.stoolScore = 3;
  day.bcs = 5;
  day.appetite = "almost_none";
  day.waterMl = 90;
  const text = scoreChangeSentences([earlier, day], "2026-12-09");
  assert.match(text, /便便軟硬：12\/08 是 5 分 → 12\/09 是 3 分（滿分 7，2 分最理想）/);
  assert.match(text, /體態：12\/08 是 6 分 → 12\/09 是 5 分（滿分 9，5 分最理想）/);
  assert.match(text, /食慾：12\/08 是 全吃完 → 12\/09 是 幾乎沒吃/);
  assert.match(text, /喝水：12\/08 是 180 毫升 → 12\/09 是 90 毫升/);
  assert.doesNotMatch(text, /比7|\/7|分數為|almost_none/);
  const dog = blankLog("p", "dog", "2026-12-09");
  dog.bcs = 4;
  const dogBefore = blankLog("p", "dog", "2026-12-08");
  dogBefore.bcs = 6;
  assert.match(scoreChangeSentences([dogBefore, dog], "2026-12-09"), /體態：12\/08 是 6 分 → 12\/09 是 4 分（滿分 9，4 或 5 分最理想）/);
  assert.equal(scoreChangeSentences([day], "2026-12-09"), "之前沒有紀錄。");
  const blank = blankLog("p", "cat", "2026-12-10");
  assert.equal(scoreChangeSentences([blank], "2026-12-10"), "");
  assert.equal(scoreChangeSentences([day, blank], "2026-12-10"), "");
  assert.equal(withoutDateComparison("與 12月9日相比，便便差不多。\n喝水變少。"), "喝水變少。");
  const quiet = assessmentPrompt("2026-12-10 沒有分數", "watch", "2026-12-10", "2026-12-10", null);
  assert.match(quiet, /不要和任何日期比較/);
  assert.doesNotMatch(quiet, /→/);
  assert.equal(stripScoreRestatement("12/08到12/09期間，便便軟硬分數為3比7。\n食慾比前一天差。"), "食慾比前一天差。");
  assert.equal(stripScoreRestatement("12/07比12/08的便便軟硬分數為5/7"), "");
  assert.equal(demoBootAction("1"), "keep");
  assert.equal(demoBootAction(null), "clear");
});

function sentencesInOrder(logs: DailyLog[], order: string[]): Record<string, string> {
  const saved: DailyLog[] = [];
  const text: Record<string, string> = {};
  for (const day of order) {
    const log = logs.find((item) => item.date === day);
    if (!log) throw new Error(day);
    const index = saved.findIndex((item) => item.date === day);
    if (index >= 0) saved[index] = log;
    else saved.push(log);
    for (const affected of affectedRecordDays(saved, day)) {
      text[affected] = scoreChangeSentences(saved, affected);
    }
  }
  return text;
}

test("newest-first entry produces the same comparisons as oldest-first", () => {
  const days = ["2026-12-08", "2026-12-09", "2026-12-10"];
  const stools = [5, 3, 2];
  const logs = days.map((date, index) => {
    const log = blankLog("p", "cat", date);
    log.stoolScore = stools[index];
    return log;
  });
  const newest = sentencesInOrder(logs, ["2026-12-10", "2026-12-09", "2026-12-08"]);
  const oldest = sentencesInOrder(logs, ["2026-12-08", "2026-12-09", "2026-12-10"]);
  assert.deepEqual(newest, oldest);
  assert.equal(newest["2026-12-08"], "之前沒有紀錄。");
  assert.match(newest["2026-12-09"], /便便軟硬：12\/08 是 5 分 → 12\/09 是 3 分（滿分 7，2 分最理想）/);
  assert.match(newest["2026-12-10"], /便便軟硬：12\/09 是 3 分 → 12\/10 是 2 分（滿分 7，2 分最理想）/);
  assert.deepEqual(affectedRecordDays(logs, "2026-12-08"), ["2026-12-08", "2026-12-09"]);
  const skipped = sentencesInOrder([logs[0], logs[2]], ["2026-12-10", "2026-12-08"]);
  assert.match(skipped["2026-12-10"], /便便軟硬：12\/08 是 5 分 → 12\/10 是 2 分/);
  assert.doesNotMatch(skipped["2026-12-10"], /前一天沒有紀錄/);
  assert.equal(skipped["2026-12-08"], "之前沒有紀錄。");
});

test("a back-dated assessment compares that day with the day before", () => {
  const earlier = blankLog("p", "cat", "2026-12-08");
  earlier.stoolScore = 3;
  const day = blankLog("p", "cat", "2026-12-09");
  day.stoolScore = 2;
  const later = blankLog("p", "cat", "2026-12-10");
  later.stoolScore = 4;
  const window = logsOnOrBefore([later, earlier, day], "2026-12-09");
  assert.deepEqual(window.map((item) => item.date), ["2026-12-08", "2026-12-09"]);
  const summary = assessmentSummary(window);
  assert.match(summary, /2026-12-08/);
  assert.match(summary, /2026-12-09/);
  assert.doesNotMatch(summary, /2026-12-10|今天|昨天/);
  const prompt = assessmentPrompt(summary, "watch", "2026-12-09", "2026-12-10");
  assert.match(prompt, /12\/08 → 12\/09/);
  assert.match(prompt, /不是今天/);
  assert.match(prompt, /不要把分數寫成比例或分式/);
  assert.doesNotMatch(prompt, /這次描述的是今天/);
  const labeled = phraseForRecordDate("便便軟硬分數從昨天 3 降至今天 2。", "2026-12-09", "2026-12-10");
  assert.equal(labeled, "便便軟硬分數從12/08 3 降至12/09 2。");
  assert.doesNotMatch(labeled, /今天|昨天/);
});

test("three complete sentences stay complete after the owner filter", () => {
  const raw = "體重比上週少。喝水變少。結塊也變少。";
  const shown = completeSentences(filterOwnerText(raw).text);
  assert.deepEqual(shown.split("\n"), ["體重比上週少。", "喝水變少。", "結塊也變少。"]);
  const cut = completeSentences(filterOwnerText("體重比上週少。喝水變少。達到最低").text);
  assert.deepEqual(cut.split("\n"), ["體重比上週少。", "喝水變少。"]);
  const safe = filterOwnerText("體重比上週少。可能是急性膀胱炎。喝水變少。");
  assert.doesNotMatch(safe.text, /膀胱炎/);
  assert.match(completeSentences(safe.text), /體重比上週少。/);
  assert.match(completeSentences(safe.text), /喝水變少。/);
});

test("advice text never contradicts the rule level, and leaving demo clears the daily flag", () => {
  const quiet = applyAiAdvice([], { level: "triage", text: "建議打開急診清單。沒有踩到草案門檻。" });
  assert.equal(quiet.level, "watch");
  assert.match(quiet.text, /沒有踩到草案門檻/);
  assert.doesNotMatch(`${ADVICE_LABEL[quiet.level]}\n${quiet.text}`, /建議打開急診清單[\s\S]*沒有踩到草案門檻/);
  const loud = applyAiAdvice(
    [{ id: "URINE-BLOCK", level: "triage", ruleId: "R04", text: "有勾選一直蹲砂盆或尿不出來。請打開急診清單核對，這不是診斷。" }],
    { level: "triage", text: "沒有踩到草案門檻。可以繼續觀察。" }
  );
  assert.equal(loud.level, "triage");
  assert.match(loud.text, /急診清單/);
  assert.doesNotMatch(loud.text, /沒有踩到草案門檻/);

  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
    configurable: true,
  });
  startDemoDaily("pet-1");
  assert.equal(localStorage.getItem(DEMO_FLAG), "1");
  assert.ok(localStorage.getItem("paw_daily_demo_v1"));
  clearStaleDemo(true);
  assert.equal(localStorage.getItem(DEMO_FLAG), "1");
  clearStaleDemo(false);
  assert.equal(localStorage.getItem(DEMO_FLAG), null);
  assert.equal(localStorage.getItem("paw_daily_demo_v1"), null);
  startDemoDaily("pet-1");
  clearDemoDaily();
  assert.equal(localStorage.getItem(DEMO_FLAG), null);
  assert.equal(localStorage.getItem("paw_daily_demo_v1"), null);
});

test("yesterday copy, trends skip uncertain pets, and reminders stay inside the app", () => {
  const logs = demoWeek();
  const copied = copyYesterday(logs, "demo-cat", "2026-12-09");
  assert.equal(copied?.date, "2026-12-09");
  assert.equal(copied?.appetite, "almost_none");
  const hidden = logs.map((item) => ({ ...item, uncertainPet: true }));
  assert.equal(trendPoints(hidden, "demo-cat", 7, "2026-12-08").length, 0);
  const reminders = buildReminders({
    today: "2026-12-08",
    petId: "p",
    prevention: [{ label: "狂犬病疫苗", nextDue: "2026-12-20" }],
    visits: [{ clinicName: "快樂動物醫院", nextFollowUpDate: "2026-12-15" }],
    meds: [{ name: "點眼", slots: ["早上", "晚上"] }],
    checks: [{ petId: "p", medId: "點眼", slot: "早上", date: "2026-12-08", done: true }],
  });
  assert.match(reminders.map((item) => item.text).join("\n"), /狂犬病疫苗/);
  assert.match(reminders.map((item) => item.text).join("\n"), /晚上/);
  assert.equal(doseCompletion([{ petId: "p", medId: "點眼", slot: "早上", date: "2026-12-08", done: true }], "p", 2, 1), 50);
  assert.match(nutritionBlurb({ ageYears: 4, weightG: 4350, bcs: 7 }), /一般衛教/);
  assert.doesNotMatch(nutritionBlurb({ ageYears: 4, weightG: 4350, bcs: 5 }), /皇家|希爾思/);
});
