"use client";

import React, { useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  HeartPulse,
  Pill,
  Plus,
  RotateCcw,
  ShieldAlert,
  Stethoscope,
  X,
} from "lucide-react";
import { ChronicCareView } from "@/components/ChronicCareView";
import { DiaryAndLabsView } from "@/components/DiaryAndLabsView";
import { MedsAndFamilyView } from "@/components/MedsAndFamilyView";
import { PointsAndEduView } from "@/components/PointsAndEduView";
import { TriageView } from "@/components/TriageView";
import { VetWorkspaceView } from "@/components/VetWorkspaceView";
import { OwnerTab, useAppStore } from "@/lib/store";

const OWNER_TABS: { id: OwnerTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "triage", label: "急診分級", shortLabel: "急診", icon: ShieldAlert },
  { id: "diary", label: "日記・血檢", shortLabel: "日記", icon: BookOpen },
  { id: "meds", label: "用藥・共享", shortLabel: "用藥", icon: Pill },
  { id: "chronic", label: "慢性病追蹤", shortLabel: "慢性病", icon: HeartPulse },
  { id: "points", label: "共好點數", shortLabel: "點數", icon: Award },
];

export function AppShell() {
  const {
    mode,
    setMode,
    ownerTab,
    setOwnerTab,
    pets,
    activePet,
    setActivePetId,
    addPet,
    resetDemoData,
    toast,
    dismissToast,
  } = useAppStore();

  const [showAddPet, setShowAddPet] = useState(false);
  const [newPetName, setNewPetName] = useState("");
  const [newPetSpecies, setNewPetSpecies] = useState<"cat" | "dog">("cat");
  const [newPetBreed, setNewPetBreed] = useState("米克斯");
  const [newPetAge, setNewPetAge] = useState("4");
  const [newPetWeight, setNewPetWeight] = useState("4.8");

  const handleCreatePet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPetName.trim()) return;
    addPet({
      name: newPetName.trim(),
      species: newPetSpecies,
      breed: newPetBreed.trim() || "米克斯",
      ageYears: Number(newPetAge) || 3,
      weightKg: Number(newPetWeight) || 4.5,
      neutered: true,
      sex: "male",
      avatarEmoji: newPetSpecies === "cat" ? "🐱" : "🐶",
      chronicConditions: [],
      allergies: ["無已知過敏"],
      highRiskFactors: Number(newPetAge) >= 10 ? ["高齡（>10歲）"] : [],
      primaryClinic: "待設定合作院所",
    });
    setNewPetName("");
    setShowAddPet(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-ivory-50 pb-24 md:pb-10">
      {/* Top Sticky App Header */}
      <header className="sticky top-0 z-40 border-b border-ivory-200/90 bg-ivory-50/90 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand Logo */}
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-gradient-to-br from-tealcare-600 to-tealcare-900 flex items-center justify-center text-white shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-tealcare-900">
                  PawRelay
                </h1>
                <span className="rounded-md bg-tealcare-100 px-1.5 py-0.5 text-[10px] font-bold text-tealcare-800">
                  毛護接力
                </span>
              </div>
              <p className="text-[10px] text-slate-500 hidden sm:block">
                就醫前・就醫中・診後全週期照護 × 獸醫實證協作
              </p>
            </div>
          </div>

          {/* Owner / Vet Mode Segmented Control */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-2xl bg-ivory-200/80 p-1">
              <button
                onClick={() => setMode("owner")}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  mode === "owner"
                    ? "bg-white text-tealcare-900 shadow-sm"
                    : "text-slate-600 hover:text-tealcare-900"
                }`}
              >
                🐾 飼主端
              </button>
              <button
                onClick={() => setMode("vet")}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition inline-flex items-center gap-1 ${
                  mode === "vet"
                    ? "bg-tealcare-900 text-white shadow-sm"
                    : "text-slate-600 hover:text-tealcare-900"
                }`}
              >
                <Stethoscope className="h-3.5 w-3.5" />
                獸醫師端
              </button>
            </div>

            <button
              onClick={resetDemoData}
              title="還原 Demo 初始示範情境"
              className="rounded-xl border border-ivory-200 bg-white p-2 text-slate-500 hover:text-tealcare-800 hover:border-tealcare-300 transition"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pet Profile Switcher Strip */}
        <div className="mx-auto max-w-5xl px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {pets.map((pet) => {
            const active = pet.id === activePet.id;
            return (
              <button
                key={pet.id}
                onClick={() => setActivePetId(pet.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                  active
                    ? "bg-tealcare-800 text-white border-tealcare-800 shadow-sm"
                    : "bg-white text-slate-700 border-ivory-200 hover:border-tealcare-400"
                }`}
              >
                <span>{pet.avatarEmoji}</span>
                <span>{pet.name}</span>
                <span
                  className={`text-[10px] font-medium ${
                    active ? "text-tealcare-200" : "text-slate-400"
                  }`}
                >
                  {pet.chronicConditions[0]?.slice(0, 4) || pet.breed.slice(0, 3)}
                </span>
              </button>
            );
          })}
          <button
            onClick={() => setShowAddPet(true)}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-dashed border-tealcare-400 bg-tealcare-50/50 px-3 py-1.5 text-xs font-bold text-tealcare-800 hover:bg-tealcare-100 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            新增我的毛孩
          </button>
        </div>

        {/* Desktop Secondary Navigation (Owner Mode) */}
        {mode === "owner" && (
          <div className="hidden md:block border-t border-ivory-200/70 bg-white/70">
            <div className="mx-auto max-w-5xl px-4 flex gap-1 py-1.5">
              {OWNER_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = ownerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setOwnerTab(tab.id)}
                    className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      active
                        ? "bg-tealcare-50 text-tealcare-900 border border-tealcare-200"
                        : "text-slate-600 hover:bg-ivory-100"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? "text-tealcare-600" : "text-slate-400"}`} />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Live Toast Banner (Family Sync & Alerts) */}
      {toast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-pop">
          <div
            className={`rounded-2xl p-4 shadow-2xl border flex items-start justify-between gap-3 ${
              toast.tone === "red"
                ? "bg-red-600 text-white border-red-400"
                : toast.tone === "amber"
                ? "bg-amber-500 text-white border-amber-300"
                : "bg-tealcare-900 text-white border-tealcare-700"
            }`}
          >
            <div className="text-xs space-y-0.5">
              <p className="font-bold">{toast.title}</p>
              <p className="opacity-90 leading-relaxed">{toast.body}</p>
            </div>
            <button onClick={dismissToast} className="opacity-80 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5">
        {mode === "vet" ? (
          <VetWorkspaceView />
        ) : (
          <>
            {ownerTab === "triage" && <TriageView />}
            {ownerTab === "diary" && <DiaryAndLabsView />}
            {ownerTab === "meds" && <MedsAndFamilyView />}
            {ownerTab === "chronic" && <ChronicCareView />}
            {ownerTab === "points" && <PointsAndEduView />}
          </>
        )}
      </main>

      {/* Mobile Native-Feel Bottom Tab Bar (Owner Mode) */}
      {mode === "owner" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-ivory-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-5 px-2 py-1.5">
            {OWNER_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = ownerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setOwnerTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
                    active ? "text-tealcare-700 bg-tealcare-50/70" : "text-slate-500"
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? "stroke-[2.4]" : ""}`} />
                  <span className="text-[10px] font-bold">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Add Real Pet Modal */}
      {showAddPet && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePet}
            className="max-w-md w-full rounded-3xl bg-white p-6 shadow-2xl border border-ivory-200 space-y-4 animate-pop"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-tealcare-900">🐾 新增真實毛孩健康檔</h3>
              <button type="button" onClick={() => setShowAddPet(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">毛孩名字</label>
                <input
                  required
                  value={newPetName}
                  onChange={(e) => setNewPetName(e.target.value)}
                  placeholder="例如：豆漿"
                  className="w-full rounded-xl border border-slate-200 bg-ivory-50 p-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">物種</label>
                  <select
                    value={newPetSpecies}
                    onChange={(e) => setNewPetSpecies(e.target.value as "cat" | "dog")}
                    className="w-full rounded-xl border border-slate-200 bg-ivory-50 p-2.5"
                  >
                    <option value="cat">貓咪 🐱</option>
                    <option value="dog">狗狗 🐶</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">品種</label>
                  <input
                    value={newPetBreed}
                    onChange={(e) => setNewPetBreed(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-ivory-50 p-2.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">年齡（歲）</label>
                  <input
                    type="number"
                    step="0.5"
                    value={newPetAge}
                    onChange={(e) => setNewPetAge(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-ivory-50 p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">體重（kg）</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPetWeight}
                    onChange={(e) => setNewPetWeight(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-ivory-50 p-2.5"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-2xl bg-tealcare-600 py-3 text-xs font-bold text-white hover:bg-tealcare-700 transition"
            >
              建立健康檔並開始使用
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
