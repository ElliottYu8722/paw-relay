"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  FAMILY_MEMBERS,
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
  GlucoseReading,
  InsulinRecord,
  Medication,
  PetProfile,
  PointHistoryItem,
  SeizureRecord,
  SoapHandover,
} from "@/types/pet";

const STORAGE_KEY = "paw_relay_state_v1";

export type AppMode = "owner" | "vet";
export type OwnerTab = "triage" | "diary" | "meds" | "chronic" | "points";

interface PersistedState {
  pets: PetProfile[];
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

interface ToastNotification {
  id: string;
  title: string;
  body: string;
  tone: "teal" | "red" | "amber";
}

interface AppContextValue extends PersistedState {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  ownerTab: OwnerTab;
  setOwnerTab: (tab: OwnerTab) => void;
  activePetId: string;
  setActivePetId: (id: string) => void;
  activePet: PetProfile;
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

  // Actions
  addPet: (pet: Omit<PetProfile, "id">) => void;
  saveHandover: (handover: SoapHandover, syncToDiary: boolean) => void;
  addDiaryEntry: (entry: Omit<DiaryEntry, "id" | "messages">) => void;
  addDiaryMessage: (diaryId: string, content: string, senderRole?: "owner" | "vet" | "assistant") => void;
  addBloodTest: (report: Omit<BloodTestReport, "id">) => void;
  toggleVisitAuth: (visitId: string) => void;
  recordMedDose: (medId: string, slotLabel: string, forceDuplicate?: boolean) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  updateMedStatus: (medId: string, status: Medication["status"]) => void;
  addGlucoseReading: (reading: Omit<GlucoseReading, "id" | "loggedBy">) => void;
  addInsulinRecord: (record: Omit<InsulinRecord, "id" | "givenBy" | "givenAt">, forceDuplicate?: boolean) => { duplicate: boolean; existingBy?: string; existingAt?: string };
  addBpRecord: (record: Omit<BloodPressureRecord, "id">) => void;
  addSeizureRecord: (record: Omit<SeizureRecord, "id" | "recordedBy">) => void;
  completeEduQuiz: (articleId: string, title: string, points: number) => void;
  resetDemoData: () => void;
}

const DEFAULT_STATE: PersistedState = {
  pets: INITIAL_PETS,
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

const AppContext = createContext<AppContextValue | null>(null);

function nowTimeString() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function todayDateString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(DEFAULT_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<AppMode>("owner");
  const [ownerTab, setOwnerTab] = useState<OwnerTab>("triage");
  const [activePetId, setActivePetId] = useState<string>(INITIAL_PETS[0].id);
  const [activeMemberId, setActiveMemberId] = useState<string>(FAMILY_MEMBERS[0].id);
  const [vetJournalSeedQuery, setVetJournalSeedQuery] = useState<string>(
    "feline diabetes mellitus insulin consensus"
  );
  const [pendingDemoScenarioId, setPendingDemoScenarioId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotification | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<PersistedState>;
        setState({ ...DEFAULT_STATE, ...parsed });
      }
    } catch {
      // Ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state, hydrated]);

  const showToast = (title: string, body: string, tone: ToastNotification["tone"] = "teal") => {
    const id = `toast-${Date.now()}`;
    setToast({ id, title, body, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  };

  const activePet = useMemo(
    () => state.pets.find((p) => p.id === activePetId) || state.pets[0],
    [state.pets, activePetId]
  );

  const activeMember = useMemo(
    () => FAMILY_MEMBERS.find((m) => m.id === activeMemberId) || FAMILY_MEMBERS[0],
    [activeMemberId]
  );

  const appendAudit = (actor: string, action: string, detail: string): AuditLogEntry => ({
    id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: `${todayDateString()} ${nowTimeString()}`,
    actor,
    action,
    detail,
  });

  const addPet = (petData: Omit<PetProfile, "id">) => {
    const newPet: PetProfile = { ...petData, id: `pet-${Date.now()}` };
    setState((prev) => ({
      ...prev,
      pets: [...prev.pets, newPet],
      auditLogs: [appendAudit(activeMember.name, "新增寵物健康檔", `${newPet.name}（${newPet.breed}）`), ...prev.auditLogs],
    }));
    setActivePetId(newPet.id);
    showToast("已建立寵物健康檔", `${newPet.name} 已加入您的家庭健康檔案。`);
  };

  const saveHandover = (handover: SoapHandover, syncToDiary: boolean) => {
    const finalized: SoapHandover = { ...handover, syncedToDiary: syncToDiary };
    setState((prev) => {
      const nextDiaries = syncToDiary
        ? [
            {
              id: `d-${Date.now()}`,
              petId: handover.petId,
              date: todayDateString(),
              mood: handover.level === "red" ? "焦躁" : handover.level === "amber" ? "偏低" : "良好",
              appetite: handover.level === "red" ? "減少" : "正常",
              waterIntake: "正常",
              elimination: "見急診交接單記錄",
              summary: `【急診交接回寫】${handover.actionTitle}｜${handover.chiefComplaintTimeline}`,
              tags: ["急診交接回寫", handover.level === "red" ? "紅燈行動" : handover.level === "amber" ? "黃燈觀察" : "綠燈追蹤"],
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
              date: todayDateString(),
              clinicName: handover.recommendedClinics[0]?.name || "急診預先交接（待院所接診）",
              vetName: "值班急診團隊",
              chiefComplaint: handover.chiefComplaintTimeline,
              clinicalNotes: `系統整理交接單（非診斷）：${handover.actionTitle}`,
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
            "系統自動回寫",
            "產出 30 秒急診交接單",
            `${activePet.name}｜${handover.actionTitle}${syncToDiary ? "（已回寫健康日記與就診紀錄）" : ""}`
          ),
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      "30 秒交接單已存檔",
      syncToDiary ? "已自動回寫至今日健康日記與就診時間軸，獸醫師端可立即檢視。" : "已儲存至交接紀錄。"
    );
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, "id" | "messages">) => {
    const newEntry: DiaryEntry = { ...entry, id: `d-${Date.now()}`, messages: [] };
    setState((prev) => ({
      ...prev,
      diaries: [newEntry, ...prev.diaries],
      auditLogs: [appendAudit(activeMember.name, "新增健康日記", `${activePet.name}｜${entry.date} 居家觀察`), ...prev.auditLogs],
    }));
    showToast("健康日記已更新", "今日觀察已整理至時間軸，並同步納入下次就診前重點清單。");
  };

  const addDiaryMessage = (
    diaryId: string,
    content: string,
    senderRole: "owner" | "vet" | "assistant" = mode === "vet" ? "vet" : "owner"
  ) => {
    if (!content.trim()) return;
    const senderName =
      senderRole === "vet" ? "值班獸醫師（示範）" : senderRole === "assistant" ? "獸醫助理（示範）" : activeMember.name;
    setState((prev) => ({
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
                  timestamp: nowTimeString(),
                },
              ],
            }
          : d
      ),
    }));
  };

  const addBloodTest = (report: Omit<BloodTestReport, "id">) => {
    const newReport: BloodTestReport = { ...report, id: `bt-${Date.now()}` };
    setState((prev) => ({
      ...prev,
      bloodTests: [...prev.bloodTests, newReport],
      auditLogs: [appendAudit(activeMember.name, "人工確認血檢入帳", `${activePet.name}｜${report.date} ${report.labName}`), ...prev.auditLogs],
    }));
    showToast("血檢報告已入帳", "已更新單項趨勢圖與「建議與獸醫師討論的項目」。");
  };

  const toggleVisitAuth = (visitId: string) => {
    setState((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v.id === visitId ? { ...v, authorizedForEmergency: !v.authorizedForEmergency } : v
      ),
    }));
  };

