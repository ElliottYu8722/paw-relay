import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLutToRgba,
  applyWindowLevelDrag,
  buildCssWindowLevelFilter,
  buildWindowLevelLut,
  computePinchZoom,
  DEFAULT_IMAGE_WL,
  DEFAULT_IMAGE_WW,
  describeWindowLevelState,
  DICOM_CT_BOUNDS,
  getPacsPresets,
  IMAGE_8BIT_BOUNDS,
  imageNormToViewport,
  measureCaliperSegment,
  viewportToImageNorm,
} from "./pacs.ts";

test("applyWindowLevelDrag follows medical PACS convention (left narrows WW -> higher contrast, right widens WW -> lower contrast)", () => {
  // Drag LEFT (dx < 0) -> WW shrinks (narrower width = higher contrast)
  const left = applyWindowLevelDrag({
    startCenter: DEFAULT_IMAGE_WL,
    startWidth: DEFAULT_IMAGE_WW,
    dx: -60,
    dy: 0,
    bounds: IMAGE_8BIT_BOUNDS,
  });
  assert.ok(left.windowWidth < DEFAULT_IMAGE_WW, "dragging left must narrow windowWidth");
  assert.equal(left.windowCenter, DEFAULT_IMAGE_WL);

  // Drag RIGHT (dx > 0) -> WW widens (wider width = lower contrast / more gray levels)
  const right = applyWindowLevelDrag({
    startCenter: DEFAULT_IMAGE_WL,
    startWidth: DEFAULT_IMAGE_WW,
    dx: 60,
    dy: 0,
    bounds: IMAGE_8BIT_BOUNDS,
  });
  assert.ok(right.windowWidth > DEFAULT_IMAGE_WW, "dragging right must widen windowWidth");
  assert.equal(right.windowCenter, DEFAULT_IMAGE_WL);

  // Drag UP (dy < 0) -> default mode lowers WL (brighter image); invertVertical raises WL (darker image)
  const upDefault = applyWindowLevelDrag({
    startCenter: DEFAULT_IMAGE_WL,
    startWidth: DEFAULT_IMAGE_WW,
    dx: 0,
    dy: -50,
    bounds: IMAGE_8BIT_BOUNDS,
  });
  assert.ok(upDefault.windowCenter < DEFAULT_IMAGE_WL, "dragging up lowers WL -> brighter");

  const upInverted = applyWindowLevelDrag({
    startCenter: DEFAULT_IMAGE_WL,
    startWidth: DEFAULT_IMAGE_WW,
    dx: 0,
    dy: -50,
    bounds: IMAGE_8BIT_BOUNDS,
    invertVertical: true,
  });
  assert.ok(upInverted.windowCenter > DEFAULT_IMAGE_WL, "inverted vertical drag up raises WL -> darker");
});

test("applyWindowLevelDrag respects min/max bounds for both 8-bit images and CT HU DICOM", () => {
  const extremeLeft = applyWindowLevelDrag({
    startCenter: 128,
    startWidth: 100,
    dx: -5000,
    dy: 5000,
    bounds: IMAGE_8BIT_BOUNDS,
  });
  assert.equal(extremeLeft.windowWidth, IMAGE_8BIT_BOUNDS.minWidth);
  assert.equal(extremeLeft.windowCenter, IMAGE_8BIT_BOUNDS.maxCenter);

  const ctRight = applyWindowLevelDrag({
    startCenter: 40,
    startWidth: 400,
    dx: 5000,
    dy: -5000,
    bounds: DICOM_CT_BOUNDS,
  });
  assert.equal(ctRight.windowWidth, DICOM_CT_BOUNDS.maxWidth);
  assert.equal(ctRight.windowCenter, DICOM_CT_BOUNDS.minCenter);
});

