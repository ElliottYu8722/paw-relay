"use client";

import React, { useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Download,
  FlaskConical,
  HeartPulse,
  LogOut,
  Pill,
  PlayCircle,
  Plus,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Stethoscope,
  X,
} from "lucide-react";
import { ChronicCareView } from "@/components/ChronicCareView";
import { DiaryAndLabsView } from "@/components/DiaryAndLabsView";
import { MedsAndFamilyView } from "@/components/MedsAndFamilyView";
import { PointsAndEduView } from "@/components/PointsAndEduView";
import { TriageView } from "@/components/TriageView";
import { VetWorkspaceView } from "@/components/VetWorkspaceView";
import { DEMO_MODE_ENABLED } from "@/lib/config";
import { OwnerTab, useAppStore } from "@/lib/store";
import { TRIAGE_PRESET_SCENARIOS } from "@/lib/triageEngine";

const PUBLIC_APP_URL = "https://elliottyu8722.github.io/paw-relay/";

const OWNER_TABS: {
  id: OwnerTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: "triage", label: "急診分級", shortLabel: "急診", icon: ShieldAlert },
  { id: "diary", label: "日記・血檢", shortLabel: "日記", icon: BookOpen },
  { id: "meds", label: "用藥・共享", shortLabel: "用藥", icon: Pill },
  { id: "chronic", label: "慢性病追蹤", shortLabel: "慢性病", icon: HeartPulse },
  { id: "points", label: "共好點數", shortLabel: "點數", icon: Award },
];

