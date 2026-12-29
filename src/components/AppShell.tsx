"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  Cat,
  Check,
  ChevronRight,
  ClipboardList,
  Copy,
  Crown,
  Database,
  Dog,
  Download,
  FlaskConical,
  FolderOpen,
  Handshake,
  HeartPulse,
  KeyRound,
  LogOut,
  Moon,
  MoreHorizontal,
  Pencil,
  Pill,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Stethoscope,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { BreedPicker } from "@/components/BreedPicker";
import { CareTrackersView } from "@/components/CareTrackersView";
import { ClinicDeskView } from "@/components/ClinicDeskView";
import { ConnectAndChatView } from "@/components/ConnectAndChatView";
import { LoginGate } from "@/components/LoginGate";
import { DiaryAndLabsView } from "@/components/DiaryAndLabsView";
import { ImagingReportsView } from "@/components/ImagingReportsView";
import { MedsAndFamilyView } from "@/components/MedsAndFamilyView";
import { Modal } from "@/components/Modal";
import { PointsAndEduView } from "@/components/PointsAndEduView";
import { TriageView } from "@/components/TriageView";
import { VetWorkspaceView } from "@/components/VetWorkspaceView";
import { VisitDateOverview } from "@/components/VisitDateOverview";
import { getStoredGeminiKey, setStoredGeminiKey } from "@/lib/ai/smartClient";
import { listDeliveries } from "@/lib/cloud/client";
import { DEMO_CLINIC_LOGINS } from "@/lib/cloud/seed";
import { useCloudSession } from "@/lib/cloud/session";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import type { VetImagingSyncBatch } from "@/components/ImagingReportsView";
import { DEMO_MODE_ENABLED } from "@/lib/config";
import { loggedInRoleChrome } from "@/lib/roleLock";
import { computeHighRiskFactors, inferSpeciesFromBreed } from "@/lib/petUtils";
import { OwnerTab, useAppStore } from "@/lib/store";
import { applyTheme, THEME_KEY, ThemeChoice } from "@/lib/theme";
import { TRIAGE_PRESET_SCENARIOS } from "@/lib/triageEngine";

const PUBLIC_APP_URL = "https://elliottyu8722.github.io/paw-relay/";

