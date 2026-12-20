"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { parseDicomBuffer, renderDicomFrameToRgba, type ParsedDicomStudy } from "@/lib/dicom";
import { getBlobFromDb } from "@/lib/imageDb";

interface DicomViewerProps {
  photoRef?: string;
  fileName?: string;
  role?: "owner" | "vet";
  compact?: boolean;
}

export function DicomViewer({
  photoRef,
  fileName = "study.dcm",
  role = "owner",
  compact = false,
}: DicomViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [study, setStudy] = useState<ParsedDicomStudy | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMult, setSpeedMult] = useState<0.5 | 1 | 2>(1);
  const [windowCenter, setWindowCenter] = useState(128);
  const [windowWidth, setWindowWidth] = useState(255);
  const [invert, setInvert] = useState(false);
  const [showWlControls, setShowWlControls] = useState(false);
  const [jpegFrameUrl, setJpegFrameUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStudy(null);
    setPlaying(false);
    setFrameIndex(0);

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
        setWindowCenter(parsed.defaultWindowCenter);
        setWindowWidth(parsed.defaultWindowWidth);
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

  // Render current frame (uncompressed canvas OR encapsulated JPEG blob URL)
  useEffect(() => {
    if (!study || !study.renderable) return;
    if (study.isEncapsulatedJpeg && study.encapsulatedFrames) {
      const frame = study.encapsulatedFrames[frameIndex] || study.encapsulatedFrames[0];
      if (!frame) return;
      const frameCopy = new Uint8Array(frame.byteLength);
      frameCopy.set(frame);
      const url = URL.createObjectURL(new Blob([frameCopy], { type: "image/jpeg" }));
      setJpegFrameUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = study.columns;
    canvas.height = study.rows;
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
  }, [study, frameIndex, windowCenter, windowWidth, invert]);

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
      <div className={`flex items-center justify-center bg-slate-950 text-slate-300 text-xs ${compact ? "h-44" : "h-72"} rounded-xl`}>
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
      <div className="rounded-xl border border-slate-200 bg-slate-900 text-slate-100 p-4 text-xs space-y-2.5">
        <p className="font-semibold text-white">DICOM 檔案（{fileName}）</p>
        <p className="text-slate-300 leading-relaxed">{study.unsupportedReason}</p>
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

  const isGrayscale = !study.isEncapsulatedJpeg && study.samplesPerPixel === 1;

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl bg-black flex items-center justify-center">
        {study.isEncapsulatedJpeg ? (
          jpegFrameUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={jpegFrameUrl}
              alt={fileName}
              className={`w-full object-contain ${compact ? "max-h-48" : "max-h-[65vh]"}`}
            />
          ) : null
        ) : (
          <canvas
            ref={canvasRef}
            className={`w-full object-contain ${compact ? "max-h-48" : "max-h-[65vh]"}`}
          />
        )}

        <div className="absolute top-2 left-2 flex flex-wrap gap-1 pointer-events-none">
          <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            DICOM
          </span>
          {study.numberOfFrames > 1 && (
            <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">
              Cine {frameIndex + 1}/{study.numberOfFrames}
            </span>
          )}
          {role === "vet" && study.meta.modalityCode && (
            <span className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
              {study.meta.modalityCode} {study.columns}×{study.rows}
            </span>
          )}
        </div>
      </div>

      {/* Controls Bar */}
      {!compact && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {study.numberOfFrames > 1 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {playing ? "暫停" : "播放"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameIndex((prev) => (prev - 1 + study.numberOfFrames) % study.numberOfFrames);
                  }}
                  aria-label="上一幀"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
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
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedMult((s) => (s === 0.5 ? 1 : s === 1 ? 2 : 0.5))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-700"
                >
                  {speedMult}x
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">單張 DICOM 影像</span>
            )}

            <div className="flex items-center gap-1.5">
              {isGrayscale && (
                <button
                  type="button"
                  onClick={() => setShowWlControls((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${
                    showWlControls
                      ? "border-brand-700 bg-brand-50 text-brand-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  窗寬／窗位
                </button>
              )}
              {blob && (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  原檔 .dcm
                </button>
              )}
            </div>
          </div>

          {study.numberOfFrames > 1 && (
            <input
              type="range"
              min={0}
              max={study.numberOfFrames - 1}
              value={frameIndex}
              onChange={(e) => {
                setPlaying(false);
                setFrameIndex(Number(e.target.value));
              }}
              aria-label="超音波動態幀數"
              className="w-full accent-brand-700"
            />
          )}

          {isGrayscale && showWlControls && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
              <label className="space-y-1">
                <span className="flex justify-between text-[11px] font-medium text-slate-600">
                  <span>窗位 (Level)</span>
                  <span className="font-mono">{Math.round(windowCenter)}</span>
                </span>
                <input
                  type="range"
                  min={-1000}
                  max={4000}
                  value={windowCenter}
                  onChange={(e) => setWindowCenter(Number(e.target.value))}
                  className="w-full accent-brand-700"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between text-[11px] font-medium text-slate-600">
                  <span>窗寬 (Width)</span>
                  <span className="font-mono">{Math.round(windowWidth)}</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={4096}
                  value={windowWidth}
                  onChange={(e) => setWindowWidth(Number(e.target.value))}
                  className="w-full accent-brand-700"
                />
              </label>
              <div className="sm:col-span-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInvert((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    invert ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  {invert ? "已反白" : "灰階反白"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWindowCenter(study.defaultWindowCenter);
                    setWindowWidth(study.defaultWindowWidth);
                    setInvert(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  重設
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