test("buildWindowLevelLut is exact identity at default WL/WW and increases contrast when WW narrows", () => {
  const identity = buildWindowLevelLut(DEFAULT_IMAGE_WL, DEFAULT_IMAGE_WW, false);
  for (let i = 0; i < 256; i += 1) {
    assert.equal(identity[i], i, `expected identity LUT at index ${i}`);
  }

  // Narrower WW = higher contrast (midtones spread further apart, extremes clip to 0 and 255)
  const highContrast = buildWindowLevelLut(128, 100, false);
  assert.equal(highContrast[50], 0);
  assert.equal(highContrast[200], 255);
  assert.ok(highContrast[150] - highContrast[100] > identity[150] - identity[100]);

  // Lower WL = brighter image (same gray pixel maps to brighter output)
  const brighter = buildWindowLevelLut(70, 255, false);
  assert.ok(brighter[100] > identity[100]);

  // Invert flips 0 <-> 255
  const inverted = buildWindowLevelLut(DEFAULT_IMAGE_WL, DEFAULT_IMAGE_WW, true);
  assert.equal(inverted[0], 255);
  assert.equal(inverted[255], 0);

  // applyLutToRgba preserves alpha
  const src = new Uint8ClampedArray([0, 128, 255, 200]);
  const out = applyLutToRgba(src, inverted);
  assert.deepEqual([...out], [255, 127, 0, 200]);
});

test("measureCaliperSegment reports real mm/cm with DICOM PixelSpacing and px without it", () => {
  const pxOnly = measureCaliperSegment({ x1: 0.1, y1: 0.2, x2: 0.6, y2: 0.2 }, 400, 300);
  assert.equal(pxOnly.px, 200);
  assert.equal(pxOnly.label, "200 px");

  const withMm = measureCaliperSegment(
    { x1: 0, y1: 0, x2: 0.5, y2: 0 },
    400,
    400,
    [0.25, 0.25]
  );
  assert.equal(withMm.mm, 50);
  assert.equal(withMm.label, "50.0 mm");

  const withCm = measureCaliperSegment(
    { x1: 0, y1: 0, x2: 1, y2: 0 },
    500,
    500,
    [0.3, 0.3]
  );
  assert.equal(withCm.label, "15.00 cm");
});

test("presets, pinch zoom, CSS fallback, and HUD state hints behave consistently", () => {
  const ctPresets = getPacsPresets({ modality: "CT", isCtHu: true });
  assert.ok(ctPresets.some((p) => p.id === "lung" && p.windowCenter === -600 && p.windowWidth === 1500));
  assert.ok(ctPresets.some((p) => p.id === "bone" && p.windowCenter === 400 && p.windowWidth === 1800));

  const xrayPresets = getPacsPresets({ modality: "X光" });
  assert.ok(xrayPresets.some((p) => p.id === "lung" && p.windowWidth < DEFAULT_IMAGE_WW));

  assert.equal(computePinchZoom({ startZoom: 1, startDistance: 100, currentDistance: 200 }), 2);
  assert.equal(computePinchZoom({ startZoom: 4, startDistance: 100, currentDistance: 300 }), 6);
  assert.equal(computePinchZoom({ startZoom: 1, startDistance: 100, currentDistance: 20 }), 0.5);

  const cssFilter = buildCssWindowLevelFilter(90, 128, true);
  assert.match(cssFilter, /brightness\(/);
  assert.match(cssFilter, /contrast\(/);
  assert.match(cssFilter, /invert\(1\)/);

  const state = describeWindowLevelState(80, 140);
  assert.equal(state.brightnessHint, "較亮");
  assert.equal(state.contrastHint, "高對比");
});

test("imageNormToViewport and viewportToImageNorm are exact inverses across rotation, flip, zoom, and pan", () => {
  const rotations = [0, 90, 180, 270];
  for (const rotationDeg of rotations) {
    for (const flipH of [false, true]) {
      for (const flipV of [false, true]) {
        const transform = {
          viewportWidth: 400,
          viewportHeight: 600,
          imageWidth: 480,
          imageHeight: 320,
          zoom: 2.2,
          panX: 35,
          panY: -28,
          rotationDeg,
          flipH,
          flipV,
        };
        const u = 0.28;
        const v = 0.73;
        const pt = imageNormToViewport(u, v, transform);
        const back = viewportToImageNorm(pt.x, pt.y, transform);
        assert.ok(Math.abs(back.u - u) < 1e-6, `u mismatch for rot=${rotationDeg} flipH=${flipH} flipV=${flipV}`);
        assert.ok(Math.abs(back.v - v) < 1e-6, `v mismatch for rot=${rotationDeg} flipH=${flipH} flipV=${flipV}`);
      }
    }
  }
});