function ShellToast({
  toast,
  onDismiss,
}: {
  toast: { title: string; body: string; tone: "teal" | "red" | "amber" };
  onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="toast-fixed fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-[90] animate-fade print:hidden"
    >
      <div
        className={`rounded-xl p-4 shadow-xl border flex items-start justify-between gap-3 ${
          toast.tone === "red"
            ? "bg-rose-600 text-white border-rose-500"
            : toast.tone === "amber"
            ? "bg-amber-600 text-white border-amber-500"
            : "bg-zinc-950 text-white border-zinc-800"
        }`}
      >
        <div className="min-w-0 text-xs space-y-0.5">
          <p className="font-semibold">{toast.title}</p>
          {toast.body ? <p className="text-white/90 leading-snug">{toast.body}</p> : null}
        </div>
        <button type="button" onClick={onDismiss} className="text-white/70 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

type OwnerNavGroupId = "triage" | "records" | "care" | "connect" | "points";

const OWNER_NAV_GROUPS: {
  id: OwnerNavGroupId;
  label: string;
  shortLabel: string;
  defaultTab: OwnerTab;
  tabs: OwnerTab[];
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: "triage", label: "急診", shortLabel: "急診", defaultTab: "triage", tabs: ["triage"], icon: ShieldAlert },
  { id: "records", label: "病歷", shortLabel: "病歷", defaultTab: "records", tabs: ["records", "imaging"], icon: BookOpen },
  { id: "care", label: "照護", shortLabel: "照護", defaultTab: "diary", tabs: ["diary", "meds", "trackers"], icon: HeartPulse },
  { id: "connect", label: "醫病", shortLabel: "醫病", defaultTab: "connect", tabs: ["connect"], icon: Handshake },
  { id: "points", label: "點數", shortLabel: "點數", defaultTab: "points", tabs: ["points"], icon: Award },
];

function groupForOwnerTab(tab: OwnerTab): OwnerNavGroupId {
  if (tab === "records" || tab === "imaging") return "records";
  if (tab === "diary" || tab === "meds" || tab === "trackers") return "care";
  return tab;
}

export function AppShell() {
  const {
    isDemoActive,
    enterDemoMode,
    exitDemoMode,
    setMode,
    logout,
    ownerTab,
    setOwnerTab,
    pets,
    activePet,
    setActivePetId,
    unreadOwnerCount,
    unreadLabsAndVisitsCount,
    unreadImagingCount,
    bloodTests,
    visits,
    readCloudDeliveryIds,
    addPet,
    updatePet,
    deletePet,
    resetDemoData,
    triggerDemoScenario,
    ingestCloudImagingReports,
    exportWorkspaceJson,
    importWorkspaceJson,
    clearAllLocalData,
    showToast,
    toast,
    dismissToast,
  } = useAppStore();
  const session = useCloudSession();
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [recordsView, setRecordsView] = useState<"overview" | "blood" | "visits">("blood");

  // Cross-device zero-QR cloud auto-sync for Vet -> Owner Imaging / DICOM deliveries
  const ownerCloudSync = useCloudPoll(
    session.ready && session.role === "owner" && Boolean(activePet?.id),
    `owner-sync:${activePet?.id || "none"}`,
    () => (activePet?.id ? listDeliveries("owner", activePet.id) : Promise.resolve([]))
  );

  useEffect(() => {
    if (!ownerCloudSync.data || ownerCloudSync.data.length === 0) return;
    const incomingBatches: VetImagingSyncBatch[] = [];
    for (const del of ownerCloudSync.data) {
      if (del.kind !== "imaging" || !del.payload || typeof del.payload !== "object") continue;
      const batches = (del.payload as { imagingBatches?: unknown }).imagingBatches;
      if (Array.isArray(batches)) {
        for (const b of batches) {
          if (b && typeof b === "object" && Array.isArray((b as VetImagingSyncBatch).photos)) {
            incomingBatches.push(b as VetImagingSyncBatch);
          }
        }
      }
    }
    if (incomingBatches.length > 0) {
      ingestCloudImagingReports(incomingBatches);
    }
  }, [ownerCloudSync.data, ingestCloudImagingReports]);

  const unreadCloudMessageCount = (ownerCloudSync.data || []).filter(
    (d) =>
      d.petId === activePet?.id &&
      d.senderRole !== "owner" &&
      !d.readAt &&
      !readCloudDeliveryIds[d.id]
  ).length;
  const totalUnreadOwnerCount = unreadOwnerCount + unreadCloudMessageCount;

  const unreadBloodCount = activePet
    ? bloodTests.filter((b) => b.petId === activePet.id && b.unreadByOwner).length
    : 0;
  const unreadVisitCount = activePet
    ? visits.filter((v) => v.petId === activePet.id && v.unreadByOwner).length
    : 0;

  useEffect(() => {
    if (ownerTab === "records") {
      setRecordsView((prev) => (prev === "overview" ? "blood" : prev));
    }
  }, [ownerTab, activePet?.id]);

  const [showPetModal, setShowPetModal] = useState(false);
  const [editingPetId, setEditingPetId] = useState<string | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const [showDataModal, setShowDataModal] = useState(false);
  const [showBusinessModal, setShowBusinessModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Dark / Light Theme State
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>("light");

  // Optional Gemini API Key for live AI demos on GitHub Pages
  const [geminiKeyDraft, setGeminiKeyDraft] = useState("");

  const [petSpeciesAutoHint, setPetSpeciesAutoHint] = useState<string | null>(null);
  const [petForm, setPetForm] = useState({
    name: "",
    species: "cat" as "cat" | "dog",
    breed: "米克斯貓",
    age: "4",
    weight: "4.8",
    bcsScore: 5,
    sex: "male" as "male" | "female",
    neutered: true,
    chronicText: "",
    allergyText: "",
    primaryClinic: "",
  });

  useEffect(() => {
    try {
      const savedTheme = (localStorage.getItem(THEME_KEY) as ThemeChoice | null) || "light";
      setThemeChoice(savedTheme);
      const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
      applyTheme(savedTheme, prefersDark);
    } catch {
      // ignore
    }
    setGeminiKeyDraft(getStoredGeminiKey());
  }, []);

  useEffect(() => {
    if (session.role === "owner" || session.role === "vet") setMode(session.role);
  }, [session.role, setMode]);

  useEffect(() => {
    const root = document.documentElement;
    const isProConsole =
      session.ready &&
      !session.gateOpen &&
      (session.role === "clinic" || session.role === "vet");
    if (isProConsole && session.role) {
      root.dataset.workspaceRole = session.role;
    } else {
      delete root.dataset.workspaceRole;
    }
    return () => {
      delete root.dataset.workspaceRole;
    };
  }, [session.ready, session.role, session.gateOpen]);

  const handleToggleTheme = () => {
    const next: ThemeChoice = themeChoice === "dark" ? "light" : "dark";
    setThemeChoice(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
    applyTheme(next, false);
  };

  const openAddPet = () => {
    setEditingPetId(null);
    setPetSpeciesAutoHint(null);
    setPetForm({
      name: "",
      species: "cat",
      breed: "米克斯貓",
      age: "3",
      weight: "4.5",
      bcsScore: 5,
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
      species: activePet.species === "dog" ? "dog" : "cat",
      breed: activePet.breed || "米克斯",
      age: String(activePet.ageYears),
      weight: String(activePet.weightKg),
      bcsScore: activePet.bcsScore || 5,
      sex: activePet.sex,
      neutered: Boolean(activePet.neutered),
      chronicText: activePet.chronicConditions.join("、"),
      allergyText: activePet.allergies.join("、"),
      primaryClinic: activePet.primaryClinic,
    });
    setShowPetModal(true);
  };

  const handlePetBreedChange = (value: string) => {
    const inferred = inferSpeciesFromBreed(value);
    setPetForm((prev) => {
      if ((inferred === "cat" || inferred === "dog") && inferred !== prev.species) {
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
      bcsScore: petForm.bcsScore,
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

  const showWorkspace = session.ready && Boolean(session.role) && !session.gateOpen;
  const activeOwnerGroup = groupForOwnerTab(ownerTab);
  const roleChrome = session.role
    ? loggedInRoleChrome({
        role: session.role,
        vetName: session.vet?.vetName,
        doctorCode: session.vet?.doctorCode,
        clinicName: DEMO_CLINIC_LOGINS.find((clinic) => clinic.id === session.clinicId)?.name,
      })
    : null;

  return (
    <div className="app-shell min-h-screen flex flex-col bg-slate-50">
      {/* Isolated Demo Mode Active Ribbon */}
      {isDemoActive && (
        <div className="bg-zinc-950 text-white border-b border-zinc-800 px-4 py-1.5 print:hidden">
          <div className="mx-auto max-w-5xl flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-200 truncate">
              <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
              <span className="truncate">
                <strong className="text-white">Demo 沙盒</strong>（模擬資料，不影響真實檔案）
              </span>
            </span>
            <button
              onClick={exitDemoMode}
              className="shrink-0 inline-flex items-center gap-1 rounded-md bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition"
            >
              <LogOut className="h-3 w-3" />
              離開 Demo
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
            </div>
          </div>

          {/* Right Controls (Decluttered) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {showWorkspace && roleChrome && (
              <>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    session.role === "vet"
                      ? "bg-slate-950 text-white"
                      : session.role === "clinic"
                      ? "bg-rose-700 text-white"
                      : "border border-brand-200 bg-brand-50 text-brand-800"
                  }`}
                >
                  {session.role === "vet" ? <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.75} /> : null}
                  {session.role === "clinic" ? <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} /> : null}
                  {roleChrome.badge}
                  {session.role === "owner" && totalUnreadOwnerCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {totalUnreadOwnerCount}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    session.logout();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {roleChrome.logoutLabel}
                </button>
              </>
            )}

            <button
              onClick={handleToggleTheme}
              title={themeChoice === "dark" ? "切換淺色模式" : "切換深色護眼模式"}
              aria-label="切換深淺色外觀"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 transition"
            >
              {themeChoice === "dark" ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-600" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMoreMenu((open) => !open)}
                aria-label="更多設定與工具"
                aria-expanded={showMoreMenu}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                <MoreHorizontal className="h-3.5 w-3.5 text-slate-600" />
                <span className="hidden sm:inline">設定</span>
              </button>
              {showMoreMenu && (
                <>
                  <button
                    type="button"
                    aria-label="關閉選單"
                    onClick={() => setShowMoreMenu(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowDataModal(true);
                      }}
                      className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Database className="h-3.5 w-3.5 text-slate-500" />
                      資料備份與 AI 設定
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowInstallModal(true);
                      }}
                      className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5 text-brand-700" />
                      安裝至手機桌面
                    </button>
                    {DEMO_MODE_ENABLED && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setShowDemoMenu(true);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FlaskConical className="h-3.5 w-3.5 text-amber-600" />
                        Demo 展示工具
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowBusinessModal(true);
                      }}
                      className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Crown className="h-3.5 w-3.5 text-brand-700" />
                      方案與院所合作
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Owner-only pet switcher bar */}
        {showWorkspace && session.role === "owner" && (
          <div className="mx-auto max-w-5xl px-4 pb-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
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
                  <span className="text-[10px] text-slate-400">{pet.species === "cat" ? "貓" : "犬"}</span>
                </button>
              );
            })}
            {activePet && (
              <button
                onClick={openEditPet}
                title="編輯目前寵物資料、品種、體重與病史"
                className="shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
              >
                <Pencil className="h-3 w-3" />
                編輯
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
        )}

        {/* Owner 5-tab Desktop Navigation */}
        {showWorkspace && session.role === "owner" && (
          <div className="hidden md:block border-t border-slate-100 bg-white">
            <div className="mx-auto max-w-5xl px-4 flex gap-1 py-1">
              {OWNER_NAV_GROUPS.map((group) => {
                const Icon = group.icon;
                const active = activeOwnerGroup === group.id;
                const badgeCount =
                  group.id === "records"
                    ? unreadLabsAndVisitsCount + unreadImagingCount
                    : group.id === "connect"
                    ? unreadCloudMessageCount
                    : 0;
                return (
                  <button
                    key={group.id}
                    onClick={() => {
                      if (group.id === "records") setRecordsView("blood");
                      setOwnerTab(group.defaultTab);
                    }}
                    className={`relative flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                      active
                        ? "text-slate-950 bg-slate-100/90"
                        : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${active ? "text-brand-700" : "text-slate-400"}`}
                      strokeWidth={1.75}
                    />
                    <span>{group.label}</span>
                    {badgeCount > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {toast && <ShellToast toast={toast} onDismiss={dismissToast} />}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 md:pb-12">
        {!session.ready ? null : !showWorkspace ? (
          <LoginGate />
        ) : session.role === "clinic" ? (
          <ClinicDeskView />
        ) : session.role === "vet" ? (
          <VetWorkspaceView />
        ) : (
          <div className="space-y-4">
            {/* Sub-tab switcher for grouped owner sections (single flat level) */}
            {activeOwnerGroup === "records" && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-200/70 p-1 text-xs w-full sm:w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab("records");
                    setRecordsView("overview");
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "records" && recordsView === "overview"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Activity className="h-3.5 w-3.5 text-brand-700" />
                  依日期總覽
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab("records");
                    setRecordsView("blood");
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "records" && recordsView === "blood"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5 text-brand-700" />
                  血檢
                  {unreadBloodCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadBloodCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab("records");
                    setRecordsView("visits");
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "records" && recordsView === "visits"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ClipboardList className="h-3.5 w-3.5 text-brand-700" />
                  就診摘要
                  {unreadVisitCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadVisitCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecordsView("blood");
                    setOwnerTab("imaging");
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "imaging"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5 text-brand-700" />
                  影像＆DICOM
                  {unreadImagingCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadImagingCount}
                    </span>
                  )}
                </button>
              </div>
            )}

            {activeOwnerGroup === "care" && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-200/70 p-1 text-xs w-full sm:w-fit">
                <button
                  type="button"
                  onClick={() => setOwnerTab("diary")}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "diary"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5 text-brand-700" />
                  健康日記
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab("meds")}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "meds"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Pill className="h-3.5 w-3.5 text-brand-700" />
                  用藥・疫苗
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerTab("trackers")}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    ownerTab === "trackers"
                      ? "bg-white text-slate-950 shadow-hairline"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <HeartPulse className="h-3.5 w-3.5 text-brand-700" />
                  照護追蹤・呼吸
                </button>
              </div>
            )}

            {ownerTab === "triage" && <TriageView />}
            {ownerTab === "records" && recordsView === "overview" && (
              <VisitDateOverview
                role="owner"
                onJumpToLabs={() => {
                  setOwnerTab("records");
                  setRecordsView("blood");
                }}
                onJumpToImaging={() => {
                  setRecordsView("blood");
                  setOwnerTab("imaging");
                }}
              />
            )}
            {ownerTab === "records" && recordsView === "blood" && <DiaryAndLabsView mode="blood" />}
            {ownerTab === "records" && recordsView === "visits" && <DiaryAndLabsView mode="visits" />}
            {ownerTab === "imaging" && <ImagingReportsView role="owner" />}
            {ownerTab === "diary" && <DiaryAndLabsView mode="diary" />}
            {ownerTab === "meds" && <MedsAndFamilyView />}
            {ownerTab === "trackers" && <CareTrackersView />}
            {ownerTab === "connect" && <ConnectAndChatView />}
            {ownerTab === "points" && <PointsAndEduView />}
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (5 Clean Columns) */}
      {showWorkspace && session.role === "owner" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] print:hidden">
          <div className="grid grid-cols-5 px-2 py-1.5">
            {OWNER_NAV_GROUPS.map((group) => {
              const Icon = group.icon;
              const active = activeOwnerGroup === group.id;
              const badgeCount =
                group.id === "records"
                  ? unreadLabsAndVisitsCount + unreadImagingCount
                  : group.id === "connect"
                  ? unreadCloudMessageCount
                  : 0;
              return (
                <button
                  key={group.id}
                  onClick={() => {
                    if (group.id === "records") setRecordsView("blood");
                    setOwnerTab(group.defaultTab);
                  }}
                  className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition ${
                    active ? "text-brand-700" : "text-slate-400"
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={active ? 2.2 : 1.75} />
                  <span className="text-[11px] font-semibold">{group.shortLabel}</span>
                  {badgeCount > 0 && (
                    <span className="absolute top-1 right-3 h-2 w-2 rounded-full bg-rose-600" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Commercial SaaS & O2O Business Model Modal */}
      <Modal
        open={showBusinessModal}
        onClose={() => setShowBusinessModal(false)}
        maxWidthClass="max-w-2xl"
        headerIcon={<Crown className="h-4 w-4 text-brand-700" />}
        eyebrow="Commercial SaaS & B2B2C Ecosystem"
        title="PawRelay 毛護接力｜商業化訂閱與動物醫院 SaaS 合作方案"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            PawRelay 以「免費急診事前分級＋居家用藥護照」快速獲取高黏著度飼主，並透過<strong>飼主進階家庭雲端訂閱</strong>與<strong>動物醫院診間自動化 SaaS（血檢 PDF 轉表格、一鍵診後白話摘要推送、24H 急診量能導流）</strong>建立雙引擎永續營收。
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <span className="plan-badge-basic rounded px-2 py-0.5 text-[10px] font-semibold">
                  飼主基礎版
                </span>
                <h4 className="text-sm font-bold text-slate-950">PawRelay Free</h4>
                <p className="text-lg font-bold text-slate-900 tabular-nums">NT$ 0 / 永久免費</p>
                <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
                  <li>急診事前分級與 30 秒交接單</li>
                  <li>Fecal Score 1–7 與尿量健康日記</li>
                  <li>用藥時間點排程、預防針驅蟲護照</li>
                  <li>接收合作獸醫院傳送之血檢與診後摘要</li>
                </ul>
              </div>
              <span className="plan-status-current block text-center rounded-lg py-1.5 text-[11px] font-semibold">
                目前啟用中
              </span>
            </div>

            <div className="rounded-xl border-2 border-brand-600 bg-brand-50/30 p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <span className="rounded bg-brand-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                  多寵家庭進階訂閱
                </span>
                <h4 className="text-sm font-bold text-slate-950">PawRelay Care+</h4>
                <p className="text-lg font-bold text-brand-800 tabular-nums">NT$ 99 / 月</p>
                <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
                  <li>跨裝置即時家庭雲端同步（不限成員）</li>
                  <li>無限次數血檢報告 OCR 與長期趨勢匯出</li>
                  <li>慢性病（腎病／糖尿病／癲癇）專科月報 PDF</li>
                  <li>共好點數兌換合作品牌營養品優先資格</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  showToast("已登記早鳥意願", "開通時會寄早鳥優惠碼。");
                  setShowBusinessModal(false);
                }}
                className="w-full rounded-lg bg-brand-700 py-2 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
              >
                預約 Care+ 早鳥方案
              </button>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950 text-white p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <Building2 className="h-3 w-3" /> B2B 動物醫院 SaaS
                </span>
                <h4 className="text-sm font-bold">Clinic Pro 診間協作版</h4>
                <p className="text-lg font-bold text-emerald-400 tabular-nums">NT$ 1,980 / 月 / 院</p>
                <ul className="space-y-1 text-[11px] text-zinc-300 list-disc pl-4">
                  <li>IDEXX 血檢 PDF／掃描件秒轉結構化表格並直傳飼主</li>
                  <li>AI 一鍵生成白話診後衛教摘要＋自動回診提醒（提升回診率 30%+）</li>
                  <li>24H 急診即時收治燈號曝光與精準事前交接（省下櫃檯 10 分鐘問診）</li>
                  <li>JAVMA / JVIM 最新實證文獻診間快速檢索</li>
                </ul>
              </div>
              {session.role === "vet" && (
                <button
                  type="button"
                  onClick={() => setShowBusinessModal(false)}
                  className="w-full rounded-lg bg-white py-2 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200 transition"
                >
                  返回診間
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Data Backup / Restore / Print / Optional Gemini Key / Privacy Modal */}
      <Modal
        open={showDataModal}
        onClose={() => setShowDataModal(false)}
        headerIcon={<Database className="h-4 w-4 text-brand-700" />}
        title="資料備份、AI 設定與隱私管理"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500 leading-relaxed">
            您的真實資料儲存於本機裝置（文字存於 LocalStorage、照片存於 IndexedDB），不上傳至第三方伺服器。換手機前建議匯出 JSON 備份。
          </p>

          {/* Optional Gemini Key for Live AI on Static GitHub Pages */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-brand-700" />
              選填：本機 Gemini API Key（比賽現場展示即時 AI 診後摘要用）
            </p>
            <p className="text-[11px] text-slate-500">
              未填寫時系統會自動使用內建臨床結構化白話摘要引擎（離線 100% 可用）；若填入您自己的 Gemini API Key，將僅存於此瀏覽器本機並啟用即時 LLM 生成。
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={geminiKeyDraft}
                onChange={(e) => setGeminiKeyDraft(e.target.value)}
                placeholder="AIzaSy...（可留空，預設使用內建離線引擎）"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setStoredGeminiKey(geminiKeyDraft);
                  showToast(
                    geminiKeyDraft.trim() ? "已儲存 Gemini 金鑰" : "已改用離線臨床引擎",
                    "這項設定只留在這台裝置。"
                  );
                }}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 shrink-0"
              >
                儲存
              </button>
            </div>
          </div>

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
      </Modal>

      {/* Isolated Demo Tools Modal */}
      {DEMO_MODE_ENABLED && (
        <Modal
          open={showDemoMenu}
          onClose={() => setShowDemoMenu(false)}
          headerIcon={<FlaskConical className="h-4 w-4 text-brand-700" strokeWidth={1.75} />}
          title="Demo 展示沙盒選單"
        >
          <div className="space-y-5">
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
                  載入完整 Demo 情境（3 隻模擬毛孩＋IDEXX 血檢＋醫病好友）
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
                Demo 模式完全獨立於您的真實資料之外；包含車禍急診、公貓無尿、IDEXX 血檢、癲癇時間紀錄、預防針與獸醫師傳送診後摘要完整體驗。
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
        </Modal>
      )}

      {/* Install & Share Public App Modal */}
      <Modal
        open={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        headerIcon={<Smartphone className="h-4 w-4 text-brand-700" strokeWidth={1.75} />}
        title="安裝與分享 PawRelay App"
      >
        <div className="space-y-5">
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
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition shrink-0"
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
      </Modal>

      {/* Add / Edit / Delete Pet Modal */}
      <Modal
        open={showPetModal}
        onClose={() => {
          setShowPetModal(false);
          setEditingPetId(null);
        }}
        title={editingPetId ? "編輯寵物健康檔" : "新增毛孩健康檔"}
        asForm
        onSubmit={handleSubmitPet}
        footer={
          <div className="flex items-center gap-2">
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
        }
      >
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
                { id: "cat" as const, label: "貓", sub: "Feline (IDEXX 貓參考區間)", icon: Cat },
                { id: "dog" as const, label: "犬", sub: "Canine (IDEXX 犬參考區間)", icon: Dog },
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
                          active
                            ? "bg-white/15 text-white"
                            : "bg-white text-slate-500 border border-slate-200/80"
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

          <BreedPicker
            species={petForm.species}
            value={petForm.breed}
            onChange={handlePetBreedChange}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-medium text-slate-700 mb-1">性別</label>
              <select
                value={petForm.sex}
                onChange={(e) =>
                  setPetForm({ ...petForm, sex: e.target.value as "male" | "female" })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              >
                <option value="male">公</option>
                <option value="female">母</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">體態評分 (WSAVA 1–9)</label>
              <select
                value={petForm.bcsScore}
                onChange={(e) => setPetForm({ ...petForm, bcsScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>
                    BCS {n}/9 {n === 5 ? "（理想標準）" : n < 4 ? "（偏瘦）" : n > 6 ? "（偏胖）" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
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
              <label className="block font-medium text-slate-700 mb-1">體重（kg）</label>
              <input
                type="number"
                step="0.1"
                value={petForm.weight}
                onChange={(e) => setPetForm({ ...petForm, weight: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">絕育狀態</label>
              <select
                value={petForm.neutered ? "yes" : "no"}
                onChange={(e) =>
                  setPetForm({ ...petForm, neutered: e.target.value === "yes" })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              >
                <option value="yes">已絕育</option>
                <option value="no">未絕育</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              既有病史（多項以頓號分隔，選填）
            </label>
            <input
              value={petForm.chronicText}
              onChange={(e) => setPetForm({ ...petForm, chronicText: e.target.value })}
              placeholder="例如：糖尿病、慢性腎病、心臟病（無則留空）"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              藥物或食物過敏史（選填）
            </label>
            <input
              value={petForm.allergyText}
              onChange={(e) => setPetForm({ ...petForm, allergyText: e.target.value })}
              placeholder="無則留空（預設顯示無已知過敏）"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              平時固定看診動物醫院（選填）
            </label>
            <input
              value={petForm.primaryClinic}
              onChange={(e) => setPetForm({ ...petForm, primaryClinic: e.target.value })}
              placeholder="例如：○○動物醫院"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
