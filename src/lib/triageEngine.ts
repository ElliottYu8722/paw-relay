import { TAOYUAN_DEMO_CLINICS } from "@/data/demoData";
import { Medication, PetProfile, SoapHandover, TriageLevel, TriageQuestion } from "@/types/pet";

export type TriageCategory =
  | "foreign_body_bleeding"
  | "respiratory"
  | "toxin"
  | "urinary"
  | "eye"
  | "neuro"
  | "gi"
  | "general";

export interface TriageInput {
  pet: PetProfile;
  activeMeds: Medication[];
  symptomText: string;
  category: TriageCategory;
  answers: Record<string, string>;
  hasMedia: boolean;
  mediaNote?: string;
  recentChronicSnapshot?: string;
  includeDemoClinics?: boolean;
}

export const TRIAGE_PRESET_SCENARIOS = [
  {
    id: "sc-urinary",
    tag: "紅燈示範",
    tone: "red" as const,
    label: "公貓夜間蹲砂盆無尿排出",
    petId: "pet-pudding",
    category: "urinary" as const,
    symptomText: "凌晨 01:30 開始一直進出貓砂盆超過 6 次，每次蹲很久但完全沒有尿液結塊，還會低鳴跟舔肚子。",
    mediaNote: "貓砂盆無尿結塊照片 ＋ 12 秒行為短片",
  },
  {
    id: "sc-hypo",
    tag: "慢性病聯動",
    tone: "red" as const,
    label: "糖尿病貓注射後無力搖晃",
    petId: "pet-mochi",
    category: "neuro" as const,
    symptomText: "早上打完胰島素後中午突然走路搖晃、精神很差、叫牠不太理人。",
    mediaNote: "10 秒步態不穩短片",
  },
  {
    id: "sc-eye",
    tag: "眼科急症",
    tone: "red" as const,
    label: "右眼突發紅腫緊閉流淚",
    petId: "pet-pudding",
    category: "eye" as const,
    symptomText: "剛剛突然抓眼睛，現在右眼完全睜不開、眼白很紅而且一直流眼淚。",
    mediaNote: "右眼近拍照片（清晰對焦）",
  },
  {
    id: "sc-toxin",
    tag: "毒理高敏",
    tone: "red" as const,
    label: "誤食黑巧克力／百合暴露",
    petId: "pet-odi",
    category: "toxin" as const,
    symptomText: "大概 30 分鐘前偷吃到桌上的黑巧克力，目前還沒吐但很擔心。",
    mediaNote: "包裝成分表照片",
  },
  {
    id: "sc-mild-gi",
    tag: "綠燈示範",
    tone: "green" as const,
    label: "單次吐毛球・活動力如常",
    petId: "pet-pudding",
    category: "gi" as const,
    symptomText: "剛剛吐了一小坨毛球跟透明口水，吐完馬上又跑去玩逗貓棒也想吃零食。",
    mediaNote: "嘔吐物照片",
  },
];

export const CATEGORY_LABELS: Record<TriageCategory, string> = {
  foreign_body_bleeding: "尖銳異物吞食／出血創傷",
  respiratory: "呼吸急促／呼吸困難",
  toxin: "毒物／高風險物質暴露",
  urinary: "排尿困難／泌尿異常",
  eye: "急性眼部變化",
  neuro: "神經意識／步態／抽搐異常",
  gi: "消化道嘔吐／腹瀉",
  general: "一般急性異常評估",
};

/**
 * Priority-ordered clinical category detection (most life-threatening first)
 */
export function detectCategory(text: string): TriageCategory {
  const lower = text.toLowerCase();
  if (/玻璃|碎玻璃|針|刀|銳|骨頭|異物|吞|線|橡皮筋|吐血|咳血|出血|大出血|流血|血便|黑便|車禍|墜樓|咬傷|外傷|骨折/.test(lower)) {
    return "foreign_body_bleeding";
  }
  if (/喘|呼吸|張口|舌頭發紫|胸腹|窒息|嗆到|呼吸困難/.test(lower)) {
    return "respiratory";
  }
  if (/百合|巧克力|葡萄|藥|殺蟲|誤食|清潔劑|中毒|洋蔥|木糖醇|防凍液|老鼠藥|農藥/.test(lower)) {
    return "toxin";
  }
  if (/尿|砂盆|蹲|血尿|滴尿/.test(lower)) {
    return "urinary";
  }
  if (/眼|瞳孔|失明|撞到|角膜|眼白|睜不開|流淚/.test(lower)) {
    return "eye";
  }
  if (/抽搐|抽動|癲癇|倒地|搖晃|昏迷|無力|發作|抽筋/.test(lower)) {
    return "neuro";
  }
  if (/吐|拉肚子|軟便|腹瀉|乾嘔|不吃/.test(lower)) {
    return "gi";
  }
  return "general";
}

