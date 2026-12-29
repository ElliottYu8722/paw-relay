import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyLabImageStyle,
  detectSuspectMissingDecimals,
  extractLabDateFromText,
  extractLabTitleFromText,
  normalizeGeminiLabPayload,
  parseLabTextToIdexxMetrics,
  preprocessRgbaForLabOcr,
  reconstructLinesFromTsv,
} from "./labOcr.ts";

test("parseLabTextToIdexxMetrics parses all 34 metrics from real 2-page IDEXX ProCyte Dx + Catalyst One PDF without prefix/ratio collisions", () => {
  const realIdexxPdfText = `
寵物名字: 修修
畜別: 犬
路米動物醫院
檢驗項目 檢驗結果 參考區間 低 參考範圍 高
RBC 7.47 M/μL 5.65 - 8.87
HCT 52.4 % 37.3 - 61.7
HGB 18.0 g/dL 13.1 - 20.5
MCV 70.1 fL 61.6 - 73.5
MCH 24.1 pg 21.2 - 25.9
MCHC 34.4 g/dL 32.0 - 37.9
RDW 17.1 % 13.6 - 21.7
%RETIC 0.2 %
RETIC 13.4 K/μL 10.0 - 110.0
RETIC-HGB 24.0 pg 22.3 - 29.6
WBC 12.68 K/μL 5.05 - 16.76
%NEU 64.3 %
%LYM 28.7 %
%MONO 3.8 %
%EOS 3.0 %
%BASO 0.2 %
NEU 8.16 K/μL 2.95 - 11.64
LYM 3.64 K/μL 1.05 - 5.10
MONO 0.48 K/μL 0.16 - 1.12
EOS 0.38 K/μL 0.06 - 1.23
BASO 0.02 K/μL 0.00 - 0.10
PLT 309 K/μL 148 - 484
MPV 12.0 fL 8.7 - 13.2
PDW 12.7 fL 9.1 - 19.4
PCT 0.37 % 0.14 - 0.46
ProCyte Dx (2026年12月22日 下午3:00)
SDMA 11 μg/dL 0 - 14
Catalyst One (2026年12月22日 下午3:28)
GLU 100 mg/dL 74 - 143
CREA 1.0 mg/dL 0.5 - 1.8
BUN 22 mg/dL 7 - 27
BUN/CREA 23
TP 6.8 g/dL 5.2 - 8.2
ALB 3.9 g/dL 2.3 - 4.0
GLOB 3.0 g/dL 2.5 - 4.5
ALB/GLOB 1.3
ALT 38 U/L 10 - 125
ALKP 96 U/L 23 - 212
`;

  const metrics = parseLabTextToIdexxMetrics(realIdexxPdfText, "dog");
  assert.equal(metrics.length, 34);

  const byCode = new Map(metrics.map((m) => [m.code, m]));
  // Verify %NEU does NOT hijack NEU, %LYM does NOT hijack LYM, RETIC-HGB does NOT hijack HGB
  assert.equal(byCode.get("%NEU")?.value, 64.3);
  assert.equal(byCode.get("NEU")?.value, 8.16);
  assert.equal(byCode.get("%LYM")?.value, 28.7);
  assert.equal(byCode.get("LYM")?.value, 3.64);
  assert.equal(byCode.get("HGB")?.value, 18.0);
  assert.equal(byCode.get("RETIC-HGB")?.value, 24.0);
  assert.equal(byCode.get("%RETIC")?.value, 0.2);
  assert.equal(byCode.get("RETIC")?.value, 13.4);
  // Verify ratios BUN/CREA and ALB/GLOB do NOT corrupt BUN, CREA, ALB, GLOB
  assert.equal(byCode.get("BUN")?.value, 22);
  assert.equal(byCode.get("CREA")?.value, 1.0);
  assert.equal(byCode.get("ALB")?.value, 3.9);
  assert.equal(byCode.get("GLOB")?.value, 3.0);
  assert.equal(byCode.get("ALT")?.value, 38);
  assert.equal(byCode.get("ALKP")?.value, 96);

  assert.equal(extractLabDateFromText(realIdexxPdfText), "2026-12-22");
  assert.equal(extractLabTitleFromText(realIdexxPdfText), "路米動物醫院・IDEXX 血檢");
});

