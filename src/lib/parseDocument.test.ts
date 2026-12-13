import assert from "node:assert/strict";
import test from "node:test";
import { parseCsvLabs, parseDocument } from "./parseDocument.ts";

const MEDBAG = `
【測試用範例資料】快樂動物醫院 藥袋
飼主：王小明 動物：貓（We）
體重：4.2 kg 就診日期：2026/12/05
診斷：急性膀胱炎（範例）
藥品：Amoxicillin 50mg
用法：每日2次，每次1/2錠，飯後
天數：7天
醫師：林醫師（範例）
`;

test("spaced Chinese OCR still keeps identity fields", () => {
  const spaced = `
【 測 試用 範例 資料 】 快 樂 動物 醫院 藥 袋
飼主 : 王 小 明 動物 : 貓 (We
體重 : 4.2 kg 就 診 日 期 : 2026/12/05
診斷 : 急性 膀胱 炎 ( 範例 )
藥品 : Amoxicillin 50mg
`;
  const doc = parseDocument(spaced);
  assert.equal(doc.medbag?.owner, "王小明");
  assert.equal(doc.medbag?.animal, "貓");
  assert.equal(doc.medbag?.weightKg, "4.2");
  assert.equal(doc.medbag?.visitDate, "2026/12/05");
  assert.match(doc.medbag?.clinic || "", /快樂動物醫院/);
  assert.doesNotMatch(doc.redactedText, /膀胱炎/);
  assert.doesNotMatch(doc.redactedText, /Amoxicillin/);
});

test("medicine bag keeps identity fields and hides diagnosis and drugs", () => {
  const doc = parseDocument(MEDBAG);
  assert.ok(doc.medbag);
  assert.equal(doc.medbag?.owner, "王小明");
  assert.equal(doc.medbag?.animal, "貓");
  assert.equal(doc.medbag?.petName, "We");
  assert.equal(doc.medbag?.weightKg, "4.2");
  assert.equal(doc.medbag?.visitDate, "2026/12/05");
  assert.match(doc.medbag?.clinic || "", /快樂動物醫院/);
  assert.equal(doc.medbag?.hidClinicalText, true);
  assert.doesNotMatch(doc.redactedText, /膀胱炎/);
  assert.doesNotMatch(doc.redactedText, /Amoxicillin/);
  assert.match(doc.redactedText, /王小明/);
});

test("IDEXX-style chemistry, CBC and urine", () => {
  const text = `
Catalyst Dx
GLU 95 mg/dL
BUN 22 mg/dL
CREA 1.4 mg/dL
ALT 88 U/L
K 7.8 mmol/L
Na 148 mmol/L
ProCyte Dx
WBC 12.4 K/µL
HCT 41 %
PLT 18 K/µL
SediVue Dx
USG 1.040
pH 6.5
KET large
`;
  const doc = parseDocument(text);
  const byCode = Object.fromEntries(doc.labs.map((lab) => [lab.code, lab]));
  assert.equal(byCode.GLU.value, 95);
  assert.equal(byCode.K.value, 7.8);
  assert.equal(byCode.K.critical, true);
  assert.equal(byCode.PLT.value, 18);
  assert.equal(byCode.PLT.critical, true);
  assert.equal(byCode.KET.critical, true);
  assert.equal(byCode.USG.value, 1.04);
  assert.equal(byCode.ALT.value, 88);
  assert.equal(byCode.ALT.critical, false);
  assert.equal(doc.medbag, null);
});

test("csv from a clinic export", () => {
  const csv = "Test,Result,Unit\nGLU,510,mg/dL\nCREA,1.1,mg/dL\n";
  const labs = parseCsvLabs(csv);
  const glu = labs.find((lab) => lab.code === "GLU");
  assert.ok(glu);
  assert.equal(glu?.critical, true);
});

test("vaccine booklet line becomes a record, not advice", () => {
  const doc = parseDocument("2026/01/15 狂犬病疫苗\n2026-03-01 心絲蟲預防");
  assert.equal(doc.records.length, 2);
  assert.equal(doc.records[0].kind, "vaccine");
  assert.equal(doc.records[0].date, "2026-01-15");
  assert.equal(doc.records[1].kind, "heartworm");
});
