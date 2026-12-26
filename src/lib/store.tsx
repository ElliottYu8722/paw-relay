"use client";

import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  FAMILY_MEMBERS as DEMO_FAMILY_MEMBERS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BLOOD_TESTS,
  INITIAL_CARE_TRACKERS,
  INITIAL_DIARIES,
  INITIAL_FRIEND_CONNECTIONS,
  INITIAL_HANDOVERS,
  INITIAL_IMAGING_REPORTS,
  INITIAL_MEDS,
  INITIAL_PETS,
  INITIAL_POINT_HISTORY,
  INITIAL_PREVENTION,
  INITIAL_TRACKER_ENTRIES,
  INITIAL_VISITS,
} from "@/data/demoData";
import { TRACKER_TEMPLATES } from "@/data/trackerTemplates";
import { isRespiratoryRateTracker } from "@/lib/breathingRate";
import { patchDelivery } from "@/lib/cloud/client";
import { uploadPhoto } from "@/lib/community/client";
import { clearDemoDaily, clearStaleDemo, DEMO_FLAG, demoBootAction } from "@/lib/daily/store";
import { clearAllImagesFromDb, getImageFromDb, saveImageToDb } from "@/lib/imageDb";
import {
  decodePortableImagingPackage,
  encodePortableImagingPackage,
  type PortableImagingBundleItem,
  sanitizeImagingReportsForSyncPacket,
} from "@/lib/imagingReport";
import { formatLocalDate } from "@/lib/localDate";
import {
  generatePetFriendCode,
  MALE_CAT_URINARY_REMINDER,
  sanitizePetHighRiskFactors,
} from "@/lib/petUtils";
import { applySessionAction } from "@/lib/sessionRole";
import {
  decodeVetSyncPacket,
  encodeVetSyncPacket,
  type VetToOwnerSyncPacket,
} from "@/lib/syncPacket";
import type {
  AnonStat,
  AuditLogEntry,
  BloodTestReport,
  CareTracker,
  CareTrackerEntry,
  ClinicVisit,
  DiaryEntry,
  DoseStatus,
  FamilyMember,
  FamilyRole,
  FriendConnection,
  ImagingModality,
  ImagingPhotoItem,
  ImagingReportRecord,
  Medication,
  PetProfile,
  PointHistoryItem,
  PreventionRecord,
  RedeemedVoucher,
  RewardVoucherCatalogItem,
  SoapHandover,
} from "@/types/pet";

const REAL_STORAGE_KEY = "paw_relay_real_workspace_v3";
const REALTIME_CHANNEL_NAME = "paw_relay_realtime_v1";
const OWNER_READ_DELIVERIES_KEY = "paw_relay_owner_read_deliveries_v1";

export type AppMode = "owner" | "vet";
export type OwnerTab =
  | "triage"
  | "records"
  | "diary"
  | "imaging"
  | "meds"
  | "trackers"
  | "connect"
  | "points";

export function getLocalToday(): string {
  return formatLocalDate(new Date());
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
  imagingReports: ImagingReportRecord[];
  visits: ClinicVisit[];
  meds: Medication[];
  careTrackers: CareTracker[];
  trackerEntries: CareTrackerEntry[];
  auditLogs: AuditLogEntry[];
  pointHistory: PointHistoryItem[];
  completedEduIds: string[];
  redeemedVouchers: RedeemedVoucher[];
  prevention: PreventionRecord[];
  friendConnections: FriendConnection[];
  shareInbox: string[];
  statsOptIn: boolean;
  anonStats: AnonStat[];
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
  imagingReports: [],
  visits: [],
  meds: [],
  careTrackers: [],
  trackerEntries: [],
  auditLogs: [],
  pointHistory: [],
  completedEduIds: [],
  redeemedVouchers: [],
  prevention: [],
  friendConnections: [],
  shareInbox: [],
  statsOptIn: false,
  anonStats: [],
};

