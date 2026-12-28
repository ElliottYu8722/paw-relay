import type { ImagingModality } from "../types/pet.ts";

export type PacsToolMode = "wl" | "pan" | "ruler";

export interface PacsWindowBounds {
  minCenter: number;
  maxCenter: number;
  minWidth: number;
  maxWidth: number;
}

export interface PacsPreset {
  id: string;
  label: string;
  shortDesc: string;
  windowCenter: number;
  windowWidth: number;
  invert?: boolean;
}

export interface PacsRulerSegment {
  id: string;
  /** Normalized image coordinates in [0, 1] relative to unrotated source image */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const DEFAULT_IMAGE_WL = 127.5;
export const DEFAULT_IMAGE_WW = 255;

export const IMAGE_8BIT_BOUNDS: PacsWindowBounds = {
  minCenter: -128,
  maxCenter: 384,
  minWidth: 8,
  maxWidth: 768,
};

export const DICOM_CT_BOUNDS: PacsWindowBounds = {
  minCenter: -1200,
  maxCenter: 3000,
  minWidth: 1,
  maxWidth: 4096,
};

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

/**
 * Compute PACS Window Level (WL, brightness baseline) and Window Width (WW, contrast)
 * from a pointer/touch drag delta (dx, dy) in CSS pixels.
 *
 * Hospital DICOM / PACS convention:
 * - Horizontal drag (dx) controls Window Width (WW / Contrast):
 *     * Drag LEFT  (dx < 0) -> WW narrows -> HIGHER contrast (sharper black/white separation)
 *     * Drag RIGHT (dx > 0) -> WW widens  -> LOWER contrast  (more gray levels, softer contrast)
 * - Vertical drag (dy) controls Window Level (WL / Brightness baseline):
 *     * Default (invertVertical = false, Horos/OsiriX/OHIF):
 *         Drag UP   (dy < 0) -> WL decreases -> image gets BRIGHTER
 *         Drag DOWN (dy > 0) -> WL increases -> image gets DARKER
 *     * RadiAnt-inverted mode (invertVertical = true):
 *         Drag UP   (dy < 0) -> WL increases -> image gets DARKER
 *         Drag DOWN (dy > 0) -> WL decreases -> image gets BRIGHTER
 */
export function applyWindowLevelDrag(input: {
  startCenter: number;
  startWidth: number;
  dx: number;
  dy: number;
  bounds: PacsWindowBounds;
  /** Sensitivity scale factor in value-units per CSS px (auto-derived if omitted) */
  sensitivityWidth?: number;
  sensitivityLevel?: number;
  invertVertical?: boolean;
}): { windowCenter: number; windowWidth: number } {
  const { startCenter, startWidth, dx, dy, bounds, invertVertical = false } = input;
  const span = Math.max(255, bounds.maxWidth - bounds.minWidth);
  // Roughly 1 full drag across ~320px phone viewport sweeps a substantial useful range
  const autoSensW = Math.max(0.8, Math.min(8, Math.max(startWidth * 0.006, span / 520)));
  const autoSensL = Math.max(0.6, Math.min(6, Math.max(startWidth * 0.0045, span / 680)));

  const sensW = input.sensitivityWidth ?? autoSensW;
  const sensL = input.sensitivityLevel ?? autoSensL;

  const verticalSign = invertVertical ? -1 : 1;
  const nextWidth = clamp(startWidth + dx * sensW, bounds.minWidth, bounds.maxWidth);
  const nextCenter = clamp(startCenter + dy * sensL * verticalSign, bounds.minCenter, bounds.maxCenter);

  return {
    windowCenter: Math.round(nextCenter * 10) / 10,
    windowWidth: Math.round(nextWidth * 10) / 10,
  };
}

/**
 * Build an exact 256-entry DICOM linear Window/Level Look-Up Table for 8-bit images.
 * At default (windowCenter = 127.5, windowWidth = 255, invert = false), lut[v] === v.
 */
export function buildWindowLevelLut(
  windowCenter: number,
  windowWidth: number,
  invert = false
): Uint8Array {
  const lut = new Uint8Array(256);
  const ww = Math.max(1, windowWidth);
  const low = windowCenter - ww / 2;
  for (let v = 0; v < 256; v += 1) {
    let norm = Math.round(((v - low) / ww) * 255);
    if (norm < 0) norm = 0;
    else if (norm > 255) norm = 255;
    lut[v] = invert ? 255 - norm : norm;
  }
  return lut;
}

/** Apply a 256-entry LUT to an RGBA buffer (preserving alpha). */
export function applyLutToRgba(
  source: Uint8ClampedArray,
  lut: Uint8Array,
  target?: Uint8ClampedArray
): Uint8ClampedArray {
  const out = target && target.length === source.length ? target : new Uint8ClampedArray(source.length);
  for (let i = 0; i < source.length; i += 4) {
    out[i] = lut[source[i]];
    out[i + 1] = lut[source[i + 1]];
    out[i + 2] = lut[source[i + 2]];
    out[i + 3] = source[i + 3];
  }
  return out;
}

/**
 * Fallback CSS filter string approximating Window/Level when direct Canvas pixel readback
 * is unavailable (e.g., cross-origin external image).
 */
export function buildCssWindowLevelFilter(
  windowCenter: number,
  windowWidth: number,
  invert = false
): string {
  const contrast = clamp(255 / Math.max(8, windowWidth), 0.25, 6);
  // Lower WL -> brighter; higher WL -> darker
  const brightness = clamp(1 + (DEFAULT_IMAGE_WL - windowCenter) / 160, 0.2, 3.2);
  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
  ];
  if (invert) parts.push("invert(1)");
  return parts.join(" ");
}

