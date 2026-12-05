"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  FAMILY_MEMBERS as DEMO_FAMILY_MEMBERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BLOOD_TESTS,
  INITIAL_BP,
  INITIAL_DIARIES,
  INITIAL_GLUCOSE,
  INITIAL_HANDOVERS,
  INITIAL_INSULIN,
  INITIAL_MEDS,
  INITIAL_PETS,
  INITIAL_POINT_HISTORY,
  INITIAL_SEIZURES,
  INITIAL_VISITS,
} from "@/data/demoData";
import {
  AuditLogEntry,
  BloodPressureRecord,
  BloodTestReport,
  ClinicVisit,
  DiaryEntry,
  FamilyMember,
  FamilyRole,
  GlucoseReading,
  InsulinRecord,
  Medication,
  PetProfile,
  PointHistoryItem,
  SeizureRecord,
  SoapHandover,
} from "@/types/pet";

const REAL_STORAGE_KEY = "paw_relay_real_workspace_v2";

export type AppMode = "owner" | "vet";
export type OwnerTab = "triage" | "diary" | "meds" | "chronic" | "points";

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

interface WorkspaceState {
  pets: PetProfile[];
  familyMembers: FamilyMember[];
  handovers: SoapHandover[];
  diaries: DiaryEntry[];
  bloodTests: BloodTestReport[];
  visits: ClinicVisit[];
  meds: Medication[];
  glucose: GlucoseReading[];
  insulin: InsulinRecord[];
  bp: BloodPressureRecord[];
  seizures: SeizureRecord[];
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
  glucose: [],
  insulin: [],
  bp: [],
  seizures: [],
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
  glucose: INITIAL_GLUCOSE,
  insulin: INITIAL_INSULIN,
  bp: INITIAL_BP,
  seizures: INITIAL_SEIZURES,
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

