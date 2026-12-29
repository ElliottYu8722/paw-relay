import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PETS } from "../../data/demoData.ts";
import {
  CATEGORY_LABELS,
  detectCategories,
  EMPTY_VITALS,
  evaluateTriageRuleEngine,
  QUICK_SYMPTOM_CHIPS,
  TRIAGE_PRESET_SCENARIOS,
} from "../triageEngine.ts";
import {
  analyzeComplaintWithAi,
  buildLocalFallbackHandoverSummary,
  buildTriageExtractionPrompt,
  extractRuleCriticalPrechecks,
  generateAiHandoverSummary,
  hasComplaintEvidence,
  MAX_AI_EXTRA_CATEGORIES,
  sanitizeAiTriageExtraction,
  sanitizePreVisitOwnerText,
} from "./triageAssist.ts";

const CAT = INITIAL_PETS[0]; // 布丁, male cat
const DOG = { ...INITIAL_PETS[2], id: "test-dog-wangcai", name: "旺財", chronicConditions: [] };

function evaluateFromSanitizedAi(
  pet: typeof CAT,
  complaintText: string,
  rawAi: Record<string, unknown>
) {
  const extraction = sanitizeAiTriageExtraction(rawAi, pet, complaintText);
  const handover = evaluateTriageRuleEngine({
    pet,
    activeMeds: [],
    symptomText: complaintText,
    category: extraction.categories[0] || "general",
    extraCategories: extraction.categories.slice(1),
    answers: extraction.precheckedAnswers,
    vitals: { ...EMPTY_VITALS, ...extraction.precheckedVitals },
    hasMedia: false,
  });
  return { extraction, handover };
}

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
  // Whitelist verification: only real rule-catalog values survive (plus deterministic critical rule backfill)
  assert.deepEqual(res.precheckedAnswers, {
    respEffort: ["嚴重呼吸窘迫姿勢"],
    giFreq: ["單次發作（1 次）"],
  });
  assert.deepEqual(res.precheckedVitals, {
    breathing: ["張口呼吸", "明顯呼吸費力／伸頸喘氣"],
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
    breathing: ["張口呼吸", "明顯呼吸費力／伸頸喘氣"],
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

test("colloquial 7 red-flag complaints stay RED via sanitizeAiTriageExtraction -> evaluateTriageRuleEngine with no owner overrides", () => {
  const cases: {
    label: string;
    pet: typeof CAT;
    complaint: string;
    rawAi: Record<string, unknown>;
    expectedAnswerKey?: [string, string];
    expectedVitalKey?: [keyof typeof EMPTY_VITALS, string];
  }[] = [
    {
      label: "1. 後腿站不起來用拖的",
      pet: CAT,
      complaint: "布丁後半夜開始後腿站不起來，用拖的",
      rawAi: {
        categories: ["paralysis_gait"],
        precheckedAnswers: { limbScope: ["雙後肢無力或癱瘓"] },
      },
      expectedAnswerKey: ["limbScope", "雙後肢無力或癱瘓"],
    },
    {
      label: "2. 痛到一直叫碰肚子就叫",
      pet: DOG,
      complaint: "旺財痛到一直叫，碰肚子就叫",
      rawAi: {
        categories: ["general"],
        precheckedVitals: {
          painResponse: ["持續劇烈哀嚎痛苦", "抗拒觸碰特定部位"],
        },
      },
      expectedVitalKey: ["painResponse", "持續劇烈哀嚎痛苦"],
    },
    {
      label: "3. 剛剛暈過去叫了好久才醒",
      pet: DOG,
      complaint: "旺財剛剛暈過去，叫了好久才醒",
      rawAi: {
        categories: ["seizure_neuro"],
        precheckedAnswers: { neuroEvent: ["突發昏厥或步態搖晃"] },
        precheckedVitals: { mentation: ["昏迷／意識喪失"] },
      },
      expectedVitalKey: ["mentation", "昏迷／意識喪失"],
    },
    {
      label: "4. 貓嘴巴一直張開喘氣",
      pet: CAT,
      complaint: "布丁嘴巴一直張開喘氣",
      rawAi: {
        categories: ["respiratory"],
        precheckedVitals: {
          breathing: ["張口呼吸", "呼吸變快／胸腹起伏變大"],
        },
      },
      expectedVitalKey: ["breathing", "張口呼吸"],
    },
    {
      label: "5. 舌頭白白的",
      pet: CAT,
      complaint: "布丁舌頭白白的",
      rawAi: {
        categories: ["general"],
        precheckedVitals: { mucousMembrane: ["牙齦蒼白發白"] },
      },
      expectedVitalKey: ["mucousMembrane", "牙齦蒼白發白"],
    },
    {
      label: "6. 一直蹲砂盆都尿不出來",
      pet: CAT,
      complaint: "布丁一直蹲砂盆，都尿不出來",
      rawAi: {
        categories: ["urinary"],
        precheckedAnswers: { urineVolume: ["完全無尿排出"] },
      },
      expectedAnswerKey: ["urineVolume", "完全無尿排出"],
    },
    {
      label: "7. 從陽台掉下來",
      pet: CAT,
      complaint: "布丁從陽台掉下來",
      rawAi: {
        categories: ["trauma"],
        precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] },
      },
      expectedAnswerKey: ["traumaMechanism", "高處墜樓或重物壓傷"],
    },
  ];

  for (const tc of cases) {
    const { extraction, handover } = evaluateFromSanitizedAi(tc.pet, tc.complaint, tc.rawAi);
    assert.equal(handover.level, "red", `${tc.label} must evaluate to RED`);
    if (tc.expectedAnswerKey) {
      const [k, v] = tc.expectedAnswerKey;
      assert.ok(
        extraction.precheckedAnswers[k]?.includes(v),
        `${tc.label} must retain precheckedAnswers.${k}=${v}`
      );
    }
    if (tc.expectedVitalKey) {
      const [k, v] = tc.expectedVitalKey;
      assert.ok(
        extraction.precheckedVitals[k]?.includes(v),
        `${tc.label} must retain precheckedVitals.${k}=${v}`
      );
    }
  }

  // Also verify "碰肚子就叫" is retained in case 2 and dog open-mouth panting stays amber (unchanged rule)
  const case2 = sanitizeAiTriageExtraction(
    { precheckedVitals: { painResponse: ["持續劇烈哀嚎痛苦", "抗拒觸碰特定部位"] } },
    DOG,
    "旺財痛到一直叫，碰肚子就叫"
  );
  assert.ok(case2.precheckedVitals.painResponse?.includes("抗拒觸碰特定部位"));

  const dogPant = evaluateFromSanitizedAi(DOG, "旺財嘴巴一直張開喘氣", {
    categories: ["respiratory"],
    precheckedVitals: { breathing: ["張口呼吸"] },
  });
  assert.equal(dogPant.handover.level, "amber", "dog open-mouth breathing alone remains amber");
});

