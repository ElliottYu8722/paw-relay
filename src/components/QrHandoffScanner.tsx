"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type QrDetector = {
  detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]>;
};

type LiffScan = {
  scanCodeV2?: () => Promise<{ value?: string } | null>;
};

function readLiff(): LiffScan | null {
  if (typeof window === "undefined") return null;
  const liff = (window as Window & { liff?: LiffScan }).liff;
  return liff?.scanCodeV2 ? liff : null;
}

function createBarcodeDetector(): QrDetector | null {
  if (typeof window === "undefined") return null;
  const Ctor = (window as Window & {
    BarcodeDetector?: new (options?: { formats?: string[] }) => QrDetector;
  }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    return new Ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => {
    track.stop();
  });
}

async function decodeQrFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  } finally {
    bitmap.close();
  }
}

export function QrHandoffScanner({ onScan }: { onScan: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onScanRef = useRef(onScan);
  const stopRef = useRef<() => void>(() => {});
  onScanRef.current = onScan;

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [status, setStatus] = useState("正在準備掃碼");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let detector: QrDetector | null = null;

    const halt = () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      stopStream(stream);
      stream = null;
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
    stopRef.current = halt;

    const finish = (text: string) => {
      if (stopped) return;
      halt();
      onScanRef.current(text);
    };

    const scanFrame = async (video: HTMLVideoElement) => {
      if (stopped) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        if (detector) {
          try {
            const codes = await detector.detect(video);
            const value = codes.find((code) => code.rawValue)?.rawValue;
            if (value) {
              finish(value);
              return;
            }
          } catch {
            detector = null;
          }
        }
        if (!detector) {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height, {
              inversionAttempts: "attemptBoth",
            });
            if (code?.data) {
              finish(code.data);
              return;
            }
          }
        }
      }
      if (!stopped) {
        raf = requestAnimationFrame(() => {
          void scanFrame(video);
        });
      }
    };

    const startCamera = async () => {
      if (stopped || !navigator.mediaDevices?.getUserMedia) {
        if (!stopped) setCameraError("這台裝置沒有可用的相機，請改從相簿選擇 QR 圖片。");
        return;
      }
      detector = createBarcodeDetector();
      setStatus(detector ? "正在使用相機掃描" : "正在使用相機掃描");
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: "environment" } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        }
      } catch {
        if (!stopped) setCameraError("無法開啟相機，請改從相簿選擇 QR 圖片。");
        return;
      }
      if (stopped) {
        stopStream(stream);
        stream = null;
        return;
      }
      const video = videoRef.current;
      if (!video) {
        stopStream(stream);
        stream = null;
        return;
      }
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      try {
        await video.play();
      } catch {
        if (!stopped) setCameraError("無法播放相機畫面，請改從相簿選擇 QR 圖片。");
        return;
      }
      if (!stopped) void scanFrame(video);
    };

    const boot = async () => {
      const liff = readLiff();
      if (liff?.scanCodeV2) {
        setStatus("正在使用 LINE 掃碼");
        try {
          const result = await liff.scanCodeV2();
          if (!stopped && result?.value) {
            finish(result.value);
            return;
          }
        } catch {
          if (!stopped) setCameraError("LINE 掃碼未完成，已改用相機。");
        }
      }
      if (!stopped) await startCamera();
    };

    void boot();
    return () => {
      halt();
    };
  }, []);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileError(null);
    try {
      const text = await decodeQrFile(file);
      if (!text) {
        setFileError("這張圖片沒有讀到 QR code。");
        return;
      }
      stopRef.current();
      onScanRef.current(text);
    } catch {
      setFileError("無法讀取這張圖片。");
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <p className="text-slate-600">{status}。對準飼主出示的急診交接 QR，或從相簿選一張圖片。</p>
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="w-full rounded-xl bg-slate-950 aspect-[3/4] object-cover"
      />
      {cameraError && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">{cameraError}</p>
      )}
      <label className="flex w-full cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50">
        從相簿選擇 QR 圖片
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void handleFile(event);
          }}
        />
      </label>
      {fileError && <p className="text-rose-700">{fileError}</p>}
    </div>
  );
}
