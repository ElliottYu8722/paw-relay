import dicomParser from "dicom-parser";
import type { ImagingDicomMeta, ImagingModality } from "../types/pet.ts";

export interface ParsedDicomStudy {
  meta: ImagingDicomMeta;
  mappedModality: ImagingModality;
  seriesDescription?: string;
  rows: number;
  columns: number;
  bitsAllocated: number;
  bitsStored: number;
  pixelRepresentation: number;
  samplesPerPixel: number;
  photometricInterpretation: string;
  numberOfFrames: number;
  fps: number;
  defaultWindowCenter: number;
  defaultWindowWidth: number;
  rescaleSlope: number;
  rescaleIntercept: number;
  renderable: boolean;
  isEncapsulatedJpeg: boolean;
  unsupportedReason?: string;
  /** Raw uncompressed pixel buffer (when renderable && !isEncapsulatedJpeg). */
  uncompressedPixels?: Uint8Array;
  /** Individual JPEG frame byte arrays (when isEncapsulatedJpeg). */
  encapsulatedFrames?: Uint8Array[];
}

const JPEG_BASELINE_SYNTAXES = new Set([
  "1.2.840.10008.1.2.4.50", // JPEG Baseline (Process 1)
  "1.2.840.10008.1.2.4.51", // JPEG Extended (Process 2 & 4)
]);

const UNCOMPRESSED_SYNTAXES = new Set([
  "",
  "1.2.840.10008.1.2", // Implicit VR Little Endian
  "1.2.840.10008.1.2.1", // Explicit VR Little Endian
]);

export function isDicomFile(
  file: { name?: string; type?: string },
  headerBytes?: Uint8Array
): boolean {
  const name = (file.name || "").toLowerCase();
  const type = (file.type || "").toLowerCase();
  if (name.endsWith(".dcm") || name.endsWith(".dicom") || type.includes("dicom")) {
    return true;
  }
  if (headerBytes && headerBytes.length >= 132) {
    return (
      headerBytes[128] === 0x44 &&
      headerBytes[129] === 0x49 &&
      headerBytes[130] === 0x43 &&
      headerBytes[131] === 0x4d
    );
  }
  return false;
}

export function mapDicomModality(code?: string): ImagingModality {
  const upper = (code || "").trim().toUpperCase();
  if (upper === "US" || upper === "IVUS") return "超音波";
  if (upper === "CT") return "CT";
  if (upper === "MR" || upper === "MRI") return "MRI";
  if (["CR", "DX", "XA", "RF", "MG", "PX", "IO", "RG"].includes(upper)) return "X光";
  if (["XC", "ES", "OP", "GM", "SM"].includes(upper)) return "外觀";
  return "超音波";
}

export function formatDicomDate(raw?: string): string | undefined {
  const clean = (raw || "").trim().replace(/[^0-9]/g, "");
  if (clean.length !== 8) return undefined;
  return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
}

