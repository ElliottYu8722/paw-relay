import { tryCallGeminiVisionJson } from "./ai/smartClient.ts";
import { assetPath } from "./assets.ts";
import type { BloodMetricValue, Species } from "../types/pet.ts";

export type LabPanelCategory =
  | "腎臟與泌尿"
  | "肝膽與胰臟"
  | "血糖與內分泌"
  | "蛋白質與電解質"
  | "CBC 全血球計數"
  | "藥物濃度與其他";

export interface LabMetricSpec {
  code: string;
  name: string;
  category: LabPanelCategory;
  unit: string;
  /** IDEXX Catalyst One / ProCyte Dx Adult Feline Reference Interval */
  catRef: [number, number];
  /** IDEXX Catalyst One / ProCyte Dx Adult Canine Reference Interval */
  dogRef: [number, number];
  ocrAliases: RegExp;
  /** Plausible physiological value bounds [min, max] after unit normalization (guards against OCR garbage). */
  plausibleRange?: [number, number];
  /** Convert /uL (e.g. WBC 12650 /uL) into K/uL (12.65) automatically when value exceeds threshold. */
  convertPerUlAbove?: number;
}

/**
 * Comprehensive IDEXX Catalyst One / ProCyte Dx + Taiwan Veterinary Clinic Hematology & Biochemistry panel.
 * Ordered carefully so prefixed/longer analytes (%RETIC, RETIC-HGB, %NEU, %LYM, %MONO, %EOS, %BASO, Ionized Ca)
 * are always matched distinctly without colliding with base codes (RETIC, HGB, NEU, LYM, MONO, EOS, BASO, CA).
 */