export function AppShell() {
  const {
    isDemoActive,
    enterDemoMode,
    exitDemoMode,
    mode,
    setMode,
    ownerTab,
    setOwnerTab,
    pets,
    activePet,
    setActivePetId,
    addPet,
    resetDemoData,
    triggerDemoScenario,
    toast,
    dismissToast,
  } = useAppStore();

  const [showAddPet, setShowAddPet] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [newPetName, setNewPetName] = useState("");
  const [newPetSpecies, setNewPetSpecies] = useState<"cat" | "dog">("cat");
  const [newPetBreed, setNewPetBreed] = useState("米克斯");
  const [newPetAge, setNewPetAge] = useState("4");
  const [newPetWeight, setNewPetWeight] = useState("4.8");
  const [newPetSex, setNewPetSex] = useState<"male" | "female">("male");

  const handleCreatePet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPetName.trim()) return;
    const ageNum = Number(newPetAge) || 3;
    const riskFactors: string[] = [];
    if (ageNum >= 10) riskFactors.push(`高齡（${ageNum} 歲）`);
    if (newPetSpecies === "cat" && newPetSex === "male") riskFactors.push("公貓（排尿異常高敏提醒）");

    addPet({
      name: newPetName.trim(),
      species: newPetSpecies,
      breed: newPetBreed.trim() || "米克斯",
      ageYears: ageNum,
      weightKg: Number(newPetWeight) || 4.5,
      neutered: true,
      sex: newPetSex,
      avatarEmoji: newPetName.trim().slice(0, 1),
      chronicConditions: [],
      allergies: ["無已知過敏"],
      highRiskFactors: riskFactors,
      primaryClinic: "待設定常用院所",
    });
    setNewPetName("");
    setShowAddPet(false);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(PUBLIC_APP_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-24 md:pb-12">
      {/* Isolated Demo Mode Active Ribbon */}
      {isDemoActive && (
        <div className="bg-zinc-950 text-white border-b border-zinc-800 px-4 py-2">
          <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-200">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              目前位於 <strong className="text-white">Demo 展示沙盒</strong>（顯示模擬毛孩與示範資料，不影響您的真實檔案）
            </span>
            <button
              onClick={exitDemoMode}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition"
            >
              <LogOut className="h-3 w-3" />
              離開 Demo・回到乾淨空間
            </button>
          </div>
        </div>
      )}

      {/* Frosted Minimalist Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand Identity */}
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-950 flex items-center justify-center text-white">
              <Activity className="h-4 w-4" strokeWidth={2} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-slate-950">
                  PawRelay
                </h1>
                <span className="text-[11px] font-medium text-slate-400">
                  毛護接力
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block">
                Veterinary Care Continuum & Clinical Evidence
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200/70">
              <button
                onClick={() => setMode("owner")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  mode === "owner"
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                飼主端
              </button>
              <button
                onClick={() => setMode("vet")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                  mode === "vet"
                    ? "bg-slate-950 text-white shadow-hairline"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.75} />
                獸醫師端
              </button>
            </div>

            <button
              onClick={() => setShowInstallModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-3.5 w-3.5 text-brand-700" strokeWidth={1.75} />
              <span className="hidden sm:inline">安裝 App</span>
            </button>

            {DEMO_MODE_ENABLED && (
              <button
                onClick={() => setShowDemoMenu(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  isDemoActive
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-dashed border-slate-300 bg-slate-50 text-slate-600 hover:border-slate-400 hover:text-slate-900"
                }`}
                title="競賽與簡報用 Demo 工具（正式上架可一鍵關閉）"
              >
                <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Demo</span>
              </button>
            )}
          </div>
        </div>

        {/* Pet Selector Row (ONLY shows user's real pets unless Demo Mode is active!) */}
        <div className="mx-auto max-w-5xl px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {pets.map((pet) => {
            const active = pet.id === activePet?.id;
            return (
              <button
                key={pet.id}
                onClick={() => setActivePetId(pet.id)}
                className={`shrink-0 inline-flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1 text-xs font-medium border transition ${
                  active
                    ? "bg-slate-950 text-white border-slate-950"
                    : "bg-white text-slate-700 border-slate-200/90 hover:border-slate-300"
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full text-[10px] font-semibold flex items-center justify-center ${
                    active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {pet.avatarEmoji.slice(0, 1)}
                </span>
                <span>{pet.name}</span>
                <span className="text-[10px] text-slate-400">
                  {pet.species === "cat" ? "貓" : "犬"}
                </span>
              </button>
            );
          })}
          <button
            onClick={() => setShowAddPet(true)}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
          >
            <Plus className="h-3 w-3" />
            {pets.length === 0 ? "建立我的第一隻毛孩" : "新增毛孩"}
          </button>
        </div>

        {/* Desktop Secondary Navigation */}
        {mode === "owner" && (
          <div className="hidden md:block border-t border-slate-100 bg-white">
            <div className="mx-auto max-w-5xl px-4 flex gap-1 py-1">
              {OWNER_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = ownerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setOwnerTab(tab.id)}
                    className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? "text-slate-950 bg-slate-100/80"
                        : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${active ? "text-brand-700" : "text-slate-400"}`}
                      strokeWidth={1.75}
                    />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-fade">
          <div
            className={`rounded-xl p-4 shadow-xl border flex items-start justify-between gap-3 ${
              toast.tone === "red"
                ? "bg-rose-600 text-white border-rose-500"
                : toast.tone === "amber"
                ? "bg-amber-600 text-white border-amber-500"
                : "bg-zinc-950 text-white border-zinc-800"
            }`}
          >
            <div className="text-xs space-y-0.5">
              <p className="font-semibold">{toast.title}</p>
              <p className="text-white/85 leading-relaxed">{toast.body}</p>
            </div>
            <button onClick={dismissToast} className="text-white/70 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6">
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

      {/* iOS-Style Frosted Bottom Tab Bar */}
      {mode === "owner" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/80 bg-white/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-5 px-2 py-1.5">
            {OWNER_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = ownerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setOwnerTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition ${
                    active ? "text-brand-700" : "text-slate-400"
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={active ? 2.2 : 1.75} />
                  <span className="text-[10px] font-semibold">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Isolated Demo Tools Modal (Completely hidden when NEXT_PUBLIC_DEMO_MODE=false) */}
      {DEMO_MODE_ENABLED && showDemoMenu && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-5 animate-fade max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                <h3 className="text-base font-semibold text-slate-950">Demo 展示沙盒選單</h3>
              </div>
              <button onClick={() => setShowDemoMenu(false)}>
                <X className="h-4 w-4 text-slate-400 hover:text-slate-700" />
              </button>
            </div>

            {/* Enter / Exit Full Demo Sandbox */}
            <div className="space-y-2">
              {!isDemoActive ? (
                <button
                  onClick={() => {
                    enterDemoMode();
                    setShowDemoMenu(false);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <PlayCircle className="h-4 w-4" />
                  載入完整 Demo 情境（3 隻模擬毛孩＋完整假資料）
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      resetDemoData();
                      setShowDemoMenu(false);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    還原示範資料
                  </button>
                  <button
                    onClick={() => {
                      exitDemoMode();
                      setShowDemoMenu(false);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    離開 Demo
                  </button>
                </div>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Demo 模式完全獨立於您的真實資料之外；所有模擬毛孩（布丁、麻糬、歐弟）、假家庭成員、假血檢與桃園示範院所皆僅於此模式顯示。
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                一鍵進入模擬急診案例（評審／錄影用）
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                {TRIAGE_PRESET_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => {
                      triggerDemoScenario(sc.id, sc.petId);
                      setShowDemoMenu(false);
                    }}
                    className="w-full bg-white px-3.5 py-2.5 text-left hover:bg-slate-50 transition flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          sc.tone === "red" ? "bg-rose-600" : "bg-emerald-600"
                        }`}
                      />
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {sc.label}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                        {sc.tag}
                      </span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100">
              正式產品發布時，將環境變數 <code className="font-mono text-slate-600">NEXT_PUBLIC_DEMO_MODE</code> 設為 <code className="font-mono text-slate-600">false</code> 即可完全移除此按鈕。
            </p>
          </div>
        </div>
      )}

      {/* Install & Share Public App Modal */}
      {showInstallModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-5 animate-fade">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                <h3 className="text-base font-semibold text-slate-950">安裝與分享 PawRelay App</h3>
              </div>
              <button onClick={() => setShowInstallModal(false)}>
                <X className="h-4 w-4 text-slate-400 hover:text-slate-700" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                公開使用網址（所有人可直接開啟與安裝）
              </p>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                <span className="flex-1 truncate text-xs font-mono text-slate-700 px-1.5">
                  {PUBLIC_APP_URL}
                </span>
                <button
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? "已複製" : "複製"}
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900">iPhone（iOS Safari 直接安裝）</p>
                <p>用 Safari 開啟上方網址 → 點擊底部「分享」圖示 → 選擇「加入主畫面」，即可成為獨立全螢幕 iOS App。</p>
              </div>
              <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2">
                <p className="font-semibold text-slate-900">Android（Chrome 安裝或下載獨立 APK）</p>
                <p>用 Chrome 開啟網址 → 點選右上角「安裝應用程式」，或直接下載獨立編譯的 Android `.apk` 安裝檔：</p>
                <a
                  href="https://github.com/ElliottYu8722/paw-relay/releases/latest/download/PawRelay-Android.apk"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  下載 PawRelay-Android.apk
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Pet Modal */}
      {showAddPet && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePet}
            className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-950">新增毛孩健康檔</h3>
              <button type="button" onClick={() => setShowAddPet(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">寵物名稱</label>
                <input
                  required
                  value={newPetName}
                  onChange={(e) => setNewPetName(e.target.value)}
                  placeholder="例如：豆漿"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">物種</label>
                  <select
                    value={newPetSpecies}
                    onChange={(e) => setNewPetSpecies(e.target.value as "cat" | "dog")}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <option value="cat">貓</option>
                    <option value="dog">犬</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">性別</label>
                  <select
                    value={newPetSex}
                    onChange={(e) => setNewPetSex(e.target.value as "male" | "female")}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <option value="male">公</option>
                    <option value="female">母</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">品種</label>
                  <input
                    value={newPetBreed}
                    onChange={(e) => setNewPetBreed(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">年齡（歲）</label>
                  <input
                    type="number"
                    step="0.5"
                    value={newPetAge}
                    onChange={(e) => setNewPetAge(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">體重（kg）</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPetWeight}
                    onChange={(e) => setNewPetWeight(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              建立健康檔
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
