import assert from "node:assert/strict";
import test from "node:test";
import { mapBcsBand } from "./bcs.ts";
import { formatLocalDate, formatLocalDateTime, readStoredTime } from "./localDate.ts";
import { currentPeriod, defaultRecordTime, recordSortStamp, withChoice } from "./recordTime.ts";
import { taskCompletion } from "./carePlan.ts";

test("stored times display in the device timezone and date-only stays a date", () => {
  const zoned = new Date("2026-12-08T10:00:00.000Z");
  const shown = readStoredTime("2026-12-08T10:00:00.000Z");
  assert.equal(shown.date, formatLocalDate(zoned));
  assert.equal(shown.display, `${formatLocalDate(zoned)} ${String(zoned.getHours()).padStart(2, "0")}:${String(zoned.getMinutes()).padStart(2, "0")}`);
  assert.equal(shown.dateOnly, false);
  const only = readStoredTime("2026-12-09");
  assert.equal(only.display, "2026-12-09");
  assert.equal(only.dateOnly, true);
  assert.equal(only.stamp, new Date(2026, 11, 9).getTime());
  const local = readStoredTime("2026-12-09T21:05:00");
  assert.equal(local.display, "2026-12-09 21:05");
  assert.equal(local.stamp, new Date(2026, 11, 9, 21, 5, 0).getTime());
  assert.equal(readStoredTime("2026-12-07 21:00").display, "2026-12-07 21:00");
  const now = new Date(2026, 11, 9, 21, 5, 8);
  assert.equal(formatLocalDateTime(now), "2026-12-09T21:05:08");
});

test("period default, backfill and sort use the chosen clock", () => {
  const evening = new Date(2026, 11, 9, 19, 0, 0);
  assert.equal(currentPeriod(evening), "evening");
  assert.equal(currentPeriod(new Date(2026, 11, 9, 4, 30)), "night");
  assert.equal(currentPeriod(new Date(2026, 11, 9, 10, 0)), "morning");
  assert.equal(currentPeriod(new Date(2026, 11, 9, 12, 0)), "noon");
  assert.equal(currentPeriod(new Date(2026, 11, 9, 15, 0)), "afternoon");
  const fresh = defaultRecordTime(evening);
  assert.equal(fresh.recordDate, "2026-12-09");
  assert.equal(fresh.period, "evening");
  assert.equal(fresh.backfilled, false);
  assert.equal(fresh.exactTime, "");
  const yesterday = withChoice(fresh, { recordDate: "2026-12-08" }, evening);
  assert.equal(yesterday.backfilled, true);
  const otherPeriod = withChoice(fresh, { period: "morning" }, evening);
  assert.equal(otherPeriod.backfilled, true);
  const exact = recordSortStamp({ recordDate: "2026-12-09", period: "evening", exactTime: "21:05" });
  const period = recordSortStamp({ recordDate: "2026-12-09", period: "evening" });
  const saved = recordSortStamp({ recordDate: "2026-12-09", savedAt: "2026-12-09T08:00:00" });
  assert.ok(exact > period);
  assert.equal(period, new Date(2026, 11, 9, 20, 0, 0).getTime());
  assert.equal(saved, new Date(2026, 11, 9, 8, 0, 0).getTime());
});

test("task days and old body-condition bands use local dates", () => {
  const created = "2026-12-01T16:00:00.000Z";
  const day = formatLocalDate(new Date(created));
  assert.equal(taskCompletion({ id: "t", petId: "p", kind: "med", title: "點眼", createdAt: created, doneDates: [day] }, day), 100);
  assert.equal(mapBcsBand(1), 1);
  assert.equal(mapBcsBand(2), 3);
  assert.equal(mapBcsBand(3), 5);
  assert.equal(mapBcsBand(4), 7);
  assert.equal(mapBcsBand(5), 9);
});