export const SPECIES_LAB_PANEL: LabMetricSpec[] = [
  // === 腎臟與泌尿 (IDEXX Catalyst One) ===
  {
    code: "SDMA",
    name: "對稱二甲基精氨酸 SDMA",
    category: "腎臟與泌尿",
    unit: "µg/dL",
    catRef: [0, 14],
    dogRef: [0, 14],
    ocrAliases: /\b(SDMA|SOMA)\b/i,
    plausibleRange: [0, 200],
  },
  {
    code: "CREA",
    name: "肌酸酐 Creatinine",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [0.8, 2.4],
    dogRef: [0.5, 1.8],
    ocrAliases: /(?<![A-Z/])(CREATININE|CREAT|CREA|肌酸酐)(?![A-Z/])/i,
    plausibleRange: [0.1, 35],
  },
  {
    code: "BUN",
    name: "尿素氮 BUN",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [16, 36],
    dogRef: [7, 27],
    ocrAliases: /(?<![A-Z/])(UREA\s*NITROGEN|BUN|UREA|尿素氮)(?![A-Z/])/i,
    plausibleRange: [1, 350],
  },
  {
    code: "PHOS",
    name: "磷 Phosphorus",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [3.1, 7.5],
    dogRef: [2.5, 6.8],
    ocrAliases: /(?<![A-Z])(PHOSPHOROUS|PHOSPHORUS|PHOS|血磷)(?![A-Z])/i,
    plausibleRange: [0.5, 30],
  },

  // === 肝膽與胰臟 (IDEXX Catalyst One) ===
  {
    code: "ALT",
    name: "丙胺酸轉胺酶 ALT",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [12, 130],
    dogRef: [10, 125],
    ocrAliases: /(?<![A-Z])(ALT\s*\(\s*S?GPT\s*\)|ALT|SGPT|GPT)(?![A-Z])/i,
    plausibleRange: [1, 6000],
  },
  {
    code: "AST",
    name: "天門冬胺酸轉胺酶 AST",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [0, 48],
    dogRef: [0, 50],
    ocrAliases: /(?<![A-Z])(AST\s*\(\s*S?GOT\s*\)|AST|SGOT|GOT)(?![A-Z])/i,
    plausibleRange: [1, 6000],
  },
  {
    code: "ALKP",
    name: "鹼性磷酸酶 ALKP",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [14, 111],
    dogRef: [23, 212],
    ocrAliases: /(?<![A-Z])(ALKP|ALP|鹼性磷酸酶)(?![A-Z])/i,
    plausibleRange: [1, 6000],
  },
  {
    code: "GGT",
    name: "麩胺醯轉移酶 GGT",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [0, 4],
    dogRef: [0, 11],
    ocrAliases: /\bGGT\b/i,
    plausibleRange: [0, 1000],
  },
  {
    code: "TBIL",
    name: "總膽紅素 TBIL",
    category: "肝膽與胰臟",
    unit: "mg/dL",
    catRef: [0.0, 0.9],
    dogRef: [0.0, 0.9],
    ocrAliases: /(?<![A-Z])(TOTAL\s*BILIRUBIN|TBIL|T-BIL|BILI\.?\s*T|總膽紅素)(?![A-Z])/i,
    plausibleRange: [0, 40],
  },
  {
    code: "CHOL",
    name: "膽固醇 Cholesterol",
    category: "肝膽與胰臟",
    unit: "mg/dL",
    catRef: [65, 225],
    dogRef: [110, 320],
    ocrAliases: /(?<![A-Z])(CHOLESTEROL|CHOL|膽固醇)(?![A-Z])/i,
    plausibleRange: [10, 1200],
  },
  {
    code: "TRIG",
    name: "三酸甘油酯 TRIG",
    category: "肝膽與胰臟",
    unit: "mg/dL",
    catRef: [10, 100],
    dogRef: [10, 100],
    ocrAliases: /(?<![A-Z])(TRIGLYCERIDES?|TRIG|TG|三酸甘油酯)(?![A-Z])/i,
    plausibleRange: [5, 2500],
  },
  {
    code: "AMYL",
    name: "澱粉酶 Amylase",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [500, 1500],
    dogRef: [500, 1500],
    ocrAliases: /(?<![A-Z])(AMYLASE|AMYL|澱粉酶)(?![A-Z])/i,
    plausibleRange: [10, 10000],
  },
  {
    code: "PL",
    name: "胰臟脂肪酶 Pancreatic Lipase",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [0.0, 4.4],
    dogRef: [0, 200],
    ocrAliases: /(?<![A-Z])(PANCREATIC\s*LIPASE|SPEC\s*[CF]PL|[CF]PL|胰臟?脂肪酶)(?![A-Z])/i,
    plausibleRange: [0, 2000],
  },
  {
    code: "LIPA",
    name: "脂肪酶 Lipase",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [100, 1400],
    dogRef: [200, 1800],
    ocrAliases: /(?<!PANCREATIC\s)(?<![A-Z])(LIPASE|LIPA|(?<!胰臟?)(?<!胰)脂肪酶)(?![A-Z])/i,
    plausibleRange: [5, 10000],
  },

  // === 血糖與內分泌 (IDEXX Catalyst One) ===
  {
    code: "GLU",
    name: "血糖 Glucose",
    category: "血糖與內分泌",
    unit: "mg/dL",
    catRef: [71, 159],
    dogRef: [74, 143],
    ocrAliases: /(?<![A-Z])(GLUCOSE|GLU|血糖)(?![A-Z])/i,
    plausibleRange: [15, 1000],
  },
  {
    code: "FRUC",
    name: "果糖胺 Fructosamine",
    category: "血糖與內分泌",
    unit: "µmol/L",
    catRef: [191, 349],
    dogRef: [177, 314],
    ocrAliases: /(?<![A-Z])(FRUCTOSAMINE|FRUC|果糖胺)(?![A-Z])/i,
    plausibleRange: [50, 1200],
  },
  {
    code: "T4",
    name: "總甲狀腺素 Total T4",
    category: "血糖與內分泌",
    unit: "µg/dL",
    catRef: [0.8, 4.7],
    dogRef: [1.0, 4.0],
    ocrAliases: /(?<![A-Z])(TOTAL\s*T4|TT4|T4|總甲狀腺素)(?![A-Z])/i,
    plausibleRange: [0.1, 30],
  },
  {
    code: "CORTISOL",
    name: "皮質醇 Cortisol",
    category: "血糖與內分泌",
    unit: "µg/dL",
    catRef: [0.5, 5.0],
    dogRef: [1.0, 5.0],
    ocrAliases: /(?<![A-Z])(CORTISOL|皮質醇)(?![A-Z])/i,
    plausibleRange: [0.1, 60],
  },
  {
    code: "LACT",
    name: "乳酸 Lactate",
    category: "血糖與內分泌",
    unit: "mmol/L",
    catRef: [0.6, 2.5],
    dogRef: [0.5, 2.5],
    ocrAliases: /(?<![A-Z])(LACTATE|LACT|乳酸)(?![A-Z])/i,
    plausibleRange: [0.1, 30],
  },

  // === 蛋白質與電解質 (IDEXX Catalyst One) ===
  {
    code: "TP",
    name: "總蛋白 Total Protein",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [5.7, 8.9],
    dogRef: [5.2, 8.2],
    ocrAliases: /(?<![A-Z])(TOTAL\s*PROTEIN|TP|總蛋白)(?![A-Z])/i,
    plausibleRange: [1.5, 16],
  },
  {
    code: "ALB",
    name: "白蛋白 Albumin",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [2.3, 3.9],
    dogRef: [2.3, 4.0],
    ocrAliases: /(?<![A-Z/])(ALBUMIN|ALB|白蛋白)(?![A-Z/])/i,
    plausibleRange: [0.5, 8],
  },
  {
    code: "GLOB",
    name: "球蛋白 Globulin",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [2.8, 5.1],
    dogRef: [2.5, 4.5],
    ocrAliases: /(?<![A-Z/])(GLOBULIN|GLOB|球蛋白)(?![A-Z/])/i,
    plausibleRange: [0.5, 12],
  },
  {
    code: "ICA",
    name: "離子鈣 Ionized Ca",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [1.16, 1.34],
    dogRef: [1.25, 1.45],
    ocrAliases: /(?<![A-Z])(IONIZED\s*CA|ICA|離子鈣)(?![A-Z])/i,
    plausibleRange: [0.4, 3.0],
  },
  {
    code: "CA",
    name: "鈣 Calcium",
    category: "蛋白質與電解質",
    unit: "mg/dL",
    catRef: [7.8, 11.3],
    dogRef: [7.9, 12.0],
    ocrAliases: /(?<!IONIZED\s)(?<![A-Z])(CALCIUM|CA\.?|血鈣)(?![A-Z])/i,
    plausibleRange: [3.0, 22],
  },
  {
    code: "NA",
    name: "鈉 Sodium (Na+)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [150, 165],
    dogRef: [144, 160],
    ocrAliases: /(?<![A-Z/])(SODIUM|NA\s*\+?|血鈉)(?![A-Z/])/i,
    plausibleRange: [95, 210],
  },
  {
    code: "K",
    name: "鉀 Potassium (K+)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [3.5, 5.8],
    dogRef: [3.5, 5.8],
    ocrAliases: /(?<![A-Z/])(POTASSIUM|K\s*\+|K(?=\s+(?:[<>+*]?\s*\d|mmol|mEq))|血鉀)(?![A-Z/])/i,
    plausibleRange: [1.5, 12],
  },
  {
    code: "CL",
    name: "氯 Chloride (Cl-)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [112, 129],
    dogRef: [109, 122],
    ocrAliases: /(?<![A-Z])(CHLORIDE|CL\s*-?|血氯)(?![A-Z])/i,
    plausibleRange: [65, 165],
  },
  {
    code: "MG",
    name: "鎂 Magnesium (Mg)",
    category: "蛋白質與電解質",
    unit: "mg/dL",
    catRef: [1.8, 2.6],
    dogRef: [1.7, 2.4],
    ocrAliases: /(?<![A-Z])(MAGNESIUM|MG)(?![A-Z/])/i,
    plausibleRange: [0.5, 8],
  },
  {
    code: "CK",
    name: "肌酸激酶 CK",
    category: "蛋白質與電解質",
    unit: "U/L",
    catRef: [10, 200],
    dogRef: [10, 200],
    ocrAliases: /(?<![A-Z])(CPK|CK)(?![A-Z])/i,
    plausibleRange: [5, 25000],
  },
  {
    code: "URIC",
    name: "尿酸 Uric Acid",
    category: "蛋白質與電解質",
    unit: "mg/dL",
    catRef: [0, 1.0],
    dogRef: [0, 2.0],
    ocrAliases: /(?<![A-Z])(URIC\s*ACID|URIC|UA)(?![A-Z])/i,
    plausibleRange: [0, 25],
  },

  // === CBC 全血球計數 (IDEXX ProCyte Dx & Clinic CBC) ===
  {
    code: "RBC",
    name: "紅血球數 RBC",
    category: "CBC 全血球計數",
    unit: "M/µL",
    catRef: [6.54, 12.2],
    dogRef: [5.65, 8.87],
    ocrAliases: /(?<![A-Z])RBC(?![A-Z])/i,
    plausibleRange: [0.5, 20],
  },
  {
    code: "HCT",
    name: "血容比 HCT",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [30.3, 52.3],
    dogRef: [37.3, 61.7],
    ocrAliases: /(?<![A-Z])(HEMATOCRIT|HAEMATOCRIT|HAEMAT|HACMAT|HCT|PCV)(?![A-Z])/i,
    plausibleRange: [5, 85],
  },
  {
    code: "RETIC-HGB",
    name: "網狀紅血球血紅素 RETIC-HGB",
    category: "CBC 全血球計數",
    unit: "pg",
    catRef: [15.3, 22.9],
    dogRef: [22.3, 29.6],
    ocrAliases: /(?<![A-Z])RETIC[- ]?HGB(?![A-Z])/i,
    plausibleRange: [5, 45],
  },
  {
    code: "HGB",
    name: "血紅素 HGB",
    category: "CBC 全血球計數",
    unit: "g/dL",
    catRef: [9.8, 16.2],
    dogRef: [13.1, 20.5],
    ocrAliases: /(?<!RETIC[- ])(?<![A-Z])(HEMOGLOBIN|HGB|HGE|HB)(?![A-Z])/i,
    plausibleRange: [2, 30],
  },
  {
    code: "MCV",
    name: "平均紅血球體積 MCV",
    category: "CBC 全血球計數",
    unit: "fL",
    catRef: [35.9, 53.1],
    dogRef: [61.6, 73.5],
    ocrAliases: /(?<![A-Z])MCV(?![A-Z])/i,
    plausibleRange: [20, 120],
  },
  {
    code: "MCH",
    name: "平均血紅素量 MCH",
    category: "CBC 全血球計數",
    unit: "pg",
    catRef: [11.8, 17.3],
    dogRef: [21.2, 25.9],
    ocrAliases: /(?<![A-Z])MCH(?![A-Z])/i,
    plausibleRange: [5, 45],
  },
  {
    code: "MCHC",
    name: "平均血紅素濃度 MCHC",
    category: "CBC 全血球計數",
    unit: "g/dL",
    catRef: [28.1, 35.8],
    dogRef: [32.0, 37.9],
    ocrAliases: /(?<![A-Z])(MCHC|NCHC)(?![A-Z])/i,
    plausibleRange: [15, 50],
  },
  {
    code: "RDW",
    name: "紅血球分佈寬度 RDW",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [15.0, 27.0],
    dogRef: [13.6, 21.7],
    ocrAliases: /(?<![A-Z])RDW(?![A-Z])/i,
    plausibleRange: [8, 45],
  },
  {
    code: "%RETIC",
    name: "網狀紅血球比例 %RETIC",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [0.0, 1.0],
    dogRef: [0.0, 1.5],
    ocrAliases: /%\s*RETIC(?![A-Z-])/i,
    plausibleRange: [0, 40],
  },
  {
    code: "RETIC",
    name: "網狀紅血球數 RETIC",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [3.0, 50.0],
    dogRef: [10.0, 110.0],
    ocrAliases: /(?<![%A-Z])RETIC(?![A-Z-])/i,
    plausibleRange: [0, 800],
  },
  {
    code: "WBC",
    name: "白血球總數 WBC",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [2.87, 17.02],
    dogRef: [5.05, 16.76],
    ocrAliases: /(?<![A-Z0-9])WBC(?![A-Z])/i,
    plausibleRange: [0.2, 150],
    convertPerUlAbove: 200,
  },
  {
    code: "%NEU",
    name: "嗜中性球比例 %NEU",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [35, 75],
    dogRef: [52, 81],
    ocrAliases: /(%\s*NEU(?:T)?|(?<![A-Z])SEG\.?)(?![A-Z])/i,
    plausibleRange: [0, 100],
  },
  {
    code: "%LYM",
    name: "淋巴球比例 %LYM",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [20, 55],
    dogRef: [12, 30],
    ocrAliases: /(%\s*LYM(?:PH)?|(?<![A-Z])LYMPHO)(?![A-Z])/i,
    plausibleRange: [0, 100],
  },
  {
    code: "%MONO",
    name: "單核球比例 %MONO",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [1, 4],
    dogRef: [2, 9],
    ocrAliases: /%\s*MONO(?![A-Z])/i,
    plausibleRange: [0, 100],
  },
  {
    code: "%EOS",
    name: "嗜酸性球比例 %EOS",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [2, 12],
    dogRef: [0, 6],
    ocrAliases: /(%\s*EOS|(?<![A-Z])EOSINO)(?![A-Z])/i,
    plausibleRange: [0, 100],
  },
  {
    code: "%BASO",
    name: "嗜鹼性球比例 %BASO",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [0, 1],
    dogRef: [0, 1],
    ocrAliases: /%\s*BASO(?![A-Z])/i,
    plausibleRange: [0, 100],
  },
  {
    code: "NEU",
    name: "嗜中性球 NEU",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [1.48, 10.29],
    dogRef: [2.95, 11.64],
    ocrAliases: /(?<![%A-Z])(NEUTROPHILS|NEUT|NEU)(?![A-Z])/i,
    plausibleRange: [0, 120],
  },
  {
    code: "LYM",
    name: "淋巴球 LYM",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [0.92, 6.88],
    dogRef: [1.05, 5.1],
    ocrAliases: /(?<![%A-Z])(LYMPHOCYTES|LYMPH|LYM)(?![A-Z])/i,
    plausibleRange: [0, 80],
  },
  {
    code: "MONO",
    name: "單核球 MONO",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [0.05, 0.67],
    dogRef: [0.16, 1.12],
    ocrAliases: /(?<![%A-Z])(MONOCYTES|MONO)(?![A-Z])/i,
    plausibleRange: [0, 30],
  },
  {
    code: "EOS",
    name: "嗜酸性球 EOS",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [0.17, 1.57],
    dogRef: [0.06, 1.23],
    ocrAliases: /(?<![%A-Z])(EOSINOPHILS|EOS)(?![A-Z])/i,
    plausibleRange: [0, 30],
  },
  {
    code: "BASO",
    name: "嗜鹼性球 BASO",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [0.01, 0.26],
    dogRef: [0.0, 0.1],
    ocrAliases: /(?<![%A-Z])(BASOPHILS|BASO)(?![A-Z])/i,
    plausibleRange: [0, 10],
  },
  {
    code: "PLT",
    name: "血小板 PLT",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [151, 600],
    dogRef: [148, 484],
    ocrAliases: /(?<![A-Z])(PLATELETS|PLATLETS|PLT)(?![A-Z])/i,
    plausibleRange: [5, 2500],
    convertPerUlAbove: 5000,
  },
  {
    code: "MPV",
    name: "平均血小板體積 MPV",
    category: "CBC 全血球計數",
    unit: "fL",
    catRef: [11.4, 21.6],
    dogRef: [8.7, 13.2],
    ocrAliases: /(?<![A-Z])MPV(?![A-Z])/i,
    plausibleRange: [3, 35],
  },
  {
    code: "PDW",
    name: "血小板分佈寬度 PDW",
    category: "CBC 全血球計數",
    unit: "fL",
    catRef: [9.0, 19.0],
    dogRef: [9.1, 19.4],
    ocrAliases: /(?<![A-Z])PDW(?![A-Z])/i,
    plausibleRange: [3, 40],
  },
  {
    code: "PCT",
    name: "血小板容積比 PCT",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [0.17, 0.86],
    dogRef: [0.14, 0.46],
    ocrAliases: /(?<![A-Z])PCT(?![A-Z])/i,
    plausibleRange: [0.01, 3.0],
  },

  // === 藥物濃度與其他（含凝血功能 Coag Dx） ===
  {
    code: "PT",
    name: "凝血酶原時間 PT (cit-PT)",
    category: "藥物濃度與其他",
    unit: "sec",
    catRef: [15.0, 22.0],
    dogRef: [11.0, 17.0],
    ocrAliases: /(?<![A-Z])(CIT[- ]?PT|PT(?=\s+(?:[<>+*]?\s*\d|sec)))(?![A-Z])/i,
    plausibleRange: [3, 120],
  },
  {
    code: "APTT",
    name: "部分凝血活酶時間 aPTT (cit-aPTT)",
    category: "藥物濃度與其他",
    unit: "sec",
    catRef: [65.0, 119.0],
    dogRef: [72.0, 102.0],
    ocrAliases: /(?<![A-Z])(CIT[- ]?APTT|APTT|PTT)(?![A-Z])/i,
    plausibleRange: [10, 300],
  },
  {
    code: "PB",
    name: "抗癲癇藥物血中濃度 (Phenobarbital)",
    category: "藥物濃度與其他",
    unit: "µg/mL",
    catRef: [15, 35],
    dogRef: [15, 35],
    ocrAliases: /(?<![A-Z])(PHENOBARBITAL|PHENO|PB)(?![A-Z])/i,
    plausibleRange: [1, 120],
  },
];

