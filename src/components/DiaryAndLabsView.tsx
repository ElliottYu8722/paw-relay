"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BellRing,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  Copy,
  Edit3,
  FileText,
  FolderOpen,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  ScanText,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Table2,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BloodRangeTrendChart,
  IdexxBloodReportTable,
} from "@/components/BloodRangeChartAndTable";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { ImagingReportsView } from "@/components/ImagingReportsView";
import { Modal, PhotoLightbox } from "@/components/Modal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { BcsScoreArt, StoolScoreArt } from "@/components/ScoreArt";
import { StoredImage } from "@/components/StoredImage";
import { VoiceButton } from "@/components/VoiceButton";
import { bcsIdeal, bcsLines } from "@/lib/bcs";
import { saveImageToDb } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import {
  extractPdfLabReport,
  getLabSpecForSpecies,
  LAB_PANEL_CATEGORIES,
  LabPanelCategory,
  readFileAsDataUrl,
  runOfflineLabOcr,
  SPECIES_LAB_PANEL,
  type SuspectDecimalHint,
} from "@/lib/labOcr";
import {
  DEFECATION_STATUS_OPTIONS,
  extractEditableElimination,
  FECAL_SCORE_META,
  fecalScoreToStatus,
  resolveDefecation,
  resolveUrination,
  URINATION_STATUS_OPTIONS,
} from "@/lib/petUtils";
import { getLocalToday, useAppStore } from "@/lib/store";
import {
  BloodMetricValue,
  BloodTestReport,
  ClinicVisit,
  DefecationStatus,
  DiaryEntry,
  SoapHandover,
  UrinationStatus,
} from "@/types/pet";

type SubTab = "diary" | "blood" | "imaging" | "visits";

const DIARY_TAG_OPTIONS = [
  "居家觀察",
  "排便Fecal追蹤",
  "排尿量追蹤",
  "眼科追蹤",
  "術後照護",
  "慢性病追蹤",
  "用藥反應",
];

