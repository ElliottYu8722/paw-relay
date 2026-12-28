"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { PacsViewport } from "@/components/PacsViewport";
import { useStoredImage } from "@/lib/imageDb";
import {
  applyLutToRgba,
  buildCssWindowLevelFilter,
  buildWindowLevelLut,
  DEFAULT_IMAGE_WL,
  DEFAULT_IMAGE_WW,
  IMAGE_8BIT_BOUNDS,
} from "@/lib/pacs";
import type { ImagingModality } from "@/types/pet";

interface PacsImageSurfaceProps {
  /** Direct image URL (data:, blob:, /api/...) OR pass photoRef to resolve from IndexedDB. */
  src?: string;
  photoRef?: string;
  title?: string;
  modality?: ImagingModality | string;
  annotation?: string;
  fillHeight?: boolean;
}

/**
 * Interactive PACS viewer for regular clinical imaging photos (X-ray / CT / MRI / Ultrasound / Gross)
 * rendered via a 60fps 256-entry DICOM Window/Level LUT on HTML5 Canvas, with automatic CSS filter fallback.
 */
export function PacsImageSurface({
  src,
  photoRef,
  title,
  modality,
  annotation,
  fillHeight = true,
}: PacsImageSurfaceProps) {
  const resolvedFromDb = useStoredImage(src ? undefined : photoRef);
  const effectiveUrl = src || resolvedFromDb;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const basePixelsRef = useRef<Uint8ClampedArray | null>(null);
  const outImageDataRef = useRef<ImageData | null>(null);

  const [dims, setDims] = useState({ width: 480, height: 320 });
  const [loading, setLoading] = useState(true);
  const [canvasFallback, setCanvasFallback] = useState(false);

  const [windowCenter, setWindowCenter] = useState(DEFAULT_IMAGE_WL);
  const [windowWidth, setWindowWidth] = useState(DEFAULT_IMAGE_WW);
  const [invert, setInvert] = useState(false);

  // Load image once into an offscreen pixel buffer for instant 60fps LUT updates
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setCanvasFallback(false);
    basePixelsRef.current = null;
    outImageDataRef.current = null;
    setWindowCenter(DEFAULT_IMAGE_WL);
    setWindowWidth(DEFAULT_IMAGE_WW);
    setInvert(false);

    if (!effectiveUrl) {
      setLoading(false);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const natW = img.naturalWidth || 480;
      const natH = img.naturalHeight || 320;
      // Cap working LUT buffer to 1400px longest side for silky-smooth mobile touch dragging
      const scale = Math.min(1, 1400 / Math.max(natW, natH));
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      setDims({ width: w, height: h });

      try {
        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const offCtx = off.getContext("2d", { willReadFrequently: true });
        if (!offCtx) throw new Error("no-ctx");
        offCtx.drawImage(img, 0, 0, w, h);
        const imgData = offCtx.getImageData(0, 0, w, h);
        basePixelsRef.current = imgData.data;
        outImageDataRef.current = new ImageData(new Uint8ClampedArray(imgData.data.length), w, h);
        setCanvasFallback(false);
      } catch {
        // Cross-origin image or browser restriction -> graceful CSS filter fallback
        basePixelsRef.current = null;
        setCanvasFallback(true);
      } finally {
        setLoading(false);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setCanvasFallback(true);
        setLoading(false);
      }
    };
    img.src = effectiveUrl;

    return () => {
      cancelled = true;
    };
  }, [effectiveUrl]);

  // Apply 256-entry DICOM Window/Level LUT onto visible canvas on every W/L change
  useEffect(() => {
    if (canvasFallback || loading) return;
    const base = basePixelsRef.current;
    const outImgData = outImageDataRef.current;
    const canvas = canvasRef.current;
    if (!base || !outImgData || !canvas) return;

    const raf = window.requestAnimationFrame(() => {
      if (canvas.width !== dims.width || canvas.height !== dims.height) {
        canvas.width = dims.width;
        canvas.height = dims.height;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const lut = buildWindowLevelLut(windowCenter, windowWidth, invert);
      applyLutToRgba(base, lut, outImgData.data);
      ctx.putImageData(outImgData, 0, 0);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [windowCenter, windowWidth, invert, dims.width, dims.height, canvasFallback, loading]);

  const hudBadges = [
    modality ? `${modality} PACS` : "PACS",
    `${dims.width}×${dims.height}`,
  ];

  return (
    <PacsViewport
      mediaWidth={dims.width}
      mediaHeight={dims.height}
      windowCenter={windowCenter}
      windowWidth={windowWidth}
      defaultWindowCenter={DEFAULT_IMAGE_WL}
      defaultWindowWidth={DEFAULT_IMAGE_WW}
      bounds={IMAGE_8BIT_BOUNDS}
      invert={invert}
      onWindowLevelChange={(wc, ww) => {
        setWindowCenter(wc);
        setWindowWidth(ww);
      }}
      onInvertToggle={() => setInvert((v) => !v)}
      modality={modality}
      hudBadges={hudBadges}
      fillHeight={fillHeight}
      annotation={annotation}
    >
      {loading ? (
        <div className="flex h-full w-full items-center justify-center text-xs text-zinc-400">
          載入高解析影像中...
        </div>
      ) : canvasFallback && effectiveUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={effectiveUrl}
          alt={title || "PACS 影像"}
          draggable={false}
          style={{ filter: buildCssWindowLevelFilter(windowCenter, windowWidth, invert) }}
          className="h-full w-full object-contain"
        />
      ) : (
        <canvas ref={canvasRef} className="h-full w-full block" />
      )}
    </PacsViewport>
  );
}

export interface PacsLightboxTarget {
  src?: string;
  photoRef?: string;
  title?: string;
  modality?: ImagingModality | string;
  annotation?: string;
  subtitle?: string;
}

/**
 * Full-screen Dark-Room PACS Modal Portal for clinical imaging photos (or custom children like DicomViewer).
 * Uses `fixed inset-0` so mobile users get maximum screen space for touch W/L dragging & pinch-to-zoom.
 */
export function PacsDarkroomModal({
  open,
  onClose,
  title,
  modality,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  modality?: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || "PACS 醫療影像閱片視窗"}
      className="fixed inset-0 z-[120] flex flex-col bg-black text-white"
    >
      {/* Slim Dark Clinical Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-3.5 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2 min-w-0">
          {modality && (
            <span className="shrink-0 rounded-md bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              {modality}
            </span>
          )}
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-white truncate">
              {title || "臨床影像 PACS 閱片器"}
            </h3>
            {subtitle && <p className="text-[10px] text-zinc-400 truncate">{subtitle}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉閱片視窗"
          className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">關閉</span>
        </button>
      </header>

      {/* Main Viewport Area */}
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </div>,
    document.body
  );
}

export function PacsImageModal({
  target,
  onClose,
}: {
  target: PacsLightboxTarget | null;
  onClose: () => void;
}) {
  return (
    <PacsDarkroomModal
      open={Boolean(target)}
      onClose={onClose}
      title={target?.title || "臨床影像 PACS 閱片"}
      modality={target?.modality}
      subtitle={target?.subtitle || "單指上下調亮度 (WL)・左右調對比 (WW)・雙指縮放"}
    >
      {target && (
        <PacsImageSurface
          src={target.src}
          photoRef={target.photoRef}
          title={target.title}
          modality={target.modality}
          annotation={target.annotation}
          fillHeight
        />
      )}
    </PacsDarkroomModal>
  );
}
