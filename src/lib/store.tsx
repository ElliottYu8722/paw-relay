"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  FAMILY_MEMBERS as DEMO_FAMILY_MEMBERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BLOOD_TESTS,
  INITIAL_CARE_TRACKERS,
  INITIAL_DIARIES,
  INITIAL_HANDOVERS,
  INITIAL_MEDS,
  INITIAL_PETS,
  INITIAL_POINT_HISTORY,
  INITIAL_TRACKER_ENTRIES,
  INITIAL_VISITS,
} from "@/data/demoData";
import { clearAllImagesFromDb } from "@/lib/imageDb";
import { MALE_CAT_URINARY_REMINDER, sanitizePetHighRiskFactors } from "@/lib/petUtils";
import {
  AuditLogEntry,
  BloodTestReport,
  CareTracker,
  CareTrackerEntry,
  ClinicVisit,
  DiaryEntry,
  DoseStatus,
  FamilyMember,
  FamilyRole,
  Medication,
  PetProfile,
  PointHistoryItem,
  SoapHandover,
} from "@/types/pet";

const REAL_STORAGE_KEY = "paw_relay_real_workspace_v3";

export type AppMode = "owner" | "vet";
export type OwnerTab = "triage" | "diary" | "meds" | "trackers" | "points";

export function getLocalToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function getLocalTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export interface WorkspaceState {
  pets: PetProfile[];
  familyMembers: FamilyMember[];
  handovers: SoapHandover[];
  diaries: DiaryEntry[];
  bloodTests: BloodTestReport[];
  visits: ClinicVisit[];
  meds: Medication[];
  careTrackers: CareTracker[];
  trackerEntries: CareTrackerEntry[];
  auditLogs: AuditLogEntry[];
  pointHistory: PointHistoryItem[];
  completedEduIds: string[];
}

const CLEAN_PRODUCTION_STATE: WorkspaceState = {
  pets: [],
  familyMembers: [
    {
      id: "self-owner",
      name: "我（主要飼主）",
      relation: "主要飼主",
      role: "admin",
      avatarColor: "bg-slate-900",
    },
  ],
  handovers: [],
  diaries: [],
  bloodTests: [],
  visits: [],
  meds: [],
  careTrackers: [],
  trackerEntries: [],
  auditLogs: [],
  pointHistory: [],
  completedEduIds: [],
};

const DEMO_SANDBOX_STATE: WorkspaceState = {
  pets: INITIAL_PETS,
  familyMembers: DEMO_FAMILY_MEMBERS,
  handovers: INITIAL_HANDOVERS,
  diaries: INITIAL_DIARIES,
  bloodTests: INITIAL_BLOOD_TESTS,
  visits: INITIAL_VISITS,
  meds: INITIAL_MEDS,
  careTrackers: INITIAL_CARE_TRACKERS,
  trackerEntries: INITIAL_TRACKER_ENTRIES,
  auditLogs: INITIAL_AUDIT_LOGS,
  pointHistory: INITIAL_POINT_HISTORY,
  completedEduIds: [],
};

interface ToastNotification {
  id: string;
  title: string;
  body: string;
  tone: "teal" | "red" | "amber";
}

interface AppContextValue extends WorkspaceState {
  isDemoActive: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  resetDemoData: () => void;

  mode: AppMode;
  setMode: (mode: AppMode) => void;
  ownerTab: OwnerTab;
  setOwnerTab: (tab: OwnerTab) => void;
  activePetId: string;
  setActivePetId: (id: string) => void;
  activePet: PetProfile | null;
  activeMember: FamilyMember;
  setActiveMemberId: (id: string) => void;

  vetJournalSeedQuery: string;
  jumpToVetJournal: (query: string) => void;
  pendingDemoScenarioId: string | null;
  triggerDemoScenario: (scenarioId: string, petId: string) => void;
  clearPendingDemoScenario: () => void;

  toast: ToastNotification | null;
  showToast: (title: string, body: string, tone?: ToastNotification["tone"]) => void;
  dismissToast: () => void;

