import assert from "node:assert/strict";
import test from "node:test";
import { evaluateTriage } from "../triage.ts";
import { keepKnownIds } from "./catalog.ts";
import { SYMPTOM_PROMPT, messageForGeminiHttp } from "./gemini.ts";
import { finalizeSymptomMatch } from "./match.ts";
import { mockMatchSymptoms, mockProvider } from "./mock.ts";
import { acceptPhotoTicks } from "./photoTicks.ts";
import { filterOwnerText, keepStructuredField, tightenPlainSummary } from "./safety.ts";

test("a retired model answers in plain words", () => {
  const message = messageForGeminiHttp(404);
  assert.ok(message);
  assert.match(message, /急診清單照常可用/);
  assert.doesNotMatch(message, /generateContent|no longer available|404/);
});

test("owner filter strips disease names and dosing", () => {
  const filtered = filterOwnerText("觀察到呼吸很吃力。可能是急性膀胱炎。建議 Amoxicillin 每日2次。");
  assert.equal(filtered.stripped, true);
  assert.match(filtered.text, /呼吸很吃力/);
  assert.doesNotMatch(filtered.text, /膀胱炎|Amoxicillin|每日2次|診斷/);
});

test("mock maps a spoken description onto rule ids only", () => {
  const match = mockMatchSymptoms("牠一直喘、躺著不動");
  assert.deepEqual(match.ruleIds.sort(), ["R01", "R02"]);
  assert.deepEqual(match.toxinIds, []);
  assert.equal(keepKnownIds(["R01", "膀胱炎", "NOPE"], new Set(["R01"])).join(), "R01");
});

test("rules still decide the light after AI pre-ticks", async () => {
  const match = await mockProvider.matchSymptoms("牠一直喘、躺著不動");
  const result = evaluateTriage({ species: "dog", yesIds: match.ruleIds, toxinIds: match.toxinIds });
  assert.equal(result.level, "red");
  assert.ok(result.triggered.every((item) => item.id === "R01" || item.id === "R02"));
  const summary = await mockProvider.previsitSummary({
    speciesLabel: "狗",
    levelLabel: result.title,
    story: "牠一直喘、躺著不動",
    triggers: result.triggered.map((item) => ({ id: item.id, text: item.ownerText })),
    labs: [],
    records: [],
  });
  assert.equal(summary.source, "mock");
  assert.doesNotMatch(summary.text, /膀胱炎|Amoxicillin|每日2次/);
  assert.match(summary.text, /喘|R01/);
});

test("short document fields stay visible", () => {
  assert.equal(keepStructuredField("貓"), "貓");
  assert.equal(keepStructuredField("4.2"), "4.2");
  assert.equal(keepStructuredField("2026/12/05"), "2026/12/05");
  assert.equal(keepStructuredField("快樂動物醫院"), "快樂動物醫院");
  assert.equal(keepStructuredField("急性膀胱炎"), "");
  assert.doesNotMatch(keepStructuredField("貓"), /這段不能顯示/);
});

test("breathing plus lying still matches both red items once", () => {
  const text = "我家貓一直喘，嘴巴張開，躺著不太動";
  const matched = finalizeSymptomMatch(text, ["R01", "R01"], []);
  assert.deepEqual(matched.ruleIds, ["R01", "R02"]);
  assert.match(SYMPTOM_PROMPT, /寧可/);
  assert.match(SYMPTOM_PROMPT, /躺著不太動/);
  assert.match(SYMPTOM_PROMPT, /R01","R02/);
});

test("plain summary drops invented names and extra advice", () => {
  const source = "多休息。";
  const tightened = tightenPlainSummary("Fraser 今天看過了。請隨時留意排尿情形。多休息。", source, "布丁");
  assert.match(tightened.text, /多休息/);
  assert.doesNotMatch(tightened.text, /Fraser|排尿|請隨時/);
  assert.equal(tightened.stripped, true);
});

test("photo ticks keep only catalog ids and drop disease captions", async () => {
  const ticks = acceptPhotoTicks({
    ruleIds: ["R06", "膀胱炎", "NOPE"],
    toxinIds: ["TX-HUMAN", "nope"],
    caption: "看到紅色的血。可能是急性膀胱炎。",
  });
  assert.deepEqual(ticks.ruleIds, ["R06"]);
  assert.deepEqual(ticks.toxinIds, ["TX-HUMAN"]);
  assert.doesNotMatch(ticks.caption, /膀胱炎/);
  const fromMock = await mockProvider.matchPhoto("data:image/jpeg;base64,bleed");
  assert.deepEqual(fromMock.ruleIds, ["R06"]);
  assert.equal(fromMock.source, "mock");
  const kept = fromMock.ruleIds.filter((id) => id !== "R06");
  const light = evaluateTriage({ species: "dog", yesIds: kept, toxinIds: [] });
  assert.notEqual(light.level, "red");
});

test("plain rewrite drops a diagnosis the vet typed", async () => {
  const plain = await mockProvider.plainOwnerSummary("診斷急性膀胱炎，Amoxicillin 50mg 每日2次。");
  assert.doesNotMatch(plain.text, /膀胱炎|Amoxicillin|50mg|每日2次/);
  assert.equal(plain.stripped, true);
});