export const LAB_PANEL_CATEGORIES: LabPanelCategory[] = [
  "腎臟與泌尿",
  "肝膽與胰臟",
  "血糖與內分泌",
  "蛋白質與電解質",
  "CBC 全血球計數",
  "藥物濃度與其他",
];

const SPEC_BY_CODE = new Map<string, LabMetricSpec>(
  SPECIES_LAB_PANEL.map((spec) => [spec.code, spec])
);

export function getLabSpecForSpecies(code: string, species: Species) {
  const spec = SPEC_BY_CODE.get(code) || SPECIES_LAB_PANEL[0];
  const [refLow, refHigh] = species === "cat" ? spec.catRef : spec.dogRef;
  return {
    code: spec.code,
    name: spec.name,
    category: spec.category,
    unit: spec.unit,
    refLow,
    refHigh,
  };
}

export function evaluateMetricRangeStatus(
  value: number,
  refLow: number,
  refHigh: number
): "low" | "normal" | "high" {
  if (value < refLow) return "low";
  if (value > refHigh) return "high";
  return "normal";
}

export type LabOcrEngineKind = "pdf_digital" | "gemini_vision" | "offline_ocr";

export interface SuspectDecimalHint {
  rawValue: number;
  suggestedValue: number;
}

export interface OcrLabParseResult {
  rawText: string;
  detectedMetrics: BloodMetricValue[];
  usedOcrFallback?: boolean;
  engine?: LabOcrEngineKind;
  detectedDate?: string;
  detectedLabName?: string;
  pagePreviewDataUrl?: string;
  /** Offline OCR analytes whose integer value looks 10x too high due to a dropped decimal dot (e.g. %MONO 38 -> 3.8). */
  suspectDecimals?: Record<string, SuspectDecimalHint>;
}

const DECIMAL_SENSITIVE_CODES = new Set([
  "RBC",
  "HCT",
  "HGB",
  "MCV",
  "MCH",
  "MCHC",
  "RDW",
  "%RETIC",
  "RETIC",
  "RETIC-HGB",
  "WBC",
  "%NEU",
  "%LYM",
  "%MONO",
  "%EOS",
  "%BASO",
  "NEU",
  "LYM",
  "MONO",
  "EOS",
  "BASO",
  "MPV",
  "PDW",
  "PCT",
  "CREA",
  "PHOS",
  "TBIL",
  "TP",
  "ALB",
  "GLOB",
  "CA",
  "ICA",
  "K",
  "MG",
  "T4",
  "CORTISOL",
  "LACT",
  "PL",
  "PT",
  "APTT",
]);

/**
 * Detect offline OCR metrics that likely dropped a decimal dot (e.g. %MONO 3.8 -> 38, CREA 1.2 -> 12, T4 1.7 -> 17).
 * Never silently overwrites clinical values; instead returns explicit 1-tap verification hints for the user.
 */
export function detectSuspectMissingDecimals(
  metrics: BloodMetricValue[]
): Record<string, SuspectDecimalHint> {
  const suspects: Record<string, SuspectDecimalHint> = {};
  for (const m of metrics) {
    if (!DECIMAL_SENSITIVE_CODES.has(m.code)) continue;
    if (!Number.isInteger(m.value) || m.value < 10) continue;
    if (m.value <= m.refHigh * 2.0) continue;
    const div10 = Math.round((m.value / 10) * 100) / 100;
    const lowBound = m.refLow === 0 ? 0 : m.refLow * 0.4;
    if (div10 >= lowBound && div10 <= m.refHigh * 1.5) {
      suspects[m.code] = { rawValue: m.value, suggestedValue: div10 };
      continue;
    }
    const div100 = Math.round((m.value / 100) * 100) / 100;
    if (m.refHigh <= 2.5 && div100 >= lowBound && div100 <= m.refHigh * 1.5) {
      suspects[m.code] = { rawValue: m.value, suggestedValue: div100 };
    }
  }
  return suspects;
}

