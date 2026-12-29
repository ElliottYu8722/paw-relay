"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Contrast,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hand,
  RotateCcw,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  SunMedium,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  applyWindowLevelDrag,
  clamp,
  computeFittedMediaBox,
  computePinchZoom,
  describeWindowLevelState,
  getPacsPresets,
  imageNormToViewport,
  measureCaliperSegment,
  viewportToImageNorm,
  type PacsRulerSegment,
  type PacsToolMode,
  type PacsViewTransform,
  type PacsWindowBounds,
} from "@/lib/pacs";
import type { ImagingModality } from "@/types/pet";

export interface PacsViewportProps {
  /** Intrinsic media width in pixels (used for aspect fit & ruler measurements). */
  mediaWidth: number;
  /** Intrinsic media height in pixels. */
  mediaHeight: number;
  /** Current Window Level (WL / Center). */
  windowCenter: number;
  /** Current Window Width (WW). */
  windowWidth: number;
  /** Default WL for Reset & HUD comparison. */
  defaultWindowCenter: number;
  /** Default WW for Reset & HUD comparison. */
  defaultWindowWidth: number;
  bounds: PacsWindowBounds;
  invert: boolean;
  onWindowLevelChange: (nextCenter: number, nextWidth: number) => void;
  onInvertToggle: () => void;
  onResetAll?: () => void;
  modality?: ImagingModality | string;
  isCtHu?: boolean;
  pixelSpacing?: [number, number];
  /** Top-left HUD badge tags (e.g. "DICOM", "Cine 3/24", "DX 1024×768"). */
  hudBadges?: string[];
  /** Fill parent flex container (true inside fullscreen dark-room modal). */
  fillHeight?: boolean;
  /** Optional extra footer controls (e.g. Cine-Loop player / download .dcm). */
  extraFooter?: React.ReactNode;
  /** Optional clinical annotation bar toggleable in footer. */
  annotation?: string;
  /** Whether Window/Level adjustment is enabled (true for radiographs/DICOM/images). */
  wlEnabled?: boolean;
  /** The rendered canvas or image element (styled to fill its fitted box). */
  children: React.ReactNode;
}

