"use client";

import React, { useEffect, useState } from "react";
import { breedPressed, filterBreeds } from "@/lib/breeds";
import type { Species } from "@/types/pet";

export function BreedPicker({
  species,
  value,
  onChange,
}: {
  species: Species;
  value: string;
  onChange: (breed: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [showOther, setShowOther] = useState(false);
  const matches = filterBreeds(species, query);
  const pressed = breedPressed(value, species);

  useEffect(() => {
    setQuery("");
    setShowOther(false);
  }, [species]);

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <label className="font-medium text-slate-700">品種（可選填或快速點選）</label>
        {value && (
          <span className="text-[11px] font-semibold text-brand-700">目前：{value}</span>
        )}
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={
          species === "dog"
            ? "搜尋或篩選品種（例：柴犬、柯基、貴賓、米克斯犬）"
            : species === "cat"
            ? "搜尋或篩選品種（例：美短、英短、布偶、米克斯貓）"
            : "輸入品種名稱"
        }
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-brand-700 focus:bg-white focus:outline-none"
      />
      <div className="flex max-h-48 flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain px-0.5 pb-3 pt-0.5">
        {matches.map((name) => {
          const active = pressed.named === name;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setShowOther(false);
                onChange(name);
              }}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              {name}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={pressed.other || showOther}
          onClick={() => {
            setShowOther(true);
          }}
          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            pressed.other || showOther
              ? "border-brand-700 bg-brand-700 text-white"
              : "border-dashed border-slate-300 bg-white text-slate-600 hover:border-slate-400"
          }`}
        >
          自訂其他品種
        </button>
      </div>
      {(showOther || pressed.other) && (
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="自由輸入品種名稱（如：台灣犬、美短混橘貓）"
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs focus:border-brand-700 focus:outline-none"
        />
      )}
    </div>
  );
}