test("parseLabTextToIdexxMetrics handles multi-column Taiwan clinic sheets, unit exponents, empty cells, and /uL WBC conversion", () => {
  const clinicSheetText = `
Hb g/dL 13.5   WBC /uL 12650
Haemat % 38.6   Seg % 85.7
RBC 10^6/uL 6.26   Eosino % 0.1
MCV fl 61.7   Baso % 0.2
MCH pg 21. 6   Lympho % 6.9
MCHC g/dL 35.0   Mono % 7.1
Platlets 10^3/uL 382
TT4 ug/dL 1.7
Cortisol ug/dL 3.00
Albumin g/dL 3.4   Glucose mg/dL 93.0
ALKP U/L 152.0   Lactate mmol/L
ALT(SGPT) U/L 93.0   LDH U/L
AST(SGOT) U/L 75.0   Mg mg/dL
Bili. t mg/dL   Phosphorous mg/dL 4.6
BUN mg/dL 18.0   TP g/dL 6.9
Ca. mg/dL 10.30   TRIG mg/dL
Ionized Ca mmol/L   Na+ mmol/L 148.7
Creatinine mg/dL 1.2   K + mmol/L 3.84
CK U/L   Cl- mmol/L 110.6
`;

  const metrics = parseLabTextToIdexxMetrics(clinicSheetText, "dog");
  const byCode = new Map(metrics.map((m) => [m.code, m]));

  assert.equal(byCode.get("HGB")?.value, 13.5);
  assert.equal(byCode.get("WBC")?.value, 12.65); // 12650 /uL -> 12.65 K/uL
  assert.equal(byCode.get("HCT")?.value, 38.6);
  assert.equal(byCode.get("RBC")?.value, 6.26); // 10^6/uL must NOT be parsed as 10
  assert.equal(byCode.get("PLT")?.value, 382); // 10^3/uL must NOT be parsed as 10
  assert.equal(byCode.get("MCH")?.value, 21.6); // "21. 6" joined cleanly
  assert.equal(byCode.get("%NEU")?.value, 85.7);
  assert.equal(byCode.get("%MONO")?.value, 7.1);
  assert.equal(byCode.get("%BASO")?.value, 0.2);
  assert.equal(byCode.get("T4")?.value, 1.7);
  assert.equal(byCode.get("CORTISOL")?.value, 3.0);
  assert.equal(byCode.get("ALB")?.value, 3.4);
  assert.equal(byCode.get("GLU")?.value, 93.0);
  assert.equal(byCode.get("ALKP")?.value, 152.0);
  assert.equal(byCode.get("ALT")?.value, 93.0);
  assert.equal(byCode.get("AST")?.value, 75.0);
  assert.equal(byCode.get("TBIL"), undefined, "empty Bili. t cell must NOT steal Phosphorous 4.6");
  assert.equal(byCode.get("PHOS")?.value, 4.6);
  assert.equal(byCode.get("BUN")?.value, 18.0);
  assert.equal(byCode.get("TP")?.value, 6.9);
  assert.equal(byCode.get("CA")?.value, 10.3);
  assert.equal(byCode.get("ICA"), undefined, "empty Ionized Ca must NOT steal Na+ 148.7");
  assert.equal(byCode.get("NA")?.value, 148.7);
  assert.equal(byCode.get("CREA")?.value, 1.2);
  assert.equal(byCode.get("K")?.value, 3.84);
  assert.equal(byCode.get("CL")?.value, 110.6);
});

test("preprocessRgbaForLabOcr removes long horizontal table borders while preserving text pixels", () => {
  const w = 120;
  const h = 60;
  // Pink-ish paper background (220, 195, 190)
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    rgba[i * 4] = 220;
    rgba[i * 4 + 1] = 195;
    rgba[i * 4 + 2] = 190;
    rgba[i * 4 + 3] = 255;
  }
  // Draw a 90px dark horizontal table border at y = 10
  for (let x = 10; x < 100; x += 1) {
    const p = (10 * w + x) * 4;
    rgba[p] = 25;
    rgba[p + 1] = 25;
    rgba[p + 2] = 25;
  }
  // Draw a small 4x10 dark character stroke at x = 40..43, y = 30..39
  for (let y = 30; y < 40; y += 1) {
    for (let x = 40; x < 44; x += 1) {
      const p = (y * w + x) * 4;
      rgba[p] = 20;
      rgba[p + 1] = 20;
      rgba[p + 2] = 20;
    }
  }

  const out = preprocessRgbaForLabOcr(rgba, w, h);
  // Horizontal table border pixel at (50, 10) should be erased to white (255)
  assert.equal(out[(10 * w + 50) * 4], 255);
  // Character stroke pixel at (42, 35) should stay dark (< 120)
  assert.ok(out[(35 * w + 42) * 4] < 120);
});