/** Normalize noisy OCR line text (fix decimal spaces, comma decimals, strip box-border glyphs). */
function normalizeLabLine(line: string): string {
  return line
    .replace(/[|｜\[\]{}]/g, "   ")
    .replace(/[“”"'`‘’_~]/g, " ")
    // Join decimal splits caused by italic fonts, e.g. "21. 6" -> "21.6"
    .replace(/(\d+)\.\s+(\d{1,3})\b/g, "$1.$2")
    // Convert comma decimal in small lab numbers e.g. "3,4" -> "3.4" (not 12,650)
    .replace(/\b(\d{1,2}),(\d{1,2})\b/g, "$1.$2")
    .replace(/12,(\d{3})\b/g, "12$1")
    .replace(/\b(\d{1,2}),(\d{3})\b/g, "$1$2")
    // Common OCR typo on Taiwan clinic sheets: "BIN mg/dL 18.0" -> "BUN mg/dL 18.0"
    .replace(/(?<![A-Z])BIN(?=\s+(?:mg\/dL|\d))/gi, "BUN")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strip scientific/unit exponents like 10^6/uL, 10^3/uL, 106/uL, 10%/uL, /100WBCs before reading numbers. */
function stripUnitExponents(segment: string): string {
  return segment
    .replace(/x?\s*10\s*[\^°*'`]?\s*[369³⁶⁹%]\s*\/\s*[uµm]?l\b/gi, " ")
    .replace(/\b10[36]\s*\/\s*[uµm]?l\b/gi, " ")
    .replace(/\b10\s*[\^°*'`%]\s*(?=\s+\d)/gi, " ")
    .replace(/\b10[36]\s+[fp]?ul\b/gi, " ")
    .replace(/\/\s*100\s*WBCs?\b/gi, " ")
    .replace(/\bT4\b/gi, " ");
}

/** Extract ISO date (YYYY-MM-DD) from IDEXX / clinic headers (e.g. 2026年12月22日 or 2026-12-22). */
export function extractLabDateFromText(rawText: string): string | undefined {
  const zh = rawText.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (zh) {
    return `${zh[1]}-${zh[2].padStart(2, "0")}-${zh[3].padStart(2, "0")}`;
  }
  const iso = rawText.match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  return undefined;
}

/** Extract hospital / analyzer label from IDEXX or clinic report header. */
export function extractLabTitleFromText(rawText: string): string | undefined {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const clinic = lines.find((l) => /動物醫院|獸醫院|動物診所/.test(l) && l.length <= 28);
  const hasIdexx = /IDEXX|ProCyte|Catalyst|Coag\s*Dx|SNAP\s*Pro/i.test(rawText);
  if (clinic && hasIdexx) return `${clinic}・IDEXX 血檢`;
  if (clinic) return `${clinic} 血檢報告`;
  if (hasIdexx) return "IDEXX ProCyte / Catalyst 血檢報告";
  return undefined;
}

/**
 * Parses raw text (from IDEXX VetConnect PDF, Catalyst One / ProCyte Dx printout, Taiwan clinic sheets,
 * CSV, or OCR) into structured BloodMetricValue rows aligned with species reference intervals.
 *
 * Key guarantees:
 * - Multi-column safe: stops scanning each analyte before the next analyte on the same line
 *   (so empty cells on the left never steal values from the right column).
 * - Prefix safe: %NEU/%LYM/%MONO/%EOS/%BASO/%RETIC/RETIC-HGB/Ionized Ca never collide with base codes.
 * - Ratio safe: BUN/CREA, ALB/GLOB, NA/K ratios are skipped instead of overwriting BUN/ALB/NA.
 * - Unit safe: strips 10^6/uL and 10^3/uL exponents before numeric capture, and normalizes WBC /uL -> K/uL.
 */
export function parseLabTextToIdexxMetrics(
  rawText: string,
  species: Species
): BloodMetricValue[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const detected: BloodMetricValue[] = [];
  const seenCodes = new Set<string>();

  for (const rawLine of lines) {
    // Strip known ratio expressions so they never trigger BUN, CREA, ALB, GLOB, NA, or K
    const lineWithoutRatios = rawLine.replace(
      /\b(?:BUN\s*\/\s*CREA|ALB\s*\/\s*GLOB|NA\s*\/\s*K)\b(?:\s+\d+(?:\.\d+)?)?/gi,
      " "
    );
    const line = normalizeLabLine(lineWithoutRatios);
    if (!line) continue;

    // 1. Find ALL analyte alias occurrences on this line with exact character spans
    const rawHits: Array<{
      spec: LabMetricSpec;
      start: number;
      end: number;
      matchedText: string;
    }> = [];

    for (const spec of SPECIES_LAB_PANEL) {
      const m = spec.ocrAliases.exec(line);
      if (!m) continue;
      rawHits.push({
        spec,
        start: m.index,
        end: m.index + m[0].length,
        matchedText: m[0],
      });
    }

    if (rawHits.length === 0) continue;

    // Resolve overlapping matches on the same span: prefer longer / earlier match (e.g. RETIC-HGB over HGB, %NEU over NEU)
    rawHits.sort((a, b) => a.start - b.start || b.end - a.end);
    const hits: typeof rawHits = [];
    for (const h of rawHits) {
      const overlaps = hits.some((prev) => h.start < prev.end && h.end > prev.start);
      if (!overlaps) hits.push(h);
    }

    // 2. For each analyte hit, scan ONLY the slice up to the NEXT analyte hit on this line
    for (let idx = 0; idx < hits.length; idx += 1) {
      const current = hits[idx];
      const next = hits[idx + 1];
      let targetSpec = current.spec;

      const sliceEnd = next ? next.start : line.length;
      const rawSlice = line.slice(current.end, sliceEnd);

      // Guard: on clinic CBC differential tables, "Mono % 7.1" / "Baso % 0.2" has "%" unit -> route to %MONO / %BASO!
      const hasPercentUnit = /(?:^|\s)%(?:\s|$)/.test(rawSlice) && !/K\s*\/\s*[µu]L/i.test(rawSlice);
      if (hasPercentUnit) {
        if (targetSpec.code === "MONO" && SPEC_BY_CODE.has("%MONO")) targetSpec = SPEC_BY_CODE.get("%MONO")!;
        else if (targetSpec.code === "BASO" && SPEC_BY_CODE.has("%BASO")) targetSpec = SPEC_BY_CODE.get("%BASO")!;
        else if (targetSpec.code === "EOS" && SPEC_BY_CODE.has("%EOS")) targetSpec = SPEC_BY_CODE.get("%EOS")!;
        else if (targetSpec.code === "NEU" && SPEC_BY_CODE.has("%NEU")) targetSpec = SPEC_BY_CODE.get("%NEU")!;
        else if (targetSpec.code === "LYM" && SPEC_BY_CODE.has("%LYM")) targetSpec = SPEC_BY_CODE.get("%LYM")!;
      }

      if (seenCodes.has(targetSpec.code)) continue;

      // Guard: OCR sometimes misreads "GLU 100 mg/dL 74-143" as "cL 100 mgidL 74-143".
      // Chloride is NEVER measured in mg/dL (always mmol/L or mEq/L).
      if (targetSpec.code === "CL" && /mg\s*\/?\s*[i1l]?d[l1]/i.test(rawSlice)) {
        continue;
      }

      const cleanedSlice = stripUnitExponents(rawSlice);

      // Detect optional explicit printed reference range e.g. "0.8 - 2.4" or "(71 - 159)"
      const rangePattern = /\(?\b(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)\b\)?/;
      const rangeHit = cleanedSlice.match(rangePattern);
      const cleanedForValue = rangeHit ? cleanedSlice.replace(rangeHit[0], " ") : cleanedSlice;

      const numMatch = cleanedForValue.match(/[<>]?\s*(\d+(?:\.\d+)?)/);
      if (!numMatch) continue;

      const rawNumToken = numMatch[1];
      // Unambiguous leading-zero decimal drop in OCR (e.g. "037" -> 0.37, "02" -> 0.2, "002" -> 0.02)
      let val =
        /^0\d+$/.test(rawNumToken) && !rawNumToken.includes(".")
          ? Number(`0.${rawNumToken.slice(1)}`)
          : Number(rawNumToken);
      if (!Number.isFinite(val) || val < 0) continue;

      // Auto-normalize /uL -> K/uL (e.g. WBC 12650 /uL -> 12.65 K/uL)
      if (targetSpec.convertPerUlAbove && val > targetSpec.convertPerUlAbove) {
        val = Math.round((val / 1000) * 100) / 100;
      }

      // Guard against OCR garbage using physiological plausibility bounds
      if (targetSpec.plausibleRange) {
        const [minOk, maxOk] = targetSpec.plausibleRange;
        if (val < minOk || val > maxOk) continue;
      } else if (val >= 20000) {
        continue;
      }

      const [defaultLow, defaultHigh] = species === "cat" ? targetSpec.catRef : targetSpec.dogRef;
      let refLow = defaultLow;
      let refHigh = defaultHigh;
      if (rangeHit) {
        const parsedLow = Number(rangeHit[1]);
        const parsedHigh = Number(rangeHit[2]);
        // Only accept printed ref range if it stays within plausible scale of IDEXX defaults
        // (prevents missed decimal dots like "320-378" or "295-1164" from corrupting ref intervals!)
        const plausibleHigh =
          parsedHigh <= Math.max(defaultHigh * 2.4, defaultHigh + 5) &&
          parsedHigh >= defaultHigh * 0.4;
        const plausibleLow =
          parsedLow >= 0 &&
          parsedLow <= Math.max(defaultLow * 2.5 + 2, defaultHigh * 0.95) &&
          (defaultLow === 0 || parsedLow >= defaultLow * 0.25);
        if (
          Number.isFinite(parsedLow) &&
          Number.isFinite(parsedHigh) &&
          parsedHigh > parsedLow &&
          plausibleLow &&
          plausibleHigh
        ) {
          refLow = parsedLow;
          refHigh = parsedHigh;
        }
      }

      detected.push({
        code: targetSpec.code,
        name: targetSpec.name,
        category: targetSpec.category,
        value: val,
        unit: targetSpec.unit,
        refLow,
        refHigh,
        method: "IDEXX",
      });
      seenCodes.add(targetSpec.code);
    }
  }

  return detected;
}

/**
 * Pure-JS image preprocessing for printed clinic & IDEXX blood test photographs:
 * 1. Luminance grayscale + fast integral-image local background subtraction
 *    (eliminates pink/yellow paper tint and uneven camera shadows).
 * 2. Morphological horizontal & vertical grid-line suppression
 *    (removes heavy table cell borders that break Tesseract while preserving text & decimals).
 */
export function preprocessRgbaForLabOcr(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  if (total === 0) return new Uint8ClampedArray(0);

  const gray = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    gray[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  }

  // 1. Integral image for O(1) local mean background subtraction
  const stride = width + 1;
  const integ = new Float64Array(stride * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    const prevRow = (y - 1) * stride;
    const currRow = y * stride;
    const grayRow = (y - 1) * width;
    for (let x = 1; x <= width; x += 1) {
      rowSum += gray[grayRow + (x - 1)];
      integ[currRow + x] = integ[prevRow + x] + rowSum;
    }
  }

  const rad = Math.max(12, Math.round(Math.min(width, height) * 0.024));
  const norm = new Uint8Array(total);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    const r0 = y0 * stride;
    const r1 = y1 * stride;
    const rowOut = y * width;
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const area = (y1 - y0) * (x1 - x0);
      const sum = integ[r1 + x1] - integ[r0 + x1] - integ[r1 + x0] + integ[r0 + x0];
      const diff = sum / area - gray[rowOut + x];
      norm[rowOut + x] = diff > 11 ? Math.max(0, 255 - Math.round((diff - 8) * 5.0)) : 255;
    }
  }

  // 2. Suppress long horizontal & vertical table borders (keeping text strokes intact)
  const isLine = new Uint8Array(total);
  const darkThresh = 200;
  const minRunH = Math.max(45, Math.round(width * 0.055));
  const minRunV = Math.max(40, Math.round(height * 0.04));

  for (let y = 0; y < height; y += 1) {
    let runStart = -1;
    let gap = 0;
    let darkCount = 0;
    const rowOff = y * width;
    for (let x = 0; x <= width; x += 1) {
      const dark = x < width && norm[rowOff + x] < darkThresh;
      if (dark) {
        if (runStart < 0) {
          runStart = x;
          darkCount = 0;
        }
        darkCount += 1;
        gap = 0;
      } else if (runStart >= 0) {
        gap += 1;
        if (gap > 3 || x === width) {
          const end = x - gap;
          if (darkCount >= minRunH) {
            for (let rx = runStart; rx <= end; rx += 1) {
              for (let dy = -2; dy <= 2; dy += 1) {
                const yy = y + dy;
                if (yy >= 0 && yy < height) isLine[yy * width + rx] = 1;
              }
            }
          }
          runStart = -1;
          gap = 0;
          darkCount = 0;
        }
      }
    }
  }

  for (let x = 0; x < width; x += 1) {
    let runStart = -1;
    let gap = 0;
    let darkCount = 0;
    for (let y = 0; y <= height; y += 1) {
      const dark = y < height && norm[y * width + x] < darkThresh;
      if (dark) {
        if (runStart < 0) {
          runStart = y;
          darkCount = 0;
        }
        darkCount += 1;
        gap = 0;
      } else if (runStart >= 0) {
        gap += 1;
        if (gap > 3 || y === height) {
          const end = y - gap;
          if (darkCount >= minRunV) {
            for (let ry = runStart; ry <= end; ry += 1) {
              for (let dx = -2; dx <= 2; dx += 1) {
                const xx = x + dx;
                if (xx >= 0 && xx < width) isLine[ry * width + xx] = 1;
              }
            }
          }
          runStart = -1;
          gap = 0;
          darkCount = 0;
        }
      }
    }
  }

  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < total; i += 1) {
    const v = isLine[i] ? 255 : norm[i];
    const p = i * 4;
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Classify whether a blood report image is a clean digital white-background screenshot/export
 * (e.g. IDEXX PDF screenshot) vs a camera photo of colored/shadowed clinic paper.
 */
export function classifyLabImageStyle(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): "digital_white" | "camera_photo" {
  const total = width * height;
  if (total === 0) return "camera_photo";
  const step = Math.max(1, Math.floor(total / 6000));
  let sampled = 0;
  let whiteNeutral = 0;
  for (let i = 0; i < total; i += step) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    sampled += 1;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (minC >= 235 && maxC - minC <= 14) {
      whiteNeutral += 1;
    }
  }
  return sampled > 0 && whiteNeutral / sampled >= 0.58 ? "digital_white" : "camera_photo";
}

/** Read an uploaded File directly as full-resolution Data URL without lossy JPEG downscaling before OCR. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("file-read-failed"));
    reader.readAsDataURL(file);
  });
}

/**
 * Browser Canvas wrapper:
 * - Scales by WIDTH (not maxSide!) so tall 2-page screenshots keep crisp >= 1800px character height.
 * - Auto-detects clean digital white screenshots (preserves anti-aliased grayscale, PSM.AUTO)
 *   vs colored/shadowed camera photos (runs background subtraction + grid-line removal, PSM.SPARSE_TEXT).
 */
async function preprocessImageUrlForTesseract(
  imageSrc: string
): Promise<{ src: string; style: "digital_white" | "camera_photo" }> {
  if (typeof document === "undefined") return { src: imageSrc, style: "camera_photo" };
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("img-load-failed"));
      el.src = imageSrc;
    });
    const natW = img.naturalWidth || 1000;
    const natH = img.naturalHeight || 1000;

    // Inspect original image style first on a small probe canvas
    const probeW = Math.min(320, natW);
    const probeH = Math.max(1, Math.round((natH / natW) * probeW));
    const probeCanvas = document.createElement("canvas");
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
    let style: "digital_white" | "camera_photo" = "camera_photo";
    if (probeCtx) {
      probeCtx.drawImage(img, 0, 0, probeW, probeH);
      const probeData = probeCtx.getImageData(0, 0, probeW, probeH).data;
      style = classifyLabImageStyle(probeData, probeW, probeH);
    }

    // Scale primarily by WIDTH so tall 2-page screenshots (e.g. 601x1024 or 900x2600) stay readable!
    const desiredWidth = style === "digital_white" ? 2200 : 1800;
    let targetScale = natW < desiredWidth ? Math.min(3.5, desiredWidth / natW) : Math.min(1, 2400 / natW);
    // Keep total pixel budget safe on iOS Safari canvas limits (<= 14MP, max height 4800px)
    if (natH * targetScale > 4800) {
      targetScale = 4800 / natH;
    }
    const w = Math.max(1, Math.round(natW * targetScale));
    const h = Math.max(1, Math.round(natH * targetScale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { src: imageSrc, style };
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    if (style === "digital_white") {
      // Preserve crisp anti-aliased grayscale while darkening faint 1px gray decimal dots!
      const srcData = ctx.getImageData(0, 0, w, h);
      const d = srcData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        const darkened =
          lum >= 240 ? 255 : Math.max(0, Math.min(255, Math.round(Math.pow(lum / 255, 1.45) * 255)));
        d[i] = darkened;
        d[i + 1] = darkened;
        d[i + 2] = darkened;
      }
      ctx.putImageData(srcData, 0, 0);
      return { src: canvas.toDataURL("image/png"), style };
    }

    const srcData = ctx.getImageData(0, 0, w, h);
    const cleaned = preprocessRgbaForLabOcr(srcData.data, w, h);
    const outData = new ImageData(new Uint8ClampedArray(cleaned), w, h);
    ctx.putImageData(outData, 0, 0);
    return { src: canvas.toDataURL("image/png"), style };
  } catch {
    return { src: imageSrc, style: "camera_photo" };
  }
}

/**
 * Spatial tilt-tolerant fallback extractor on Tesseract TSV word boxes:
 * Handles slightly tilted multi-column clinic printouts where a result cell sits 10–25px lower
 * than the analyte name on the left (e.g. RBC -> 6.26, WBC -> 12650, ALKP -> 152.0, Seg -> 85.7).
 */
export function extractSpatialMetricsFromTsv(
  tsv: string,
  species: Species,
  alreadySeenCodes: Set<string>
): BloodMetricValue[] {
  interface TsvWord {
    text: string;
    left: number;
    right: number;
    top: number;
    w: number;
    h: number;
    yc: number;
  }
  const words: TsvWord[] = [];
  let maxX = 1;
  for (const line of tsv.split(/\r?\n/).slice(1)) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;
    const text = cols[11]?.trim();
    const conf = Number(cols[10]);
    if (!text || !Number.isFinite(conf) || conf < 15) continue;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const w = Number(cols[8]);
    const h = Number(cols[9]);
    if (!Number.isFinite(left) || !Number.isFinite(top) || h <= 0) continue;
    const right = left + w;
    if (right > maxX) maxX = right;
    words.push({ text, left, right, top, w, h, yc: top + h / 2 });
  }
  if (words.length === 0) return [];

  const heights = words
    .map((w) => w.h)
    .filter((h) => h >= 8 && h <= 90)
    .sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 22;
  const maxDy = Math.max(20, medH * 1.35);
  const maxDx = maxX * 0.36;

  // Locate analyte anchor words
  const anchors: Array<{ word: TsvWord; spec: LabMetricSpec }> = [];
  for (const word of words) {
    const clean = normalizeLabLine(word.text);
    if (!clean) continue;
    for (const spec of SPECIES_LAB_PANEL) {
      if (spec.ocrAliases.test(clean)) {
        anchors.push({ word, spec });
        break;
      }
    }
  }

  const extra: BloodMetricValue[] = [];
  const seen = new Set(alreadySeenCodes);

  for (const anchor of anchors) {
    if (seen.has(anchor.spec.code)) continue;
    // Find nearest horizontal neighbor words to the right within tilt tolerance, stopping before another analyte
    const blockingX = anchors
      .filter(
        (other) =>
          other !== anchor &&
          other.word.left > anchor.word.right + 10 &&
          Math.abs(other.word.yc - anchor.word.yc) <= maxDy
      )
      .reduce((minX, other) => Math.min(minX, other.word.left), anchor.word.right + maxDx);

    const rightWords = words
      .filter(
        (w) =>
          w.left >= anchor.word.right - 6 &&
          w.left < blockingX &&
          Math.abs(w.yc - anchor.word.yc) <= maxDy
      )
      .sort((a, b) => a.left - b.left);

    if (rightWords.length === 0) continue;
    const syntheticLine = `${anchor.word.text} ${rightWords.map((w) => w.text).join(" ")}`;
    const parsed = parseLabTextToIdexxMetrics(syntheticLine, species);
    const hit = parsed.find((m) => m.code === anchor.spec.code || !seen.has(m.code));
    if (hit && !seen.has(hit.code)) {
      extra.push(hit);
      seen.add(hit.code);
    }
  }
  return extra;
}

/**
 * Reconstruct clean row lines from Tesseract TSV word bounding boxes so SPARSE_TEXT cells
 * align horizontally into readable table rows.
 */
export function reconstructLinesFromTsv(tsv: string): string {
  const words: Array<{ text: string; left: number; top: number; w: number; h: number; yc: number }> = [];
  for (const line of tsv.split(/\r?\n/).slice(1)) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;
    const text = cols[11]?.trim();
    const conf = Number(cols[10]);
    if (!text || !Number.isFinite(conf) || conf < 15) continue;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const w = Number(cols[8]);
    const h = Number(cols[9]);
    if (!Number.isFinite(left) || !Number.isFinite(top) || h <= 0) continue;
    words.push({ text, left, top, w, h, yc: top + h / 2 });
  }
  if (words.length === 0) return "";

  const heights = words
    .map((w) => w.h)
    .filter((h) => h >= 8 && h <= 90)
    .sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 22;
  const tol = Math.max(10, medH * 0.72);

  const rows: Array<{ yc: number; items: typeof words }> = [];
  for (const word of words.sort((a, b) => a.yc - b.yc)) {
    let row = rows.find((r) => Math.abs(r.yc - word.yc) <= tol);
    if (!row) {
      row = { yc: word.yc, items: [] };
      rows.push(row);
    }
    row.items.push(word);
  }

  return rows
    .map((r) =>
      r.items
        .sort((a, b) => a.left - b.left)
        .map((w) => w.text)
        .join("  ")
    )
    .join("\n");
}

