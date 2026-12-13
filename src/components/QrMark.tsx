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
    const qr = encode(text || "PAWRELAY", { ecc: "L" });
    const marks: { x: number; y: number }[] = [];
    qr.data.forEach((row, y) => {
      row.forEach((on, x) => {
        if (on) marks.push({ x, y });
      });
    });
    return { size: qr.size, marks };
  }, [text]);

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
