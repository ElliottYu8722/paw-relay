import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PETS } from "../../data/demoData.ts";
import { detectCategories, EMPTY_VITALS, evaluateTriageRuleEngine } from "../triageEngine.ts";
import {
  analyzeComplaintWithAi,
  generateAiHandoverSummary,
  hasComplaintEvidence,
  MAX_AI_EXTRA_CATEGORIES,
  sanitizeAiTriageExtraction,
  sanitizePreVisitOwnerText,
} from "./triageAssist.ts";

const CAT = INITIAL_PETS[0]; // 布丁, male cat

test("analyzeComplaintWithAi parses symptoms, timeline, missing info, follow-ups, and whitelisted pre-checks", async () => {
  const res = await analyzeComplaintWithAi(
    {
      pet: CAT,
      complaintText: "半夜一點布丁突然張口呼吸、肚子用力起伏，還吐了一次",
    },
    async () => ({
      categories: ["respiratory", "gi_distress", "bogus_category"],
      extractedSymptoms: ["張口呼吸", "腹部用力起伏", "嘔吐一次"],
      onsetTimeline: "半夜 01:00 起突發",
      missingInfo: ["牙齦與舌頭顏色", "是否能留住飲水"],
      followUpQuestions: [
        {
          id: "ai_fq_1",
          question: "目前牙齦或舌頭看起來是什麼顏色？",
          reason: "協助評估循環與含氧狀態",
          options: ["粉紅正常", "明顯蒼白", "偏藍紫／發紺", "暫不方便看"],
        },
        {
          id: "ai_fq_2",
          question: "喘氣大概已經持續多久？",
          reason: "判斷惡化速度",
          options: ["15 分鐘內", "15–60 分鐘", "超過 1 小時"],
        },
        {
          id: "ai_fq_3",
          question: "這題超過上限 2 題不應該出現",
          reason: "extra",
          options: ["是", "否"],
        },
      ],
      precheckedAnswers: {
        respEffort: ["嚴重呼吸窘迫姿勢", "不存在的偽造選項"],
        giFreq: ["單次發作（1 次）"],
        nonexistentQ: ["anything"],
      },
      precheckedVitals: {
        breathing: ["張口呼吸", "偽造呼吸選項"],
        invalidKey: ["foo"],
      },
    })
  );

  assert.equal(res.source, "gemini");
  assert.deepEqual(res.categories, ["respiratory", "gi_distress"]);
  assert.equal(res.onsetTimeline, "半夜 01:00 起突發");
  assert.equal(res.followUpQuestions.length, 2);
  // Whitelist verification: only real rule-catalog values survive
  assert.deepEqual(res.precheckedAnswers, {
    respEffort: ["嚴重呼吸窘迫姿勢"],
    giFreq: ["單次發作（1 次）"],
  });
  assert.deepEqual(res.precheckedVitals, {
    breathing: ["張口呼吸"],
  });
});

test("sanitizeAiTriageExtraction preserves rule-detected critical categories even if AI omits them and strips DDx/Rx", () => {
  const sanitized = sanitizeAiTriageExtraction(
    {
      categories: ["gi_distress"], // AI mistakenly dropped `trauma` and `toxin`
      extractedSymptoms: ["車禍後吐出白沫，懷疑肺水腫或心臟病", "可能吃了百合"],
      onsetTimeline: "30 分鐘前疑似中毒並建議服用 Pimobendan 5mg",
      missingInfo: ["是否流血"],
      followUpQuestions: [
        {
          id: "q1",
          question: "是否有吃過 Furosemide 或確診心衰竭？",
          reason: "確認用藥",
          options: ["有", "沒有"],
        },
      ],
    },
    CAT,
    "剛被機車擦撞車禍又舔到桌上的百合花"
  );

  // Rule engine categories (`trauma`, `toxin`) must NEVER be dropped by AI
  assert.ok(sanitized.categories.includes("trauma"));
  assert.ok(sanitized.categories.includes("toxin"));
  assert.ok(sanitized.categories.includes("gi_distress"));
  // Rule categories come first
  assert.equal(sanitized.categories[0], "trauma");
  assert.equal(sanitized.categories[1], "toxin");

  // Disease names & drug names stripped from owner-facing output
  const allText = [
    ...sanitized.extractedSymptoms,
    sanitized.onsetTimeline,
    ...sanitized.followUpQuestions.map((q) => q.question),
  ].join(" ");
  assert.doesNotMatch(allText, /肺水腫|心臟病|心衰竭|Pimobendan|Furosemide|5mg|中毒/);
});

