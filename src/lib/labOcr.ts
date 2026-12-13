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
}

/**
 * IDEXX Catalyst One (Chemistry/Electrolytes/Endocrine) & IDEXX ProCyte Dx (Hematology)
 * standard adult Feline & Canine reference intervals.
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
    ocrAliases: /\bSDMA\b/i,
  },
  {
    code: "CREA",
    name: "肌酸酐 Creatinine",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [0.8, 2.4],
    dogRef: [0.5, 1.8],
    ocrAliases: /(?:^|[^A-Z])(CREA|CREAT|CREATININE|肌酸酐)(?:[^A-Z]|$)/i,
  },
  {
    code: "BUN",
    name: "尿素氮 BUN",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [16, 36],
    dogRef: [7, 27],
    ocrAliases: /(?:^|[^A-Z/])(BUN|UREA\s*NITROGEN|尿素氮)(?:[^A-Z/]|$)/i,
  },
  {
    code: "PHOS",
    name: "磷 Phosphorus",
    category: "腎臟與泌尿",
    unit: "mg/dL",
    catRef: [3.1, 7.5],
    dogRef: [2.5, 6.8],
    ocrAliases: /(?:^|[^A-Z])(PHOS|PHOSPHORUS|血磷)(?:[^A-Z]|$)/i,
  },

  // === 肝膽與胰臟 (IDEXX Catalyst One) ===
  {
    code: "ALT",
    name: "丙胺酸轉胺酶 ALT",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [12, 130],
    dogRef: [10, 125],
    ocrAliases: /(?:^|[^A-Z])(ALT|GPT|SGPT)(?:[^A-Z]|$)/i,
  },
  {
    code: "ALKP",
    name: "鹼性磷酸酶 ALKP",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [14, 111],
    dogRef: [23, 212],
    ocrAliases: /(?:^|[^A-Z])(ALKP|ALP|鹼性磷酸酶)(?:[^A-Z]|$)/i,
  },
  {
    code: "GGT",
    name: "麩胺醯轉移酶 GGT",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [0, 4],
    dogRef: [0, 11],
    ocrAliases: /\bGGT\b/i,
  },
  {
    code: "TBIL",
    name: "總膽紅素 TBIL",
    category: "肝膽與胰臟",
    unit: "mg/dL",
    catRef: [0.0, 0.9],
    dogRef: [0.0, 0.9],
    ocrAliases: /(?:^|[^A-Z])(TBIL|T-BIL|TOTAL\s*BILIRUBIN|總膽紅素)(?:[^A-Z]|$)/i,
  },
  {
    code: "CHOL",
    name: "膽固醇 Cholesterol",
    category: "肝膽與胰臟",
    unit: "mg/dL",
    catRef: [65, 225],
    dogRef: [110, 320],
    ocrAliases: /(?:^|[^A-Z])(CHOL|CHOLESTEROL|膽固醇)(?:[^A-Z]|$)/i,
  },
  {
    code: "AMYL",
    name: "澱粉酶 Amylase",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [500, 1500],
    dogRef: [500, 1500],
    ocrAliases: /(?:^|[^A-Z])(AMYL|AMYLASE|澱粉酶)(?:[^A-Z]|$)/i,
  },
  {
    code: "LIPA",
    name: "脂肪酶 Lipase",
    category: "肝膽與胰臟",
    unit: "U/L",
    catRef: [100, 1400],
    dogRef: [200, 1800],
    ocrAliases: /(?:^|[^A-Z])(LIPA|LIPASE|脂肪酶)(?:[^A-Z]|$)/i,
  },

  // === 血糖與內分泌 (IDEXX Catalyst One) ===
  {
    code: "GLU",
    name: "血糖 Glucose",
    category: "血糖與內分泌",
    unit: "mg/dL",
    catRef: [71, 159],
    dogRef: [74, 143],
    ocrAliases: /(?:^|[^A-Z])(GLU|GLUCOSE|血糖)(?:[^A-Z]|$)/i,
  },
  {
    code: "FRUC",
    name: "果糖胺 Fructosamine",
    category: "血糖與內分泌",
    unit: "µmol/L",
    catRef: [191, 349],
    dogRef: [177, 314],
    ocrAliases: /(?:^|[^A-Z])(FRUC|FRUCTOSAMINE|果糖胺)(?:[^A-Z]|$)/i,
  },
  {
    code: "T4",
    name: "總甲狀腺素 Total T4",
    category: "血糖與內分泌",
    unit: "µg/dL",
    catRef: [0.8, 4.7],
    dogRef: [1.0, 4.0],
    ocrAliases: /(?:^|[^A-Z])(TT4|TOTAL\s*T4|T4|總甲狀腺素)(?:[^A-Z]|$)/i,
  },

  // === 蛋白質與電解質 (IDEXX Catalyst One) ===
  {
    code: "TP",
    name: "總蛋白 Total Protein",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [5.7, 8.9],
    dogRef: [5.2, 8.2],
    ocrAliases: /(?:^|[^A-Z])(TP|TOTAL\s*PROTEIN|總蛋白)(?:[^A-Z]|$)/i,
  },
  {
    code: "ALB",
    name: "白蛋白 Albumin",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [2.3, 3.9],
    dogRef: [2.3, 4.0],
    ocrAliases: /(?:^|[^A-Z/])(ALB|ALBUMIN|白蛋白)(?:[^A-Z/]|$)/i,
  },
  {
    code: "GLOB",
    name: "球蛋白 Globulin",
    category: "蛋白質與電解質",
    unit: "g/dL",
    catRef: [2.8, 5.1],
    dogRef: [2.5, 4.5],
    ocrAliases: /(?:^|[^A-Z/])(GLOB|GLOBULIN|球蛋白)(?:[^A-Z/]|$)/i,
  },
  {
    code: "CA",
    name: "鈣 Calcium",
    category: "蛋白質與電解質",
    unit: "mg/dL",
    catRef: [7.8, 11.3],
    dogRef: [7.9, 12.0],
    ocrAliases: /(?:^|[^A-Z])(CA|CALCIUM|血鈣)(?:[^A-Z]|$)/i,
  },
  {
    code: "NA",
    name: "鈉 Sodium (Na+)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [150, 165],
    dogRef: [144, 160],
    ocrAliases: /(?:^|[^A-Z])(NA\+?|SODIUM|血鈉)(?:[^A-Z]|$)/i,
  },
  {
    code: "K",
    name: "鉀 Potassium (K+)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [3.5, 5.8],
    dogRef: [3.5, 5.8],
    ocrAliases: /(?:^|[^A-Z])(K\+|POTASSIUM|血鉀)(?:[^A-Z]|$)/i,
  },
  {
    code: "CL",
    name: "氯 Chloride (Cl-)",
    category: "蛋白質與電解質",
    unit: "mmol/L",
    catRef: [112, 129],
    dogRef: [109, 122],
    ocrAliases: /(?:^|[^A-Z])(CL-?|CHLORIDE|血氯)(?:[^A-Z]|$)/i,
  },

  // === CBC 全血球計數 (IDEXX ProCyte Dx) ===
  {
    code: "RBC",
    name: "紅血球數 RBC",
    category: "CBC 全血球計數",
    unit: "M/µL",
    catRef: [6.54, 12.2],
    dogRef: [5.65, 8.87],
    ocrAliases: /\bRBC\b/i,
  },
  {
    code: "HCT",
    name: "血容比 HCT",
    category: "CBC 全血球計數",
    unit: "%",
    catRef: [30.3, 52.3],
    dogRef: [37.3, 61.7],
    ocrAliases: /\b(HCT|PCV)\b/i,
  },
  {
    code: "HGB",
    name: "血紅素 HGB",
    category: "CBC 全血球計數",
    unit: "g/dL",
    catRef: [9.8, 16.2],
    dogRef: [13.1, 20.5],
    ocrAliases: /\b(HGB|HB|HEMOGLOBIN)\b/i,
  },
  {
    code: "WBC",
    name: "白血球總數 WBC",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [2.87, 17.02],
    dogRef: [5.05, 16.76],
    ocrAliases: /\bWBC\b/i,
  },
  {
    code: "NEU",
    name: "嗜中性球 NEU",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [1.48, 10.29],
    dogRef: [2.95, 11.64],
    ocrAliases: /\b(NEU|NEUT|NEUTROPHILS)\b/i,
  },
  {
    code: "LYM",
    name: "淋巴球 LYM",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [0.92, 6.88],
    dogRef: [1.05, 5.1],
    ocrAliases: /\b(LYM|LYMPH|LYMPHOCYTES)\b/i,
  },
  {
    code: "PLT",
    name: "血小板 PLT",
    category: "CBC 全血球計數",
    unit: "K/µL",
    catRef: [151, 600],
    dogRef: [148, 484],
    ocrAliases: /\bPLT\b/i,
  },

  // === 藥物濃度與其他 ===
  {
    code: "PB",
    name: "抗癲癇藥物血中濃度 (Phenobarbital)",
    category: "藥物濃度與其他",
    unit: "µg/mL",
    catRef: [15, 35],
    dogRef: [15, 35],
    ocrAliases: /\b(PB|PHENO|PHENOBARBITAL)\b/i,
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

export function getLabSpecForSpecies(code: string, species: Species) {
  const spec = SPECIES_LAB_PANEL.find((s) => s.code === code) || SPECIES_LAB_PANEL[0];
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

export interface OcrLabParseResult {
  rawText: string;
  detectedMetrics: BloodMetricValue[];
  usedOcrFallback?: boolean;
  pagePreviewDataUrl?: string;
}

/**
 * Parses raw text (from IDEXX VetConnect PDF, Catalyst One printout, CSV, or OCR)
 * into structured BloodMetricValue rows aligned with IDEXX reference intervals.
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

  for (const line of lines) {
    // Skip ratio rows like BUN/CREA or ALB/GLOB so they don't overwrite BUN or ALB
    if (/\b(BUN\s*\/\s*CREA|ALB\s*\/\s*GLOB|NA\s*\/\s*K)\b/i.test(line)) {
      continue;
    }

    for (const spec of SPECIES_LAB_PANEL) {
      if (seenCodes.has(spec.code)) continue;
      const match = spec.ocrAliases.exec(line);
      if (!match) continue;

      // Slice text after the matched analyte name/code
      const afterAlias = line.slice(match.index + match[0].length);

      // Detect optional explicit printed reference range e.g. "0.8 - 2.4" or "(71 - 159)"
      const rangePattern = /\(?\b(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)\b\)?/;
      const rangeHit = afterAlias.match(rangePattern);
      const cleanedForValue = rangeHit ? afterAlias.replace(rangeHit[0], " ") : afterAlias;

      const numMatch = cleanedForValue.match(/[<>]?\s*(\d+(?:\.\d+)?)/);
      if (!numMatch) continue;

      const val = Number(numMatch[1]);
      if (Number.isNaN(val) || val < 0 || val >= 20000) continue;

      const [defaultLow, defaultHigh] = species === "cat" ? spec.catRef : spec.dogRef;
      let refLow = defaultLow;
      let refHigh = defaultHigh;
      if (rangeHit) {
        const parsedLow = Number(rangeHit[1]);
        const parsedHigh = Number(rangeHit[2]);
        if (!Number.isNaN(parsedLow) && !Number.isNaN(parsedHigh) && parsedHigh > parsedLow) {
          refLow = parsedLow;
          refHigh = parsedHigh;
        }
      }

      detected.push({
        code: spec.code,
        name: spec.name,
        category: spec.category,
        value: val,
        unit: spec.unit,
        refLow,
        refHigh,
        method: "IDEXX",
      });
      seenCodes.add(spec.code);
    }
  }

  return detected;
}

/**
 * Free client-side offline image OCR powered by Tesseract.js.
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
  const detectedMetrics = parseLabTextToIdexxMetrics(rawText, species);
  return { rawText, detectedMetrics, usedOcrFallback: true };
}

/**
 * Physician & Owner PDF Blood Report Extractor:
 * 1. Reads embedded PDF text coordinates directly via pdfjs-dist (instant <0.3s for IDEXX VetConnect PDFs).
 * 2. Renders Page 1 preview image for local IndexedDB archival.
 * 3. If the PDF is a scanned image PDF (no text layer or 0 metrics found), automatically renders pages
 *    to HTML canvas and runs offline Tesseract.js OCR ("加入 pdf OCR 存成本地表格")!
 */
