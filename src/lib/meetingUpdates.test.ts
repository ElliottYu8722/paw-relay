import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PETS } from "../data/demoData.ts";
import {
  buildSampleIdexxPdfText,
  evaluateMetricRangeStatus,
  getLabSpecForSpecies,
  parseLabTextToIdexxMetrics,
} from "./labOcr.ts";
import {
  extractEditableElimination,
  fecalScoreToStatus,
  resolveDefecation,
  resolveUrination,
} from "./petUtils.ts";
import {
  buildVetSyncShareUrl,
  decodeVetSyncPacket,
  encodeVetSyncPacket,
} from "./syncPacket.ts";
import {
  detectCategories,
  EMPTY_VITALS,
  evaluateTriageRuleEngine,
  toggleQuickSymptomChip,
} from "./triageEngine.ts";

test("Emergency quick chip toggle prevents duplicate insertion and supports car accident red flag", () => {
  const first = toggleQuickSymptomChip("", [], "chip-car-accident");
  assert.ok(first.nextText.includes("車禍"));
  assert.deepEqual(first.nextChipIds, ["chip-car-accident"]);

  // Clicking the same chip a second time toggles it OFF cleanly instead of duplicating text!
  const second = toggleQuickSymptomChip(
    first.nextText,
    first.nextChipIds,
    "chip-car-accident"
  );
  assert.equal(second.nextText, "");
  assert.deepEqual(second.nextChipIds, []);

  // Even if text already contains the phrase, toggling ON will not duplicate it
  const noDup = toggleQuickSymptomChip(first.nextText, [], "chip-car-accident");
  const occurrences = noDup.nextText.split("車禍").length - 1;
  assert.equal(occurrences, 1);

  // Car accident triggers trauma category + Red Flag + spinal transport first-aid warning
  const cats = detectCategories("剛發生機車車禍擦撞，目前站得起來但一直喘");
  assert.ok(cats.includes("trauma"));

  const handover = evaluateTriageRuleEngine({
    pet: INITIAL_PETS[2],
    activeMeds: [],
    symptomText: "剛發生車禍撞擊",
    otherComplaintNote: "右後腳有擦傷，耳朵偏涼",
    otherSectionNotes: { trauma_type: "路口機車擦撞" },
    category: "trauma",
    extraCategories: ["other"],
    answers: {
      trauma_type: ["車禍擦撞或高處墜樓（高能量創傷，內出血高風險）", "體表擦傷或撕裂傷"],
    },
    vitals: {
      ...EMPTY_VITALS,
      mentation: ["明顯焦躁不安", "精神低落／嗜睡"],
    },
    hasMedia: false,
  });

  assert.equal(handover.level, "red");
  assert.equal(handover.otherComplaintNote, "右後腳有擦傷，耳朵偏涼");
  assert.ok(
    handover.firstAidWarnings?.some((w) => w.includes("硬底外出籠") || w.includes("脊椎")),
    "Should include spinal safe transport warning for car accident"
  );
  assert.ok(
    handover.keyObservations.some((o) => o.includes("路口機車擦撞")),
    "Should preserve custom 'other' question note in handover observations"
  );
});

test("Purina 1-7 Fecal Score & optional Urine CC volume round-trip accurately", () => {
  assert.equal(fecalScoreToStatus(1), "便秘・未排便");
  assert.equal(fecalScoreToStatus(2), "正常成型");
  assert.equal(fecalScoreToStatus(3), "正常成型");
  assert.equal(fecalScoreToStatus(5), "偏軟");
  assert.equal(fecalScoreToStatus(7), "腹瀉水瀉");

  const entry = {
    urinationStatus: "正常" as const,
    urinationVolumeMl: 48,
    urinationNote: "量杯測量 48cc",
    fecalScore: 6,
    defecationStatus: fecalScoreToStatus(6),
    defecationNote: "偏糊狀",
  };

  const u = resolveUrination(entry);
  const d = resolveDefecation(entry);
  assert.equal(u.volumeMl, 48);
  assert.equal(u.isAbnormal, false);
  assert.equal(d.fecalScore, 6);
  assert.equal(d.isAbnormal, true);

  const editable = extractEditableElimination(entry);
  assert.equal(editable.urinationVolumeMl, "48");
  assert.equal(editable.fecalScore, 6);
});

test("IDEXX Catalyst One & ProCyte Dx reference ranges & PDF text table parser", () => {
  const catCrea = getLabSpecForSpecies("CREA", "cat");
  assert.equal(catCrea.refLow, 0.8);
  assert.equal(catCrea.refHigh, 2.4);

  const dogCrea = getLabSpecForSpecies("CREA", "dog");
  assert.equal(dogCrea.refLow, 0.5);
  assert.equal(dogCrea.refHigh, 1.8);

  const catSampleText = buildSampleIdexxPdfText("cat");
  const parsed = parseLabTextToIdexxMetrics(catSampleText, "cat");
  assert.ok(parsed.length >= 10, "Should extract full IDEXX chemistry + CBC panel");

  const sdma = parsed.find((m) => m.code === "SDMA");
  assert.ok(sdma);
  assert.equal(sdma.value, 16);
  assert.equal(sdma.refHigh, 14);
  assert.equal(evaluateMetricRangeStatus(sdma.value, sdma.refLow, sdma.refHigh), "high");

  const hct = parsed.find((m) => m.code === "HCT");
  assert.ok(hct);
  assert.equal(evaluateMetricRangeStatus(hct.value, hct.refLow, hct.refHigh), "normal");
});

test("Vet <-> Owner portable PAWSYNC1.* packet round-trips visits, post-visit summary, blood tests & prevention", () => {
  const code = encodeVetSyncPacket({
    v: 1,
    kind: "vet_push",
    sentAt: "2026-12-13 17:00",
    clinicName: "桃園毛護動物專科醫院",
    vetName: "王獸醫師",
    clinicCode: "VET-TY24H",
    targetPetName: "布丁",
    targetPetFriendCode: "PAW-PUD301",
    visit: {
      date: "2026-12-13",
      clinicName: "桃園毛護動物專科醫院",
      vetName: "王獸醫師",
      chiefComplaint: "角膜潰瘍複診",
      clinicalNotes: "螢光染色面積縮小 80%",
      careInstructions: "持續點眼藥水",
      postVisitSummary: "1. 角膜癒合良好\n2. 下週複診",
      attachments: [],
      authorizedForEmergency: true,
      sentByVet: true,
    },
    bloodTest: {
      date: "2026-12-13",
      labName: "IDEXX 院內檢驗",
      sourceType: "PDF",
      verifiedBy: "王獸醫師",
      referenceStandard: "IDEXX",
      sentByVet: true,
      metrics: [
        { code: "CREA", name: "肌酸酐 Creatinine", value: 1.5, unit: "mg/dL", refLow: 0.8, refHigh: 2.4 },
      ],
    },
  });

  assert.ok(code.startsWith("PAWSYNC1."));
  const url = buildVetSyncShareUrl(code, "https://elliottyu8722.github.io/paw-relay/");
  const decoded = decodeVetSyncPacket(decodeURIComponent(url.split("vet_sync=")[1]));
  assert.ok(decoded);
  assert.equal(decoded.clinicCode, "VET-TY24H");
  assert.equal(decoded.visit?.postVisitSummary, "1. 角膜癒合良好\n2. 下週複診");
  assert.equal(decoded.bloodTest?.metrics[0].code, "CREA");
});
