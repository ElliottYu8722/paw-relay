"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  Clock,
  Pencil,
  Play,
  Plus,
  Settings2,
  Square,
  Syringe,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BreathingCounter, BreathingTrendChart } from "@/components/BreathingCounter";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { Modal, PhotoLightbox } from "@/components/Modal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { StoredImage } from "@/components/StoredImage";
import { TRACKER_TEMPLATES, TrackerTemplate } from "@/data/trackerTemplates";
import { saveImageToDb } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import {
  BreathState,
  breathStateLabel,
  isRespiratoryRateTracker,
  respiratoryMetricKey,
  toBreathChartRows,
} from "@/lib/breathingRate";
import { getLocalTime, getLocalToday, useAppStore } from "@/lib/store";
import { CareTracker, TrackerMetricDef } from "@/types/pet";

const DURATION_QUICK_PRESETS = [
  { label: "約 30 秒", min: "0", sec: "30" },
  { label: "約 1 分鐘", min: "1", sec: "0" },
  { label: "約 2 分鐘", min: "2", sec: "0" },
  { label: "約 3 分鐘", min: "3", sec: "0" },
  { label: "≥ 5 分鐘（紅燈）", min: "5", sec: "0", urgent: true },
];

export function CareTrackersView() {
  const {
    activePet,
    setOwnerTab,
    careTrackers,
    trackerEntries,
    addCareTracker,
    updateCareTracker,
    deleteCareTracker,
    addTrackerEntry,
    deleteTrackerEntry,
    showToast,
    breathingCounterToken,
  } = useAppStore();

  const petTrackers = useMemo(
    () => (activePet ? careTrackers.filter((t) => t.petId === activePet.id) : []),
    [careTrackers, activePet]
  );

  const [selectedTrackerId, setSelectedTrackerId] = useState<string>("");
  const activeTracker: CareTracker | null =
    petTrackers.find((t) => t.id === selectedTrackerId) || petTrackers[0] || null;

  // Create / Edit Tracker Modal / Builder State
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingTrackerId, setEditingTrackerId] = useState<string | null>(null);
  const [builderStep, setBuilderStep] = useState<"templates" | "customize">("templates");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftTag, setDraftTag] = useState("自訂追蹤");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftModules, setDraftModules] = useState({
    metrics: true,
    events: false,
    treatment: false,
    photos: true,
  });
  const [draftMetrics, setDraftMetrics] = useState<TrackerMetricDef[]>([
    { key: "m1", label: "主要追蹤數值", unit: "cm" },
  ]);
  const [draftTreatLabel, setDraftTreatLabel] = useState("處置／用藥執行");
  const [draftTreatSubstance, setDraftTreatSubstance] = useState("");
  const [draftTreatDose, setDraftTreatDose] = useState("");
  const [draftSyringeSpec, setDraftSyringeSpec] = useState<
    "U-40 專用針筒" | "U-100 專用針筒" | "不適用（口服／外用）" | "皮下輸液套"
  >("不適用（口服／外用）");
  const [draftTreatSlots, setDraftTreatSlots] = useState("08:00 早, 20:00 晚");
  const [draftCustomSlotTime, setDraftCustomSlotTime] = useState("12:00");
  const [draftTreatSites, setDraftTreatSites] = useState("不適用, 左肩胛, 右肩胛, 左側腹, 右側腹");
  const [draftAskFed, setDraftAskFed] = useState(false);
  const [draftRedFlags, setDraftRedFlags] = useState("");

  // Active Tracker UI state
  const [selectedMetricKey, setSelectedMetricKey] = useState<string>("");
  const [showTargetEditor, setShowTargetEditor] = useState(false);
  const [targetEditLow, setTargetEditLow] = useState("");
  const [targetEditHigh, setTargetEditHigh] = useState("");
  const [checkedRedFlags, setCheckedRedFlags] = useState<string[]>([]);
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);
  const [dupAlert, setDupAlert] = useState<{ by: string; at: string; slot: string } | null>(null);

  // Entry forms inside active tracker
  const [metricInputValues, setMetricInputValues] = useState<Record<string, string>>({});
  const [metricContext, setMetricContext] = useState("");
  const [metricNote, setMetricNote] = useState("");

  // Treatment entry form (with owner-selectable actual execution date & time!)
  const [treatDate, setTreatDate] = useState(getLocalToday());
  const [treatTime, setTreatTime] = useState(getLocalTime());
  const [treatSlot, setTreatSlot] = useState("");
  const [treatSubstance, setTreatSubstance] = useState("");
  const [treatDose, setTreatDose] = useState("");
  const [treatSyringe, setTreatSyringe] = useState<string>("不適用（口服／外用）");
  const [treatSite, setTreatSite] = useState("");
  const [treatFed, setTreatFed] = useState(true);

  // Seizure / Event primary manual time & duration inputs (replaces unrealistic primary stopwatch!)
  const [eventDate, setEventDate] = useState(getLocalToday());
  const [eventTime, setEventTime] = useState(getLocalTime());
  const [durationMinInput, setDurationMinInput] = useState("1");
  const [durationSecInput, setDurationSecInput] = useState("0");
  const [eventObs, setEventObs] = useState("");
  const [eventRecoveryMin, setEventRecoveryMin] = useState("");
  const [eventTrigger, setEventTrigger] = useState("");
  const [eventCluster, setEventCluster] = useState(false);

  // Secondary optional helper stopwatch
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Photo entry form
  const [photoNote, setPhotoNote] = useState("");
  const [counterOpen, setCounterOpen] = useState(false);
  const [breathFilter, setBreathFilter] = useState<"all" | BreathState>("all");
  const [manualBreathState, setManualBreathState] = useState<BreathState>("asleep");
  const seenBreathToken = useRef(0);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setElapsedSec((s) => {
        const next = s + 1;
        setDurationMinInput(String(Math.floor(next / 60)));
        setDurationSecInput(String(next % 60));
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!activeTracker) return;
    setCheckedRedFlags([]);
    setSelectedMetricKey(activeTracker.metricDefs[0]?.key || "");
    setMetricInputValues({});
    setMetricContext("");
    setMetricNote("");
    setShowTargetEditor(false);
    setTreatDate(getLocalToday());
    setTreatTime(getLocalTime());
    setEventDate(getLocalToday());
    setEventTime(getLocalTime());
    if (activeTracker.treatmentDef) {
      setTreatSlot(activeTracker.treatmentDef.slots[0] || "今日執行");
      setTreatSubstance(activeTracker.treatmentDef.defaultSubstance);
      setTreatDose(activeTracker.treatmentDef.defaultDose);
      setTreatSyringe(activeTracker.treatmentDef.syringeSpec || "不適用（口服／外用）");
      setTreatSite(activeTracker.treatmentDef.sites?.[0] || "");
    }
  }, [activeTracker?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!breathingCounterToken || breathingCounterToken === seenBreathToken.current) return;
    const tracker = petTrackers.find((item) => isRespiratoryRateTracker(item));
    if (!tracker) return;
    seenBreathToken.current = breathingCounterToken;
    setSelectedTrackerId(tracker.id);
    const key = respiratoryMetricKey(tracker);
    if (key) setSelectedMetricKey(key);
    setCounterOpen(true);
  }, [breathingCounterToken, petTrackers]);

  const activeEntries = useMemo(
    () =>
      activeTracker
        ? trackerEntries.filter((e) => e.trackerId === activeTracker.id)
        : [],
    [trackerEntries, activeTracker]
  );

  const metricEntriesAsc = useMemo(
    () =>
      activeEntries
        .filter((e) => e.entryType === "metric")
        .slice()
        .reverse(),
    [activeEntries]
  );

  const treatmentEntries = useMemo(
    () => activeEntries.filter((e) => e.entryType === "treatment"),
    [activeEntries]
  );

  const eventEntries = useMemo(
    () => activeEntries.filter((e) => e.entryType === "event"),
    [activeEntries]
  );

  const photoEntries = useMemo(
    () => activeEntries.filter((e) => e.photoRef),
    [activeEntries]
  );

  if (!activePet) {
    return <NoPetOnboarding contextTitle="長期照護與自訂追蹤計畫" />;
  }

  const activeMetricDef =
    activeTracker?.metricDefs.find((m) => m.key === selectedMetricKey) ||
    activeTracker?.metricDefs[0];

  const chartData = activeMetricDef
    ? metricEntriesAsc
        .filter((e) => e.values && e.values[activeMetricDef.key] !== undefined)
        .map((e) => ({
          label: `${e.date.slice(5)} ${e.time}`,
          value: e.values![activeMetricDef.key],
          context: e.contextNote || "",
        }))
    : [];

  const respKey = activeTracker ? respiratoryMetricKey(activeTracker) : null;
  const isRespMetric = Boolean(respKey && activeMetricDef?.key === respKey);
  const breathRows = isRespMetric
    ? toBreathChartRows(
        metricEntriesAsc
          .filter((entry) => entry.values && entry.values[respKey!] !== undefined)
          .map((entry) => ({
            label: `${entry.date.slice(5)} ${entry.time}`,
            bpm: entry.values![respKey!],
            state: entry.breathState,
          }))
      )
    : [];

  const saveBreathReading = (reading: {
    state: BreathState;
    bpm: number;
    tapCount: number;
    durationSec: 30 | 60;
  }) => {
    if (!activeTracker || !respKey) return;
    setManualBreathState(reading.state);
    setMetricInputValues((prev) => ({
      ...prev,
      [respKey]: String(reading.bpm),
    }));
    setMetricNote(`${reading.tapCount} 次／${reading.durationSec} 秒`);
    showToast(
      `已自動帶入每分鐘 ${reading.bpm} 次`,
      "可直接手動修改數值，體重與量測條件皆為選填，確認後點「新增紀錄」儲存。"
    );
  };

  const openCreateBuilder = () => {
    setEditingTrackerId(null);
    setBuilderStep("templates");
    setShowBuilder(true);
  };

  const openEditTracker = (tracker: CareTracker) => {
    setEditingTrackerId(tracker.id);
    setDraftTitle(tracker.title);
    setDraftTag(tracker.categoryTag);
    setDraftDesc(tracker.description || "");
    setDraftModules({ ...tracker.modules });
    setDraftMetrics(
      tracker.metricDefs.length > 0
        ? tracker.metricDefs.map((m) => ({ ...m }))
        : tracker.modules.metrics
        ? [{ key: `m-${Date.now()}`, label: "", unit: "" }]
        : []
    );
    if (tracker.treatmentDef) {
      setDraftTreatLabel(tracker.treatmentDef.label);
      setDraftTreatSubstance(tracker.treatmentDef.defaultSubstance);
      setDraftTreatDose(tracker.treatmentDef.defaultDose);
      setDraftSyringeSpec(tracker.treatmentDef.syringeSpec || "不適用（口服／外用）");
      setDraftTreatSlots(tracker.treatmentDef.slots.join(", "));
      setDraftTreatSites((tracker.treatmentDef.sites || []).join(", "));
      setDraftAskFed(Boolean(tracker.treatmentDef.askFedBefore));
    } else {
      setDraftTreatLabel("處置／治療執行");
      setDraftTreatSubstance("");
      setDraftTreatDose("");
      setDraftSyringeSpec("不適用（口服／外用）");
      setDraftTreatSlots("08:00 早, 20:00 晚");
      setDraftTreatSites("");
      setDraftAskFed(false);
    }
    setDraftRedFlags(tracker.redFlagChecklist.join("\n"));
    setBuilderStep("customize");
    setShowBuilder(true);
  };

  const loadTemplateIntoBuilder = (tpl: TrackerTemplate) => {
    setEditingTrackerId(null);
    setDraftTitle(tpl.templateId === "tpl-blank" ? "" : tpl.title);
    setDraftTag(tpl.categoryTag);
    setDraftDesc(tpl.description || "");
    setDraftModules({ ...tpl.modules });
    setDraftMetrics(tpl.metricDefs.map((m) => ({ ...m })));
    if (tpl.treatmentDef) {
      setDraftTreatLabel(tpl.treatmentDef.label);
      setDraftTreatSubstance(tpl.treatmentDef.defaultSubstance);
      setDraftTreatDose(tpl.treatmentDef.defaultDose);
      setDraftSyringeSpec(tpl.treatmentDef.syringeSpec || "不適用（口服／外用）");
      setDraftTreatSlots(tpl.treatmentDef.slots.join(", "));
      setDraftTreatSites((tpl.treatmentDef.sites || []).join(", "));
      setDraftAskFed(Boolean(tpl.treatmentDef.askFedBefore));
    } else {
      setDraftTreatLabel("處置／治療執行");
      setDraftTreatSubstance("");
      setDraftTreatDose("");
      setDraftSyringeSpec("不適用（口服／外用）");
      setDraftTreatSlots("08:00 早, 20:00 晚");
      setDraftTreatSites("左肩胛, 右肩胛, 左側腹, 右側腹");
      setDraftAskFed(false);
    }
    setDraftRedFlags(tpl.redFlagChecklist.join("\n"));
    setBuilderStep("customize");
  };

  const handleSaveTracker = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;

    const cleanMetrics = draftModules.metrics
      ? draftMetrics
          .filter((m) => m.label.trim())
          .map((m, idx) => ({
            ...m,
            key: m.key || `m-${idx + 1}`,
            label: m.label.trim(),
            unit: m.unit.trim() || "-",
          }))
      : [];

    const slots = draftTreatSlots
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sites = draftTreatSites
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const flags = draftRedFlags
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const nextTreatmentDef = draftModules.treatment
      ? {
          label: draftTreatLabel.trim() || "處置執行",
          defaultSubstance: draftTreatSubstance.trim() || "依院所處方",
          defaultDose: draftTreatDose.trim() || "依院所劑量",
          syringeSpec: draftSyringeSpec,
          slots: slots.length ? slots : ["08:00 早"],
          sites: sites.length ? sites : undefined,
          askFedBefore: draftAskFed,
          preventDuplicate: true,
        }
      : undefined;

    if (editingTrackerId) {
      updateCareTracker(editingTrackerId, {
        title: draftTitle.trim(),
        categoryTag: draftTag.trim() || "自訂追蹤",
        description: draftDesc.trim() || undefined,
        modules: { ...draftModules },
        metricDefs: cleanMetrics,
        treatmentDef: nextTreatmentDef,
        redFlagChecklist: flags,
      });

      if (cleanMetrics.length > 0 && !cleanMetrics.some((m) => m.key === selectedMetricKey)) {
        setSelectedMetricKey(cleanMetrics[0].key);
      } else if (cleanMetrics.length === 0) {
        setSelectedMetricKey("");
      }

      if (nextTreatmentDef) {
        setTreatSlot(nextTreatmentDef.slots[0] || "今日執行");
        setTreatSubstance(nextTreatmentDef.defaultSubstance);
        setTreatDose(nextTreatmentDef.defaultDose);
        setTreatSyringe(nextTreatmentDef.syringeSpec || "不適用（口服／外用）");
        setTreatSite(nextTreatmentDef.sites?.[0] || "");
      }

      setCheckedRedFlags((prev) => prev.filter((f) => flags.includes(f)));
    } else {
      const newId = addCareTracker({
        petId: activePet.id,
        title: draftTitle.trim(),
        categoryTag: draftTag.trim() || "自訂追蹤",
        description: draftDesc.trim() || undefined,
        modules: { ...draftModules },
        metricDefs: cleanMetrics,
        treatmentDef: nextTreatmentDef,
        redFlagChecklist: flags,
      });
      setSelectedTrackerId(newId);
    }

    setShowBuilder(false);
    setEditingTrackerId(null);
    setBuilderStep("templates");
  };

  const handleLogMetric = () => {
    if (!activeTracker) return;
    const numericMap: Record<string, number> = {};
    for (const def of activeTracker.metricDefs) {
      const raw = metricInputValues[def.key];
      if (raw !== undefined && raw.trim() !== "" && !Number.isNaN(Number(raw))) {
        numericMap[def.key] = Number(raw);
      }
    }
    if (Object.keys(numericMap).length === 0) {
      showToast("請至少輸入一項數值", "填入本次量測數據後即可新增紀錄。", "amber");
      return;
    }
    const today = getLocalToday();
    const time = getLocalTime();
    const loggedResp = respKey !== null && numericMap[respKey] !== undefined;
    addTrackerEntry({
      trackerId: activeTracker.id,
      petId: activePet.id,
      date: today,
      time,
      timestamp: `${today} ${time}`,
      entryType: "metric",
      values: numericMap,
      breathState: loggedResp ? manualBreathState : undefined,
      contextNote: metricContext.trim() || undefined,
      note: metricNote.trim() || undefined,
    });
    setMetricInputValues({});
    setMetricContext("");
    setMetricNote("");
  };

  const handleLogTreatment = () => {
    if (!activeTracker) return;
    const chosenDate = treatDate || getLocalToday();
    const chosenTime = treatTime || getLocalTime();
    const res = addTrackerEntry({
      trackerId: activeTracker.id,
      petId: activePet.id,
      date: chosenDate,
      time: chosenTime,
      timestamp: `${chosenDate} ${chosenTime}`,
      entryType: "treatment",
      treatmentSlot: treatSlot,
      substance: treatSubstance.trim() || "依院所處方",
      dose: treatDose.trim() || "依醫囑",
      syringeSpec: treatSyringe,
      site: treatSite || undefined,
      fedBefore: activeTracker.treatmentDef?.askFedBefore ? treatFed : undefined,
    });
    if (res.duplicate) {
      setDupAlert({
        by: res.existingBy || "家人",
        at: res.existingAt || "稍早",
        slot: treatSlot,
      });
    }
  };

  const computedManualDurationSec = useMemo(() => {
    const mins = Math.max(0, Number(durationMinInput) || 0);
    const secs = Math.max(0, Number(durationSecInput) || 0);
    return Math.round(mins * 60 + secs);
  }, [durationMinInput, durationSecInput]);

  const handleLogEvent = () => {
    if (!activeTracker) return;
    setTimerRunning(false);
    const chosenDate = eventDate || getLocalToday();
    const chosenTime = eventTime || getLocalTime();
    const recMin =
      eventRecoveryMin.trim() !== "" && !Number.isNaN(Number(eventRecoveryMin))
        ? Number(eventRecoveryMin)
        : undefined;

    addTrackerEntry({
      trackerId: activeTracker.id,
      petId: activePet.id,
      date: chosenDate,
      time: chosenTime,
      timestamp: `${chosenDate} ${chosenTime}`,
      entryType: "event",
      durationSec: computedManualDurationSec > 0 ? computedManualDurationSec : undefined,
      recoveryMin: recMin,
      cluster24h: eventCluster,
      note: eventObs.trim() || "已記錄發作／異常事件觀察（事後輸入發作時間與時長）",
      triggerNote: eventTrigger.trim() || undefined,
    });
    setElapsedSec(0);
    setEventObs("");
    setEventRecoveryMin("");
    setEventTrigger("");
    setEventCluster(false);
  };

  const handleUploadTrackerPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeTracker) return;
    try {
      const dataUrl = await compressImageFile(file);
      const photoRef = await saveImageToDb(dataUrl);
      const today = getLocalToday();
      const time = getLocalTime();
      addTrackerEntry({
        trackerId: activeTracker.id,
        petId: activePet.id,
        date: today,
        time,
        timestamp: `${today} ${time}`,
        entryType: "photo",
        photoRef,
        note: photoNote.trim() || file.name,
      });
      setPhotoNote("");
    } catch {
      showToast("照片上傳失敗", "請重新選擇圖片檔。", "amber");
    }
  };

  const handleSaveTarget = () => {
    if (!activeTracker || !activeMetricDef) return;
    const nextDefs = activeTracker.metricDefs.map((m) =>
      m.key === activeMetricDef.key
        ? {
            ...m,
            targetLow: targetEditLow.trim() !== "" ? Number(targetEditLow) : undefined,
            targetHigh: targetEditHigh.trim() !== "" ? Number(targetEditHigh) : undefined,
          }
        : m
    );
    updateCareTracker(activeTracker.id, { metricDefs: nextDefs });
    setShowTargetEditor(false);
  };

  const formatDurationReadable = (sec?: number) => {
    if (!sec) return "";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m === 0) return `持續 ${s} 秒`;
    if (s === 0) return `持續 ${m} 分鐘`;
    return `持續 ${m} 分 ${s} 秒`;
  };

  return (
    <div className="space-y-4 animate-fade">
      {/* Compact Top Bar: User's Custom Trackers + Create New Tracker */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-hairline space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-950">
            {activePet.name}・照護追蹤計畫
          </h2>
          <button
            onClick={openCreateBuilder}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            新增計畫
          </button>
        </div>

        {petTrackers.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {petTrackers.map((t) => {
              const active = activeTracker?.id === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTrackerId(t.id)}
                  className={`rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 shadow-hairline"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <span className="font-semibold">{t.title}</span>
                  <span className={`ml-1.5 text-[10px] ${active ? "text-slate-300" : "text-slate-400"}`}>
                    {t.categoryTag}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-800">
              尚未替 {activePet.name} 建立追蹤計畫
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              可從常見臨床範本快速建立（心臟呼吸次數、糖尿病、腎病輸液、癲癇等）。
            </p>
            <button
              onClick={openCreateBuilder}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              建立第一個追蹤計畫
            </button>
          </div>
        )}
      </section>

      {/* ACTIVE TRACKER WORKSPACE */}
      {activeTracker && (
        <div className="space-y-5 animate-fade">
          {/* Tracker Info Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h3 className="text-base font-semibold text-slate-950">{activeTracker.title}</h3>
              {activeTracker.description && (
                <p className="text-xs text-slate-500 mt-0.5">{activeTracker.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isRespiratoryRateTracker(activeTracker) && (
                <button
                  type="button"
                  data-testid="open-breathing-counter"
                  onClick={() => {
                    const key = respiratoryMetricKey(activeTracker);
                    if (key) setSelectedMetricKey(key);
                    setCounterOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Timer className="h-3.5 w-3.5" />
                  {counterOpen ? "收合呼吸計數器" : "量呼吸次數"}
                </button>
              )}
              <button
                onClick={() => openEditTracker(activeTracker)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:text-slate-950 hover:border-slate-400 transition"
              >
                <Pencil className="h-3.5 w-3.5" />
                編輯計畫與給藥時段
              </button>
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      `確定要刪除「${activeTracker.title}」及其下所有已登錄的歷史紀錄嗎？此操作無法復原。`
                    )
                  ) {
                    deleteCareTracker(activeTracker.id);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-500 hover:text-rose-600 hover:border-rose-200 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                刪除此計畫
              </button>
            </div>
          </div>

          {/* Collapsible Red Flag Quick Check (stays compact until opened or checked) */}
          {activeTracker.redFlagChecklist.length > 0 && (
            <details
              open={checkedRedFlags.length > 0}
              className="rounded-2xl bg-white border border-slate-200/90 border-l-4 border-l-rose-600 px-4 py-3 shadow-hairline"
            >
              <summary className="cursor-pointer text-xs font-semibold text-slate-900 flex items-center justify-between gap-2 list-none">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" strokeWidth={1.75} />
                  紅燈警戒快篩（{activeTracker.redFlagChecklist.length} 項・符合任一項即建議急診）
                </span>
                {checkedRedFlags.length > 0 ? (
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    已勾選 {checkedRedFlags.length}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">點此展開檢查</span>
                )}
              </summary>
              <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {activeTracker.redFlagChecklist.map((sign) => {
                    const checked = checkedRedFlags.includes(sign);
                    return (
                      <button
                        key={sign}
                        onClick={() =>
                          setCheckedRedFlags((prev) =>
                            checked ? prev.filter((s) => s !== sign) : [...prev, sign]
                          )
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                          checked
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-300"
                        }`}
                      >
                        {sign}
                      </button>
                    );
                  })}
                </div>
                {checkedRedFlags.length > 0 && (
                  <div className="rounded-xl bg-rose-600 p-3 text-white flex flex-wrap items-center justify-between gap-2 animate-fade">
                    <span className="text-xs font-semibold">
                      已觸發警戒條件：建議立即聯絡獸醫師或改走急診分級
                    </span>
                    <button
                      onClick={() => setOwnerTab("triage")}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700"
                    >
                      前往急診分級 <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </details>
          )}

          {/* MODULE 1: NUMERIC METRICS & TREND CHART */}
          {activeTracker.modules.metrics && activeTracker.metricDefs.length > 0 && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-950">
                    {activeMetricDef?.label} 紀錄與趨勢
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isRespMetric
                      ? typeof activePet.restingRrAlertBpm === "number"
                        ? `獸醫師提醒值：${activePet.restingRrAlertBpm} ${activeMetricDef?.unit ?? ""}`
                        : "獸醫師尚未設定提醒值"
                      : activeMetricDef?.targetLow !== undefined || activeMetricDef?.targetHigh !== undefined
                      ? `醫師目標：${activeMetricDef?.targetLow ?? "—"} ～ ${
                          activeMetricDef?.targetHigh ?? "—"
                        } ${activeMetricDef?.unit}`
                      : "目標區間待獸醫師設定"}
                  </p>
                </div>
                {!isRespMetric && (
                <button
                  onClick={() => {
                    setTargetEditLow(
                      activeMetricDef?.targetLow !== undefined ? String(activeMetricDef.targetLow) : ""
                    );
                    setTargetEditHigh(
                      activeMetricDef?.targetHigh !== undefined ? String(activeMetricDef.targetHigh) : ""
                    );
                    setShowTargetEditor((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  設定醫師目標值
                </button>
                )}
              </div>

              {showTargetEditor && activeMetricDef && !isRespMetric && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-end gap-2.5 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">
                      目標下限 ({activeMetricDef.unit})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={targetEditLow}
                      onChange={(e) => setTargetEditLow(e.target.value)}
                      placeholder="可留空"
                      className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">
                      目標上限 ({activeMetricDef.unit})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={targetEditHigh}
                      onChange={(e) => setTargetEditHigh(e.target.value)}
                      placeholder="可留空"
                      className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 tabular-nums"
                    />
                  </div>
                  <button
                    onClick={handleSaveTarget}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-semibold text-white"
                  >
                    儲存目標區間
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {activeTracker.metricDefs.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => setSelectedMetricKey(m.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                      activeMetricDef?.key === m.key
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {m.label} ({m.unit})
                  </button>
                ))}
              </div>

              {isRespMetric && counterOpen && (
                <BreathingCounter threshold={activePet.restingRrAlertBpm} onSave={saveBreathReading} />
              )}

              <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs">
                {isRespMetric && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">量測狀態</span>
                    {(["asleep", "awake_rest"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setManualBreathState(option)}
                        className={`rounded-lg border px-2.5 py-1 font-semibold ${
                          manualBreathState === option
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        {breathStateLabel(option)}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {activeTracker.metricDefs.map((def) => {
                    const isOptionalSecondary =
                      (isRespMetric && def.key !== respKey) ||
                      def.unit.toLowerCase() === "kg";
                    return (
                      <div key={def.key}>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {def.label} ({def.unit})
                          {isOptionalSecondary && (
                            <span className="ml-1 text-slate-400">（選填）</span>
                          )}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={metricInputValues[def.key] || ""}
                          onChange={(e) =>
                            setMetricInputValues((prev) => ({ ...prev, [def.key]: e.target.value }))
                          }
                          placeholder={
                            isOptionalSecondary
                              ? `選填（${def.unit}）`
                              : isRespMetric && def.key === respKey
                              ? `量完自動帶入，可手動修改（${def.unit}）`
                              : `輸入 ${def.unit}`
                          }
                          className="w-full box-border rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums focus:bg-white focus:border-brand-700 focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={metricContext}
                    onChange={(e) => setMetricContext(e.target.value)}
                    placeholder="量測條件（選填，例：餐前、熟睡中、游標卡尺）"
                    className="box-border rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <div className="flex gap-2">
                    <input
                      value={metricNote}
                      onChange={(e) => setMetricNote(e.target.value)}
                      placeholder="補充備註（選填）"
                      className="flex-1 box-border rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    />
                    <button
                      onClick={handleLogMetric}
                      className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
                    >
                      新增紀錄
                    </button>
                  </div>
                </div>
              </div>

              {isRespMetric ? (
                <BreathingTrendChart
                  rows={breathRows}
                  unit={activeMetricDef?.unit || "次/分"}
                  threshold={activePet.restingRrAlertBpm}
                  filter={breathFilter}
                  onFilter={setBreathFilter}
                />
              ) : chartData.length > 0 && activeMetricDef ? (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#64748B" }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                        formatter={(v: number) => [`${v} ${activeMetricDef.unit}`, activeMetricDef.label]}
                      />
                      {activeMetricDef.targetLow !== undefined &&
                        activeMetricDef.targetHigh !== undefined && (
                          <ReferenceArea
                            y1={activeMetricDef.targetLow}
                            y2={activeMetricDef.targetHigh}
                            fill="#10B981"
                            fillOpacity={0.14}
                          />
                        )}
                      {activeMetricDef.targetLow === undefined &&
                        activeMetricDef.targetHigh !== undefined && (
                          <ReferenceLine
                            y={activeMetricDef.targetHigh}
                            stroke="#D97706"
                            strokeDasharray="4 4"
                          />
                        )}
                      {activeMetricDef.targetLow !== undefined &&
                        activeMetricDef.targetHigh === undefined && (
                          <ReferenceLine
                            y={activeMetricDef.targetLow}
                            stroke="#0F766E"
                            strokeDasharray="4 4"
                          />
                        )}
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
              ) : (
                <p className="text-xs text-slate-400 text-center py-6">
                  尚無「{activeMetricDef?.label}」數值紀錄，請於上方新增。
                </p>
              )}

              {metricEntriesAsc.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                  {metricEntriesAsc
                    .slice()
                    .reverse()
                    .slice(0, 6)
                    .map((e) => (
                      <div key={e.id} className="bg-white px-3.5 py-2.5 flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-semibold text-slate-900">{e.timestamp}</span>
                            {activeTracker.metricDefs.map((def) =>
                              e.values?.[def.key] !== undefined ? (
                                <span
                                  key={def.key}
                                  className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-brand-800"
                                >
                                  {def.label} {e.values[def.key]} {def.unit}
                                  {def.key === respKey && e.breathState
                                    ? `・${breathStateLabel(e.breathState)}`
                                    : ""}
                                </span>
                              ) : null
                            )}
                          </div>
                          {(e.contextNote || e.note) && (
                            <p className="text-[11px] text-slate-500">
                              {[e.contextNote, e.note].filter(Boolean).join(" ・ ")}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteTrackerEntry(e.id)}
                          aria-label="刪除此筆紀錄"
                          title="刪除此筆紀錄"
                          className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </section>
          )}

          {/* MODULE 2: TREATMENT / INTERVENTION EXECUTION (WITH OWNER-SELECTABLE DOSE TIME!) */}
          {activeTracker.modules.treatment && activeTracker.treatmentDef && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3.5">
              <div>
                <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                  <Syringe className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                  {activeTracker.treatmentDef.label}（由飼主自由選擇給藥／施打時間點＋防重複警示）
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  支援自選實際給藥時間點與排定時段；漏執行切勿自行加倍補打或補吃。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <input
                  value={treatSubstance}
                  onChange={(e) => setTreatSubstance(e.target.value)}
                  placeholder="藥品／輸液名稱"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                />
                <input
                  value={treatDose}
                  onChange={(e) => setTreatDose(e.target.value)}
                  placeholder="處方劑量／量（依醫囑）"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                />
                <select
                  value={treatSyringe}
                  onChange={(e) => setTreatSyringe(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-medium"
                >
                  <option value="不適用（口服／外用）">規格：不適用（口服／外用）</option>
                  <option value="U-40 專用針筒">規格：U-40 專用針筒（切勿與 U-100 混用）</option>
                  <option value="U-100 專用針筒">規格：U-100 專用針筒（切勿與 U-40 混用）</option>
                  <option value="皮下輸液套">規格：皮下輸液套</option>
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <select
                  value={treatSlot}
                  onChange={(e) => setTreatSlot(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-medium"
                >
                  {activeTracker.treatmentDef.slots.map((s) => (
                    <option key={s} value={s}>
                      班表：{s}
                    </option>
                  ))}
                </select>

                {/* Owner-selectable execution date & time */}
                <input
                  type="date"
                  value={treatDate}
                  onChange={(e) => setTreatDate(e.target.value)}
                  title="給藥日期"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2 tabular-nums"
                />
                <input
                  type="time"
                  value={treatTime}
                  onChange={(e) => setTreatTime(e.target.value)}
                  title="實際給藥時間點（飼主自選）"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-semibold tabular-nums"
                />

                {activeTracker.treatmentDef.sites && activeTracker.treatmentDef.sites.length > 0 && (
                  <select
                    value={treatSite}
                    onChange={(e) => setTreatSite(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                  >
                    {activeTracker.treatmentDef.sites.map((st) => (
                      <option key={st} value={st}>
                        部位：{st}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={handleLogTreatment}
                  className="rounded-lg bg-brand-700 px-3 py-2 font-semibold text-white hover:bg-brand-800 col-span-2 sm:col-span-1"
                >
                  依選定時間登錄
                </button>
              </div>

              {activeTracker.treatmentDef.askFedBefore && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={treatFed}
                    onChange={(e) => setTreatFed(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  確認執行處置前毛孩已正常進食
                </label>
              )}

              {treatmentEntries.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {treatmentEntries.slice(0, 6).map((e) => (
                    <div
                      key={e.id}
                      className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-xs flex flex-wrap justify-between gap-2 tabular-nums"
                    >
                      <span className="font-medium text-slate-900">
                        {e.date} {e.treatmentSlot}・{e.substance}（{e.dose}
                        {e.syringeSpec && e.syringeSpec !== "不適用（口服／外用）" ? `・${e.syringeSpec}` : ""}
                        {e.site && e.site !== "口服不適用" && e.site !== "不適用" ? `・${e.site}` : ""}
                        {e.fedBefore !== undefined ? `・${e.fedBefore ? "已進食" : "未進食"}` : ""}）
                      </span>
                      <div className="flex items-center gap-2 text-slate-500">
                        <span>
                          {e.recordedBy} 實際給藥 {e.time}
                        </span>
                        <button
                          onClick={() => deleteTrackerEntry(e.id)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* MODULE 3: SEIZURE / EVENT LOG — PRACTICAL MANUAL OCCURRENCE TIME & DURATION INPUT FIRST! */}
          {activeTracker.modules.events && (
            <section className="space-y-4">
              <div className="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-hairline space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                      Seizure & Event Time Log
                    </p>
                    <h4 className="text-base font-semibold text-slate-950 mt-0.5 flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-brand-700" />
                      癲癇發作／異常事件時間與持續時長登錄（安撫毛孩後事後填寫即可）
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      發作當下請優先保護毛孩頭部避免撞擊並錄影，無須急著開手機按碼錶；事後直接輸入<strong>發作時間點</strong>與<strong>估算持續分／秒</strong>即可。
                    </p>
                  </div>
                </div>

                {/* Primary Practical Inputs: Date + Occurrence Time + Duration (Minutes & Seconds + Quick Presets) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">發作日期</label>
                      <input
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        發作發生時間點
                      </label>
                      <input
                        type="time"
                        value={eventTime}
                        onChange={(e) => setEventTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        持續時間（分鐘）
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="180"
                        value={durationMinInput}
                        onChange={(e) => setDurationMinInput(e.target.value)}
                        placeholder="分"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        持續時間（秒數）
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={durationSecInput}
                        onChange={(e) => setDurationSecInput(e.target.value)}
                        placeholder="秒"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Quick Duration Chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">常見發作時長快選：</span>
                    {DURATION_QUICK_PRESETS.map((p) => {
                      const active =
                        durationMinInput === p.min && durationSecInput === p.sec;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setDurationMinInput(p.min);
                            setDurationSecInput(p.sec);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? p.urgent
                                ? "bg-rose-600 text-white border-rose-600"
                                : "bg-slate-900 text-white border-slate-900"
                              : p.urgent
                              ? "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                              : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  {computedManualDurationSec >= 300 && (
                    <div className="rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-semibold text-white flex flex-wrap items-center justify-between gap-2">
                      <span>
                        單次發作持續達 5 分鐘以上屬神經急診紅燈（癲癇重積風險），請立即聯絡獸醫師或前往 24H 急診！
                      </span>
                      <button
                        type="button"
                        onClick={() => setOwnerTab("triage")}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700"
                      >
                        開啟急診交接單
                      </button>
                    </div>
                  )}
                </div>

                {/* Observation, Recovery & Trigger Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <input
                    value={eventObs}
                    onChange={(e) => setEventObs(e.target.value)}
                    placeholder="發作外觀觀察（例：側倒、四肢划水抽動、流涎、失禁）"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <input
                    type="number"
                    min="0"
                    value={eventRecoveryMin}
                    onChange={(e) => setEventRecoveryMin(e.target.value)}
                    placeholder="發作後恢復清醒時間（分鐘，選填）"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                  />
                  <input
                    value={eventTrigger}
                    onChange={(e) => setEventTrigger(e.target.value)}
                    placeholder="可能誘因（選填，如鞭炮受驚、延遲給藥）"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={eventCluster}
                      onChange={(e) => setEventCluster(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    24 小時內發生 ≥ 2 次（叢集性發作警訊）
                  </label>
                  <button
                    type="button"
                    onClick={handleLogEvent}
                    className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 transition"
                  >
                    儲存發作時間與時長紀錄
                  </button>
                </div>

                {/* Optional Collapsed Helper Stopwatch */}
                <details className="rounded-xl border border-dashed border-slate-200 bg-slate-50/40 px-3.5 py-2.5 text-xs">
                  <summary className="cursor-pointer text-slate-500 font-medium inline-flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-slate-400" />
                    輔助碼錶（選用：若正好有多餘家人可協助計時，停止後會自動填入上方分／秒）
                  </summary>
                  <div className="mt-2.5 flex items-center justify-between gap-3 pt-2 border-t border-slate-200/60">
                    <span className="text-xl font-mono font-semibold text-slate-900 tabular-nums">
                      {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:
                      {String(elapsedSec % 60).padStart(2, "0")}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTimerRunning((r) => !r)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold text-white transition ${
                          timerRunning ? "bg-rose-600" : "bg-brand-700"
                        }`}
                      >
                        {timerRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {timerRunning ? "停止並帶入時長" : "開始輔助計時"}
                      </button>
                      {elapsedSec > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setTimerRunning(false);
                            setElapsedSec(0);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600"
                        >
                          歸零
                        </button>
                      )}
                    </div>
                  </div>
                </details>
              </div>

              {eventEntries.length > 0 && (
                <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-4">
                  <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-brand-700" />
                    歷史發作時間軸與持續時長統計
                  </h4>
                  {eventEntries.some((e) => e.durationSec) && (
                    <div className="h-40 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={eventEntries.slice().reverse()}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748B" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                          <Tooltip
                            contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                            formatter={(v: number) => [`${v} 秒`, "發作持續秒數"]}
                          />
                          <Bar dataKey="durationSec" fill="#0F766E" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                    {eventEntries.map((ev) => (
                      <div key={ev.id} className="bg-white p-3.5 flex justify-between gap-3">
                        <div className="space-y-1">
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {ev.timestamp}
                            {ev.durationSec ? ` ・ ${formatDurationReadable(ev.durationSec)}` : ""}
                            {ev.recoveryMin !== undefined ? ` ・ 恢復約 ${ev.recoveryMin} 分鐘` : ""}
                            {ev.cluster24h && (
                              <span className="ml-2 rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] text-rose-700">
                                24h 叢集
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600">{ev.note}</p>
                          {ev.triggerNote && (
                            <p className="text-[11px] text-slate-400">誘因備註：{ev.triggerNote}</p>
                          )}
                        </div>
                        <button
                          onClick={() => deleteTrackerEntry(ev.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* MODULE 4: APPEARANCE PHOTO TIMELINE */}
          {activeTracker.modules.photos && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                    <Camera className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                    外觀照片比對時間軸（團塊／眼部／傷口）
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    圖片安全存於本機 IndexedDB，點擊任一張可放大比對前後變化。
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <input
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                  placeholder="先輸入照片備註（選填，如：左頸淋巴結 2.1×1.5 cm、附尺規）"
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 transition">
                  <Camera className="h-3.5 w-3.5" />
                  <span>上傳外觀追蹤照</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadTrackerPhoto}
                    className="hidden"
                  />
                </label>
              </div>

              {photoEntries.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {photoEntries.map((pe) => (
                    <div
                      key={pe.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 overflow-hidden"
                    >
                      <StoredImage
                        photoRef={pe.photoRef}
                        alt={pe.note || "外觀追蹤照"}
                        onClick={(url) => setZoomPhotoUrl(url)}
                        className="h-32 w-full object-cover cursor-zoom-in"
                      />
                      <div className="p-2.5 text-[11px] flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 tabular-nums">{pe.date}</p>
                          <p className="text-slate-500 truncate">{pe.note}</p>
                        </div>
                        <button
                          onClick={() => deleteTrackerEntry(pe.id)}
                          className="text-slate-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 text-center py-4">
                  尚無外觀照片，建議拍攝時於旁放置小尺規以利後續大小比對。
                </p>
              )}
            </section>
          )}
          <DisclaimerBanner compact label="追蹤目標值與處置劑量請依主治獸醫師設定。" />
        </div>
      )}

      {/* CREATE / EDIT CUSTOM TRACKER BUILDER MODAL */}
      <Modal
        open={showBuilder}
        onClose={() => {
          setShowBuilder(false);
          setEditingTrackerId(null);
        }}
        maxWidthClass="max-w-xl"
        resetScrollKey={editingTrackerId ? `edit-${editingTrackerId}` : builderStep}
        eyebrow={
          editingTrackerId
            ? "Edit Care Tracker / 修改追蹤計畫設定"
            : builderStep === "templates"
            ? "Step 1 / 選擇範本或從零建立"
            : "Step 2 / 自訂您的追蹤指標與給藥時段"
        }
        title={editingTrackerId ? "編輯照護追蹤計畫" : "建立專屬照護追蹤計畫"}
        asForm={Boolean(editingTrackerId || builderStep === "customize")}
        onSubmit={handleSaveTracker}
        footer={
          editingTrackerId || builderStep === "customize" ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              {editingTrackerId ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowBuilder(false);
                    setEditingTrackerId(null);
                  }}
                  className="rounded-lg px-3 py-2 font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  取消
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setBuilderStep("templates")}
                  className="rounded-lg px-3 py-2 font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  返回選擇範本
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-800 transition"
              >
                <Check className="h-4 w-4" />
                {editingTrackerId ? "儲存計畫變更" : "建立追蹤計畫"}
              </button>
            </div>
          ) : undefined
        }
      >
        {!editingTrackerId && builderStep === "templates" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TRACKER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.templateId}
                type="button"
                onClick={() => loadTemplateIntoBuilder(tpl)}
                className={`rounded-xl border p-3.5 text-left transition space-y-1 ${
                  tpl.templateId === "tpl-blank"
                    ? "border-dashed border-brand-600 bg-brand-50/40 hover:bg-brand-50"
                    : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-950">{tpl.title}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 shrink-0">
                    {tpl.categoryTag}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">{tpl.description}</p>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">計畫名稱 *</label>
                <input
                  required
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="例：癲癇發作與抗癲癇藥追蹤、CKD 照護、心臟 SRR..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">科別／分類標籤</label>
                <input
                  value={draftTag}
                  onChange={(e) => setDraftTag(e.target.value)}
                  placeholder="例：神經科、內科"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">計畫描述（選填）</label>
              <input
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="簡述觀察重點或醫囑備註..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">要啟用哪些追蹤功能模組？</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { k: "metrics" as const, label: "數值曲線（自訂單位與目標線）" },
                  { k: "treatment" as const, label: "處置執行（飼主自選給藥時間點）" },
                  { k: "events" as const, label: "癲癇／事件時間與持續時長登錄" },
                  { k: "photos" as const, label: "外觀照片時間軸（傷口／團塊比對）" },
                ].map((mod) => (
                  <label
                    key={mod.k}
                    className={`flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer ${
                      draftModules[mod.k]
                        ? "border-slate-900 bg-slate-50 font-semibold text-slate-900"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={draftModules[mod.k]}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDraftModules((prev) => ({ ...prev, [mod.k]: checked }));
                        if (mod.k === "metrics" && checked && draftMetrics.length === 0) {
                          setDraftMetrics([{ key: `m-${Date.now()}`, label: "", unit: "" }]);
                        }
                      }}
                    />
                    {mod.label}
                  </label>
                ))}
              </div>
            </div>

            {draftModules.metrics && (
              <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">自訂數值指標、單位與目標上下限</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftMetrics((prev) => [
                        ...prev,
                        {
                          key: `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                          label: "",
                          unit: "",
                        },
                      ])
                    }
                    className="text-brand-700 font-semibold hover:underline"
                  >
                    + 新增一項指標
                  </button>
                </div>
                {draftMetrics.map((m, idx) => (
                  <div
                    key={m.key}
                    className="grid grid-cols-12 sm:grid-cols-[1fr_72px_86px_86px_28px] gap-1.5 items-center"
                  >
                    <input
                      value={m.label}
                      onChange={(e) =>
                        setDraftMetrics((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                        )
                      }
                      placeholder="指標名（如血糖）"
                      className="col-span-6 sm:col-span-1 rounded border border-slate-200 bg-white px-2 py-1.5 min-w-0"
                    />
                    <input
                      value={m.unit}
                      onChange={(e) =>
                        setDraftMetrics((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x))
                        )
                      }
                      placeholder="單位"
                      className="col-span-5 sm:col-span-1 rounded border border-slate-200 bg-white px-2 py-1.5 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setDraftMetrics((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 sm:hidden flex justify-center text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      step="0.1"
                      value={m.targetLow ?? ""}
                      onChange={(e) =>
                        setDraftMetrics((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  targetLow:
                                    e.target.value !== "" ? Number(e.target.value) : undefined,
                                }
                              : x
                          )
                        )
                      }
                      placeholder="下限"
                      className="col-span-6 sm:col-span-1 rounded border border-slate-200 bg-white px-2 py-1.5 tabular-nums min-w-0"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={m.targetHigh ?? ""}
                      onChange={(e) =>
                        setDraftMetrics((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  targetHigh:
                                    e.target.value !== "" ? Number(e.target.value) : undefined,
                                }
                              : x
                          )
                        )
                      }
                      placeholder="上限"
                      className="col-span-6 sm:col-span-1 rounded border border-slate-200 bg-white px-2 py-1.5 tabular-nums min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setDraftMetrics((prev) => prev.filter((_, i) => i !== idx))}
                      className="hidden sm:flex justify-center text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {draftModules.treatment && (
              <div className="space-y-2.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                <span className="font-semibold text-slate-900 block">
                  處置／給藥時間點設定（飼主可自選時間點加入）
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">處置名稱</label>
                    <input
                      value={draftTreatLabel}
                      onChange={(e) => setDraftTreatLabel(e.target.value)}
                      placeholder="如：抗癲癇口服藥、長效胰島素注射"
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">處置規格</label>
                    <select
                      value={draftSyringeSpec}
                      onChange={(e) =>
                        setDraftSyringeSpec(e.target.value as typeof draftSyringeSpec)
                      }
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="不適用（口服／外用）">不適用（口服／外用）</option>
                      <option value="U-40 專用針筒">U-40 專用針筒</option>
                      <option value="U-100 專用針筒">U-100 專用針筒</option>
                      <option value="皮下輸液套">皮下輸液套</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">預設藥品名稱</label>
                    <input
                      value={draftTreatSubstance}
                      onChange={(e) => setDraftTreatSubstance(e.target.value)}
                      placeholder="依院所處方填寫"
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">預設劑量</label>
                    <input
                      value={draftTreatDose}
                      onChange={(e) => setDraftTreatDose(e.target.value)}
                      placeholder="依醫囑填寫"
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5"
                    />
                  </div>
                </div>

                {/* Owner-selectable time picker to append slot */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] text-slate-500">
                    給藥／執行時間點（可用下方時間選擇器自訂加入，或逗號分隔編輯）
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="time"
                      value={draftCustomSlotTime}
                      onChange={(e) => setDraftCustomSlotTime(e.target.value)}
                      className="rounded border border-slate-200 bg-white px-2 py-1.5 font-semibold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!draftCustomSlotTime) return;
                        setDraftTreatSlots((prev) =>
                          prev.trim()
                            ? `${prev.trim()}, ${draftCustomSlotTime}`
                            : draftCustomSlotTime
                        );
                      }}
                      className="rounded bg-brand-700 px-3 py-1.5 font-semibold text-white"
                    >
                      ＋ 加入此時間點
                    </button>
                  </div>
                  <input
                    value={draftTreatSlots}
                    onChange={(e) => setDraftTreatSlots(e.target.value)}
                    placeholder="例：08:00 早, 20:00 晚"
                    className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">部位輪替（口服可留空）</label>
                  <input
                    value={draftTreatSites}
                    onChange={(e) => setDraftTreatSites(e.target.value)}
                    placeholder="例：左肩胛, 右肩胛, 左側腹, 右側腹"
                    className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={draftAskFed}
                    onChange={(e) => setDraftAskFed(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  執行處置前詢問是否已進食
                </label>
              </div>
            )}

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                自訂紅燈警戒清單（每行一項，選填）
              </label>
              <textarea
                rows={3}
                value={draftRedFlags}
                onChange={(e) => setDraftRedFlags(e.target.value)}
                placeholder="每行輸入一項獸醫師交代須立即就醫之警訊..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 focus:bg-white focus:border-brand-700 focus:outline-none"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Duplicate Treatment Prevention Modal */}
      <Modal
        open={Boolean(dupAlert)}
        onClose={() => setDupAlert(null)}
        borderClass="border-rose-200"
        headerIcon={<AlertOctagon className="h-5 w-5 text-rose-600" strokeWidth={1.75} />}
        eyebrow="高風險防呆：本時段已有完成紀錄"
        title="請勿重複執行處置"
        footer={
          <button
            type="button"
            onClick={() => setDupAlert(null)}
            className="w-full rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
          >
            我已了解，停止操作
          </button>
        }
      >
        {dupAlert && (
          <p className="rounded-xl bg-rose-50/80 border border-rose-200/80 p-3.5 text-xs text-rose-950 leading-relaxed">
            今日 <strong>{dupAlert.slot}</strong> 已由 <strong>{dupAlert.by}</strong> 於{" "}
            <strong className="tabular-nums">{dupAlert.at}</strong> 完成執行。請先與家人核對實際狀況並聯絡獸醫師，切勿重複施打或給藥。
          </p>
        )}
      </Modal>

      <PhotoLightbox url={zoomPhotoUrl} onClose={() => setZoomPhotoUrl(null)} />
    </div>
  );
}