function parseFirstNumber(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const first = raw.split("\\")[0]?.trim();
  const parsed = Number(first);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseDicomBuffer(buffer: ArrayBuffer): ParsedDicomStudy {
  const byteArray = new Uint8Array(buffer);
  const dataSet = dicomParser.parseDicom(byteArray);

  const modalityCode = (dataSet.string("x00080060") || "").trim().toUpperCase() || undefined;
  const studyDate = formatDicomDate(dataSet.string("x00080020"));
  const seriesDescription = (dataSet.string("x0008103e") || "").trim() || undefined;
  const transferSyntax = (dataSet.string("x00020010") || "").trim();

  const rows = dataSet.uint16("x00280010") || 0;
  const columns = dataSet.uint16("x00280011") || 0;
  const bitsAllocated = dataSet.uint16("x00280100") || 8;
  const bitsStored = dataSet.uint16("x00280101") || bitsAllocated;
  const pixelRepresentation = dataSet.uint16("x00280103") || 0;
  const samplesPerPixel = dataSet.uint16("x00280002") || 1;
  const photometricInterpretation = (dataSet.string("x00280004") || "MONOCHROME2").trim().toUpperCase();

  const numberOfFrames = Math.max(1, Math.round(parseFirstNumber(dataSet.string("x00280008"), 1)));
  const frameTimeMs = parseFirstNumber(dataSet.string("x00181063"), 0);
  const cineRate = parseFirstNumber(dataSet.string("x00180040"), 0);
  const fps =
    cineRate > 0
      ? Math.min(60, Math.max(1, Math.round(cineRate)))
      : frameTimeMs > 0
      ? Math.min(60, Math.max(1, Math.round(1000 / frameTimeMs)))
      : 15;

  const rescaleSlope = parseFirstNumber(dataSet.string("x00281053"), 1);
  const rescaleIntercept = parseFirstNumber(dataSet.string("x00281052"), 0);
  const maxPossible = (1 << Math.min(16, bitsStored)) - 1;
  const defaultWindowCenter = parseFirstNumber(dataSet.string("x00281050"), Math.round(maxPossible / 2));
  const defaultWindowWidth = Math.max(1, parseFirstNumber(dataSet.string("x00281051"), maxPossible));

  const pixelSpacingRaw = dataSet.string("x00280030") || dataSet.string("x00181164");
  let pixelSpacing: [number, number] | undefined;
  if (pixelSpacingRaw) {
    const parts = pixelSpacingRaw.split("\\").map((v) => Number(v.trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[0] > 0 && parts[1] > 0) {
      pixelSpacing = [parts[0], parts[1]];
    }
  }

  const meta: ImagingDicomMeta = {
    modalityCode,
    studyDate,
    rows: rows || undefined,
    columns: columns || undefined,
    numberOfFrames,
    fps,
    transferSyntax: transferSyntax || undefined,
    pixelSpacing,
  };

  const pixelElement = dataSet.elements.x7fe00010;
  if (!pixelElement) {
    return {
      meta,
      mappedModality: mapDicomModality(modalityCode),
      seriesDescription,
      rows,
      columns,
      bitsAllocated,
      bitsStored,
      pixelRepresentation,
      samplesPerPixel,
      photometricInterpretation,
      numberOfFrames,
      fps,
      defaultWindowCenter,
      defaultWindowWidth,
      rescaleSlope,
      rescaleIntercept,
      renderable: false,
      isEncapsulatedJpeg: false,
      unsupportedReason: "此 DICOM 檔未包含影像像素資料（PixelData）。",
    };
  }

  if (pixelElement.encapsulatedPixelData) {
    if (JPEG_BASELINE_SYNTAXES.has(transferSyntax)) {
      const frames: Uint8Array[] = [];
      try {
        const bot = dicomParser.createJPEGBasicOffsetTable(dataSet, pixelElement);
        for (let i = 0; i < numberOfFrames; i += 1) {
          const frameBytes = dicomParser.readEncapsulatedImageFrame(dataSet, pixelElement, i, bot);
          if (frameBytes && frameBytes.length > 0) frames.push(frameBytes);
        }
      } catch {
        // Fallback: single-fragment encapsulated frame
        try {
          const single = dicomParser.readEncapsulatedPixelDataFromFragments(
            dataSet,
            pixelElement,
            0,
            pixelElement.fragments?.length || 1
          );
          if (single && single.length > 0) frames.push(single);
        } catch {
          // ignore
        }
      }
      if (frames.length > 0) {
        return {
          meta: { ...meta, numberOfFrames: frames.length },
          mappedModality: mapDicomModality(modalityCode),
          seriesDescription,
          rows,
          columns,
          bitsAllocated,
          bitsStored,
          pixelRepresentation,
          samplesPerPixel,
          photometricInterpretation,
          numberOfFrames: frames.length,
          fps,
          defaultWindowCenter,
          defaultWindowWidth,
          rescaleSlope,
          rescaleIntercept,
          renderable: true,
          isEncapsulatedJpeg: true,
          encapsulatedFrames: frames,
        };
      }
    }

    return {
      meta,
      mappedModality: mapDicomModality(modalityCode),
      seriesDescription,
      rows,
      columns,
      bitsAllocated,
      bitsStored,
      pixelRepresentation,
      samplesPerPixel,
      photometricInterpretation,
      numberOfFrames,
      fps,
      defaultWindowCenter,
      defaultWindowWidth,
      rescaleSlope,
      rescaleIntercept,
      renderable: false,
      isEncapsulatedJpeg: false,
      unsupportedReason: `此 DICOM 採用特殊壓縮格式（${transferSyntax || "未知"}），已安全保存，可下載原檔由院內 PACS 開啟。`,
    };
  }

  if (!UNCOMPRESSED_SYNTAXES.has(transferSyntax)) {
    return {
      meta,
      mappedModality: mapDicomModality(modalityCode),
      seriesDescription,
      rows,
      columns,
      bitsAllocated,
      bitsStored,
      pixelRepresentation,
      samplesPerPixel,
      photometricInterpretation,
      numberOfFrames,
      fps,
      defaultWindowCenter,
      defaultWindowWidth,
      rescaleSlope,
      rescaleIntercept,
      renderable: false,
      isEncapsulatedJpeg: false,
      unsupportedReason: `此 DICOM 傳輸語法（${transferSyntax}）需由院內 PACS 開啟，已提供原檔下載。`,
    };
  }

  const uncompressedPixels = byteArray.subarray(
    pixelElement.dataOffset,
    pixelElement.dataOffset + pixelElement.length
  );

  return {
    meta,
    mappedModality: mapDicomModality(modalityCode),
    seriesDescription,
    rows,
    columns,
    bitsAllocated,
    bitsStored,
    pixelRepresentation,
    samplesPerPixel,
    photometricInterpretation,
    numberOfFrames,
    fps,
    defaultWindowCenter,
    defaultWindowWidth,
    rescaleSlope,
    rescaleIntercept,
    renderable: rows > 0 && columns > 0 && uncompressedPixels.length > 0,
    isEncapsulatedJpeg: false,
    uncompressedPixels,
  };
}

/** Render one uncompressed DICOM frame into an RGBA Uint8ClampedArray for HTML5 Canvas. */
export function renderDicomFrameToRgba(
  study: ParsedDicomStudy,
  frameIndex: number,
  options?: { windowCenter?: number; windowWidth?: number; invert?: boolean }
): Uint8ClampedArray {
  const { rows, columns, samplesPerPixel, bitsAllocated, pixelRepresentation, photometricInterpretation } =
    study;
  const pixelCount = rows * columns;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  if (!study.uncompressedPixels || pixelCount === 0) return rgba;

  const bytesPerSample = bitsAllocated > 8 ? 2 : 1;
  const frameByteSize = pixelCount * samplesPerPixel * bytesPerSample;
  const safeFrame = Math.min(Math.max(0, frameIndex), Math.max(0, study.numberOfFrames - 1));
  const frameOffset = safeFrame * frameByteSize;
  const pixels = study.uncompressedPixels;
  if (frameOffset + frameByteSize > pixels.length) return rgba;

  const invert = Boolean(options?.invert);
  const isMono1 = photometricInterpretation === "MONOCHROME1";

  // 8-bit Color (RGB / YBR_FULL)
  if (samplesPerPixel >= 3 && bytesPerSample === 1) {
    const isYbr = photometricInterpretation.startsWith("YBR");
    for (let i = 0; i < pixelCount; i += 1) {
      const s = frameOffset + i * samplesPerPixel;
      let r = pixels[s];
      let g = pixels[s + 1];
      let b = pixels[s + 2];
      if (isYbr) {
        const y = r;
        const cb = g - 128;
        const cr = b - 128;
        r = Math.min(255, Math.max(0, Math.round(y + 1.402 * cr)));
        g = Math.min(255, Math.max(0, Math.round(y - 0.344136 * cb - 0.714136 * cr)));
        b = Math.min(255, Math.max(0, Math.round(y + 1.772 * cb)));
      }
      if (invert) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }
      const d = i * 4;
      rgba[d] = r;
      rgba[d + 1] = g;
      rgba[d + 2] = b;
      rgba[d + 3] = 255;
    }
    return rgba;
  }

  // Grayscale (8-bit or 16-bit) with Window/Level
  const wc = options?.windowCenter ?? study.defaultWindowCenter;
  const ww = Math.max(1, options?.windowWidth ?? study.defaultWindowWidth);
  const low = wc - ww / 2;
  const view = new DataView(pixels.buffer, pixels.byteOffset + frameOffset, frameByteSize);

  for (let i = 0; i < pixelCount; i += 1) {
    let rawVal: number;
    if (bytesPerSample === 2) {
      rawVal = pixelRepresentation === 1 ? view.getInt16(i * 2, true) : view.getUint16(i * 2, true);
    } else {
      rawVal = pixelRepresentation === 1 ? view.getInt8(i) : view.getUint8(i);
    }
    const hu = rawVal * study.rescaleSlope + study.rescaleIntercept;
    let norm = Math.round(((hu - low) / ww) * 255);
    if (norm < 0) norm = 0;
    if (norm > 255) norm = 255;
    if (isMono1 !== invert) norm = 255 - norm;
    const d = i * 4;
    rgba[d] = norm;
    rgba[d + 1] = norm;
    rgba[d + 2] = norm;
    rgba[d + 3] = 255;
  }
  return rgba;
}
