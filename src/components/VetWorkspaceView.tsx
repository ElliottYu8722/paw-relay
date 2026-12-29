"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  FlaskConical,
  FolderOpen,
  Handshake,
  Inbox,
  Loader2,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Shield,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { IdexxBloodReportTable } from "@/components/BloodRangeChartAndTable";
import { DeliveryList } from "@/components/DeliveryList";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import {
  ImagingReportsView,
  type VetImagingSyncPayload,
} from "@/components/ImagingReportsView";
import { MedicalChatView } from "@/components/MedicalChatView";
import { Modal } from "@/components/Modal";
import { QrHandoffScanner } from "@/components/QrHandoffScanner";
import { QrMark } from "@/components/QrMark";
import { StoolScoreArt } from "@/components/ScoreArt";
import { StoredImage } from "@/components/StoredImage";
import { VisitDateOverview } from "@/components/VisitDateOverview";
import { generateSmartPostVisitSummary } from "@/lib/ai/smartClient";
import {
  createDelivery,
  createLink,
  listDeliveries,
  listPatients,
  lookupPetByFriendCodeCloud,
  patchDelivery,
} from "@/lib/cloud/client";
import type { Delivery } from "@/lib/cloud/types";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import { useCloudSession } from "@/lib/cloud/session";
import { saveImageToDb } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import { JournalFilterKey, searchVeterinaryJournals } from "@/lib/journalClient";
import {
  buildSampleIdexxPdfText,
  extractPdfLabReport,
  getLabSpecForSpecies,
  parseLabTextToIdexxMetrics,
  readFileAsDataUrl,
  runOfflineLabOcr,
  SPECIES_LAB_PANEL,
  type SuspectDecimalHint,
} from "@/lib/labOcr";
import {
  generatePetFriendCode,
  resolveDefecation,
  resolveUrination,
} from "@/lib/petUtils";
import { decodeShare, encodeShare, type SharePayload } from "@/lib/share";
import { parseVetThresholdInput } from "@/lib/breathingRate";
import {
  listPatientDirectory,
  lookupPetByFriendCode,
  matchHandoffToPatient,
  scopePatientsToVet,
  suggestNextCaseNo,
  type PatientSortKey,
} from "@/lib/patientDirectory";
import { getLocalToday, useAppStore } from "@/lib/store";
import { buildVetSyncShareUrl, encodeVetSyncPacket } from "@/lib/syncPacket";
import {
  BloodMetricValue,
  JournalArticle,
  PreventionKind,
  SoapHandover,
  TreatmentCostTier,
} from "@/types/pet";

const QUICK_VET_QUERIES = [
  {
    label: "貓 SGLT2 糖尿病新療法",
    query: "feline diabetes mellitus SGLT2 inhibitor bexagliflozin velagliflozin",
  },
  {
    label: "貓傳腹 GS-441524",
    query: "貓傳腹 GS-441524",
  },
  {
    label: "ACVIM 系統性高血壓共識",
    query: "ACVIM consensus systemic hypertension dogs cats",
  },
  {
    label: "犬癲癇共識與臨床試驗",
    query: "canine idiopathic epilepsy ACVIM consensus",
  },
  {
    label: "犬貓淋巴瘤新試驗治療",
    query: "淋巴瘤 chemotherapy clinical trial",
  },
];

type VetCaseTab =
  | "friends_overview"
  | "date_overview"
  | "chat"
  | "send_visit"
  | "pdf_labs"
  | "imaging_reports"
  | "prevention_diary";

type VetHomeTab = "directory" | "inbox" | "pubmed";

interface LocalSavedVetLabTable {
  id: string;
  savedAt: string;
  petName: string;
  fileName: string;
  method:
    | "PDF數位擷取"
    | "PDF掃描OCR"
    | "PDF掃描增強OCR"
    | "圖片OCR"
    | "圖片增強OCR"
    | "AI視覺辨識"
    | "手動表格";
  metrics: BloodMetricValue[];
  vetComment: string;
}

const VET_LOCAL_TABLES_KEY = "paw_relay_vet_local_lab_tables_v1";

const PATIENT_SORTS: { id: PatientSortKey; label: string }[] = [
  { id: "ownerName", label: "飼主名稱" },
  { id: "petName", label: "動物名稱" },
  { id: "caseNo", label: "病例號" },
];

function speciesLabel(species?: string) {
  switch (species) {
    case "cat":
      return "貓";
    case "dog":
      return "犬";
    case "rabbit":
      return "兔";
    case "bird":
      return "鳥";
    case "guinea_pig":
      return "天竺鼠";
    default:
      return "其他";
  }
}