test("colloquial synonyms for all 7 red-flag scenarios stay RED without owner overrides", () => {
  const synonymCases: { pet: typeof CAT; complaint: string; rawAi: Record<string, unknown> }[] = [
    {
      pet: CAT,
      complaint: "布丁後腳拖著走",
      rawAi: { categories: ["paralysis_gait"], precheckedAnswers: { limbScope: ["雙後肢無力或癱瘓"] } },
    },
    {
      pet: CAT,
      complaint: "布丁兩隻後腿沒力",
      rawAi: { categories: ["paralysis_gait"], precheckedAnswers: { limbScope: ["雙後肢無力或癱瘓"] } },
    },
    {
      pet: DOG,
      complaint: "旺財痛到哀嚎",
      rawAi: { precheckedVitals: { painResponse: ["持續劇烈哀嚎痛苦"] } },
    },
    {
      pet: DOG,
      complaint: "旺財痛到一直哭叫",
      rawAi: { precheckedVitals: { painResponse: ["持續劇烈哀嚎痛苦"] } },
    },
    {
      pet: DOG,
      complaint: "旺財剛剛昏過去",
      rawAi: { categories: ["seizure_neuro"], precheckedVitals: { mentation: ["昏迷／意識喪失"] } },
    },
    {
      pet: DOG,
      complaint: "旺財昏厥後才醒",
      rawAi: { categories: ["seizure_neuro"], precheckedVitals: { mentation: ["昏迷／意識喪失"] } },
    },
    {
      pet: CAT,
      complaint: "布丁嘴巴開開的喘",
      rawAi: { categories: ["respiratory"], precheckedVitals: { breathing: ["張口呼吸"] } },
    },
    {
      pet: CAT,
      complaint: "布丁嘴巴張著喘氣",
      rawAi: { categories: ["respiratory"], precheckedVitals: { breathing: ["張口呼吸"] } },
    },
    {
      pet: CAT,
      complaint: "布丁舌頭白白",
      rawAi: { precheckedVitals: { mucousMembrane: ["牙齦蒼白發白"] } },
    },
    {
      pet: CAT,
      complaint: "布丁舌頭顏色很淡",
      rawAi: { precheckedVitals: { mucousMembrane: ["牙齦蒼白發白"] } },
    },
    {
      pet: CAT,
      complaint: "布丁蹲貓砂一直蹲，沒看到尿尿",
      rawAi: { categories: ["urinary"], precheckedAnswers: { urineVolume: ["完全無尿排出"] } },
    },
    {
      pet: CAT,
      complaint: "布丁尿不出來",
      rawAi: { categories: ["urinary"], precheckedAnswers: { urineVolume: ["完全無尿排出"] } },
    },
    {
      pet: CAT,
      complaint: "布丁蹲砂盆沒尿",
      rawAi: { categories: ["urinary"], precheckedAnswers: { urineVolume: ["完全無尿排出"] } },
    },
    {
      pet: CAT,
      complaint: "布丁從陽台摔下來",
      rawAi: { categories: ["trauma"], precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] } },
    },
    {
      pet: CAT,
      complaint: "布丁從樓上掉下來",
      rawAi: { categories: ["trauma"], precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] } },
    },
    {
      pet: CAT,
      complaint: "布丁從窗戶跌下去",
      rawAi: { categories: ["trauma"], precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] } },
    },
  ];

  for (const tc of synonymCases) {
    const { handover } = evaluateFromSanitizedAi(tc.pet, tc.complaint, tc.rawAi);
    assert.equal(handover.level, "red", `synonym "${tc.complaint}" must evaluate to RED`);
  }
});

