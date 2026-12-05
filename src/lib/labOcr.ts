import { BloodMetricValue, Species } from "@/types/pet";

export interface LabMetricSpec {
  code: string;
  name: string;
  unit: string;
  catRef: [number, number];
  dogRef: [number, number];
  ocrAliases: RegExp;
}

/**
 * Species-differentiated veterinary clinical pathology reference panel.
 * Always display a verification notice because exact intervals vary by analyzer/lab!
 */
export const SPECIES_LAB_PANEL: LabMetricSpec[] = [
  {
    code: "GLU",
    name: "血糖 Glucose",
    unit: "mg/dL",
    catRef: [74, 159],
    dogRef: [74, 143],
    ocrAliases: /\b(GLU|GLUCOSE)\b/i,
  },
  {
    code: "FRUC",
    name: "果糖胺 Fructosamine",
    unit: "µmol/L",
    catRef: [191, 349],
    dogRef: [177, 314],
    ocrAliases: /\b(FRUC|FRUCTOSAMINE)\b/i,
  },
  {
    code: "CREA",
    name: "肌酸酐 Creatinine",
    unit: "mg/dL",
    catRef: [0.8, 2.4],
    dogRef: [0.5, 1.8],
    ocrAliases: /\b(CREA|CREAT|CREATININE)\b/i,
  },
  {
    code: "BUN",
    name: "尿素氮 BUN",
    unit: "mg/dL",
    catRef: [16, 36],
    dogRef: [7, 27],
    ocrAliases: /\b(BUN|UREA)\b/i,
  },
  {
    code: "SDMA",
    name: "腎功能 SDMA",
    unit: "µg/dL",
    catRef: [0, 14],
    dogRef: [0, 14],
    ocrAliases: /\bSDMA\b/i,
  },
  {
    code: "ALT",
    name: "肝指數 ALT",
    unit: "U/L",
    catRef: [12, 130],
    dogRef: [10, 125],
    ocrAliases: /\b(ALT|GPT)\b/i,
  },
  {
    code: "ALKP",
    name: "鹼性磷酸酶 ALKP",
    unit: "U/L",
    catRef: [14, 111],
    dogRef: [23, 212],
    ocrAliases: /\b(ALKP|ALP)\b/i,
  },
  {
    code: "TBIL",
    name: "總膽紅素 TBIL",
    unit: "mg/dL",
    catRef: [0.0, 0.9],
    dogRef: [0.0, 0.9],
    ocrAliases: /\b(TBIL|BILIRUBIN)\b/i,
  },
  {
    code: "ALB",
    name: "白蛋白 Albumin",
    unit: "g/dL",
    catRef: [2.2, 4.0],
    dogRef: [2.3, 4.0],
    ocrAliases: /\b(ALB|ALBUMIN)\b/i,
  },
  {
    code: "WBC",
    name: "白血球 WBC",
    unit: "K/µL",
    catRef: [2.87, 17.02],
    dogRef: [5.05, 16.76],
    ocrAliases: /\bWBC\b/i,
  },
  {
    code: "HCT",
    name: "血容比 HCT",
    unit: "%",
    catRef: [30.3, 52.3],
    dogRef: [37.3, 61.7],
    ocrAliases: /\b(HCT|PCV)\b/i,
  },
  {
    code: "PLT",
    name: "血小板 PLT",
    unit: "K/µL",
    catRef: [151, 600],
    dogRef: [148, 484],
    ocrAliases: /\bPLT\b/i,
  },
  {
    code: "T4",
    name: "總甲狀腺素 Total T4",
    unit: "µg/dL",
    catRef: [0.8, 4.7],
    dogRef: [1.0, 4.0],
    ocrAliases: /\b(TT4|T4|TOTAL\s*T4)\b/i,
  },
  {
    code: "PB",
    name: "抗癲癇藥物血中濃度",
    unit: "µg/mL",
    catRef: [15, 35],
    dogRef: [15, 35],
    ocrAliases: /\b(PB|PHENO|PHENOBARBITAL)\b/i,
  },
];

export function getLabSpecForSpecies(code: string, species: Species) {
  const spec = SPECIES_LAB_PANEL.find((s) => s.code === code) || SPECIES_LAB_PANEL[0];
  const [refLow, refHigh] = species === "cat" ? spec.catRef : spec.dogRef;
  return {
    code: spec.code,
    name: spec.name,
    unit: spec.unit,
    refLow,
    refHigh,
  };
}

export interface OcrLabParseResult {
  rawText: string;
  detectedMetrics: BloodMetricValue[];
}

/**
 * Free client-side offline OCR powered by Tesseract.js.
 * Extracts text directly in the browser (no data leaves the device) and parses known lab rows.
 */
export async function runOfflineLabOcr(
  imageSrc: string,
  species: Species,
  onProgress?: (pct: number) => void
): Promise<OcrLabParseResult> {
  const Tesseract = await import("tesseract.js");
  const result = await Tesseract.recognize(imageSrc, "eng", {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number" && onProgress) {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  const rawText = result.data.text || "";
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const detected: BloodMetricValue[] = [];
  const seenCodes = new Set<string>();

  for (const line of lines) {
    for (const spec of SPECIES_LAB_PANEL) {
      if (seenCodes.has(spec.code)) continue;
      if (!spec.ocrAliases.test(line)) continue;

      // Look for the first plausible numeric reading after the metric code on the same line
      const afterCode = line.replace(spec.ocrAliases, " ");
      const numMatch = afterCode.match(/(\d+(?:\.\d+)?)/);
      if (numMatch) {
        const val = Number(numMatch[1]);
        if (!Number.isNaN(val) && val >= 0 && val < 10000) {
          const [refLow, refHigh] = species === "cat" ? spec.catRef : spec.dogRef;
          detected.push({
            code: spec.code,
            name: spec.name,
            value: val,
            unit: spec.unit,
            refLow,
            refHigh,
          });
          seenCodes.add(spec.code);
        }
      }
    }
  }

  return { rawText, detectedMetrics: detected };
}