  // Pet CRUD
  addPet: (pet: Omit<PetProfile, "id">) => void;
  updatePet: (petId: string, updates: Partial<Omit<PetProfile, "id">>) => void;
  deletePet: (petId: string) => void;

  // Family CRUD
  addFamilyMember: (name: string, relation: string, role: FamilyRole) => void;
  removeFamilyMember: (memberId: string) => void;

  // Triage & Diary CRUD
  saveHandover: (handover: SoapHandover, syncToDiary: boolean) => void;
  addDiaryEntry: (entry: Omit<DiaryEntry, "id" | "messages">) => void;
  updateDiaryEntry: (diaryId: string, updates: Partial<Omit<DiaryEntry, "id" | "petId" | "messages">>) => void;
  deleteDiaryEntry: (diaryId: string) => void;
  addDiaryMessage: (diaryId: string, content: string, senderRole?: "owner" | "vet" | "assistant") => void;

  // Blood Test & Visit CRUD
  addBloodTest: (report: Omit<BloodTestReport, "id">) => void;
  updateBloodTest: (reportId: string, updates: Partial<Omit<BloodTestReport, "id" | "petId">>) => void;
  deleteBloodTest: (reportId: string) => void;
  addClinicVisit: (visit: Omit<ClinicVisit, "id">) => void;
  toggleVisitAuth: (visitId: string) => void;

  // Medication CRUD + 3-state Dose + Vet Confirm
  addMedication: (med: Omit<Medication, "id" | "logs">) => void;
  updateMedication: (medId: string, updates: Partial<Omit<Medication, "id" | "petId" | "logs">>) => void;
  deleteMedication: (medId: string) => void;
  toggleVetMedConfirm: (medId: string) => void;
  recordMedDose: (
    medId: string,
    slotLabel: string,
    status?: DoseStatus,
    forceDuplicate?: boolean
  ) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  updateMedStatus: (medId: string, status: Medication["status"]) => void;

  // Universal Custom Care Trackers CRUD
  addCareTracker: (tracker: Omit<CareTracker, "id" | "createdAt">) => string;
  updateCareTracker: (trackerId: string, updates: Partial<Omit<CareTracker, "id" | "petId" | "createdAt">>) => void;
  deleteCareTracker: (trackerId: string) => void;
  addTrackerEntry: (
    entry: Omit<CareTrackerEntry, "id" | "recordedBy">,
    forceDuplicate?: boolean
  ) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  deleteTrackerEntry: (entryId: string) => void;

  // Education & Points
  completeEduQuiz: (articleId: string, title: string, points: number) => void;

  // Backup / Restore / Privacy Clear
  exportWorkspaceJson: () => string;
  importWorkspaceJson: (rawJson: string) => boolean;
  clearAllLocalData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [realState, setRealState] = useState<WorkspaceState>(CLEAN_PRODUCTION_STATE);
  const [demoState, setDemoState] = useState<WorkspaceState>(DEMO_SANDBOX_STATE);
  const [isDemoActive, setIsDemoActive] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState(false);

