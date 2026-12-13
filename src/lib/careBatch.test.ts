import assert from "node:assert/strict";
import test from "node:test";
import { AI_EXPLAIN, explainHasSecrets } from "./aiExplain.ts";
import { acceptTaskDrafts, draftCareTasks, taskCompletion, titleFromVet } from "./carePlan.ts";
import { DEMO_WALK_STEPS } from "../data/demoWalk.ts";
import { formatLocalDate } from "./localDate.ts";
import { nextSeniorCheck, SENIOR_CHECK_NOTE, seniorDefault } from "./senior.ts";
import { OWNER_PRIMARY_TABS } from "./ownerNav.ts";

test("care tasks keep only words the vet already typed", () => {
  const note = "每天早上點眼。觀察食慾。2026-12-15 回診。";
  const drafts = draftCareTasks(note);
  assert.deepEqual(drafts.map((item) => item.kind), ["med", "watch", "revisit"]);
  assert.equal(titleFromVet("Amoxicillin 每天", note), false);
  assert.deepEqual(acceptTaskDrafts(["每天早上點眼", "Amoxicillin 每天"], note), ["每天早上點眼"]);
  const rate = taskCompletion(
    { id: "t", petId: "p", kind: "med", title: "每天早上點眼", createdAt: "2026-12-01", doneDates: ["2026-12-01", "2026-12-02"] },
    "2026-12-02"
  );
  assert.equal(rate, 100);
});

test("AI explain cards stay plain and the senior check is marked draft", () => {
  for (const card of Object.values(AI_EXPLAIN)) assert.equal(explainHasSecrets(card), false);
  assert.equal(seniorDefault(7), true);
  assert.equal(seniorDefault(6), false);
  assert.match(SENIOR_CHECK_NOTE, /待學姐／仁雋確認/);
  assert.equal(formatLocalDate(new Date(2026, 11, 9)), "2026-12-09");
  assert.equal(nextSeniorCheck("2026-12-09"), "2027-06-09");
  assert.equal(OWNER_PRIMARY_TABS.length, 4);
  assert.equal(DEMO_WALK_STEPS.length, 6);
});
