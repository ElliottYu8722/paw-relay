import assert from "node:assert/strict";
import test from "node:test";
import { readStoredTime } from "./localDate.ts";
import { resolveDark } from "./theme.ts";
import { addRef, buildTimeline, createFolder, snapshotFolder, type TimelineSource } from "./timeline.ts";

const source: TimelineSource = {
  petId: "p",
  logs: [{ date: "2026-12-08", weightG: 4300, appetite: "almost_none", urineBlocked: true, vomitCount: 0, stoolScore: 2, note: "蹲砂盆", uncertainPet: false, backfilled: true, period: "evening" }],
  assessments: [{ at: "2026-12-08T10:00:00.000Z", level: "triage", text: "建議打開急診清單" }],
  handovers: [{ id: "h1", createdAt: "2026-12-07 21:00", level: "red", actionTitle: "立刻就醫", chiefComplaintTimeline: "喘" }],
  shares: [{ id: "s1", at: "2026-12-07T21:05:00.000Z", code: "DJ1.abc" }],
  diaries: [
    { id: "d1", date: "2026-12-06", time: "15:00", summary: "請照醫院說的方式照顧", tags: ["就診摘要"], photoRef: "idb://visit" },
    { id: "d2", date: "2026-12-04", summary: "今天玩了一下", tags: ["居家觀察"] },
  ],
  labs: [{ id: "b1", date: "2026-12-05", labName: "血液檢查", photoRef: "idb://lab" }],
  doses: [{ date: "2026-12-08", medId: "點眼", slot: "早上", done: true, checkedAt: "2026-12-08T09:15:00" }],
  reminders: [{ text: "狂犬病疫苗 下次大約 2026-12-01", due: "2026-12-01" }],
  visits: [{ id: "v1", date: "2026-12-03", clinicName: "快樂動物醫院", chiefComplaint: "健檢" }],
};

test("timeline is assembled from existing records and flags urgent rows", () => {
  const items = buildTimeline(source);
  for (let index = 1; index < items.length; index += 1) assert.ok(items[index - 1].sortAt >= items[index].sortAt);
  const daily = items.find((item) => item.kind === "daily");
  assert.equal(daily?.alert, true);
  assert.match(daily?.detail || "", /4300/);
  assert.match(daily?.detail || "", /便便 2/);
  assert.match(daily?.detail || "", /食慾 幾乎沒吃/);
  assert.doesNotMatch(daily?.detail || "", /almost_none|all|half|most_left/);
  assert.equal(daily?.backfilled, true);
  assert.match(daily?.whenLabel || "", /晚上/);
  assert.equal(items.find((item) => item.kind === "triage")?.alert, true);
  assert.equal(items.some((item) => item.kind === "assessment"), false);
  assert.match(daily?.assessmentText || "", /急診清單/);
  assert.equal(items.find((item) => item.photoRef === "idb://visit")?.title, "看診白話說明");
  assert.equal(items.find((item) => item.detail === "今天玩了一下")?.title, "健康日記");
  assert.equal(items.find((item) => item.title === "就診紀錄")?.detail.includes("快樂動物醫院"), true);
  const lab = items.find((item) => item.kind === "lab");
  assert.equal(readStoredTime(lab?.at || "").display, "2026-12-05");
  assert.equal(readStoredTime(lab?.at || "").dateOnly, true);
  const dose = items.find((item) => item.kind === "dose");
  assert.equal(readStoredTime(dose?.at || "").display, "2026-12-08 09:15");
  assert.match(dose?.detail || "", /早上/);
  const plainDose = buildTimeline({ ...source, doses: [{ date: "2026-12-08", medId: "點眼", slot: "早上", done: true }] }).find((item) => item.kind === "dose");
  assert.equal(readStoredTime(plainDose?.at || "").dateOnly, true);
  assert.doesNotMatch(plainDose?.at || "", /08:00/);
});

test("a demo-style assessment stays on its own day", () => {
  const items = buildTimeline({
    petId: "p",
    logs: [
      { date: "2026-12-08", weightG: null, appetite: null, urineBlocked: false, vomitCount: 0, note: "", uncertainPet: false },
      { date: "2026-12-10", weightG: null, appetite: null, urineBlocked: false, vomitCount: 0, note: "", uncertainPet: false },
    ],
    assessments: [{ at: "2026-12-08T09:00:00", recordDate: "2026-12-08", level: "watch", text: "只屬於八日。" }],
    handovers: [],
    shares: [],
    diaries: [],
    labs: [],
    doses: [],
    reminders: [],
  });
  assert.equal(items.find((item) => item.id.endsWith("2026-12-08"))?.assessmentText, "只屬於八日。");
  assert.equal(items.find((item) => item.id.endsWith("2026-12-10"))?.assessmentText, undefined);
});

test("a folder stores references and the share snapshot reads the live timeline", () => {
  const items = buildTimeline(source);
  const created = createFolder("p", "  喝水變少觀察  ", "1");
  assert.ok(created);
  assert.equal(created?.name, "喝水變少觀察");
  assert.equal(createFolder("p", "   ", "2"), null);
  const daily = items.find((item) => item.kind === "daily");
  const folder = addRef(addRef(created!, { kind: "daily", id: daily!.id }), { kind: "daily", id: daily!.id });
  assert.equal(folder.refs.length, 1);
  const snap = snapshotFolder(folder, items, [{ date: "12-08", weightKg: 4.3 }]);
  assert.equal(snap.entries[0].title, "每日紀錄");
  assert.equal(snap.trend[0].weightKg, 4.3);
  assert.equal(folder.refs[0].id, daily!.id);
  snap.entries[0].detail = "改寫";
  assert.notEqual(daily!.detail, "改寫");
});

test("dark mode follows the system unless the person picks a side", () => {
  assert.equal(resolveDark("system", true), true);
  assert.equal(resolveDark("system", false), false);
  assert.equal(resolveDark("light", true), false);
  assert.equal(resolveDark("dark", false), true);
});
