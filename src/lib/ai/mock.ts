import type { ParsedDocument } from "../parseDocument.ts";
import { flagCriticals } from "../triage.ts";
import { allowedRuleIds, allowedToxinIds, keepKnownIds } from "./catalog.ts";
import { finalizeSymptomMatch } from "./match.ts";
import { acceptPhotoTicks } from "./photoTicks.ts";
import { filterOwnerText, tightenPlainSummary } from "./safety.ts";
import type { AiProvider, PhotoRead, SummaryInput, SymptomMatch } from "./types.ts";

const CLUES: { re: RegExp; rules?: string[]; toxins?: string[] }[] = [
  { re: /喘|呼吸|張口/, rules: ["R01"] },
  { re: /躺|不太動|叫不醒|站不起|倒下|不動|沒什麼反應/, rules: ["R02"] },
  { re: /抽/, rules: ["R03"] },
  { re: /尿不出|砂盆|貓砂/, rules: ["R04"] },
  { re: /肚子.*鼓|鼓.*肚子/, rules: ["R05"] },
  { re: /流血|出血/, rules: ["R06"] },
  { re: /牙齦.*(白|紫)|發白|發紫/, rules: ["R07"] },
  { re: /車禍|摔|掉下來|被咬/, rules: ["R08"] },
  { re: /百合/, toxins: ["TX-LILY"] },
  { re: /巧克力/, toxins: ["TX-CHOC"] },
  { re: /葡萄/, toxins: ["TX-GRAPE"] },
  { re: /木糖醇|口香糖/, toxins: ["TX-XYL"] },
  { re: /老鼠藥/, toxins: ["TX-ROD"] },
  { re: /普拿疼|布洛芬|止痛藥/, toxins: ["TX-ACET"] },
  { re: /蟾蜍/, toxins: ["TX-TOAD"] },
  { re: /蛇/, toxins: ["TX-SNAKE"] },
  { re: /痛|跛/, rules: ["Y09"] },
  { re: /腫/, rules: ["Y10"] },
  { re: /吐/, rules: ["Y01"] },
];

export function mockMatchSymptoms(text: string): SymptomMatch {
  const rules = new Set<string>();
  const toxins = new Set<string>();
  for (const clue of CLUES) {
    if (!clue.re.test(text)) continue;
    clue.rules?.forEach((id) => rules.add(id));
    clue.toxins?.forEach((id) => toxins.add(id));
  }
  rules.add("NOT-A-RULE");
  return {
    ruleIds: keepKnownIds([...rules], allowedRuleIds()),
    toxinIds: keepKnownIds([...toxins], allowedToxinIds()),
    source: "mock",
  };
}

export function mockPhoto(hint: "medbag" | "lab" | "vaccine" = "medbag"): ParsedDocument {
  if (hint === "lab") {
    const rows = [
      { code: "K", name: "鉀", value: 7.2, unit: "mmol/L" },
      { code: "GLU", name: "血糖", value: 95, unit: "mg/dL" },
    ];
    const critical = new Set(flagCriticals(rows).map((item) => item.code));
    return {
      rawText: "示範檢驗單",
      redactedText: "鉀 7.2 mmol/L\n血糖 95 mg/dL",
      medbag: null,
      labs: rows.map((row) => ({ ...row, critical: critical.has(row.code) })),
      records: [],
    };
  }
  if (hint === "vaccine") {
    return {
      rawText: "示範疫苗本",
      redactedText: "2026-01-15 狂犬病疫苗",
      medbag: null,
      labs: [],
      records: [{ kind: "vaccine", label: "狂犬病疫苗", date: "2026-01-15" }],
    };
  }
  return {
    rawText: "示範藥袋",
    redactedText: "快樂動物醫院\n飼主 王小明\n動物 貓\n體重 4.2 kg\n日期 2026/12/05",
    medbag: {
      clinic: "快樂動物醫院",
      owner: "王小明",
      animal: "貓",
      petName: "We",
      weightKg: "4.2",
      visitDate: "2026/12/05",
      hidClinicalText: true,
    },
    labs: [],
    records: [],
  };
}

function mockPrevisitRaw(input: SummaryInput): string {
  const lines = [
    input.story ? `飼主說：${input.story}` : "",
    input.triggers.length ? `清單：${input.triggers.map((item) => item.id).join("、")}` : "",
    input.labs.length ? `數字：${input.labs.map((lab) => `${lab.name} ${lab.value} ${lab.unit}`).join("、")}` : "",
    input.records.length ? `預防紀錄：${input.records.join("、")}` : "",
    "可能是急性膀胱炎。建議 Amoxicillin 每日2次。",
    "這只是整理給醫院的觀察，不是診斷。",
  ];
  return lines.filter(Boolean).join("\n");
}

function mockPlainRaw(vetText: string): string {
  return [
    "今天已經讓獸醫看過。請照醫院當場講的方式照顧。若又變嚴重，回到急診頁再看一次。",
    "可能是急性膀胱炎。建議 Amoxicillin 每日2次。",
    vetText.trim() ? "請以醫院當場說明為準。" : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export const mockProvider: AiProvider = {
  id: "mock",
  label: "示範 AI（不是 Gemini）",
  async matchPhoto(dataUrl: string) {
    const bleed = dataUrl.includes("bleed");
    return {
      ...acceptPhotoTicks({
        ruleIds: bleed ? ["R06", "膀胱炎", "NOPE"] : [],
        toxinIds: bleed ? ["TX-HUMAN", "nope"] : [],
        caption: bleed ? "看到紅色的血。可能是急性膀胱炎。" : "",
      }),
      source: "mock" as const,
    };
  },
  async matchSymptoms(text: string) {
    const matched = mockMatchSymptoms(text);
    const finalized = finalizeSymptomMatch(text, matched.ruleIds, matched.toxinIds);
    return { ...finalized, source: "mock" as const };
  },
  async readPhoto(_dataUrl: string, hint?: "medbag" | "lab" | "vaccine"): Promise<PhotoRead> {
    return { document: mockPhoto(hint || "medbag"), source: "mock" };
  },
  async previsitSummary(input: SummaryInput) {
    const filtered = filterOwnerText(mockPrevisitRaw(input));
    return { ...filtered, source: "mock" };
  },
  async plainOwnerSummary(vetText: string, petName = "") {
    const filtered = filterOwnerText(mockPlainRaw(vetText));
    return { ...tightenPlainSummary(filtered.text, vetText, petName), source: "mock" };
  },
};