  // Real CRUD Actions
  addPet: (pet: Omit<PetProfile, "id">) => void;
  updatePetTargets: (petId: string, updates: Partial<Pick<PetProfile, "vetGlucoseTarget" | "vetBpTargetMax">>) => void;
  addFamilyMember: (name: string, relation: string, role: FamilyRole) => void;
  removeFamilyMember: (memberId: string) => void;
  saveHandover: (handover: SoapHandover, syncToDiary: boolean) => void;
  addDiaryEntry: (entry: Omit<DiaryEntry, "id" | "messages">) => void;
  deleteDiaryEntry: (diaryId: string) => void;
  addDiaryMessage: (diaryId: string, content: string, senderRole?: "owner" | "vet" | "assistant") => void;
  addBloodTest: (report: Omit<BloodTestReport, "id">) => void;
  addClinicVisit: (visit: Omit<ClinicVisit, "id">) => void;
  toggleVisitAuth: (visitId: string) => void;
  addMedication: (med: Omit<Medication, "id" | "logs">) => void;
  deleteMedication: (medId: string) => void;
  recordMedDose: (medId: string, slotLabel: string, forceDuplicate?: boolean) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  updateMedStatus: (medId: string, status: Medication["status"]) => void;
  addGlucoseReading: (reading: Omit<GlucoseReading, "id" | "loggedBy">) => void;
  addInsulinRecord: (record: Omit<InsulinRecord, "id" | "givenBy" | "givenAt">, forceDuplicate?: boolean) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  addBpRecord: (record: Omit<BloodPressureRecord, "id">) => void;
  addSeizureRecord: (record: Omit<SeizureRecord, "id" | "recordedBy">) => void;
  completeEduQuiz: (articleId: string, title: string, points: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  // Real user state (persisted cleanly in localStorage, 100% empty of fake data by default)
  const [realState, setRealState] = useState<WorkspaceState>(CLEAN_PRODUCTION_STATE);
  // Isolated Demo sandbox state (NEVER pollutes realState)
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

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WorkspaceState>;
        const merged: WorkspaceState = {
          ...CLEAN_PRODUCTION_STATE,
          ...parsed,
          familyMembers:
            parsed.familyMembers && parsed.familyMembers.length > 0
              ? parsed.familyMembers
              : CLEAN_PRODUCTION_STATE.familyMembers,
        };
        setRealState(merged);
        if (merged.pets[0]) {
          setActivePetId(merged.pets[0].id);
        }
        setActiveMemberId(merged.familyMembers[0].id);
      }
    } catch {
      // Ignore storage read errors
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(REAL_STORAGE_KEY, JSON.stringify(realState));
    } catch {
      // Ignore quota errors
    }
  }, [realState, hydrated]);

  const currentState = isDemoActive ? demoState : realState;
  const setCurrentState = (updater: (prev: WorkspaceState) => WorkspaceState) => {
    if (isDemoActive) {
      setDemoState(updater);
    } else {
      setRealState(updater);
    }
  };

  const showToast = (title: string, body: string, tone: ToastNotification["tone"] = "teal") => {
    const id = `toast-${Date.now()}`;
    setToast({ id, title, body, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  };

  const activePet = useMemo(() => {
    if (currentState.pets.length === 0) return null;
    return currentState.pets.find((p) => p.id === activePetId) || currentState.pets[0];
  }, [currentState.pets, activePetId]);

  const activeMember = useMemo(() => {
    return (
      currentState.familyMembers.find((m) => m.id === activeMemberId) ||
      currentState.familyMembers[0]
    );
  }, [currentState.familyMembers, activeMemberId]);

  const appendAudit = (actor: string, action: string, detail: string): AuditLogEntry => ({
    id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: `${getLocalToday()} ${getLocalTime()}`,
    actor,
    action,
    detail,
  });

  // === DEMO ISOLATION CONTROLS ===
  const enterDemoMode = () => {
    setIsDemoActive(true);
    setDemoState(DEMO_SANDBOX_STATE);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已進入 Demo 展示模式", "已載入 3 隻模擬毛孩與完整示範情境（不影響您的真實資料）。");
  };

  const exitDemoMode = () => {
    setIsDemoActive(false);
    setActivePetId(realState.pets[0]?.id || "");
    setActiveMemberId(realState.familyMembers[0]?.id || "self-owner");
    showToast("已回到乾淨正式空間", "所有模擬示範資料已完全隱藏，僅顯示您建立的真實紀錄。");
  };

  const resetDemoData = () => {
    setDemoState(DEMO_SANDBOX_STATE);
    setIsDemoActive(true);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已還原 Demo 初始情境", "示範毛孩與所有演練資料已重置。");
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

  // === REAL USER ACTIONS ===
  const addPet = (petData: Omit<PetProfile, "id">) => {
    const newPet: PetProfile = { ...petData, id: `pet-${Date.now()}` };
    setCurrentState((prev) => ({
      ...prev,
      pets: [...prev.pets, newPet],
      auditLogs: [
        appendAudit(activeMember.name, "建立寵物健康檔", `${newPet.name}（${newPet.breed}）`),
        ...prev.auditLogs,
      ],
    }));
    setActivePetId(newPet.id);
    showToast("已建立寵物健康檔", `${newPet.name} 已加入您的健康管理檔案。`);
  };

  const updatePetTargets = (
    petId: string,
    updates: Partial<Pick<PetProfile, "vetGlucoseTarget" | "vetBpTargetMax">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      pets: prev.pets.map((p) => (p.id === petId ? { ...p, ...updates } : p)),
    }));
    showToast("已更新獸醫師設定目標值", "趨勢圖參考區間已即時同步。");
  };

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
    showToast("已新增家庭成員", `${member.name} 已加入共享照護群組。`);
  };

  const removeFamilyMember = (memberId: string) => {
    if (currentState.familyMembers.length <= 1) return;
    setCurrentState((prev) => ({
      ...prev,
      familyMembers: prev.familyMembers.filter((m) => m.id !== memberId),
    }));
    if (activeMemberId === memberId) {
      const remaining = currentState.familyMembers.find((m) => m.id !== memberId);
      if (remaining) setActiveMemberId(remaining.id);
    }
  };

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
              mood: handover.level === "red" ? "焦躁" : handover.level === "amber" ? "偏低" : "良好",
              appetite: handover.level === "red" ? "減少" : "正常",
              waterIntake: "正常",
              elimination: "詳見連結之 30 秒急診交接單",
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
          appendAudit(
            "系統記錄",
            "產出 30 秒急診交接單",
            `${petName}｜${handover.actionTitle}${syncToDiary ? "（已回寫健康日記與就診紀錄）" : ""}`
          ),
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      "30 秒交接單已儲存",
      syncToDiary ? "已自動回寫至健康日記與就診紀錄，點擊日記即可重新展開交接單。" : "已儲存至交接紀錄。"
    );
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, "id" | "messages">) => {
    const newEntry: DiaryEntry = { ...entry, id: `d-${Date.now()}`, messages: [] };
    setCurrentState((prev) => ({
      ...prev,
      diaries: [newEntry, ...prev.diaries],
      auditLogs: [
        appendAudit(activeMember.name, "新增健康日記", `${activePet?.name || ""}｜${entry.date} 居家觀察`),
        ...prev.auditLogs,
      ],
    }));
    showToast("健康日記已儲存", "今日觀察與照片已加入時間軸。");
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
        ? "值班獸醫師"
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

  const addBloodTest = (report: Omit<BloodTestReport, "id">) => {
    const newReport: BloodTestReport = { ...report, id: `bt-${Date.now()}` };
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: [...prev.bloodTests, newReport],
      auditLogs: [
        appendAudit(activeMember.name, "新增血檢紀錄", `${activePet?.name || ""}｜${report.date}（${report.metrics.length} 項）`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增血檢紀錄", `已將 ${report.metrics.length} 項數值更新至趨勢圖。`);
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

  const addMedication = (med: Omit<Medication, "id" | "logs">) => {
    const newMed: Medication = { ...med, id: `med-${Date.now()}`, logs: [] };
    setCurrentState((prev) => ({
      ...prev,
      meds: [newMed, ...prev.meds],
      auditLogs: [
        appendAudit(activeMember.name, "新增用藥紀錄", `${activePet?.name || ""}｜${med.name}`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增處方用藥", `${med.name} 已加入每日給藥排程。`);
  };

  const deleteMedication = (medId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.filter((m) => m.id !== medId),
    }));
  };

  const recordMedDose = (medId: string, slotLabel: string, forceDuplicate = false) => {
    const today = getLocalToday();
    const target = currentState.meds.find((m) => m.id === medId);
    if (!target) return { duplicate: false };

    const existing = target.logs.find(
      (l) => l.slotLabel === slotLabel && l.date === today && l.status === "given"
    );
    if (existing && !forceDuplicate) {
      return { duplicate: true, existingBy: existing.takenBy, existingAt: existing.takenAt };
    }

    const time = getLocalTime();
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) =>
        m.id === medId
          ? {
              ...m,
              remainingDoses: Math.max(0, m.remainingDoses - 1),
              logs: [
                {
                  id: `dl-${Date.now()}`,
                  slotLabel,
                  date: today,
                  takenAt: time,
                  takenBy: activeMember.name,
                  status: "given",
                },
                ...m.logs,
              ],
            }
          : m
      ),
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: today,
          category: "依排程給藥",
          title: `${activePet?.name || ""}｜${target.name}（${slotLabel}）按時登錄給藥`,
          points: 5,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "完成給藥勾選",
          `${activePet?.name || ""}｜${target.name}${target.eyeSide ? ` (${target.eyeSide})` : ""} ${slotLabel}`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      "已完成給藥登錄並同步家庭成員",
      `${activeMember.name} 已於 ${time} 完成「${target.name}（${slotLabel}）」，共好點數 +5。`
    );
    return { duplicate: false };
  };

  const updateMedStatus = (medId: string, status: Medication["status"]) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) => (m.id === medId ? { ...m, status } : m)),
    }));
  };

  const addGlucoseReading = (reading: Omit<GlucoseReading, "id" | "loggedBy">) => {
    const newItem: GlucoseReading = {
      ...reading,
      id: `g-${Date.now()}`,
      loggedBy: activeMember.name,
    };
    setCurrentState((prev) => ({
      ...prev,
      glucose: [...prev.glucose, newItem],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: getLocalToday(),
          category: "提交居家監測",
          title: `${activePet?.name || ""}｜登錄居家血糖（${reading.valueMgDl} mg/dL）`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(activeMember.name, "登錄血糖讀值", `${activePet?.name || ""}｜${reading.valueMgDl} mg/dL（${reading.relativeToMeal}）`),
        ...prev.auditLogs,
      ],
    }));
    showToast("已新增血糖紀錄", "已更新至單日曲線，共好點數 +10。");
  };

  const addInsulinRecord = (
    record: Omit<InsulinRecord, "id" | "givenBy" | "givenAt">,
    forceDuplicate = false
  ) => {
    const existing = currentState.insulin.find(
      (i) => i.petId === record.petId && i.date === record.date && i.slotLabel === record.slotLabel
    );
    if (existing && !forceDuplicate) {
      return { duplicate: true, existingBy: existing.givenBy, existingAt: existing.givenAt };
    }

    const time = getLocalTime();
    setCurrentState((prev) => ({
      ...prev,
      insulin: [
        {
          ...record,
          id: `ins-${Date.now()}`,
          givenBy: activeMember.name,
          givenAt: time,
        },
        ...prev.insulin,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "記錄胰島素注射",
          `${activePet?.name || ""}｜${record.slotLabel}（${record.site}）`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      "已完成胰島素注射記錄",
      `${activeMember.name} 已於 ${time} 登錄 ${record.slotLabel}（${record.site}）。`
    );
    return { duplicate: false };
  };

  const addBpRecord = (record: Omit<BloodPressureRecord, "id">) => {
    setCurrentState((prev) => ({
      ...prev,
      bp: [...prev.bp, { ...record, id: `bp-${Date.now()}` }],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: getLocalToday(),
          category: "提交居家監測",
          title: `${activePet?.name || ""}｜登錄收縮壓（${record.systolicMmHg} mmHg）`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
    }));
    showToast("已新增血壓紀錄", "已記錄量測方式與緊張度，共好點數 +10。");
  };

  const addSeizureRecord = (record: Omit<SeizureRecord, "id" | "recordedBy">) => {
    setCurrentState((prev) => ({
      ...prev,
      seizures: [
        { ...record, id: `sz-${Date.now()}`, recordedBy: activeMember.name },
        ...prev.seizures,
      ],
      auditLogs: [
        appendAudit(activeMember.name, "登錄發作日誌", `${activePet?.name || ""}｜持續 ${record.durationSec} 秒`),
        ...prev.auditLogs,
      ],
    }));
    if (record.durationSec >= 300 || record.cluster24h) {
      showToast(
        "紅燈警戒：發作過久或叢集發作",
        "請立即聯絡獸醫師或切換至急診分級模式。",
        "red"
      );
    } else {
      showToast("已儲存發作日誌", "已更新發作時間與頻率紀錄。");
    }
  };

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

  const jumpToVetJournal = (query: string) => {
    setVetJournalSeedQuery(query);
    setMode("vet");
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
        jumpToVetJournal,
        pendingDemoScenarioId,
        triggerDemoScenario,
        clearPendingDemoScenario: () => setPendingDemoScenarioId(null),
        toast,
        showToast,
        dismissToast: () => setToast(null),
        addPet,
        updatePetTargets,
        addFamilyMember,
        removeFamilyMember,
        saveHandover,
        addDiaryEntry,
        deleteDiaryEntry,
        addDiaryMessage,
        addBloodTest,
        addClinicVisit,
        toggleVisitAuth,
        addMedication,
        deleteMedication,
        recordMedDose,
        updateMedStatus,
        addGlucoseReading,
        addInsulinRecord,
        addBpRecord,
        addSeizureRecord,
        completeEduQuiz,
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