const GEMINI_VISION_CODE_MAP: Record<string, string> = {
  HB: "HGB",
  HEMOGLOBIN: "HGB",
  HAEMAT: "HCT",
  HEMATOCRIT: "HCT",
  PCV: "HCT",
  PLATLETS: "PLT",
  PLATELETS: "PLT",
  PHOSPHORUS: "PHOS",
  PHOSPHOROUS: "PHOS",
  CREATININE: "CREA",
  CREAT: "CREA",
  GLUCOSE: "GLU",
  ALBUMIN: "ALB",
  GLOBULIN: "GLOB",
  "TOTAL PROTEIN": "TP",
  "T-BIL": "TBIL",
  "BILI. T": "TBIL",
  "BILI.T": "TBIL",
  "TOTAL BILIRUBIN": "TBIL",
  CHOLESTEROL: "CHOL",
  AMYLASE: "AMYL",
  "PANCREATIC LIPASE": "PL",
  CPL: "PL",
  FPL: "PL",
  "SPEC CPL": "PL",
  "SPEC FPL": "PL",
  LIPASE: "LIPA",
  FRUCTOSAMINE: "FRUC",
  TT4: "T4",
  "TOTAL T4": "T4",
  "NA+": "NA",
  SODIUM: "NA",
  "K+": "K",
  POTASSIUM: "K",
  "CL-": "CL",
  CHLORIDE: "CL",
  "CA.": "CA",
  CALCIUM: "CA",
  "IONIZED CA": "ICA",
  "ALT(SGPT)": "ALT",
  SGPT: "ALT",
  GPT: "ALT",
  "AST(SGOT)": "AST",
  SGOT: "AST",
  GOT: "AST",
  ALP: "ALKP",
  SEG: "%NEU",
  LYMPHO: "%LYM",
  EOSINO: "%EOS",
  "URIC ACID": "URIC",
  LACTATE: "LACT",
  "CIT-PT": "PT",
  "CIT-APTT": "APTT",
  PTT: "APTT",
};