test("case 7 promotes trauma category when AI gives grounded traumaMechanism without category and exposes critical questions in general prompt", () => {
  // Even when AI omits categories: ["trauma"], verified traumaMechanism promotes trauma -> RED
  const balcony = evaluateFromSanitizedAi(CAT, "布丁從陽台掉下來", {
    categories: [],
    precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] },
  });
  assert.ok(balcony.extraction.categories.includes("trauma"));
  assert.deepEqual(balcony.extraction.precheckedAnswers.traumaMechanism, ["高處墜樓或重物壓傷"]);
  assert.equal(balcony.handover.level, "red");

  // Unseen height-fall phrase where rule detectCategories falls back to ["general"]
  const highPlatform = evaluateFromSanitizedAi(CAT, "布丁從高台摔落", {
    categories: ["eye", "derm_allergy", "reproductive"],
    precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] },
  });
  assert.equal(detectCategories("布丁從高台摔落")[0], "general");
  assert.ok(highPlatform.extraction.categories.includes("trauma"));
  assert.ok(highPlatform.extraction.categories.length <= 3, "AI extra category cap still applies");
  assert.deepEqual(highPlatform.extraction.precheckedAnswers.traumaMechanism, ["高處墜樓或重物壓傷"]);
  assert.equal(highPlatform.handover.level, "red");

  // Rule categories are NEVER evicted when an answer-inferred category is promoted
  const urinaryPlusFall = sanitizeAiTriageExtraction(
    {
      categories: ["eye", "derm_allergy", "reproductive"],
      precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] },
    },
    CAT,
    "布丁從高台摔落，現在蹲砂盆尿不出來"
  );
  assert.equal(urinaryPlusFall.categories[0], "urinary", "rule category stays first");
  assert.ok(urinaryPlusFall.categories.includes("trauma"), "verified answer category promoted");
  assert.equal(urinaryPlusFall.categories.length, 1 + MAX_AI_EXTRA_CATEGORIES);

  // Prompt lists traumaMechanism both when rule detects trauma AND when rule falls back to general
  const traumaPrompt = buildTriageExtractionPrompt(CAT, "布丁從陽台掉下來");
  assert.match(traumaPrompt, /questionId="traumaMechanism"/);
  const generalPrompt = buildTriageExtractionPrompt(CAT, "布丁今天怪怪的");
  assert.match(generalPrompt, /questionId="traumaMechanism"/);
  assert.match(generalPrompt, /questionId="urineVolume"/);
  assert.match(generalPrompt, /questionId="limbScope"/);

  // Ensure T03 rule categories stay unchanged ("後腿小擦傷" must not trigger paralysis_gait)
  assert.deepEqual(
    detectCategories("剛剛散步被機車擦撞到，現在站得起來外表只有後腿小擦傷，但一直發抖喘氣"),
    ["trauma", "respiratory"]
  );
});