export function PacsViewport({
  mediaWidth,
  mediaHeight,
  windowCenter,
  windowWidth,
  defaultWindowCenter,
  defaultWindowWidth,
  bounds,
  invert,
  onWindowLevelChange,
  onInvertToggle,
  onResetAll,
  modality,
  isCtHu = false,
  pixelSpacing,
  hudBadges = [],
  fillHeight = false,
  extraFooter,
  annotation,
  wlEnabled = true,
  children,
}: PacsViewportProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 400, height: 340 });

  const [tool, setTool] = useState<PacsToolMode>(wlEnabled ? "wl" : "pan");
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [showSliders, setShowSliders] = useState(false);
  const [invertVerticalDrag, setInvertVerticalDrag] = useState(false);

  const [rulers, setRulers] = useState<PacsRulerSegment[]>([]);
  const [draftRuler, setDraftRuler] = useState<PacsRulerSegment | null>(null);

  const [isDraggingWl, setIsDraggingWl] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Track active pointers for smooth 1-finger drag + 2-finger pinch-to-zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    kind: "none" | "wl" | "pan" | "ruler" | "pinch";
    startedAt: number;
    startX: number;
    startY: number;
    startCenter: number;
    startWidth: number;
    startPanX: number;
    startPanY: number;
    startZoom: number;
    pinchDist: number;
    pinchMidX: number;
    pinchMidY: number;
    ignoreSingleUntilAllUp: boolean;
  }>({
    kind: "none",
    startedAt: 0,
    startX: 0,
    startY: 0,
    startCenter: defaultWindowCenter,
    startWidth: defaultWindowWidth,
    startPanX: 0,
    startPanY: 0,
    startZoom: 1,
    pinchDist: 0,
    pinchMidX: 0,
    pinchMidY: 0,
    ignoreSingleUntilAllUp: false,
  });
  const lastTapRef = useRef<number>(0);

  // Measure viewport dimensions reliably (clientWidth/clientHeight stay accurate even under CSS zoom)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStageSize({ width: w, height: h });
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const presets = useMemo(
    () =>
      getPacsPresets({
        modality,
        isCtHu,
        defaultCenter: defaultWindowCenter,
        defaultWidth: defaultWindowWidth,
      }),
    [modality, isCtHu, defaultWindowCenter, defaultWindowWidth]
  );

  const safeMediaW = Math.max(1, mediaWidth || 480);
  const safeMediaH = Math.max(1, mediaHeight || 320);

  const fitted = useMemo(
    () => computeFittedMediaBox(stageSize.width, stageSize.height, safeMediaW, safeMediaH),
    [stageSize.width, stageSize.height, safeMediaW, safeMediaH]
  );

  const viewTransform: PacsViewTransform = useMemo(
    () => ({
      viewportWidth: stageSize.width,
      viewportHeight: stageSize.height,
      imageWidth: safeMediaW,
      imageHeight: safeMediaH,
      zoom,
      panX,
      panY,
      rotationDeg,
      flipH,
      flipV,
    }),
    [stageSize.width, stageSize.height, safeMediaW, safeMediaH, zoom, panX, panY, rotationDeg, flipH, flipV]
  );

  const wlHints = useMemo(
    () => describeWindowLevelState(windowCenter, windowWidth, defaultWindowCenter, defaultWindowWidth),
    [windowCenter, windowWidth, defaultWindowCenter, defaultWindowWidth]
  );

  const isModified =
    Math.abs(windowCenter - defaultWindowCenter) > 0.5 ||
    Math.abs(windowWidth - defaultWindowWidth) > 0.5 ||
    invert ||
    zoom !== 1 ||
    panX !== 0 ||
    panY !== 0 ||
    rotationDeg !== 0 ||
    flipH ||
    flipV ||
    rulers.length > 0;

  const handleReset = useCallback(() => {
    onWindowLevelChange(defaultWindowCenter, defaultWindowWidth);
    if (invert) onInvertToggle();
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setRotationDeg(0);
    setFlipH(false);
    setFlipV(false);
    setRulers([]);
    setDraftRuler(null);
    onResetAll?.();
  }, [defaultWindowCenter, defaultWindowWidth, invert, onInvertToggle, onResetAll, onWindowLevelChange]);

  const toLocalStagePoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      // Right-click drag on desktop can pan cleanly without context menu
      e.preventDefault();
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }

    const pt = toLocalStagePoint(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
    setHasInteracted(true);

    const g = gestureRef.current;

    if (pointersRef.current.size === 2) {
      // Transition to 2-finger pinch zoom & pan in ANY tool mode
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      // If 2nd finger landed right after 1st finger, revert accidental micro W/L shift
      if (g.kind === "wl" && Date.now() - g.startedAt < 180) {
        onWindowLevelChange(g.startCenter, g.startWidth);
      }
      setDraftRuler(null);
      setIsDraggingWl(false);

      g.kind = "pinch";
      g.pinchDist = dist;
      g.pinchMidX = midX;
      g.pinchMidY = midY;
      g.startZoom = zoom;
      g.startPanX = panX;
      g.startPanY = panY;
      g.ignoreSingleUntilAllUp = true;
      return;
    }

    if (pointersRef.current.size === 1) {
      g.ignoreSingleUntilAllUp = false;
      g.startedAt = Date.now();
      g.startX = pt.x;
      g.startY = pt.y;
      g.startCenter = windowCenter;
      g.startWidth = windowWidth;
      g.startPanX = panX;
      g.startPanY = panY;
      g.startZoom = zoom;

      // Desktop right-click or middle-click always pans cleanly
      const effectiveTool: PacsToolMode =
        e.button === 1 || e.button === 2 || e.shiftKey
          ? "pan"
          : !wlEnabled && tool === "wl"
          ? "pan"
          : tool;

      if (effectiveTool === "wl") {
        g.kind = "wl";
        setIsDraggingWl(true);
      } else if (effectiveTool === "pan") {
        g.kind = "pan";
      } else if (effectiveTool === "ruler") {
        g.kind = "ruler";
        const norm = viewportToImageNorm(pt.x, pt.y, viewTransform);
        setDraftRuler({
          id: `cal-${Date.now()}`,
          x1: norm.u,
          y1: norm.v,
          x2: norm.u,
          y2: norm.v,
        });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const pt = toLocalStagePoint(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);

    const g = gestureRef.current;

    if (pointersRef.current.size >= 2 && g.kind === "pinch") {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const nextZoom = computePinchZoom({
        startZoom: g.startZoom,
        startDistance: g.pinchDist,
        currentDistance: dist,
      });
      setZoom(nextZoom);
      setPanX(g.startPanX + (midX - g.pinchMidX));
      setPanY(g.startPanY + (midY - g.pinchMidY));
      return;
    }

    if (pointersRef.current.size === 1 && !g.ignoreSingleUntilAllUp) {
      const dx = pt.x - g.startX;
      const dy = pt.y - g.startY;

      if (g.kind === "wl") {
        const next = applyWindowLevelDrag({
          startCenter: g.startCenter,
          startWidth: g.startWidth,
          dx,
          dy,
          bounds,
          invertVertical: invertVerticalDrag,
        });
        onWindowLevelChange(next.windowCenter, next.windowWidth);
      } else if (g.kind === "pan") {
        setPanX(g.startPanX + dx);
        setPanY(g.startPanY + dy);
      } else if (g.kind === "ruler") {
        const norm = viewportToImageNorm(pt.x, pt.y, viewTransform);
        setDraftRuler((prev) => (prev ? { ...prev, x2: norm.u, y2: norm.v } : null));
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const prevPt = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const g = gestureRef.current;

    // Detect clean double-tap (for non-ruler modes) to quick-toggle 1x <-> 2x zoom
    if (
      pointersRef.current.size === 0 &&
      !g.ignoreSingleUntilAllUp &&
      tool !== "ruler" &&
      prevPt &&
      Math.hypot(prevPt.x - g.startX, prevPt.y - g.startY) < 8 &&
      Date.now() - g.startedAt < 260
    ) {
      const now = Date.now();
      if (now - lastTapRef.current < 300) {
        setZoom((z) => {
          if (z > 1.15) {
            setPanX(0);
            setPanY(0);
            return 1;
          }
          return 2;
        });
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }

    if (g.kind === "ruler") {
      setDraftRuler((curr) => {
        if (curr) {
          const m = measureCaliperSegment(curr, safeMediaW, safeMediaH, pixelSpacing);
          if (m.px >= 6) {
            setRulers((prev) => [...prev, curr]);
          }
        }
        return null;
      });
    }

    if (pointersRef.current.size === 0) {
      g.kind = "none";
      g.ignoreSingleUntilAllUp = false;
      setIsDraggingWl(false);
    } else if (pointersRef.current.size === 1) {
      g.kind = "none";
      setIsDraggingWl(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => {
      const next = Math.round(clamp(z * factor, 0.5, 6) * 100) / 100;
      if (next <= 1.02 && next >= 0.98) {
        setPanX(0);
        setPanY(0);
        return 1;
      }
      return next;
    });
  };

  const allRulers = useMemo(
    () => (draftRuler ? [...rulers, draftRuler] : rulers),
    [rulers, draftRuler]
  );

  const cursorClass =
    tool === "wl"
      ? "cursor-ns-resize"
      : tool === "pan"
      ? "cursor-grab active:cursor-grabbing"
      : "cursor-crosshair";

  return (
    <div
      className={`flex flex-col bg-black text-zinc-100 select-none ${
        fillHeight ? "h-full min-h-0" : "rounded-2xl overflow-hidden border border-zinc-800"
      }`}
    >
      {/* Interactive Dark-Room Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative w-full overflow-hidden bg-black flex items-center justify-center touch-none ${cursorClass} ${
          fillHeight ? "flex-1 min-h-0" : "h-[52vh] min-h-[300px] max-h-[540px]"
        }`}
      >
        {/* Transformed Media Container */}
        <div
          style={{
            width: `${fitted.width}px`,
            height: `${fitted.height}px`,
            transform: `translate3d(${panX}px, ${panY}px, 0) scale(${zoom}) rotate(${rotationDeg}deg) scaleX(${
              flipH ? -1 : 1
            }) scaleY(${flipV ? -1 : 1})`,
            transformOrigin: "center center",
          }}
          className="relative shrink-0 flex items-center justify-center will-change-transform pointer-events-none"
        >
          {children}
        </div>

        {/* Viewport-Space Caliper / Ruler SVG Overlay (always upright, crisp text) */}
        {allRulers.length > 0 && (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            width={stageSize.width}
            height={stageSize.height}
          >
            {allRulers.map((seg, idx) => {
              const p1 = imageNormToViewport(seg.x1, seg.y1, viewTransform);
              const p2 = imageNormToViewport(seg.x2, seg.y2, viewTransform);
              const measured = measureCaliperSegment(seg, safeMediaW, safeMediaH, pixelSpacing);
              const midX = (p1.x + p2.x) / 2;
              const midY = (p1.y + p2.y) / 2;
              const isDraft = draftRuler?.id === seg.id;
              const stroke = isDraft ? "#38bdf8" : "#facc15";
              const tag = `L${idx + 1} ${measured.label}`;

              return (
                <g key={seg.id}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="rgba(0,0,0,0.75)"
                    strokeWidth={3.5}
                  />
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={stroke}
                    strokeWidth={1.75}
                    strokeDasharray={isDraft ? "4 3" : undefined}
                  />
                  {/* Endpoint crosshairs */}
                  {[p1, p2].map((pt, pIdx) => (
                    <g key={pIdx} stroke={stroke} strokeWidth={1.75}>
                      <line x1={pt.x - 5} y1={pt.y} x2={pt.x + 5} y2={pt.y} />
                      <line x1={pt.x} y1={pt.y - 5} x2={pt.x} y2={pt.y + 5} />
                    </g>
                  ))}
                  {/* Upright crisp label pill */}
                  <g transform={`translate(${midX}, ${midY - 12})`}>
                    <rect
                      x={-(tag.length * 3.6 + 8)}
                      y={-10}
                      width={tag.length * 7.2 + 16}
                      height={19}
                      rx={5}
                      fill="rgba(9, 9, 11, 0.86)"
                      stroke={stroke}
                      strokeWidth={0.9}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill={stroke}
                      fontSize={11}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fontWeight={700}
                    >
                      {tag}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        )}

        {/* Top-Left PACS Metadata HUD */}
        {showHud && (
          <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5 pointer-events-none max-w-[78%]">
            {hudBadges.map((badge) => (
              <span
                key={badge}
                className="rounded bg-black/75 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300"
              >
                {badge}
              </span>
            ))}
            {zoom !== 1 && (
              <span className="rounded bg-black/75 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                {zoom.toFixed(2).replace(/\.00$/, "")}x
              </span>
            )}
            {(rotationDeg !== 0 || flipH || flipV) && (
              <span className="rounded bg-black/75 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                {[rotationDeg ? `${rotationDeg}°` : "", flipH ? "FlipH" : "", flipV ? "FlipV" : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
            {invert && (
              <span className="rounded bg-amber-500/25 border border-amber-400/40 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                INV
              </span>
            )}
          </div>
        )}

        {/* Top-Right HUD Toggle */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setShowHud((v) => !v)}
          title={showHud ? "隱藏資訊疊層" : "顯示資訊疊層"}
          className="absolute top-2.5 right-2.5 rounded-lg bg-black/65 border border-white/15 p-1.5 text-zinc-300 hover:text-white hover:bg-black/85 transition"
        >
          {showHud ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
        </button>

        {/* Live Center-Top Floating Pill while Dragging Window/Level */}
        {isDraggingWl && wlEnabled && (
          <div className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 rounded-xl bg-zinc-950/92 border border-emerald-400/40 px-3.5 py-2 shadow-2xl text-center space-y-0.5">
            <div className="flex items-center justify-center gap-3 font-mono text-xs font-bold tabular-nums">
              <span className="text-sky-300">WL {Math.round(windowCenter)}</span>
              <span className="text-zinc-600">|</span>
              <span className="text-emerald-300">WW {Math.round(windowWidth)}</span>
            </div>
            <p className="text-[10px] text-zinc-300">
              ↕ 亮度（{wlHints.brightnessHint}）・↔ 對比（{wlHints.contrastHint}）
            </p>
          </div>
        )}

        {/* Bottom-Left Gesture Guide (fades out cleanly after user starts interacting, or shown via HUD) */}
        {showHud && !isDraggingWl && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-2">
            <div className="rounded-lg bg-black/70 border border-white/10 px-2 py-1 text-[10px] text-zinc-300 leading-tight max-w-[68%]">
              {tool === "wl" && wlEnabled ? (
                <span>
                  {hasInteracted
                    ? "↕ 上下調亮度 (WL) · ← 左高對比 / 右低對比 → (WW)"
                    : "單指上下滑調亮度・左右滑調對比（左高右低）・雙指縮放"}
                </span>
              ) : tool === "pan" ? (
                <span>單指平移影像・雙指捏合縮放・雙擊 1x／2x</span>
              ) : (
                <span>
                  拖曳拉線量測{pixelSpacing ? "（已依 DICOM 比例尺校正 mm）" : "（像素參考值）"}
                </span>
              )}
            </div>

            {wlEnabled && (
              <div className="shrink-0 rounded-lg bg-black/75 border border-white/10 px-2 py-1 font-mono text-[10px] text-zinc-200 tabular-nums text-right leading-tight">
                <div>WL {Math.round(windowCenter)}</div>
                <div>WW {Math.round(windowWidth)}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Dark PACS Control Dock */}
      <div className="shrink-0 border-t border-zinc-800 bg-zinc-950 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2 text-xs">
        {/* Row 1: Clinical Window/Level Presets (Horizontal Scrollable) */}
        {wlEnabled && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mr-0.5">
              預設窗
            </span>
            {presets.map((preset) => {
              const active =
                Math.abs(windowCenter - preset.windowCenter) < 2 &&
                Math.abs(windowWidth - preset.windowWidth) < 2 &&
                Boolean(preset.invert) === invert;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onWindowLevelChange(preset.windowCenter, preset.windowWidth);
                    if (Boolean(preset.invert) !== invert) onInvertToggle();
                  }}
                  title={preset.shortDesc}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Row 2: PACS Tool Bar */}
        <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
          {/* Primary Interaction Mode Switcher */}
          <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1 border border-zinc-800 shrink-0">
            {wlEnabled && (
              <button
                type="button"
                onClick={() => setTool("wl")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  tool === "wl"
                    ? "bg-emerald-600 text-white"
                    : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
                }`}
              >
                <SunMedium className="h-3.5 w-3.5" />
                窗寬窗位
              </button>
            )}
            <button
              type="button"
              onClick={() => setTool("pan")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                tool === "pan"
                  ? "bg-sky-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              平移
            </button>
            <button
              type="button"
              onClick={() => setTool("ruler")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                tool === "ruler"
                  ? "bg-amber-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              尺規{rulers.length > 0 ? ` (${rulers.length})` : ""}
            </button>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            {rulers.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setRulers((prev) => prev.slice(0, -1))}
                  title="復原上一條量測"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-amber-300 hover:bg-zinc-800"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRulers([])}
                  title="清除全部量測線"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-rose-300 hover:bg-zinc-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setZoom((z) => Math.round(clamp(z * 1.25, 0.5, 6) * 100) / 100)}
              title="放大"
              aria-label="放大"
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 hover:bg-zinc-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => {
                  const next = Math.round(clamp(z / 1.25, 0.5, 6) * 100) / 100;
                  if (next <= 1.02 && next >= 0.98) {
                    setPanX(0);
                    setPanY(0);
                    return 1;
                  }
                  return next;
                })
              }
              title="縮小"
              aria-label="縮小"
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 hover:bg-zinc-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            {wlEnabled && (
              <button
                type="button"
                onClick={onInvertToggle}
                title="灰階反白 (Invert)"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                  invert
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                }`}
              >
                <Contrast className="h-3.5 w-3.5" />
                反白
              </button>
            )}
            <button
              type="button"
              onClick={() => setRotationDeg((d) => (d + 90) % 360)}
              title="順時針旋轉 90°"
              aria-label="旋轉 90 度"
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 hover:bg-zinc-800"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFlipH((f) => !f)}
              title="水平鏡像翻轉"
              aria-label="水平翻轉"
              className={`rounded-lg border p-1.5 transition ${
                flipH
                  ? "border-sky-400 bg-sky-500/20 text-sky-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
            {wlEnabled && (
              <button
                type="button"
                onClick={() => setShowSliders((v) => !v)}
                title="展開精密滑桿與手勢設定"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                  showSliders
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                微調
              </button>
            )}
            <button
              type="button"
              onClick={handleReset}
              disabled={!isModified}
              title="重設所有調整"
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重設
            </button>
          </div>
        </div>

        {/* Collapsible Precision W/L Sliders + Gesture Direction Preference */}
        {wlEnabled && showSliders && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="flex justify-between text-[11px] text-zinc-300">
                  <span>窗位 WL（亮度基準・值越低越亮）</span>
                  <span className="font-mono font-semibold text-sky-300 tabular-nums">
                    {Math.round(windowCenter)}
                  </span>
                </span>
                <input
                  type="range"
                  min={bounds.minCenter}
                  max={bounds.maxCenter}
                  step={1}
                  value={windowCenter}
                  onChange={(e) => onWindowLevelChange(Number(e.target.value), windowWidth)}
                  className="w-full accent-sky-400"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between text-[11px] text-zinc-300">
                  <span>窗寬 WW（對比度・越窄反差越大）</span>
                  <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                    {Math.round(windowWidth)}
                  </span>
                </span>
                <input
                  type="range"
                  min={bounds.minWidth}
                  max={bounds.maxWidth}
                  step={1}
                  value={windowWidth}
                  onChange={(e) => onWindowLevelChange(windowCenter, Number(e.target.value))}
                  className="w-full accent-emerald-400"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={invertVerticalDrag}
                onChange={(e) => setInvertVerticalDrag(e.target.checked)}
                className="rounded border-zinc-700 accent-emerald-500"
              />
              <span>反轉上下滑動亮度方向（往上拉變暗／往下拉變亮・RadiAnt 風格）</span>
            </label>
          </div>
        )}

        {/* Extra Footer (e.g. Cine-Loop player / Download .dcm) */}
        {extraFooter}

        {/* Optional Clinical Annotation Strip */}
        {annotation && (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-[11px] text-zinc-300 leading-relaxed max-h-20 overflow-y-auto whitespace-pre-line">
            <span className="text-[10px] font-semibold text-zinc-500 mr-1.5">判讀註解：</span>
            {annotation}
          </div>
        )}
      </div>
    </div>
  );
}
