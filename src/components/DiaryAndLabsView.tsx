"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  ScanText,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { StoredImage } from "@/components/StoredImage";
import { saveImageToDb } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import { getLabSpecForSpecies, runOfflineLabOcr, SPECIES_LAB_PANEL } from "@/lib/labOcr";
import {
  DEFECATION_STATUS_OPTIONS,
  extractEditableElimination,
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

type SubTab = "diary" | "blood" | "visits";

const DIARY_TAG_OPTIONS = [
  "居家觀察",
  "眼科追蹤",
  "排尿觀察",
  "排便觀察",
  "術後照護",
  "慢性病追蹤",
  "用藥反應",
];

export function DiaryAndLabsView() {
  const {
    activePet,
    diaries,
    handovers,
    bloodTests,
    visits,
    addDiaryEntry,
    updateDiaryEntry,
    deleteDiaryEntry,
    addDiaryMessage,
    addBloodTest,
    updateBloodTest,
    deleteBloodTest,
    addClinicVisit,
    toggleVisitAuth,
    showToast,
  } = useAppStore();

  const [subTab, setSubTab] = useState<SubTab>("diary");
  const [activeTagFilter, setActiveTagFilter] = useState<string>("全部");
  const [selectedDiaryId, setSelectedDiaryId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isComposingReply, setIsComposingReply] = useState(false);

  // Add / Edit Diary State
  const [showDiaryForm, setShowDiaryForm] = useState(false);
  const [editingDiaryId, setEditingDiaryId] = useState<string | null>(null);
  const [diaryForm, setDiaryForm] = useState({
    mood: "良好" as DiaryEntry["mood"],
    appetite: "正常" as DiaryEntry["appetite"],
    waterIntake: "正常" as DiaryEntry["waterIntake"],
    urinationStatus: "正常" as UrinationStatus,
    urinationNote: "",
    defecationStatus: "正常成型" as DefecationStatus,
    defecationNote: "",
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

  // Blood Test State (Trend vs Full Report Table + Offline Tesseract OCR)
  const [bloodViewMode, setBloodViewMode] = useState<"trend" | "table">("trend");
  const [selectedMetricCode, setSelectedMetricCode] = useState<string>("");
  const [selectedReportId, setSelectedReportId] = useState<string>("");
  const [showLabForm, setShowLabForm] = useState(false);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [labDate, setLabDate] = useState(getLocalToday());
  const [labName, setLabName] = useState("院內生化檢驗");
  const [labPhotoRef, setLabPhotoRef] = useState<string | undefined>(undefined);
  const [labDraftRows, setLabDraftRows] = useState<
    { code: string; name: string; value: string; unit: string; refLow: string; refHigh: string }[]
  >([]);
  const [labVerified, setLabVerified] = useState(false);
  const [metricToAdd, setMetricToAdd] = useState("CREA");
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrRawText, setOcrRawText] = useState<string | null>(null);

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

  const petDiaries = useMemo(
    () => (activePet ? diaries.filter((d) => d.petId === activePet.id) : []),
    [diaries, activePet]
  );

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

  // Detect unit mismatch across different lab reports for the same metric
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
                ? `${v.clinicName} ${v.chiefComplaint} ${v.clinicalNotes}`
                    .toLowerCase()
                    .includes(visitSearch.toLowerCase())
                : true
            )
        : [],
    [visits, activePet, visitSearch]
  );

  if (!activePet) {
    return <NoPetOnboarding contextTitle="健康日記、血檢趨勢與就診紀錄" />;
  }

  // === DIARY HANDLERS ===
  const openCreateDiary = () => {
    setEditingDiaryId(null);
    setDiaryForm({
      mood: "良好",
      appetite: "正常",
      waterIntake: "正常",
      urinationStatus: "正常",
      urinationNote: "",
      defecationStatus: "正常成型",
      defecationNote: "",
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
      urinationNote: elim.urinationNote,
      defecationStatus: elim.defecationStatus,
      defecationNote: elim.defecationNote,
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
      showToast("圖片讀取失敗", "請重新選擇 JPG 或 PNG 照片。", "amber");
    }
  };

  const handleSaveDiary = () => {
    if (!diaryForm.summary.trim()) return;
    const payload = {
      mood: diaryForm.mood,
      appetite: diaryForm.appetite,
      waterIntake: diaryForm.waterIntake,
      urinationStatus: diaryForm.urinationStatus,
      urinationNote: diaryForm.urinationNote.trim() || undefined,
      defecationStatus: diaryForm.defecationStatus,
      defecationNote: diaryForm.defecationNote.trim() || undefined,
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

  const handleSendMessage = () => {
    if (!currentDiary || !replyText.trim()) return;
    addDiaryMessage(currentDiary.id, replyText);
    setReplyText("");
  };

  // === BLOOD TEST & OFFLINE OCR HANDLERS ===
  const openNewLabForm = () => {
    setEditingReportId(null);
    const seedCodes = activeMetric ? [activeMetric.code] : ["CREA", "BUN", "ALT"];
    const initialRows = seedCodes.map((code) => {
      const spec = getLabSpecForSpecies(code, activePet.species);
      return {
        code: spec.code,
        name: spec.name,
        value: "",
        unit: spec.unit,
        refLow: String(spec.refLow),
        refHigh: String(spec.refHigh),
      };
    });
    setLabDraftRows(initialRows);
    setLabDate(getLocalToday());
    setLabName("院內生化檢驗");
    setLabPhotoRef(undefined);
    setOcrRawText(null);
    setLabVerified(false);
    setShowLabForm(true);
  };

  const openEditLabForm = (rep: BloodTestReport) => {
    setEditingReportId(rep.id);
    setLabDate(rep.date);
    setLabName(rep.labName);
    setLabPhotoRef(rep.photoRef);
    setOcrRawText(null);
    setLabDraftRows(
      rep.metrics.map((m) => ({
        code: m.code,
        name: m.name,
        value: String(m.value),
        unit: m.unit,
        refLow: String(m.refLow),
        refHigh: String(m.refHigh),
      }))
    );
    setLabVerified(true);
    setShowLabForm(true);
  };

  const handleAddLabRow = (code: string) => {
    if (labDraftRows.some((r) => r.code === code)) return;
    const spec = getLabSpecForSpecies(code, activePet.species);
    setLabDraftRows((prev) => [
      ...prev,
      {
        code: spec.code,
        name: spec.name,
        value: "",
        unit: spec.unit,
        refLow: String(spec.refLow),
        refHigh: String(spec.refHigh),
      },
    ]);
  };

  const handleAddCustomLabRow = () => {
    setLabDraftRows((prev) => [
      ...prev,
      {
        code: `ITEM-${prev.length + 1}`,
        name: "自訂項目",
        value: "",
        unit: "mg/dL",
        refLow: "0",
        refHigh: "100",
      },
    ]);
  };

  const handleLabPhotoAndOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.85);
      const photoRef = await saveImageToDb(dataUrl);
      setLabPhotoRef(photoRef);

      setOcrRunning(true);
      setOcrProgress(0);
      const ocrRes = await runOfflineLabOcr(dataUrl, activePet.species, setOcrProgress);
      setOcrRawText(ocrRes.rawText);

      if (ocrRes.detectedMetrics.length > 0) {
        setLabDraftRows((prev) => {
          const merged = [...prev];
          for (const hit of ocrRes.detectedMetrics) {
            const idx = merged.findIndex((r) => r.code === hit.code);
            const row = {
              code: hit.code,
              name: hit.name,
              value: String(hit.value),
              unit: hit.unit,
              refLow: String(hit.refLow),
              refHigh: String(hit.refHigh),
            };
            if (idx >= 0) merged[idx] = row;
            else merged.push(row);
          }
          return merged;
        });
        showToast(
          "離線 OCR 辨識完成",
          `已自動帶入 ${ocrRes.detectedMetrics.length} 項數值，請務必對照原圖核對後再儲存。`
        );
      } else {
        showToast(
          "已保留報告原圖",
          "離線 OCR 未自動匹配到英文檢驗代碼，請直接對照原圖手動填寫數值。",
          "amber"
        );
      }
    } catch {
      showToast("報告辨識異常", "已保留原圖供手動對照輸入。", "amber");
    } finally {
      setOcrRunning(false);
    }
  };

  const handleConfirmLabRecord = () => {
    const validMetrics: BloodMetricValue[] = labDraftRows
      .filter((r) => r.value.trim() !== "" && !Number.isNaN(Number(r.value)))
      .map((r) => ({
        code: r.code.trim() || r.name.trim(),
        name: r.name.trim() || r.code,
        value: Number(r.value),
        unit: r.unit.trim() || "-",
        refLow: Number(r.refLow) || 0,
        refHigh: Number(r.refHigh) || 0,
      }));

    if (validMetrics.length === 0) {
      showToast("請至少填入一項檢驗數值", "輸入實際數值後即可新增血檢紀錄。", "amber");
      return;
    }

    if (editingReportId) {
      updateBloodTest(editingReportId, {
        date: labDate,
        labName: labName.trim() || "血檢報告",
        photoRef: labPhotoRef,
        metrics: validMetrics,
      });
    } else {
      addBloodTest({
        petId: activePet.id,
        date: labDate,
        labName: labName.trim() || "血檢報告",
        sourceType: labPhotoRef ? "拍照OCR" : "手動建檔",
        verifiedBy: "已人工核對原始報告",
        photoRef: labPhotoRef,
        metrics: validMetrics,
      });
    }
    setSelectedMetricCode(validMetrics[0].code);
    setShowLabForm(false);
    setEditingReportId(null);
    setLabVerified(false);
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
      `【PawRelay 授權就診摘要（供獸醫師參考，非醫療診斷）】`,
      `毛孩：${activePet.name}（${activePet.breed}／${activePet.ageYears}歲／${activePet.weightKg}kg）`,
      `就診日期：${v.date}`,
      `看診院所：${v.clinicName}（${v.vetName}）`,
      `主訴：${v.chiefComplaint}`,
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

  return (
    <div className="space-y-5 animate-fade">
      {/* Sub Tabs */}
      <div className="inline-grid grid-cols-3 w-full sm:w-auto gap-1 rounded-xl bg-slate-200/70 p-1">
        {[
          { id: "diary" as const, label: "健康日記", icon: Calendar },
          { id: "blood" as const, label: "血檢趨勢", icon: Activity },
          { id: "visits" as const, label: "就診紀錄", icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                active ? "bg-white text-slate-950 shadow-hairline" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === TAB 1: HEALTH DIARY === */}
      {subTab === "diary" && (
        <div className="space-y-5">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Pre-Visit Brief
                </p>
                <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                  {activePet.name}・下次就診前重點清單
                </h3>
              </div>
              <button
                onClick={openCreateDiary}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                新增今日觀察
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
              <li>
                已記錄 <span className="font-semibold text-slate-900 tabular-nums">{petDiaries.length}</span> 則居家觀察與影像時間軸（切至獸醫師端可雙向回覆留言）。
              </li>
              {discussItems.length > 0 ? (
                <li>
                  最近血檢共有{" "}
                  <span className="font-semibold text-amber-800">
                    {discussItems.map((m) => `${m.name} (${m.value} ${m.unit})`).join("、")}
                  </span>{" "}
                  標記為「建議與獸醫師討論」。
                </li>
              ) : (
                <li>目前無超出報告參考區間之血檢待討論項目。</li>
              )}
            </ul>
            <DisclaimerBanner compact label="就診前整理" />
          </section>

          {/* Add / Edit Diary Form */}
          {showDiaryForm && (
            <section className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-4 animate-fade">
              <h4 className="text-sm font-semibold text-slate-950">
                {editingDiaryId ? "編輯健康日記" : "新增今日觀察（照片安全存於 IndexedDB）"}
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

              {/* Separate Structured Urination & Defecation Observations */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
                  <label className="block font-semibold text-slate-800">排尿觀察</label>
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
                  <input
                    value={diaryForm.urinationNote}
                    onChange={(e) => setDiaryForm({ ...diaryForm, urinationNote: e.target.value })}
                    placeholder="排尿補充說明（選填，例：血尿但排便正常、砂盆結塊偏小）"
                    className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:border-brand-700 focus:outline-none"
                  />
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
                  <label className="block font-semibold text-slate-800">排便觀察</label>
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
                  <input
                    value={diaryForm.defecationNote}
                    onChange={(e) => setDiaryForm({ ...diaryForm, defecationNote: e.target.value })}
                    placeholder="排便補充說明（選填，例：排便偏軟但排尿正常、含少許黏液）"
                    className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:border-brand-700 focus:outline-none"
                  />
                </div>
              </div>

              <textarea
                value={diaryForm.summary}
                onChange={(e) => setDiaryForm({ ...diaryForm, summary: e.target.value })}
                rows={2}
                placeholder="輸入今天觀察到的具體變化..."
                className="w-full rounded-lg border border-slate-200 p-2.5 text-xs bg-slate-50 focus:bg-white focus:border-brand-700 focus:outline-none"
              />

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
                  <span>{diaryForm.photoRef ? "更換追蹤照片" : "上傳患部／外觀追蹤照片"}</span>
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
                    disabled={!diaryForm.summary.trim()}
                    onClick={handleSaveDiary}
                    className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-40"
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

          {/* Date + Time Capsule Selector (distinguishes same-day entries!) */}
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
                      {d.tags[0] || "居家觀察"}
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
                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        { k: "精神狀態", v: currentDiary.mood },
                        { k: "食慾表現", v: currentDiary.appetite },
                        { k: "飲水狀況", v: currentDiary.waterIntake },
                      ].map((cell) => (
                        <div key={cell.k} className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3">
                          <span className="text-[10px] text-slate-400 block mb-0.5">{cell.k}</span>
                          <span className="font-semibold text-slate-900">{cell.v}</span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div
                        className={`rounded-xl border p-3 ${
                          urination.isAbnormal
                            ? "bg-amber-50/60 border-amber-200/80"
                            : "bg-slate-50/80 border-slate-200/70"
                        }`}
                      >
                        <span className="text-[10px] text-slate-400 block mb-0.5">排尿觀察</span>
                        <span
                          className={`font-semibold block ${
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
                        className={`rounded-xl border p-3 ${
                          defecation.isAbnormal
                            ? "bg-amber-50/60 border-amber-200/80"
                            : "bg-slate-50/80 border-slate-200/70"
                        }`}
                      >
                        <span className="text-[10px] text-slate-400 block mb-0.5">排便觀察</span>
                        <span
                          className={`font-semibold block ${
                            defecation.isAbnormal ? "text-amber-900" : "text-slate-900"
                          }`}
                        >
                          {defecation.status}
                        </span>
                        {defecation.note && (
                          <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                            {defecation.note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <p className="text-sm leading-relaxed text-slate-700">{currentDiary.summary}</p>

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
                    <p className="text-xs font-semibold text-slate-900">患部／外觀追蹤照片</p>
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

              {/* IME-Safe Two-Way Clinic Comments */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-brand-700" strokeWidth={1.75} />
                  醫病雙向留言紀錄（獸醫師端可即時檢視並回覆）
                </p>

                <div className="space-y-2">
                  {currentDiary.messages.length === 0 && (
                    <p className="text-xs text-slate-400">尚無留言紀錄。</p>
                  )}
                  {currentDiary.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3.5 text-xs ${
                        m.senderRole === "owner"
                          ? "bg-slate-50 border border-slate-200/70 text-slate-800 ml-4"
                          : "bg-brand-50/60 border border-brand-200/70 text-slate-900 mr-4"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold flex items-center gap-1.5">
                          {m.senderName}
                          {m.senderRole !== "owner" && (
                            <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[9px] font-medium text-white">
                              院所端
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">{m.timestamp}</span>
                      </div>
                      <p className="leading-relaxed text-slate-700">{m.content}</p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onCompositionStart={() => setIsComposingReply(true)}
                    onCompositionEnd={() => setIsComposingReply(false)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !isComposingReply &&
                        !e.nativeEvent.isComposing &&
                        e.keyCode !== 229
                      ) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="輸入留言內容（支援注音選字，按 Enter 或點擊送出）..."
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSendMessage}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-white hover:bg-slate-800 transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <div className="rounded-2xl bg-white p-10 text-center space-y-1.5 border border-slate-200/80">
              <p className="text-sm font-semibold text-slate-800">尚無健康日記紀錄</p>
              <p className="text-xs text-slate-500">點擊上方「新增今日觀察」開始記錄。</p>
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: BLOOD TEST TRACKER (Offline OCR + Species Refs + Full Table) === */}
      {subTab === "blood" && (
        <div className="space-y-5">
          <DisclaimerBanner compact label="血檢趨勢整理・參考區間以原始檢驗報告記載為準・非診斷" />

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Clinical Pathology ・ {activePet.species === "cat" ? "貓物種參考範圍" : "犬物種參考範圍"}
                </p>
                <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                  {activePet.name}・血檢報告追蹤
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200/70 text-xs">
                  <button
                    onClick={() => setBloodViewMode("trend")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      bloodViewMode === "trend" ? "bg-white text-slate-950 shadow-hairline" : "text-slate-500"
                    }`}
                  >
                    單項趨勢圖
                  </button>
                  <button
                    onClick={() => setBloodViewMode("table")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                      bloodViewMode === "table" ? "bg-white text-slate-950 shadow-hairline" : "text-slate-500"
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    單次完整報告表
                  </button>
                </div>
                <button
                  onClick={openNewLabForm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  新增血檢紀錄（離線 OCR／手動）
                </button>
              </div>
            </div>

            {/* Lab Form with Real Client-Side Tesseract.js Offline OCR */}
            {showLabForm && (
              <div className="rounded-xl border border-brand-600/35 bg-brand-50/30 p-4 sm:p-5 space-y-4 animate-fade">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-950">
                      {editingReportId ? "編輯血檢報告" : "新增血檢報告（支援免費本機離線 OCR 自動抓數值）"}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      預填之參考區間依「{activePet.species === "cat" ? "貓" : "犬"}」一般範圍提供，請務必對照原報告修正。
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 transition">
                    <ScanText className="h-3.5 w-3.5" />
                    <span>{ocrRunning ? `離線 OCR 辨識中 ${ocrProgress}%` : "上傳報告照並執行離線 OCR"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={ocrRunning}
                      onChange={handleLabPhotoAndOcr}
                      className="hidden"
                    />
                  </label>
                </div>

                {ocrRunning && (
                  <div className="rounded-lg bg-white border border-brand-200 p-3 flex items-center gap-2.5 text-xs text-brand-900">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-700 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold">正在於您的瀏覽器本機執行 Tesseract 離線文字辨識（圖片不上傳外網）...</p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-brand-700 transition-all"
                          style={{ width: `${Math.max(10, ocrProgress)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {labPhotoRef && (
                  <div className="flex items-start gap-3 rounded-lg bg-white border border-slate-200 p-2.5">
                    <StoredImage
                      photoRef={labPhotoRef}
                      alt="血檢原圖"
                      onClick={(url) => setZoomPhotoUrl(url)}
                      className="h-16 w-16 rounded object-cover cursor-zoom-in border border-slate-200 shrink-0"
                    />
                    <div className="text-[11px] text-slate-600 space-y-1 min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">原始血檢報告影像（點擊放大核對）</p>
                      {ocrRawText && (
                        <details className="text-[10px] text-slate-500">
                          <summary className="cursor-pointer font-medium text-brand-700">
                            檢視離線 OCR 原始辨識文字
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
                    <label className="block text-slate-500 mb-1">採樣日期</label>
                    <input
                      type="date"
                      value={labDate}
                      onChange={(e) => setLabDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">檢驗院所／來源名稱</label>
                    <input
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={metricToAdd}
                    onChange={(e) => setMetricToAdd(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  >
                    {SPECIES_LAB_PANEL.map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.code} — {m.name} ({m.unit})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddLabRow(metricToAdd)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                  >
                    + 加入此項目
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCustomLabRow}
                    className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-600 hover:text-slate-900"
                  >
                    + 自訂其他項目
                  </button>
                </div>

                <div className="space-y-2">
                  {labDraftRows.map((row, idx) => (
                    <div
                      key={row.code + idx}
                      className="grid grid-cols-12 gap-2 items-center rounded-lg bg-white border border-slate-200/80 p-2 text-xs"
                    >
                      <input
                        value={row.name}
                        onChange={(e) =>
                          setLabDraftRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                          )
                        }
                        className="col-span-4 rounded border border-slate-200 px-2 py-1.5 font-medium"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="數值"
                        value={row.value}
                        onChange={(e) =>
                          setLabDraftRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                          )
                        }
                        className="col-span-3 rounded border border-brand-500/60 bg-brand-50/30 px-2 py-1.5 font-semibold tabular-nums"
                      />
                      <input
                        value={row.unit}
                        onChange={(e) =>
                          setLabDraftRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                          )
                        }
                        placeholder="單位"
                        className="col-span-2 rounded border border-slate-200 px-2 py-1.5 text-[11px]"
                      />
                      <div className="col-span-2 flex items-center gap-1 text-[10px] text-slate-500 tabular-nums">
                        <input
                          value={row.refLow}
                          onChange={(e) =>
                            setLabDraftRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, refLow: e.target.value } : r))
                            )
                          }
                          className="w-1/2 rounded border border-slate-200 px-1 py-1 text-center"
                          title="參考下限"
                        />
                        <span>-</span>
                        <input
                          value={row.refHigh}
                          onChange={(e) =>
                            setLabDraftRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, refHigh: e.target.value } : r))
                            )
                          }
                          className="w-1/2 rounded border border-slate-200 px-1 py-1 text-center"
                          title="參考上限"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setLabDraftRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={labVerified}
                    onChange={(e) => setLabVerified(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  已核對原始檢驗報告之數值、單位與參考區間無誤
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      setShowLabForm(false);
                      setEditingReportId(null);
                    }}
                    className="rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:bg-white"
                  >
                    取消
                  </button>
                  <button
                    disabled={!labVerified}
                    onClick={handleConfirmLabRecord}
                    className="rounded-lg bg-brand-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-40"
                  >
                    {editingReportId ? "儲存血檢修改" : "確認並新增血檢紀錄"}
                  </button>
                </div>
              </div>
            )}

            {/* VIEW A: SINGLE-METRIC TREND CHART */}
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
                      偵測到不同次報告的單位不一致（如 mg/dL 與 mmol/L），不同單位之數值不宜直接混比，請切至「單次完整報告表」核對各次原始單位。
                    </span>
                  </div>
                )}

                {activeMetric && (
                  <div className="rounded-xl bg-slate-50/70 p-4 border border-slate-200/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                      <span className="font-semibold text-slate-900">
                        {activeMetric.name}（{activeMetric.unit}）
                      </span>
                      <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full tabular-nums">
                        報告參考區間 {activeMetric.refLow} – {activeMetric.refHigh} {activeMetric.unit}
                      </span>
                    </div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#64748B" }} domain={["auto", "auto"]} />
                          <Tooltip
                            contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                            formatter={(val: number) => [`${val} ${activeMetric.unit}`, activeMetric.name]}
                            labelFormatter={(label) => `採樣日期：${label}`}
                          />
                          <ReferenceArea
                            y1={activeMetric.refLow}
                            y2={activeMetric.refHigh}
                            fill="#10B981"
                            fillOpacity={0.1}
                          />
                          <Line
                            type="monotone"
                            dataKey="value"
                            stroke="#0F766E"
                            strokeWidth={2.5}
                            dot={{ r: 4.5, fill: "#0F766E", strokeWidth: 2, stroke: "#fff" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-amber-950">
                    最近一次報告「建議與獸醫師討論的項目」（僅比對報告區間，不作疾病判讀）
                  </p>
                  {discussItems.length === 0 ? (
                    <p className="text-xs text-slate-600">最近一次報告項目皆位於參考區間內。</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {discussItems.map((m) => (
                        <div
                          key={m.code}
                          className="rounded-lg bg-white border border-amber-200 px-3 py-1.5 text-xs tabular-nums"
                        >
                          <span className="font-semibold text-slate-900">{m.name}</span>
                          <span className="font-semibold text-amber-800 ml-1.5">
                            {m.value} {m.unit}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            (參考 {m.refLow}–{m.refHigh})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* VIEW B: FULL SINGLE-REPORT CLINICAL TABLE + EDIT / DELETE */}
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
                        <div className="font-semibold tabular-nums">{rep.date}</div>
                        <div className={`text-[10px] ${activeReport?.id === rep.id ? "text-slate-300" : "text-slate-400"}`}>
                          {rep.metrics.length} 項・{rep.sourceType}
                        </div>
                      </button>
                    ))}
                </div>

                {activeReport && (
                  <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 text-xs">
                      <div>
                        <span className="font-semibold text-slate-950 tabular-nums">{activeReport.date}</span>
                        <span className="mx-2 text-slate-300">/</span>
                        <span className="text-slate-700">{activeReport.labName}</span>
                        <span className="ml-2 text-[11px] text-slate-400">({activeReport.verifiedBy})</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {activeReport.photoRef && (
                          <StoredImage
                            photoRef={activeReport.photoRef}
                            alt="原圖"
                            onClick={(url) => setZoomPhotoUrl(url)}
                            className="h-7 w-7 rounded object-cover border border-slate-300 cursor-zoom-in"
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

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-white border-b border-slate-100 text-[11px] text-slate-400">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold">檢驗項目</th>
                            <th className="px-4 py-2.5 font-semibold">數值</th>
                            <th className="px-4 py-2.5 font-semibold">單位</th>
                            <th className="px-4 py-2.5 font-semibold">報告參考區間</th>
                            <th className="px-4 py-2.5 font-semibold">標記</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                          {activeReport.metrics.map((m) => {
                            const high = m.value > m.refHigh;
                            const low = m.value < m.refLow;
                            const flagged = high || low;
                            return (
                              <tr key={m.code} className={flagged ? "bg-amber-50/40" : ""}>
                                <td className="px-4 py-2.5 font-semibold text-slate-900">{m.name}</td>
                                <td className={`px-4 py-2.5 font-semibold ${flagged ? "text-amber-800" : "text-slate-900"}`}>
                                  {m.value}
                                </td>
                                <td className="px-4 py-2.5 text-slate-500">{m.unit}</td>
                                <td className="px-4 py-2.5 text-slate-500">
                                  {m.refLow} – {m.refHigh}
                                </td>
                                <td className="px-4 py-2.5">
                                  {flagged ? (
                                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                      {high ? "高於區間" : "低於區間"}・建議與獸醫師討論
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-emerald-700">區間內</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {petReports.length === 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-800">尚無血檢報告紀錄</p>
                <p className="text-xs text-slate-500">
                  點擊右上角「新增血檢紀錄」上傳報告照進行離線 OCR 或手動填入數值。
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* === TAB 3: CLINIC VISITS === */}
      {subTab === "visits" && (
        <div className="space-y-4">
          <DisclaimerBanner compact label="結構化就診史與授權分享" />

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={visitSearch}
                onChange={(e) => setVisitSearch(e.target.value)}
                placeholder="搜尋院所名稱、主訴或診療備註..."
                className="w-full rounded-xl border border-slate-200/90 bg-white pl-10 pr-4 py-2.5 text-xs focus:border-brand-700 focus:outline-none shadow-hairline"
              />
            </div>
            <button
              onClick={() => setShowNewVisit((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              新增就診紀錄
            </button>
          </div>

          {showNewVisit && (
            <form
              onSubmit={handleSaveNewVisit}
              className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-3 text-xs animate-fade"
            >
              <h4 className="text-sm font-semibold text-slate-950">登錄就診紀錄</h4>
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
                    placeholder="例如：王醫師"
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
              <p className="text-sm font-semibold text-slate-800">尚無就診紀錄</p>
              <p className="text-xs text-slate-500">點擊右上角「新增就診紀錄」建立時間軸。</p>
            </div>
          ) : (
            <div className="space-y-3">
              {petVisits.map((v) => (
                <section
                  key={v.id}
                  className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-brand-700 tabular-nums">{v.date}</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-sm font-semibold text-slate-950">{v.clinicName}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {v.vetName}・主訴：{v.chiefComplaint}
                      </p>
                    </div>
                    {v.nextFollowUpDate && (
                      <span className="rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-medium text-amber-800 tabular-nums">
                        建議回診 {v.nextFollowUpDate}
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 p-3.5 text-xs text-slate-600 space-y-1.5">
                    <p>
                      <span className="font-semibold text-slate-900">院所備註：</span>
                      {v.clinicalNotes}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900">照護指示：</span>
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

      {/* Modals */}
      {viewingHandover && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-950">急診交接單回寫明細</h3>
              <button onClick={() => setViewingHandover(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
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
        </div>
      )}

      {sharingVisit && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-950">跨院授權分享摘要</h3>
              <button onClick={() => setSharingVisit(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <p><strong>毛孩：</strong>{activePet.name}（{activePet.breed}／{activePet.ageYears}歲）</p>
              <p><strong>日期與院所：</strong>{sharingVisit.date}｜{sharingVisit.clinicName}</p>
              <p><strong>主訴：</strong>{sharingVisit.chiefComplaint}</p>
              <p><strong>備註：</strong>{sharingVisit.clinicalNotes}</p>
              <p><strong>照護指示：</strong>{sharingVisit.careInstructions}</p>
            </div>
            <button
              onClick={() => handleCopyVisitShare(sharingVisit)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {copiedVisit ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedVisit ? "已複製摘要，可直接貼給他院獸醫師" : "一鍵複製純文字摘要"}
            </button>
            <DisclaimerBanner compact />
          </div>
        </div>
      )}

      {zoomPhotoUrl && (
        <div
          onClick={() => setZoomPhotoUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 cursor-zoom-out"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomPhotoUrl}
            alt="放大檢視"
            className="max-h-[85vh] max-w-full rounded-2xl shadow-2xl border border-white/10"
          />
        </div>
      )}
    </div>
  );
}