test("negated symptoms are NOT prechecked and do NOT turn RED, while false-positive phrases stay blocked", () => {
  const negCases: {
    pet: typeof CAT;
    complaint: string;
    rawAi: Record<string, unknown>;
    expectedLevel: "green" | "amber";
    blockedVital?: [keyof typeof EMPTY_VITALS, string];
    blockedAnswer?: [string, string];
  }[] = [
    {
      pet: CAT,
      complaint: "沒有發紫，牙齦粉紅",
      rawAi: {
        precheckedVitals: { mucousMembrane: ["黏膜發紫發紺", "牙齦粉紅正常"] },
      },
      expectedLevel: "green",
      blockedVital: ["mucousMembrane", "黏膜發紫發紺"],
    },
    {
      pet: CAT,
      complaint: "沒有張口，呼吸正常",
      rawAi: {
        categories: ["respiratory"],
        precheckedVitals: { breathing: ["張口呼吸", "呼吸平穩"] },
      },
      expectedLevel: "green",
      blockedVital: ["breathing", "張口呼吸"],
    },
    {
      pet: DOG,
      complaint: "沒有昏迷，叫牠有反應",
      rawAi: {
        precheckedVitals: { mentation: ["昏迷／意識喪失", "極度虛弱／反應遲鈍"] },
      },
      expectedLevel: "green",
      blockedVital: ["mentation", "昏迷／意識喪失"],
    },
    {
      pet: DOG,
      complaint: "沒有痛到叫",
      rawAi: {
        precheckedVitals: { painResponse: ["持續劇烈哀嚎痛苦"] },
      },
      expectedLevel: "green",
      blockedVital: ["painResponse", "持續劇烈哀嚎痛苦"],
    },
    {
      pet: CAT,
      complaint: "沒喘，只是一直吐",
      rawAi: {
        categories: ["gi_distress", "respiratory"],
        precheckedAnswers: { giFreq: ["頻繁發作 4 次以上"] },
        precheckedVitals: { breathing: ["呼吸變快／胸腹起伏變大", "呼吸平穩"] },
      },
      expectedLevel: "amber",
      blockedVital: ["breathing", "呼吸變快／胸腹起伏變大"],
    },
    {
      pet: CAT,
      complaint: "有尿尿，沒有尿血",
      rawAi: {
        categories: ["urinary"],
        precheckedAnswers: { urineVolume: ["完全無尿排出"] },
      },
      expectedLevel: "green",
      blockedAnswer: ["urineVolume", "完全無尿排出"],
    },
    {
      pet: CAT,
      complaint: "布丁毛一直掉下來，牙齒掉下來",
      rawAi: {
        categories: ["trauma"],
        precheckedAnswers: { traumaMechanism: ["高處墜樓或重物壓傷"] },
      },
      expectedLevel: "green",
      blockedAnswer: ["traumaMechanism", "高處墜樓或重物壓傷"],
    },
  ];

  for (const tc of negCases) {
    const { extraction, handover } = evaluateFromSanitizedAi(tc.pet, tc.complaint, tc.rawAi);
    assert.equal(handover.level, tc.expectedLevel, `"${tc.complaint}" expected ${tc.expectedLevel}`);
    if (tc.blockedVital) {
      const [k, v] = tc.blockedVital;
      assert.ok(
        !extraction.precheckedVitals[k]?.includes(v),
        `"${tc.complaint}" must NOT precheck vitals.${k}=${v}`
      );
    }
    if (tc.blockedAnswer) {
      const [k, v] = tc.blockedAnswer;
      assert.ok(
        !extraction.precheckedAnswers[k]?.includes(v),
        `"${tc.complaint}" must NOT precheck answers.${k}=${v}`
      );
    }
  }

  // Infix negation checks
  assert.equal(hasComplaintEvidence("黏膜發紫發紺", "牙齦沒有發紫"), false);
  assert.equal(hasComplaintEvidence("張口呼吸", "嘴巴沒有張開"), false);
  assert.equal(hasComplaintEvidence("牙齦蒼白發白", "舌頭沒有白白的"), false);
});

