import assert from "node:assert/strict";
import test from "node:test";
import {
  BREATHING_GUIDE_STORAGE_KEY,
  acquireScreenWakeLock,
  breathsPerMinute,
  dismissBreathingGuide,
  isBreathingGuideDismissed,
  isHeartRelatedEmergency,
  notifyMeasurementDone,
  parseVetThresholdInput,
  readingsByState,
  RESPIRATORY_ALERT_MESSAGE,
  storeReading,
  thresholdAlert,
  toBreathChartRows,
  type StoredBreathReading,
} from "./breathingRate.ts";

test("bpm is tap count times 2 for 30s and times 1 for 60s", () => {
  assert.equal(breathsPerMinute(0, 30), 0);
  assert.equal(breathsPerMinute(0, 60), 0);
  assert.equal(breathsPerMinute(15, 30), 30);
  assert.equal(breathsPerMinute(15, 60), 15);
  assert.equal(breathsPerMinute(21, 30), 42);
  assert.equal(breathsPerMinute(40, 60), 40);
  assert.equal(breathsPerMinute(-4, 30), 0);
  assert.equal(breathsPerMinute(Number.NaN, 60), 0);
});

test("readings stay in their own asleep and awake-rest series", () => {
  const asleep: StoredBreathReading = { state: "asleep", bpm: 18, tapCount: 9, durationSec: 30 };
  const awake: StoredBreathReading = { state: "awake_rest", bpm: 28, tapCount: 28, durationSec: 60 };
  const first = storeReading([], asleep);
  assert.deepEqual(readingsByState(first.all), { asleep: [18], awakeRest: [] });
  assert.equal(first.awakeRest.length, 0);

  const second = storeReading(first.all, awake);
  assert.deepEqual(
    readingsByState(second.all),
    { asleep: [18], awakeRest: [28] }
  );
  assert.deepEqual(second.asleep.map((row) => row.bpm), [18]);
  assert.deepEqual(second.awakeRest.map((row) => row.state), ["awake_rest"]);

  const chart = toBreathChartRows([
    { label: "12-01 09:00", bpm: 18, state: "asleep" },
    { label: "12-02 21:10", bpm: 28, state: "awake_rest" },
    { label: "skip", bpm: undefined, state: "asleep" },
  ]);
  assert.deepEqual(chart, [
    { label: "12-01 09:00", asleep: 18, awakeRest: null },
    { label: "12-02 21:10", asleep: null, awakeRest: 28 },
  ]);
});

test("threshold alert uses only a vet-set number and the exact owner sentence", () => {
  assert.equal(thresholdAlert(48, undefined), null);
  assert.equal(thresholdAlert(48, null), null);
  assert.equal(thresholdAlert(48, Number.NaN), null);
  assert.equal(thresholdAlert(30, 30), null);
  assert.equal(thresholdAlert(29, 30), null);
  assert.equal(thresholdAlert(31, 30), RESPIRATORY_ALERT_MESSAGE);
  assert.equal(thresholdAlert(31, 30), "已超過獸醫師設定的提醒值，請聯絡您的獸醫師");
  assert.equal(parseVetThresholdInput("").ok && parseVetThresholdInput("").value, null);
  assert.deepEqual(parseVetThresholdInput("  36 "), { ok: true, value: 36 });
  assert.deepEqual(parseVetThresholdInput("abc"), { ok: false });
  assert.deepEqual(parseVetThresholdInput("-1"), { ok: false });
});

test("heart-related emergency is read-only and does not retint the triage light", () => {
  const redHeart = {
    level: "red" as const,
    chiefComplaintTimeline: "半夜呼吸變快，飼主擔心心臟病",
    keyObservations: ["臨床系統分類：呼吸系統急症評估"],
    authorizedHistory: { chronicConditions: ["無已知慢性病史"] },
  };
  assert.equal(isHeartRelatedEmergency(redHeart), true);
  assert.equal(redHeart.level, "red");

  assert.equal(
    isHeartRelatedEmergency({
      level: "red",
      chiefComplaintTimeline: "休息時呼吸很喘",
      keyObservations: [],
      authorizedHistory: { chronicConditions: ["二尖瓣閉鎖不全（院所記載）"] },
    }),
    true
  );
  assert.equal(
    isHeartRelatedEmergency({
      level: "amber",
      chiefComplaintTimeline: "心臟病呼吸稍快",
      keyObservations: [],
    }),
    false
  );
  assert.equal(
    isHeartRelatedEmergency({
      level: "green",
      chiefComplaintTimeline: "心臟病",
      keyObservations: [],
    }),
    false
  );
  assert.equal(
    isHeartRelatedEmergency({
      level: "red",
      chiefComplaintTimeline: "剛發生車禍撞擊",
      keyObservations: ["高能量創傷紅燈"],
      authorizedHistory: { chronicConditions: ["心臟病（院所記載）"] },
    }),
    false
  );
  assert.equal(
    isHeartRelatedEmergency({
      level: "red",
      chiefComplaintTimeline: "呼吸很喘",
      keyObservations: [],
      authorizedHistory: { chronicConditions: ["心絲蟲預防追蹤"] },
    }),
    false
  );
});

test("guide dismissal and device helpers fail soft", async () => {
  const memory = new Map<string, string>();
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
  };
  assert.equal(isBreathingGuideDismissed(storage), false);
  dismissBreathingGuide(storage);
  assert.equal(memory.get(BREATHING_GUIDE_STORAGE_KEY), "1");
  assert.equal(isBreathingGuideDismissed(storage), true);

  const throwing = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(isBreathingGuideDismissed(throwing), false);
  assert.doesNotThrow(() => dismissBreathingGuide(throwing));

  assert.equal(await acquireScreenWakeLock({}), null);
  assert.equal(
    await acquireScreenWakeLock({
      wakeLock: {
        request: async () => {
          throw new Error("denied");
        },
      },
    }),
    null
  );
  let released = false;
  const lock = await acquireScreenWakeLock({
    wakeLock: {
      request: async () => ({
        release: async () => {
          released = true;
        },
      }),
    },
  });
  await lock?.release();
  assert.equal(released, true);

  assert.doesNotThrow(() => notifyMeasurementDone({}));
  assert.doesNotThrow(() =>
    notifyMeasurementDone({
      vibrate: () => {
        throw new Error("nope");
      },
    })
  );
  let pulsed = 0;
  notifyMeasurementDone({
    vibrate: (pattern) => {
      pulsed = Array.isArray(pattern) ? pattern[0] : pattern;
      return true;
    },
  });
  assert.equal(pulsed, 200);
});