  const recordMedDose = (medId: string, slotLabel: string, forceDuplicate = false) => {
    const today = todayDateString();
    const target = state.meds.find((m) => m.id === medId);
    if (!target) return { duplicate: false };

    const existing = target.logs.find(
      (l) => l.slotLabel === slotLabel && l.date === today && l.status === "given"
    );
    if (existing && !forceDuplicate) {
      return { duplicate: true, existingBy: existing.takenBy, existingAt: existing.takenAt };
    }

    const time = nowTimeString();
    setState((prev) => ({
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
          title: `${activePet.name}｜${target.name}（${slotLabel}）按時登錄給藥`,
          points: 5,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "完成給藥勾選",
          `${activePet.name}｜${target.name}${target.eyeSide ? ` (${target.eyeSide})` : ""} ${slotLabel}，已同步通知家庭成員`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      "已同步通知家庭成員（防重複給藥）",
      `${activeMember.name} 已於 ${time} 完成「${target.name}（${slotLabel}）」給藥，共好點數 +5。`
    );
    return { duplicate: false };
  };

  const updateMedStatus = (medId: string, status: Medication["status"]) => {
    setState((prev) => ({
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
    setState((prev) => ({
      ...prev,
      glucose: [...prev.glucose, newItem],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: todayDateString(),
          category: "提交居家監測",
          title: `${activePet.name}｜登錄居家血糖讀值（${reading.valueMgDl} mg/dL）`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(activeMember.name, "登錄血糖讀值", `${activePet.name}｜${reading.valueMgDl} mg/dL（${reading.relativeToMeal}）`),
        ...prev.auditLogs,
      ],
    }));
    showToast("血糖紀錄已更新", "已併入單日曲線（系統不調整劑量，數值僅供與獸醫師討論），共好點數 +10。");
  };

  const addInsulinRecord = (
    record: Omit<InsulinRecord, "id" | "givenBy" | "givenAt">,
    forceDuplicate = false
  ) => {
    const existing = state.insulin.find(
      (i) => i.petId === record.petId && i.date === record.date && i.slotLabel === record.slotLabel
    );
    if (existing && !forceDuplicate) {
      return { duplicate: true, existingBy: existing.givenBy, existingAt: existing.givenAt };
    }

    const time = nowTimeString();
    setState((prev) => ({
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
          `${activePet.name}｜${record.slotLabel}（部位：${record.site}，注射前${record.fedBefore ? "已進食" : "未進食"}）`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      "胰島素注射已同步全家",
      `${activeMember.name} 已於 ${time} 完成 ${record.slotLabel} 注射（${record.site}），其他家人已收到防重複提醒。`
    );
    return { duplicate: false };
  };

  const addBpRecord = (record: Omit<BloodPressureRecord, "id">) => {
    setState((prev) => ({
      ...prev,
      bp: [...prev.bp, { ...record, id: `bp-${Date.now()}` }],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: todayDateString(),
          category: "提交居家監測",
          title: `${activePet.name}｜登錄血壓量測（${record.systolicMmHg} mmHg）`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
    }));
    showToast("血壓紀錄已更新", "已標註量測方式與緊張度，共好點數 +10。");
  };

  const addSeizureRecord = (record: Omit<SeizureRecord, "id" | "recordedBy">) => {
    setState((prev) => ({
      ...prev,
      seizures: [
        { ...record, id: `sz-${Date.now()}`, recordedBy: activeMember.name },
        ...prev.seizures,
      ],
      auditLogs: [
        appendAudit(activeMember.name, "登錄癲癇發作日誌", `${activePet.name}｜持續 ${record.durationSec} 秒`),
        ...prev.auditLogs,
      ],
    }));
    if (record.durationSec >= 300 || record.cluster24h) {
      showToast(
        "紅燈警戒：發作過久或叢集發作",
        "請立即聯絡獸醫師或切換至急診模式，系統已將本次日誌備妥可帶入交接單。",
        "red"
      );
    } else {
      showToast("發作日誌已儲存", "已更新發作頻率圖與交接單背景紀錄。");
    }
  };

  const completeEduQuiz = (articleId: string, title: string, points: number) => {
    if (state.completedEduIds.includes(articleId)) return;
    setState((prev) => ({
      ...prev,
      completedEduIds: [...prev.completedEduIds, articleId],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: todayDateString(),
          category: "衛教學習測驗",
          title: `完成獸醫審閱衛教小測驗：${title}`,
          points,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
    }));
    showToast("衛教小測驗全數答對！", `已核實發放共好健康點數 +${points} 點（本篇限領一次）。`);
  };

  const jumpToVetJournal = (query: string) => {
    setVetJournalSeedQuery(query);
    setMode("vet");
  };

  const triggerDemoScenario = (scenarioId: string, petId: string) => {
    setMode("owner");
    setOwnerTab("triage");
    setActivePetId(petId);
    setPendingDemoScenarioId(scenarioId);
  };

  const clearPendingDemoScenario = () => {
    setPendingDemoScenarioId(null);
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    setActivePetId(INITIAL_PETS[0].id);
    setActiveMemberId(FAMILY_MEMBERS[0].id);
    showToast("已還原 Demo 初始情境", "3 隻示範毛孩與所有互動資料已重置，可重新上台演練！");
  };

  return (
    <AppContext.Provider
      value={{
        ...state,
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
        clearPendingDemoScenario,
        toast,
        showToast,
        dismissToast: () => setToast(null),
        addPet,
        saveHandover,
        addDiaryEntry,
        addDiaryMessage,
        addBloodTest,
        toggleVisitAuth,
        recordMedDose,
        updateMedStatus,
        addGlucoseReading,
        addInsulinRecord,
        addBpRecord,
        addSeizureRecord,
        completeEduQuiz,
        resetDemoData,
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