test("double negation, ambiguous denial, contrast clauses, and inherently negative symptoms preserve alerts", () => {
  // Double negation: must keep breathing alert and must NOT precheck "呼吸平穩"
  const doubleNeg = evaluateFromSanitizedAi(CAT, "不是沒有喘，是一直喘", {
    categories: ["respiratory"],
    precheckedVitals: { breathing: ["呼吸平穩", "呼吸變快／胸腹起伏變大"] },
  });
  assert.deepEqual(doubleNeg.extraction.precheckedVitals.breathing, ["呼吸變快／胸腹起伏變大"]);
  assert.equal(doubleNeg.handover.level, "amber");

  // Double negation alone without trailing clause still preserves alert
  assert.equal(hasComplaintEvidence("呼吸變快／胸腹起伏變大", "不是沒有喘"), true);
  assert.equal(hasComplaintEvidence("呼吸平穩", "不是沒有喘"), false);

  // Uncertainty queries conservatively keep AI-proposed alerts and NEVER precheck normal options
  const uncertainCyanosis = evaluateFromSanitizedAi(CAT, "不確定有沒有發紫", {
    precheckedVitals: { mucousMembrane: ["黏膜發紫發紺", "牙齦粉紅正常"] },
  });
  assert.deepEqual(uncertainCyanosis.extraction.precheckedVitals.mucousMembrane, ["黏膜發紫發紺"]);
  assert.equal(uncertainCyanosis.handover.level, "red");

  assert.equal(hasComplaintEvidence("黏膜發紫發紺", "不確定舌頭有沒有發紫"), true);
  assert.equal(hasComplaintEvidence("牙齦蒼白發白", "不知道牙齦有沒有白白的"), true);
  assert.equal(hasComplaintEvidence("牙齦粉紅正常", "不知道牙齦有沒有粉紅"), false);
  assert.equal(hasComplaintEvidence("呼吸變快／胸腹起伏變大", "不確定有沒有喘"), true);
  assert.equal(hasComplaintEvidence("呼吸平穩", "不確定有沒有喘"), false);
  assert.equal(hasComplaintEvidence("呼吸平穩", "不確定呼吸是否平穩"), false);

  // Ambiguous/hedged negation and degree-modified double negation keep alerts conservatively
  assert.equal(hasComplaintEvidence("呼吸變快／胸腹起伏變大", "好像沒有喘"), true);
  assert.equal(hasComplaintEvidence("呼吸變快／胸腹起伏變大", "沒有完全不喘"), true);
  for (const phrase of [
    "沒有完全不喘",
    "不完全不喘",
    "沒完全不喘",
    "不是完全沒喘",
    "並非完全不喘",
  ]) {
    const res = evaluateFromSanitizedAi(CAT, phrase, {
      categories: ["respiratory"],
      precheckedVitals: { breathing: ["呼吸平穩", "呼吸變快／胸腹起伏變大"] },
    });
    assert.deepEqual(
      res.extraction.precheckedVitals.breathing,
      ["呼吸變快／胸腹起伏變大"],
      `"${phrase}" must keep abnormal breathing alert and drop normal option`
    );
    assert.equal(res.handover.level, "amber", `"${phrase}" must stay amber`);
  }

  // Genuine single negations remain strictly blocked
  for (const denied of ["沒有喘", "沒喘", "不喘", "完全沒喘"]) {
    assert.equal(
      hasComplaintEvidence("呼吸變快／胸腹起伏變大", denied),
      false,
      `"${denied}" must NOT match abnormal breathing`
    );
  }

  // Contrast clause: normal option pruned in favor of abnormal option in same vital field
  const contrast = sanitizeAiTriageExtraction(
    {
      categories: ["respiratory"],
      precheckedVitals: { breathing: ["呼吸平穩", "呼吸變快／胸腹起伏變大"] },
    },
    CAT,
    "本來沒喘，現在一直喘"
  );
  assert.deepEqual(contrast.precheckedVitals.breathing, ["呼吸變快／胸腹起伏變大"]);

  // Inherently negative symptom phrases must NEVER be harmed by negation handling
  assert.equal(hasComplaintEvidence("精神低落／嗜睡", "不太想動"), true);
  assert.equal(hasComplaintEvidence("精神低落／嗜睡", "不想動"), true);
  assert.equal(hasComplaintEvidence("精神低落／嗜睡", "沒精神"), true);
  assert.equal(hasComplaintEvidence("完全拒食或不喝水", "今天都不吃不喝"), true);
  assert.equal(hasComplaintEvidence("完全無尿排出", "都尿不出來"), true);
  assert.equal(hasComplaintEvidence("雙後肢無力或癱瘓", "後腿站不起來"), true);
  assert.equal(hasComplaintEvidence("昏迷／意識喪失", "叫不醒"), true);
});

