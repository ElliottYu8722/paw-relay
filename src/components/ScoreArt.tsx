"use client";

import React from "react";
import { assetPath } from "@/lib/assets";
import type { Species } from "@/types/pet";

export function StoolScoreArt({
  score,
  className = "h-11 w-11",
}: {
  score: number;
  className?: string;
}) {
  const clamped = Math.min(7, Math.max(1, Math.round(score)));
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={assetPath(`/stool/stool-${clamped}.jpg`)}
      alt={`Fecal Score ${clamped} 圖示`}
      loading="lazy"
      className={`${className} rounded-lg object-cover border border-slate-200/80 bg-white shrink-0`}
    />
  );
}

export function BcsScoreArt({
  species,
  score,
  className = "h-12 w-16",
}: {
  species: Species;
  score: number;
  className?: string;
}) {
  const sp = species === "cat" ? "cat" : "dog";
  const clamped = Math.min(9, Math.max(1, Math.round(score)));
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={assetPath(`/bcs/${sp}-${clamped}.jpg`)}
      alt={`WSAVA BCS ${clamped}/9 圖示`}
      loading="lazy"
      className={`${className} rounded-lg object-contain border border-slate-200/80 bg-white shrink-0`}
    />
  );
}