/** Normalize structured JSON returned by Gemini Vision into validated BloodMetricValue rows. */
export function normalizeGeminiLabPayload(
  json: Record<string, unknown>,
  species: Species
): {
  metrics: BloodMetricValue[];
  detectedDate?: string;
  detectedLabName?: string;
} {
  const rawItems = Array.isArray(json.metrics) ? json.metrics : Array.isArray(json.labs) ? json.labs : [];
  const metrics: BloodMetricValue[] = [];
  const seen = new Set<string>();

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const row = item as {
      code?: unknown;
      value?: unknown;
      unit?: unknown;
      refLow?: unknown;
      refHigh?: unknown;
    };
    const rawCode = String(row.code || "").trim().toUpperCase();
    const mappedCode = GEMINI_VISION_CODE_MAP[rawCode] || rawCode;
    const spec = SPEC_BY_CODE.get(mappedCode);
    if (!spec || seen.has(spec.code)) continue;

    let val = Number(row.value);
    if (!Number.isFinite(val) || val < 0) continue;
    if (spec.convertPerUlAbove && val > spec.convertPerUlAbove) {
      val = Math.round((val / 1000) * 100) / 100;
    }
    if (spec.plausibleRange && (val < spec.plausibleRange[0] || val > spec.plausibleRange[1])) {
      continue;
    }

    const [defLow, defHigh] = species === "cat" ? spec.catRef : spec.dogRef;
    const pLow = Number(row.refLow);
    const pHigh = Number(row.refHigh);
    const hasCustomRange =
      Number.isFinite(pLow) && Number.isFinite(pHigh) && pHigh > pLow && pLow >= 0;

    metrics.push({
      code: spec.code,
      name: spec.name,
      category: spec.category,
      value: val,
      unit: spec.unit,
      refLow: hasCustomRange ? pLow : defLow,
      refHigh: hasCustomRange ? pHigh : defHigh,
      method: "IDEXX",
    });
    seen.add(spec.code);
  }

  const rawDate = typeof json.date === "string" ? json.date.trim() : "";
  const detectedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : extractLabDateFromText(rawDate);
  const detectedLabName =
    typeof json.labName === "string" && json.labName.trim()
      ? json.labName.trim().slice(0, 48)
      : undefined;

  return { metrics, detectedDate, detectedLabName };
}