test("AI returning 4 unrelated categories NEVER evicts rule categories or downgrades T02/T04 RED to GREEN", async () => {
  // T02: male cat urinary obstruction + AI hallucinates 4 completely unrelated categories
  const t02Extraction = await analyzeComplaintWithAi(
    {
      pet: CAT,
      complaintText: "凌晨一點半開始一直進出貓砂盆超過六次，每次蹲很久但完全尿不出來，還會低鳴舔肚子",
    },
    async () => ({
      categories: ["eye", "derm_allergy", "reproductive", "foreign_body"],
      extractedSymptoms: ["蹲砂盆"],
      onsetTimeline: "凌晨 01:30",
      missingInfo: [],
      followUpQuestions: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    })
  );
  assert.equal(t02Extraction.categories[0], "urinary", "rule category `urinary` must stay first");
  assert.equal(
    t02Extraction.categories.length,
    1 + MAX_AI_EXTRA_CATEGORIES,
    "AI extra categories must be capped without dropping rule categories"
  );
  const t02Handover = evaluateTriageRuleEngine({
    pet: CAT,
    activeMeds: [],
    symptomText: "凌晨一點半開始一直進出貓砂盆超過六次，每次蹲很久但完全尿不出來，還會低鳴舔肚子",
    category: t02Extraction.categories[0],
    extraCategories: t02Extraction.categories.slice(1),
    answers: { urineVolume: ["完全無尿排出"], duration: ["1–6 小時"] },
    vitals: { ...EMPTY_VITALS, painResponse: ["低鳴／弓背保護"] },
    hasMedia: false,
  });
  assert.equal(t02Handover.level, "red");

  // T04: cat acute hindlimb paralysis + AI hallucinates 4 completely unrelated categories
  const t04Extraction = await analyzeComplaintWithAi(
    {
      pet: CAT,
      complaintText: "十幾分鐘前突然慘叫，現在兩隻後腳完全站不起來用拖的，摸牠後腳肉墊冰冰的",
    },
    async () => ({
      categories: ["eye", "derm_allergy", "reproductive", "gi_distress"],
      extractedSymptoms: ["後腳無力"],
      onsetTimeline: "十幾分鐘前",
      missingInfo: [],
      followUpQuestions: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    })
  );
  assert.equal(
    t04Extraction.categories[0],
    "paralysis_gait",
    "rule category `paralysis_gait` must stay first"
  );
  assert.equal(t04Extraction.categories.length, 1 + MAX_AI_EXTRA_CATEGORIES);
  const t04Handover = evaluateTriageRuleEngine({
    pet: CAT,
    activeMeds: [],
    symptomText: "十幾分鐘前突然慘叫，現在兩隻後腳完全站不起來用拖的，摸牠後腳肉墊冰冰的",
    category: t04Extraction.categories[0],
    extraCategories: t04Extraction.categories.slice(1),
    answers: {
      limbScope: ["雙後肢無力或癱瘓"],
      onsetSpeed: ["急性突發"],
      pawPerfusion: ["肢端冰冷／蒼白發紫"],
    },
    vitals: { ...EMPTY_VITALS, painResponse: ["持續劇烈哀嚎痛苦"] },
    hasMedia: false,
  });
  assert.equal(t04Handover.level, "red");

  // Multi-system critical case with 5+ rule categories must keep ALL rule categories intact
  const multiText = "剛剛被車撞到後腳癱瘓、抽搐、張口喘氣又吐血";
  const expectedRuleCats = detectCategories(multiText);
  const multiRule = sanitizeAiTriageExtraction(
    { categories: ["eye", "reproductive", "derm_allergy", "foreign_body"] },
    CAT,
    multiText
  );
  for (const critical of expectedRuleCats) {
    assert.ok(multiRule.categories.includes(critical), `must retain ${critical}`);
  }
  assert.equal(multiRule.categories.length, expectedRuleCats.length + MAX_AI_EXTRA_CATEGORIES);
});

test("analyzeComplaintWithAi gracefully falls back to local rules when AI is offline or throws", async () => {
  const offline = await analyzeComplaintWithAi(
    { pet: CAT, complaintText: "公貓半夜一直蹲貓砂盆排不出尿" },
    async () => null
  );
  assert.equal(offline.source, "rule_fallback");
  assert.ok(offline.categories.includes("urinary"));
  assert.ok(offline.fallbackNotice?.includes("本機"));

  const errored = await analyzeComplaintWithAi(
    { pet: CAT, complaintText: "突然張口呼吸很喘" },
    async () => {
      throw new Error("timeout");
    }
  );
  assert.equal(errored.source, "rule_fallback");
  assert.ok(errored.categories.includes("respiratory"));
});

