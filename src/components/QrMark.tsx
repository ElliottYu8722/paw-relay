"use client";

import React, { useMemo } from "react";
import { encode } from "uqr";

export function QrMark({
  text,
  sizeClass = "h-36 w-36",
  label = "快速連結 QR Code",
}: {
  text: string;
  sizeClass?: string;
  label?: string;
}) {
  const cells = useMemo(() => {
    try {
      const qr = encode(text || "PAWRELAY", { ecc: "L" });
      const marks: { x: number; y: number }[] = [];
      qr.data.forEach((row, y) => {
        row.forEach((on, x) => {
          if (on) marks.push({ x, y });
        });
      });
      return { size: qr.size, marks };
    } catch {
      return null;
    }
  }, [text]);

  if (!cells) {
    return (
      <div className="inline-flex max-w-[220px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-[11px] leading-relaxed text-slate-500 shadow-hairline">
        報告內容較多超過單張 QR 容量，請使用下方「複製同步碼」、LINE 連結或下載影像檔傳送
      </div>
    );
  }

  return (
    <div className="inline-flex rounded-xl border border-slate-200 bg-white p-2.5 shadow-hairline">
      <svg
        viewBox={`0 0 ${cells.size} ${cells.size}`}
        className={`${sizeClass} rounded bg-white`}
        role="img"
        aria-label={label}
      >
        {cells.marks.map((cell) => (
          <rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x}
            y={cell.y}
            width="1"
            height="1"
            fill="#0F172A"
          />
        ))}
      </svg>
    </div>
  );
}