export function VetWorkspaceView() {
  const {
    pets,
    activePet,
    activeMember,
    setActivePetId,
    ensurePetRecord,
    saveHandover,
    handovers,
    diaries,
    bloodTests,
    meds,
    prevention,
    friendConnections,
    addFriendConnection,
    sendVetVisitToOwner,
    sendVetBloodTestToOwner,
    addPrevention,
    vetJournalSeedQuery,
    toggleVetMedConfirm,
    showToast,
    setRestingRrAlert,
  } = useAppStore();
  const cloudSession = useCloudSession();

  const [homeTab, setHomeTab] = useState<VetHomeTab>("directory");
  const [caseTab, setCaseTab] = useState<VetCaseTab>("friends_overview");
  const [rrAlertInput, setRrAlertInput] = useState("");

  // Vet Clinic Identity (editable for realistic pitch/clinic deployment)
  const [vetClinicName, setVetClinicName] = useState(cloudSession.vet?.clinicName || "桃園 24H 急診動物醫院");
  const [vetDoctorName, setVetDoctorName] = useState(cloudSession.vet?.vetName || "李妍慧醫師");
  const vetClinicCode = cloudSession.vet?.doctorCode || "DR-7K3P";

  // 1. Friend Binding & DJ1 Share Decoder state
  useEffect(() => {
    setRrAlertInput(
      typeof activePet?.restingRrAlertBpm === "number" ? String(activePet.restingRrAlertBpm) : ""
    );
    setExpandedDiaryDates({});
  }, [activePet?.id, activePet?.restingRrAlertBpm]);

  useEffect(() => {
    if (!cloudSession.vet) return;
    setVetClinicName(cloudSession.vet.clinicName);
    setVetDoctorName(cloudSession.vet.vetName);
  }, [cloudSession.vet]);

  const pushOwnerCloud = (
    kind: "visit" | "care" | "lab" | "imaging",
    summary: string,
    extraPayload?: Record<string, unknown>
  ) => {
    if (!activePet || !cloudSession.vet) return;
    const resolvedVetName = vetDoctorName.trim() || cloudSession.vet.vetName;
    const resolvedClinicName = vetClinicName.trim() || cloudSession.vet.clinicName;
    void createDelivery({
      petId: activePet.id,
      petName: activePet.name,
      ownerName: chartPatient?.ownerName || activePet.ownerName || activeMember.name,
      kind,
      targetType: "owner",
      targetId: activePet.id,
      senderRole: "vet",
      senderName: resolvedVetName,
      payload: {
        summary: summary.slice(0, 500),
        vetId: cloudSession.vet.vetId,
        vetName: resolvedVetName,
        clinicName: resolvedClinicName,
        ...(extraPayload || {}),
      },
    })
      .then(() => showToast("已同步至飼主端", "飼主在另一支手機打開即可直接檢視與播放。"))
      .catch(() => showToast("雲端暫時連不上", "這台裝置上的紀錄已保留。", "amber"));
  };

  const [petFriendCodeInput, setPetFriendCodeInput] = useState("");
  const [friendCodeError, setFriendCodeError] = useState<string | null>(null);
  const [addingFriend, setAddingFriend] = useState(false);
  const [djCodeInput, setDjCodeInput] = useState("");
  const [decodedDjShare, setDecodedDjShare] = useState<SharePayload | null>(null);
  const [handoffOwnerInput, setHandoffOwnerInput] = useState("");
  const [handoffCaseNoInput, setHandoffCaseNoInput] = useState("");
  const [importingHandoff, setImportingHandoff] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [handoffModalOpen, setHandoffModalOpen] = useState(false);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [addPatientModalOpen, setAddPatientModalOpen] = useState(false);
  const [creatingPatient, setCreatingPatient] = useState(false);
  const [newPatientForm, setNewPatientForm] = useState({
    ownerName: "",
    petName: "",
    species: "cat" as "cat" | "dog",
    breed: "",
    ageYears: "3",
    weightKg: "4.5",
    caseNo: "",
  });
  const [chartOpen, setChartOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState("");
  const [patientSort, setPatientSort] = useState<PatientSortKey>("ownerName");
  const [identityOpen, setIdentityOpen] = useState(false);
  const [inboxFilter, setInboxFilter] = useState<"unread" | "read">("unread");
  const [markingReadId, setMarkingReadId] = useState<string | null>(null);
  const [localReadIds, setLocalReadIds] = useState<Record<string, boolean>>(() => {
    if (typeof localStorage === "undefined") return {};
    try {
      const saved = localStorage.getItem("paw_relay_vet_read_deliveries_v1");
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [expandedDiaryDates, setExpandedDiaryDates] = useState<Record<string, boolean>>({});
  const [showVetPrevForm, setShowVetPrevForm] = useState(false);

  const cloudPatients = useCloudPoll(
    Boolean(cloudSession.vet?.vetId),
    cloudSession.vet?.vetId || "none",
    () => listPatients(cloudSession.vet?.vetId || "")
  );
  const vetInbox = useCloudPoll(
    Boolean(cloudSession.vet?.vetId),
    `vet:${cloudSession.vet?.vetId || "none"}`,
    () => listDeliveries("vet", cloudSession.vet?.vetId || "")
  );
  const scopedPatients = useMemo(
    () => scopePatientsToVet(pets, cloudPatients.data ?? [], cloudSession.vet?.vetId || ""),
    [pets, cloudPatients.data, cloudSession.vet?.vetId]
  );
  const directoryRows = useMemo(
    () => listPatientDirectory(scopedPatients, patientQuery, patientSort),
    [scopedPatients, patientQuery, patientSort]
  );
  const chartPatient = scopedPatients.find((pet) => pet.id === activePet?.id) ?? null;
  const showingChart = chartOpen && Boolean(activePet);

  const openPatientChart = (
    petId: string,
    initialTab: VetCaseTab = "friends_overview",
    fallback?: { petName?: string; ownerName?: string }
  ) => {
    const linked = scopedPatients.find((p) => p.id === petId);
    if (!pets.some((p) => p.id === petId)) {
      if (linked) {
        const normalizedSpecies = linked.species === "dog" ? "dog" : "cat";
        ensurePetRecord({
          id: linked.id,
          name: linked.name || "未命名毛孩",
          ownerName: linked.ownerName || "未登記",
          caseNo: linked.caseNo,
          friendCode: linked.friendCode,
          species: normalizedSpecies,
          breed: linked.breed || (normalizedSpecies === "cat" ? "米克斯貓" : "米克斯犬"),
          ageYears: 3,
          weightKg: normalizedSpecies === "cat" ? 4.5 : 8,
          sex: "male",
          neutered: true,
          chronicConditions: [],
          allergies: [],
          highRiskFactors: [],
          primaryClinic: vetClinicName,
          avatarEmoji: (linked.name || "毛").slice(0, 1),
        });
      } else if (fallback?.petName) {
        ensurePetRecord({
          id: petId,
          name: fallback.petName,
          ownerName: fallback.ownerName || "未登記",
          species: "cat",
          breed: "米克斯貓",
          ageYears: 3,
          weightKg: 4.5,
          sex: "male",
          neutered: true,
          chronicConditions: [],
          allergies: [],
          highRiskFactors: [],
          primaryClinic: vetClinicName,
          avatarEmoji: fallback.petName.slice(0, 1),
        });
      }
    }
    setActivePetId(petId);
    setCaseTab(initialTab);
    setChartOpen(true);
  };

  const openAddPatientModal = () => {
    setNewPatientForm({
      ownerName: "",
      petName: "",
      species: "cat",
      breed: "",
      ageYears: "3",
      weightKg: "4.5",
      caseNo: suggestNextCaseNo(vetClinicCode, scopedPatients.length),
    });
    setAddPatientModalOpen(true);
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    const ownerName = newPatientForm.ownerName.trim();
    const petName = newPatientForm.petName.trim();
    if (!ownerName || !petName) return;
    setCreatingPatient(true);
    try {
      const caseNo =
        newPatientForm.caseNo.trim() || suggestNextCaseNo(vetClinicCode, scopedPatients.length);
      const created = ensurePetRecord({
        name: petName,
        ownerName,
        caseNo,
        species: newPatientForm.species,
        breed: newPatientForm.breed.trim() || (newPatientForm.species === "cat" ? "米克斯貓" : "米克斯犬"),
        ageYears: Math.max(0, Number(newPatientForm.ageYears) || 1),
        weightKg: Math.max(0.2, Number(newPatientForm.weightKg) || 4),
        sex: "male",
        neutered: true,
        chronicConditions: [],
        allergies: [],
        highRiskFactors: [],
        primaryClinic: vetClinicName,
        avatarEmoji: petName.slice(0, 1),
      });
      if (cloudSession.vet) {
        await createLink({
          vetId: cloudSession.vet.vetId,
          petId: created.id,
          petName: created.name,
          ownerName,
          caseNo,
          species: created.species,
          breed: created.breed,
          friendCode: created.friendCode || generatePetFriendCode(created.id, created.name),
        });
        await cloudPatients.refresh();
      }
      setAddPatientModalOpen(false);
      setActivePetId(created.id);
      setCaseTab("friends_overview");
      setChartOpen(true);
      showToast("已新增病患病歷", `${petName}（飼主 ${ownerName}・${caseNo}）已加入您的病患目錄。`);
    } catch (err) {
      showToast("新增病患失敗", err instanceof Error ? err.message : "請稍後再試。", "amber");
    } finally {
      setCreatingPatient(false);
    }
  };

  const matchedHandoffPatient = useMemo(
    () => (decodedDjShare ? matchHandoffToPatient(scopedPatients, decodedDjShare.pet) : null),
    [decodedDjShare, scopedPatients]
  );

  const applyHandoffCode = (raw: string) => {
    const parsed = decodeShare(raw);
    if (!parsed) {
      showToast("交接碼格式不符", "請貼上或掃描 DJ1. 開頭的交接碼。", "amber");
      return;
    }
    setDjCodeInput(raw.trim());
    setDecodedDjShare(parsed);
    setHandoffOwnerInput("");
    setHandoffCaseNoInput(suggestNextCaseNo(vetClinicCode, scopedPatients.length));
    setHandoffModalOpen(true);
    showToast("已讀取急診交接碼", `已載入 ${parsed.pet?.name || "毛孩"} 的摘要。`);
  };

  const buildHandoverFromShare = (petId: string, share: SharePayload): SoapHandover => {
    const level = share.level === "red" ? "red" : share.level === "yellow" ? "amber" : "green";
    const triggers = (share.triggers || []).map((t) => t.text).filter(Boolean);
    return {
      id: `ho-qr-${Date.now()}`,
      petId,
      createdAt: share.at || new Date().toISOString(),
      level,
      actionTitle:
        level === "red"
          ? "紅燈急診・立即評估處置"
          : level === "amber"
          ? "黃燈優先・盡速門診檢查"
          : "綠燈觀察・常規追蹤",
      actionSummary: share.summary || share.complaint || "急診交接碼匯入摘要",
      chiefComplaintTimeline: share.complaint || "急診交接碼匯入",
      otherComplaintNote: share.otherNote,
      keyObservations: [
        ...(triggers.length > 0 ? triggers : []),
        ...(share.otherNote ? [`飼主補充：${share.otherNote}`] : []),
        ...(share.summary ? [share.summary] : []),
      ],
      authorizedHistory: {
        chronicConditions: [],
        activeMedsSummary: [],
        allergies: [],
      },
      escalationConditions: [],
      reevalWindow: level === "red" ? "立即檢傷" : "依門診評估",
      recommendedClinics: [],
      syncedToDiary: false,
      suggestedJournalQuery: share.complaint || "veterinary emergency triage",
    };
  };

  const handleImportHandoffIntoExisting = () => {
    if (!decodedDjShare || !matchedHandoffPatient) return;
    openPatientChart(matchedHandoffPatient.id);
    saveHandover(buildHandoverFromShare(matchedHandoffPatient.id, decodedDjShare), false);
    setHandoffModalOpen(false);
    setDecodedDjShare(null);
    setDjCodeInput("");
    showToast("已帶入既有病歷", `急診交接摘要已寫入 ${matchedHandoffPatient.name} 的病歷。`);
  };

  const handleCreatePatientFromHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decodedDjShare) return;
    setImportingHandoff(true);
    try {
      const petName = decodedDjShare.pet?.name?.trim() || "急診新病患";
      const ownerName = handoffOwnerInput.trim() || "急診飼主";
      const rawSpecies = (decodedDjShare.pet?.species || "").toLowerCase();
      const species: "cat" | "dog" = rawSpecies === "dog" || rawSpecies.includes("犬") || rawSpecies.includes("狗") ? "dog" : "cat";
      const caseNo =
        handoffCaseNoInput.trim() || suggestNextCaseNo(vetClinicCode, scopedPatients.length);
      const created = ensurePetRecord({
        name: petName,
        ownerName,
        caseNo,
        species,
        breed: decodedDjShare.pet?.breed || (species === "cat" ? "米克斯貓" : "米克斯犬"),
        ageYears: decodedDjShare.pet?.ageYears ?? 3,
        weightKg: decodedDjShare.pet?.weightKg ?? (species === "cat" ? 4.5 : 8),
        sex: decodedDjShare.pet?.sex === "female" ? "female" : "male",
        neutered: decodedDjShare.pet?.neutered ?? true,
        chronicConditions: [],
        allergies: [],
        highRiskFactors: [],
        primaryClinic: vetClinicName,
        avatarEmoji: petName.slice(0, 1),
      });
      if (cloudSession.vet) {
        await createLink({
          vetId: cloudSession.vet.vetId,
          petId: created.id,
          petName: created.name,
          ownerName,
          caseNo,
          species: created.species,
          breed: created.breed,
          friendCode: created.friendCode || generatePetFriendCode(created.id, created.name),
        });
        await cloudPatients.refresh();
      }
      saveHandover(buildHandoverFromShare(created.id, decodedDjShare), false);
      setHandoffModalOpen(false);
      setDecodedDjShare(null);
      setDjCodeInput("");
      setActivePetId(created.id);
      setCaseTab("friends_overview");
      setChartOpen(true);
      showToast("已新建病歷並帶入交接", `${petName}（${caseNo}）已建立並匯入急診摘要。`);
    } catch (err) {
      showToast("建立病歷失敗", err instanceof Error ? err.message : "請稍後再試。", "amber");
    } finally {
      setImportingHandoff(false);
    }
  };

  // Portable Sync Modal (shown whenever Vet sends Visit / Lab / Imaging / Prevention to Owner!)
  const [latestSyncPacketCode, setLatestSyncPacketCode] = useState<string | null>(null);
  const [latestSyncTitle, setLatestSyncTitle] = useState<string>("");
  const [latestImagingPackage, setLatestImagingPackage] = useState<{
    json: string;
    fileName: string;
  } | null>(null);
  const [copiedSyncCode, setCopiedSyncCode] = useState(false);

  // 2. Vet -> Owner Visit & Post-Visit Summary Form
  const [visitDate, setVisitDate] = useState(getLocalToday());
  const [visitComplaint, setVisitComplaint] = useState("");
  const [visitDdx, setVisitDdx] = useState("");
  const [visitAssessmentPlan, setVisitAssessmentPlan] = useState("");
  const [visitRxPlan, setVisitRxPlan] = useState("");
  const [visitClinicalNotes, setVisitClinicalNotes] = useState("");
  const [visitCareInstructions, setVisitCareInstructions] = useState("");
  const [visitCostTier, setVisitCostTier] = useState<TreatmentCostTier>("基礎門診與居家照護");
  const [visitNextFollowUp, setVisitNextFollowUp] = useState("");
  const [postVisitSummary, setPostVisitSummary] = useState("");
  const [alsoSyncDiary, setAlsoSyncDiary] = useState(true);
  const [generatingAiSummary, setGeneratingAiSummary] = useState(false);

  // 3. Vet PDF -> Structured Table + PDF OCR Local Table Save + Upload to Owner
  const [pdfParsing, setPdfParsing] = useState(false);
  const [pdfProgress, setPdfProgress] = useState(0);
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [pdfMethodTag, setPdfMethodTag] = useState<LocalSavedVetLabTable["method"]>("PDF數位擷取");
  const [vetSuspectDecimals, setVetSuspectDecimals] = useState<Record<string, SuspectDecimalHint>>({});
  const [pdfRawText, setPdfRawText] = useState<string | null>(null);
  const [pdfPreviewRef, setPdfPreviewRef] = useState<string | undefined>(undefined);
  const [vetLabDate, setVetLabDate] = useState(getLocalToday());
  const [vetLabComment, setVetLabComment] = useState("");
  const [vetMetricToAdd, setVetMetricToAdd] = useState("CREA");
  const [vetTableRows, setVetTableRows] = useState<
    {
      code: string;
      name: string;
      category?: string;
      value: string;
      unit: string;
      refLow: string;
      refHigh: string;
    }[]
  >([]);
  const [localSavedTables, setLocalSavedTables] = useState<LocalSavedVetLabTable[]>(() => {
    if (typeof localStorage === "undefined") return [];
    try {
      const raw = localStorage.getItem(VET_LOCAL_TABLES_KEY);
      if (raw) return JSON.parse(raw) as LocalSavedVetLabTable[];
    } catch {
      // ignore
    }
    return [];
  });

  // 4. Vet Prevention Push & Diary Reply
  const [vetPrevKind, setVetPrevKind] = useState<PreventionKind>("vaccine");
  const [vetPrevLabel, setVetPrevLabel] = useState("年度核心疫苗補強");
  const [vetPrevBatch, setVetPrevBatch] = useState("");
  const [vetPrevDateGiven, setVetPrevDateGiven] = useState(getLocalToday());
  const [vetPrevNextDue, setVetPrevNextDue] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [vetPrevNote, setVetPrevNote] = useState("");

  // 5. PubMed Search State
  const [query, setQuery] = useState(vetJournalSeedQuery);
  const [isComposingQuery, setIsComposingQuery] = useState(false);
  const [journal, setJournal] = useState<JournalFilterKey>("all");
  const [trialsOnly, setTrialsOnly] = useState(false);
  const [consensusOnly, setConsensusOnly] = useState(false);
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(true);
  const [sort, setSort] = useState<"date" | "relevance">("date");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hitCount, setHitCount] = useState<number>(0);
  const [articles, setArticles] = useState<JournalArticle[]>([]);
  const [translatedInfo, setTranslatedInfo] = useState<string | null>(null);
  const [expandedPmid, setExpandedPmid] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const latestHandover = useMemo(
    () => (activePet ? handovers.find((h) => h.petId === activePet.id) || null : null),
    [handovers, activePet]
  );

  const petReports = useMemo(
    () =>
      activePet
        ? bloodTests
            .filter((b) => b.petId === activePet.id)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [bloodTests, activePet]
  );

  const petDiaries = useMemo(
    () => (activePet ? diaries.filter((d) => d.petId === activePet.id) : []),
    [diaries, activePet]
  );

  const petMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id) : []),
    [meds, activePet]
  );

  const petPreventions = useMemo(
    () => (activePet ? prevention.filter((p) => p.petId === activePet.id) : []),
    [prevention, activePet]
  );

  const runSearch = useCallback(
    async (overrideQuery?: string) => {
      const targetQ = (overrideQuery ?? query).trim();
      if (!targetQ) return;
      setLoading(true);
      setError(null);
      try {
        const res = await searchVeterinaryJournals({
          query: targetQ,
          journal,
          trialsOnly,
          consensusOnly,
          openAccessOnly,
          recentOnly,
          sort,
        });
        setArticles(res.articles);
        setHitCount(res.hitCount);
        setTranslatedInfo(res.wasTranslated && res.translatedQuery ? res.translatedQuery : null);
        if (res.articles[0]) setExpandedPmid(res.articles[0].pmid);
      } catch (e) {
        setError(e instanceof Error ? e.message : "無法連線至 PubMed 檢索服務");
      } finally {
        setLoading(false);
      }
    },
    [query, journal, trialsOnly, consensusOnly, openAccessOnly, recentOnly, sort]
  );

  useEffect(() => {
    setQuery(vetJournalSeedQuery);
  }, [vetJournalSeedQuery]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runSearch(vetJournalSeedQuery);
    }, 380);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vetJournalSeedQuery, journal, trialsOnly, consensusOnly, openAccessOnly, recentOnly, sort]);

  // === HANDLER 1: VET ADDS PET FRIEND BY CODE (CLOUD + LOCAL AUTO-IMPORT) ===
  const handleVetAddPetFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = petFriendCodeInput.trim().toUpperCase();
    if (!cleanCode) return;

    setAddingFriend(true);
    setFriendCodeError(null);
    try {
      // 1. Check all local pets first, then fallback to cloud pet registry lookup
      const localMatch = lookupPetByFriendCode(pets, cleanCode).pet;
      let resolved: {
        petId: string;
        petName: string;
        ownerName: string;
        caseNo: string;
        species: "cat" | "dog";
        breed: string;
        friendCode: string;
      } | null = null;

      if (localMatch) {
        resolved = {
          petId: localMatch.id,
          petName: localMatch.name,
          ownerName: localMatch.ownerName || activeMember.name || "飼主",
          caseNo: localMatch.caseNo || suggestNextCaseNo(vetClinicCode, scopedPatients.length),
          species: localMatch.species === "dog" ? "dog" : "cat",
          breed: localMatch.breed || (localMatch.species === "dog" ? "米克斯犬" : "米克斯貓"),
          friendCode: localMatch.friendCode || cleanCode,
        };
      } else {
        try {
          const cloudPet = await lookupPetByFriendCodeCloud(cleanCode);
          const species: "cat" | "dog" = cloudPet.species === "dog" ? "dog" : "cat";
          resolved = {
            petId: cloudPet.petId,
            petName: cloudPet.petName,
            ownerName: cloudPet.ownerName || "飼主",
            caseNo: suggestNextCaseNo(vetClinicCode, scopedPatients.length),
            species,
            breed: cloudPet.breed || (species === "dog" ? "米克斯犬" : "米克斯貓"),
            friendCode: cloudPet.friendCode || cleanCode,
          };
        } catch {
          resolved = null;
        }
      }

      if (!resolved) {
        const message = "找不到符合的毛孩好友碼，請確認飼主提供的 PAW-XXXXXX 代碼。";
        setFriendCodeError(message);
        showToast("找不到毛孩好友碼", "請確認代碼是否正確。", "amber");
        return;
      }

      // Ensure local pet record exists so chart opens with full data immediately
      const ensured = ensurePetRecord({
        id: resolved.petId,
        name: resolved.petName,
        ownerName: resolved.ownerName,
        caseNo: resolved.caseNo,
        friendCode: resolved.friendCode,
        species: resolved.species,
        breed: resolved.breed,
        ageYears: 3,
        weightKg: resolved.species === "cat" ? 4.5 : 8,
        sex: "male",
        neutered: true,
        chronicConditions: [],
        allergies: [],
        highRiskFactors: [],
        primaryClinic: vetClinicName,
        avatarEmoji: resolved.petName.slice(0, 1),
      });

      if (cloudSession.vet) {
        await createLink({
          vetId: cloudSession.vet.vetId,
          petId: ensured.id,
          petName: ensured.name,
          ownerName: resolved.ownerName,
          caseNo: resolved.caseNo,
          species: ensured.species,
          breed: ensured.breed,
          friendCode: resolved.friendCode,
        });
        await cloudPatients.refresh();
      }

      addFriendConnection({
        petId: ensured.id,
        petName: ensured.name,
        petFriendCode: resolved.friendCode,
        vetId: cloudSession.vet?.vetId,
        doctorCode: vetClinicCode,
        clinicName: vetClinicName.trim() || "合作動物醫院",
        vetName: vetDoctorName.trim() || "主治獸醫師",
        clinicCode: vetClinicCode,
        status: "connected",
        initiatedBy: "vet",
        permissions: {
          shareHandover: true,
          shareLabs: true,
          shareImaging: true,
          shareMeds: true,
          shareDiary: true,
          sharePrevention: true,
        },
      });
      setPetFriendCodeInput("");
      setFriendModalOpen(false);
      setActivePetId(ensured.id);
      setCaseTab("friends_overview");
      setChartOpen(true);
      showToast("已加入病患好友", `已自動帶入 ${ensured.name}（飼主 ${resolved.ownerName}）的檔案。`);
    } catch (err) {
      setFriendCodeError(err instanceof Error ? err.message : "加入好友失敗");
    } finally {
      setAddingFriend(false);
    }
  };

  const handleDecodeOwnerDjCode = () => {
    applyHandoffCode(djCodeInput);
  };

  // === HANDLER 2: GENERATE & SEND POST-VISIT SUMMARY + CLINIC VISIT TO OWNER ===
  const handleGenerateSummary = async () => {
    if (!activePet) return;
    setGeneratingAiSummary(true);
    try {
      const res = await generateSmartPostVisitSummary({
        petName: activePet.name,
        clinicName: vetClinicName,
        vetName: vetDoctorName,
        chiefComplaint: visitComplaint || "門診複查",
        clinicalNotes: visitClinicalNotes,
        careInstructions: visitCareInstructions,
        nextFollowUpDate: visitNextFollowUp || undefined,
      });
      setPostVisitSummary(res.summary);
      showToast(
        res.source === "ai" ? "診後摘要已產生" : "摘要已產生",
        "確認文字後即可傳給飼主。"
      );
    } finally {
      setGeneratingAiSummary(false);
    }
  };

  const handleSendVisitAndSummaryToOwner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePet) return;
    if (!visitComplaint.trim()) {
      showToast("請填寫看診主訴", "填完即可傳給飼主。", "amber");
      return;
    }

    const finalSummary =
      postVisitSummary.trim() ||
      `【${activePet.name} 診後重點摘要】今日因「${visitComplaint.trim()}」完成看診。返家照護提醒：${
        visitCareInstructions.trim() || "請依處方按時給藥並觀察精神食慾"
      }。`;

    const syncCode = sendVetVisitToOwner(
      {
        petId: activePet.id,
        date: visitDate,
        clinicName: vetClinicName.trim() || "合作動物醫院",
        vetName: vetDoctorName.trim() || "主治獸醫師",
        chiefComplaint: visitComplaint.trim(),
        ddx: visitDdx.trim() || undefined,
        assessmentPlan: visitAssessmentPlan.trim() || undefined,
        rxPlan: visitRxPlan.trim() || undefined,
        clinicalNotes: visitClinicalNotes.trim() || "完成門診理學檢查與處置",
        careInstructions: visitCareInstructions.trim() || "依醫囑按時給藥並持續觀察",
        postVisitSummary: finalSummary,
        costTier: visitCostTier,
        nextFollowUpDate: visitNextFollowUp || undefined,
        attachments: [],
        authorizedForEmergency: true,
      },
      alsoSyncDiary
    );

    setLatestImagingPackage(null);
    setLatestSyncTitle(`已傳送「${activePet.name}」就診紀錄與診後摘要給飼主端`);
    setLatestSyncPacketCode(syncCode);
    pushOwnerCloud("visit", finalSummary);
    setVisitComplaint("");
    setVisitDdx("");
    setVisitAssessmentPlan("");
    setVisitRxPlan("");
    setVisitClinicalNotes("");
    setVisitCareInstructions("");
    setVisitNextFollowUp("");
    setPostVisitSummary("");
  };

  // === HANDLER 3: VET PDF -> TABLE + PDF OCR SAVE LOCAL TABLE + UPLOAD TO OWNER ===
  const populateVetTableFromMetrics = (metrics: BloodMetricValue[]) => {
    setVetTableRows(
      metrics.map((m) => ({
        code: m.code,
        name: m.name,
        category: m.category,
        value: String(m.value),
        unit: m.unit,
        refLow: String(m.refLow),
        refHigh: String(m.refHigh),
      }))
    );
  };

  const handleVetUploadPdfOrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activePet) return;
    setPdfParsing(true);
    setPdfProgress(10);
    setPdfFileName(file.name);
    setVetSuspectDecimals({});
    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (isPdf) {
        const res = await extractPdfLabReport(file, activePet.species, (_stage, pct) =>
          setPdfProgress(pct)
        );
        setPdfRawText(res.rawText);
        setPdfMethodTag(
          res.engine === "gemini_vision"
            ? "AI視覺辨識"
            : res.usedOcrFallback
            ? "PDF掃描增強OCR"
            : "PDF數位擷取"
        );
        if (res.detectedDate) setVetLabDate(res.detectedDate);
        if (res.pagePreviewDataUrl) {
          const ref = await saveImageToDb(res.pagePreviewDataUrl);
          setPdfPreviewRef(ref);
        }
        if (res.detectedMetrics.length > 0) {
          populateVetTableFromMetrics(res.detectedMetrics);
          showToast(
            res.engine === "gemini_vision"
              ? "AI 已轉成血檢表格"
              : res.usedOcrFallback
              ? "掃描檔已轉成表格"
              : "PDF 已轉成表格",
            `已讀出 ${res.detectedMetrics.length} 項，可核對後儲存或傳送。`
          );
        } else {
          showToast(
            "PDF 已載入",
            "沒對到標準代碼，請手動補項目。",
            "amber"
          );
        }
      } else {
        const fullOriginalUrl = await readFileAsDataUrl(file);
        const archiveThumb = await compressImageFile(file, 1600, 0.86);
        const ref = await saveImageToDb(archiveThumb);
        setPdfPreviewRef(ref);
        const ocrRes = await runOfflineLabOcr(fullOriginalUrl, activePet.species, setPdfProgress);
        setPdfRawText(ocrRes.rawText);
        setPdfMethodTag(ocrRes.engine === "gemini_vision" ? "AI視覺辨識" : "圖片增強OCR");
        setVetSuspectDecimals(ocrRes.suspectDecimals || {});
        if (ocrRes.detectedDate) setVetLabDate(ocrRes.detectedDate);
        if (ocrRes.detectedMetrics.length > 0) {
          populateVetTableFromMetrics(ocrRes.detectedMetrics);
          showToast(
            ocrRes.engine === "gemini_vision" ? "AI 圖片辨識完成" : "圖片已轉成表格",
            `已讀出 ${ocrRes.detectedMetrics.length} 項。`
          );
        } else {
          showToast("圖片已載入", "未辨識出標準數值，請手動補項目。", "amber");
        }
      }
    } catch {
      showToast("檔案解析失敗", "請確認 PDF 未加密，或改用範例。", "amber");
    } finally {
      setPdfParsing(false);
    }
  };

  const handleLoadSampleIdexxPdf = () => {
    if (!activePet) return;
    const sampleText = buildSampleIdexxPdfText(activePet.species, activePet.name);
    const parsed = parseLabTextToIdexxMetrics(sampleText, activePet.species);
    setPdfFileName(`IDEXX_VetConnect_${activePet.name}_${getLocalToday()}.pdf`);
    setPdfRawText(sampleText);
    setPdfMethodTag("PDF數位擷取");
    populateVetTableFromMetrics(parsed);
    setVetLabComment(
      activePet.species === "cat"
        ? "SDMA、CREA、BUN 微幅偏高，建議搭配腎處方濕食與充足飲水，並於 1 個月後複查腎指數。"
        : "ALT 與 ALKP 輕微上升，其餘 CBC 血球計數皆位於 IDEXX 正常參考區間內，建議搭配護肝保健追蹤。"
    );
    showToast(
      "已轉成血檢表格",
      `已解析 ${parsed.length} 項數值。`
    );
  };

  const handleAddVetLabRow = (code: string) => {
    if (!activePet) return;
    if (vetTableRows.some((r) => r.code === code)) return;
    const spec = getLabSpecForSpecies(code, activePet.species);
    setVetTableRows((prev) => [
      ...prev,
      {
        code: spec.code,
        name: spec.name,
        category: spec.category,
        value: "",
        unit: spec.unit,
        refLow: String(spec.refLow),
        refHigh: String(spec.refHigh),
      },
    ]);
  };

  const currentStructuredMetrics: BloodMetricValue[] = useMemo(
    () =>
      vetTableRows
        .filter((r) => r.value.trim() !== "" && !Number.isNaN(Number(r.value)))
        .map((r) => ({
          code: r.code.trim() || r.name.trim(),
          name: r.name.trim() || r.code,
          category: r.category,
          value: Number(r.value),
          unit: r.unit.trim() || "-",
          refLow: Number(r.refLow) || 0,
          refHigh: Number(r.refHigh) || 0,
          method: pdfMethodTag,
        })),
    [vetTableRows, pdfMethodTag]
  );

  const handleSaveLocalVetTable = () => {
    if (!activePet || currentStructuredMetrics.length === 0) {
      showToast("表格還沒有數值", "請上傳 PDF 或自行填入。", "amber");
      return;
    }
    const item: LocalSavedVetLabTable = {
      id: `vlt-${Date.now()}`,
      savedAt: `${getLocalToday()} ${new Date().toTimeString().slice(0, 5)}`,
      petName: activePet.name,
      fileName: pdfFileName || `IDEXX_Table_${getLocalToday()}.pdf`,
      method: pdfMethodTag,
      metrics: currentStructuredMetrics,
      vetComment: vetLabComment.trim(),
    };
    const next = [item, ...localSavedTables];
    setLocalSavedTables(next);
    try {
      localStorage.setItem(VET_LOCAL_TABLES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    showToast(
      "已儲存血檢表格",
      `已存 ${currentStructuredMetrics.length} 項。`
    );
  };

  const handlePushBloodTestToOwner = () => {
    if (!activePet || currentStructuredMetrics.length === 0) {
      showToast("請先填一項數值", "確認後即可傳給飼主。", "amber");
      return;
    }
    const syncCode = sendVetBloodTestToOwner({
      petId: activePet.id,
      date: vetLabDate,
      labName: `${vetClinicName}・IDEXX 檢驗報告`,
      sourceType:
        pdfMethodTag === "PDF掃描OCR" || pdfMethodTag === "PDF掃描增強OCR"
          ? "PDF_OCR"
          : pdfMethodTag === "AI視覺辨識" || pdfMethodTag === "圖片OCR" || pdfMethodTag === "圖片增強OCR"
          ? "拍照OCR"
          : pdfFileName
          ? "PDF"
          : "院所上傳",
      verifiedBy: `${vetDoctorName} 簽核上傳（IDEXX 標準區間）`,
      referenceStandard: "IDEXX",
      clinicName: vetClinicName,
      vetName: vetDoctorName,
      vetComment: vetLabComment.trim() || undefined,
      pdfFileName: pdfFileName || undefined,
      photoRef: pdfPreviewRef,
      metrics: currentStructuredMetrics,
    });
    setLatestImagingPackage(null);
    setLatestSyncTitle(`已將「${activePet.name}」IDEXX 血檢報告（${currentStructuredMetrics.length} 項）上傳傳送給飼主端`);
    setLatestSyncPacketCode(syncCode);
    pushOwnerCloud("lab", `${vetLabDate} 血檢報告已上傳，共 ${currentStructuredMetrics.length} 項。請在病歷 → 血檢・就診摘要查看。`);
  };

  // === HANDLER 4: VET PUSHES VACCINE / PARASITE RECORD TO OWNER ===
  const handleVetPushPrevention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePet || !vetPrevLabel.trim()) return;
    const recPayload = {
      petId: activePet.id,
      kind: vetPrevKind,
      label: vetPrevLabel.trim(),
      brandOrBatch: vetPrevBatch.trim() || undefined,
      clinicName: vetClinicName,
      vetName: vetDoctorName,
      dateGiven: vetPrevDateGiven,
      nextDue: vetPrevNextDue,
      note: vetPrevNote.trim() || undefined,
      sentByVet: true,
    };
    addPrevention(recPayload);
    const syncCode = encodeVetSyncPacket({
      v: 1,
      kind: "vet_push",
      sentAt: getLocalToday(),
      clinicName: vetClinicName,
      vetName: vetDoctorName,
      clinicCode: vetClinicCode,
      targetPetName: activePet.name,
      targetPetFriendCode:
        activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name),
      prevention: {
        kind: recPayload.kind,
        label: recPayload.label,
        brandOrBatch: recPayload.brandOrBatch,
        clinicName: recPayload.clinicName,
        vetName: recPayload.vetName,
        dateGiven: recPayload.dateGiven,
        nextDue: recPayload.nextDue,
        note: recPayload.note,
        sentByVet: true,
      },
    });
    setLatestImagingPackage(null);
    setLatestSyncTitle(`已傳送「${vetPrevLabel.trim()}」預防保健紀錄給飼主端`);
    setLatestSyncPacketCode(syncCode);
    pushOwnerCloud("care", `${vetPrevLabel.trim()} 已登錄。下次日期 ${vetPrevNextDue}。`);
    setVetPrevBatch("");
    setVetPrevNote("");
  };

  const isDeliveryRead = (d: Delivery) => Boolean(d.readAt || localReadIds[d.id]);
  const unreadDeliveries = (vetInbox.data || []).filter((d) => !isDeliveryRead(d));
  const readDeliveries = (vetInbox.data || []).filter((d) => isDeliveryRead(d));
  const unreadInboxCount = unreadDeliveries.length;
  const unreadCountByPetId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of unreadDeliveries) {
      counts[d.petId] = (counts[d.petId] || 0) + 1;
    }
    return counts;
  }, [unreadDeliveries]);
  const activePetUnreadCount = activePet ? unreadCountByPetId[activePet.id] || 0 : 0;

  const handleMarkDeliveryRead = async (delivery: Delivery) => {
    setMarkingReadId(delivery.id);
    const nextLocal = { ...localReadIds, [delivery.id]: true };
    setLocalReadIds(nextLocal);
    try {
      localStorage.setItem("paw_relay_vet_read_deliveries_v1", JSON.stringify(nextLocal));
    } catch {
      // ignore
    }
    try {
      await patchDelivery(delivery.id, { read: true });
      await vetInbox.refresh();
    } catch {
      // keep local read state even if cloud patch fails offline
    } finally {
      setMarkingReadId(null);
    }
  };

  const handleMarkAllDeliveriesRead = async () => {
    if (unreadDeliveries.length === 0) return;
    const targets = unreadDeliveries.slice();
    const nextLocal = { ...localReadIds };
    for (const d of targets) nextLocal[d.id] = true;
    setLocalReadIds(nextLocal);
    try {
      localStorage.setItem("paw_relay_vet_read_deliveries_v1", JSON.stringify(nextLocal));
    } catch {
      // ignore
    }
    setMarkingReadId("__all__");
    try {
      await Promise.allSettled(targets.map((d) => patchDelivery(d.id, { read: true })));
      await vetInbox.refresh();
    } finally {
      setMarkingReadId(null);
    }
  };

  const diaryGroupsByDate = useMemo(() => {
    const groups = new Map<string, typeof petDiaries>();
    for (const entry of petDiaries) {
      const list = groups.get(entry.date) || [];
      list.push(entry);
      groups.set(entry.date, list);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, entries]) => ({ date, entries }));
  }, [petDiaries]);

  return (
    <div className="space-y-5 animate-fade pb-12">
      {/* Unified Vet Workbench Header (replaces duplicate VetCloudBar + Vet Header) */}
      <section className="rounded-2xl bg-white border border-slate-200/90 px-5 py-4 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
              <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.75} />
              獸醫師診間工作台
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <h2 className="text-lg font-semibold text-slate-950">{vetDoctorName}</h2>
              <span className="rounded-md bg-brand-50 border border-brand-200/70 px-2 py-0.5 font-mono text-xs font-semibold text-brand-800">
                {vetClinicCode}
              </span>
              <span className="text-xs text-slate-500">{vetClinicName}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddPatientModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              新增病患
            </button>
            <button
              type="button"
              onClick={() => setHandoffModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100/70 transition"
            >
              <QrCode className="h-3.5 w-3.5 text-rose-600" />
              急診交接掃碼
            </button>
            <button
              type="button"
              onClick={() => {
                setFriendCodeError(null);
                setFriendModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/60 px-3.5 py-2 text-xs font-semibold text-brand-900 hover:bg-brand-100/60 transition"
            >
              <Handshake className="h-3.5 w-3.5 text-brand-700" />
              好友碼加好友
            </button>
            <button
              type="button"
              onClick={() => setIdentityOpen((open) => !open)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {identityOpen ? "收合" : "編輯身分"}
            </button>
          </div>
        </div>
        {identityOpen && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <input
              value={vetClinicName}
              onChange={(e) => setVetClinicName(e.target.value)}
              placeholder="院所名稱"
              aria-label="院所名稱"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none"
            />
            <input
              value={vetDoctorName}
              onChange={(e) => setVetDoctorName(e.target.value)}
              placeholder="獸醫師姓名"
              aria-label="獸醫師姓名"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </section>

      {/* Top-Level Vet Homepage (No Forced Active Patient) */}
      {!showingChart && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex max-w-full overflow-x-auto no-scrollbar rounded-xl bg-slate-200/70 p-1 text-xs">
              <button
                type="button"
                onClick={() => setHomeTab("directory")}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition ${
                  homeTab === "directory"
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5 text-brand-700" />
                病患目錄 ({scopedPatients.length})
              </button>
              <button
                type="button"
                onClick={() => setHomeTab("inbox")}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition ${
                  homeTab === "inbox"
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Inbox className="h-3.5 w-3.5 text-brand-700" />
                醫病對話紀錄
                {unreadInboxCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadInboxCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setHomeTab("pubmed")}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition ${
                  homeTab === "pubmed"
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5 text-brand-700" />
                PubMed 期刊檢索
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                void cloudPatients.refresh();
                void vetInbox.refresh();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新整理
            </button>
          </div>

          {homeTab === "directory" && (
            <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-hairline space-y-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={patientQuery}
                    onChange={(e) => setPatientQuery(e.target.value)}
                    placeholder="搜尋飼主姓名、動物名稱或病例號"
                    aria-label="搜尋飼主姓名、動物名稱或病例號"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="排序">
                  {PATIENT_SORTS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setPatientSort(option.id)}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold border transition ${
                        patientSort === option.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              {cloudPatients.error && (
                <p className="text-xs text-rose-700">{cloudPatients.error}</p>
              )}
              {directoryRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    {cloudPatients.data
                      ? patientQuery.trim()
                        ? "沒有符合的病患。請改用飼主姓名、動物名稱或病例號再搜尋。"
                        : "目前沒有綁定病患。您可以直接新增病患、掃描急診交接碼，或輸入飼主提供的毛孩好友碼。"
                      : "正在讀取病患目錄..."}
                  </p>
                  {!patientQuery.trim() && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={openAddPatientModal}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        新增第一位病患
                      </button>
                      <button
                        type="button"
                        onClick={() => setHandoffModalOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        掃描急診交接碼
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {directoryRows.map((pet) => {
                    const petUnread = unreadCountByPetId[pet.id] || 0;
                    return (
                    <li key={pet.id}>
                      <div className="w-full bg-white px-4 py-3 hover:bg-slate-50 transition flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => openPatientChart(pet.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-950">{pet.name}</p>
                            {petUnread > 0 && (
                              <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                {petUnread} 則新訊息
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            飼主 {pet.ownerName || "未登記"} ・ {speciesLabel(pet.species)} / {pet.breed || "米克斯"}
                          </p>
                        </button>
                        <div className="shrink-0 flex items-center gap-2">
                          {petUnread > 0 && (
                            <button
                              type="button"
                              onClick={() => openPatientChart(pet.id, "chat")}
                              className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                            >
                              <MessageSquare className="h-3 w-3" />
                              回覆
                            </button>
                          )}
                          {pet.friendCode && (
                            <span className="hidden sm:inline rounded-md bg-brand-50 px-2 py-1 font-mono text-[11px] font-medium text-brand-800">
                              {pet.friendCode}
                            </span>
                          )}
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700">
                            {pet.caseNo || "未編病例號"}
                          </span>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {homeTab === "inbox" && (
            <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-hairline space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950">
                    醫病對話與急診訊息（傳給 {vetDoctorName}）
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {inboxFilter === "unread"
                      ? "點擊任一通知即可直接進入該病患的醫病對話窗；看完可點「已看過」歸檔。"
                      : "這裡顯示已按過「已看過」的通知，點選仍可直接進入該病患的醫病對話窗。"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {vetInbox.error && <span className="text-xs text-rose-700">{vetInbox.error}</span>}
                  {inboxFilter === "unread" && unreadDeliveries.length > 1 && (
                    <button
                      type="button"
                      disabled={markingReadId === "__all__"}
                      onClick={() => void handleMarkAllDeliveriesRead()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                    >
                      {markingReadId === "__all__" ? "處理中..." : "全部標記已看過"}
                    </button>
                  )}
                  {inboxFilter === "unread" ? (
                    <button
                      type="button"
                      onClick={() => setInboxFilter("read")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                    >
                      <Check className="h-3.5 w-3.5 text-brand-700" />
                      已看過 ({readDeliveries.length})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setInboxFilter("unread")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                    >
                      返回新通知 ({unreadDeliveries.length})
                    </button>
                  )}
                </div>
              </div>
              <DeliveryList
                deliveries={inboxFilter === "unread" ? unreadDeliveries : readDeliveries}
                audience="vet"
                isArchiveView={inboxFilter === "read"}
                markingReadId={markingReadId}
                onOpenChat={(delivery) =>
                  openPatientChart(delivery.petId, "chat", {
                    petName: delivery.petName,
                    ownerName: delivery.ownerName,
                  })
                }
                onMarkRead={inboxFilter === "unread" ? (delivery) => void handleMarkDeliveryRead(delivery) : undefined}
                emptyMessage={
                  inboxFilter === "unread"
                    ? "目前沒有未讀的新通知。可點右上角「已看過」查閱歷史通知。"
                    : "目前沒有已看過的通知紀錄。"
                }
              />
            </section>
          )}
        </div>
      )}

      {showingChart && (
      <section className="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-hairline space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setChartOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {homeTab === "inbox" ? "← 返回醫病對話紀錄" : "← 返回病患目錄"}
            </button>
            {activePet ? (
              <>
              <h3 className="text-base font-semibold text-slate-950 flex flex-wrap items-center gap-2">
                <span>
                  {activePet.name} ・ {activePet.species === "cat" ? "貓" : "犬"} /{" "}
                  {activePet.breed || "米克斯"}
                </span>
                <span className="text-xs font-normal text-slate-500 tabular-nums">
                  ({activePet.ageYears} 歲 / {activePet.weightKg} kg)
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                  {chartPatient?.caseNo || activePet.caseNo || "未編病例號"}
                </span>
                <span className="rounded-md bg-brand-50 px-2 py-0.5 font-mono text-[11px] text-brand-800">
                  {activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name)}
                </span>
              </h3>
              <p className="text-xs text-slate-500">飼主 {chartPatient?.ownerName || activePet.ownerName || "未登記"}</p>
              </>
            ) : (
              <p className="text-sm text-slate-500">尚未選擇病患。</p>
            )}
          </div>

          {latestHandover && (
            <button
              onClick={() => {
                setChartOpen(false);
                setHomeTab("pubmed");
                setQuery(latestHandover.suggestedJournalQuery);
                runSearch(latestHandover.suggestedJournalQuery);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              帶入主訴查文獻
            </button>
          )}
        </div>

        {/* Patient-Scoped Clinical Sub-Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-100 p-1 text-xs">
          {[
            { id: "friends_overview" as const, label: "總覽與用藥", icon: Activity, badge: 0 },
            { id: "date_overview" as const, label: "當日總覽", icon: FileText, badge: 0 },
            { id: "chat" as const, label: "醫病對話", icon: MessageSquare, badge: activePetUnreadCount },
            { id: "send_visit" as const, label: "就診摘要", icon: Send, badge: 0 },
            { id: "pdf_labs" as const, label: "血檢 PDF", icon: FileSpreadsheet, badge: 0 },
            { id: "imaging_reports" as const, label: "影像＆DICOM", icon: FolderOpen, badge: 0 },
            { id: "prevention_diary" as const, label: `預防與日記 (${petDiaries.length})`, icon: Shield, badge: 0 },
          ].map((t) => {
            const Icon = t.icon;
            const active = caseTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setCaseTab(t.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-semibold transition ${
                  active
                    ? "bg-white text-slate-950 shadow-hairline"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                {t.label}
                {t.badge > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* === TAB 1: PATIENT OVERVIEW, HANDOVER SUMMARY & MEDS === */}
        {caseTab === "friends_overview" && (
          <div className="space-y-4 text-xs animate-fade">
            {activePet && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    最新 30 秒急診交接摘要
                  </p>
                  {latestHandover ? (
                    <>
                      <p className="font-semibold text-slate-900">{latestHandover.actionTitle}</p>
                      <p className="text-slate-700 leading-relaxed">{latestHandover.chiefComplaintTimeline}</p>
                      <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                        {latestHandover.keyObservations.slice(0, 6).map((o) => (
                          <li key={o}>{o}</li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="text-slate-400">尚無急診交接紀錄。</p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    目前處方用藥（點擊標記「院所已核對」同步至飼主端）
                  </p>
                  {petMeds.length === 0 ? (
                    <p className="text-slate-400">尚無登錄處方用藥。</p>
                  ) : (
                    <div className="space-y-2">
                      {petMeds.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg bg-white border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {m.name} {m.eyeSide ? `(${m.eyeSide})` : ""}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {m.dosage}・時段：{m.slots.join("、")}
                            </p>
                          </div>
                          <button
                            onClick={() => toggleVetMedConfirm(m.id)}
                            className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                              m.vetConfirmed
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Check className="h-3 w-3" />
                            {m.vetConfirmed ? "院所已核對" : "標記核對"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activePet && (
              <form
                data-testid="vet-rr-threshold"
                onSubmit={(event) => {
                  event.preventDefault();
                  const parsed = parseVetThresholdInput(rrAlertInput);
                  if (!parsed.ok) {
                    showToast("請輸入數字", "留空代表不提醒。", "amber");
                    return;
                  }
                  setRestingRrAlert(activePet.id, parsed.value);
                }}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
              >
                <p className="font-semibold text-slate-900">休息呼吸提醒值</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  只給 {activePet.name}。飼主量到比這個數字更高時，畫面上只會出現請聯絡獸醫師的那一句。留空就不提醒。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={rrAlertInput}
                    onChange={(event) => setRrAlertInput(event.target.value)}
                    placeholder="次／分，可留空"
                    className="w-40 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white"
                  >
                    儲存
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRrAlertInput("");
                      setRestingRrAlert(activePet.id, null);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800"
                  >
                    清除
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* === DATE BUNDLE CLINICAL OVERVIEW (DDx / A&P / Rx + Labs + Imaging) === */}
        {caseTab === "date_overview" && activePet && (
          <VisitDateOverview
            role="vet"
            petId={activePet.id}
            onJumpToLabs={() => setCaseTab("pdf_labs")}
            onJumpToImaging={() => setCaseTab("imaging_reports")}
          />
        )}

        {/* === LINE-STYLE TWO-WAY MEDICAL CHAT (VET SIDE) === */}
        {caseTab === "chat" && activePet && (
          <MedicalChatView
            role="vet"
            petId={activePet.id}
            petName={activePet.name}
            ownerName={chartPatient?.ownerName || activePet.ownerName || "飼主"}
            vetId={cloudSession.vet?.vetId}
            vetName={vetDoctorName}
            clinicName={vetClinicName}
            onOpenImaging={() => setCaseTab("imaging_reports")}
            onOpenRecords={() => setCaseTab("date_overview")}
          />
        )}

        {/* === TAB 2: VET SENDS VISIT RECORD + POST-VISIT SUMMARY TO OWNER === */}
        {caseTab === "send_visit" && (
          <div className="space-y-4 text-xs animate-fade">
            {!activePet ? (
              <p className="text-slate-500 py-6 text-center">請先選擇或綁定一位毛孩病患。</p>
            ) : (
              <form onSubmit={handleSendVisitAndSummaryToOwner} className="space-y-4">
                <div className="rounded-xl bg-brand-50/50 border border-brand-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-950">
                      撰寫「{activePet.name}」就診紀錄＆診後摘要
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      送出後同步至飼主端「病歷 → 就診摘要」，DDx／A&amp;P／Rx 僅供醫師檢視。
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">看診日期</label>
                    <input
                      type="date"
                      required
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      醫療處置方案分級（透明溝通）
                    </label>
                    <select
                      value={visitCostTier}
                      onChange={(e) => setVisitCostTier(e.target.value as TreatmentCostTier)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <option value="基礎門診與居家照護">基礎門診與居家照護</option>
                      <option value="進階檢驗與影像診斷">進階檢驗與影像診斷</option>
                      <option value="專科手術／住院重症照護">專科手術／住院重症照護</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      下次建議回診日（選填）
                    </label>
                    <input
                      type="date"
                      value={visitNextFollowUp}
                      onChange={(e) => setVisitNextFollowUp(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">本次就診主訴 *</label>
                  <input
                    required
                    value={visitComplaint}
                    onChange={(e) => setVisitComplaint(e.target.value)}
                    placeholder="例如：角膜潰瘍複診染色檢查、慢性腎病定期血檢與皮下輸液評估..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      臨床檢查發現與診間處置（SOAP 專業紀錄）
                    </label>
                    <textarea
                      rows={3}
                      value={visitClinicalNotes}
                      onChange={(e) => setVisitClinicalNotes(e.target.value)}
                      placeholder="例：體溫 38.5°C、聽診心肺音正常；螢光染色角膜上皮已癒合 80%..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      返家照護與用藥醫囑
                    </label>
                    <textarea
                      rows={3}
                      value={visitCareInstructions}
                      onChange={(e) => setVisitCareInstructions(e.target.value)}
                      placeholder="例：持續佩戴頭套、早晚點眼藥水間隔 5 分鐘，記錄每日飲水與排便 Fecal Score..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    />
                  </div>
                </div>

                {/* Structured Vet Clinical Fields: DDx / A&P / Rx (Vet-only, never exposed to Owner) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">DDx（鑑別診斷・僅醫師可見）</label>
                    <textarea
                      rows={2}
                      value={visitDdx}
                      onChange={(e) => setVisitDdx(e.target.value)}
                      placeholder="例：CKD IRIS Stage 2, pancreatitis r/o..."
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">A&amp;P（評估與計畫・僅醫師可見）</label>
                    <textarea
                      rows={2}
                      value={visitAssessmentPlan}
                      onChange={(e) => setVisitAssessmentPlan(e.target.value)}
                      placeholder="例：SQ fluid 80ml SID, recheck BUN/CREA in 7d..."
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Rx（處方用藥・僅醫師可見）</label>
                    <textarea
                      rows={2}
                      value={visitRxPlan}
                      onChange={(e) => setVisitRxPlan(e.target.value)}
                      placeholder="例：Maropitant 1mg/kg PO SID × 3d..."
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
                    />
                  </div>
                </div>

                {/* Plain-language Post-Visit Summary Generator */}
                <div className="rounded-xl border border-brand-200 bg-brand-50/35 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-semibold text-brand-950 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-brand-700" />
                      傳送給飼主看的「診後白話衛教摘要」（可一鍵由病歷自動轉寫後微調）
                    </label>
                    <button
                      type="button"
                      disabled={generatingAiSummary}
                      onClick={handleGenerateSummary}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white hover:bg-brand-800 disabled:opacity-50 transition"
                    >
                      {generatingAiSummary ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      一鍵自動轉換白話診後摘要
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={postVisitSummary}
                    onChange={(e) => setPostVisitSummary(e.target.value)}
                    placeholder="點擊右上角「一鍵自動轉換白話診後摘要」或直接輸入想叮嚀飼主的溫馨重點..."
                    className="w-full rounded-lg border border-brand-200 bg-white p-3 leading-relaxed"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoSyncDiary}
                      onChange={(e) => setAlsoSyncDiary(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    同時將診後摘要釘選寫入飼主今日「健康日記」時間軸
                  </label>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-hairline"
                  >
                    <Send className="h-4 w-4" />
                    儲存並傳送就診紀錄＆診後摘要給飼主端
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* === TAB 3: VET PDF -> AUTO TABLE + PDF OCR SAVE LOCAL TABLE + PUSH TO OWNER === */}
        {caseTab === "pdf_labs" && (
          <div className="space-y-5 text-xs animate-fade">
            {!activePet ? (
              <p className="text-slate-500 py-6 text-center">請先選擇或綁定一位毛孩病患。</p>
            ) : (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                      <FileSpreadsheet className="h-4 w-4 text-brand-700" />
                      IDEXX 血檢 PDF／圖片轉表格（{activePet.species === "cat" ? "貓" : "犬"}參考區間）
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      支援數位 PDF 與掃描 OCR，核對後可一鍵傳送給飼主。
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 font-semibold text-white hover:bg-brand-800 transition shadow-hairline">
                      <FileUp className="h-4 w-4" />
                      <span>{pdfParsing ? `解析中 ${pdfProgress}%` : "上傳 PDF／圖片"}</span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf,image/*"
                        disabled={pdfParsing}
                        onChange={handleVetUploadPdfOrImage}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadSampleIdexxPdf}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 hover:bg-slate-100 transition"
                    >
                      <ClipboardCheck className="h-4 w-4 text-brand-700" />
                      載入範例
                    </button>
                  </div>
                </div>

                {pdfParsing && (
                  <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3.5 flex items-center gap-3">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-700 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold text-brand-950">
                        正在解析 PDF 報告列與座標（若為掃描影像 PDF 將自動啟動本機 Canvas OCR 辨識）...
                      </p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-white overflow-hidden">
                        <div
                          className="h-full bg-brand-700 transition-all"
                          style={{ width: `${Math.max(12, pdfProgress)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Editable Converted Lab Table */}
                <div className="rounded-xl border border-slate-200/90 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        轉換後結構化血檢表格（{vetTableRows.length} 列）
                      </span>
                      {pdfFileName && (
                        <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-medium text-brand-800">
                          {pdfFileName} ・ {pdfMethodTag}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={vetLabDate}
                        onChange={(e) => setVetLabDate(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 tabular-nums"
                      />
                      <select
                        value={vetMetricToAdd}
                        onChange={(e) => setVetMetricToAdd(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                      >
                        {SPECIES_LAB_PANEL.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.code} — {m.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAddVetLabRow(vetMetricToAdd)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        ＋ 加入列
                      </button>
                    </div>
                  </div>

                  {pdfRawText && (
                    <details className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 text-[11px]">
                      <summary className="cursor-pointer font-semibold text-brand-700">
                        檢視 PDF 原始擷取／OCR 文字內容
                      </summary>
                      <pre className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-slate-600">
                        {pdfRawText}
                      </pre>
                    </details>
                  )}

                  {vetTableRows.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-8 text-center text-slate-500">
                      請點擊上方「上傳血檢 PDF／圖片自動變表格」或「載入 IDEXX PDF 範例測試」，即可自動轉成結構化表格。
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {vetTableRows.map((row, idx) => {
                        const suspect = vetSuspectDecimals[row.code];
                        return (
                          <div
                            key={row.code + idx}
                            className={`rounded-lg border p-2 space-y-1.5 ${
                              suspect
                                ? "border-amber-400 bg-amber-50"
                                : "bg-slate-50/70 border-slate-200/80"
                            }`}
                          >
                            <div className="grid grid-cols-12 gap-2 items-center">
                              <input
                                value={row.name}
                                onChange={(e) =>
                                  setVetTableRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                                  )
                                }
                                className="col-span-5 sm:col-span-4 rounded border border-slate-200 bg-white px-2 py-1.5 font-medium"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={row.value}
                                onChange={(e) => {
                                  setVetTableRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                                  );
                                  if (suspect) {
                                    setVetSuspectDecimals((prev) => {
                                      const next = { ...prev };
                                      delete next[row.code];
                                      return next;
                                    });
                                  }
                                }}
                                placeholder="數值"
                                className="col-span-3 sm:col-span-2 rounded border border-brand-400 bg-white px-2 py-1.5 font-bold tabular-nums"
                              />
                              <input
                                value={row.unit}
                                onChange={(e) =>
                                  setVetTableRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                                  )
                                }
                                className="col-span-3 sm:col-span-2 rounded border border-slate-200 bg-white px-2 py-1.5"
                              />
                              <div className="col-span-10 sm:col-span-3 flex items-center gap-1 tabular-nums">
                                <input
                                  value={row.refLow}
                                  onChange={(e) =>
                                    setVetTableRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, refLow: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-1/2 rounded border border-slate-200 bg-white px-1.5 py-1.5 text-center"
                                  title="IDEXX 下限"
                                />
                                <span>–</span>
                                <input
                                  value={row.refHigh}
                                  onChange={(e) =>
                                    setVetTableRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, refHigh: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-1/2 rounded border border-slate-200 bg-white px-1.5 py-1.5 text-center"
                                  title="IDEXX 上限"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setVetTableRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="col-span-2 sm:col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {suspect && (
                              <div className="flex items-center justify-between gap-2 rounded bg-amber-100 px-2.5 py-1 text-[11px] text-amber-950">
                                <span className="font-semibold">
                                  ⚠️ OCR 疑漏小數點（目前 {row.value}，原圖是否為 {suspect.suggestedValue}？）
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVetTableRows((prev) =>
                                        prev.map((r, i) =>
                                          i === idx ? { ...r, value: String(suspect.suggestedValue) } : r
                                        )
                                      );
                                      setVetSuspectDecimals((prev) => {
                                        const next = { ...prev };
                                        delete next[row.code];
                                        return next;
                                      });
                                    }}
                                    className="rounded bg-amber-700 px-2 py-0.5 font-bold text-white hover:bg-amber-800"
                                  >
                                    改為 {suspect.suggestedValue}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVetSuspectDecimals((prev) => {
                                        const next = { ...prev };
                                        delete next[row.code];
                                        return next;
                                      })
                                    }
                                    className="rounded border border-amber-300 bg-white px-2 py-0.5 font-medium text-amber-900"
                                  >
                                    保留
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Color-Shaded IDEXX Table Preview */}
                  {currentStructuredMetrics.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <p className="font-semibold text-slate-900">
                        飼主端將收到的 IDEXX 正常（綠底）／不正常（粉紅底）視覺預覽：
                      </p>
                      <IdexxBloodReportTable metrics={currentStructuredMetrics} />
                    </div>
                  )}

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      獸醫師血檢判讀與衛教備註（隨報告一併傳送給飼主）
                    </label>
                    <input
                      value={vetLabComment}
                      onChange={(e) => setVetLabComment(e.target.value)}
                      placeholder="例：肝腎功能與 CBC 紅白血球大致穩定，SDMA 微高請持續多喝水並按期複查..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleSaveLocalVetTable}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800 hover:bg-slate-50 transition"
                    >
                      <Database className="h-4 w-4 text-brand-700" />
                      存成院所本地表格
                    </button>
                    <button
                      type="button"
                      onClick={handlePushBloodTestToOwner}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-800 transition shadow-hairline"
                    >
                      <Upload className="h-4 w-4" />
                      上傳並傳送血檢報告給飼主端
                    </button>
                  </div>
                </div>

                {/* Locally Saved PDF OCR Lab Tables Archive (Collapsible) */}
                {localSavedTables.length > 0 && (
                  <details className="rounded-xl border border-slate-200/80 px-4 py-3">
                    <summary className="cursor-pointer font-semibold text-slate-700 hover:text-slate-950 inline-flex items-center gap-1.5">
                      <Database className="h-3.5 w-3.5 text-brand-700" />
                      院所本地血檢表格庫（{localSavedTables.length}）
                    </summary>
                    <div className="divide-y divide-slate-100 mt-2.5 pt-2 border-t border-slate-100">
                      {localSavedTables.slice(0, 5).map((tbl) => (
                        <div
                          key={tbl.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">{tbl.petName}</span>
                            <span className="mx-1.5 text-slate-300">｜</span>
                            <span className="text-slate-700">{tbl.fileName}</span>
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                              {tbl.method} ・ {tbl.metrics.length} 項
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              populateVetTableFromMetrics(tbl.metrics);
                              setVetLabComment(tbl.vetComment);
                              setPdfFileName(tbl.fileName);
                              showToast("已載入血檢表格", "可繼續編輯或傳送。");
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-slate-50"
                          >
                            載入
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {/* Existing Reports for Active Pet */}
                {petReports.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-semibold text-slate-900">
                      {activePet.name} 目前病歷中之最新血檢報告（{petReports[0].date}）
                    </p>
                    <IdexxBloodReportTable metrics={petReports[0].metrics} compact />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* === TAB 4: VET IMAGING REPORTS (CT / MRI / X光 / 超音波 / 外觀) -> SEND TO OWNER === */}
        {caseTab === "imaging_reports" && (
          <ImagingReportsView
            role="vet"
            vetClinicName={vetClinicName}
            vetDoctorName={vetDoctorName}
            vetClinicCode={vetClinicCode}
            onVetSyncReady={(payload: VetImagingSyncPayload) => {
              setLatestSyncTitle(payload.title);
              setLatestImagingPackage({
                json: payload.portablePackageJson,
                fileName: payload.downloadFileName,
              });
              setLatestSyncPacketCode(payload.syncCode);
              pushOwnerCloud("imaging", payload.title || "影像報告已更新", {
                imagingBatches: payload.batches,
              });
            }}
          />
        )}

        {/* === TAB 5: VET PUSHES VACCINE/PARASITE RECORD & DATE-GROUPED DIARY REVIEW === */}
        {caseTab === "prevention_diary" && (
          <div className="space-y-5 text-xs animate-fade">
            {activePet && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Shield className="h-4 w-4 text-brand-700" />
                    {activePet.name} 預防針／內外寄生蟲驅蟲紀錄（目前共 {petPreventions.length} 筆）
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowVetPrevForm((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {showVetPrevForm ? "收合登錄表單" : "新增預防針／驅蟲紀錄"}
                  </button>
                </div>

                {showVetPrevForm && (
                  <form onSubmit={handleVetPushPrevention} className="space-y-3 pt-2 border-t border-slate-200/70">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <select
                        value={vetPrevKind}
                        onChange={(e) => setVetPrevKind(e.target.value as PreventionKind)}
                        className="rounded-lg border border-slate-200 bg-white p-2 font-medium"
                      >
                        <option value="vaccine">預防針／核心疫苗</option>
                        <option value="heartworm">心絲蟲預防</option>
                        <option value="flea">跳蚤／壁蝨（體外）</option>
                        <option value="deworm">腸道驅蟲（體內）</option>
                      </select>
                      <input
                        required
                        value={vetPrevLabel}
                        onChange={(e) => setVetPrevLabel(e.target.value)}
                        placeholder="疫苗／驅蟲藥名稱 *"
                        className="sm:col-span-2 rounded-lg border border-slate-200 bg-white p-2"
                      />
                      <input
                        value={vetPrevBatch}
                        onChange={(e) => setVetPrevBatch(e.target.value)}
                        placeholder="廠牌批號（選填）"
                        className="rounded-lg border border-slate-200 bg-white p-2"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="date"
                        value={vetPrevDateGiven}
                        onChange={(e) => setVetPrevDateGiven(e.target.value)}
                        title="施打日期"
                        className="rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                      />
                      <input
                        type="date"
                        value={vetPrevNextDue}
                        onChange={(e) => setVetPrevNextDue(e.target.value)}
                        title="下次到期日"
                        className="rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                      />
                      <input
                        value={vetPrevNote}
                        onChange={(e) => setVetPrevNote(e.target.value)}
                        placeholder="施打部位或院所備註"
                        className="rounded-lg border border-slate-200 bg-white p-2"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-brand-700 px-3 py-2 font-semibold text-white hover:bg-brand-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        登錄並傳送飼主
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Date-Grouped Collapsible Diary Review */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-slate-900">
                    飼主居家健康日記（依日期收合・共 {diaryGroupsByDate.length} 天 / {petDiaries.length} 筆）
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    點擊日期展開當日觀察細節；如需回覆飼主，請直接點「前往醫病對話」。
                  </p>
                </div>
                {diaryGroupsByDate.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allOpen = diaryGroupsByDate.every((g) => expandedDiaryDates[g.date]);
                      const next: Record<string, boolean> = {};
                      if (!allOpen) {
                        for (const g of diaryGroupsByDate) next[g.date] = true;
                      }
                      setExpandedDiaryDates(next);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {diaryGroupsByDate.every((g) => expandedDiaryDates[g.date]) ? "全部收合" : "全部展開"}
                  </button>
                )}
              </div>

              {diaryGroupsByDate.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">尚無飼主日記紀錄。</p>
              ) : (
                <div className="space-y-2.5">
                  {diaryGroupsByDate.map(({ date, entries }) => {
                    const isOpen = Boolean(expandedDiaryDates[date]);
                    const hasAbnormal = entries.some(
                      (e) => resolveUrination(e).isAbnormal || resolveDefecation(e).isAbnormal
                    );
                    const latestEntry = entries[0];
                    return (
                      <div
                        key={date}
                        className="rounded-xl border border-slate-200/90 bg-white overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDiaryDates((prev) => ({ ...prev, [date]: !prev[date] }))
                          }
                          className="w-full box-border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left bg-slate-50/60 hover:bg-slate-100/70 transition"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-950 tabular-nums">{date}</span>
                            <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {entries.length} 筆
                            </span>
                            {hasAbnormal && (
                              <span className="rounded-md bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                含排尿／排便異常
                              </span>
                            )}
                            {latestEntry && (
                              <span className="text-[11px] text-slate-500">
                                精神：{latestEntry.mood}｜食慾：{latestEntry.appetite}｜飲水：{latestEntry.waterIntake}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            {isOpen ? (
                              <>
                                收合 <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                展開 <ChevronRight className="h-3.5 w-3.5" />
                              </>
                            )}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="divide-y divide-slate-100 border-t border-slate-200/80">
                            {entries.map((d) => {
                              const urination = resolveUrination(d);
                              const defecation = resolveDefecation(d);
                              return (
                                <div key={d.id} className="p-4 space-y-3 bg-white">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-900 tabular-nums">
                                      {d.date} {d.time ? `· ${d.time}` : ""}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      精神：{d.mood}｜食慾：{d.appetite}｜飲水：{d.waterIntake}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div
                                      className={`rounded-lg border px-3 py-2 ${
                                        urination.isAbnormal
                                          ? "bg-amber-50/70 border-amber-200/80"
                                          : "bg-slate-50/50 border-slate-200/80"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] text-slate-400">排尿觀察</span>
                                        {urination.volumeMl !== undefined && (
                                          <span className="font-semibold text-blue-700 tabular-nums">
                                            尿量 {urination.volumeMl} cc
                                          </span>
                                        )}
                                      </div>
                                      <span
                                        className={`font-semibold ${
                                          urination.isAbnormal ? "text-amber-900" : "text-slate-900"
                                        }`}
                                      >
                                        {urination.status}
                                      </span>
                                      {urination.note && (
                                        <span className="text-[11px] text-slate-600 ml-1.5">
                                          — {urination.note}
                                        </span>
                                      )}
                                    </div>

                                    <div
                                      className={`rounded-lg border px-3 py-2 flex items-center gap-2.5 ${
                                        defecation.isAbnormal
                                          ? "bg-amber-50/70 border-amber-200/80"
                                          : "bg-slate-50/50 border-slate-200/80"
                                      }`}
                                    >
                                      {defecation.fecalScore && (
                                        <StoolScoreArt score={defecation.fecalScore} className="h-9 w-9" />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between">
                                          <span className="text-[10px] text-slate-400">排便觀察</span>
                                          {defecation.fecalScore !== undefined && (
                                            <span className="font-semibold text-brand-800 tabular-nums">
                                              Fecal Score {defecation.fecalScore}/7
                                            </span>
                                          )}
                                        </div>
                                        <span
                                          className={`font-semibold ${
                                            defecation.isAbnormal ? "text-amber-900" : "text-slate-900"
                                          }`}
                                        >
                                          {defecation.status}
                                        </span>
                                        {defecation.note && (
                                          <span className="text-[11px] text-slate-600 ml-1.5">
                                            — {defecation.note}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {d.summary.trim() && (
                                    <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                                      {d.summary}
                                    </p>
                                  )}
                                  {d.photoRef && (
                                    <StoredImage
                                      photoRef={d.photoRef}
                                      alt="日記照片"
                                      className="h-24 w-24 rounded-lg object-cover border border-slate-200"
                                    />
                                  )}
                                  <div className="flex justify-end pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setCaseTab("chat")}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-[11px] font-semibold text-brand-800 hover:bg-brand-100 transition"
                                    >
                                      <MessageSquare className="h-3.5 w-3.5" />
                                      前往醫病對話回覆飼主
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </section>
      )}

      {/* Top-Level PubMed Journal Search (accessible without opening a patient) */}
      {!showingChart && homeTab === "pubmed" && (
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-hairline space-y-4">
          <div className="space-y-5 animate-fade">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                獸醫期刊與臨床試驗即時檢索（JAVMA / JVIM / JVECC・支援中英輸入）
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {loading
                  ? "檢索中..."
                  : `共 ${hitCount.toLocaleString()} 篇相符文獻（顯示前 ${articles.length} 篇）`}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isComposingQuery) return;
                runSearch();
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onCompositionStart={() => setIsComposingQuery(true)}
                  onCompositionEnd={() => setIsComposingQuery(false)}
                  placeholder="輸入中文或英文臨床關鍵字（如：貓傳腹、胰臟炎、淋巴瘤、feline SGLT2、ACVIM epilepsy）..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 py-2.5 text-xs sm:text-sm focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="shrink-0 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition inline-flex items-center gap-1.5"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                檢索
              </button>
            </form>

            {translatedInfo && (
              <p className="text-[11px] text-brand-800 bg-brand-50 border border-brand-200 rounded-lg px-3 py-1.5">
                已自動轉換中文臨床詞彙至英文 PubMed 檢索式：<code className="font-mono font-semibold">{translatedInfo}</code>
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {QUICK_VET_QUERIES.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => {
                    setQuery(preset.query);
                    runSearch(preset.query);
                  }}
                  className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-slate-400 hover:bg-white transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">期刊範圍</span>
                {[
                  { id: "all" as const, label: "全部核心期刊" },
                  { id: "JAVMA" as const, label: "JAVMA" },
                  { id: "JVIM" as const, label: "JVIM (ACVIM)" },
                  { id: "JVECC" as const, label: "JVECC" },
                  { id: "VOP" as const, label: "Vet Ophthalmol" },
                ].map((j) => (
                  <button
                    key={j.id}
                    onClick={() => setJournal(j.id)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold border transition ${
                      journal === j.id
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {j.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "只看臨床試驗 / Clinical Trials", checked: trialsOnly, set: setTrialsOnly },
                    { label: "ACVIM 共識 / 臨床指引", checked: consensusOnly, set: setConsensusOnly },
                    { label: "僅限 PMC 免費全文", checked: openAccessOnly, set: setOpenAccessOnly },
                    { label: "近 5 年發表", checked: recentOnly, set: setRecentOnly },
                  ].map((opt) => (
                    <label
                      key={opt.label}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 cursor-pointer text-[11px] font-medium text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={opt.checked}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as "date" | "relevance")}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
                >
                  <option value="date">最新發表優先</option>
                  <option value="relevance">關鍵字相關度</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800">
                檢索連線異常：{error}
              </div>
            )}

            {loading && (
              <div className="space-y-3 py-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-28 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            )}

            {!loading && !error && articles.length === 0 && (
              <div className="rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500 border border-slate-200/60">
                此篩選條件下無相符文獻，建議放寬「臨床試驗」或切換「全部核心期刊」再搜。
              </div>
            )}

            {!loading && articles.length > 0 && (
              <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 overflow-hidden">
                {articles.map((art) => {
                  const isOpen = expandedPmid === art.pmid;
                  return (
                    <article
                      key={art.pmid + art.title}
                      className="bg-white p-4 sm:p-5 hover:bg-slate-50/40 transition space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        <span className="rounded bg-slate-900 text-white px-2 py-0.5">
                          {art.journal}
                        </span>
                        <span className="rounded bg-slate-100 text-slate-600 px-2 py-0.5 tabular-nums">
                          {art.pubDate}
                        </span>
                        {art.isOpenAccess && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5">
                            Open Access 全文
                          </span>
                        )}
                        {art.isConsensus && (
                          <span className="rounded bg-brand-50 border border-brand-200 text-brand-800 px-2 py-0.5">
                            Consensus / Guideline
                          </span>
                        )}
                        {art.isClinicalTrial && (
                          <span className="rounded bg-amber-50 border border-amber-200 text-amber-900 px-2 py-0.5">
                            Clinical Trial
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-semibold text-slate-950 leading-snug">
                        {art.title}
                      </h4>

                      <p className="text-[11px] text-slate-400">
                        {art.authors.join(", ")} {art.pmid ? `・PMID ${art.pmid}` : ""}
                      </p>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {isOpen
                          ? art.abstract
                          : `${art.abstract.slice(0, 220)}${art.abstract.length > 220 ? "..." : ""}`}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <button
                          onClick={() => setExpandedPmid(isOpen ? null : art.pmid)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
                        >
                          {isOpen ? (
                            <>
                              收合摘要 <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              展開完整摘要 <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>

                        <div className="flex flex-wrap gap-2">
                          {art.pmcUrl && (
                            <a
                              href={art.pmcUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                            >
                              <FileText className="h-3 w-3" />
                              PMC 免費全文
                            </a>
                          )}
                          <a
                            href={art.pubmedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
                          >
                            PubMed 原文
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
      </section>
      )}

      {/* Modal 1: Add New Patient (Owner / Pet / Case No) */}
      <Modal
        open={addPatientModalOpen}
        onClose={() => setAddPatientModalOpen(false)}
        title="新增病患病歷"
        eyebrow="同步寫入個人雲端病患目錄"
        headerIcon={<Plus className="h-4 w-4 text-brand-700" />}
      >
        <form onSubmit={handleCreatePatient} className="space-y-3.5 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-brand-300 bg-brand-50/50 px-3 py-2">
            <span className="text-[11px] text-brand-900">簡報／Demo 展示可直接一鍵帶入示範新病患</span>
            <button
              type="button"
              onClick={() =>
                setNewPatientForm({
                  ownerName: "張先生",
                  petName: "豆豆",
                  species: "dog",
                  breed: "柴犬",
                  ageYears: "5",
                  weightKg: "9.6",
                  caseNo: suggestNextCaseNo(vetClinicCode, scopedPatients.length),
                })
              }
              className="shrink-0 rounded-lg bg-brand-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
            >
              帶入示範新病患
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">飼主姓名 *</label>
              <input
                required
                value={newPatientForm.ownerName}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, ownerName: e.target.value }))}
                placeholder="例如：林小姐"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">動物名稱 *</label>
              <input
                required
                value={newPatientForm.petName}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, petName: e.target.value }))}
                placeholder="例如：布丁"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">病例號</label>
              <input
                value={newPatientForm.caseNo}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, caseNo: e.target.value }))}
                placeholder="PR-7K3P-02"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">物種</label>
              <select
                value={newPatientForm.species}
                onChange={(e) =>
                  setNewPatientForm((prev) => ({ ...prev, species: e.target.value as "cat" | "dog" }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <option value="cat">貓</option>
                <option value="dog">犬</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">品種</label>
              <input
                value={newPatientForm.breed}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, breed: e.target.value }))}
                placeholder={newPatientForm.species === "cat" ? "米克斯貓" : "柴犬"}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">年齡（歲）</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={newPatientForm.ageYears}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, ageYears: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">體重（kg）</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={newPatientForm.weightKg}
                onChange={(e) => setNewPatientForm((prev) => ({ ...prev, weightKg: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={creatingPatient || !newPatientForm.ownerName.trim() || !newPatientForm.petName.trim()}
            className="w-full rounded-xl bg-slate-950 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition"
          >
            {creatingPatient ? "建立中..." : "建立病患並開啟病歷"}
          </button>
        </form>
      </Modal>

      {/* Modal 2: Emergency Handoff Code (Match Existing or Auto-Create New Patient) */}
      <Modal
        open={handoffModalOpen}
        onClose={() => setHandoffModalOpen(false)}
        title="急診交接碼接收（DJ1.*）"
        eyebrow="有病例自動帶入・無病例一鍵建檔"
        headerIcon={<QrCode className="h-4 w-4 text-rose-600" />}
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              value={djCodeInput}
              onChange={(e) => setDjCodeInput(e.target.value)}
              placeholder="貼上 DJ1. 開頭的急診交接碼..."
              className="min-w-[12rem] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDecodeOwnerDjCode}
              disabled={!djCodeInput.trim()}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              解讀
            </button>
            <button
              type="button"
              onClick={() => setQrScannerOpen(true)}
              className="rounded-xl bg-slate-950 px-3.5 py-2 font-semibold text-white hover:bg-slate-800 inline-flex items-center gap-1"
            >
              <QrCode className="h-3.5 w-3.5" />
              鏡頭掃描
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-rose-200 bg-rose-50/40 px-3 py-2">
            <span className="text-[11px] text-rose-900">Demo 展示：模擬掃入新病患紅燈急診碼</span>
            <button
              type="button"
              onClick={() => {
                const demoCode = encodeShare({
                  v: 1,
                  kind: "previsit",
                  at: new Date().toISOString(),
                  level: "red",
                  pet: {
                    name: "波波",
                    species: "貓",
                    sex: "male",
                    neutered: true,
                    ageYears: 6,
                    weightKg: 5.2,
                    breed: "英國短毛貓",
                  },
                  complaint: "突然張口呼吸、休息呼吸 52 次/分、牙齦偏淡",
                  otherNote: "30 分鐘前開始躲在床底喘氣，已出發前往急診",
                });
                applyHandoffCode(demoCode);
              }}
              className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 transition"
            >
              載入 Demo 急診碼
            </button>
          </div>

          {decodedDjShare && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-rose-950">
                    交接病患：{decodedDjShare.pet?.name || "急診毛孩"}（{decodedDjShare.pet?.species || "未填"}
                    {decodedDjShare.pet?.weightKg ? `・${decodedDjShare.pet.weightKg}kg` : ""}）
                  </p>
                  {decodedDjShare.complaint && (
                    <p className="text-slate-800 mt-1">{decodedDjShare.complaint}</p>
                  )}
                  {decodedDjShare.otherNote && (
                    <p className="text-brand-800 font-medium mt-1">補充：{decodedDjShare.otherNote}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDecodedDjShare(null)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {matchedHandoffPatient ? (
                <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                  <p className="font-semibold text-emerald-900">
                    已比對到既有病例：{matchedHandoffPatient.name}（飼主 {matchedHandoffPatient.ownerName || "未登記"}・{matchedHandoffPatient.caseNo || "未編病例號"}）
                  </p>
                  <button
                    type="button"
                    onClick={handleImportHandoffIntoExisting}
                    className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                  >
                    帶入既有病例並開啟病歷
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreatePatientFromHandoff} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    您的病患目錄尚無此病例，可直接建立新病歷並匯入急診摘要：
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={handoffOwnerInput}
                      onChange={(e) => setHandoffOwnerInput(e.target.value)}
                      placeholder="飼主姓名（選填，預設：急診飼主）"
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    />
                    <input
                      value={handoffCaseNoInput}
                      onChange={(e) => setHandoffCaseNoInput(e.target.value)}
                      placeholder="病例號"
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={importingHandoff}
                    className="w-full rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                  >
                    {importingHandoff ? "建檔中..." : "建立新病患並帶入急診交接"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal 3: Add Owner / Pet by Friend Code (Auto-Populates Pet Profile) */}
      <Modal
        open={friendModalOpen}
        onClose={() => setFriendModalOpen(false)}
        title="輸入毛孩好友碼加好友"
        eyebrow="自動帶入飼主與寵物資料"
        headerIcon={<Handshake className="h-4 w-4 text-brand-700" />}
      >
        <form onSubmit={handleVetAddPetFriend} className="space-y-3.5 text-xs">
          <p className="text-slate-600 leading-relaxed">
            輸入飼主提供的 <code className="font-mono font-semibold">PAW-XXXXXX</code> 好友碼，系統會自動帶入毛孩與飼主基本資料並加入您的專屬病患目錄。
          </p>
          <div className="flex gap-2">
            <input
              value={petFriendCodeInput}
              onChange={(e) => {
                setPetFriendCodeInput(e.target.value.toUpperCase());
                setFriendCodeError(null);
              }}
              placeholder="例如 PAW-MCH112"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono uppercase focus:bg-white focus:border-brand-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={addingFriend || !petFriendCodeInput.trim()}
              className="rounded-xl bg-slate-950 px-4 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40 shrink-0"
            >
              {addingFriend ? "查詢中..." : "加入並帶入"}
            </button>
          </div>
          {friendCodeError && (
            <p className="text-[11px] font-medium text-rose-700">{friendCodeError}</p>
          )}
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <p className="text-[11px] font-semibold text-slate-600">Demo 好友碼快速帶入（點擊自動填入）：</p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { code: "PAW-MCH112", label: "麻糬（陳先生）" },
                { code: "PAW-ODI608", label: "歐弟（林小姐）" },
                { code: "PAW-PUD301", label: "布丁（林小姐）" },
              ].map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    setPetFriendCodeInput(item.code);
                    setFriendCodeError(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-brand-600 hover:text-brand-800 transition"
                >
                  <span className="font-mono font-semibold text-brand-800 mr-1">{item.code}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={qrScannerOpen}
        onClose={() => setQrScannerOpen(false)}
        title="掃描急診交接 QR"
        eyebrow="鏡頭掃描或相簿匯入"
        headerIcon={<QrCode className="h-4 w-4 text-brand-700" />}
      >
        {qrScannerOpen && (
          <QrHandoffScanner
            onScan={(text) => {
              setQrScannerOpen(false);
              applyHandoffCode(text);
            }}
          />
        )}
      </Modal>

      <DisclaimerBanner compact label="獸醫師端實證與醫病協作平台" />

      {/* Portable Cross-Phone Sync Packet Modal (PAWSYNC1.*) */}
      <Modal
        open={Boolean(latestSyncPacketCode)}
        onClose={() => {
          setLatestSyncPacketCode(null);
          setLatestImagingPackage(null);
        }}
        title="已送進雲端收件匣！"
        eyebrow="In-App Cloud Sync"
      >
        {latestSyncPacketCode && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-950 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600" />
                {latestSyncTitle}
              </p>
              <p className="text-[11px] text-emerald-800">
                已透過程式內建雲端同步送達飼主端「病歷／醫病收件匣」。若飼主在現場，也可直接掃描下方 QR 或複製同步碼。
              </p>
            </div>

            <div className="flex flex-col items-center justify-center gap-2 py-1">
              <QrMark
                text={buildVetSyncShareUrl(latestSyncPacketCode)}
                sizeClass="h-40 w-40"
                label="現場掃描同步 QR"
              />
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
              <span className="flex-1 truncate font-mono text-[11px] text-slate-700 px-1">
                {latestSyncPacketCode}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(latestSyncPacketCode);
                  setCopiedSyncCode(true);
                  setTimeout(() => setCopiedSyncCode(false), 2000);
                }}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 shrink-0 inline-flex items-center gap-1"
              >
                {copiedSyncCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSyncCode ? "已複製" : "複製同步碼"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