  const [mode, setMode] = useState<AppMode>("owner");
  const [ownerTab, setOwnerTab] = useState<OwnerTab>("triage");
  const [activePetId, setActivePetId] = useState<string>("");
  const [activeMemberId, setActiveMemberId] = useState<string>("self-owner");
  const [vetJournalSeedQuery, setVetJournalSeedQuery] = useState<string>(
    "feline diabetes mellitus SGLT2 inhibitor"
  );
  const [pendingDemoScenarioId, setPendingDemoScenarioId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const showToast = (title: string, body: string, tone: ToastNotification["tone"] = "teal") => {
    const id = `toast-${Date.now()}`;
    setToast({ id, title, body, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4800);
  };

  // Load real workspace safely (also migrate gracefully if needed)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WorkspaceState>;
        const merged: WorkspaceState = {
          ...CLEAN_PRODUCTION_STATE,
          ...parsed,
          pets: Array.isArray(parsed.pets)
            ? parsed.pets.map(sanitizePetHighRiskFactors)
            : CLEAN_PRODUCTION_STATE.pets,
          familyMembers:
            parsed.familyMembers && parsed.familyMembers.length > 0
              ? parsed.familyMembers
              : CLEAN_PRODUCTION_STATE.familyMembers,
        };
        setRealState(merged);
        if (merged.pets[0]) setActivePetId(merged.pets[0].id);
        setActiveMemberId(merged.familyMembers[0].id);
      }
    } catch {
      // Ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  // Persist real workspace with explicit QuotaExceeded surfacing (NEVER silently swallow errors!)
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(REAL_STORAGE_KEY, JSON.stringify(realState));
    } catch (err) {
      const isQuota =
        err instanceof DOMException &&
        (err.name === "QuotaExceededError" || err.code === 22);
      showToast(
        isQuota ? "本機儲存空間已滿" : "本機存檔發生異常",
        "請點擊右上角「資料與備份」匯出 JSON 備份，並清理過舊資料以免新紀錄遺失。",
        "red"
      );
    }
  }, [realState, hydrated]);

  // Register Service Worker for offline PWA resilience
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Silent in dev or restricted frames
      });
    }
  }, []);

  const currentState = isDemoActive ? demoState : realState;
  const setCurrentState = (updater: (prev: WorkspaceState) => WorkspaceState) => {
    if (isDemoActive) setDemoState(updater);
    else setRealState(updater);
  };

  const activePet = useMemo(() => {
    if (currentState.pets.length === 0) return null;
    return currentState.pets.find((p) => p.id === activePetId) || currentState.pets[0];
  }, [currentState.pets, activePetId]);

  const activeMember = useMemo(
    () =>
      currentState.familyMembers.find((m) => m.id === activeMemberId) ||
      currentState.familyMembers[0],
    [currentState.familyMembers, activeMemberId]
  );

  const appendAudit = (actor: string, action: string, detail: string): AuditLogEntry => ({
    id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: `${getLocalToday()} ${getLocalTime()}`,
    actor,
    action,
    detail,
  });

  // === DEMO ISOLATION ===
  const enterDemoMode = () => {
    setIsDemoActive(true);
    setDemoState(DEMO_SANDBOX_STATE);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已進入 Demo 展示沙盒", "已載入模擬毛孩與示範追蹤資料（不影響您的真實檔案）。");
  };

  const exitDemoMode = () => {
    setIsDemoActive(false);
    setActivePetId(realState.pets[0]?.id || "");
    setActiveMemberId(realState.familyMembers[0]?.id || "self-owner");
    showToast("已回到乾淨正式空間", "所有模擬示範資料已隱藏，僅顯示您的真實紀錄。");
  };

  const resetDemoData = () => {
    setDemoState(DEMO_SANDBOX_STATE);
    setIsDemoActive(true);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已還原 Demo 初始情境", "所有演練用示範資料已重置。");
  };

  const triggerDemoScenario = (scenarioId: string, petId: string) => {
    setIsDemoActive(true);
    setDemoState(DEMO_SANDBOX_STATE);
    setMode("owner");
    setOwnerTab("triage");
    setActivePetId(petId);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    setPendingDemoScenarioId(scenarioId);
  };

  // === PET CRUD ===
  const addPet = (petData: Omit<PetProfile, "id">) => {
    const today = getLocalToday();
    const newPet: PetProfile = sanitizePetHighRiskFactors({
      ...petData,
      id: `pet-${Date.now()}`,
      weightHistory: [{ date: today, weightKg: petData.weightKg }],
    });
    setCurrentState((prev) => ({
      ...prev,
      pets: [...prev.pets, newPet],
      auditLogs: [
        appendAudit(activeMember.name, "建立寵物健康檔", `${newPet.name}（${newPet.breed}）`),
        ...prev.auditLogs,
      ],
    }));
    setActivePetId(newPet.id);
    showToast("已建立寵物健康檔", `${newPet.name} 已加入您的健康管理空間。`);
  };

  const updatePet = (petId: string, updates: Partial<Omit<PetProfile, "id">>) => {
    const today = getLocalToday();
    setCurrentState((prev) => ({
      ...prev,
      pets: prev.pets.map((p) => {
        if (p.id !== petId) return p;
        const nextWeight = updates.weightKg ?? p.weightKg;
        const weightChanged = updates.weightKg !== undefined && updates.weightKg !== p.weightKg;
        const prevHist = p.weightHistory || [{ date: today, weightKg: p.weightKg }];
        const nextHist = weightChanged
          ? [...prevHist, { date: today, weightKg: nextWeight }]
          : prevHist;
        const mergedPet = sanitizePetHighRiskFactors({
          ...p,
          ...updates,
          avatarEmoji: (updates.name || p.name).slice(0, 1),
          weightHistory: nextHist,
        });
        if (
          updates.highRiskFactors === undefined &&
          mergedPet.species === "cat" &&
          mergedPet.sex === "male" &&
          !mergedPet.highRiskFactors.some((f) => f.includes("公貓"))
        ) {
          mergedPet.highRiskFactors = [MALE_CAT_URINARY_REMINDER, ...mergedPet.highRiskFactors];
        }
        return mergedPet;
      }),
      auditLogs: [
        appendAudit(activeMember.name, "更新寵物健康檔", `${updates.name || activePet?.name || ""} 基本資料／體重已更新`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已更新寵物健康檔", "最新體重、病史與過敏資訊已同步。");
  };

  const deletePet = (petId: string) => {
    const remaining = currentState.pets.filter((p) => p.id !== petId);
    setCurrentState((prev) => ({
      ...prev,
      pets: prev.pets.filter((p) => p.id !== petId),
      handovers: prev.handovers.filter((h) => h.petId !== petId),
      diaries: prev.diaries.filter((d) => d.petId !== petId),
      bloodTests: prev.bloodTests.filter((b) => b.petId !== petId),
      visits: prev.visits.filter((v) => v.petId !== petId),
      meds: prev.meds.filter((m) => m.petId !== petId),
      careTrackers: prev.careTrackers.filter((t) => t.petId !== petId),
      trackerEntries: prev.trackerEntries.filter((e) => e.petId !== petId),
    }));
    setActivePetId(remaining[0]?.id || "");
    showToast("已刪除寵物檔案", "該寵物所有相關紀錄已自目前空間移除。");
  };

  // === FAMILY CRUD ===
  const addFamilyMember = (name: string, relation: string, role: FamilyRole) => {
    const colors = ["bg-slate-900", "bg-brand-700", "bg-slate-600", "bg-emerald-700"];
    const member: FamilyMember = {
      id: `fam-${Date.now()}`,
      name: name.trim(),
      relation: relation.trim() || "家庭成員",
      role,
      avatarColor: colors[currentState.familyMembers.length % colors.length],
    };
    setCurrentState((prev) => ({
      ...prev,
      familyMembers: [...prev.familyMembers, member],
      auditLogs: [
        appendAudit(activeMember.name, "新增家庭共享成員", `${member.name}（${member.relation}）`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增家庭成員", `${member.name} 已加入共享照護名單。`);
  };

  const removeFamilyMember = (memberId: string) => {
    if (currentState.familyMembers.length <= 1) return;
    setCurrentState((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.filter((m) => m.id !== memberId),
    }));
    if (activeMemberId === memberId) {
      const next = currentState.familyMembers.find((m) => m.id !== memberId);
      if (next) setActiveMemberId(next.id);
    }
  };

  // === TRIAGE & DIARY ===
  const saveHandover = (handover: SoapHandover, syncToDiary: boolean) => {
    const finalized: SoapHandover = { ...handover, syncedToDiary: syncToDiary };
    const petName = activePet?.name || "毛孩";
    setCurrentState((prev) => {
      const nextDiaries = syncToDiary
        ? [
            {
              id: `d-${Date.now()}`,
              petId: handover.petId,
              date: getLocalToday(),
              time: getLocalTime(),
              mood: handover.level === "red" ? "焦躁" : handover.level === "amber" ? "偏低" : "良好",
              appetite: handover.level === "red" ? "減少" : "正常",
              waterIntake: "正常",
              urinationStatus: "其他",
              urinationNote: "詳見連結之 30 秒急診交接單",
              defecationStatus: "其他",
              defecationNote: "詳見連結之 30 秒急診交接單",
              summary: `【急診交接回寫】${handover.actionTitle}｜${handover.chiefComplaintTimeline}`,
              tags: [
                "急診交接回寫",
                handover.level === "red" ? "紅燈行動" : handover.level === "amber" ? "黃燈觀察" : "綠燈追蹤",
              ],
              linkedHandoverId: handover.id,
              messages: [],
            } as DiaryEntry,
            ...prev.diaries,
          ]
        : prev.diaries;

      const nextVisits = syncToDiary
        ? [
            {
              id: `v-${Date.now()}`,
              petId: handover.petId,
              date: getLocalToday(),
              clinicName: handover.recommendedClinics[0]?.name || "急診預先交接（待院所接診）",
              vetName: "值班急診團隊",
              chiefComplaint: handover.chiefComplaintTimeline,
              clinicalNotes: `事前檢傷交接單（非診斷）：${handover.actionTitle}`,
              careInstructions: handover.reevalWindow,
              attachments: handover.multimodalNote ? [handover.multimodalNote] : ["30 秒急診預先交接單"],
              authorizedForEmergency: true,
            },
            ...prev.visits,
          ]
        : prev.visits;

      return {
        ...prev,
        handovers: [finalized, ...prev.handovers],
        diaries: nextDiaries,
        visits: nextVisits,
        auditLogs: [
          appendAudit("系統記錄", "產出 30 秒急診交接單", `${petName}｜${handover.actionTitle}`),
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      "30 秒交接單已儲存",
      syncToDiary ? "已回寫健康日記與就診紀錄，獸醫師端可立即檢視。" : "已儲存至交接紀錄。"
    );
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, "id" | "messages">) => {
    const newEntry: DiaryEntry = {
      ...entry,
      time: entry.time || getLocalTime(),
      id: `d-${Date.now()}`,
      messages: [],
    };
    setCurrentState((prev) => ({
      ...prev,
      diaries: [newEntry, ...prev.diaries],
      auditLogs: [
        appendAudit(activeMember.name, "新增健康日記", `${activePet?.name || ""}｜${entry.date}`),
        ...prev.auditLogs,
      ],
    }));
    showToast("健康日記已儲存", "觀察紀錄與影像已加入時間軸。");
  };

  const updateDiaryEntry = (
    diaryId: string,
    updates: Partial<Omit<DiaryEntry, "id" | "petId" | "messages">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      diaries: prev.diaries.map((d) => (d.id === diaryId ? { ...d, ...updates } : d)),
    }));
    showToast("已更新健康日記", "修改內容已保存。");
  };

  const deleteDiaryEntry = (diaryId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      diaries: prev.diaries.filter((d) => d.id !== diaryId),
    }));
  };

  const addDiaryMessage = (
    diaryId: string,
    content: string,
    senderRole: "owner" | "vet" | "assistant" = mode === "vet" ? "vet" : "owner"
  ) => {
    if (!content.trim()) return;
    const senderName =
      senderRole === "vet"
        ? "執業獸醫師"
        : senderRole === "assistant"
        ? "獸醫助理"
        : activeMember.name;
    setCurrentState((prev) => ({
      ...prev,
      diaries: prev.diaries.map((d) =>
        d.id === diaryId
          ? {
              ...d,
              messages: [
                ...d.messages,
                {
                  id: `msg-${Date.now()}`,
                  senderName,
                  senderRole,
                  content: content.trim(),
                  timestamp: getLocalTime(),
                },
              ],
            }
          : d
      ),
    }));
  };

  // === BLOOD TESTS & VISITS ===
  const addBloodTest = (report: Omit<BloodTestReport, "id">) => {
    const newReport: BloodTestReport = { ...report, id: `bt-${Date.now()}` };
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: [...prev.bloodTests, newReport],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "新增血檢紀錄",
          `${activePet?.name || ""}｜${report.date}（${report.metrics.length} 項）`
        ),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增血檢紀錄", `已將 ${report.metrics.length} 項數值更新至趨勢圖與報告總表。`);
  };

  const updateBloodTest = (
    reportId: string,
    updates: Partial<Omit<BloodTestReport, "id" | "petId">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: prev.bloodTests.map((b) => (b.id === reportId ? { ...b, ...updates } : b)),
    }));
    showToast("已更新血檢報告", "數值與趨勢圖已同步更新。");
  };

  const deleteBloodTest = (reportId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: prev.bloodTests.filter((b) => b.id !== reportId),
    }));
    showToast("已刪除血檢報告", "該筆檢驗紀錄已移除。");
  };

  const addClinicVisit = (visit: Omit<ClinicVisit, "id">) => {
    const newVisit: ClinicVisit = { ...visit, id: `v-${Date.now()}` };
    setCurrentState((prev) => ({
      ...prev,
      visits: [newVisit, ...prev.visits],
      auditLogs: [
        appendAudit(activeMember.name, "新增就診紀錄", `${activePet?.name || ""}｜${visit.date} ${visit.clinicName}`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增就診紀錄", "已加入可搜尋就診時間軸。");
  };

  const toggleVisitAuth = (visitId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v.id === visitId ? { ...v, authorizedForEmergency: !v.authorizedForEmergency } : v
      ),
    }));
  };

  // === MEDICATIONS ===
  const addMedication = (med: Omit<Medication, "id" | "logs">) => {
    const newMed: Medication = { ...med, id: `med-${Date.now()}`, logs: [] };
    setCurrentState((prev) => ({
      ...prev,
      meds: [newMed, ...prev.meds],
      auditLogs: [
        appendAudit(activeMember.name, "新增處方用藥", `${activePet?.name || ""}｜${med.name}`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增處方用藥", `${med.name} 已加入每日給藥排程。`);
  };

  const updateMedication = (
    medId: string,
    updates: Partial<Omit<Medication, "id" | "petId" | "logs">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) => (m.id === medId ? { ...m, ...updates } : m)),
      auditLogs: [
        appendAudit(activeMember.name, "調整處方資訊", `已保留既有給藥紀錄並更新處方欄位`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已更新處方資訊", "既有給藥歷史已完整保留。");
  };

  const deleteMedication = (medId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.filter((m) => m.id !== medId),
    }));
  };

  const toggleVetMedConfirm = (medId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) =>
        m.id === medId ? { ...m, vetConfirmed: !m.vetConfirmed } : m
      ),
    }));
    showToast("已更新院所核對狀態", "飼主端用藥清單將同步顯示最新核對標記。");
  };

  const recordMedDose = (
    medId: string,
    slotLabel: string,
    status: DoseStatus = "given",
    forceDuplicate = false
  ) => {
    const today = getLocalToday();
    const target = currentState.meds.find((m) => m.id === medId);
    if (!target) return { duplicate: false };

    if (status === "given") {
      const existing = target.logs.find(
        (l) => l.slotLabel === slotLabel && l.date === today && l.status === "given"
      );
      if (existing && !forceDuplicate) {
        return { duplicate: true, existingBy: existing.takenBy, existingAt: existing.takenAt };
      }
    }

    const time = getLocalTime();
    const statusLabel =
      status === "given" ? "已給藥" : status === "missed" ? "標記漏給" : "餵後吐出未吸收";

    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) =>
        m.id === medId
          ? {
              ...m,
              remainingDoses:
                status === "given" || status === "vomited"
                  ? Math.max(0, m.remainingDoses - 1)
                  : m.remainingDoses,
              logs: [
                {
                  id: `dl-${Date.now()}`,
                  slotLabel,
                  date: today,
                  takenAt: time,
                  takenBy: activeMember.name,
                  status,
                },
                ...m.logs,
              ],
            }
          : m
      ),
      pointHistory:
        status === "given"
          ? [
              {
                id: `pt-${Date.now()}`,
                date: today,
                category: "依排程給藥",
                title: `${activePet?.name || ""}｜${target.name}（${slotLabel}）按時登錄給藥`,
                points: 5,
                verificationStatus: "系統已核實",
              },
              ...prev.pointHistory,
            ]
          : prev.pointHistory,
      auditLogs: [
        appendAudit(
          activeMember.name,
          statusLabel,
          `${activePet?.name || ""}｜${target.name}${target.eyeSide ? ` (${target.eyeSide})` : ""} ${slotLabel}`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      status === "given" ? "已完成給藥登錄" : `已記錄「${statusLabel}」`,
      status === "vomited"
        ? "已記錄餵藥後吐出，切勿自行立即補餵，建議先洽詢原開立獸醫師。"
        : status === "missed"
        ? "已登錄漏給紀錄，回診時可供獸醫師對照；切勿自行補雙倍劑量。"
        : `${activeMember.name} 已於 ${time} 完成「${target.name}（${slotLabel}）」，共好點數 +5。`,
      status === "given" ? "teal" : "amber"
    );
    return { duplicate: false };
  };

  const updateMedStatus = (medId: string, status: Medication["status"]) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) => (m.id === medId ? { ...m, status } : m)),
    }));
  };

  // === UNIVERSAL CARE TRACKERS ===
  const addCareTracker = (trackerData: Omit<CareTracker, "id" | "createdAt">): string => {
    const id = `trk-${Date.now()}`;
    const newTracker: CareTracker = {
      ...trackerData,
      id,
      createdAt: getLocalToday(),
    };
    setCurrentState((prev) => ({
      ...prev,
      careTrackers: [newTracker, ...prev.careTrackers],
      auditLogs: [
        appendAudit(activeMember.name, "建立照護追蹤計畫", `${activePet?.name || ""}｜${newTracker.title}`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已建立照護追蹤計畫", `「${newTracker.title}」已可開始記錄數據、事件或照片。`);
    return id;
  };

  const updateCareTracker = (
    trackerId: string,
    updates: Partial<Omit<CareTracker, "id" | "petId" | "createdAt">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      careTrackers: prev.careTrackers.map((t) =>
        t.id === trackerId ? { ...t, ...updates } : t
      ),
    }));
    showToast("已更新追蹤計畫設定", "指標與目標區間已同步更新。");
  };

  const deleteCareTracker = (trackerId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      careTrackers: prev.careTrackers.filter((t) => t.id !== trackerId),
      trackerEntries: prev.trackerEntries.filter((e) => e.trackerId !== trackerId),
    }));
    showToast("已刪除追蹤計畫", "該追蹤計畫及其紀錄已移除。");
  };

  const addTrackerEntry = (
    entry: Omit<CareTrackerEntry, "id" | "recordedBy">,
    forceDuplicate = false
  ) => {
    if (entry.entryType === "treatment" && entry.treatmentSlot && !forceDuplicate) {
      const tracker = currentState.careTrackers.find((t) => t.id === entry.trackerId);
      if (tracker?.treatmentDef?.preventDuplicate) {
        const existing = currentState.trackerEntries.find(
          (e) =>
            e.trackerId === entry.trackerId &&
            e.entryType === "treatment" &&
            e.date === entry.date &&
            e.treatmentSlot === entry.treatmentSlot
        );
        if (existing) {
          return { duplicate: true, existingBy: existing.recordedBy, existingAt: existing.time };
        }
      }
    }

    const newEntry: CareTrackerEntry = {
      ...entry,
      id: `te-${Date.now()}`,
      recordedBy: activeMember.name,
    };

    const trackerTitle =
      currentState.careTrackers.find((t) => t.id === entry.trackerId)?.title || "照護追蹤";

    setCurrentState((prev) => ({
      ...prev,
      trackerEntries: [newEntry, ...prev.trackerEntries],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: getLocalToday(),
          category: "提交居家監測",
          title: `${activePet?.name || ""}｜${trackerTitle}新增追蹤紀錄`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "新增照護追蹤紀錄",
          `${activePet?.name || ""}｜${trackerTitle}（${entry.entryType}）`
        ),
        ...prev.auditLogs,
      ],
    }));

    if (entry.entryType === "event" && ((entry.durationSec ?? 0) >= 300 || entry.cluster24h)) {
      showToast(
        "紅燈警戒：發作超過 5 分鐘或 24h 叢集發作",
        "請立即聯絡獸醫師或切換至急診分級模式。",
        "red"
      );
    } else {
      showToast("已新增追蹤紀錄", `已同步至「${trackerTitle}」，共好點數 +10。`);
    }
    return { duplicate: false };
  };

  const deleteTrackerEntry = (entryId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      trackerEntries: prev.trackerEntries.filter((e) => e.id !== entryId),
    }));
  };

  // === EDUCATION & POINTS ===
  const completeEduQuiz = (articleId: string, title: string, points: number) => {
    if (currentState.completedEduIds.includes(articleId)) return;
    setCurrentState((prev) => ({
      ...prev,
      completedEduIds: [...prev.completedEduIds, articleId],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: getLocalToday(),
          category: "衛教學習測驗",
          title: `完成獸醫審閱衛教小測驗：${title}`,
          points,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
    }));
    showToast("衛教小測驗全數答對", `已核實發放共好健康點數 +${points} 點。`);
  };

  // === BACKUP / RESTORE / PRIVACY CLEAR ===
  const exportWorkspaceJson = () => {
    return JSON.stringify(
      {
        app: "PawRelay",
        schemaVersion: 3,
        exportedAt: `${getLocalToday()} ${getLocalTime()}`,
        data: realState,
      },
      null,
      2
    );
  };

  const importWorkspaceJson = (rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson);
      const payload = (parsed?.data || parsed) as Partial<WorkspaceState>;
      if (!Array.isArray(payload.pets)) return false;
      const merged: WorkspaceState = {
        ...CLEAN_PRODUCTION_STATE,
        ...payload,
        pets: payload.pets.map(sanitizePetHighRiskFactors),
        familyMembers:
          payload.familyMembers && payload.familyMembers.length > 0
            ? payload.familyMembers
            : CLEAN_PRODUCTION_STATE.familyMembers,
      };
      setIsDemoActive(false);
      setRealState(merged);
      setActivePetId(merged.pets[0]?.id || "");
      setActiveMemberId(merged.familyMembers[0].id);
      showToast("備份還原成功", `已匯入 ${merged.pets.length} 份寵物健康檔與所有紀錄。`);
      return true;
    } catch {
      showToast("備份檔案格式不符", "請選擇由 PawRelay 匯出的 JSON 備份檔案。", "red");
      return false;
    }
  };

  const clearAllLocalData = async () => {
    localStorage.removeItem(REAL_STORAGE_KEY);
    await clearAllImagesFromDb();
    setIsDemoActive(false);
    setRealState(CLEAN_PRODUCTION_STATE);
    setActivePetId("");
    setActiveMemberId("self-owner");
    showToast("已清除所有本機個資", "所有寵物檔案、文字紀錄與 IndexedDB 照片已完全移除。");
  };

  return (
    <AppContext.Provider
      value={{
        ...currentState,
        isDemoActive,
        enterDemoMode,
        exitDemoMode,
        resetDemoData,
        mode,
        setMode,
        ownerTab,
        setOwnerTab,
        activePetId,
        setActivePetId,
        activePet,
        activeMember,
        setActiveMemberId,
        vetJournalSeedQuery,
        jumpToVetJournal: (q) => {
          setVetJournalSeedQuery(q);
          setMode("vet");
        },
        pendingDemoScenarioId,
        triggerDemoScenario,
        clearPendingDemoScenario: () => setPendingDemoScenarioId(null),
        toast,
        showToast,
        dismissToast: () => setToast(null),
        addPet,
        updatePet,
        deletePet,
        addFamilyMember,
        removeFamilyMember,
        saveHandover,
        addDiaryEntry,
        updateDiaryEntry,
        deleteDiaryEntry,
        addDiaryMessage,
        addBloodTest,
        updateBloodTest,
        deleteBloodTest,
        addClinicVisit,
        toggleVisitAuth,
        addMedication,
        updateMedication,
        deleteMedication,
        toggleVetMedConfirm,
        recordMedDose,
        updateMedStatus,
        addCareTracker,
        updateCareTracker,
        deleteCareTracker,
        addTrackerEntry,
        deleteTrackerEntry,
        completeEduQuiz,
        exportWorkspaceJson,
        importWorkspaceJson,
        clearAllLocalData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppStore must be used inside AppProvider");
  return ctx;
}