test("urinary double negation ('不是沒有尿不出來', '並非沒有尿不出來') stays RED while genuine denial stays GREEN", () => {
  for (const phrase of ["不是沒有尿不出來", "並非沒有尿不出來", "不是完全沒有尿不出來"]) {
    assert.equal(
      hasComplaintEvidence("完全無尿排出", phrase),
      true,
      `"${phrase}" must match 完全無尿排出`
    );
    // Works both when AI proposes the option AND when AI returns completely empty pre-checks
    const withEmptyAi = evaluateFromSanitizedAi(CAT, phrase, {
      categories: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    });
    assert.ok(withEmptyAi.extraction.precheckedAnswers.urineVolume?.includes("完全無尿排出"));
    assert.equal(withEmptyAi.handover.level, "red", `"${phrase}" must stay RED`);
  }

  for (const denied of ["沒有尿不出來", "不是沒尿", "有尿尿，沒有尿血"]) {
    assert.equal(
      hasComplaintEvidence("完全無尿排出", denied),
      false,
      `"${denied}" must NOT match 完全無尿排出`
    );
    const res = evaluateFromSanitizedAi(CAT, denied, {
      categories: ["urinary"],
      precheckedAnswers: { urineVolume: ["完全無尿排出"] },
      precheckedVitals: {},
    });
    assert.equal(res.extraction.precheckedAnswers.urineVolume, undefined);
    assert.equal(res.handover.level, "green", `"${denied}" must stay GREEN`);
  }
});

test("rules auto-precheck explicit critical symptoms and turn RED even when AI returns empty pre-checks or is offline", async () => {
  const criticalCases: { pet: typeof CAT; complaint: string }[] = [
    { pet: CAT, complaint: "布丁後半夜開始後腿站不起來，用拖的" },
    { pet: DOG, complaint: "旺財痛到一直叫，碰肚子就叫" },
    { pet: DOG, complaint: "旺財剛剛暈過去，叫了好久才醒" },
    { pet: CAT, complaint: "布丁嘴巴一直張開喘氣" },
    { pet: CAT, complaint: "布丁舌頭白白的" },
    { pet: CAT, complaint: "陽台掉下來" },
    { pet: CAT, complaint: "布丁從陽台掉下來" },
    { pet: CAT, complaint: "布丁從高台摔落" },
    { pet: CAT, complaint: "布丁蹲貓砂一直蹲，沒看到尿尿" },
    { pet: CAT, complaint: "布丁都尿不出來" },
    { pet: CAT, complaint: "不確定有沒有發紫" },
    { pet: CAT, complaint: "不確定舌頭有沒有發紫" },
    { pet: CAT, complaint: "不知道牙齦有沒有白白的" },
    { pet: DOG, complaint: "誤食了人吃的止痛藥" },
    { pet: DOG, complaint: "吃了止痛藥" },
    { pet: DOG, complaint: "吃了人吃的胃藥" },
    { pet: CAT, complaint: "吞了釣魚線" },
    { pet: CAT, complaint: "吞了牙線" },
    { pet: CAT, complaint: "誤食耳機線" },
    { pet: CAT, complaint: "在高處，掉下來了" },
    { pet: CAT, complaint: "从窗户摔下来" },
    { pet: CAT, complaint: "在窗邊，突然摔下來" },
    { pet: DOG, complaint: "誤食了獸醫開的止痛藥整瓶" },
    { pet: DOG, complaint: "不是沒有吃止痛藥" },
  ];

  for (const tc of criticalCases) {
    // 1) Gemini responds with completely empty pre-checks (real-world conservative Gemini case)
    const emptyAi = evaluateFromSanitizedAi(tc.pet, tc.complaint, {
      categories: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    });
    assert.equal(
      emptyAi.handover.level,
      "red",
      `"${tc.complaint}" must auto-precheck and turn RED even when AI returns {}`
    );

    // 2) Gemini is offline / times out -> rule_fallback must ALSO auto-precheck and turn RED
    const offline = await analyzeComplaintWithAi(
      { pet: tc.pet, complaintText: tc.complaint },
      async () => null
    );
    assert.equal(offline.source, "rule_fallback");
    const offlineHandover = evaluateTriageRuleEngine({
      pet: tc.pet,
      activeMeds: [],
      symptomText: tc.complaint,
      category: offline.categories[0] || "general",
      extraCategories: offline.categories.slice(1),
      answers: offline.precheckedAnswers,
      vitals: { ...EMPTY_VITALS, ...offline.precheckedVitals },
      hasMedia: false,
    });
    assert.equal(
      offlineHandover.level,
      "red",
      `"${tc.complaint}" must auto-precheck and turn RED in offline rule_fallback`
    );
  }

  // Negated and non-critical complaints must NEVER be falsely auto-prechecked to RED
  const safeCases: { pet: typeof CAT; complaint: string }[] = [
    { pet: CAT, complaint: "沒有發紫" },
    { pet: CAT, complaint: "沒有發紫，牙齦粉紅" },
    { pet: CAT, complaint: "牙齦沒有發紫" },
    { pet: CAT, complaint: "沒有張口，呼吸正常" },
    { pet: CAT, complaint: "嘴巴沒有張開" },
    { pet: DOG, complaint: "沒有昏迷，叫牠有反應" },
    { pet: DOG, complaint: "沒有痛到叫" },
    { pet: CAT, complaint: "沒喘，只是一直吐" },
    { pet: CAT, complaint: "舌頭沒有白白的" },
    { pet: CAT, complaint: "沒有從陽台掉下來" },
    { pet: CAT, complaint: "在陽台，沒有掉下來" },
    { pet: CAT, complaint: "布丁毛一直掉下來，牙齒掉下來" },
    { pet: CAT, complaint: "布丁在陽台曬太陽，毛一直掉下來" },
    { pet: CAT, complaint: "貓躲在高處不下來" },
    { pet: CAT, complaint: "光線太暗看不清楚，想線上預約" },
    { pet: DOG, complaint: "今天按時吃了心臟病藥，精神很好" },
    { pet: DOG, complaint: "照醫囑正常服用獸醫開的處方藥，精神正常" },
    { pet: DOG, complaint: "今天按時吃了獸醫開的止痛藥，食慾精神都正常" },
    { pet: DOG, complaint: "沒有吃止痛藥" },
    { pet: CAT, complaint: "沒有吞釣魚線" },
    { pet: DOG, complaint: "剛打完預防針，目前精神正常" },
    { pet: DOG, complaint: "剛剛喝水太急輕輕咳了兩聲，現在呼吸很平穩很有精神" },
    { pet: CAT, complaint: "晚上清貓砂發現大了一次偏軟的便便，沒有血，精神很好" },
  ];

  for (const tc of safeCases) {
    const ruleOnly = extractRuleCriticalPrechecks(tc.pet, tc.complaint);
    assert.equal(
      Object.keys(ruleOnly.precheckedAnswers).length,
      0,
      `"${tc.complaint}" must NOT trigger critical rule precheckedAnswers`
    );
    assert.equal(
      Object.keys(ruleOnly.precheckedVitals).length,
      0,
      `"${tc.complaint}" must NOT trigger critical rule precheckedVitals`
    );

    const res = evaluateFromSanitizedAi(tc.pet, tc.complaint, {
      categories: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    });
    assert.notEqual(res.handover.level, "red", `"${tc.complaint}" must NEVER falsely turn RED`);
  }
});