test("reconstructLinesFromTsv and normalizeGeminiLabPayload produce accurate structured lab rows", () => {
  const tsv = [
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
    "5\t1\t1\t1\t1\t1\t20\t100\t40\t18\t95\tALT",
    "5\t1\t1\t1\t1\t2\t110\t102\t30\t18\t92\tU/L",
    "5\t1\t1\t1\t1\t3\t180\t104\t36\t18\t90\t93.0",
  ].join("\n");
  assert.equal(reconstructLinesFromTsv(tsv), "ALT  U/L  93.0");

  const norm = normalizeGeminiLabPayload(
    {
      date: "2026-12-22",
      labName: "路米動物醫院",
      metrics: [
        { code: "Hb", value: 13.5, unit: "g/dL" },
        { code: "WBC", value: 12650, unit: "/uL" },
        { code: "Platlets", value: 382, unit: "10^3/uL" },
        { code: "Phosphorous", value: 4.6, unit: "mg/dL" },
      ],
    },
    "dog"
  );
  assert.equal(norm.detectedDate, "2026-12-22");
  assert.equal(norm.detectedLabName, "路米動物醫院");
  assert.equal(norm.metrics.find((m) => m.code === "HGB")?.value, 13.5);
  assert.equal(norm.metrics.find((m) => m.code === "WBC")?.value, 12.65);
  assert.equal(norm.metrics.find((m) => m.code === "PLT")?.value, 382);
  assert.equal(norm.metrics.find((m) => m.code === "PHOS")?.value, 4.6);
});

test("parseLabTextToIdexxMetrics rejects corrupt decimal-dropped ref ranges and guards CL against mg/dL Glucose misreads", () => {
  const noisyOcrText = `
MCHC  34.4  g/dL  320-378
NEU  8.16  K/uL  295-1164
CREA  1.0  mg/dL  5-18
GLOB  3.0  g/dL  25-45
BASO  0.02  K/uL  0-10
HGE  18.0  g/dL  131-208
SOMA  11  ug/dL  0-14
cL  100  mgidL  74-143
`;
  const parsed = parseLabTextToIdexxMetrics(noisyOcrText, "dog");
  const byCode = new Map(parsed.map((m) => [m.code, m]));

  // All corrupt decimal-dropped ranges must fall back cleanly to true canine IDEXX defaults!
  assert.equal(byCode.get("MCHC")?.refLow, 32.0);
  assert.equal(byCode.get("MCHC")?.refHigh, 37.9);
  assert.equal(byCode.get("NEU")?.refLow, 2.95);
  assert.equal(byCode.get("NEU")?.refHigh, 11.64);
  assert.equal(byCode.get("CREA")?.refLow, 0.5);
  assert.equal(byCode.get("CREA")?.refHigh, 1.8);
  assert.equal(byCode.get("GLOB")?.refLow, 2.5);
  assert.equal(byCode.get("GLOB")?.refHigh, 4.5);
  assert.equal(byCode.get("BASO")?.refLow, 0.0);
  assert.equal(byCode.get("BASO")?.refHigh, 0.1);
  assert.equal(byCode.get("HGB")?.value, 18.0);
  assert.equal(byCode.get("SDMA")?.value, 11);
  // "cL 100 mgidL" is misread Glucose and must NEVER be classified as Chloride (mmol/L)
  assert.equal(byCode.get("CL"), undefined);

  // Image style classifier cleanly separates digital white screenshots from pink camera photos
  const whiteBuf = new Uint8ClampedArray(20 * 20 * 4).fill(252);
  assert.equal(classifyLabImageStyle(whiteBuf, 20, 20), "digital_white");
  const pinkBuf = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 400; i += 1) {
    pinkBuf[i * 4] = 220;
    pinkBuf[i * 4 + 1] = 195;
    pinkBuf[i * 4 + 2] = 188;
    pinkBuf[i * 4 + 3] = 255;
  }
  assert.equal(classifyLabImageStyle(pinkBuf, 20, 20), "camera_photo");
});