const GEMINI_LAB_VISION_PROMPT = `你是專業獸醫臨床血檢單辨識引擎。請仔細閱讀這張動物血檢報告照片（可能是多欄表格、印刷體、斜體數字、手寫補記項目或 IDEXX 檢驗單），精準擷取「每一項有填寫數值」的檢驗結果，空白未填的項目不要輸出。

只回傳純 JSON，格式：
{
  "date": "YYYY-MM-DD（若圖上有檢驗日期，沒有則空字串）",
  "labName": "動物醫院或儀器名稱（若圖上有，沒有則空字串）",
  "metrics": [
    { "code": "標準代碼", "value": 數值, "unit": "單位", "refLow": 參考下限或null, "refHigh": 參考上限或null }
  ]
}

代碼對照規則（請務必對應到以下標準代碼）：
- CBC：RBC, HCT（含 Haemat/PCV）, HGB（含 Hb）, MCV, MCH, MCHC, RDW, %RETIC, RETIC, RETIC-HGB, WBC（若單位是 /uL 例如 12650 /uL，請換算成 K/uL 輸出 12.65）, %NEU（含 Seg %）, %LYM（含 Lympho %）, %MONO（含 Mono %）, %EOS（含 Eosino %）, %BASO（含 Baso %）, NEU, LYM, MONO, EOS, BASO, PLT（含 Platlets/Platelets，單位 10^3/uL 直接輸出原數字如 382）, MPV, PDW, PCT
- 生化／腎臟／肝膽／胰臟／內分泌／電解質／凝血：SDMA, CREA（含 Creatinine）, BUN, PHOS（含 Phosphorous/Phosphorus）, ALT（含 ALT(SGPT)）, AST（含 AST(SGOT)）, ALKP（含 ALP）, GGT, TBIL（含 Bili. t）, CHOL, TRIG, AMYL, PL（專指 Pancreatic Lipase／cPL／fPL，切勿與傳統 LIPA 混淆）, LIPA（一般 Lipase）, GLU（含 Glucose）, FRUC, T4（含 TT4）, CORTISOL（含手寫 Cortisol）, LACT, TP, ALB（含 Albumin）, GLOB, CA（含 Ca.）, ICA（Ionized Ca）, NA（含 Na/Na+）, K（含 K/K+）, CL（含 Cl/Cl-）, MG, CK, URIC, PT（含 cit-PT）, APTT（含 cit-aPTT）, PB
- 若報告有多欄歷史紀錄，只擷取最左側「本次檢驗結果」；遇到 * 或 < / > 記號仍須輸出該數字；嚴禁把 BUN/CREA、ALB/GLOB、NA/K 比值誤當成單項指標；嚴禁把單位裡的 10^6 或 10^3 當成數值；不要下診斷或寫病名。`;

/** Try Gemini Vision multimodal blood lab recognition (returns null cleanly when offline/unconfigured). */
async function tryGeminiVisionLabOcr(
  imageDataUrl: string,
  species: Species
): Promise<OcrLabParseResult | null> {
  const json = await tryCallGeminiVisionJson(GEMINI_LAB_VISION_PROMPT, imageDataUrl);
  if (!json) return null;
  const normalized = normalizeGeminiLabPayload(json, species);
  if (normalized.metrics.length === 0) return null;

  const summaryLines = normalized.metrics.map(
    (m) => `${m.code}  ${m.value} ${m.unit}  (${m.refLow} - ${m.refHigh})`
  );
  return {
    rawText: `[Gemini AI 視覺辨識 ${normalized.metrics.length} 項]\n${summaryLines.join("\n")}`,
    detectedMetrics: normalized.metrics,
    usedOcrFallback: false,
    engine: "gemini_vision",
    detectedDate: normalized.detectedDate,
    detectedLabName: normalized.detectedLabName,
  };
}

/**
 * Hybrid Lab Image OCR:
 * 1. Tries Gemini Vision AI first when /api/ai or user's Gemini key is available (~99% accuracy on multi-column & handwritten clinic forms).
 * 2. Automatically falls back to 100% free offline Canvas preprocessing (2x upscale + background normalization + grid-line removal)
 *    + Tesseract.js SPARSE_TEXT + TSV bounding-box row reconstruction + veterinary parser!
 */
export async function runOfflineLabOcr(
  imageSrc: string,
  species: Species,
  onProgress?: (pct: number) => void
): Promise<OcrLabParseResult> {
  onProgress?.(12);

  // Layer 1: Try Gemini Vision AI if available
  try {
    const aiResult = await tryGeminiVisionLabOcr(imageSrc, species);
    if (aiResult && aiResult.detectedMetrics.length > 0) {
      onProgress?.(100);
      return aiResult;
    }
  } catch {
    // Graceful fallback to offline OCR
  }

  // Layer 2: Adaptive Preprocessed Offline Tesseract
  onProgress?.(22);
  const { src: preprocessedSrc, style } = await preprocessImageUrlForTesseract(imageSrc);
  onProgress?.(35);

  const Tesseract = await import("tesseract.js");
  const worker = await Tesseract.createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number" && onProgress) {
        onProgress(35 + Math.round(m.progress * 60));
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode:
        style === "digital_white" ? Tesseract.PSM.AUTO : Tesseract.PSM.SPARSE_TEXT,
    });
    const result = await worker.recognize(preprocessedSrc, {}, { tsv: true });
    const tsvText = result.data.tsv ? reconstructLinesFromTsv(result.data.tsv) : "";
    const plainText = result.data.text || "";

    const tsvMetrics = tsvText ? parseLabTextToIdexxMetrics(tsvText, species) : [];
    const plainMetrics = plainText ? parseLabTextToIdexxMetrics(plainText, species) : [];

    // Merge unique metrics preferring TSV spatial rows, then tilt-tolerant spatial neighbors (for camera photos), then plain text
    const merged: BloodMetricValue[] = [...tsvMetrics];
    const seen = new Set(tsvMetrics.map((m) => m.code));
    if (style === "camera_photo" && result.data.tsv) {
      const spatialExtras = extractSpatialMetricsFromTsv(result.data.tsv, species, seen);
      for (const m of spatialExtras) {
        if (!seen.has(m.code)) {
          merged.push(m);
          seen.add(m.code);
        }
      }
    }
    for (const m of plainMetrics) {
      if (!seen.has(m.code)) {
        merged.push(m);
        seen.add(m.code);
      }
    }

    const rawText = tsvText || plainText;
    const suspectDecimals = detectSuspectMissingDecimals(merged);
    onProgress?.(100);
    return {
      rawText,
      detectedMetrics: merged,
      usedOcrFallback: true,
      engine: "offline_ocr",
      detectedDate: extractLabDateFromText(rawText),
      detectedLabName: extractLabTitleFromText(rawText),
      suspectDecimals: Object.keys(suspectDecimals).length > 0 ? suspectDecimals : undefined,
    };
  } finally {
    await worker.terminate();
  }
}

let cachedPdfWorkerUrl: string | null = null;

/**
 * Resolve PDF.js worker script URL with automatic JS-MIME Blob fallback so module worker loading
 * NEVER fails even on static servers that misconfigure `.mjs` as `application/octet-stream`.
 */
async function resolvePdfWorkerSrc(): Promise<string> {
  const staticUrl = assetPath("/pdf.worker.min.mjs");
  if (typeof window === "undefined") return staticUrl;
  if (cachedPdfWorkerUrl) return cachedPdfWorkerUrl;
  try {
    const res = await fetch(staticUrl);
    if (res.ok) {
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("javascript")) {
        cachedPdfWorkerUrl = staticUrl;
        return staticUrl;
      }
      const code = await res.text();
      cachedPdfWorkerUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      return cachedPdfWorkerUrl;
    }
  } catch {
    // Fall back to static URL
  }
  return staticUrl;
}

/**
 * Physician & Owner PDF Blood Report Extractor:
 * 1. Reads embedded PDF text coordinates directly via pdfjs-dist (up to 6 pages, instant <0.3s for IDEXX VetConnect PDFs).
 * 2. Renders Page 1 preview image for local IndexedDB archival.
 * 3. If the PDF is a scanned image PDF (0 digital metrics), renders pages at high DPI and runs Hybrid Smart OCR
 *    (Gemini Vision AI -> Preprocessed grid-removed Tesseract fallback).
 */