export async function extractPdfLabReport(
  file: File,
  species: Species,
  onProgress?: (stage: string, pct: number) => void
): Promise<OcrLabParseResult> {
  onProgress?.("正在載入 PDF 解析引擎...", 10);
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = assetPath("/pdf.worker.min.mjs");
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 4);

  const pageTextBlocks: string[] = [];
  let pagePreviewDataUrl: string | undefined;

  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    onProgress?.(`正在讀取 PDF 第 ${pageNum}/${maxPages} 頁表格結構...`, 15 + Math.round((pageNum / maxPages) * 30));
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group PDF text items by Y coordinate (tolerance 4pt) so table columns stay on the same row!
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
          pagePreviewDataUrl = canvas.toDataURL("image/jpeg", 0.82);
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
      pagePreviewDataUrl,
    };
  }

  // Fallback: Scanned Image PDF -> Render pages at high DPI and execute Tesseract OCR!
  if (typeof document === "undefined") {
    return { rawText: digitalText, detectedMetrics: [], usedOcrFallback: false };
  }

  const ocrPages = Math.min(pdf.numPages, 2);
  const ocrTexts: string[] = [];
  for (let pageNum = 1; pageNum <= ocrPages; pageNum += 1) {
    onProgress?.(`偵測為掃描影像 PDF，正在執行第 ${pageNum}/${ocrPages} 頁離線 OCR...`, 50);
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL("image/png");
    if (pageNum === 1 && !pagePreviewDataUrl) {
      pagePreviewDataUrl = canvas.toDataURL("image/jpeg", 0.82);
    }
    const ocrRes = await runOfflineLabOcr(dataUrl, species, (pct) => {
      const base = 50 + ((pageNum - 1) / ocrPages) * 45;
      onProgress?.(`正在執行 PDF 影像 OCR 辨識 (${pct}%)...`, Math.min(98, Math.round(base + (pct * 0.45) / ocrPages)));
    });
    ocrTexts.push(ocrRes.rawText);
  }

  const combinedOcrText = [digitalText, ...ocrTexts].filter(Boolean).join("\n");
  const ocrMetrics = parseLabTextToIdexxMetrics(combinedOcrText, species);
  onProgress?.("PDF OCR 辨識完成！", 100);

  return {
    rawText: combinedOcrText,
    detectedMetrics: ocrMetrics,
    usedOcrFallback: true,
    pagePreviewDataUrl,
  };
}

