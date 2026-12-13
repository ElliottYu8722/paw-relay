import assert from "node:assert/strict";
import test from "node:test";
import {
  CRITICAL_VALUES,
  EXOTIC_RULES,
  NUMERIC_RULES,
  OVERLOOKED,
  RED_RULES,
  REVIEW_DECISIONS,
  TOXINS,
  YELLOW_RULES,
} from "../data/triageRules.ts";
import { evaluateTriage, findBannedOwnerWording, redChecklist } from "./triage.ts";

test("red, yellow, green and exotic paths", () => {
  const red = evaluateTriage({ species: "cat", yesIds: ["R01"] });
  assert.equal(red.level, "red");
  assert.ok(red.triggered.some((item) => item.id === "R01"));
  assert.ok(red.safetyTips.some((tip) => tip.includes("運輸籠")));
  assert.ok(red.safetyTips.some((tip) => tip.includes("不要壓住")));
  assert.ok(red.safetyTips.some((tip) => tip.includes("不要自己拔")));

  const yellow = evaluateTriage({ species: "dog", yesIds: ["Y09"] });
  assert.equal(yellow.level, "yellow");
  assert.equal(yellow.safetyTips.length, 0);

  const green = evaluateTriage({ species: "dog", yesIds: [] });
  assert.equal(green.level, "green");
  assert.equal(green.triggered.length, 0);

  const exotic = evaluateTriage({ species: "rabbit", yesIds: ["E03"] });
  assert.equal(exotic.level, "red");

  const rabbitUrine = evaluateTriage({ species: "rabbit", yesIds: ["E05"] });
  assert.equal(rabbitUrine.level, "yellow");
});

test("red wins over yellow and multi-select keeps both", () => {
  const both = evaluateTriage({ species: "dog", yesIds: ["R01", "Y09"] });
  assert.equal(both.level, "red");
  assert.ok(both.triggered.some((item) => item.id === "R01"));
  assert.ok(both.triggered.some((item) => item.id === "Y09"));
});

test("conservative species and toxin choices", () => {
  assert.equal(evaluateTriage({ species: "cat", yesIds: ["Y01"] }).level, "red");
  assert.equal(evaluateTriage({ species: "dog", yesIds: ["Y01"] }).level, "yellow");
  assert.equal(evaluateTriage({ species: "dog", yesIds: ["Y03", "Y01"] }).level, "red");
  assert.equal(evaluateTriage({ species: "dog", yesIds: ["Y03"] }).level, "yellow");
  const toxin = evaluateTriage({ species: "cat", yesIds: [], toxinIds: ["TX-LILY"] });
  assert.equal(toxin.level, "red");
  assert.ok(toxin.safetyTips.some((tip) => tip.includes("包裝")));
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], uncertain: true }).level, "yellow");
});

test("numeric vitals use the conservative ranges", () => {
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], temperatureC: 41.2 }).level, "red");
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], temperatureC: 36.7 }).level, "red");
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], temperatureC: 40.6 }).level, "red");
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], temperatureC: 40.2 }).level, "yellow");
  assert.equal(evaluateTriage({ species: "dog", yesIds: [], temperatureC: 38.6 }).level, "green");
  assert.equal(evaluateTriage({ species: "cat", yesIds: [], restingRr: 46 }).level, "red");
  assert.equal(evaluateTriage({ species: "cat", yesIds: [], restingRr: 35 }).level, "yellow");
  assert.equal(evaluateTriage({ species: "cat", yesIds: [], restingRr: 24 }).level, "green");
});

test("critical lab escalates with plain wording", () => {
  const result = evaluateTriage({
    species: "cat",
    yesIds: [],
    labs: [{ code: "K", value: 7.2, unit: "mmol/L" }],
  });
  assert.equal(result.level, "red");
  assert.match(result.criticals[0].ownerText, /有檢驗值需要獸醫立即確認/);
  assert.match(result.criticals[0].ownerText, /鉀/);
  assert.doesNotMatch(result.criticals[0].ownerText, /腎|診斷|阻塞/);
  const normal = evaluateTriage({
    species: "dog",
    yesIds: [],
    labs: [{ code: "GLU", value: 95, unit: "mg/dL" }],
  });
  assert.equal(normal.level, "green");
});

test("rule inventory is complete", () => {
  for (let i = 1; i <= 18; i += 1) {
    const id = `R${String(i).padStart(2, "0")}`;
    assert.ok(RED_RULES.some((rule) => rule.id === id), id);
  }
  for (let i = 1; i <= 18; i += 1) {
    const id = `Y${String(i).padStart(2, "0")}`;
    const present =
      YELLOW_RULES.some((rule) => rule.id === id) ||
      NUMERIC_RULES.some((rule) => rule.id === id);
    assert.ok(present, id);
  }
  for (let i = 1; i <= 7; i += 1) {
    const id = `E${String(i).padStart(2, "0")}`;
    assert.ok(EXOTIC_RULES.some((rule) => rule.id === id), id);
  }
  assert.equal(OVERLOOKED.length, 11);
  assert.ok(TOXINS.length >= 9);
  assert.ok(CRITICAL_VALUES.length >= 10);
  assert.ok(REVIEW_DECISIONS.length >= 10);
  const catRed = redChecklist("cat", 4);
  assert.ok(catRed.some((rule) => rule.id === "R15"));
  assert.ok(!catRed.some((rule) => rule.id === "R05"));
  assert.ok(redChecklist("dog", 4).some((rule) => rule.id === "R05"));
  assert.ok(redChecklist("rabbit", null).some((rule) => rule.id === "E03"));
});

test("owner-facing copy has no disease names or dosing", () => {
  const hits = findBannedOwnerWording();
  assert.deepEqual(hits, []);
});