test("pre-visit owner rule copy and sanitized AI summaries contain zero disease names and no garbled fragments", async () => {
  const FORBIDDEN_DIAGNOSIS_RE =
    /氣胸|血胸|脾肝破裂|內出血|腦震盪|膀胱破裂|癲癇|肺水腫|心衰竭|尿道阻塞|腎衰竭|低血糖/;

  // 1) Static owner-facing triage labels/chips/scenarios must not show pre-visit diagnoses
  for (const label of Object.values(CATEGORY_LABELS)) {
    assert.doesNotMatch(label, FORBIDDEN_DIAGNOSIS_RE, `CATEGORY_LABELS leaked diagnosis: ${label}`);
  }
  for (const chip of QUICK_SYMPTOM_CHIPS) {
    assert.doesNotMatch(
      `${chip.label} ${chip.template}`,
      FORBIDDEN_DIAGNOSIS_RE,
      `QUICK_SYMPTOM_CHIPS leaked diagnosis: ${chip.id}`
    );
  }
  for (const sc of TRIAGE_PRESET_SCENARIOS) {
    assert.doesNotMatch(
      `${sc.label} ${sc.symptomText}`,
      FORBIDDEN_DIAGNOSIS_RE,
      `TRIAGE_PRESET_SCENARIOS leaked diagnosis: ${sc.id}`
    );
  }

  // 2) "從陽台掉下來" rule output + fallback summary + AI summary with leaked diagnoses stay 100% clean
  const balcony = evaluateFromSanitizedAi(CAT, "從陽台掉下來", {
    categories: [],
    precheckedAnswers: {},
    precheckedVitals: {},
  });
  assert.equal(balcony.handover.level, "red");
  const ruleVisibleText = [
    balcony.handover.actionTitle,
    balcony.handover.actionSummary,
    balcony.handover.chiefComplaintTimeline,
    ...balcony.handover.keyObservations,
    ...(balcony.handover.firstAidWarnings || []),
  ].join("\n");
  assert.doesNotMatch(ruleVisibleText, FORBIDDEN_DIAGNOSIS_RE);

  const fallbackBalcony = buildLocalFallbackHandoverSummary({
    pet: CAT,
    handover: balcony.handover,
  });
  assert.doesNotMatch(
    `${fallbackBalcony.summary}\n${fallbackBalcony.preVisitReminders.join("\n")}`,
    FORBIDDEN_DIAGNOSIS_RE
  );

  const aiBalcony = await generateAiHandoverSummary(
    { pet: CAT, handover: balcony.handover },
    async () => ({
      summary:
        "• 主訴從陽台掉下來，可能存在氣胸、脾肝破裂內出血或腦震盪。\n• 需注意是否有膀胱破裂或癲癇。\n• 規則已鎖定紅燈，請使用硬板平穩搬運並立即前往急診。",
      preVisitReminders: ["搬運時維持水平避免折彎脊椎，疑似氣胸請保持通風。"],
    })
  );
  const aiVisible = `${aiBalcony.summary}\n${aiBalcony.preVisitReminders.join("\n")}`;
  assert.doesNotMatch(aiVisible, FORBIDDEN_DIAGNOSIS_RE);
  assert.match(aiBalcony.summary, /從陽台掉下來/);
  assert.match(aiBalcony.summary, /立即前往急診/);

  // 3) No garbled residue like "誤食人類" or "公貓泌高危紅燈條件"
  const humanDrugClean = sanitizePreVisitOwnerText("誤食人類止痛藥，請攜帶包裝立即就醫。");
  assert.doesNotMatch(humanDrugClean, /止痛藥/);
  assert.doesNotMatch(humanDrugClean, /誤食人類[，。！？\s]*$/);
  assert.doesNotMatch(humanDrugClean, /誤食人類，/);
  assert.match(humanDrugClean, /誤食人類常用藥物/);
  assert.match(humanDrugClean, /攜帶包裝立即就醫/);

  const urinaryClean = sanitizePreVisitOwnerText("公貓泌尿道阻塞屬高危紅燈條件，請立即急診。");
  assert.doesNotMatch(urinaryClean, /尿道阻塞/);
  assert.doesNotMatch(urinaryClean, /公貓泌高危/);
  assert.match(urinaryClean, /公貓急性排尿困難/);

  const bladderClean = sanitizePreVisitOwnerText("疑似膀胱破裂，請立即急診。");
  assert.doesNotMatch(bladderClean, /膀胱破裂/);
  assert.doesNotMatch(bladderClean, /^疑似[，。]/);
  assert.match(bladderClean, /請立即急診/);
});

