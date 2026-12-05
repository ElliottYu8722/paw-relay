"use client";

import React, { useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  Cat,
  Check,
  ChevronRight,
  Copy,
  Database,
  Dog,
  Download,
  FlaskConical,
  HeartPulse,
  LogOut,
  Pencil,
  Pill,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CareTrackersView } from "@/components/CareTrackersView";
import { DiaryAndLabsView } from "@/components/DiaryAndLabsView";
import { MedsAndFamilyView } from "@/components/MedsAndFamilyView";
import { PointsAndEduView } from "@/components/PointsAndEduView";
import { TriageView } from "@/components/TriageView";
import { VetWorkspaceView } from "@/components/VetWorkspaceView";
import { DEMO_MODE_ENABLED } from "@/lib/config";
import { computeHighRiskFactors, inferSpeciesFromBreed } from "@/lib/petUtils";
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
  { id: "trackers", label: "照護追蹤", shortLabel: "追蹤", icon: HeartPulse },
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
    updatePet,
    deletePet,
    resetDemoData,
    triggerDemoScenario,
    exportWorkspaceJson,
    importWorkspaceJson,
    clearAllLocalData,
    toast,
    dismissToast,
  } = useAppStore();

  const [showPetModal, setShowPetModal] = useState(false);
  const [editingPetId, setEditingPetId] = useState<string | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const [showDataModal, setShowDataModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [petSpeciesAutoHint, setPetSpeciesAutoHint] = useState<string | null>(null);
  const [petForm, setPetForm] = useState({
    name: "",
    species: "cat" as "cat" | "dog",
    breed: "米克斯",
    age: "4",
    weight: "4.8",
    sex: "male" as "male" | "female",
    neutered: true,
    chronicText: "",
    allergyText: "",
    primaryClinic: "",
  });

  const openAddPet = () => {
    setEditingPetId(null);
    setPetSpeciesAutoHint(null);
    setPetForm({
      name: "",
      species: "cat",
      breed: "米克斯",
      age: "3",
      weight: "4.5",
      sex: "male",
      neutered: true,
      chronicText: "",
      allergyText: "",
      primaryClinic: "",
    });
    setShowPetModal(true);
  };

  const openEditPet = () => {
    if (!activePet) return;
    setEditingPetId(activePet.id);
    setPetSpeciesAutoHint(null);
    setPetForm({
      name: activePet.name,
      species: activePet.species,
      breed: activePet.breed,
      age: String(activePet.ageYears),
      weight: String(activePet.weightKg),
      sex: activePet.sex,
      neutered: activePet.neutered,
      chronicText: activePet.chronicConditions.join("、"),
      allergyText: activePet.allergies.join("、"),
      primaryClinic: activePet.primaryClinic,
    });
    setShowPetModal(true);
  };

  const handlePetBreedChange = (value: string) => {
    const inferred = inferSpeciesFromBreed(value);
    setPetForm((prev) => {
      if (inferred && inferred !== prev.species) {
        setPetSpeciesAutoHint(
          inferred === "dog"
            ? "已依品種關鍵字自動切換為「犬」"
            : "已依品種關鍵字自動切換為「貓」"
        );
        return { ...prev, breed: value, species: inferred };
      }
      return { ...prev, breed: value };
    });
  };

  const handleSubmitPet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!petForm.name.trim()) return;
    const ageNum = Number(petForm.age) || 1;
    const chronics = petForm.chronicText
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const allergies = petForm.allergyText
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const riskFactors = computeHighRiskFactors({
      species: petForm.species,
      sex: petForm.sex,
      ageYears: ageNum,
      chronicConditions: chronics,
    });

    const payload = {
      name: petForm.name.trim(),
      species: petForm.species,
      breed: petForm.breed.trim() || "米克斯",
      ageYears: ageNum,
      weightKg: Number(petForm.weight) || 4.0,
      neutered: petForm.neutered,
      sex: petForm.sex,
      avatarEmoji: petForm.name.trim().slice(0, 1),
      chronicConditions: chronics,
      allergies: allergies.length ? allergies : ["無已知過敏"],
      highRiskFactors: riskFactors,
      primaryClinic: petForm.primaryClinic.trim() || "待設定常用院所",
    };

    if (editingPetId) {
      updatePet(editingPetId, payload);
    } else {
      addPet(payload);
    }
    setShowPetModal(false);
    setEditingPetId(null);
    setPetSpeciesAutoHint(null);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(PUBLIC_APP_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadBackup = () => {
    const json = exportWorkspaceJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `PawRelay-備份-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (importWorkspaceJson(String(reader.result))) {
        setShowDataModal(false);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-24 md:pb-12">
      {/* Isolated Demo Mode Active Ribbon */}
      {isDemoActive && (
        <div className="bg-zinc-950 text-white border-b border-zinc-800 px-4 py-2 print:hidden">
          <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-200">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              目前位於 <strong className="text-white">Demo 展示沙盒</strong>（模擬資料不影響您的真實檔案）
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
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md print:hidden">
        <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand Identity */}
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-950 flex items-center justify-center text-white">
              <Activity className="h-4 w-4" strokeWidth={2} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-slate-950">PawRelay</h1>
                <span className="text-[11px] font-medium text-slate-400">毛護接力</span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block">
                Veterinary Care Continuum & Clinical Evidence
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200/70">
              <button
                onClick={() => setMode("owner")}
                className={`rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition ${
                  mode === "owner"
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                飼主端
              </button>
              <button
                onClick={() => setMode("vet")}
                className={`rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition inline-flex items-center gap-1 ${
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
              onClick={() => setShowDataModal(true)}
              title="資料備份、還原與列印病歷"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <Database className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.75} />
              <span className="hidden md:inline">資料與備份</span>
            </button>

            <button
              onClick={() => setShowInstallModal(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-3.5 w-3.5 text-brand-700" strokeWidth={1.75} />
              <span className="hidden sm:inline">安裝</span>
            </button>

            {DEMO_MODE_ENABLED && (
              <button
                onClick={() => setShowDemoMenu(true)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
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

        {/* Pet Selector Row + Edit Active Pet */}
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
          {activePet && (
            <button
              onClick={openEditPet}
              title="編輯目前寵物資料、體重與病史"
              className="shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
            >
              <Pencil className="h-3 w-3" />
              編輯檔案
            </button>
          )}
          <button
            onClick={openAddPet}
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
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-fade print:hidden">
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
            {ownerTab === "trackers" && <CareTrackersView />}
            {ownerTab === "points" && <PointsAndEduView />}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      {mode === "owner" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/80 bg-white/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)] print:hidden">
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

      {/* Data Backup / Restore / Print / Privacy Modal */}
      {showDataModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-brand-700" />
                <h3 className="text-base font-semibold text-slate-950">資料備份、列印與隱私管理</h3>
              </div>
              <button onClick={() => setShowDataModal(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              您的真實資料儲存於本機裝置（文字存於 LocalStorage、照片存於 IndexedDB），不上傳至第三方伺服器。換手機前建議匯出 JSON 備份。
            </p>

            <div className="space-y-2.5 text-xs">
              <button
                onClick={handleDownloadBackup}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 font-semibold text-white hover:bg-slate-800 transition"
              >
                <Download className="h-4 w-4" />
                匯出完整病歷備份檔 (.json)
              </button>

              <label className="w-full cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 font-semibold text-slate-800 hover:bg-slate-50 transition">
                <Upload className="h-4 w-4 text-brand-700" />
                <span>從備份檔還原資料 (.json)</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>

              <button
                onClick={() => {
                  setShowDataModal(false);
                  setTimeout(() => window.print(), 150);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 font-semibold text-slate-800 hover:bg-slate-100 transition"
              >
                <Printer className="h-4 w-4 text-slate-600" />
                列印目前畫面／另存 PDF 提供獸醫師
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                onClick={() => {
                  if (window.confirm("確定要永久清除本機所有寵物檔案、文字紀錄與照片？此操作無法復原。")) {
                    clearAllLocalData();
                    setShowDataModal(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                永久清除本機所有個資與照片
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Isolated Demo Tools Modal */}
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
                Demo 模式完全獨立於您的真實資料之外；所有模擬毛孩、假家庭成員、假血檢與桃園示範院所皆僅於此模式顯示。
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
                      <span className="text-xs font-medium text-slate-800 truncate">{sc.label}</span>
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
                公開使用網址（離線快取已啟用）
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
                <p>用 Chrome 開啟網址 → 點選右上角「安裝應用程式」，或直接下載獨立編譯的 Android `.apk`：</p>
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

      {/* Add / Edit / Delete Pet Modal */}
      {showPetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitPet}
            className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-950">
                {editingPetId ? "編輯寵物健康檔" : "新增毛孩健康檔"}
              </h3>
              <button type="button" onClick={() => setShowPetModal(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {/* Prominent Species Segmented Toggle */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="font-semibold text-slate-800">物種（請確認貓／犬） *</label>
                  {petSpeciesAutoHint && (
                    <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                      {petSpeciesAutoHint}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="寵物物種">
                  {[
                    { id: "cat" as const, label: "貓", sub: "Feline", icon: Cat },
                    { id: "dog" as const, label: "犬", sub: "Canine", icon: Dog },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = petForm.species === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setPetForm((prev) => ({ ...prev, species: opt.id }));
                          setPetSpeciesAutoHint(null);
                        }}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                          active
                            ? "bg-slate-950 text-white border-slate-950 shadow-hairline"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`h-7 w-7 rounded-lg flex items-center justify-center ${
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
                          className={`h-4 w-4 rounded-full flex items-center justify-center border ${
                            active
                              ? "bg-brand-600 border-brand-500 text-white"
                              : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">寵物名稱 *</label>
                <input
                  required
                  value={petForm.name}
                  onChange={(e) => setPetForm({ ...petForm, name: e.target.value })}
                  placeholder="例如：豆漿"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">品種</label>
                  <input
                    value={petForm.breed}
                    onChange={(e) => handlePetBreedChange(e.target.value)}
                    placeholder="例：台灣土狗、柴犬、美短"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">性別</label>
                  <select
                    value={petForm.sex}
                    onChange={(e) => setPetForm({ ...petForm, sex: e.target.value as "male" | "female" })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <option value="male">公</option>
                    <option value="female">母</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">年齡（歲）</label>
                  <input
                    type="number"
                    step="0.5"
                    value={petForm.age}
                    onChange={(e) => setPetForm({ ...petForm, age: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">最新體重（kg）</label>
                  <input
                    type="number"
                    step="0.1"
                    value={petForm.weight}
                    onChange={(e) => setPetForm({ ...petForm, weight: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={petForm.neutered}
                  onChange={(e) => setPetForm({ ...petForm, neutered: e.target.checked })}
                />
                已絕育
              </label>
              <div>
                <label className="block font-medium text-slate-700 mb-1">既有病史／診斷（頓號分隔，選填）</label>
                <input
                  value={petForm.chronicText}
                  onChange={(e) => setPetForm({ ...petForm, chronicText: e.target.value })}
                  placeholder="例：糖尿病、慢性腎病、心臟病"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">藥物過敏史（頓號分隔，選填）</label>
                <input
                  value={petForm.allergyText}
                  onChange={(e) => setPetForm({ ...petForm, allergyText: e.target.value })}
                  placeholder="例：無已知過敏"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">常用動物醫院（選填）</label>
                <input
                  value={petForm.primaryClinic}
                  onChange={(e) => setPetForm({ ...petForm, primaryClinic: e.target.value })}
                  placeholder="例如：○○動物醫院"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                {editingPetId ? "儲存變更" : "建立健康檔"}
              </button>
              {editingPetId && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`確定要刪除「${petForm.name}」及其所有關聯紀錄嗎？`)) {
                      deletePet(editingPetId);
                      setShowPetModal(false);
                      setEditingPetId(null);
                    }
                  }}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                >
                  刪除
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
