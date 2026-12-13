import assert from "node:assert/strict";
import test from "node:test";
import { blankLog, demoWeek } from "./model.ts";
import { idealBand, latestScore, metricCount, trendSeries, weightChange } from "./trends.ts";

test("trend series keeps grams, local dates, gaps, and drops uncertain pets", () => {
  const early = blankLog("p", "cat", "2026-12-02");
  early.weightG = 4200;
  early.stoolScore = 2;
  early.bcs = 5;
  early.appetite = "all";
  early.vomitCount = 0;
  const shifted = blankLog("p", "cat", "2026-12-01");
  shifted.recordDate = "2026-12-08";
  shifted.weightG = 4080;
  shifted.stoolScore = 3;
  shifted.bcsScore = 6;
  shifted.appetite = "almost_none";
  shifted.vomitCount = 2;
  const hidden = blankLog("p", "cat", "2026-12-05");
  hidden.weightG = 9999;
  hidden.uncertainPet = true;
  const series = trendSeries([early, shifted, hidden], "p", 7, "2026-12-08");
  assert.equal(series.length, 7);
  assert.equal(series[0].date, "2026-12-02");
  assert.equal(series[0].label, "12/02");
  assert.equal(series[0].weightG, 4200);
  assert.equal(series[0].appetiteLabel, "全吃完");
  assert.equal(series[3].date, "2026-12-05");
  assert.equal(series[3].weightG, null);
  assert.equal(series[6].date, "2026-12-08");
  assert.equal(series[6].label, "12/08");
  assert.equal(series[6].weightG, 4080);
  assert.equal(series[6].bcs, 6);
  assert.ok(series.every((item) => item.weightG !== 9999));
  assert.ok(series.slice(1, 6).some((item) => item.weightG == null));
  assert.equal(weightChange(series).latestG, 4080);
  assert.equal(weightChange(series).text, "-120 g（-2.9%）");
  assert.equal(latestScore(series, "stool"), 3);
  assert.equal(metricCount(series, "weightG"), 2);
  assert.equal(idealBand("stool", "cat").label, "2 最理想");
  assert.deepEqual([idealBand("bcs", "dog").low, idealBand("bcs", "dog").high], [4, 5]);
  assert.equal(idealBand("bcs", "cat").label, "5 最理想");
  const alone = trendSeries([early], "p", 7, "2026-12-08");
  assert.equal(metricCount(alone, "stool"), 1);
  assert.match(weightChange(alone).text, /4200 g/);
  assert.doesNotMatch(weightChange(alone).text, /%/);
});

test("demo week has several days of weight, stool, body score, appetite and vomit", () => {
  const series = trendSeries(demoWeek("2026-12-10"), "demo-cat", 7, "2026-12-10");
  for (const metric of ["weightG", "stool", "bcs", "appetite", "vomit"] as const) {
    assert.ok(metricCount(series, metric) >= 2, metric);
  }
  assert.ok(new Set(series.map((item) => item.stool).filter((item) => item != null)).size >= 2);
  assert.ok(new Set(series.map((item) => item.bcs).filter((item) => item != null)).size >= 2);
});