export function getDynamicQuestions(category: TriageCategory, pet: PetProfile): TriageQuestion[] {
  const baseDuration: TriageQuestion = {
    id: "duration",
    question: "這個狀況大約從什麼時候開始、持續多久了？",
    options: [
      { label: "剛發生（1 小時內）", value: "1 小時內", riskWeight: 1 },
      { label: "持續 2–6 小時且未改善", value: "2–6 小時未改善", riskWeight: 2 },
      { label: "超過 6 小時或持續惡化", value: "超過 6 小時／持續惡化", riskWeight: 3 },
      { label: "不確定確切時間", value: "時間不確定", riskWeight: 2 },
    ],
  };

  const baseVital: TriageQuestion = {
    id: "vital",
    question: "目前的精神、呼吸與牙齦顏色看起來如何？",
    options: [
      { label: "精神活動力正常、呼吸平穩、牙齦粉紅", value: "精神正常、呼吸平穩", riskWeight: 0 },
      { label: "明顯焦躁、精神低落或抗拒觸碰", value: "精神焦躁／明顯下降", riskWeight: 2 },
      { label: "牙齦發白蒼白、張口呼吸、虛弱站不穩或意識模糊", value: "牙齦蒼白／呼吸費力／虛弱", riskWeight: 6 },
      { label: "現場看不清楚或不確定", value: "資訊不足不確定", riskWeight: 3 },
    ],
  };

  if (category === "foreign_body_bleeding") {
    return [
      {
        id: "bleedOrSharp",
        question: "目前觀察到的出血量或吞入異物型態最接近哪一項？",
        options: [
          { label: "持續吐鮮血、血塊，或懷疑吞入尖銳物（碎玻璃、針、尖骨）", value: "持續吐血／尖銳異物吞食", riskWeight: 7 },
          { label: "持續活動性出血（傷口滲血止不住）或大量血便／黑便", value: "持續出血或大量血便", riskWeight: 7 },
          { label: "疑似吞入線狀物／玩具／布塊，目前無明顯出血", value: "疑似異物吞食（尚未見出血）", riskWeight: 5 },
          { label: "表層小擦傷且已止血，僅微紅", value: "表層輕微外傷已止血", riskWeight: 1 },
        ],
      },
      {
        id: "painOrGag",
        question: `${pet.name} 是否出現吞嚥困難、反覆乾嘔、大量流口水或明顯劇痛？`,
        options: [
          { label: "有，反覆作嘔、流血水口水、弓背或無法站立", value: "反覆作嘔／劇痛／流血水", riskWeight: 5 },
          { label: "偶爾舔嘴或顯得不安", value: "輕度不安／舔嘴", riskWeight: 2 },
          { label: "目前尚未觀察到上述現象", value: "暫無明顯作嘔劇痛", riskWeight: 0 },
        ],
      },
      baseVital,
    ];
  }

  if (category === "respiratory") {
    return [
      {
        id: "breathPattern",
        question: `${pet.name} 目前的呼吸型態最接近哪一種？`,
        options: [
          { label: "張口呼吸（尤其貓咪）、伸長脖子呼吸、舌頭或牙齦發紫／蒼白", value: "張口呼吸／黏膜發紫蒼白", riskWeight: 8 },
          { label: "休息時胸腹劇烈起伏、呼吸費力或明顯變快（>40 次／分）", value: "休息時呼吸費力急促", riskWeight: 6 },
          { label: "間歇性咳嗽或打噴嚏，平靜時呼吸順暢", value: "間歇咳嗽、平靜呼吸順暢", riskWeight: 2 },
        ],
      },
      baseDuration,
      baseVital,
    ];
  }

  if (category === "urinary") {
    return [
      {
        id: "urineOutput",
        question: "過去 6 小時內，有看到實際排出的尿液或正常大小的尿塊嗎？",
        options: [
          { label: "完全沒有尿，或只滴出幾滴／反覆空蹲", value: "完全無尿或僅數滴", riskWeight: 6 },
          { label: "有尿但次數變多、帶血色或低鳴", value: "頻尿或帶血色", riskWeight: 3 },
          { label: "尿量與大小正常", value: "尿量正常", riskWeight: 0 },
          { label: "多寵家庭不確定是哪隻尿的", value: "不確定有無排尿", riskWeight: 4 },
        ],
      },
      baseDuration,
      baseVital,
    ];
  }

  if (category === "toxin") {
    return [
      {
        id: "toxinType",
        question: "接觸或誤食的物質最接近哪一類？",
        options: [
          { label: "百合／人類藥物／殺蟲劑／老鼠藥／防凍液", value: "極高風險毒物暴露", riskWeight: 7 },
          { label: "黑巧克力／葡萄／木糖醇／洋蔥大蒜", value: "高風險食物暴露", riskWeight: 6 },
          { label: "不明物質或包裝已損毀無法確認成分", value: "不明物質暴露", riskWeight: 5 },
        ],
      },
      {
        id: "toxinTime",
        question: "距離接觸或誤食大約經過多久？",
        options: [
          { label: "2 小時內（黃金評估時間窗）", value: "暴露後 2 小時內", riskWeight: 4 },
          { label: "2–6 小時", value: "暴露後 2–6 小時", riskWeight: 3 },
          { label: "不確定什麼時候吃到", value: "暴露時間不明", riskWeight: 4 },
        ],
      },
      baseVital,
    ];
  }

  if (category === "eye") {
    return [
      {
        id: "eyeSign",
        question: "目前眼睛外觀最明顯的變化是？",
        options: [
          { label: "眼球混濁發白、瞳孔異常放大、外傷穿刺或突然撞到東西", value: "急性視力／眼球結構異常", riskWeight: 6 },
          { label: "緊閉睜不開、劇烈瞇眼、眼白明顯紅腫或黃綠分泌物", value: "緊閉睜不開／明顯紅腫", riskWeight: 4 },
          { label: "輕微流淚，仍可正常睜眼活動", value: "輕微流淚可睜眼", riskWeight: 1 },
        ],
      },
      baseDuration,
      baseVital,
    ];
  }

  if (category === "neuro") {
    return [
      {
        id: "neuroSign",
        question: "目前觀察到的神經或意識表現是？",
        options: [
          { label: "抽搐超過 3–5 分鐘、24 小時內多次發作或未恢復意識", value: "持續抽搐／叢集／意識未恢復", riskWeight: 7 },
          { label: "突然走路搖晃、虛脫站不穩或眼神呆滯", value: "步態不穩／虛弱呆滯", riskWeight: 6 },
          { label: "短暫異常已恢復正常互動", value: "短暫異常已恢復", riskWeight: 3 },
        ],
      },
      baseDuration,
      baseVital,
    ];
  }

  if (category === "gi") {
    return [
      {
        id: "giSeverity",
        question: `過去 12 小時內，${pet.name} 嘔吐或腹瀉的頻率與內容物？`,
        options: [
          { label: "單次吐毛球或少量未消化飼料，之後喝水與精神完全正常", value: "單次輕微、活動力如常", riskWeight: 0 },
          { label: "反覆嘔吐 2–3 次以上、喝水就吐，或伴隨食慾明顯下降", value: "反覆嘔吐／喝水即吐", riskWeight: 4 },
          { label: "嘔吐物帶血／咖啡渣色、大量水瀉帶血，或腹部鼓脹乾嘔", value: "嘔吐帶血／血便／腹部鼓脹", riskWeight: 7 },
          { label: "剛回家才發現地上有嘔吐物，不確定次數", value: "資訊不足不確定", riskWeight: 3 },
        ],
      },
      baseDuration,
      baseVital,
    ];
  }

  return [
    {
      id: "freq",
      question: `過去 12 小時內，${pet.name} 出現此異常的頻率或嚴重度？`,
      options: [
        { label: "僅單次輕微出現，之後活動力食慾如常", value: "單次輕微、活動力如常", riskWeight: 0 },
        { label: "反覆發生 2–3 次，或伴隨食慾下降", value: "反覆發生或食慾下降", riskWeight: 3 },
        { label: "持續惡化、出血或無法承重／極度痛苦", value: "持續惡化／出血／劇痛", riskWeight: 6 },
        { label: "不確定（剛回家才看到）", value: "資訊不足", riskWeight: 3 },
      ],
    },
    baseDuration,
    baseVital,
  ];
}