export function buildSampleIdexxPdfText(species: Species, petName = "毛孩"): string {
  if (species === "cat") {
    return [
      `IDEXX VetConnect PLUS / Catalyst One & ProCyte Dx Laboratory Report`,
      `Patient: ${petName} (Feline)   Date: 2026-12-13`,
      `GLU      184    71 - 159 mg/dL    HIGH`,
      `SDMA     16     0 - 14 ug/dL      HIGH`,
      `CREA     2.6    0.8 - 2.4 mg/dL   HIGH`,
      `BUN      38     16 - 36 mg/dL     HIGH`,
      `PHOS     5.2    3.1 - 7.5 mg/dL`,
      `TP       7.4    5.7 - 8.9 g/dL`,
      `ALB      3.1    2.3 - 3.9 g/dL`,
      `GLOB     4.3    2.8 - 5.1 g/dL`,
      `ALT      78     12 - 130 U/L`,
      `ALKP     52     14 - 111 U/L`,
      `TBIL     0.3    0.0 - 0.9 mg/dL`,
      `NA       156    150 - 165 mmol/L`,
      `K+       4.1    3.5 - 5.8 mmol/L`,
      `HCT      36.4   30.3 - 52.3 %`,
      `WBC      9.42   2.87 - 17.02 K/uL`,
      `PLT      285    151 - 600 K/uL`,
    ].join("\n");
  }
  return [
    `IDEXX VetConnect PLUS / Catalyst One & ProCyte Dx Laboratory Report`,
    `Patient: ${petName} (Canine)   Date: 2026-12-13`,
    `GLU      108    74 - 143 mg/dL`,
    `SDMA     11     0 - 14 ug/dL`,
    `CREA     1.2    0.5 - 1.8 mg/dL`,
    `BUN      19     7 - 27 mg/dL`,
    `PHOS     4.4    2.5 - 6.8 mg/dL`,
    `TP       6.8    5.2 - 8.2 g/dL`,
    `ALB      3.3    2.3 - 4.0 g/dL`,
    `ALT      158    10 - 125 U/L      HIGH`,
    `ALKP     248    23 - 212 U/L      HIGH`,
    `TBIL     0.4    0.0 - 0.9 mg/dL`,
    `HCT      45.2   37.3 - 61.7 %`,
    `WBC      11.3   5.05 - 16.76 K/uL`,
    `PLT      310    148 - 484 K/uL`,
  ].join("\n");
}