/** Clinical PACS Window/Level presets tailored for HU CT DICOM vs 8-bit radiographs/images. */
export function getPacsPresets(options: {
  modality?: ImagingModality | string;
  isCtHu?: boolean;
  defaultCenter?: number;
  defaultWidth?: number;
}): PacsPreset[] {
  const defCenter = options.defaultCenter ?? DEFAULT_IMAGE_WL;
  const defWidth = options.defaultWidth ?? DEFAULT_IMAGE_WW;

  if (options.isCtHu) {
    return [
      { id: "default", label: "預設窗", shortDesc: "DICOM 原檔預設", windowCenter: defCenter, windowWidth: defWidth },
      { id: "lung", label: "肺窗", shortDesc: "WL -600 / WW 1500", windowCenter: -600, windowWidth: 1500 },
      { id: "soft", label: "軟組織", shortDesc: "WL 40 / WW 400", windowCenter: 40, windowWidth: 400 },
      { id: "bone", label: "骨窗", shortDesc: "WL 400 / WW 1800", windowCenter: 400, windowWidth: 1800 },
      { id: "brain", label: "腦窗", shortDesc: "WL 40 / WW 80", windowCenter: 40, windowWidth: 80 },
    ];
  }

  const mod = (options.modality || "").toUpperCase();
  if (mod === "外觀") {
    return [
      { id: "default", label: "原圖", shortDesc: "自然色調", windowCenter: defCenter, windowWidth: defWidth },
      { id: "bright", label: "提亮細節", shortDesc: "暗處傷口／耳道", windowCenter: 96, windowWidth: 220 },
      { id: "contrast", label: "強化對比", shortDesc: "突顯邊界／紅腫", windowCenter: 128, windowWidth: 175 },
      { id: "soft", label: "柔和灰階", shortDesc: "降低過曝反光", windowCenter: 146, windowWidth: 310 },
    ];
  }

  return [
    { id: "default", label: "原圖", shortDesc: "預設窗寬窗位", windowCenter: defCenter, windowWidth: defWidth },
    { id: "lung", label: "肺／氣管", shortDesc: "高反差檢視肺紋", windowCenter: 108, windowWidth: 145 },
    { id: "soft", label: "軟組織", shortDesc: "均衡心影與臟器", windowCenter: 128, windowWidth: 215 },
    { id: "bone", label: "骨骼細節", shortDesc: "寬灰階看骨質", windowCenter: 152, windowWidth: 325 },
    { id: "shadow", label: "暗部提亮", shortDesc: "檢視深層暗區", windowCenter: 86, windowWidth: 195 },
  ];
}

/** Measure a normalized caliper segment into real mm/cm (if PixelSpacing is known) or pixels. */
export function measureCaliperSegment(
  segment: Pick<PacsRulerSegment, "x1" | "y1" | "x2" | "y2">,
  imageWidth: number,
  imageHeight: number,
  pixelSpacing?: [number, number]
): { px: number; mm?: number; label: string } {
  const dxPx = (segment.x2 - segment.x1) * Math.max(1, imageWidth);
  const dyPx = (segment.y2 - segment.y1) * Math.max(1, imageHeight);
  const px = Math.hypot(dxPx, dyPx);

  if (pixelSpacing && pixelSpacing[0] > 0 && pixelSpacing[1] > 0) {
    const [rowMm, colMm] = pixelSpacing;
    const mm = Math.hypot(dxPx * colMm, dyPx * rowMm);
    const label = mm >= 100 ? `${(mm / 10).toFixed(2)} cm` : `${mm.toFixed(1)} mm`;
    return { px, mm, label };
  }

  return {
    px,
    label: `${Math.round(px)} px`,
  };
}

