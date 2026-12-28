import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDicomDate,
  isDicomFile,
  mapDicomModality,
  parseDicomBuffer,
  renderDicomFrameToRgba,
} from "./dicom.ts";

/** Build a minimal valid Explicit VR Little Endian Part-10 DICOM buffer for testing. */
function buildSyntheticDicom(options: {
  modality: string;
  studyDate: string;
  rows: number;
  cols: number;
  frames: number;
  pixels: number[];
}): ArrayBuffer {
  const chunks: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i += 1) chunks.push(s.charCodeAt(i));
  };
  const pushU16 = (n: number) => chunks.push(n & 0xff, (n >> 8) & 0xff);
  const pushU32 = (n: number) =>
    chunks.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff);

  const pushTagStr = (group: number, elem: number, vr: string, val: string) => {
    const padded = val.length % 2 === 1 ? `${val} ` : val;
    pushU16(group);
    pushU16(elem);
    pushStr(vr);
    pushU16(padded.length);
    pushStr(padded);
  };
  const pushTagU16 = (group: number, elem: number, val: number) => {
    pushU16(group);
    pushU16(elem);
    pushStr("US");
    pushU16(2);
    pushU16(val);
  };

  // 128-byte preamble + "DICM"
  for (let i = 0; i < 128; i += 1) chunks.push(0);
  pushStr("DICM");

  // File Meta Information: Transfer Syntax UID = Explicit VR Little Endian (1.2.840.10008.1.2.1)
  const ts = "1.2.840.10008.1.2.1\0";
  pushU16(0x0002);
  pushU16(0x0010);
  pushStr("UI");
  pushU16(ts.length);
  pushStr(ts);

  // Study Date & Modality
  pushTagStr(0x0008, 0x0020, "DA", options.studyDate);
  pushTagStr(0x0008, 0x0060, "CS", options.modality);

  // Image Pixel Module
  pushTagU16(0x0028, 0x0002, 1); // SamplesPerPixel
  pushTagStr(0x0028, 0x0004, "CS", "MONOCHROME2");
  pushTagStr(0x0028, 0x0008, "IS", String(options.frames));
  pushTagU16(0x0028, 0x0010, options.rows);
  pushTagU16(0x0028, 0x0011, options.cols);
  pushTagStr(0x0028, 0x0030, "DS", "0.25\\0.25");
  pushTagU16(0x0028, 0x0100, 8); // BitsAllocated
  pushTagU16(0x0028, 0x0101, 8); // BitsStored
  pushTagU16(0x0028, 0x0102, 7); // HighBit
  pushTagU16(0x0028, 0x0103, 0); // PixelRepresentation (unsigned)

  // PixelData (7FE0,0010) OB with 32-bit length
  pushU16(0x7fe0);
  pushU16(0x0010);
  pushStr("OB");
  pushU16(0);
  const pixelBytes = options.pixels.length % 2 === 1 ? [...options.pixels, 0] : options.pixels;
  pushU32(pixelBytes.length);
  for (const b of pixelBytes) chunks.push(b & 0xff);

  return new Uint8Array(chunks).buffer;
}

test("isDicomFile detects extension, MIME type, and DICM magic header", () => {
  assert.equal(isDicomFile({ name: "echo.dcm", type: "" }), true);
  assert.equal(isDicomFile({ name: "scan", type: "application/dicom" }), true);
  assert.equal(isDicomFile({ name: "photo.jpg", type: "image/jpeg" }), false);
  const magic = new Uint8Array(132);
  magic[128] = 0x44;
  magic[129] = 0x49;
  magic[130] = 0x43;
  magic[131] = 0x4d;
  assert.equal(isDicomFile({ name: "IM00001", type: "" }, magic), true);
});

test("mapDicomModality and formatDicomDate normalize standard DICOM values", () => {
  assert.equal(mapDicomModality("US"), "超音波");
  assert.equal(mapDicomModality("DX"), "X光");
  assert.equal(mapDicomModality("CT"), "CT");
  assert.equal(mapDicomModality("MR"), "MRI");
  assert.equal(formatDicomDate("20261220"), "2026-12-20");
  assert.equal(formatDicomDate("invalid"), undefined);
});

test("parseDicomBuffer parses multi-frame ultrasound DICOM and renders frames", () => {
  const buf = buildSyntheticDicom({
    modality: "US",
    studyDate: "20261220",
    rows: 2,
    cols: 2,
    frames: 2,
    pixels: [
      0, 128, 255, 64, // Frame 0
      255, 255, 0, 0, // Frame 1
    ],
  });
  const study = parseDicomBuffer(buf);
  assert.equal(study.renderable, true);
  assert.equal(study.mappedModality, "超音波");
  assert.equal(study.meta.studyDate, "2026-12-20");
  assert.equal(study.numberOfFrames, 2);
  assert.equal(study.rows, 2);
  assert.equal(study.columns, 2);
  assert.deepEqual(study.meta.pixelSpacing, [0.25, 0.25]);

  const frame0 = renderDicomFrameToRgba(study, 0);
  assert.equal(frame0.length, 16);
  assert.equal(frame0[0], 0);
  assert.equal(frame0[8], 255);
  assert.equal(frame0[3], 255);

  const frame1Inv = renderDicomFrameToRgba(study, 1, { invert: true });
  assert.equal(frame1Inv[0], 0); // 255 inverted -> 0
  assert.equal(frame1Inv[8], 255); // 0 inverted -> 255
});