export function DiaryAndLabsView({ mode = "all" }: { mode?: "all" | "diary" | "blood" | "visits" | "records" }) {
  const {
    activePet,
    diaries,
    handovers,
    bloodTests,
    visits,
    unreadImagingCount,
    markOwnerBloodRead,
    markOwnerVisitsRead,
    addDiaryEntry,
    updateDiaryEntry,
    deleteDiaryEntry,
    addBloodTest,
    updateBloodTest,
    deleteBloodTest,
    addClinicVisit,
    toggleVisitAuth,
    showToast,
  } = useAppStore();

  const [subTab, setSubTab] = useState<SubTab>(
    mode === "visits" ? "visits" : mode === "records" || mode === "blood" ? "blood" : "diary"
  );
  const effectiveSubTab: SubTab =
    mode === "diary"
      ? "diary"
      : mode === "blood"
      ? "blood"
      : mode === "visits"
      ? "visits"
      : mode === "records" && (subTab === "diary" || subTab === "imaging")
      ? "blood"
      : subTab;
  const [activeTagFilter, setActiveTagFilter] = useState<string>("全部");
  const [selectedDiaryId, setSelectedDiaryId] = useState<string | null>(null);
  const [showDailyTrends, setShowDailyTrends] = useState(false);
  const diaryNoteRef = useRef<HTMLTextAreaElement | null>(null);

  // Add / Edit Diary State (with Fecal Score 1–7, Urine CC optional, Weight & BCS 1–9)
  const [showDiaryForm, setShowDiaryForm] = useState(false);
  const [editingDiaryId, setEditingDiaryId] = useState<string | null>(null);
  const [diaryForm, setDiaryForm] = useState({
    mood: "良好" as DiaryEntry["mood"],
    appetite: "正常" as DiaryEntry["appetite"],
    waterIntake: "正常" as DiaryEntry["waterIntake"],
    urinationStatus: "正常" as UrinationStatus,
    urinationVolumeMl: "",
    urinationNote: "",
    fecalScore: 2 as number | undefined,
    defecationStatus: "正常成型" as DefecationStatus,
    defecationNote: "",
    weightKg: "",
    bcsScore: undefined as number | undefined,
    summary: "",
    tags: ["居家觀察"] as string[],
    photoRef: undefined as string | undefined,
    photoCaption: "",
  });

  // Modals
  const [viewingHandover, setViewingHandover] = useState<SoapHandover | null>(null);
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);
  const [sharingVisit, setSharingVisit] = useState<ClinicVisit | null>(null);
  const [copiedVisit, setCopiedVisit] = useState(false);

  // Blood Test State: Two distinct Owner entry flows (1. Photo/PDF OCR, 2. Manual IDEXX Grid where blank fields auto-ignore!)
  const [bloodViewMode, setBloodViewMode] = useState<"table" | "trend">("table");
  const [selectedMetricCode, setSelectedMetricCode] = useState<string>("");
  const [selectedReportId, setSelectedReportId] = useState<string>("");
  const [labEntryMode, setLabEntryMode] = useState<"none" | "ocr" | "manual">("none");
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [labDate, setLabDate] = useState(getLocalToday());
  const [labName, setLabName] = useState("IDEXX 院內生化／血球檢驗");
  const [labPhotoRef, setLabPhotoRef] = useState<string | undefined>(undefined);
  const [activeLabCatFilter, setActiveLabCatFilter] = useState<LabPanelCategory | "全部" | "已填寫">("全部");
  // Keyed by IDEXX analyte code -> value string (blank = automatically ignored on save!)
  const [manualGridValues, setManualGridValues] = useState<Record<string, string>>({});
  const [manualCustomRefs, setManualCustomRefs] = useState<
    Record<string, { refLow: string; refHigh: string; unit: string }>
  >({});
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrRawText, setOcrRawText] = useState<string | null>(null);
  const [ocrEngineLabel, setOcrEngineLabel] = useState<string | null>(null);
  const [ocrSuspectDecimals, setOcrSuspectDecimals] = useState<Record<string, SuspectDecimalHint>>({});
  const ocrInputRef = useRef<HTMLInputElement | null>(null);

  // Visit Form State
  const [visitSearch, setVisitSearch] = useState("");
  const [showNewVisit, setShowNewVisit] = useState(false);
  const [newVisitForm, setNewVisitForm] = useState({
    date: getLocalToday(),
    clinicName: "",
    vetName: "",
    chiefComplaint: "",
    clinicalNotes: "",
    careInstructions: "",
    nextFollowUpDate: "",
  });

  const unreadBloodCount = useMemo(
    () =>
      activePet
        ? bloodTests.filter((b) => b.petId === activePet.id && b.unreadByOwner).length
        : 0,
    [bloodTests, activePet]
  );

  const unreadVisitCount = useMemo(
    () =>
      activePet
        ? visits.filter((v) => v.petId === activePet.id && v.unreadByOwner).length
        : 0,
    [visits, activePet]
  );

  useEffect(() => {
    if (effectiveSubTab === "blood" && unreadBloodCount > 0) {
      const id = setTimeout(() => markOwnerBloodRead(), 1200);
      return () => clearTimeout(id);
    }
    if (effectiveSubTab === "visits" && unreadVisitCount > 0) {
      const id = setTimeout(() => markOwnerVisitsRead(), 1200);
      return () => clearTimeout(id);
    }
  }, [effectiveSubTab, unreadBloodCount, unreadVisitCount, markOwnerBloodRead, markOwnerVisitsRead]);

  const petDiaries = useMemo(
    () => (activePet ? diaries.filter((d) => d.petId === activePet.id) : []),
    [diaries, activePet]
  );

  const diaryTrendSeries = useMemo(() => {
    return petDiaries
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date.slice(5),
        fecalScore: d.fecalScore ?? null,
        urineMl: d.urinationVolumeMl ?? null,
        weightKg: d.weightKg ?? null,
      }));
  }, [petDiaries]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    petDiaries.forEach((d) => d.tags.forEach((t) => set.add(t)));
    return ["全部", ...Array.from(set)];
  }, [petDiaries]);

  const filteredDiaries = useMemo(() => {
    if (activeTagFilter === "全部") return petDiaries;
    return petDiaries.filter((d) => d.tags.includes(activeTagFilter));
  }, [petDiaries, activeTagFilter]);

  const currentDiary =
    filteredDiaries.find((d) => d.id === selectedDiaryId) || filteredDiaries[0];

  const petReports = useMemo(
    () =>
      activePet
        ? bloodTests
            .filter((b) => b.petId === activePet.id)
            .sort((a, b) => a.date.localeCompare(b.date))
        : [],
    [bloodTests, activePet]
  );

  const activeReport: BloodTestReport | undefined =
    petReports.find((r) => r.id === selectedReportId) || petReports[petReports.length - 1];

  const availableMetricCodes = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; unit: string; refLow: number; refHigh: number }
    >();
    petReports.forEach((r) => {
      r.metrics.forEach((m) => {
        map.set(m.code, {
          code: m.code,
          name: m.name,
          unit: m.unit,
          refLow: m.refLow,
          refHigh: m.refHigh,
        });
      });
    });
    return Array.from(map.values());
  }, [petReports]);

  const activeMetric =
    availableMetricCodes.find((m) => m.code === selectedMetricCode) ||
    availableMetricCodes[0];

  const { chartData, unitMismatchWarning } = useMemo(() => {
    if (!activeMetric) return { chartData: [], unitMismatchWarning: false };
    const unitsSeen = new Set<string>();
    const pts: { date: string; fullDate: string; value: number; unit: string }[] = [];
    petReports.forEach((r) => {
      const hit = r.metrics.find((m) => m.code === activeMetric.code);
      if (hit) {
        unitsSeen.add(hit.unit.trim());
        pts.push({
          date: r.date.slice(5),
          fullDate: r.date,
          value: hit.value,
          unit: hit.unit,
        });
      }
    });
    return {
      chartData: pts,
      unitMismatchWarning: unitsSeen.size > 1,
    };
  }, [petReports, activeMetric]);

  const discussItems = useMemo(() => {
    const latest = petReports[petReports.length - 1];
    if (!latest) return [];
    return latest.metrics.filter((m) => m.value > m.refHigh || m.value < m.refLow);
  }, [petReports]);

  const petVisits = useMemo(
    () =>
      activePet
        ? visits
            .filter((v) => v.petId === activePet.id)
            .filter((v) =>
              visitSearch.trim()
                ? `${v.clinicName} ${v.chiefComplaint} ${v.clinicalNotes} ${v.postVisitSummary || ""}`
                    .toLowerCase()
                    .includes(visitSearch.toLowerCase())
                : true
            )
        : [],
    [visits, activePet, visitSearch]
  );

  if (!activePet) {
    return <NoPetOnboarding contextTitle="健康日記、IDEXX 血檢與就診紀錄" />;
  }

  // === DIARY HANDLERS ===
  const openCreateDiary = () => {
    setEditingDiaryId(null);
    setDiaryForm({
      mood: "良好",
      appetite: "正常",
      waterIntake: "正常",
      urinationStatus: "正常",
      urinationVolumeMl: "",
      urinationNote: "",
      fecalScore: 2,
      defecationStatus: "正常成型",
      defecationNote: "",
      weightKg: "",
      bcsScore: activePet.bcsScore,
      summary: "",
      tags: ["居家觀察"],
      photoRef: undefined,
      photoCaption: "",
    });
    setShowDiaryForm(true);
  };

  const openEditDiary = (d: DiaryEntry) => {
    setEditingDiaryId(d.id);
    const elim = extractEditableElimination(d);
    setDiaryForm({
      mood: d.mood,
      appetite: d.appetite,
      waterIntake: d.waterIntake,
      urinationStatus: elim.urinationStatus,
      urinationVolumeMl: elim.urinationVolumeMl,
      urinationNote: elim.urinationNote,
      fecalScore: elim.fecalScore,
      defecationStatus: elim.defecationStatus,
      defecationNote: elim.defecationNote,
      weightKg: d.weightKg !== undefined ? String(d.weightKg) : "",
      bcsScore: d.bcsScore,
      summary: d.summary,
      tags: d.tags,
      photoRef: d.photoRef,
      photoCaption: d.photoCaption || "",
    });
    setShowDiaryForm(true);
  };

  const handleDiaryPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      const photoRef = await saveImageToDb(dataUrl);
      setDiaryForm((prev) => ({
        ...prev,
        photoRef,
        photoCaption: prev.photoCaption || file.name,
      }));
    } catch {
      showToast("圖片讀取失敗", "請改選 JPG 或 PNG。", "amber");
    }
  };

  const handleSaveDiary = () => {
    const parsedUrineMl =
      diaryForm.urinationVolumeMl.trim() !== "" &&
      !Number.isNaN(Number(diaryForm.urinationVolumeMl))
        ? Number(diaryForm.urinationVolumeMl)
        : undefined;
    const parsedWeight =
      diaryForm.weightKg.trim() !== "" && !Number.isNaN(Number(diaryForm.weightKg))
        ? Number(diaryForm.weightKg)
        : undefined;

    const payload = {
      mood: diaryForm.mood,
      appetite: diaryForm.appetite,
      waterIntake: diaryForm.waterIntake,
      urinationStatus: diaryForm.urinationStatus,
      urinationVolumeMl: parsedUrineMl,
      urinationNote: diaryForm.urinationNote.trim() || undefined,
      fecalScore: diaryForm.fecalScore,
      defecationStatus: diaryForm.defecationStatus,
      defecationNote: diaryForm.defecationNote.trim() || undefined,
      weightKg: parsedWeight,
      bcsScore: diaryForm.bcsScore,
      elimination: undefined,
      summary: diaryForm.summary.trim(),
      tags: diaryForm.tags.length ? diaryForm.tags : ["居家觀察"],
      photoRef: diaryForm.photoRef,
      photoCaption: diaryForm.photoRef ? diaryForm.photoCaption || "居家追蹤照片" : undefined,
    };
    if (editingDiaryId) {
      updateDiaryEntry(editingDiaryId, payload);
    } else {
      addDiaryEntry({
        petId: activePet.id,
        date: getLocalToday(),
        ...payload,
      });
    }
    setShowDiaryForm(false);
    setEditingDiaryId(null);
  };

  // === OWNER BLOOD TEST FLOWS (1. Photo/PDF OCR, 2. Manual IDEXX Input ignoring empty fields!) ===
  const initIdexxGrid = (existingMetrics?: BloodMetricValue[]) => {
    const vals: Record<string, string> = {};
    const refs: Record<string, { refLow: string; refHigh: string; unit: string }> = {};
    for (const spec of SPECIES_LAB_PANEL) {
      const s = getLabSpecForSpecies(spec.code, activePet.species);
      refs[spec.code] = {
        refLow: String(s.refLow),
        refHigh: String(s.refHigh),
        unit: s.unit,
      };
    }
    if (existingMetrics) {
      for (const m of existingMetrics) {
        vals[m.code] = String(m.value);
        refs[m.code] = {
          refLow: String(m.refLow),
          refHigh: String(m.refHigh),
          unit: m.unit,
        };
      }
    }
    setManualGridValues(vals);
    setManualCustomRefs(refs);
  };

  const openOwnerOcrEntry = () => {
    setEditingReportId(null);
    initIdexxGrid();
    setLabDate(getLocalToday());
    setLabName("IDEXX 檢驗報告（OCR 辨識）");
    setLabPhotoRef(undefined);
    setOcrRawText(null);
    setOcrEngineLabel(null);
    setOcrSuspectDecimals({});
    setActiveLabCatFilter("全部");
    setLabEntryMode("ocr");
    setTimeout(() => ocrInputRef.current?.click(), 80);
  };

  const openOwnerManualEntry = () => {
    setEditingReportId(null);
    initIdexxGrid();
    setLabDate(getLocalToday());
    setLabName("IDEXX 血檢手動登錄");
    setLabPhotoRef(undefined);
    setOcrRawText(null);
    setOcrEngineLabel(null);
    setOcrSuspectDecimals({});
    setActiveLabCatFilter("全部");
    setLabEntryMode("manual");
  };

  const openEditLabForm = (rep: BloodTestReport) => {
    setEditingReportId(rep.id);
    initIdexxGrid(rep.metrics);
    setLabDate(rep.date);
    setLabName(rep.labName);
    setLabPhotoRef(rep.photoRef);
    setOcrRawText(null);
    setOcrEngineLabel(null);
    setActiveLabCatFilter("已填寫");
    setLabEntryMode("manual");
  };

  const handleOwnerFileOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setOcrRunning(true);
    setOcrProgress(0);
    setOcrEngineLabel(null);
    setOcrSuspectDecimals({});
    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      const ocrRes = isPdf
        ? await extractPdfLabReport(file, activePet.species, (_stage, pct) =>
            setOcrProgress(pct)
          )
        : await (async () => {
            // Run OCR on full-resolution original file so tall screenshots never lose decimal dots!
            const fullOriginalUrl = await readFileAsDataUrl(file);
            const archiveThumb = await compressImageFile(file, 1600, 0.85);
            const photoRef = await saveImageToDb(archiveThumb);
            setLabPhotoRef(photoRef);
            return runOfflineLabOcr(fullOriginalUrl, activePet.species, setOcrProgress);
          })();

      if (isPdf && ocrRes.pagePreviewDataUrl) {
        const photoRef = await saveImageToDb(ocrRes.pagePreviewDataUrl);
        setLabPhotoRef(photoRef);
      }
      setOcrRawText(ocrRes.rawText);

      const engineText =
        ocrRes.engine === "gemini_vision"
          ? "Gemini AI 視覺辨識"
          : ocrRes.engine === "pdf_digital"
          ? "PDF 數位表格直接擷取"
          : "離線影像增強 OCR（已自動去格線）";
      setOcrEngineLabel(engineText);

      if (ocrRes.detectedDate) setLabDate(ocrRes.detectedDate);
      if (ocrRes.detectedLabName) setLabName(ocrRes.detectedLabName);
      setOcrSuspectDecimals(ocrRes.suspectDecimals || {});

      if (ocrRes.detectedMetrics.length > 0) {
        setManualGridValues((prev) => {
          const next = { ...prev };
          for (const hit of ocrRes.detectedMetrics) {
            next[hit.code] = String(hit.value);
          }
          return next;
        });
        setManualCustomRefs((prev) => {
          const next = { ...prev };
          for (const hit of ocrRes.detectedMetrics) {
            next[hit.code] = {
              refLow: String(hit.refLow),
              refHigh: String(hit.refHigh),
              unit: hit.unit,
            };
          }
          return next;
        });
        setActiveLabCatFilter("已填寫");
        const suspectCount = Object.keys(ocrRes.suspectDecimals || {}).length;
        showToast(
          `已辨識 ${ocrRes.detectedMetrics.length} 項數值`,
          suspectCount > 0
            ? `使用「${engineText}」，其中 ${suspectCount} 項疑漏小數點已標橘色提示，可一鍵修正。`
            : `使用「${engineText}」，已自動篩選已填項目方便快速核對。`,
          suspectCount > 0 ? "amber" : "teal"
        );
      } else {
        showToast(
          "已保留報告影像",
          "未辨識出標準數值，請確認圖片清晰度，或直接於表格手動補填。",
          "amber"
        );
      }
    } catch {
      showToast("報告讀取異常", "請直接在表格填數值。", "amber");
    } finally {
      setOcrRunning(false);
    }
  };

  const filledCount = useMemo(
    () =>
      Object.values(manualGridValues).filter(
        (v) => v !== undefined && v.trim() !== "" && !Number.isNaN(Number(v))
      ).length,
    [manualGridValues]
  );

  const handleSaveOwnerLab = () => {
    // Automatically ignore any blank / unentered analytes!
    const validMetrics: BloodMetricValue[] = [];
    for (const spec of SPECIES_LAB_PANEL) {
      const rawVal = manualGridValues[spec.code];
      if (!rawVal || rawVal.trim() === "" || Number.isNaN(Number(rawVal))) {
        continue; // Auto-ignore unentered items!
      }
      const refInfo =
        manualCustomRefs[spec.code] || {
          refLow: String(getLabSpecForSpecies(spec.code, activePet.species).refLow),
          refHigh: String(getLabSpecForSpecies(spec.code, activePet.species).refHigh),
          unit: spec.unit,
        };
      validMetrics.push({
        code: spec.code,
        name: spec.name,
        category: spec.category,
        value: Number(rawVal),
        unit: refInfo.unit || spec.unit,
        refLow: Number(refInfo.refLow) || 0,
        refHigh: Number(refInfo.refHigh) || 0,
      });
    }

    if (validMetrics.length === 0) {
      showToast("請至少填一項", "空白項目會自動略過。", "amber");
      return;
    }

    if (editingReportId) {
      updateBloodTest(editingReportId, {
        date: labDate,
        labName: labName.trim() || "IDEXX 血檢報告",
        referenceStandard: "IDEXX",
        photoRef: labPhotoRef,
        metrics: validMetrics,
      });
    } else {
      addBloodTest({
        petId: activePet.id,
        date: labDate,
        labName: labName.trim() || "IDEXX 血檢報告",
        sourceType: labEntryMode === "ocr" || labPhotoRef ? "拍照OCR" : "手動建檔",
        verifiedBy: `飼主建檔（共記錄 ${validMetrics.length} 項，未填項目已自動忽略）`,
        referenceStandard: "IDEXX",
        photoRef: labPhotoRef,
        metrics: validMetrics,
      });
    }
    setSelectedMetricCode(validMetrics[0].code);
    setLabEntryMode("none");
    setEditingReportId(null);
  };

  // === VISIT HANDLERS ===
  const handleSaveNewVisit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVisitForm.clinicName.trim() || !newVisitForm.chiefComplaint.trim()) return;
    addClinicVisit({
      petId: activePet.id,
      date: newVisitForm.date,
      clinicName: newVisitForm.clinicName.trim(),
      vetName: newVisitForm.vetName.trim() || "看診獸醫師",
      chiefComplaint: newVisitForm.chiefComplaint.trim(),
      clinicalNotes: newVisitForm.clinicalNotes.trim() || "無額外備註",
      careInstructions: newVisitForm.careInstructions.trim() || "依原院所醫囑照護",
      nextFollowUpDate: newVisitForm.nextFollowUpDate || undefined,
      attachments: [],
      authorizedForEmergency: true,
    });
    setNewVisitForm({
      date: getLocalToday(),
      clinicName: "",
      vetName: "",
      chiefComplaint: "",
      clinicalNotes: "",
      careInstructions: "",
      nextFollowUpDate: "",
    });
    setShowNewVisit(false);
  };

  const handleCopyVisitShare = async (v: ClinicVisit) => {
    const text = [
      `【PawRelay 授權就診與診後摘要（供獸醫師／家人參考）】`,
      `毛孩：${activePet.name}（${activePet.breed || "米克斯"}／${activePet.ageYears}歲／${activePet.weightKg}kg）`,
      `就診日期：${v.date}`,
      `看診院所：${v.clinicName}（${v.vetName}）`,
      `主訴：${v.chiefComplaint}`,
      v.postVisitSummary ? `診後白話摘要：\n${v.postVisitSummary}` : "",
      `院所備註：${v.clinicalNotes}`,
      `照護指示：${v.careInstructions}`,
      v.nextFollowUpDate ? `建議回診日：${v.nextFollowUpDate}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVisit(true);
      setTimeout(() => setCopiedVisit(false), 2000);
    } catch {
      // ignore
    }
  };

  const linkedHandover = currentDiary?.linkedHandoverId
    ? handovers.find((h) => h.id === currentDiary.linkedHandoverId)
    : null;

  const visiblePanelSpecs = useMemo(() => {
    if (activeLabCatFilter === "已填寫") {
      return SPECIES_LAB_PANEL.filter((s) => {
        const v = manualGridValues[s.code];
        return v !== undefined && v.trim() !== "" && !Number.isNaN(Number(v));
      });
    }
    return activeLabCatFilter === "全部"
      ? SPECIES_LAB_PANEL
      : SPECIES_LAB_PANEL.filter((s) => s.category === activeLabCatFilter);
  }, [activeLabCatFilter, manualGridValues]);

  const visibleSubTabs =
    mode === "diary" || mode === "blood" || mode === "visits"
      ? []
      : mode === "records"
      ? [
          { id: "blood" as const, label: "IDEXX 血檢", badge: unreadBloodCount, icon: Activity },
          { id: "visits" as const, label: "就診＆診後摘要", badge: unreadVisitCount, icon: ClipboardList },
        ]
      : [
          { id: "diary" as const, label: "健康日記", badge: 0, icon: Calendar },
          { id: "blood" as const, label: "IDEXX 血檢", badge: unreadBloodCount, icon: Activity },
          { id: "imaging" as const, label: "影像報告", badge: unreadImagingCount, icon: FolderOpen },
          { id: "visits" as const, label: "就診＆診後摘要", badge: unreadVisitCount, icon: ClipboardList },
        ];

  return (
    <div className="space-y-5 animate-fade">
      {/* Sub Tabs with Unread Badges from Vet */}
      {visibleSubTabs.length > 0 && (
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1">
          {visibleSubTabs.map((item) => {
            const Icon = item.icon;
            const active = effectiveSubTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSubTab(item.id)}
                className={`relative flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active ? "bg-white text-slate-950 shadow-hairline" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* === TAB 1: HEALTH DIARY (with Fecal Score 1–7, Urine CC optional, Weight & BCS 1–9) === */}
      {effectiveSubTab === "diary" && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 shadow-hairline space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="text-base font-semibold text-slate-950">
                  {activePet.name}・健康日記
                  <span className="ml-2 text-xs font-normal text-slate-400 tabular-nums">
                    共 {petDiaries.length} 則
                  </span>
                </h3>
                {discussItems.length > 0 && (
                  <p className="text-[11px] text-rose-700 mt-0.5">
                    最近血檢異常（建議回診討論）：{discussItems.map((m) => `${m.name} ${m.value}`).join("、")}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {petDiaries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowDailyTrends((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                  >
                    <TrendingUp className="h-3.5 w-3.5 text-brand-700" />
                    {showDailyTrends ? "收合趨勢" : "趨勢圖"}
                  </button>
                )}
                <button
                  onClick={openCreateDiary}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增觀察
                </button>
              </div>
            </div>
          </section>

          {/* Collapsible Fecal Score / Urine CC / Weight Trend Chart */}
          {showDailyTrends && diaryTrendSeries.length > 0 && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-4 animate-fade">
              <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-brand-700" />
                居家 Fecal Score（1–7 分）與單次／單日尿量（cc）變化趨勢
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-3.5">
                  <p className="text-xs font-semibold text-slate-800 mb-2">
                    糞便評分 Fecal Score（理想為 2–3 分）
                  </p>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={diaryTrendSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                        <YAxis domain={[1, 7]} ticks={[1, 2, 3, 4, 5, 6, 7]} tick={{ fontSize: 11, fill: "#64748B" }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="fecalScore"
                          name="Fecal Score"
                          connectNulls
                          stroke="#0F766E"
                          strokeWidth={2.5}
                          dot={{ r: 4 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-3.5">
                  <p className="text-xs font-semibold text-slate-800 mb-2">
                    記錄尿量（mL / cc）與體重（kg）
                  </p>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={diaryTrendSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="urineMl"
                          name="尿量 (cc/mL)"
                          connectNulls
                          stroke="#2563EB"
                          strokeWidth={2.5}
                          dot={{ r: 4 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="weightKg"
                          name="體重 (kg)"
                          connectNulls
                          stroke="#7C3AED"
                          strokeWidth={2}
                          dot={{ r: 3.5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Add / Edit Diary Form */}
          {showDiaryForm && (
            <section className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-4 animate-fade">
              <h4 className="text-sm font-semibold text-slate-950">
                {editingDiaryId ? "編輯健康日記" : "新增今日觀察（含 Fecal Score 與選填尿量 cc 數）"}
              </h4>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">精神</label>
                  <select
                    value={diaryForm.mood}
                    onChange={(e) =>
                      setDiaryForm({ ...diaryForm, mood: e.target.value as DiaryEntry["mood"] })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="良好">良好</option>
                    <option value="偏低">偏低</option>
                    <option value="焦躁">焦躁</option>
                    <option value="虛弱">虛弱</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">食慾</label>
                  <select
                    value={diaryForm.appetite}
                    onChange={(e) =>
                      setDiaryForm({ ...diaryForm, appetite: e.target.value as DiaryEntry["appetite"] })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="正常">正常</option>
                    <option value="減少">減少</option>
                    <option value="拒食">拒食</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">飲水</label>
                  <select
                    value={diaryForm.waterIntake}
                    onChange={(e) =>
                      setDiaryForm({
                        ...diaryForm,
                        waterIntake: e.target.value as DiaryEntry["waterIntake"],
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="正常">正常</option>
                    <option value="增加">增加</option>
                    <option value="減少">減少</option>
                  </select>
                </div>
              </div>

              {/* Urination Observation + Optional CC / mL Volume */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900">
                    1. 排尿觀察 ＆ 尿量 CC 數（選填）
                  </label>
                  <span className="text-[11px] text-slate-500">
                    有量杯、尿布秤重或導尿量測時可選填 cc / mL
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">排尿狀態</label>
                    <select
                      value={diaryForm.urinationStatus}
                      onChange={(e) =>
                        setDiaryForm({
                          ...diaryForm,
                          urinationStatus: e.target.value as UrinationStatus,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 font-medium text-slate-800 focus:border-brand-700 focus:outline-none"
                    >
                      {URINATION_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      尿量（cc / mL，選填）
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={diaryForm.urinationVolumeMl}
                        onChange={(e) =>
                          setDiaryForm({ ...diaryForm, urinationVolumeMl: e.target.value })
                        }
                        placeholder="例：45（未量測可留空）"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 pr-14 tabular-nums focus:border-brand-700 focus:outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                        cc / mL
                      </span>
                    </div>
                  </div>
                </div>
                <input
                  value={diaryForm.urinationNote}
                  onChange={(e) => setDiaryForm({ ...diaryForm, urinationNote: e.target.value })}
                  placeholder="排尿補充說明（選填，例：砂盆尿塊直徑約 5cm、尿色偏深黃）"
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:border-brand-700 focus:outline-none"
                />
              </div>

              {/* Defecation Observation + Visual Purina 1–7 Fecal Score */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900">
                    2. 大便觀察 ＆ Purina 1–7 分糞便評分（Fecal Score）
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDiaryForm((prev) => ({
                        ...prev,
                        fecalScore: undefined,
                        defecationStatus: "便秘・未排便",
                      }))
                    }
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      diaryForm.fecalScore === undefined
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    今日尚未排便
                  </button>
                </div>

                {/* 1-7 Visual Fecal Score Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {FECAL_SCORE_META.map((item) => {
                    const selected = diaryForm.fecalScore === item.score;
                    return (
                      <button
                        key={item.score}
                        type="button"
                        onClick={() =>
                          setDiaryForm((prev) => ({
                            ...prev,
                            fecalScore: item.score,
                            defecationStatus:
                              prev.defecationStatus === "血便・黑便"
                                ? "血便・黑便"
                                : fecalScoreToStatus(item.score),
                          }))
                        }
                        className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                          selected
                            ? "border-brand-700 bg-brand-50/80 ring-1 ring-brand-700"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <StoolScoreArt score={item.score} className="h-11 w-11" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-slate-900 text-[11px] truncate">
                              {item.shortLabel}
                            </span>
                            {selected && <Check className="h-3.5 w-3.5 text-brand-700 shrink-0" />}
                          </div>
                          <p className="text-[10px] text-slate-500 line-clamp-2 leading-snug mt-0.5">
                            {item.clinicalText}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      排便性質分類（選 Fecal Score 會自動連動，若有血便／黑便可手動切換）
                    </label>
                    <select
                      value={diaryForm.defecationStatus}
                      onChange={(e) =>
                        setDiaryForm({
                          ...diaryForm,
                          defecationStatus: e.target.value as DefecationStatus,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 font-medium text-slate-800 focus:border-brand-700 focus:outline-none"
                    >
                      {DEFECATION_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">排便補充說明（選填）</label>
                    <input
                      value={diaryForm.defecationNote}
                      onChange={(e) => setDiaryForm({ ...diaryForm, defecationNote: e.target.value })}
                      placeholder="例：末端帶少量果凍狀黏液、顏色偏深褐"
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:border-brand-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Optional Weight & WSAVA 1-9 BCS */}
              <details className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-800">
                  選填：當日體重（kg）與 WSAVA 1–9 分體態評分（BCS 圖示對照）
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="max-w-xs">
                    <label className="block text-[11px] text-slate-500 mb-1">今日量測體重（kg，選填）</label>
                    <input
                      type="number"
                      step="0.05"
                      value={diaryForm.weightKg}
                      onChange={(e) => setDiaryForm({ ...diaryForm, weightKg: e.target.value })}
                      placeholder={`目前建檔 ${activePet.weightKg} kg`}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  {(activePet.species === "cat" || activePet.species === "dog") && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {bcsLines(activePet.species).map((desc, idx) => {
                        const sc = idx + 1;
                        const active = diaryForm.bcsScore === sc;
                        const ideal = bcsIdeal(activePet.species as "cat" | "dog", sc);
                        return (
                          <button
                            key={sc}
                            type="button"
                            onClick={() =>
                              setDiaryForm((prev) => ({
                                ...prev,
                                bcsScore: prev.bcsScore === sc ? undefined : sc,
                              }))
                            }
                            className={`flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                              active
                                ? "border-brand-700 bg-brand-50 ring-1 ring-brand-700"
                                : "border-slate-200 bg-white hover:border-slate-300"
                            }`}
                          >
                            <BcsScoreArt species={activePet.species} score={sc} className="h-10 w-14" />
                            <div className="min-w-0">
                              <div className="font-semibold text-[11px] text-slate-900">
                                BCS {sc}/9 {ideal ? "（理想）" : ""}
                              </div>
                              <p className="text-[10px] text-slate-500 line-clamp-2">{desc}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </details>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">具體觀察摘要（支援語音輸入）</label>
                  <VoiceButton
                    compact
                    inputRef={diaryNoteRef}
                    onText={(txt) =>
                      setDiaryForm((prev) => ({
                        ...prev,
                        summary: prev.summary.trim() ? `${prev.summary.trim()} ${txt}` : txt,
                      }))
                    }
                  />
                </div>
                <textarea
                  ref={diaryNoteRef}
                  value={diaryForm.summary}
                  onChange={(e) => setDiaryForm({ ...diaryForm, summary: e.target.value })}
                  rows={2}
                  placeholder="輸入今天觀察到的具體變化（選填）..."
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-xs bg-slate-50 focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">追蹤分類標籤</p>
                <div className="flex flex-wrap gap-1.5">
                  {DIARY_TAG_OPTIONS.map((tag) => {
                    const selected = diaryForm.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setDiaryForm((prev) => ({
                            ...prev,
                            tags: selected
                              ? prev.tags.filter((t) => t !== tag)
                              : [...prev.tags, tag],
                          }))
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border transition ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition">
                  <Camera className="h-4 w-4 text-slate-500" />
                  <span>{diaryForm.photoRef ? "更換追蹤照片" : "上傳便便／患部／外觀追蹤照"}</span>
                  <input type="file" accept="image/*" onChange={handleDiaryPhotoChange} className="hidden" />
                </label>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setShowDiaryForm(false);
                      setEditingDiaryId(null);
                    }}
                    className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleSaveDiary}
                    className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
                  >
                    {editingDiaryId ? "儲存修改" : "儲存觀察日記"}
                  </button>
                </div>
              </div>

              {diaryForm.photoRef && (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <StoredImage
                    photoRef={diaryForm.photoRef}
                    alt="預覽"
                    className="h-14 w-14 rounded-lg object-cover border border-slate-200"
                  />
                  <input
                    value={diaryForm.photoCaption}
                    onChange={(e) => setDiaryForm({ ...diaryForm, photoCaption: e.target.value })}
                    placeholder="輸入照片備註"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </section>
          )}

          {/* Tag Filter Strip */}
          {availableTags.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-medium text-slate-400 shrink-0 mr-1">依標籤篩選：</span>
              {availableTags.map((tag) => {
                const active = activeTagFilter === tag;
                return (
                  <button
                    key={tag}
                    onClick={() => {
                      setActiveTagFilter(tag);
                      setSelectedDiaryId(null);
                    }}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium border transition ${
                      active
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          {/* Date + Time Capsule Selector */}
          {filteredDiaries.length > 0 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {filteredDiaries.map((d) => {
                const active = currentDiary?.id === d.id;
                return (
                  <button
                    key={d.id}
                    onClick={() => setSelectedDiaryId(d.id)}
                    className={`shrink-0 rounded-xl px-4 py-2.5 text-left text-xs border transition ${
                      active
                        ? "bg-slate-900 text-white border-slate-900 shadow-hairline"
                        : "bg-white text-slate-700 border-slate-200/80 hover:border-slate-300"
                    }`}
                  >
                    <div className="font-semibold tabular-nums">
                      {d.date} {d.time ? `· ${d.time}` : ""}
                    </div>
                    <div className={`text-[10px] mt-0.5 ${active ? "text-slate-300" : "text-slate-400"}`}>
                      {d.fecalScore ? `Fecal ${d.fecalScore}/7` : d.tags[0] || "居家觀察"}
                      {d.urinationVolumeMl !== undefined ? ` ・ 尿 ${d.urinationVolumeMl}cc` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Diary Card */}
          {currentDiary ? (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-slate-950 tabular-nums">
                    {currentDiary.date} {currentDiary.time ? `· ${currentDiary.time}` : ""}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {currentDiary.tags.map((t) => (
                      <button
                        key={t}
                        onClick={() => setActiveTagFilter(t)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium border transition ${
                          t.includes("急診")
                            ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                            : t.includes("診後摘要")
                            ? "bg-brand-50 text-brand-800 border-brand-200"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditDiary(currentDiary)}
                    title="編輯此則日記"
                    className="rounded-lg p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => deleteDiaryEntry(currentDiary.id)}
                    title="刪除此則日記"
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {(() => {
                const urination = resolveUrination(currentDiary);
                const defecation = resolveDefecation(currentDiary);
                const fecalMeta = defecation.fecalScore
                  ? FECAL_SCORE_META.find((m) => m.score === defecation.fecalScore)
                  : undefined;

                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                      {[
                        { k: "精神狀態", v: currentDiary.mood },
                        { k: "食慾表現", v: currentDiary.appetite },
                        { k: "飲水狀況", v: currentDiary.waterIntake },
                        ...(currentDiary.weightKg !== undefined
                          ? [{ k: "當日體重", v: `${currentDiary.weightKg} kg` }]
                          : []),
                        ...(currentDiary.bcsScore !== undefined
                          ? [{ k: "體態 BCS", v: `${currentDiary.bcsScore} / 9 分` }]
                          : []),
                      ].map((cell) => (
                        <div key={cell.k} className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3">
                          <span className="text-[10px] text-slate-400 block mb-0.5">{cell.k}</span>
                          <span className="font-semibold text-slate-900 tabular-nums">{cell.v}</span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div
                        className={`rounded-xl border p-3.5 ${
                          urination.isAbnormal
                            ? "bg-amber-50/60 border-amber-200/80"
                            : "bg-slate-50/80 border-slate-200/70"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400">排尿觀察</span>
                          {urination.volumeMl !== undefined && (
                            <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-800 tabular-nums">
                              尿量 {urination.volumeMl} cc (mL)
                            </span>
                          )}
                        </div>
                        <span
                          className={`font-semibold block mt-0.5 ${
                            urination.isAbnormal ? "text-amber-900" : "text-slate-900"
                          }`}
                        >
                          {urination.status}
                        </span>
                        {urination.note && (
                          <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                            {urination.note}
                          </p>
                        )}
                      </div>

                      <div
                        className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                          defecation.isAbnormal
                            ? "bg-amber-50/60 border-amber-200/80"
                            : "bg-slate-50/80 border-slate-200/70"
                        }`}
                      >
                        {defecation.fecalScore && (
                          <StoolScoreArt score={defecation.fecalScore} className="h-12 w-12" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[10px] text-slate-400">大便觀察 (Fecal Score)</span>
                            {defecation.fecalScore !== undefined && (
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                                  defecation.fecalScore === 2 || defecation.fecalScore === 3
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-amber-100 border-amber-300 text-amber-950"
                                }`}
                              >
                                Fecal Score {defecation.fecalScore} / 7 分
                              </span>
                            )}
                          </div>
                          <span
                            className={`font-semibold block mt-0.5 ${
                              defecation.isAbnormal ? "text-amber-900" : "text-slate-900"
                            }`}
                          >
                            {defecation.status}
                            {fecalMeta ? `（${fecalMeta.shortLabel.split("・")[1]}）` : ""}
                          </span>
                          {defecation.note && (
                            <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                              {defecation.note}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {currentDiary.summary.trim() && (
                <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {currentDiary.summary}
                </p>
              )}

              {linkedHandover && (
                <button
                  onClick={() => setViewingHandover(linkedHandover)}
                  className="w-full rounded-xl border border-rose-200 bg-rose-50/60 hover:bg-rose-50 px-4 py-3 text-left transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-xs">
                    <FileText className="h-4 w-4 text-rose-600 shrink-0" />
                    <div>
                      <p className="font-semibold text-rose-900">
                        此日連結了一筆「30 秒急診預先交接單」
                      </p>
                      <p className="text-[11px] text-rose-700 mt-0.5">點擊立即展開完整交接內容</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-white border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-800">
                    展開檢視
                  </span>
                </button>
              )}

              {currentDiary.photoRef ? (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 flex items-center gap-4">
                  <StoredImage
                    photoRef={currentDiary.photoRef}
                    alt={currentDiary.photoCaption || "追蹤影像"}
                    onClick={(url) => setZoomPhotoUrl(url)}
                    className="h-20 w-20 rounded-lg object-cover border border-slate-200 cursor-zoom-in shrink-0"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-900">患部／排泄／外觀追蹤照片</p>
                    <p className="text-[11px] text-slate-600">{currentDiary.photoCaption}</p>
                    <span className="text-[11px] text-brand-700 font-medium block">
                      點擊左側圖片可放大檢視原圖
                    </span>
                  </div>
                </div>
              ) : (
                currentDiary.photoCaption && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 flex items-center gap-3">
                    <Camera className="h-4 w-4 text-slate-500 shrink-0" />
                    <p className="text-xs text-slate-600">{currentDiary.photoCaption}</p>
                  </div>
                )
              )}
            </section>
          ) : (
            <div className="rounded-2xl bg-white p-10 text-center space-y-1.5 border border-slate-200/80">
              <p className="text-sm font-semibold text-slate-800">尚無健康日記紀錄</p>
              <p className="text-xs text-slate-500">點擊上方「新增今日觀察」開始記錄 Fecal Score 與日常變化。</p>
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: IDEXX BLOOD TEST TRACKER === */}
      {effectiveSubTab === "blood" && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-950">
                    {activePet.name}・IDEXX 血檢報告
                  </h3>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {activePet.species === "cat" ? "成貓參考區間" : "成犬參考區間"}
                  </span>
                  {petReports.some((r) => r.sentByVet) && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                      <BellRing className="h-3 w-3" />
                      院所同步 {petReports.filter((r) => r.sentByVet).length} 份
                    </span>
                  )}
                </div>
              </div>

              {/* Primary Blood Entry Buttons (hidden while panel is open so OCR button never duplicates!) */}
              <div className="flex flex-wrap items-center gap-2">
                {labEntryMode === "none" ? (
                  <>
                    <button
                      type="button"
                      onClick={openOwnerOcrEntry}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition shadow-hairline"
                    >
                      <ScanText className="h-3.5 w-3.5" />
                      拍照／PDF 辨識
                    </button>
                    <button
                      type="button"
                      onClick={openOwnerManualEntry}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-hairline"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      手動輸入
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setLabEntryMode("none");
                      setEditingReportId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                    收合表單
                  </button>
                )}
              </div>
            </div>

            {/* Hidden file input triggered by "拍照／上傳報告 OCR" */}
            <input
              ref={ocrInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf"
              disabled={ocrRunning}
              onChange={handleOwnerFileOcr}
              className="hidden"
            />

            {/* Owner OCR or Manual Entry Panel (unentered fields automatically ignored!) */}
            {labEntryMode !== "none" && (
              <div className="rounded-2xl border border-brand-600/40 bg-slate-50 p-4 sm:p-5 space-y-4 animate-fade">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-slate-950">
                        {editingReportId
                          ? "編輯血檢報告"
                          : labEntryMode === "ocr"
                          ? "拍照／PDF 報告智慧辨識（核對後可補填或修改）"
                          : "手動輸入血檢數值（只需填報告上有的項目）"}
                      </h4>
                      {ocrEngineLabel && (
                        <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                          {ocrEngineLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      目前已填寫 <strong className="text-brand-800 tabular-nums">{filledCount}</strong> 項檢驗值；空白欄位儲存時將自動略過。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => ocrInputRef.current?.click()}
                    disabled={ocrRunning}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50 transition"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {ocrRunning
                      ? `辨識中 ${ocrProgress}%`
                      : labPhotoRef || ocrRawText
                      ? "重新上傳照片／PDF"
                      : "選擇照片或 PDF 辨識"}
                  </button>
                </div>

                {ocrRunning && (
                  <div className="rounded-xl bg-white border border-brand-200 p-3 flex items-center gap-2.5 text-xs text-brand-900">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-700 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold">正在於本機解析檢驗報告文字並對應 IDEXX 參考區間...</p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-brand-700 transition-all"
                          style={{ width: `${Math.max(12, ocrProgress)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {labPhotoRef && (
                  <div className="flex items-start gap-3 rounded-xl bg-white border border-slate-200 p-2.5">
                    <StoredImage
                      photoRef={labPhotoRef}
                      alt="血檢原圖"
                      onClick={(url) => setZoomPhotoUrl(url)}
                      className="h-16 w-16 rounded-lg object-cover cursor-zoom-in border border-slate-200 shrink-0"
                    />
                    <div className="text-[11px] text-slate-600 space-y-1 min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">已附加報告影像（點擊可放大核對）</p>
                      {ocrEngineLabel?.includes("離線") && (
                        <p className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[10px] text-amber-950 leading-relaxed">
                          目前使用離線 OCR（低解析截圖偶爾會漏小數點，請核對數值）。若手邊有<strong>原始 .pdf 檔</strong>直接上傳可達 100% 精準，或到右上角「⋯ → 資料備份與 AI 設定」貼入 Gemini Key 啟用高精度 AI 視覺辨識。
                        </p>
                      )}
                      {ocrRawText && (
                        <details className="text-[10px] text-slate-500">
                          <summary className="cursor-pointer font-medium text-brand-700">
                            展開檢視 OCR 原始擷取文字
                          </summary>
                          <pre className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono">
                            {ocrRawText}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">採樣日期</label>
                    <input
                      type="date"
                      value={labDate}
                      onChange={(e) => setLabDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">檢驗院所／報告標題</label>
                    <input
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2"
                    />
                  </div>
                </div>

                {/* Category Filter Tabs (includes "已填寫" quick review tab) */}
                <div className="flex flex-wrap gap-1.5">
                  {filledCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveLabCatFilter("已填寫")}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition ${
                        activeLabCatFilter === "已填寫"
                          ? "bg-brand-700 text-white border-brand-700"
                          : "bg-brand-50 text-brand-800 border-brand-200 hover:border-brand-400"
                      }`}
                    >
                      已辨識／已填 ({filledCount})
                    </button>
                  )}
                  {(["全部", ...LAB_PANEL_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveLabCatFilter(cat)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition ${
                        activeLabCatFilter === cat
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Fast IDEXX Grid: Type value only for tested items; blank items auto-ignore */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {visiblePanelSpecs.map((spec) => {
                    const valStr = manualGridValues[spec.code] || "";
                    const ref = manualCustomRefs[spec.code] || {
                      refLow: String(getLabSpecForSpecies(spec.code, activePet.species).refLow),
                      refHigh: String(getLabSpecForSpecies(spec.code, activePet.species).refHigh),
                      unit: spec.unit,
                    };
                    const hasVal = valStr.trim() !== "" && !Number.isNaN(Number(valStr));
                    const numVal = hasVal ? Number(valStr) : null;
                    const suspect = ocrSuspectDecimals[spec.code];
                    const isOut =
                      numVal !== null &&
                      (numVal < Number(ref.refLow) || numVal > Number(ref.refHigh));

                    return (
                      <div
                        key={spec.code}
                        className={`rounded-xl border p-2.5 text-xs transition ${
                          !hasVal
                            ? "border-slate-200/80 bg-white"
                            : suspect
                            ? "border-amber-400 bg-amber-50"
                            : isOut
                            ? "lab-row-abnormal border-rose-300 bg-rose-50/80"
                            : "lab-row-normal border-emerald-300 bg-emerald-50/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <span className="font-semibold text-slate-900 truncate" title={spec.name}>
                            {spec.code} <span className="font-normal text-slate-600">{spec.name.replace(spec.code, "").trim()}</span>
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                            IDEXX {ref.refLow}–{ref.refHigh}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={valStr}
                            onChange={(e) => {
                              setManualGridValues((prev) => ({
                                ...prev,
                                [spec.code]: e.target.value,
                              }));
                              if (suspect) {
                                setOcrSuspectDecimals((prev) => {
                                  const next = { ...prev };
                                  delete next[spec.code];
                                  return next;
                                });
                              }
                            }}
                            placeholder="未測留空自動忽略"
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold tabular-nums focus:bg-white focus:border-brand-700 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-500 shrink-0 w-12 text-right">
                            {ref.unit}
                          </span>
                        </div>
                        {suspect && (
                          <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-lg bg-amber-100/90 px-2 py-1 text-[10px] text-amber-950">
                            <span className="font-semibold">疑漏小數點</span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setManualGridValues((prev) => ({
                                    ...prev,
                                    [spec.code]: String(suspect.suggestedValue),
                                  }));
                                  setOcrSuspectDecimals((prev) => {
                                    const next = { ...prev };
                                    delete next[spec.code];
                                    return next;
                                  });
                                }}
                                className="rounded bg-amber-700 px-1.5 py-0.5 font-bold text-white hover:bg-amber-800"
                              >
                                改為 {suspect.suggestedValue}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setOcrSuspectDecimals((prev) => {
                                    const next = { ...prev };
                                    delete next[spec.code];
                                    return next;
                                  })
                                }
                                className="rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium text-amber-900 hover:bg-amber-50"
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-200/60">
                  <span className="text-[11px] text-slate-500">
                    提示：未輸入數值的項目不會寫入報告，無須逐一刪除。
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLabEntryMode("none");
                        setEditingReportId(null);
                      }}
                      className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-white"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveOwnerLab}
                      className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
                    >
                      {editingReportId ? "儲存修改" : `儲存已填的 ${filledCount} 項血檢數值`}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Switch between IDEXX Report Table & Shaded Trend Chart */}
            {petReports.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200/70 text-xs">
                  <button
                    onClick={() => setBloodViewMode("table")}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition ${
                      bloodViewMode === "table" ? "bg-white text-slate-950 shadow-hairline" : "text-slate-500"
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    IDEXX 區間底色報告表
                  </button>
                  <button
                    onClick={() => setBloodViewMode("trend")}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition ${
                      bloodViewMode === "trend" ? "bg-white text-slate-950 shadow-hairline" : "text-slate-500"
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5" />
                    正常／不正常底色趨勢圖
                  </button>
                </div>
              </div>
            )}

            {/* VIEW A: SINGLE-REPORT IDEXX COLOR-SHADED CLINICAL TABLE */}
            {bloodViewMode === "table" && petReports.length > 0 && (
              <div className="space-y-4">
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {petReports
                    .slice()
                    .reverse()
                    .map((rep) => (
                      <button
                        key={rep.id}
                        onClick={() => setSelectedReportId(rep.id)}
                        className={`shrink-0 rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                          activeReport?.id === rep.id
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold tabular-nums">
                          <span>{rep.date}</span>
                          {rep.sentByVet && (
                            <span className="rounded bg-brand-600 px-1.5 py-0.2 text-[9px] text-white">
                              獸醫傳送
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            activeReport?.id === rep.id ? "text-slate-300" : "text-slate-400"
                          }`}
                        >
                          {rep.metrics.length} 項・{rep.sourceType}
                        </div>
                      </button>
                    ))}
                </div>

                {activeReport && (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-950 tabular-nums">
                            {activeReport.date}
                          </span>
                          <span className="text-slate-300">/</span>
                          <span className="font-semibold text-slate-800">{activeReport.labName}</span>
                          {activeReport.sentByVet && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                              <Stethoscope className="h-3 w-3" />
                              獸醫師端上傳傳送
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          核實狀態：{activeReport.verifiedBy}
                          {activeReport.pdfFileName ? ` ・ 來源檔案：${activeReport.pdfFileName}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {activeReport.photoRef && (
                          <StoredImage
                            photoRef={activeReport.photoRef}
                            alt="原圖"
                            onClick={(url) => setZoomPhotoUrl(url)}
                            className="h-8 w-8 rounded object-cover border border-slate-300 cursor-zoom-in"
                          />
                        )}
                        <button
                          onClick={() => openEditLabForm(activeReport)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" />
                          編輯
                        </button>
                        <button
                          onClick={() => deleteBloodTest(activeReport.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          刪除
                        </button>
                      </div>
                    </div>

                    {activeReport.vetComment && (
                      <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3 text-xs text-slate-800">
                        <span className="font-semibold text-brand-900">
                          看診獸醫師血檢判讀備註：
                        </span>
                        {activeReport.vetComment}
                      </div>
                    )}

                    <IdexxBloodReportTable metrics={activeReport.metrics} />
                  </div>
                )}
              </div>
            )}

            {/* VIEW B: SINGLE-METRIC TREND CHART WITH NORMAL (GREEN) & ABNORMAL (ROSE) BACKGROUND SHADING */}
            {bloodViewMode === "trend" && availableMetricCodes.length > 0 && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {availableMetricCodes.map((m) => (
                    <button
                      key={m.code}
                      onClick={() => setSelectedMetricCode(m.code)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                        activeMetric?.code === m.code
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>

                {unitMismatchWarning && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      偵測到不同次報告的單位不一致，請切至「IDEXX 區間底色報告表」核對各次原始單位。
                    </span>
                  </div>
                )}

                {activeMetric && (
                  <BloodRangeTrendChart
                    metricName={activeMetric.name}
                    unit={activeMetric.unit}
                    refLow={activeMetric.refLow}
                    refHigh={activeMetric.refHigh}
                    data={chartData}
                  />
                )}
              </>
            )}

            {petReports.length === 0 && labEntryMode === "none" && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">尚無血檢報告紀錄</p>
                <p className="text-xs text-slate-500">
                  可請看診獸醫師直接傳送，或點上方「拍照／PDF 辨識」與「手動輸入」。
                </p>
              </div>
            )}
          </section>
          <DisclaimerBanner compact label="IDEXX 參考區間僅供追蹤整理，判讀請以主治獸醫師說明為準。" />
        </div>
      )}

      {/* === TAB 3: CLINIC VISITS & VET-PUSHED POST-VISIT SUMMARIES === */}
      {effectiveSubTab === "visits" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={visitSearch}
                onChange={(e) => setVisitSearch(e.target.value)}
                placeholder="搜尋院所、主訴或診後摘要..."
                className="w-full rounded-xl border border-slate-200/90 bg-white pl-10 pr-4 py-2 text-xs focus:border-brand-700 focus:outline-none shadow-hairline"
              />
            </div>
            <button
              onClick={() => setShowNewVisit((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              補登就診
            </button>
          </div>

          {showNewVisit && (
            <form
              onSubmit={handleSaveNewVisit}
              className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-3 text-xs animate-fade"
            >
              <h4 className="text-sm font-semibold text-slate-950">飼主手動補登歷史就診紀錄</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-500 mb-1">就診日期</label>
                  <input
                    type="date"
                    required
                    value={newVisitForm.date}
                    onChange={(e) => setNewVisitForm({ ...newVisitForm, date: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">看診院所 *</label>
                  <input
                    required
                    value={newVisitForm.clinicName}
                    onChange={(e) => setNewVisitForm({ ...newVisitForm, clinicName: e.target.value })}
                    placeholder="例如：○○動物醫院"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">看診獸醫師</label>
                  <input
                    value={newVisitForm.vetName}
                    onChange={(e) => setNewVisitForm({ ...newVisitForm, vetName: e.target.value })}
                    placeholder="例如：王獸醫師"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2"
                  />
                </div>
              </div>
              <input
                required
                value={newVisitForm.chiefComplaint}
                onChange={(e) => setNewVisitForm({ ...newVisitForm, chiefComplaint: e.target.value })}
                placeholder="本次就診主訴 *"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              />
              <textarea
                rows={2}
                value={newVisitForm.clinicalNotes}
                onChange={(e) => setNewVisitForm({ ...newVisitForm, clinicalNotes: e.target.value })}
                placeholder="院所記載之檢查發現或備註..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={newVisitForm.careInstructions}
                  onChange={(e) => setNewVisitForm({ ...newVisitForm, careInstructions: e.target.value })}
                  placeholder="居家照護與用藥指示..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                />
                <input
                  type="date"
                  value={newVisitForm.nextFollowUpDate}
                  onChange={(e) => setNewVisitForm({ ...newVisitForm, nextFollowUpDate: e.target.value })}
                  title="建議回診日期（選填）"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewVisit(false)}
                  className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-brand-700 px-4 py-1.5 font-semibold text-white hover:bg-brand-800"
                >
                  儲存就診紀錄
                </button>
              </div>
            </form>
          )}

          {petVisits.length === 0 ? (
            <div className="rounded-2xl bg-white p-10 text-center space-y-1.5 border border-slate-200/80">
              <p className="text-sm font-semibold text-slate-800">尚無就診紀錄與診後摘要</p>
              <p className="text-xs text-slate-500">
                看診後可由獸醫師端直接一鍵傳送「就診紀錄＋診後白話摘要」至此處，或點擊右上角自行補登。
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {petVisits.map((v) => (
                <section
                  key={v.id}
                  className={`rounded-2xl bg-white border p-5 shadow-hairline space-y-3.5 ${
                    v.sentByVet ? "border-brand-300/90" : "border-slate-200/80"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-brand-700 tabular-nums">
                          {v.date} {v.time ? `· ${v.time}` : ""}
                        </span>
                        <span className="text-slate-300">/</span>
                        <span className="text-sm font-semibold text-slate-950">{v.clinicName}</span>
                        {v.sentByVet && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            <Stethoscope className="h-3 w-3" />
                            獸醫師端傳送
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {v.vetName}・主訴：{v.chiefComplaint}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {v.costTier && (
                        <span className="rounded-md bg-slate-100 border border-slate-200 px-2.5 py-1 text-[10px] font-medium text-slate-700">
                          方案分級：{v.costTier}
                        </span>
                      )}
                      {v.nextFollowUpDate && (
                        <span className="rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-medium text-amber-800 tabular-nums">
                          建議回診 {v.nextFollowUpDate}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Highlighted Plain-Language Post-Visit Summary sent by Vet */}
                  {v.postVisitSummary && (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 space-y-1.5 text-xs">
                      <p className="font-semibold text-brand-900 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-brand-700" />
                        診後白話衛教摘要（由 {v.vetName} 傳送給飼主）
                      </p>
                      <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                        {v.postVisitSummary}
                      </p>
                    </div>
                  )}

                  <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 p-3.5 text-xs text-slate-600 space-y-1.5">
                    <p>
                      <span className="font-semibold text-slate-900">臨床檢查與處置紀錄：</span>
                      {v.clinicalNotes}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900">返家照護醫囑：</span>
                      {v.careInstructions}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={v.authorizedForEmergency}
                        onChange={() => toggleVisitAuth(v.id)}
                        className="rounded border-slate-300"
                      />
                      <ShieldCheck className="h-3.5 w-3.5 text-brand-700" />
                      授權帶入 30 秒急診交接單
                    </label>
                    <button
                      onClick={() => setSharingVisit(v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      產生授權分享摘要
                    </button>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === TAB 4: IMAGING REPORTS (CT / MRI / X光 / 超音波 / 外觀) === */}
      {effectiveSubTab === "imaging" && <ImagingReportsView role="owner" />}

      {/* Modals */}
      <Modal
        open={Boolean(viewingHandover)}
        onClose={() => setViewingHandover(null)}
        maxWidthClass="max-w-lg"
        title="急診交接單回寫明細"
      >
        {viewingHandover && (
          <div className="space-y-4">
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 font-semibold text-rose-900">
                {viewingHandover.actionTitle}
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900">主訴與時間軸</p>
                <p className="text-slate-700">{viewingHandover.chiefComplaintTimeline}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900">關鍵觀察</p>
                <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                  {viewingHandover.keyObservations.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
              </div>
            </div>
            <DisclaimerBanner compact />
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(sharingVisit)}
        onClose={() => setSharingVisit(null)}
        maxWidthClass="max-w-md"
        title="跨院／家人授權分享摘要"
        footer={
          sharingVisit ? (
            <button
              type="button"
              onClick={() => handleCopyVisitShare(sharingVisit)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              {copiedVisit ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedVisit ? "已複製摘要，可直接貼給家人或他院獸醫師" : "一鍵複製純文字摘要"}
            </button>
          ) : undefined
        }
      >
        {sharingVisit && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <p>
                <strong>毛孩：</strong>
                {activePet.name}（{activePet.breed || "米克斯"}／{activePet.ageYears}歲）
              </p>
              <p>
                <strong>日期與院所：</strong>
                {sharingVisit.date}｜{sharingVisit.clinicName}（{sharingVisit.vetName}）
              </p>
              <p>
                <strong>主訴：</strong>
                {sharingVisit.chiefComplaint}
              </p>
              {sharingVisit.postVisitSummary && (
                <p className="whitespace-pre-line">
                  <strong>診後摘要：</strong>
                  {sharingVisit.postVisitSummary}
                </p>
              )}
              <p>
                <strong>備註：</strong>
                {sharingVisit.clinicalNotes}
              </p>
              <p>
                <strong>照護指示：</strong>
                {sharingVisit.careInstructions}
              </p>
            </div>
            <DisclaimerBanner compact />
          </div>
        )}
      </Modal>

      <PhotoLightbox url={zoomPhotoUrl} onClose={() => setZoomPhotoUrl(null)} />
    </div>
  );
}
