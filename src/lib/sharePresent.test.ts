import assert from "node:assert/strict";
import test from "node:test";
import { labelFor } from "./ai/catalog.ts";
import { buildComplaint, presentShare, toggleMulti } from "./sharePresent.ts";

test("share card uses Chinese labels instead of bare ids", () => {
  const view = presentShare({
    v: 1,
    kind: "previsit",
    at: "2026-12-08T02:00:00.000Z",
    level: "red",
    pet: { name: "布丁", species: "cat", sex: "male", neutered: null, ageYears: 4, weightKg: 4.2 },
    complaint: "一直蹲砂盆",
    triggers: [
      { id: "R09", text: "R09" },
      { id: "TX-HUMAN", text: "TX-HUMAN" },
    ],
    aiSummary: "飼主提到 R09\\n以及 TX-HUMAN",
    photoIds: ["abc"],
    photoNote: "",
  });
  assert.equal(view.badge.label, "紅");
  assert.match(view.time, /2026/);
  assert.equal(view.triggers[0].label, labelFor("R09"));
  assert.notEqual(view.triggers[1].label, "TX-HUMAN");
  assert.ok(view.summaryLines.length >= 2);
  assert.ok(view.summaryLines.every((line) => !line.includes("R09") && !line.includes("TX-HUMAN")));
  assert.deepEqual(view.photoIds, ["abc"]);
});

test("other notes join the complaint and multi-select keeps both answers", () => {
  const complaint = buildComplaint("不太吃", [
    { open: true, text: "可能是急性膀胱炎" },
    { open: false, text: "不要算" },
    { open: true, text: "從昨晚開始抓耳朵" },
  ]);
  assert.match(complaint, /不太吃/);
  assert.match(complaint, /抓耳朵/);
  assert.doesNotMatch(complaint, /膀胱炎|不要算/);
  assert.deepEqual(toggleMulti(toggleMulti(["R01"], "R02"), "R01"), ["R02"]);
});