test("urinary rule auto-precheck does NOT fabricate '過去 6 小時內' when owner did not mention duration", async () => {
  for (const complaint of ["布丁都尿不出來", "布丁蹲貓砂一直蹲，沒看到尿尿"]) {
    const res = evaluateFromSanitizedAi(CAT, complaint, {
      categories: [],
      precheckedAnswers: {},
      precheckedVitals: {},
    });
    assert.equal(res.handover.level, "red");
    const obsText = res.handover.keyObservations.join("\n");
    assert.doesNotMatch(obsText, /過去\s*6\s*小時|6\s*小時/, `keyObservations must not invent 6h for "${complaint}"`);

    const fallback = buildLocalFallbackHandoverSummary({
      pet: CAT,
      handover: res.handover,
    });
    assert.doesNotMatch(fallback.summary, /過去\s*6\s*小時|6\s*小時/);

    // Even if Gemini tries to fabricate "過去 6 小時內", runtime guard strips it
    const aiSummary = await generateAiHandoverSummary(
      { pet: CAT, handover: res.handover },
      async () => ({
        summary:
          "• 分級鎖定：紅燈（立即就醫）。\n• 過去 6 小時內完全無尿排出，請立即攜帶毛孩前往 24H 急診檢查。",
        preVisitReminders: ["出發前請先電聯急診院所。"],
      })
    );
    assert.doesNotMatch(aiSummary.summary, /過去\s*6\s*小時|6\s*小時/);
    assert.match(aiSummary.summary, /完全無尿排出/);
  }

  // When owner explicitly mentions 6 hours, keep it intact
  const explicit6h = evaluateFromSanitizedAi(CAT, "布丁過去 6 小時內都尿不出來", {
    categories: ["urinary"],
    precheckedAnswers: { urineVolume: ["完全無尿排出"], duration: ["1–6 小時"] },
    precheckedVitals: {},
  });
  const aiExplicit = await generateAiHandoverSummary(
    { pet: CAT, handover: explicit6h.handover, onsetTimeline: "過去 6 小時內" },
    async () => ({
      summary: "• 分級鎖定：紅燈。\n• 飼主敘述過去 6 小時內完全無尿排出，請立即前往急診。",
      preVisitReminders: ["出發前請先電聯急診院所。"],
    })
  );
  assert.match(aiExplicit.summary, /6\s*小時/);
});
