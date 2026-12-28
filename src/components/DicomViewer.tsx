"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
} from "lucide-react";
import { PacsViewport } from "@/components/PacsViewport";
import { parseDicomBuffer, renderDicomFrameToRgba, type ParsedDicomStudy } from "@/lib/dicom";
import { getBlobFromDb } from "@/lib/imageDb";
import {
  applyLutToRgba,
  buildWindowLevelLut,
  DEFAULT_IMAGE_WL,
  DEFAULT_IMAGE_WW,
  DICOM_CT_BOUNDS,
  IMAGE_8BIT_BOUNDS,
  type PacsWindowBounds,
} from "@/lib/pacs";

interface DicomViewerProps {
  photoRef?: string;
  fileName?: string;
  role?: "owner" | "vet";
  compact?: boolean;
  fillHeight?: boolean;
  annotation?: string;
}

export function DicomViewer({
  photoRef,
  fileName = "study.dcm",
  role = "owner",
  compact = false,
  fillHeight = false,
  annotation,
}: DicomViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jpegBasePixelsRef = useRef<{
    frameIdx: number;
    width: number;
    height: number;
    data: Uint8ClampedArray;
  } | null>(null);

  const [study, setStudy] = useState<ParsedDicomStudy | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMult, setSpeedMult] = useState<0.5 | 1 | 2>(1);
  const [windowCenter, setWindowCenter] = useState(DEFAULT_IMAGE_WL);
  const [windowWidth, setWindowWidth] = useState(DEFAULT_IMAGE_WW);
  const [invert, setInvert] = useState(false);
  const [jpegFrameUrl, setJpegFrameUrl] = useState<string | null>(null);
  const [jpegDims, setJpegDims] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStudy(null);
    setPlaying(false);
    setFrameIndex(0);
    setInvert(false);
    jpegBasePixelsRef.current = null;
    setJpegDims(null);

    if (!photoRef) {
      setLoading(false);
      setError("找不到 DICOM 檔案參考。");
      return;
    }

    getBlobFromDb(photoRef)
      .then(async (loadedBlob) => {
        if (cancelled) return;
        if (!loadedBlob) {
          setError("無法讀取 DICOM 檔案（可能僅存於原上傳裝置）。");
          return;
        }
        setBlob(loadedBlob);
        const buf = await loadedBlob.arrayBuffer();
        if (cancelled) return;
        const parsed = parseDicomBuffer(buf);
        setStudy(parsed);
        if (parsed.isEncapsulatedJpeg) {
          setWindowCenter(DEFAULT_IMAGE_WL);
          setWindowWidth(DEFAULT_IMAGE_WW);
        } else {
          setWindowCenter(parsed.defaultWindowCenter);
          setWindowWidth(parsed.defaultWindowWidth);
        }
        if (parsed.renderable && parsed.numberOfFrames > 1 && !compact) {
          setPlaying(true);
        }
      })
      .catch(() => {
        if (!cancelled) setError("DICOM 檔案解析失敗，請確認檔案格式是否完整。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [photoRef, compact]);

  // Multi-frame Cine-Loop playback timer
  useEffect(() => {
    if (!playing || !study || study.numberOfFrames <= 1) return;
    const intervalMs = Math.max(16, Math.round(1000 / (study.fps * speedMult)));
    const id = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % study.numberOfFrames);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, study, speedMult]);

  // Render current frame:
  // - Compact encapsulated JPEG -> fast <img> object URL
  // - Full encapsulated JPEG -> decoded onto Canvas + 256-entry Window/Level LUT so PACS drag works!
  // - Uncompressed DICOM -> native 8/16-bit renderDicomFrameToRgba with exact WL/WW
  useEffect(() => {
    if (!study || !study.renderable) return;

    if (study.isEncapsulatedJpeg && study.encapsulatedFrames) {
      const frame = study.encapsulatedFrames[frameIndex] || study.encapsulatedFrames[0];
      if (!frame) return;
      const frameCopy = new Uint8Array(frame.byteLength);
      frameCopy.set(frame);
      const url = URL.createObjectURL(new Blob([frameCopy], { type: "image/jpeg" }));

      if (compact) {
        setJpegFrameUrl(url);
        return () => URL.revokeObjectURL(url);
      }

      // Full PACS mode: if same frame is already decoded in memory, re-apply LUT immediately without re-decoding JPEG
      const cached = jpegBasePixelsRef.current;
      const canvas = canvasRef.current;
      if (cached && cached.frameIdx === frameIndex && canvas) {
        URL.revokeObjectURL(url);
        const raf = window.requestAnimationFrame(() => {
          if (canvas.width !== cached.width || canvas.height !== cached.height) {
            canvas.width = cached.width;
            canvas.height = cached.height;
          }
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          const lut = buildWindowLevelLut(windowCenter, windowWidth, invert);
          const out = applyLutToRgba(cached.data, lut);
          const imgData = ctx.createImageData(cached.width, cached.height);
          imgData.data.set(out);
          ctx.putImageData(imgData, 0, 0);
        });
        return () => window.cancelAnimationFrame(raf);
      }

      let cancelled = false;
      const img = new Image();
      img.onload = () => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        const w = img.naturalWidth || study.columns || 480;
        const h = img.naturalHeight || study.rows || 320;
        setJpegDims({ width: w, height: h });
        const targetCanvas = canvasRef.current;
        if (targetCanvas) {
          targetCanvas.width = w;
          targetCanvas.height = h;
          const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            try {
              const raw = ctx.getImageData(0, 0, w, h).data;
              jpegBasePixelsRef.current = {
                frameIdx: frameIndex,
                width: w,
                height: h,
                data: new Uint8ClampedArray(raw),
              };
              const lut = buildWindowLevelLut(windowCenter, windowWidth, invert);
              const out = applyLutToRgba(raw, lut);
              const imgData = ctx.createImageData(w, h);
              imgData.data.set(out);
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // Keep raw drawn JPEG frame if pixel readback fails
            }
          }
        }
        URL.revokeObjectURL(url);
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
      return () => {
        cancelled = true;
      };
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const raf = window.requestAnimationFrame(() => {
      if (canvas.width !== study.columns || canvas.height !== study.rows) {
        canvas.width = study.columns;
        canvas.height = study.rows;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const rgba = renderDicomFrameToRgba(study, frameIndex, {
        windowCenter,
        windowWidth,
        invert,
      });
      const imageData = ctx.createImageData(study.columns, study.rows);
      imageData.data.set(rgba);
      ctx.putImageData(imageData, 0, 0);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [study, frameIndex, windowCenter, windowWidth, invert, compact]);

  const isCtHu = Boolean(
    study &&
      !study.isEncapsulatedJpeg &&
      study.samplesPerPixel === 1 &&
      (study.mappedModality === "CT" || study.rescaleIntercept <= -500 || study.bitsStored > 8)
  );

  const bounds: PacsWindowBounds = useMemo(() => {
    if (!study || study.isEncapsulatedJpeg || study.bitsStored <= 8) {
      return IMAGE_8BIT_BOUNDS;
    }
    const maxRange = Math.max(4096, Math.round(study.defaultWindowWidth * 2));
    return {
      minCenter: Math.min(DICOM_CT_BOUNDS.minCenter, study.defaultWindowCenter - maxRange),
      maxCenter: Math.max(DICOM_CT_BOUNDS.maxCenter, study.defaultWindowCenter + maxRange),
      minWidth: 1,
      maxWidth: maxRange,
    };
  }, [study]);

  const handleDownload = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName.endsWith(".dcm") ? fileName : `${fileName}.dcm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center bg-black text-zinc-300 text-xs ${
          fillHeight ? "flex-1 min-h-0" : compact ? "h-44 rounded-xl" : "h-72 rounded-xl"
        }`}
      >
        正在解析 DICOM 影像...
      </div>
    );
  }

  if (error || !study) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-2">
        <p>{error || "無法顯示 DICOM 影像。"}</p>
      </div>
    );
  }

  if (!study.renderable) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 p-4 text-xs space-y-2.5">
        <p className="font-semibold text-white">DICOM 檔案（{fileName}）</p>
        <p className="text-zinc-300 leading-relaxed">{study.unsupportedReason}</p>
        {blob && (
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-900 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            下載原始 .dcm 檔
          </button>
        )}
      </div>
    );
  }

  // Compact preview inside imaging folder cards
  if (compact) {
    return (
      <div className="relative overflow-hidden rounded-xl bg-black flex items-center justify-center">
        {study.isEncapsulatedJpeg ? (
          jpegFrameUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={jpegFrameUrl}
              alt={fileName}
              className="w-full object-contain max-h-48"
            />
          ) : null
        ) : (
          <canvas ref={canvasRef} className="w-full object-contain max-h-48" />
        )}

        <div className="absolute top-2 left-2 flex flex-wrap gap-1 pointer-events-none">
          <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            DICOM
          </span>
          {study.numberOfFrames > 1 && (
            <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
              Cine {frameIndex + 1}/{study.numberOfFrames}
            </span>
          )}
          {role === "vet" && study.meta.modalityCode && (
            <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
              {study.meta.modalityCode} {study.columns}×{study.rows}
            </span>
          )}
        </div>
      </div>
    );
  }

  const defaultCenter = study.isEncapsulatedJpeg ? DEFAULT_IMAGE_WL : study.defaultWindowCenter;
  const defaultWidth = study.isEncapsulatedJpeg ? DEFAULT_IMAGE_WW : study.defaultWindowWidth;
  const mediaWidth = study.isEncapsulatedJpeg ? jpegDims?.width || study.columns || 480 : study.columns;
  const mediaHeight = study.isEncapsulatedJpeg ? jpegDims?.height || study.rows || 320 : study.rows;

  const hudBadges = [
    "DICOM",
    study.numberOfFrames > 1 ? `Cine ${frameIndex + 1}/${study.numberOfFrames}` : "",
    role === "vet" && study.meta.modalityCode
      ? `${study.meta.modalityCode} ${mediaWidth}×${mediaHeight}`
      : `${study.mappedModality} ${mediaWidth}×${mediaHeight}`,
  ].filter(Boolean);

  const extraFooter = (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/80 text-xs">
      {study.numberOfFrames > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px]">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? "暫停" : "播放"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIndex((prev) => (prev - 1 + study.numberOfFrames) % study.numberOfFrames);
            }}
            aria-label="上一幀"
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 hover:bg-zinc-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIndex((prev) => (prev + 1) % study.numberOfFrames);
            }}
            aria-label="下一幀"
            className="rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 hover:bg-zinc-800"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSpeedMult((s) => (s === 0.5 ? 1 : s === 1 ? 2 : 0.5))}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[11px] font-semibold text-zinc-200"
          >
            {speedMult}x
          </button>
          <input
            type="range"
            min={0}
            max={study.numberOfFrames - 1}
            value={frameIndex}
            onChange={(e) => {
              setPlaying(false);
              setFrameIndex(Number(e.target.value));
            }}
            aria-label="動態影格時間軸"
            className="flex-1 min-w-[100px] accent-emerald-400"
          />
        </div>
      ) : (
        <span className="text-[11px] text-zinc-400 font-mono">
          {study.meta.studyDate ? `${study.meta.studyDate} · ` : ""}
          {study.bitsStored}-bit {study.photometricInterpretation}
        </span>
      )}

      {blob && (
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800"
        >
          <Download className="h-3 w-3" />
          原檔 .dcm
        </button>
      )}
    </div>
  );

  return (
    <PacsViewport
      mediaWidth={mediaWidth}
      mediaHeight={mediaHeight}
      windowCenter={windowCenter}
      windowWidth={windowWidth}
      defaultWindowCenter={defaultCenter}
      defaultWindowWidth={defaultWidth}
      bounds={bounds}
      invert={invert}
      onWindowLevelChange={(wc, ww) => {
        setWindowCenter(wc);
        setWindowWidth(ww);
      }}
      onInvertToggle={() => setInvert((v) => !v)}
      modality={study.mappedModality}
      isCtHu={isCtHu}
      pixelSpacing={study.meta.pixelSpacing}
      hudBadges={hudBadges}
      fillHeight={fillHeight}
      extraFooter={extraFooter}
      annotation={annotation}
      wlEnabled={study.isEncapsulatedJpeg || study.samplesPerPixel === 1}
    >
      <canvas ref={canvasRef} className="h-full w-full block" />
    </PacsViewport>
  );
}