export function evaluateTriageRuleEngine(input: TriageInput): SoapHandover {
  const {
    pet,
    activeMeds,
    symptomText,
    category,
    answers,
    hasMedia,
    mediaNote,
    recentChronicSnapshot,
    includeDemoClinics = false,
  } = input;
  const text = `${symptomText} ${Object.values(answers).join(" ")}`;

  let score = 0;
  const triggerReasons: string[] = [];
  const firstAidWarnings: string[] = [];

  // 1. Hard Red-Flag Guardrails (Zero False Negative Priority)
  if (/吐血|咳血|大出血|持續出血|碎玻璃|尖銳異物|玻璃|針|咖啡渣|血便/.test(text)) {
    score += 12;
    triggerReasons.push("高危紅燈條件：疑似吐血、出血或吞食尖銳異物（極高消化道穿孔／失血風險）");
    firstAidWarnings.push("切勿自行催吐或餵食牛奶、油類、人類止血／胃藥，尖銳異物催吐可能造成食道嚴重二次撕裂。");
    firstAidWarnings.push("請保留嘔吐物或異物殘骸照片供急診獸醫師評估，並保持毛孩安靜減少晃動。");
  }
  if (/車禍|墜樓|骨折|咬傷/.test(text)) {
    score += 10;
    triggerReasons.push("高危紅燈條件：重大外傷或撞擊（可能伴隨內出血，即使外表無明顯傷口仍須立即就醫）");
    firstAidWarnings.push("移動時請盡量平穩托住身體，避免壓迫胸腹部。");
  }
  if (/完全無尿|無尿|空蹲/.test(text) && pet.species === "cat" && pet.sex === "male") {
    score += 10;
    triggerReasons.push("高危紅燈條件：公貓排尿困難／無尿液排出");
  }
  if (/張口呼吸|呼吸費力|呼吸急促|舌頭發紫|黏膜發紫|牙齦蒼白/.test(text)) {
    score += 10;
    triggerReasons.push("高危紅燈條件：呼吸窘迫或黏膜循環異常徵象");
    firstAidWarnings.push("運送途中保持通風涼爽、減少緊迫與壓迫頸胸，請先電聯確認急診室備妥氧氣照護。");
  }
  if (/極高風險毒物|高風險食物暴露|百合|巧克力|人類藥|殺蟲劑|老鼠藥|防凍液/.test(text)) {
    score += 9;
    triggerReasons.push("高危紅燈條件：高風險物質暴露（早期可能尚未出現症狀，仍須立即評估）");
    firstAidWarnings.push("未經獸醫師指示切勿自行催吐，出發時請攜帶外包裝或成分表照片。");
  }
  if (/持續抽搐|叢集|意識未恢復|虛弱|步態不穩|昏迷|倒地/.test(text)) {
    score += 9;
    triggerReasons.push("高危紅燈條件：神經意識或步態急性異常");
  }
  if (/急性視力|緊閉睜不開|撞到東西|瞳孔異常放大/.test(text)) {
    score += 8;
    triggerReasons.push("高危紅燈條件：急性眼部變化需盡速專科或急診評估");
    firstAidWarnings.push("請立即配戴頭套避免抓揉眼睛，切勿自行點用過去殘留的類固醇眼藥水。");
  }

  // 2. High-Risk Profile Modifiers
  const hasDiabetes = pet.chronicConditions.some((c) => c.includes("糖尿病"));
  const hasHypertension = pet.chronicConditions.some((c) => c.includes("高血壓"));
  const hasEpilepsy = pet.chronicConditions.some((c) => c.includes("癲癇"));

  if (hasDiabetes && /搖晃|無力|呆滯|抽動|沒吃|胰島素/.test(text)) {
    score += 10;
    triggerReasons.push("慢性病修飾因子：已知糖尿病史合併低血糖警戒徵兆");
  }
  if (hasHypertension && /失明|撞到|瞳孔|搖晃|眼/.test(text)) {
    score += 8;
    triggerReasons.push("慢性病修飾因子：已知高血壓史合併急性眼部或神經異常");
  }
  if (hasEpilepsy && /抽搐|發作|漏藥/.test(text)) {
    score += 6;
    triggerReasons.push("慢性病修飾因子：已知癲癇追蹤病史");
  }
  if (pet.ageYears >= 10 || pet.ageYears < 1) {
    score += 2;
    triggerReasons.push(`高風險族群修飾：${pet.ageYears >= 10 ? "高齡" : "幼齡"}（縮短居家觀察容忍時限）`);
  }

  // 3. Conservative Escalation when uncertain
  if (/不確定|不明|資訊不足/.test(text)) {
    score += 3;
    triggerReasons.push("安全護欄：部分關鍵資訊不確定，系統採保守升級原則");
  }

  if (/反覆|喝水即吐|精神焦躁|2–6 小時|超過 6 小時|頻尿|疑似異物/.test(text)) {
    score += 4;
  }
  if (/持續惡化|劇痛|腹部鼓脹|作嘔/.test(text)) {
    score += 8;
  }

  let level: TriageLevel = "green";
  if (score >= 7) level = "red";
  else if (score >= 3) level = "amber";

  const actionMap: Record<TriageLevel, { title: string; summary: string; reeval: string }> = {
    red: {
      title: "紅燈行動建議：請立即前往具 24H 急診條件之院所",
      summary:
        "依您提供的可觀察現象與健康檔背景，已符合高危紅燈行動條件。請先電聯 24 小時急診院所確認此刻可直接收治後立即出發，切勿等待觀察。",
      reeval: "立即出發（出發前先電聯院所）",
    },
    amber: {
      title: "黃燈行動建議：請盡速預約今日門診或先電聯獸醫院諮詢",
      summary:
        "目前觀察未命中立即危及生命之紅燈條件，但存在需專業評估或資訊尚待釐清之風險。建議今日內安排看診，或先電聯原看診院所確認。",
      reeval: "未來 2–4 小時內密切觀察，未改善即改走紅燈",
    },
    green: {
      title: "綠燈行動建議：可先居家密切觀察並持續記錄",
      summary:
        "目前描述之輕微現象與精神活動力尚稱穩定，可先於家中持續記錄食慾、飲水、排泄與精神變化。本結果絕非「保證沒事」，若出現下方任一警戒線請立即改走紅燈。",
      reeval: "每 4–6 小時檢視一次，超過 24 小時未恢復請就診",
    },
  };

  const queryByCat: Record<TriageCategory, string> = {
    foreign_body_bleeding: "canine feline gastrointestinal foreign body hematemesis emergency endoscopy",
    urinary: "feline urethral obstruction emergency triage management",
    respiratory: "canine feline acute respiratory distress emergency oxygen",
    toxin: "small animal toxicosis decontamination emergency management",
    eye: "canine feline acute ocular emergency corneal ulcer glaucoma",
    neuro: hasDiabetes
      ? "feline diabetes mellitus hypoglycemia emergency insulin"
      : "canine feline status epilepticus cluster seizures ACVIM consensus",
    gi: "canine feline acute vomiting gastroenteritis management",
    general: "small animal emergency triage stabilization",
  };

  const now = new Date();
  const formattedTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  return {
    id: `ho-${Date.now()}`,
    petId: pet.id,
    createdAt: formattedTime,
    level,
    actionTitle: actionMap[level].title,
    actionSummary: actionMap[level].summary,
    chiefComplaintTimeline: `${symptomText}${
      answers.duration ? `（持續時間：${answers.duration}）` : ""
    }`,
    keyObservations: [
      `辨識評估分類：${CATEGORY_LABELS[category]}`,
      ...Object.values(answers).map((val) => `追問回覆：${val}`),
      ...triggerReasons,
    ],
    multimodalNote: hasMedia ? mediaNote || "飼主已附加現場照片／短片（待診間檢視）" : undefined,
    authorizedHistory: {
      chronicConditions: pet.chronicConditions.length ? pet.chronicConditions : ["無已知慢性病史"],
      activeMedsSummary: activeMeds.length
        ? activeMeds.map(
            (m) =>
              `${m.name}${m.eyeSide ? ` (${m.eyeSide})` : ""}｜${m.frequencyText}${
                m.logs[0] ? `｜最近給藥 ${m.logs[0].takenAt}` : ""
              }`
          )
        : ["目前無登錄使用中處方藥"],
      allergies: pet.allergies.length ? pet.allergies : ["無已知藥物過敏"],
      recentChronicSnapshot,
    },
    escalationConditions: [
      "出現張口喘氣、呼吸急促或牙齦黏膜蒼白／發紫",
      "反覆吐血、出血不止、突然虛脫無力、步態不穩或抽搐",
      "超過 12 小時完全無尿或症狀在觀察時間窗內持續惡化",
    ],
    firstAidWarnings: firstAidWarnings.length ? firstAidWarnings : undefined,
    reevalWindow: actionMap[level].reeval,
    recommendedClinics: includeDemoClinics
      ? level === "red"
        ? TAOYUAN_DEMO_CLINICS.filter((c) => c.is24h)
        : TAOYUAN_DEMO_CLINICS
      : [],
    syncedToDiary: false,
    suggestedJournalQuery: queryByCat[category],
  };
}
