"use client";

import React, { useState } from "react";
import { Cat, Check, Dog, Plus, ShieldCheck } from "lucide-react";
import { computeHighRiskFactors, inferSpeciesFromBreed } from "@/lib/petUtils";
import { useAppStore } from "@/lib/store";

export function NoPetOnboarding({ contextTitle }: { contextTitle: string }) {
  const { addPet } = useAppStore();
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<"cat" | "dog">("cat");
  const [speciesAutoHint, setSpeciesAutoHint] = useState<string | null>(null);
  const [breed, setBreed] = useState("米克斯");
  const [age, setAge] = useState("3");
  const [weight, setWeight] = useState("4.5");
  const [sex, setSex] = useState<"male" | "female">("male");
  const [neutered, setNeutered] = useState(true);
  const [chronicText, setChronicText] = useState("");
  const [allergyText, setAllergyText] = useState("");

  const handleBreedChange = (value: string) => {
    setBreed(value);
    const inferred = inferSpeciesFromBreed(value);
    if ((inferred === "cat" || inferred === "dog") && inferred !== species) {
      setSpecies(inferred);
      setSpeciesAutoHint(
        inferred === "dog"
          ? "已依品種關鍵字自動切換為「犬」"
          : "已依品種關鍵字自動切換為「貓」"
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const ageNum = Number(age) || 1;
    const chronics = chronicText
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const allergies = allergyText
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const riskFactors = computeHighRiskFactors({
      species,
      sex,
      ageYears: ageNum,
      chronicConditions: chronics,
    });

    addPet({
      name: name.trim(),
      species,
      breed: breed.trim() || "米克斯",
      ageYears: ageNum,
      weightKg: Number(weight) || 4.0,
      neutered,
      sex,
      avatarEmoji: name.trim().slice(0, 1),
      chronicConditions: chronics,
      allergies: allergies.length ? allergies : ["無已知過敏"],
      highRiskFactors: riskFactors,
      primaryClinic: "待設定常用院所",
    });
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-hairline max-w-xl mx-auto space-y-5 animate-fade">
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
          Get Started
        </p>
        <h2 className="text-lg font-semibold text-slate-950 tracking-tight">
          建立您的第一份寵物健康檔
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          目前為乾淨正式空間（不含任何模擬假資料）。完成建檔後即可開始使用「{contextTitle}」，資料僅儲存於您的裝置本機。
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Prominent Species Segmented Toggle */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <label className="font-semibold text-slate-800">物種（請先確認貓／犬） *</label>
            {speciesAutoHint && (
              <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                {speciesAutoHint}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="寵物物種">
            {[
              { id: "cat" as const, label: "貓", sub: "Feline", icon: Cat },
              { id: "dog" as const, label: "犬", sub: "Canine", icon: Dog },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = species === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSpecies(opt.id);
                    setSpeciesAutoHint(null);
                  }}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                    active
                      ? "bg-slate-950 text-white border-slate-950 shadow-hairline"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                        active ? "bg-white/15 text-white" : "bg-white text-slate-500 border border-slate-200/80"
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </div>
                    <div>
                      <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                      <div className={`text-[10px] ${active ? "text-slate-300" : "text-slate-400"}`}>
                        {opt.sub}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`h-5 w-5 rounded-full flex items-center justify-center border ${
                      active
                        ? "bg-brand-600 border-brand-500 text-white"
                        : "border-slate-300 bg-white text-transparent"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-700 mb-1">寵物名稱 *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：豆漿"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">品種</label>
            <input
              value={breed}
              onChange={(e) => handleBreedChange(e.target.value)}
              placeholder="例如：米克斯、台灣土狗、柴犬、美短"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block font-medium text-slate-700 mb-1">性別</label>
            <select
              value={sex}
              onChange={(e) => setSex(e.target.value as "male" | "female")}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            >
              <option value="male">公</option>
              <option value="female">母</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">年齡（歲）</label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">體重（kg）</label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={neutered}
            onChange={(e) => setNeutered(e.target.checked)}
            className="rounded border-slate-300"
          />
          已絕育
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-700 mb-1">既有慢性病／病史（選填）</label>
            <input
              value={chronicText}
              onChange={(e) => setChronicText(e.target.value)}
              placeholder="例：糖尿病、高血壓、癲癇（頓號分隔）"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">藥物過敏史（選填）</label>
            <input
              value={allergyText}
              onChange={(e) => setAllergyText(e.target.value)}
              placeholder="例：無已知過敏"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-3 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <Plus className="h-4 w-4" />
          建立健康檔並開始使用
        </button>

        <p className="text-[11px] text-slate-400 flex items-center gap-1.5 justify-center pt-1">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-700" />
          若要觀看完整範例，可點擊右上角「Demo」載入模擬資料
        </p>
      </form>
    </section>
  );
}