const DEMO_SANDBOX_STATE: WorkspaceState = {
  pets: INITIAL_PETS,
  familyMembers: DEMO_FAMILY_MEMBERS,
  handovers: INITIAL_HANDOVERS,
  diaries: INITIAL_DIARIES,
  bloodTests: INITIAL_BLOOD_TESTS,
  imagingReports: INITIAL_IMAGING_REPORTS,
  visits: INITIAL_VISITS,
  meds: INITIAL_MEDS,
  careTrackers: INITIAL_CARE_TRACKERS,
  trackerEntries: INITIAL_TRACKER_ENTRIES,
  auditLogs: INITIAL_AUDIT_LOGS,
  pointHistory: INITIAL_POINT_HISTORY,
  completedEduIds: [],
  redeemedVouchers: [],
  prevention: INITIAL_PREVENTION,
  friendConnections: INITIAL_FRIEND_CONNECTIONS,
  shareInbox: [],
  statsOptIn: false,
  anonStats: [],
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
  sessionRole: AppMode | null;
  sessionHydrated: boolean;
  loginAs: (role: AppMode, demo?: boolean) => void;
  logout: () => void;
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
  breathingCounterToken: number;
  openBreathingCounter: () => void;
  setRestingRrAlert: (petId: string, bpm: number | null) => void;

  unreadOwnerCount: number;
  unreadLabsAndVisitsCount: number;
  unreadImagingCount: number;
  markOwnerItemsRead: () => void;
  markOwnerBloodRead: () => void;
  markOwnerVisitsRead: () => void;
  markOwnerImagingRead: () => void;
  readCloudDeliveryIds: Record<string, boolean>;
  markCloudDeliveriesRead: (ids: string[]) => void;

  toast: ToastNotification | null;
  showToast: (title: string, body: string, tone?: ToastNotification["tone"], ms?: number) => void;
  dismissToast: () => void;

  // Pet CRUD
  addPet: (pet: Omit<PetProfile, "id">) => void;
  ensurePetRecord: (pet: Omit<PetProfile, "id"> & { id?: string }) => PetProfile;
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

  // Prevention (Parasites & Vaccines) CRUD
  addPrevention: (record: Omit<PreventionRecord, "id">) => void;
  updatePrevention: (recordId: string, updates: Partial<Omit<PreventionRecord, "id" | "petId">>) => void;
  deletePrevention: (recordId: string) => void;

  // Friend Connections (Vet <-> Owner) & Portable Sync
  addFriendConnection: (conn: Omit<FriendConnection, "id" | "connectedAt">) => void;
  removeFriendConnection: (connId: string) => void;
  updateFriendPermissions: (
    connId: string,
    permissions: FriendConnection["permissions"]
  ) => void;
  importVetSyncCode: (rawCode: string) => { ok: boolean; summary: string; hasImaging?: boolean };

  // Blood Test & Visit CRUD (including Vet -> Owner Push!)
  addBloodTest: (report: Omit<BloodTestReport, "id">) => void;
  sendVetBloodTestToOwner: (report: Omit<BloodTestReport, "id">) => string;
  updateBloodTest: (reportId: string, updates: Partial<Omit<BloodTestReport, "id" | "petId">>) => void;
  deleteBloodTest: (reportId: string) => void;
  addClinicVisit: (visit: Omit<ClinicVisit, "id">) => void;
  sendVetVisitToOwner: (visit: Omit<ClinicVisit, "id">, alsoWriteDiarySummary?: boolean) => string;
  toggleVisitAuth: (visitId: string) => void;

  // Imaging Reports CRUD (CT / MRI / X光 / 超音波 / 外觀 — Vet <-> Owner)
  addOwnerImagingReports: (
    batches: {
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName?: string;
      photos: ImagingPhotoItem[];
    }[]
  ) => void;
  ingestCloudImagingReports: (
    batches: {
      id: string;
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName?: string;
      vetName?: string;
      photos: ImagingPhotoItem[];
    }[]
  ) => void;
  sendVetImagingReportsToOwner: (
    batches: {
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName: string;
      vetName: string;
      clinicCode?: string;
      photos: ImagingPhotoItem[];
    }[]
  ) => Promise<{ syncCode: string; portablePackageJson: string }>;
  updateImagingPhotoMeta: (
    reportId: string,
    photoId: string,
    updates: { title?: string; annotation?: string; photoRef?: string }
  ) => void;
  deleteImagingPhoto: (reportId: string, photoId: string) => void;
  exportDateImagingPackage: (petId: string, date?: string) => Promise<string>;
  importPortableImagingJson: (rawJson: string) => Promise<{ ok: boolean; summary: string }>;

  pushShareInbox: (text: string) => void;
  setStatsOptIn: (on: boolean) => void;
  recordAnonStat: (stat: AnonStat) => void;

  // Medication CRUD + Owner-Selectable Dose Time + 3-state Dose + Vet Confirm
  addMedication: (med: Omit<Medication, "id" | "logs">) => void;
  updateMedication: (medId: string, updates: Partial<Omit<Medication, "id" | "petId" | "logs">>) => void;
  deleteMedication: (medId: string) => void;
  toggleVetMedConfirm: (medId: string) => void;
  recordMedDose: (
    medId: string,
    slotLabel: string,
    status?: DoseStatus,
    forceDuplicate?: boolean,
    customTime?: string,
    customDate?: string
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

  // Education, Points & Vouchers
  completeEduQuiz: (articleId: string, title: string, points: number) => void;
  redeemVoucher: (item: RewardVoucherCatalogItem) => { ok: boolean; voucher?: RedeemedVoucher };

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
  const [demoHydrated, setDemoHydrated] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [mode, setModeState] = useState<AppMode>("owner");
  const [sessionRole, setSessionRole] = useState<AppMode | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);

  const setMode = (next: AppMode) => {
    try {
      applySessionAction(localStorage, { type: "login", role: next });
    } catch {
      // Ignore private-mode storage failures.
    }
    setModeState(next);
    setSessionRole(next);
  };

  const logout = () => {
    try {
      applySessionAction(localStorage, { type: "logout" });
    } catch {
      // Ignore private-mode storage failures.
    }
    setSessionRole(null);
  };
  const [ownerTab, setOwnerTab] = useState<OwnerTab>("triage");
  const [activePetId, setActivePetId] = useState<string>("");
  const [activeMemberId, setActiveMemberId] = useState<string>("self-owner");
  const [vetJournalSeedQuery, setVetJournalSeedQuery] = useState<string>(
    "feline diabetes mellitus SGLT2 inhibitor"
  );
  const [pendingDemoScenarioId, setPendingDemoScenarioId] = useState<string | null>(null);
  const [breathingCounterToken, setBreathingCounterToken] = useState(0);
  const [toast, setToast] = useState<ToastNotification | null>(null);
  const [readCloudDeliveryIds, setReadCloudDeliveryIds] = useState<Record<string, boolean>>({});
  const channelRef = useRef<BroadcastChannel | null>(null);

  const showToast = (
    title: string,
    body: string,
    tone: ToastNotification["tone"] = "teal",
    ms = 4800
  ) => {
    const id = `toast-${Date.now()}`;
    setToast({ id, title, body, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, ms);
  };

  useEffect(() => {
    try {
      const saved = applySessionAction(localStorage, { type: "restore" });
      if (saved) {
        setSessionRole(saved);
        setModeState(saved);
      }
    } catch {
      // Ignore unreadable session storage.
    }
    try {
      const savedRead = localStorage.getItem(OWNER_READ_DELIVERIES_KEY);
      if (savedRead) {
        const parsed = JSON.parse(savedRead) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") setReadCloudDeliveryIds(parsed);
      }
    } catch {
      // Ignore unreadable delivery read cache.
    }
    setSessionHydrated(true);
  }, []);

  useEffect(() => {
    const flag = typeof localStorage === "undefined" ? null : localStorage.getItem(DEMO_FLAG);
    if (demoBootAction(flag) === "keep") setIsDemoActive(true);
    else clearStaleDemo(false);
    setDemoHydrated(true);
  }, []);

  useEffect(() => {
    if (!demoHydrated || isDemoActive) return;
    clearStaleDemo(false);
  }, [demoHydrated, isDemoActive]);

  // Load real workspace safely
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
          prevention: Array.isArray(parsed.prevention) ? parsed.prevention : [],
          friendConnections: Array.isArray(parsed.friendConnections) ? parsed.friendConnections : [],
          redeemedVouchers: Array.isArray(parsed.redeemedVouchers) ? parsed.redeemedVouchers : [],
          imagingReports: Array.isArray(parsed.imagingReports) ? parsed.imagingReports : [],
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

  // Cross-tab BroadcastChannel for live Owner <-> Vet multi-tab demos
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(REALTIME_CHANNEL_NAME);
    channelRef.current = ch;
    ch.onmessage = (ev) => {
      const msg = ev.data as { kind?: string; isDemo?: boolean; state?: WorkspaceState; notice?: string };
      if (msg?.kind === "sync_state" && msg.state) {
        if (msg.isDemo) setDemoState(msg.state);
        else setRealState(msg.state);
        if (msg.notice) {
          showToast("已同步最新醫病資料", msg.notice, "teal", 3800);
        }
      }
    };
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  // Persist real workspace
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
        "請先匯出備份，並清掉較舊的資料。",
        "red"
      );
    }
  }, [realState, hydrated]);

  // Register Service Worker
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Silent in dev
      });
    }
  }, []);

  const currentState = isDemoActive ? demoState : realState;

  const broadcastNext = (nextState: WorkspaceState, notice?: string) => {
    try {
      channelRef.current?.postMessage({
        kind: "sync_state",
        isDemo: isDemoActive,
        state: nextState,
        notice,
      });
    } catch {
      // Ignore broadcast errors
    }
  };

  const setCurrentState = (
    updater: (prev: WorkspaceState) => WorkspaceState,
    broadcastNotice?: string
  ) => {
    if (isDemoActive) {
      setDemoState((prev) => {
        const next = updater(prev);
        if (broadcastNotice) broadcastNext(next, broadcastNotice);
        return next;
      });
    } else {
      setRealState((prev) => {
        const next = updater(prev);
        if (broadcastNotice) broadcastNext(next, broadcastNotice);
        return next;
      });
    }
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

  const unreadLabsAndVisitsCount = useMemo(() => {
    if (!activePet) return 0;
    const unreadVisits = currentState.visits.filter(
      (v) => v.petId === activePet.id && v.unreadByOwner
    ).length;
    const unreadLabs = currentState.bloodTests.filter(
      (b) => b.petId === activePet.id && b.unreadByOwner
    ).length;
    return unreadVisits + unreadLabs;
  }, [currentState.visits, currentState.bloodTests, activePet]);

  const unreadImagingCount = useMemo(() => {
    if (!activePet) return 0;
    return currentState.imagingReports.filter(
      (ir) => ir.petId === activePet.id && ir.unreadByOwner && ir.photos.length > 0
    ).length;
  }, [currentState.imagingReports, activePet]);

  const unreadOwnerCount = unreadLabsAndVisitsCount + unreadImagingCount;

  const markOwnerItemsRead = () => {
    if (!activePet) return;
    setCurrentState((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v.petId === activePet.id && v.unreadByOwner ? { ...v, unreadByOwner: false } : v
      ),
      bloodTests: prev.bloodTests.map((b) =>
        b.petId === activePet.id && b.unreadByOwner ? { ...b, unreadByOwner: false } : b
      ),
    }));
  };

  const markOwnerBloodRead = () => {
    if (!activePet) return;
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: prev.bloodTests.map((b) =>
        b.petId === activePet.id && b.unreadByOwner ? { ...b, unreadByOwner: false } : b
      ),
    }));
  };

  const markOwnerVisitsRead = () => {
    if (!activePet) return;
    setCurrentState((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v.petId === activePet.id && v.unreadByOwner ? { ...v, unreadByOwner: false } : v
      ),
    }));
  };

  const markOwnerImagingRead = () => {
    if (!activePet) return;
    setCurrentState((prev) => ({
      ...prev,
      imagingReports: prev.imagingReports.map((ir) =>
        ir.petId === activePet.id && ir.unreadByOwner ? { ...ir, unreadByOwner: false } : ir
      ),
    }));
  };

  const markCloudDeliveriesRead = (ids: string[]) => {
    const fresh = ids.filter((id) => id && !readCloudDeliveryIds[id]);
    if (fresh.length === 0) return;
    setReadCloudDeliveryIds((prev) => {
      const next = { ...prev };
      for (const id of fresh) next[id] = true;
      try {
        localStorage.setItem(OWNER_READ_DELIVERIES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
    for (const id of fresh) {
      void patchDelivery(id, { read: true }).catch(() => undefined);
    }
  };

  const appendAudit = (actor: string, action: string, detail: string): AuditLogEntry => ({
    id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: `${getLocalToday()} ${getLocalTime()}`,
    actor,
    action,
    detail,
  });

  // Auto-import URL ?vet_sync=... packet when Owner clicks a Vet's LINE/QR link!
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const syncParam = params.get("vet_sync");
    if (!syncParam || !syncParam.includes("PAWSYNC1.")) return;
    const res = importVetSyncCode(syncParam);
    if (res.ok) {
      setMode("owner");
      setOwnerTab(res.hasImaging ? "imaging" : "records");
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // === DEMO ISOLATION ===
  const enterDemoMode = () => {
    if (typeof localStorage !== "undefined") localStorage.setItem(DEMO_FLAG, "1");
    setIsDemoActive(true);
    setDemoState(DEMO_SANDBOX_STATE);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已進入示範沙盒", "已載入模擬毛孩與示範資料。", "teal", 2400);
  };

  const exitDemoMode = () => {
    clearDemoDaily();
    setIsDemoActive(false);
    setActivePetId(realState.pets[0]?.id || "");
    setActiveMemberId(realState.familyMembers[0]?.id || "self-owner");
    showToast("已回到正式空間", "模擬資料已隱藏。");
  };

  const loginAs = (role: AppMode, demo = false) => {
    if (demo) {
      enterDemoMode();
    } else {
      clearDemoDaily();
      setIsDemoActive(false);
      setActivePetId(realState.pets[0]?.id || "");
      setActiveMemberId(realState.familyMembers[0]?.id || "self-owner");
    }
    setMode(role);
  };

  const resetDemoData = () => {
    if (typeof localStorage !== "undefined") localStorage.setItem(DEMO_FLAG, "1");
    setDemoState(DEMO_SANDBOX_STATE);
    setIsDemoActive(true);
    setActivePetId(DEMO_SANDBOX_STATE.pets[0].id);
    setActiveMemberId(DEMO_SANDBOX_STATE.familyMembers[0].id);
    showToast("已還原示範資料", "演練資料已重置。");
  };

  const triggerDemoScenario = (scenarioId: string, petId: string) => {
    if (typeof localStorage !== "undefined") localStorage.setItem(DEMO_FLAG, "1");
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
    const id = `pet-${Date.now()}`;
    const newPet: PetProfile = sanitizePetHighRiskFactors({
      ...petData,
      id,
      friendCode: petData.friendCode || generatePetFriendCode(id, petData.name),
      weightHistory: [{ date: today, weightKg: petData.weightKg }],
    });
    setCurrentState((prev) => ({
      ...prev,
      pets: [...prev.pets, newPet],
      auditLogs: [
        appendAudit(activeMember.name, "建立寵物健康檔", `${newPet.name}（${newPet.breed || "品種未填"}・好友碼 ${newPet.friendCode}）`),
        ...prev.auditLogs,
      ],
    }));
    setActivePetId(newPet.id);
    showToast("已建立健康檔", `${newPet.name} 已建立。`);
  };

  const ensurePetRecord = (petData: Omit<PetProfile, "id"> & { id?: string }): PetProfile => {
    const today = getLocalToday();
    const existing = petData.id ? currentState.pets.find((p) => p.id === petData.id) : undefined;
    if (existing) {
      const needsPatch =
        (petData.ownerName && !existing.ownerName) ||
        (petData.caseNo && !existing.caseNo) ||
        (petData.friendCode && !existing.friendCode);
      if (needsPatch) {
        updatePet(existing.id, {
          ownerName: existing.ownerName || petData.ownerName,
          caseNo: existing.caseNo || petData.caseNo,
          friendCode: existing.friendCode || petData.friendCode,
        });
      }
      return existing;
    }
    const id = petData.id || `pet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPet: PetProfile = sanitizePetHighRiskFactors({
      ...petData,
      id,
      avatarEmoji: (petData.avatarEmoji || petData.name || "毛").slice(0, 1),
      friendCode: petData.friendCode || generatePetFriendCode(id, petData.name),
      weightHistory: [{ date: today, weightKg: petData.weightKg }],
    });
    setCurrentState((prev) => {
      if (prev.pets.some((p) => p.id === id)) return prev;
      return {
        ...prev,
        pets: [...prev.pets, newPet],
        auditLogs: [
          appendAudit(activeMember.name, "建立病患病歷", `${newPet.name}（病例號 ${newPet.caseNo || "未編"}・好友碼 ${newPet.friendCode}）`),
          ...prev.auditLogs,
        ],
      };
    });
    return newPet;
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
    showToast("已更新健康檔", "體重、病史與過敏已更新。");
  };

  const deletePet = (petId: string) => {
    const remaining = currentState.pets.filter((p) => p.id !== petId);
    setCurrentState((prev) => ({
      ...prev,
      pets: prev.pets.filter((p) => p.id !== petId),
      handovers: prev.handovers.filter((h) => h.petId !== petId),
      diaries: prev.diaries.filter((d) => d.petId !== petId),
      bloodTests: prev.bloodTests.filter((b) => b.petId !== petId),
      imagingReports: prev.imagingReports.filter((ir) => ir.petId !== petId),
      visits: prev.visits.filter((v) => v.petId !== petId),
      meds: prev.meds.filter((m) => m.petId !== petId),
      careTrackers: prev.careTrackers.filter((t) => t.petId !== petId),
      trackerEntries: prev.trackerEntries.filter((e) => e.petId !== petId),
      prevention: prev.prevention.filter((pr) => pr.petId !== petId),
      friendConnections: prev.friendConnections.filter((fc) => fc.petId !== petId),
    }));
    setActivePetId(remaining[0]?.id || "");
    showToast("已刪除寵物檔案", "相關紀錄已一併移除。");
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
    showToast("已新增家人", `${member.name} 已加入。`);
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
    setCurrentState(
      (prev) => {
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
      },
      `${petName} 已上傳最新 30 秒急診交接單`
    );

    showToast(
      "交接單已儲存",
      syncToDiary ? "已寫入日記與就診紀錄。" : "已存進交接紀錄。"
    );
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, "id" | "messages">) => {
    const newEntry: DiaryEntry = {
      ...entry,
      time: entry.time || getLocalTime(),
      id: `d-${Date.now()}`,
      messages: [],
    };
    setCurrentState((prev) => {
      const nextPets =
        entry.weightKg || entry.bcsScore
          ? prev.pets.map((p) => {
              if (p.id !== entry.petId) return p;
              const updatedWeight = entry.weightKg ?? p.weightKg;
              const prevHist = p.weightHistory || [];
              return {
                ...p,
                weightKg: updatedWeight,
                bcsScore: entry.bcsScore ?? p.bcsScore,
                weightHistory: entry.weightKg
                  ? [...prevHist, { date: entry.date, weightKg: entry.weightKg }]
                  : prevHist,
              };
            })
          : prev.pets;
      return {
        ...prev,
        pets: nextPets,
        diaries: [newEntry, ...prev.diaries],
        auditLogs: [
          appendAudit(activeMember.name, "新增健康日記", `${activePet?.name || ""}｜${entry.date}`),
          ...prev.auditLogs,
        ],
      };
    });
    showToast("日記已儲存", "觀察紀錄已加入時間軸。");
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
    setCurrentState(
      (prev) => ({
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
      }),
      `${senderName} 回覆了健康日記留言`
    );
  };

  // === PREVENTION (PARASITES & VACCINES) ===
  const addPrevention = (record: Omit<PreventionRecord, "id">) => {
    const newRecord: PreventionRecord = { ...record, id: `prev-${Date.now()}` };
    const today = getLocalToday();
    setCurrentState(
      (prev) => ({
        ...prev,
        prevention: [newRecord, ...prev.prevention],
        pointHistory: [
          {
            id: `pt-${Date.now()}`,
            date: today,
            category: "延伸：預防保健",
            title: `${activePet?.name || ""}｜完成「${record.label}」預防針／寄生蟲登錄`,
            points: 10,
            verificationStatus: record.sentByVet ? "院所已核實" : "系統已核實",
          },
          ...prev.pointHistory,
        ],
        auditLogs: [
          appendAudit(
            record.sentByVet ? `${record.clinicName || "院所"}（${record.vetName || "獸醫師"}）` : activeMember.name,
            "新增預防針／寄生蟲紀錄",
            `${activePet?.name || ""}｜${record.label}（下次到期：${record.nextDue || "未設定"}）`
          ),
          ...prev.auditLogs,
        ],
      }),
      `已同步新增預防保健紀錄：${record.label}`
    );
    showToast("已儲存預防紀錄", `「${record.label}」已加上到期提醒。`);
  };

  const updatePrevention = (
    recordId: string,
    updates: Partial<Omit<PreventionRecord, "id" | "petId">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      prevention: prev.prevention.map((p) => (p.id === recordId ? { ...p, ...updates } : p)),
    }));
    showToast("已更新預防紀錄", "日期與下次提醒已更新。");
  };

  const deletePrevention = (recordId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      prevention: prev.prevention.filter((p) => p.id !== recordId),
    }));
    showToast("已刪除預防紀錄", "這筆紀錄已移除。");
  };

  // === VET <-> OWNER FRIEND CONNECTIONS & PORTABLE SYNC ===
  const addFriendConnection = (conn: Omit<FriendConnection, "id" | "connectedAt">) => {
    const exists = currentState.friendConnections.some(
      (c) => c.petId === conn.petId && c.clinicCode.toUpperCase() === conn.clinicCode.toUpperCase()
    );
    if (exists) {
      showToast("已在好友名單", `${conn.clinicName} 已綁定。`, "amber");
      return;
    }
    const newConn: FriendConnection = {
      ...conn,
      clinicCode: conn.clinicCode.toUpperCase(),
      id: `fc-${Date.now()}`,
      connectedAt: `${getLocalToday()} ${getLocalTime()}`,
    };
    setCurrentState(
      (prev) => ({
        ...prev,
        friendConnections: [newConn, ...prev.friendConnections],
        pets: prev.pets.map((p) =>
          p.id === conn.petId && (!p.primaryClinic || p.primaryClinic === "待設定常用院所")
            ? { ...p, primaryClinic: conn.clinicName }
            : p
        ),
        auditLogs: [
          appendAudit(
            conn.initiatedBy === "vet" ? `${conn.clinicName}・${conn.vetName}` : activeMember.name,
            "建立醫病好友連結",
            `${conn.petName} ↔ ${conn.clinicName}（${conn.vetName}）`
          ),
          ...prev.auditLogs,
        ],
      }),
      `${conn.petName} 與 ${conn.clinicName}（${conn.vetName}）已成為醫病好友`
    );
    showToast("好友綁定成功", "院所現在可以傳送紀錄。");
  };

  const removeFriendConnection = (connId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      friendConnections: prev.friendConnections.filter((c) => c.id !== connId),
    }));
    showToast("已解除綁定", "已停止與此院所連動。");
  };

  const updateFriendPermissions = (
    connId: string,
    permissions: FriendConnection["permissions"]
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      friendConnections: prev.friendConnections.map((c) =>
        c.id === connId ? { ...c, permissions } : c
      ),
    }));
    showToast("已更新授權", "院所可見範圍已更新。");
  };

  // === BLOOD TESTS & VISITS (INCLUDING VET -> OWNER PUSH!) ===
  const addBloodTest = (report: Omit<BloodTestReport, "id">) => {
    const newReport: BloodTestReport = { ...report, id: `bt-${Date.now()}` };
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: [...prev.bloodTests, newReport],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "新增血檢紀錄",
          `${activePet?.name || ""}｜${report.date}（${report.metrics.length} 項・IDEXX 標準）`
        ),
        ...prev.auditLogs,
      ],
    }));
    showToast("已儲存血檢", `已存入 ${report.metrics.length} 項數值。`);
  };

  const sendVetBloodTestToOwner = (report: Omit<BloodTestReport, "id">): string => {
    const targetPet =
      currentState.pets.find((p) => p.id === report.petId) || activePet;
    const finalized: BloodTestReport = {
      ...report,
      id: `bt-${Date.now()}`,
      sentByVet: true,
      unreadByOwner: true,
      referenceStandard: report.referenceStandard || "IDEXX",
    };

    setCurrentState(
      (prev) => ({
        ...prev,
        bloodTests: [...prev.bloodTests, finalized],
        auditLogs: [
          appendAudit(
            `${report.clinicName || "合作院所"}・${report.vetName || "執業獸醫師"}`,
            "獸醫端上傳血檢給飼主",
            `${targetPet?.name || ""}｜${report.date}（共 ${report.metrics.length} 項 IDEXX 指標）`
          ),
          ...prev.auditLogs,
        ],
      }),
      `收到來自 ${report.clinicName || "獸醫院"} 傳送的最新 IDEXX 血檢報告（${report.metrics.length} 項）！`
    );

    const packet: VetToOwnerSyncPacket = {
      v: 1,
      kind: "vet_push",
      sentAt: `${getLocalToday()} ${getLocalTime()}`,
      clinicName: report.clinicName || "合作動物醫院",
      vetName: report.vetName || "主治獸醫師",
      clinicCode: "VET-SYNC",
      targetPetName: targetPet?.name,
      targetPetFriendCode: targetPet?.friendCode,
      bloodTest: {
        date: finalized.date,
        labName: finalized.labName,
        sourceType: finalized.sourceType,
        verifiedBy: finalized.verifiedBy,
        referenceStandard: "IDEXX",
        sentByVet: true,
        unreadByOwner: true,
        clinicName: finalized.clinicName,
        vetName: finalized.vetName,
        vetComment: finalized.vetComment,
        pdfFileName: finalized.pdfFileName,
        metrics: finalized.metrics,
      },
    };
    const syncCode = encodeVetSyncPacket(packet);
    showToast(
      "已傳送血檢",
      `飼主端已收到 ${report.metrics.length} 項數值。`
    );
    return syncCode;
  };

  const updateBloodTest = (
    reportId: string,
    updates: Partial<Omit<BloodTestReport, "id" | "petId">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: prev.bloodTests.map((b) => (b.id === reportId ? { ...b, ...updates } : b)),
    }));
    showToast("已更新血檢", "數值與趨勢已更新。");
  };

  const deleteBloodTest = (reportId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      bloodTests: prev.bloodTests.filter((b) => b.id !== reportId),
    }));
    showToast("已刪除血檢", "這筆檢驗已移除。");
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
    showToast("已新增就診紀錄", "已加入就診時間軸。");
  };

  const sendVetVisitToOwner = (
    visit: Omit<ClinicVisit, "id">,
    alsoWriteDiarySummary = true
  ): string => {
    const targetPet =
      currentState.pets.find((p) => p.id === visit.petId) || activePet;
    const finalized: ClinicVisit = {
      ...visit,
      id: `v-${Date.now()}`,
      sentByVet: true,
      unreadByOwner: true,
    };

    setCurrentState(
      (prev) => {
        const nextDiaries =
          alsoWriteDiarySummary && visit.postVisitSummary
            ? [
                {
                  id: `d-vet-${Date.now()}`,
                  petId: visit.petId,
                  date: visit.date,
                  time: getLocalTime(),
                  mood: "良好" as const,
                  appetite: "正常" as const,
                  waterIntake: "正常" as const,
                  urinationStatus: "正常" as const,
                  defecationStatus: "正常成型" as const,
                  summary: `【${visit.clinicName}・${visit.vetName} 傳送診後摘要】\n${visit.postVisitSummary}`,
                  tags: ["診後摘要", "院所傳送"],
                  messages: [],
                },
                ...prev.diaries,
              ]
            : prev.diaries;

        return {
          ...prev,
          visits: [finalized, ...prev.visits],
          diaries: nextDiaries,
          pointHistory: [
            {
              id: `pt-visit-${Date.now()}`,
              date: visit.date,
              category: "準時回診",
              title: `${targetPet?.name || ""}｜${visit.clinicName} 完成看診並簽收診後摘要`,
              points: 30,
              verificationStatus: "院所已核實",
            },
            ...prev.pointHistory,
          ],
          auditLogs: [
            appendAudit(
              `${visit.clinicName}・${visit.vetName}`,
              "獸醫端傳送就診紀錄與診後摘要",
              `${targetPet?.name || ""}｜${visit.date} ${visit.chiefComplaint}`
            ),
            ...prev.auditLogs,
          ],
        };
      },
      `收到來自 ${visit.clinicName}（${visit.vetName}）傳送的就診紀錄與診後摘要！`
    );

    const packet: VetToOwnerSyncPacket = {
      v: 1,
      kind: "vet_push",
      sentAt: `${getLocalToday()} ${getLocalTime()}`,
      clinicName: visit.clinicName,
      vetName: visit.vetName,
      clinicCode: "VET-SYNC",
      targetPetName: targetPet?.name,
      targetPetFriendCode: targetPet?.friendCode,
      visit: {
        date: finalized.date,
        time: finalized.time,
        clinicName: finalized.clinicName,
        vetName: finalized.vetName,
        chiefComplaint: finalized.chiefComplaint,
        clinicalNotes: finalized.clinicalNotes,
        careInstructions: finalized.careInstructions,
        postVisitSummary: finalized.postVisitSummary,
        costTier: finalized.costTier,
        nextFollowUpDate: finalized.nextFollowUpDate,
        attachments: finalized.attachments,
        authorizedForEmergency: true,
        sentByVet: true,
        unreadByOwner: true,
      },
    };
    const syncCode = encodeVetSyncPacket(packet);
    showToast(
      "已傳送就診摘要",
      "飼主端已收到這次看診內容。"
    );
    return syncCode;
  };

  const importVetSyncCode = (
    rawCode: string
  ): { ok: boolean; summary: string; hasImaging?: boolean } => {
    const packet = decodeVetSyncPacket(rawCode);
    if (!packet) {
      showToast("同步碼無效", "請貼上獸醫師的傳送碼。", "red");
      return { ok: false, summary: "同步碼格式無效" };
    }

    const matchedPet =
      currentState.pets.find(
        (p) =>
          (packet.targetPetFriendCode && p.friendCode === packet.targetPetFriendCode) ||
          (packet.targetPetName && p.name === packet.targetPetName)
      ) || activePet;

    if (!matchedPet) {
      showToast("請先建立毛孩檔案", "建立後才能收下院所紀錄。", "amber");
      return { ok: false, summary: "尚未建立毛孩檔案" };
    }

    const parts: string[] = [];
    const hasImaging = Boolean(packet.imagingReports && packet.imagingReports.length > 0);

    setCurrentState((prev) => {
      let nextFriends = prev.friendConnections;
      let nextVisits = prev.visits;
      let nextLabs = prev.bloodTests;
      let nextImaging = prev.imagingReports;
      let nextPrev = prev.prevention;
      let nextDiaries = prev.diaries;

      if (packet.friendConnection) {
        const exists = nextFriends.some(
          (c) => c.petId === matchedPet.id && c.clinicCode === packet.friendConnection!.clinicCode
        );
        if (!exists) {
          nextFriends = [
            {
              ...packet.friendConnection,
              id: `fc-sync-${Date.now()}`,
              petId: matchedPet.id,
            },
            ...nextFriends,
          ];
        }
        parts.push("院所好友綁定");
      }

      if (packet.visit) {
        const v: ClinicVisit = {
          ...packet.visit,
          id: `v-sync-${Date.now()}`,
          petId: matchedPet.id,
          sentByVet: true,
          unreadByOwner: true,
        };
        nextVisits = [v, ...nextVisits];
        if (v.postVisitSummary) {
          nextDiaries = [
            {
              id: `d-sync-${Date.now()}`,
              petId: matchedPet.id,
              date: v.date,
              time: getLocalTime(),
              mood: "良好",
              appetite: "正常",
              waterIntake: "正常",
              urinationStatus: "正常",
              defecationStatus: "正常成型",
              summary: `【${v.clinicName}・${v.vetName} 診後摘要】\n${v.postVisitSummary}`,
              tags: ["診後摘要", "院所傳送"],
              messages: [],
            },
            ...nextDiaries,
          ];
        }
        parts.push("就診紀錄與診後摘要");
      }

      if (packet.bloodTest) {
        nextLabs = [
          ...nextLabs,
          {
            ...packet.bloodTest,
            id: `bt-sync-${Date.now()}`,
            petId: matchedPet.id,
            sentByVet: true,
            unreadByOwner: true,
          },
        ];
        parts.push(`IDEXX 血檢報告 (${packet.bloodTest.metrics.length} 項)`);
      }

      if (packet.imagingReports && packet.imagingReports.length > 0) {
        const existingPhotoIds = new Set(
          nextImaging
            .filter((ir) => ir.petId === matchedPet.id)
            .flatMap((ir) => ir.photos.map((p) => p.id))
        );
        const importedRecords: ImagingReportRecord[] = [];
        let importedPhotoCount = 0;

        packet.imagingReports.forEach((rep, idx) => {
          const freshPhotos = rep.photos
            .filter((p) => !existingPhotoIds.has(p.id))
            .map((p) => ({
              ...p,
              photoRef:
                p.photoRef || (p.remotePhotoId ? `api-photo://${p.remotePhotoId}` : undefined),
            }));
          if (freshPhotos.length > 0) {
            importedPhotoCount += freshPhotos.length;
            importedRecords.push({
              ...rep,
              id: `img-sync-${Date.now()}-${idx}`,
              petId: matchedPet.id,
              photos: freshPhotos,
              sentByVet: true,
              unreadByOwner: true,
            });
          }
        });

        if (importedRecords.length > 0) {
          nextImaging = [...importedRecords, ...nextImaging];
        }
        const modalitiesList = Array.from(
          new Set(packet.imagingReports.map((r) => r.modality))
        ).join("／");
        parts.push(
          `影像報告（${modalitiesList}${importedPhotoCount > 0 ? ` 共 ${importedPhotoCount} 張` : ""}）`
        );
      }

      if (packet.prevention) {
        nextPrev = [
          {
            ...packet.prevention,
            id: `prev-sync-${Date.now()}`,
            petId: matchedPet.id,
            sentByVet: true,
          },
          ...nextPrev,
        ];
        parts.push("預防針／驅蟲紀錄");
      }

      return {
        ...prev,
        friendConnections: nextFriends,
        visits: nextVisits,
        bloodTests: nextLabs,
        imagingReports: nextImaging,
        prevention: nextPrev,
        diaries: nextDiaries,
        auditLogs: [
          appendAudit(
            `${packet.clinicName}・${packet.vetName}`,
            "跨裝置接收院所傳送資料",
            `${matchedPet.name}｜已匯入：${parts.join("、")}`
          ),
          ...prev.auditLogs,
        ],
      };
    });

    const summary = `已成功接收來自 ${packet.clinicName}（${packet.vetName}）的${parts.join("、")}！`;
    showToast("已收下院所資料", "新的就診與檢查已加入。");
    return { ok: true, summary, hasImaging };
  };

  // === IMAGING REPORTS (CT / MRI / X光 / 超音波 / 外觀 — VET <-> OWNER) ===
  const addOwnerImagingReports = (
    batches: {
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName?: string;
      photos: ImagingPhotoItem[];
    }[]
  ) => {
    const valid = batches.filter((b) => b.photos.length > 0);
    if (valid.length === 0) return;
    const nowStamp = `${getLocalToday()} ${getLocalTime()}`;
    const createdRecords: ImagingReportRecord[] = valid.map((b, idx) => ({
      id: `img-own-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      petId: b.petId,
      date: b.date,
      modality: b.modality,
      photos: b.photos,
      createdByRole: "owner",
      clinicName: b.clinicName?.trim() || undefined,
      sentByVet: false,
      unreadByOwner: false,
      createdAt: nowStamp,
    }));

    const totalPhotos = createdRecords.reduce((s, r) => s + r.photos.length, 0);
    const modSummary = Array.from(new Set(createdRecords.map((r) => r.modality))).join("／");
    const targetPet =
      currentState.pets.find((p) => p.id === valid[0].petId) || activePet;

    setCurrentState(
      (prev) => ({
        ...prev,
        imagingReports: [...createdRecords, ...prev.imagingReports],
        auditLogs: [
          appendAudit(
            activeMember.name,
            "飼主新增影像報告",
            `${targetPet?.name || ""}｜${valid[0].date}（${modSummary} 共 ${totalPhotos} 張）`
          ),
          ...prev.auditLogs,
        ],
      }),
      `${targetPet?.name || "毛孩"} 已新增影像報告（${valid[0].date}・${modSummary}）`
    );

    showToast(
      "已新增影像",
      `已存入 ${totalPhotos} 張照片。`
    );
  };

  const ingestCloudImagingReports = (
    batches: {
      id: string;
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName?: string;
      vetName?: string;
      photos: ImagingPhotoItem[];
    }[]
  ) => {
    const valid = batches.filter((b) => b.photos && b.photos.length > 0);
    if (valid.length === 0) return;
    setCurrentState((prev) => {
      const existingReportIds = new Set(prev.imagingReports.map((r) => r.id));
      const existingPhotoIds = new Set(prev.imagingReports.flatMap((r) => r.photos.map((p) => p.id)));
      const fresh: ImagingReportRecord[] = [];
      for (const b of valid) {
        if (existingReportIds.has(b.id)) continue;
        const newPhotos = b.photos.filter((p) => !existingPhotoIds.has(p.id));
        if (newPhotos.length === 0) continue;
        fresh.push({
          id: b.id,
          petId: b.petId,
          date: b.date,
          modality: b.modality,
          photos: newPhotos,
          createdByRole: "vet",
          clinicName: b.clinicName,
          vetName: b.vetName,
          sentByVet: true,
          unreadByOwner: true,
          createdAt: `${b.date} ${getLocalTime()}`,
        });
      }
      if (fresh.length === 0) return prev;
      return {
        ...prev,
        imagingReports: [...fresh, ...prev.imagingReports],
      };
    });
  };

  const sendVetImagingReportsToOwner = async (
    batches: {
      petId: string;
      date: string;
      modality: ImagingModality;
      clinicName: string;
      vetName: string;
      clinicCode?: string;
      photos: ImagingPhotoItem[];
    }[]
  ): Promise<{ syncCode: string; portablePackageJson: string }> => {
    const valid = batches.filter((b) => b.photos.length > 0);
    const nowStamp = `${getLocalToday()} ${getLocalTime()}`;
    const first = valid[0];
    const targetPet =
      (first && currentState.pets.find((p) => p.id === first.petId)) || activePet;

    // Resolve full base64 data URLs from IndexedDB for portable bundle & optional /api/photos upload
    const bundleItems: PortableImagingBundleItem[] = [];
    const createdRecords: ImagingReportRecord[] = [];

    for (let bIdx = 0; bIdx < valid.length; bIdx += 1) {
      const batch = valid[bIdx];
      const enrichedPhotos: ImagingPhotoItem[] = [];
      const bundlePhotos: PortableImagingBundleItem["photos"] = [];

      for (const p of batch.photos) {
        let resolvedDataUrl: string | null = null;
        if (p.photoRef) {
          resolvedDataUrl = await getImageFromDb(p.photoRef);
        }
        let remotePhotoId = p.remotePhotoId;
        if (
          !remotePhotoId &&
          resolvedDataUrl &&
          resolvedDataUrl.startsWith("data:image/") &&
          !resolvedDataUrl.startsWith("data:image/svg+xml")
        ) {
          try {
            remotePhotoId = await uploadPhoto(resolvedDataUrl);
          } catch {
            // Static hosting (e.g. GitHub Pages) has no /api/photos endpoint; local BroadcastChannel & .pawimg.json still carry 100% full images!
          }
        }

        enrichedPhotos.push({
          ...p,
          remotePhotoId,
        });
        bundlePhotos.push({
          id: p.id,
          title: p.title,
          annotation: p.annotation,
          imageDataUrl: resolvedDataUrl || undefined,
          remotePhotoId,
          createdAt: p.createdAt || nowStamp,
        });
      }

      createdRecords.push({
        id: `img-vet-${Date.now()}-${bIdx}-${Math.random().toString(36).slice(2, 6)}`,
        petId: batch.petId,
        date: batch.date,
        modality: batch.modality,
        photos: enrichedPhotos,
        createdByRole: "vet",
        clinicName: batch.clinicName,
        vetName: batch.vetName,
        sentByVet: true,
        unreadByOwner: true,
        createdAt: nowStamp,
      });

      bundleItems.push({
        date: batch.date,
        modality: batch.modality,
        createdByRole: "vet",
        clinicName: batch.clinicName,
        vetName: batch.vetName,
        sentByVet: true,
        createdAt: nowStamp,
        photos: bundlePhotos,
      });
    }

    const totalPhotos = createdRecords.reduce((s, r) => s + r.photos.length, 0);
    const modSummary = Array.from(new Set(createdRecords.map((r) => r.modality))).join("／");
    const clinicName = first?.clinicName || "合作動物醫院";
    const vetName = first?.vetName || "主治獸醫師";

    setCurrentState(
      (prev) => ({
        ...prev,
        imagingReports: [...createdRecords, ...prev.imagingReports],
        auditLogs: [
          appendAudit(
            `${clinicName}・${vetName}`,
            "獸醫端建立並傳送影像報告給飼主",
            `${targetPet?.name || ""}｜${first?.date || getLocalToday()}（${modSummary} 共 ${totalPhotos} 張）`
          ),
          ...prev.auditLogs,
        ],
      }),
      `收到來自 ${clinicName}（${vetName}）傳送的最新影像報告（${modSummary} 共 ${totalPhotos} 張）！`
    );

    const syncPacketRecords = sanitizeImagingReportsForSyncPacket(
      createdRecords.map(({ id: _id, petId: _petId, ...rest }) => rest)
    );

    const syncCode = encodeVetSyncPacket({
      v: 1,
      kind: "vet_push",
      sentAt: nowStamp,
      clinicName,
      vetName,
      clinicCode: first?.clinicCode || "VET-SYNC",
      targetPetName: targetPet?.name,
      targetPetFriendCode: targetPet?.friendCode,
      imagingReports: syncPacketRecords,
    });

    const portablePackageJson = encodePortableImagingPackage({
      schema: "pawrelay_imaging_package_v1",
      exportedAt: new Date().toISOString(),
      clinicName,
      vetName,
      targetPetName: targetPet?.name,
      targetPetFriendCode: targetPet?.friendCode,
      reports: bundleItems,
    });

    showToast(
      "已傳送影像報告",
      `飼主端已收到 ${totalPhotos} 張照片。`
    );

    return { syncCode, portablePackageJson };
  };

  const updateImagingPhotoMeta = (
    reportId: string,
    photoId: string,
    updates: { title?: string; annotation?: string; photoRef?: string }
  ) => {
    setCurrentState(
      (prev) => ({
        ...prev,
        imagingReports: prev.imagingReports.map((rep) => {
          if (rep.id !== reportId) return rep;
          return {
            ...rep,
            photos: rep.photos.map((p) =>
              p.id === photoId
                ? {
                    ...p,
                    ...(updates.title !== undefined ? { title: updates.title } : {}),
                    ...(updates.annotation !== undefined ? { annotation: updates.annotation } : {}),
                    ...(updates.photoRef !== undefined ? { photoRef: updates.photoRef } : {}),
                  }
                : p
            ),
          };
        }),
      }),
      "影像報告照片小標題／註解已同步更新"
    );
    showToast("已更新照片說明", "修改已儲存。");
  };

  const deleteImagingPhoto = (reportId: string, photoId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      imagingReports: prev.imagingReports
        .map((rep) =>
          rep.id === reportId
            ? { ...rep, photos: rep.photos.filter((p) => p.id !== photoId) }
            : rep
        )
        // Strictly remove empty report records so empty Modality / Date folders never remain!
        .filter((rep) => rep.photos.length > 0),
    }));
    showToast("已移除照片", "空的資料夾會自動隱藏。");
  };

  const exportDateImagingPackage = async (petId: string, date?: string): Promise<string> => {
    const targetPet = currentState.pets.find((p) => p.id === petId) || activePet;
    const targetRecords = currentState.imagingReports.filter(
      (r) => r.petId === petId && r.photos.length > 0 && (!date || r.date === date)
    );
    const reports: PortableImagingBundleItem[] = [];
    for (const rec of targetRecords) {
      const photos: PortableImagingBundleItem["photos"] = [];
      for (const p of rec.photos) {
        const dataUrl = p.photoRef ? await getImageFromDb(p.photoRef) : null;
        photos.push({
          id: p.id,
          title: p.title,
          annotation: p.annotation,
          imageDataUrl: dataUrl || undefined,
          remotePhotoId: p.remotePhotoId,
          createdAt: p.createdAt,
        });
      }
      reports.push({
        date: rec.date,
        modality: rec.modality,
        createdByRole: rec.createdByRole,
        clinicName: rec.clinicName,
        vetName: rec.vetName,
        sentByVet: rec.sentByVet,
        createdAt: rec.createdAt,
        photos,
      });
    }
    return encodePortableImagingPackage({
      schema: "pawrelay_imaging_package_v1",
      exportedAt: new Date().toISOString(),
      clinicName: reports[0]?.clinicName,
      vetName: reports[0]?.vetName,
      targetPetName: targetPet?.name,
      targetPetFriendCode: targetPet?.friendCode,
      reports,
    });
  };

  const importPortableImagingJson = async (
    rawJson: string
  ): Promise<{ ok: boolean; summary: string }> => {
    const pkg = decodePortableImagingPackage(rawJson);
    if (!pkg) {
      showToast("檔案格式無效", "請選擇影像報告檔。", "red");
      return { ok: false, summary: "影像報告檔案格式無效" };
    }

    const matchedPet =
      currentState.pets.find(
        (p) =>
          (pkg.targetPetFriendCode && p.friendCode === pkg.targetPetFriendCode) ||
          (pkg.targetPetName && p.name === pkg.targetPetName)
      ) || activePet;

    if (!matchedPet) {
      showToast("請先建立毛孩檔案", "建立後才能匯入影像。", "amber");
      return { ok: false, summary: "尚未建立毛孩檔案" };
    }

    const existingPhotoIds = new Set(
      currentState.imagingReports
        .filter((ir) => ir.petId === matchedPet.id)
        .flatMap((ir) => ir.photos.map((p) => p.id))
    );

    const newRecords: ImagingReportRecord[] = [];
    let importedCount = 0;

    for (let i = 0; i < pkg.reports.length; i += 1) {
      const rep = pkg.reports[i];
      const storedPhotos: ImagingPhotoItem[] = [];
      for (const p of rep.photos) {
        if (existingPhotoIds.has(p.id)) continue;
        let photoRef: string | undefined;
        if (p.imageDataUrl) {
          photoRef = p.imageDataUrl.startsWith("data:image/svg+xml")
            ? p.imageDataUrl
            : await saveImageToDb(p.imageDataUrl);
        } else if (p.remotePhotoId) {
          photoRef = `api-photo://${p.remotePhotoId}`;
        }
        storedPhotos.push({
          id: p.id || `img-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: p.title,
          annotation: p.annotation,
          photoRef,
          remotePhotoId: p.remotePhotoId,
          createdAt: p.createdAt,
        });
        importedCount += 1;
      }

      if (storedPhotos.length > 0) {
        newRecords.push({
          id: `img-pkg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          petId: matchedPet.id,
          date: rep.date,
          modality: rep.modality,
          photos: storedPhotos,
          createdByRole: rep.createdByRole || "vet",
          clinicName: rep.clinicName || pkg.clinicName,
          vetName: rep.vetName || pkg.vetName,
          sentByVet: rep.sentByVet ?? true,
          unreadByOwner: mode === "owner" ? false : true,
          createdAt: rep.createdAt || `${getLocalToday()} ${getLocalTime()}`,
        });
      }
    }

    if (newRecords.length === 0) {
      showToast("照片已在資料夾", "沒有新的照片要匯入。", "teal");
      return { ok: true, summary: "此影像報告已在資料夾中" };
    }

    const modSummary = Array.from(new Set(newRecords.map((r) => r.modality))).join("／");
    setCurrentState(
      (prev) => ({
        ...prev,
        imagingReports: [...newRecords, ...prev.imagingReports],
        auditLogs: [
          appendAudit(
            pkg.clinicName ? `${pkg.clinicName}・${pkg.vetName || "獸醫師"}` : activeMember.name,
            "匯入高畫質影像報告包",
            `${matchedPet.name}｜匯入 ${modSummary} 共 ${importedCount} 張原圖影像`
          ),
          ...prev.auditLogs,
        ],
      }),
      `已匯入 ${matchedPet.name} 的影像報告（${modSummary} 共 ${importedCount} 張）`
    );

    const summary = `已成功匯入 ${importedCount} 張高畫質影像（${modSummary}）至對應日期資料夾！`;
    showToast("已匯入影像", `已放入 ${importedCount} 張照片。`);
    return { ok: true, summary };
  };

  const toggleVisitAuth = (visitId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v.id === visitId ? { ...v, authorizedForEmergency: !v.authorizedForEmergency } : v
      ),
    }));
  };

  const pushShareInbox = (text: string) => {
    setCurrentState((prev) => ({ ...prev, shareInbox: [text, ...prev.shareInbox].slice(0, 20) }));
  };

  const setStatsOptIn = (on: boolean) => {
    setCurrentState((prev) => ({ ...prev, statsOptIn: on }));
  };

  const recordAnonStat = (stat: AnonStat) => {
    setCurrentState((prev) =>
      prev.statsOptIn ? { ...prev, anonStats: [stat, ...prev.anonStats].slice(0, 200) } : prev
    );
  };

  // === MEDICATIONS (WITH OWNER-SELECTABLE DOSE TIME!) ===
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
    showToast("已新增用藥", `${med.name} 已加入排程。`);
  };

  const updateMedication = (
    medId: string,
    updates: Partial<Omit<Medication, "id" | "petId" | "logs">>
  ) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.map((m) => (m.id === medId ? { ...m, ...updates } : m)),
      auditLogs: [
        appendAudit(activeMember.name, "調整處方資訊與給藥時間點", "已保留既有給藥紀錄並更新處方時段"),
        ...prev.auditLogs,
      ],
    }));
    showToast("已更新用藥", "給藥歷史仍保留。");
  };

  const deleteMedication = (medId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      meds: prev.meds.filter((m) => m.id !== medId),
    }));
  };

  const toggleVetMedConfirm = (medId: string) => {
    setCurrentState(
      (prev) => ({
        ...prev,
        meds: prev.meds.map((m) =>
          m.id === medId ? { ...m, vetConfirmed: !m.vetConfirmed } : m
        ),
      }),
      "獸醫師已更新處方用藥核對標記"
    );
    showToast("已更新核對狀態", "用藥清單已同步。");
  };

  const recordMedDose = (
    medId: string,
    slotLabel: string,
    status: DoseStatus = "given",
    forceDuplicate = false,
    customTime?: string,
    customDate?: string
  ) => {
    const targetDate = customDate?.trim() || getLocalToday();
    const targetTime = customTime?.trim() || getLocalTime();
    const target = currentState.meds.find((m) => m.id === medId);
    if (!target) return { duplicate: false };

    if (status === "given") {
      const existing = target.logs.find(
        (l) => l.slotLabel === slotLabel && l.date === targetDate && l.status === "given"
      );
      if (existing && !forceDuplicate) {
        return { duplicate: true, existingBy: existing.takenBy, existingAt: existing.takenAt };
      }
    }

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
                  date: targetDate,
                  takenAt: targetTime,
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
                date: targetDate,
                category: "依排程給藥",
                title: `${activePet?.name || ""}｜${target.name}（排程 ${slotLabel}・實際給藥 ${targetTime}）`,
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
          `${activePet?.name || ""}｜${target.name}${target.eyeSide ? ` (${target.eyeSide})` : ""} 排程 ${slotLabel}（給藥時間點 ${targetDate} ${targetTime}）`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      status === "given" ? "已記錄給藥" : `已記下「${statusLabel}」`,
      status === "vomited"
        ? "先不要自行補餵，請詢問獸醫。"
        : status === "missed"
        ? "已記下漏給，請勿自行補雙倍。"
        : `${targetTime} 已完成給藥。`,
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
    showToast("已建立追蹤", `「${newTracker.title}」可以開始記了。`);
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
    showToast("已更新追蹤", "指標與提醒已更新。");
  };

  const deleteCareTracker = (trackerId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      careTrackers: prev.careTrackers.filter((t) => t.id !== trackerId),
      trackerEntries: prev.trackerEntries.filter((e) => e.trackerId !== trackerId),
    }));
    showToast("已刪除追蹤", "計畫與紀錄已移除。");
  };

  const addTrackerEntry = (
    entryData: Omit<CareTrackerEntry, "id" | "recordedBy">,
    forceDuplicate = false
  ) => {
    const parentTracker = currentState.careTrackers.find((t) => t.id === entryData.trackerId);

    if (
      entryData.entryType === "treatment" &&
      entryData.treatmentSlot &&
      parentTracker?.treatmentDef?.preventDuplicate
    ) {
      const dup = currentState.trackerEntries.find(
        (e) =>
          e.trackerId === entryData.trackerId &&
          e.entryType === "treatment" &&
          e.date === entryData.date &&
          e.treatmentSlot === entryData.treatmentSlot
      );
      if (dup && !forceDuplicate) {
        return { duplicate: true, existingBy: dup.recordedBy, existingAt: dup.time };
      }
    }

    const newEntry: CareTrackerEntry = {
      ...entryData,
      id: `te-${Date.now()}`,
      recordedBy: activeMember.name,
    };

    setCurrentState((prev) => ({
      ...prev,
      trackerEntries: [newEntry, ...prev.trackerEntries],
      pointHistory: [
        {
          id: `pt-${Date.now()}`,
          date: entryData.date,
          category: "提交居家監測",
          title: `${activePet?.name || ""}｜登錄「${parentTracker?.title || "照護追蹤"}」紀錄`,
          points: 10,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          `登錄${parentTracker?.title || "追蹤"}紀錄`,
          `${activePet?.name || ""}｜${entryData.timestamp}`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast("紀錄已儲存", `已寫入「${parentTracker?.title || "追蹤"}」。`);
    return { duplicate: false };
  };

  const deleteTrackerEntry = (entryId: string) => {
    setCurrentState((prev) => ({
      ...prev,
      trackerEntries: prev.trackerEntries.filter((e) => e.id !== entryId),
    }));
  };

  // === EDUCATION, POINTS & VOUCHER REDEMPTION ===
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
          title: `通過衛教理解測驗：${title}`,
          points,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
    }));
    showToast("測驗已完成", `獲得 ${points} 點。`);
  };

  const redeemVoucher = (
    item: RewardVoucherCatalogItem
  ): { ok: boolean; voucher?: RedeemedVoucher } => {
    const currentPoints = currentState.pointHistory.reduce((sum, x) => sum + x.points, 0);
    if (currentPoints < item.pointsRequired) {
      showToast(
        "點數還不夠",
        `還差 ${item.pointsRequired - currentPoints} 點。`,
        "amber"
      );
      return { ok: false };
    }

    const voucher: RedeemedVoucher = {
      id: `rv-${Date.now()}`,
      catalogId: item.id,
      title: item.title,
      pointsSpent: item.pointsRequired,
      redeemedAt: `${getLocalToday()} ${getLocalTime()}`,
      voucherCode: `PR-GIFT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      status: "可使用",
    };

    setCurrentState((prev) => ({
      ...prev,
      redeemedVouchers: [voucher, ...prev.redeemedVouchers],
      pointHistory: [
        {
          id: `pt-redeem-${Date.now()}`,
          date: getLocalToday(),
          category: "點數兌換申請",
          title: `兌換完成：${item.title}（憑證碼 ${voucher.voucherCode}）`,
          points: -item.pointsRequired,
          verificationStatus: "系統已核實",
        },
        ...prev.pointHistory,
      ],
      auditLogs: [
        appendAudit(
          activeMember.name,
          "兌換共好點數兌換券／贈品",
          `${item.title}（扣除 ${item.pointsRequired} 點・已核發）`
        ),
        ...prev.auditLogs,
      ],
    }));

    showToast(
      "兌換完成",
      `憑證碼 ${voucher.voucherCode}，可立即使用。`
    );
    return { ok: true, voucher };
  };

  const jumpToVetJournal = (query: string) => {
    setVetJournalSeedQuery(query);
  };

  // === BACKUP / RESTORE / PRIVACY CLEAR ===
  const exportWorkspaceJson = (): string => {
    return JSON.stringify(
      {
        schemaVersion: 4,
        exportedAt: new Date().toISOString(),
        workspace: realState,
      },
      null,
      2
    );
  };

  const importWorkspaceJson = (rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson);
      const ws = (parsed.workspace || parsed) as Partial<WorkspaceState>;
      if (!Array.isArray(ws.pets)) {
        showToast("匯入格式錯誤", "請選擇有效的備份檔。", "red");
        return false;
      }
      const next: WorkspaceState = {
        ...CLEAN_PRODUCTION_STATE,
        ...ws,
        pets: ws.pets.map(sanitizePetHighRiskFactors),
        familyMembers:
          ws.familyMembers && ws.familyMembers.length > 0
            ? ws.familyMembers
            : CLEAN_PRODUCTION_STATE.familyMembers,
        imagingReports: Array.isArray(ws.imagingReports) ? ws.imagingReports : [],
      };
      setIsDemoActive(false);
      setRealState(next);
      setActivePetId(next.pets[0]?.id || "");
      showToast("資料已還原", `已匯入 ${next.pets.length} 隻毛孩。`);
      return true;
    } catch {
      showToast("匯入失敗", "檔案無法讀取。", "red");
      return false;
    }
  };

  const clearAllLocalData = async () => {
    localStorage.removeItem(REAL_STORAGE_KEY);
    localStorage.removeItem(OWNER_READ_DELIVERIES_KEY);
    setReadCloudDeliveryIds({});
    try {
      applySessionAction(localStorage, { type: "logout" });
    } catch {
      // Ignore private-mode storage failures.
    }
    setSessionRole(null);
    clearDemoDaily();
    await clearAllImagesFromDb();
    setIsDemoActive(false);
    setRealState(CLEAN_PRODUCTION_STATE);
    setActivePetId("");
    setActiveMemberId("self-owner");
    showToast("已清除本機資料", "文字與照片都已移除。");
  };

  const openBreathingCounter = () => {
    const pet = activePet;
    if (!pet) return;
    setCurrentState((prev) => {
      if (prev.careTrackers.some((tracker) => tracker.petId === pet.id && isRespiratoryRateTracker(tracker))) {
        return prev;
      }
      const template = TRACKER_TEMPLATES.find((item) => item.templateId === "tpl-cardio");
      if (!template) return prev;
      const tracker: CareTracker = {
        id: `trk-${Date.now()}`,
        petId: pet.id,
        title: template.title,
        categoryTag: template.categoryTag,
        description: template.description,
        createdAt: getLocalToday(),
        modules: { ...template.modules },
        metricDefs: template.metricDefs.map((metric) => ({
          key: metric.key,
          label: metric.label,
          unit: metric.unit,
        })),
        redFlagChecklist: [...template.redFlagChecklist],
      };
      return { ...prev, careTrackers: [tracker, ...prev.careTrackers] };
    });
    setOwnerTab("trackers");
    setBreathingCounterToken((token) => token + 1);
  };

  const setRestingRrAlert = (petId: string, bpm: number | null) => {
    setCurrentState((prev) => ({
      ...prev,
      pets: prev.pets.map((pet) => {
        if (pet.id !== petId) return pet;
        if (bpm === null || !Number.isFinite(bpm)) {
          const next = { ...pet };
          delete next.restingRrAlertBpm;
          return next;
        }
        return { ...pet, restingRrAlertBpm: bpm };
      }),
    }));
    showToast(bpm === null ? "已清除提醒值" : "已儲存提醒值", "只套用在這隻毛孩。");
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
        sessionRole,
        sessionHydrated,
        loginAs,
        logout,
        ownerTab,
        setOwnerTab,
        activePetId: activePet?.id || "",
        setActivePetId,
        activePet,
        activeMember,
        setActiveMemberId,
        vetJournalSeedQuery,
        jumpToVetJournal,
        pendingDemoScenarioId,
        triggerDemoScenario,
        clearPendingDemoScenario: () => setPendingDemoScenarioId(null),
        breathingCounterToken,
        openBreathingCounter,
        setRestingRrAlert,
        unreadOwnerCount,
        unreadLabsAndVisitsCount,
        unreadImagingCount,
        markOwnerItemsRead,
        markOwnerBloodRead,
        markOwnerVisitsRead,
        markOwnerImagingRead,
        readCloudDeliveryIds,
        markCloudDeliveriesRead,
        toast,
        showToast,
        dismissToast: () => setToast(null),
        addPet,
        ensurePetRecord,
        updatePet,
        deletePet,
        addFamilyMember,
        removeFamilyMember,
        saveHandover,
        addDiaryEntry,
        updateDiaryEntry,
        deleteDiaryEntry,
        addDiaryMessage,
        addPrevention,
        updatePrevention,
        deletePrevention,
        addFriendConnection,
        removeFriendConnection,
        updateFriendPermissions,
        importVetSyncCode,
        addBloodTest,
        sendVetBloodTestToOwner,
        updateBloodTest,
        deleteBloodTest,
        addClinicVisit,
        sendVetVisitToOwner,
        toggleVisitAuth,
        addOwnerImagingReports,
        ingestCloudImagingReports,
        sendVetImagingReportsToOwner,
        updateImagingPhotoMeta,
        deleteImagingPhoto,
        exportDateImagingPackage,
        importPortableImagingJson,
        pushShareInbox,
        setStatsOptIn,
        recordAnonStat,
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
        redeemVoucher,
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