test("leading-zero OCR tokens recover decimals unambiguously and detectSuspectMissingDecimals flags 10x exploded offline values", () => {
  const ocrWithDroppedDots = `
%RETIC 02 %
PCT 037 %
BASO 002 K/uL
%MONO 38 %
CREA 12 mg/dL
T4 17 ug/dL
ALT 93 U/L
`;
  const parsed = parseLabTextToIdexxMetrics(ocrWithDroppedDots, "dog");
  const byCode = new Map(parsed.map((m) => [m.code, m]));

  // Unambiguous leading-zero values auto-recover exact decimals
  assert.equal(byCode.get("%RETIC")?.value, 0.2);
  assert.equal(byCode.get("PCT")?.value, 0.37);
  assert.equal(byCode.get("BASO")?.value, 0.02);

  // Suspect 10x values are flagged for 1-tap user confirmation instead of silently looking verified
  const suspects = detectSuspectMissingDecimals(parsed);
  assert.deepEqual(suspects["%MONO"], { rawValue: 38, suggestedValue: 3.8 });
  assert.deepEqual(suspects["CREA"], { rawValue: 12, suggestedValue: 1.2 });
  assert.deepEqual(suspects["T4"], { rawValue: 17, suggestedValue: 1.7 });
  // Normal integer analytes (ALT 93 inside 10-125) are NOT flagged
  assert.equal(suspects["ALT"], undefined);
});

test("parseLabTextToIdexxMetrics captures plain K (no +), Pancreatic Lipase (PL) distinct from LIPA, Coag Dx cit-PT/cit-aPTT, and flagged/less-than values", () => {
  const realWorldIdexx = `
RBC   * 17.16 M/μL   6.54 - 12.20   高
HCT   * 74.7 %   30.3 - 52.3   高
ALKP   < 10 U/L   14 - 111   低
Na   167 mmol/L   150 - 165   高
K   3.2 mmol/L   3.5 - 5.8   低
Cl   118 mmol/L   112 - 129
Pancreatic Lipase   6.7 U/L   0.0 - 4.4   高   30.9 U/L
cit-PT   14.0 seconds   15.0 - 22.0   低
cit-aPTT   114.0 seconds   65.0 - 119.0
`;
  const parsed = parseLabTextToIdexxMetrics(realWorldIdexx, "cat");
  const byCode = new Map(parsed.map((m) => [m.code, m]));

  assert.equal(byCode.get("RBC")?.value, 17.16);
  assert.equal(byCode.get("HCT")?.value, 74.7);
  assert.equal(byCode.get("ALKP")?.value, 10);
  assert.equal(byCode.get("NA")?.value, 167);
  assert.equal(byCode.get("K")?.value, 3.2);
  assert.equal(byCode.get("K")?.refLow, 3.5);
  assert.equal(byCode.get("K")?.refHigh, 5.8);
  assert.equal(byCode.get("CL")?.value, 118);
  // Pancreatic Lipase MUST route to PL (0.0-4.4) and NEVER collide with traditional LIPA (100-1400)!
  assert.equal(byCode.get("PL")?.value, 6.7);
  assert.equal(byCode.get("PL")?.refLow, 0);
  assert.equal(byCode.get("PL")?.refHigh, 4.4);
  assert.equal(byCode.get("LIPA"), undefined);
  // Coagulation panel (Coag Dx)
  assert.equal(byCode.get("PT")?.value, 14.0);
  assert.equal(byCode.get("PT")?.refLow, 15.0);
  assert.equal(byCode.get("PT")?.refHigh, 22.0);
  assert.equal(byCode.get("APTT")?.value, 114.0);
  assert.equal(byCode.get("APTT")?.refLow, 65.0);
  assert.equal(byCode.get("APTT")?.refHigh, 119.0);

  // K/μL must NEVER trigger Potassium K
  const noFakeK = parseLabTextToIdexxMetrics("WBC 12.68 K/μL 5.05 - 16.76", "dog");
  assert.equal(noFakeK.find((m) => m.code === "K"), undefined);
  assert.equal(noFakeK.find((m) => m.code === "WBC")?.value, 12.68);
});