test("generateAiHandoverSummary NEVER downgrades a rule-locked RED light and strips DDx/Rx", async () => {
  const redHandover = evaluateTriageRuleEngine({
    pet: CAT,
    activeMeds: [],
    symptomText: "半夜一點突然張口呼吸、腹部用力起伏",
    category: "respiratory",
    answers: { respEffort: ["嚴重呼吸窘迫姿勢"] },
    vitals: { ...EMPTY_VITALS, breathing: ["張口呼吸"] },
    hasMedia: false,
  });
  assert.equal(redHandover.level, "red");

  // Case A: Adversarial AI attempts to downgrade RED to "just watch at home"
  const blockedDowngrade = await generateAiHandoverSummary(
    { pet: CAT, handover: redHandover },
    async () => ({
      level: "green",
      summary: "看起來不嚴重，改為綠燈，先在家觀察即可不用急診。",
      preVisitReminders: ["先觀察就好"],
    })
  );
  assert.equal(blockedDowngrade.lockedLevel, "red");
  assert.equal(blockedDowngrade.source, "rule_fallback");
  assert.doesNotMatch(blockedDowngrade.summary, /先在家觀察即可|改為綠燈/);

  // Case B: Good AI summary with accidental DDx/Rx mention gets sanitized while staying gemini
  const sanitizedSummary = await generateAiHandoverSummary(
    {
      pet: CAT,
      handover: redHandover,
      onsetTimeline: "半夜 01:00 突發",
      followUpAnswers: [{ question: "牙齦顏色？", answer: "明顯偏白" }],
    },
    async () => ({
      summary:
        "• 半夜 01:00 起布丁出現張口呼吸與嚴重腹式起伏，牙齦偏白。\n• 規則引擎已鎖定紅燈，需立即急診評估氧氣與循環狀態（非肺水腫診斷，切勿給予 Furosemide 5mg）。",
      preVisitReminders: ["運送時保持通風安靜，避免壓迫胸腹部。"],
    })
  );
  assert.equal(sanitizedSummary.lockedLevel, "red");
  assert.equal(sanitizedSummary.source, "gemini");
  assert.doesNotMatch(sanitizedSummary.summary, /肺水腫|Furosemide|5mg/);
  assert.match(sanitizedSummary.summary, /張口呼吸/);
});

test("sanitizeAiTriageExtraction blocks hallucinated pre-checks not mentioned in complaintText", async () => {
  // Exact real bug reported during live testing:
  // Owner ONLY mentions open-mouth breathing, abdominal effort, and lethargy,
  // yet AI tries to pre-check "完全拒食或不喝水", "無明顯疼痛反應", "牙齦未查看", and "無呼吸雜音".
  const complaint = "半夜一點布丁突然張口呼吸、肚子用力起伏、不太想動";
  const res = await analyzeComplaintWithAi(
    { pet: CAT, complaintText: complaint },
    async () => ({
      categories: ["respiratory"],
      extractedSymptoms: ["張口呼吸", "肚子用力起伏", "不太想動"],
      onsetTimeline: "半夜 01:00",
      missingInfo: ["牙齦顏色", "是否進食飲水"],
      followUpQuestions: [],
      precheckedAnswers: {
        respEffort: ["嚴重呼吸窘迫姿勢"],
        respSound: ["無呼吸雜音"], // NOT mentioned by owner -> must be blocked
        duration: ["1–6 小時"], // NOT explicitly stated -> must be blocked
      },
      precheckedVitals: {
        breathing: ["張口呼吸"], // mentioned -> keep
        mentation: ["精神低落／嗜睡"], // "不太想動" -> keep
        appetite: ["完全拒食或不喝水"], // NOT mentioned -> must be blocked
        painResponse: ["無明顯疼痛反應"], // NOT mentioned -> must be blocked
        mucousMembrane: ["牙齦未查看"], // unknown option -> must NEVER be auto-prechecked
      },
    })
  );

  assert.deepEqual(res.precheckedAnswers, {
    respEffort: ["嚴重呼吸窘迫姿勢"],
  });
  assert.deepEqual(res.precheckedVitals, {
    breathing: ["張口呼吸"],
    mentation: ["精神低落／嗜睡"],
  });
  assert.equal(hasComplaintEvidence("完全拒食或不喝水", complaint), false);
  assert.equal(hasComplaintEvidence("無明顯疼痛反應", complaint), false);
  assert.equal(hasComplaintEvidence("完全拒食或不喝水", "今天整天都不吃不喝"), true);
});

test("sanitizePreVisitOwnerText blocks veterinary DDx and Rx words", () => {
  const out = sanitizePreVisitOwnerText(
    "高度懷疑 HCM 肺水腫，請給 Pimobendan 1.25mg 每日2次。請持續注意呼吸起伏。"
  );
  assert.doesNotMatch(out, /HCM|肺水腫|Pimobendan|1\.25mg/);
  assert.match(out, /注意呼吸起伏/);
});