/** Compute next zoom scale & pan offset for a 2-finger pinch gesture. */
export function computePinchZoom(input: {
  startZoom: number;
  startDistance: number;
  currentDistance: number;
  minZoom?: number;
  maxZoom?: number;
}): number {
  const { startZoom, startDistance, currentDistance, minZoom = 0.5, maxZoom = 6 } = input;
  if (startDistance <= 4) return clamp(startZoom, minZoom, maxZoom);
  const ratio = currentDistance / startDistance;
  return Math.round(clamp(startZoom * ratio, minZoom, maxZoom) * 100) / 100;
}

/** Derive human-friendly contrast/brightness feeling labels for the drag HUD. */
export function describeWindowLevelState(
  windowCenter: number,
  windowWidth: number,
  defaultCenter = DEFAULT_IMAGE_WL,
  defaultWidth = DEFAULT_IMAGE_WW
): { brightnessHint: string; contrastHint: string } {
  const dc = windowCenter - defaultCenter;
  const dw = windowWidth - defaultWidth;
  const tolC = Math.max(8, defaultWidth * 0.04);
  const tolW = Math.max(10, defaultWidth * 0.05);

  const brightnessHint =
    dc < -tolC ? "較亮" : dc > tolC ? "較暗" : "標準亮度";
  const contrastHint =
    dw < -tolW ? "高對比" : dw > tolW ? "寬灰階" : "標準對比";
  return { brightnessHint, contrastHint };
}

export interface PacsViewTransform {
  viewportWidth: number;
  viewportHeight: number;
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  panX: number;
  panY: number;
  rotationDeg: number; // 0 | 90 | 180 | 270
  flipH: boolean;
  flipV: boolean;
}

/** Compute the base aspect-fitted dimensions of an image inside the viewport at zoom = 1. */
export function computeFittedMediaBox(
  viewportWidth: number,
  viewportHeight: number,
  imageWidth: number,
  imageHeight: number
): { width: number; height: number } {
  const vw = Math.max(1, viewportWidth);
  const vh = Math.max(1, viewportHeight);
  const iw = Math.max(1, imageWidth);
  const ih = Math.max(1, imageHeight);
  const scale = Math.min(vw / iw, vh / ih);
  return { width: iw * scale, height: ih * scale };
}

/** Convert normalized image coordinates (u, v in [0, 1]) to viewport CSS coordinates (x, y). */
export function imageNormToViewport(
  u: number,
  v: number,
  t: PacsViewTransform
): { x: number; y: number } {
  const base = computeFittedMediaBox(t.viewportWidth, t.viewportHeight, t.imageWidth, t.imageHeight);
  const lx = (u - 0.5) * base.width;
  const ly = (v - 0.5) * base.height;
  const fx = t.flipH ? -lx : lx;
  const fy = t.flipV ? -ly : ly;
  const rad = (t.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = fx * cos - fy * sin;
  const ry = fx * sin + fy * cos;
  return {
    x: t.viewportWidth / 2 + rx * t.zoom + t.panX,
    y: t.viewportHeight / 2 + ry * t.zoom + t.panY,
  };
}

/** Inverse transform: convert viewport CSS coordinates (x, y) to normalized image coordinates (u, v in [0, 1]). */
export function viewportToImageNorm(
  x: number,
  y: number,
  t: PacsViewTransform
): { u: number; v: number } {
  const base = computeFittedMediaBox(t.viewportWidth, t.viewportHeight, t.imageWidth, t.imageHeight);
  const safeZoom = Math.max(0.01, t.zoom);
  const rx = (x - t.viewportWidth / 2 - t.panX) / safeZoom;
  const ry = (y - t.viewportHeight / 2 - t.panY) / safeZoom;
  const rad = (t.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const fx = rx * cos + ry * sin;
  const fy = -rx * sin + ry * cos;
  const lx = t.flipH ? -fx : fx;
  const ly = t.flipV ? -fy : fy;
  return {
    u: clamp(lx / base.width + 0.5, 0, 1),
    v: clamp(ly / base.height + 0.5, 0, 1),
  };
}