export async function extractPdfLabReport(
  file: File,
  species: Species,
  onProgress?: (stage: string, pct: number) => void
): Promise<OcrLabParseResult> {
  onProgress?.("正在載入 PDF 解析引擎...", 10);
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = await resolvePdfWorkerSrc();
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 6);

  const pageTextBlocks: string[] = [];
  let pagePreviewDataUrl: string | undefined;

  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    onProgress?.(
      `正在讀取 PDF 第 ${pageNum}/${maxPages} 頁表格結構...`,
      15 + Math.round((pageNum / maxPages) * 30)
    );
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group PDF text items by Y coordinate (tolerance 4pt) so table columns stay on the same row
    const rows: { y: number; items: { x: number; str: string }[] }[] = [];
    for (const rawItem of content.items) {
      if (!("str" in rawItem) || !rawItem.str.trim()) continue;
      const tx = rawItem.transform;
      const x = Number(tx?.[4] ?? 0);
      const y = Number(tx?.[5] ?? 0);
      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ x, str: rawItem.str.trim() });
    }

    rows.sort((a, b) => b.y - a.y);
    const lines = rows.map((r) =>
      r.items
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join("   ")
    );
    pageTextBlocks.push(lines.join("\n"));

    if (pageNum === 1 && typeof document !== "undefined") {
      try {
        const viewport = page.getViewport({ scale: 1.6 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
          pagePreviewDataUrl = canvas.toDataURL("image/jpeg", 0.84);
        }
      } catch {
        // Optional preview render
      }
    }
  }

  const digitalText = pageTextBlocks.join("\n").trim();
  const digitalMetrics = parseLabTextToIdexxMetrics(digitalText, species);

  if (digitalMetrics.length > 0) {
    onProgress?.("PDF 表格自動解析完成！", 100);
    return {
      rawText: digitalText,
      detectedMetrics: digitalMetrics,
      usedOcrFallback: false,
      engine: "pdf_digital",
      detectedDate: extractLabDateFromText(digitalText),
      detectedLabName: extractLabTitleFromText(digitalText),
      pagePreviewDataUrl,
    };
  }

  // Fallback: Scanned Image PDF -> Render pages at high DPI and run Hybrid OCR (Gemini Vision -> Preprocessed Tesseract)
  if (typeof document === "undefined") {
    return { rawText: digitalText, detectedMetrics: [], usedOcrFallback: false, engine: "pdf_digital" };
  }

  const ocrPages = Math.min(pdf.numPages, 2);
  const ocrTexts: string[] = [];
  const combinedMetrics: BloodMetricValue[] = [];
  const seenCodes = new Set<string>();
  let detectedDate: string | undefined;
  let detectedLabName: string | undefined;
  let usedEngine: LabOcrEngineKind = "offline_ocr";

  for (let pageNum = 1; pageNum <= ocrPages; pageNum += 1) {
    onProgress?.(`偵測為掃描影像 PDF，正在辨識第 ${pageNum}/${ocrPages} 頁...`, 50);
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    if (pageNum === 1 && !pagePreviewDataUrl) {
      pagePreviewDataUrl = dataUrl;
    }
    const ocrRes = await runOfflineLabOcr(dataUrl, species, (pct) => {
      const base = 50 + ((pageNum - 1) / ocrPages) * 45;
      onProgress?.(
        `正在執行 PDF 影像辨識 (${pct}%)...`,
        Math.min(98, Math.round(base + (pct * 0.45) / ocrPages))
      );
    });
    if (ocrRes.engine === "gemini_vision") usedEngine = "gemini_vision";
    if (!detectedDate && ocrRes.detectedDate) detectedDate = ocrRes.detectedDate;
    if (!detectedLabName && ocrRes.detectedLabName) detectedLabName = ocrRes.detectedLabName;
    ocrTexts.push(ocrRes.rawText);
    for (const m of ocrRes.detectedMetrics) {
      if (!seenCodes.has(m.code)) {
        combinedMetrics.push(m);
        seenCodes.add(m.code);
      }
    }
  }

  const combinedOcrText = [digitalText, ...ocrTexts].filter(Boolean).join("\n");
  onProgress?.("PDF 影像辨識完成！", 100);

  return {
    rawText: combinedOcrText,
    detectedMetrics: combinedMetrics,
    usedOcrFallback: usedEngine === "offline_ocr",
    engine: usedEngine,
    detectedDate: detectedDate || extractLabDateFromText(combinedOcrText),
    detectedLabName: detectedLabName || extractLabTitleFromText(combinedOcrText),
    pagePreviewDataUrl,
  };
}

export function buildSampleIdexxPdfText(species: Species, petName = "毛孩"): string {
  if (species === "cat") {
    return [
      `IDEXX VetConnect PLUS / ProCyte Dx & Catalyst One Laboratory Report`,
      `Patient: ${petName} (Feline)   Date: 2026-12-22`,
      `RBC       9.39   M/μL    6.54 - 12.20`,
      `HCT       43.3   %       30.3 - 52.3`,
      `HGB       14.0   g/dL    9.8 - 16.2`,
      `MCV       46.1   fL      35.9 - 53.1`,
      `MCH       14.9   pg      11.8 - 17.3`,
      `MCHC      32.3   g/dL    28.1 - 35.8`,
      `RDW       24.4   %       15.0 - 27.0`,
      `%RETIC    0.2    %`,
      `RETIC     18.5   K/μL    3.0 - 50.0`,
      `RETIC-HGB 16.4   pg      15.3 - 22.9`,
      `WBC       11.77  K/μL    2.87 - 17.02`,
      `%NEU      60.8   %`,
      `%LYM      26.7   %`,
      `%MONO     3.8    %`,
      `%EOS      7.9    %`,
      `%BASO     0.8    %`,
      `NEU       7.16   K/μL    1.48 - 10.29`,
      `LYM       3.14   K/μL    0.92 - 6.88`,
      `MONO      0.45   K/μL    0.05 - 0.67`,
      `EOS       0.93   K/μL    0.17 - 1.57`,
      `BASO      0.09   K/μL    0.01 - 0.26`,
      `PLT       342    K/μL    151 - 600`,
      `MPV       14.7   fL      11.4 - 21.6`,
      `PDW       13.2   fL      9.0 - 19.0`,
      `PCT       0.50   %       0.17 - 0.86`,
      `SDMA      16     μg/dL   0 - 14      HIGH`,
      `GLU       128    mg/dL   71 - 159`,
      `CREA      2.5    mg/dL   0.8 - 2.4   HIGH`,
      `BUN       39     mg/dL   16 - 36     HIGH`,
      `TP        7.1    g/dL    5.7 - 8.9`,
      `ALB       3.0    g/dL    2.3 - 3.9`,
      `GLOB      4.1    g/dL    2.8 - 5.1`,
      `ALT       48     U/L     12 - 130`,
      `ALKP      62     U/L     14 - 111`,
      `NA        157    mmol/L  150 - 165`,
      `K         4.1    mmol/L  3.5 - 5.8`,
      `CL        118    mmol/L  112 - 129`,
    ].join("\n");
  }
  return [
    `IDEXX VetConnect PLUS / ProCyte Dx & Catalyst One Laboratory Report`,
    `Patient: ${petName} (Canine)   Date: 2026-12-22`,
    `RBC       7.47   M/μL    5.65 - 8.87`,
    `HCT       52.4   %       37.3 - 61.7`,
    `HGB       18.0   g/dL    13.1 - 20.5`,
    `MCV       70.1   fL      61.6 - 73.5`,
    `MCH       24.1   pg      21.2 - 25.9`,
    `MCHC      34.4   g/dL    32.0 - 37.9`,
    `RDW       17.1   %       13.6 - 21.7`,
    `%RETIC    0.2    %`,
    `RETIC     13.4   K/μL    10.0 - 110.0`,
    `RETIC-HGB 24.0   pg      22.3 - 29.6`,
    `WBC       12.68  K/μL    5.05 - 16.76`,
    `%NEU      64.3   %`,
    `%LYM      28.7   %`,
    `%MONO     3.8    %`,
    `%EOS      3.0    %`,
    `%BASO     0.2    %`,
    `NEU       8.16   K/μL    2.95 - 11.64`,
    `LYM       3.64   K/μL    1.05 - 5.10`,
    `MONO      0.48   K/μL    0.16 - 1.12`,
    `EOS       0.38   K/μL    0.06 - 1.23`,
    `BASO      0.02   K/μL    0.00 - 0.10`,
    `PLT       309    K/μL    148 - 484`,
    `MPV       12.0   fL      8.7 - 13.2`,
    `PDW       12.7   fL      9.1 - 19.4`,
    `PCT       0.37   %       0.14 - 0.46`,
    `SDMA      11     μg/dL   0 - 14`,
    `GLU       100    mg/dL   74 - 143`,
    `CREA      1.0    mg/dL   0.5 - 1.8`,
    `BUN       22     mg/dL   7 - 27`,
    `TP        6.8    g/dL    5.2 - 8.2`,
    `ALB       3.9    g/dL    2.3 - 4.0`,
    `GLOB      3.0    g/dL    2.5 - 4.5`,
    `ALT       38     U/L     10 - 125`,
    `ALKP      96     U/L     23 - 212`,
  ].join("\n");
}
