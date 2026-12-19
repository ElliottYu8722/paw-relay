"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertOctagon,
  ArrowRight,
  BookOpenCheck,
  Camera,
  Car,
  Check,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  MapPin,
  Paperclip,
  Phone,
  Plus,
  QrCode,
  RotateCcw,
  Send,
  ShieldCheck,
} from "lucide-react";
import { BreathingGuide } from "@/components/BreathingCounter";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { Modal } from "@/components/Modal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { QrMark } from "@/components/QrMark";
import { VoiceButton } from "@/components/VoiceButton";
import { isHeartRelatedEmergency } from "@/lib/breathingRate";
import { encodeShare } from "@/lib/share";
import { useAppStore } from "@/lib/store";
import {
  ATOMIC_VITAL_QUESTIONS,
  CATEGORY_LABELS,
  detectCategories,
  EMPTY_VITALS,
  evaluateTriageRuleEngine,
  getMultiCategoryQuestions,
  QUICK_SYMPTOM_CHIPS,
  toggleQuickSymptomChip,
  TRIAGE_PRESET_SCENARIOS,
  TriageCategory,
  VitalSignsSelection,
} from "@/lib/triageEngine";
import { SoapHandover, TriageLevel } from "@/types/pet";

const LEVEL_META: Record<
  TriageLevel,
  { dot: string; border: string; pill: string; title: string; label: string }
> = {
  red: {
    dot: "bg-rose-600",
    border: "border-l-rose-600",
    pill: "bg-rose-50 text-rose-700 border-rose-200",
    title: "text-rose-950",
    label: "紅燈・立即就醫行動",
  },
  amber: {
    dot: "bg-amber-500",
    border: "border-l-amber-500",
    pill: "bg-amber-50 text-amber-800 border-amber-200",
    title: "text-amber-950",
    label: "黃燈・盡速預約或電聯諮詢",
  },
  green: {
    dot: "bg-emerald-600",
    border: "border-l-emerald-600",
    pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
    title: "text-emerald-950",
    label: "綠燈・居家密切觀察",
  },
};

export function TriageView() {
  const {
    isDemoActive,
    activePet,
    meds,
    bloodTests,
    careTrackers,
    trackerEntries,
    handovers,
    saveHandover,
    jumpToVetJournal,
    openBreathingCounter,
    pendingDemoScenarioId,
    clearPendingDemoScenario,
    showToast,
  } = useAppStore();

  const [step, setStep] = useState<"input" | "questions" | "result">("input");
  const [symptomText, setSymptomText] = useState("");
  const [selectedChipIds, setSelectedChipIds] = useState<string[]>([]);
  const [otherComplaintNote, setOtherComplaintNote] = useState("");
  const [showOtherInput, setShowOtherInput] = useState(false);

  const [selectedCategories, setSelectedCategories] = useState<TriageCategory[]>([]);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaNote, setMediaNote] = useState<string>("");

  // Multi-select answers + per-question "Other" notes
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [otherSectionNotes, setOtherSectionNotes] = useState<Record<string, string>>({});
  const [expandedOtherIds, setExpandedOtherIds] = useState<Record<string, boolean>>({});

  const [vitals, setVitals] = useState<VitalSignsSelection>(EMPTY_VITALS);
  const [tempInput, setTempInput] = useState("");
  const [rrInput, setRrInput] = useState("");
  const [currentResult, setCurrentResult] = useState<SoapHandover | null>(null);
  const [copiedSoap, setCopiedSoap] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedDjCode, setCopiedDjCode] = useState(false);
  const symptomRef = useRef<HTMLTextAreaElement | null>(null);

  const autoCategories = useMemo(() => {
    const combinedText = `${symptomText} ${otherComplaintNote}`.trim();
    const detected = detectCategories(combinedText);
    if (selectedChipIds.includes("chip-other") && !detected.includes("other")) {
      return [...detected, "other" as TriageCategory];
    }
    return detected;
  }, [symptomText, otherComplaintNote, selectedChipIds]);

  const activeCategories = selectedCategories.length > 0 ? selectedCategories : autoCategories;

  const questions = useMemo(
    () => (activePet ? getMultiCategoryQuestions(activeCategories, activePet) : []),
    [activeCategories, activePet]
  );

  const activeMeds = useMemo(
    () =>
      activePet
        ? meds.filter((m) => m.petId === activePet.id && m.status === "active")
        : [],
    [meds, activePet]
  );

  const latestLabValues = useMemo(() => {
    if (!activePet) return undefined;
    const reports = bloodTests
      .filter((b) => b.petId === activePet.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (!reports[0]) return undefined;
    return reports[0].metrics.map((m) => ({ code: m.code, value: m.value, unit: m.unit }));
  }, [bloodTests, activePet]);

  const recentChronicSnapshot = useMemo(() => {
    if (!activePet) return undefined;
    const petEntries = trackerEntries.filter((e) => e.petId === activePet.id).slice(0, 3);
    if (petEntries.length === 0) return undefined;
    return petEntries
      .map((e) => {
        const tracker = careTrackers.find((t) => t.id === e.trackerId);
        if (e.entryType === "treatment") {
          return `${tracker?.title || "處置"}：${e.treatmentSlot || ""} ${e.substance || ""}（${e.time}）`;
        }
        if (e.entryType === "metric" && e.values) {
          const pairs = Object.entries(e.values)
            .map(([k, v]) => {
              const def = tracker?.metricDefs.find((m) => m.key === k);
              return `${def?.label || k} ${v}${def?.unit || ""}`;
            })
            .join("、");
          return `${tracker?.title || "追蹤"}（${e.date}）：${pairs}`;
        }
        if (e.entryType === "event") {
          return `${tracker?.title || "事件"}（${e.timestamp}）：${
            e.durationSec ? `持續 ${e.durationSec} 秒` : e.note || ""
          }`;
        }
        return null;
      })
      .filter(Boolean)
      .join("；");
  }, [activePet, careTrackers, trackerEntries]);

  const petHandovers = useMemo(
    () => (activePet ? handovers.filter((h) => h.petId === activePet.id) : []),
    [handovers, activePet]
  );

  useEffect(() => {
    if (!pendingDemoScenarioId) return;
    const preset = TRIAGE_PRESET_SCENARIOS.find((s) => s.id === pendingDemoScenarioId);
    if (preset) {
      setSymptomText(preset.symptomText);
      setSelectedChipIds([]);
      setOtherComplaintNote("");
      setShowOtherInput(false);
      setSelectedCategories([]);
      setMediaNote(preset.mediaNote);
      setMediaPreview("preset");
      setAnswers({});
      setOtherSectionNotes({});
      setExpandedOtherIds({});
      setVitals(EMPTY_VITALS);
      setTempInput("");
      setRrInput("");
      setCurrentResult(null);
      setStep("questions");
    }
    clearPendingDemoScenario();
  }, [pendingDemoScenarioId, clearPendingDemoScenario]);

  if (!activePet) {
    return <NoPetOnboarding contextTitle="急診事前分級與 30 秒交接單" />;
  }

  const handleChipClick = (chipId: string) => {
    const { nextText, nextChipIds } = toggleQuickSymptomChip(
      symptomText,
      selectedChipIds,
      chipId
    );
    setSymptomText(nextText);
    setSelectedChipIds(nextChipIds);
    setSelectedCategories([]);
    if (chipId === "chip-other") {
      setShowOtherInput(nextChipIds.includes("chip-other"));
    }
  };

  const toggleCategory = (cat: TriageCategory) => {
    const base = selectedCategories.length > 0 ? selectedCategories : autoCategories;
    if (base.includes(cat)) {
      if (base.length <= 1) return;
      setSelectedCategories(base.filter((c) => c !== cat));
    } else {
      setSelectedCategories([...base, cat]);
    }
  };

  const toggleQuestionOption = (qId: string, optValue: string) => {
    setAnswers((prev) => {
      const current = prev[qId] || [];
      const exists = current.includes(optValue);
      return {
        ...prev,
        [qId]: exists ? current.filter((v) => v !== optValue) : [...current, optValue],
      };
    });
  };

  const toggleVitalOption = (key: keyof VitalSignsSelection, optValue: string) => {
    setVitals((prev) => {
      const current = prev[key] || [];
      const exists = current.includes(optValue);
      return {
        ...prev,
        [key]: exists ? current.filter((v) => v !== optValue) : [...current, optValue],
      };
    });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setMediaPreview(String(reader.result));
      setMediaNote(`現場附件：${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleEvaluate = () => {
    const tempVal = tempInput.trim() !== "" ? Number(tempInput) : undefined;
    const rrVal = rrInput.trim() !== "" ? Number(rrInput) : undefined;
    const result = evaluateTriageRuleEngine({
      pet: activePet,
      activeMeds,
      symptomText: symptomText.trim() || otherComplaintNote.trim() || "其他異常主訴",
      otherComplaintNote: otherComplaintNote.trim() || undefined,
      otherSectionNotes,
      category: activeCategories[0] || "general",
      extraCategories: activeCategories.slice(1),
      answers,
      vitals,
      temperatureC: tempVal,
      restingRR: rrVal,
      hasMedia: Boolean(mediaPreview),
      mediaNote: mediaNote || undefined,
      recentChronicSnapshot,
      includeDemoClinics: isDemoActive,
      labValues: latestLabValues,
    });
    setCurrentResult(result);
    setStep("result");
  };

  const handleSyncToDiary = () => {
    if (!currentResult) return;
    saveHandover(currentResult, true);
    setCurrentResult({ ...currentResult, syncedToDiary: true });
  };

  const buildSoapPlainText = (ho: SoapHandover) =>
    [
      `【PawRelay 30 秒急診預先交接單（供獸醫師參考，非醫療診斷）】`,
      `毛孩：${activePet.name}（${activePet.species === "cat" ? "貓" : "犬"}／${activePet.breed || "米克斯"}／${activePet.ageYears}歲／${activePet.weightKg}kg）`,
      `行動分級：${ho.actionTitle}`,
      `主訴時間軸：${ho.chiefComplaintTimeline}`,
      ho.otherComplaintNote ? `其他補充主訴：${ho.otherComplaintNote}` : "",
      `臨床觀察與生命徵象（含複選）：\n- ${ho.keyObservations.join("\n- ")}`,
      `既有病史：${ho.authorizedHistory.chronicConditions.join("、")}`,
      `目前用藥：${ho.authorizedHistory.activeMedsSummary.join("；")}`,
      `過敏史：${ho.authorizedHistory.allergies.join("、")}`,
    ]
      .filter(Boolean)
      .join("\n");

  const buildDjShareCode = (ho: SoapHandover) =>
    encodeShare({
      v: 1,
      kind: "previsit",
      at: ho.createdAt,
      pet: {
        name: activePet.name,
        species: activePet.species === "cat" ? "貓" : "犬",
        sex: activePet.sex,
        neutered: activePet.neutered,
        ageYears: activePet.ageYears,
        weightKg: activePet.weightKg,
        breed: activePet.breed,
      },
      level: ho.level === "amber" ? "yellow" : ho.level,
      complaint: ho.chiefComplaintTimeline,
      otherNote: ho.otherComplaintNote,
      triggers: ho.keyObservations.slice(0, 8).map((obs, idx) => ({ id: `OBS-${idx + 1}`, text: obs })),
      safetyTips: ho.firstAidWarnings,
      summary: ho.actionSummary,
      from: "owner",
    });

  const handleCopySoapText = async () => {
    if (!currentResult) return;
    try {
      await navigator.clipboard.writeText(buildSoapPlainText(currentResult));
      setCopiedSoap(true);
      showToast("已複製 30 秒交接單純文字", "可直接貼到 LINE 傳送給急診院所或家人。");
      setTimeout(() => setCopiedSoap(false), 2000);
    } catch {
      // ignore
    }
  };

  const resetFlow = () => {
    setStep("input");
    setSymptomText("");
    setSelectedChipIds([]);
    setOtherComplaintNote("");
    setShowOtherInput(false);
    setSelectedCategories([]);
    setAnswers({});
    setOtherSectionNotes({});
    setExpandedOtherIds({});
    setVitals(EMPTY_VITALS);
    setTempInput("");
    setRrInput("");
    setMediaPreview(null);
    setMediaNote("");
    setCurrentResult(null);
  };

  const canProceedToQuestions =
    symptomText.trim().length > 0 || otherComplaintNote.trim().length > 0;

  return (
    <div className="space-y-6 animate-fade">
      {/* Header Card */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
              Pre-Triage & Handover
            </p>
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">
              急診事前分級與 30 秒交接摘要
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              支援車禍外傷快篩、多系統複合主訴、逐題<strong>複選</strong>與<strong>其他狀況補充</strong>，結合{" "}
              <span className="font-medium text-slate-900">{activePet.name}</span>{" "}
              病史與用藥基線產出交接單，不執行醫療診斷。
            </p>
          </div>
          {step !== "input" && (
            <button
              onClick={resetFlow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              重新開始
            </button>
          )}
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
            <span>{activePet.name}</span>
            <span className="text-slate-400">/</span>
            <span>{activePet.breed || "米克斯"}</span>
            <span className="text-slate-400">/</span>
            <span className="tabular-nums">
              {activePet.ageYears} 歲・{activePet.weightKg} kg
            </span>
          </span>
          {activePet.highRiskFactors.map((f) => (
            <span
              key={f}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-200/80 bg-amber-50/70 px-2.5 py-1 text-[11px] font-medium text-amber-800"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {f}
            </span>
          ))}
        </div>
      </section>

      {/* STEP 1: INPUT */}
      {step === "input" && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-slate-900">
                描述目前觀察到的異常變化（支援複合症狀、複選快選鍵與語音輸入）
              </label>
              {canProceedToQuestions && (
                <div className="flex flex-wrap items-center gap-1">
                  {activeCategories.map((c) => (
                    <span
                      key={c}
                      className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-semibold text-brand-800"
                    >
                      {CATEGORY_LABELS[c]}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <textarea
              ref={symptomRef}
              value={symptomText}
              onChange={(e) => {
                const val = e.target.value;
                setSymptomText(val);
                // Keep chip active states aligned with edited text so re-clicking never duplicates!
                setSelectedChipIds((prev) =>
                  prev.filter((id) => {
                    const chip = QUICK_SYMPTOM_CHIPS.find((c) => c.id === id);
                    if (!chip) return false;
                    if (!chip.template) return true;
                    return val.includes(chip.template);
                  })
                );
                setSelectedCategories([]);
              }}
              rows={3}
              placeholder={`例如：${activePet.name} 剛發生車禍擦撞、頻繁進出貓砂盆排不出尿、突然後腳無力、或多次嘔吐...`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10 transition"
            />

            {/* Quick Symptom Toggle Chips (No duplicate input on repeated clicks + Car Accident!) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  常見急診狀況快速複選（點選帶入，再點一次即取消移除，不會重複輸入）
                </p>
                <button
                  type="button"
                  onClick={() => setShowOtherInput((v) => !v)}
                  className="text-[11px] font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  {showOtherInput ? "收合其他主訴欄位" : "填寫其他主訴／特殊狀況"}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_SYMPTOM_CHIPS.map((chip) => {
                  const active =
                    selectedChipIds.includes(chip.id) ||
                    (Boolean(chip.template) && symptomText.includes(chip.template));
                  const isCar = chip.id === "chip-car-accident";

                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleChipClick(chip.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? isCar
                            ? "border-rose-600 bg-rose-600 text-white shadow-hairline"
                            : "border-slate-900 bg-slate-900 text-white shadow-hairline"
                          : isCar
                          ? "border-rose-300 bg-rose-50/80 text-rose-800 hover:bg-rose-100"
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      {isCar && <Car className="h-3.5 w-3.5 shrink-0" />}
                      {active ? <Check className="h-3 w-3 shrink-0" /> : <span>+</span>}
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dedicated "Other Chief Complaint" Free-Text Field */}
            {(showOtherInput || selectedChipIds.includes("chip-other") || otherComplaintNote.trim()) && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/35 p-3.5 space-y-1.5 animate-fade">
                <label className="block text-xs font-semibold text-slate-800">
                  其他主訴／未列於上方之特殊狀況補充
                </label>
                <input
                  value={otherComplaintNote}
                  onChange={(e) => setOtherComplaintNote(e.target.value)}
                  placeholder="請輸入其他觀察到的異常表現、發生經過或特殊環境暴露..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-brand-700 focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <VoiceButton
                  inputRef={symptomRef}
                  onText={(heard) =>
                    setSymptomText((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard))
                  }
                />
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition">
                  <Camera className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
                  <span>附加現場照片或短片</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                disabled={!canProceedToQuestions}
                onClick={() => {
                  setAnswers({});
                  setOtherSectionNotes({});
                  setVitals(EMPTY_VITALS);
                  setStep("questions");
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition"
              >
                進入逐項臨床檢核（可複選）
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            {mediaPreview && (
              <div className="flex items-center gap-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-700">
                <Paperclip className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                <span className="truncate">{mediaNote}</span>
              </div>
            )}
          </section>

          {petHandovers.length > 0 && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {activePet.name} 的歷史 30 秒交接單
                </h3>
                <span className="text-[11px] text-slate-400">點擊重新出示給值班團隊</span>
              </div>
              <div className="space-y-2">
                {petHandovers.map((ho) => (
                  <button
                    key={ho.id}
                    onClick={() => {
                      setCurrentResult(ho);
                      setStep("result");
                    }}
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-left hover:border-slate-300 hover:bg-white transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            LEVEL_META[ho.level].pill
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${LEVEL_META[ho.level].dot}`} />
                          {LEVEL_META[ho.level].label}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">{ho.createdAt}</span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 truncate">
                        {ho.chiefComplaintTimeline}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* STEP 2: MULTI-SYSTEM + MULTI-SELECT + OTHER NOTES + ATOMIC VITAL SIGNS */}
      {step === "questions" && (
        <div className="space-y-5 animate-fade">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                主訴紀錄
              </p>
              <p className="text-sm font-medium text-slate-900 leading-relaxed mt-0.5">
                {symptomText || otherComplaintNote}
              </p>
              {symptomText && otherComplaintNote.trim() && (
                <p className="text-xs text-brand-800 mt-1">
                  其他補充主訴：{otherComplaintNote}
                </p>
              )}
            </div>
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <p className="text-[11px] text-slate-500">
                已納入檢核之臨床系統（可複選多個系統，包含車禍外傷與其他主訴）：
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CATEGORY_LABELS) as TriageCategory[])
                  .filter((k) => k !== "general")
                  .map((cat) => {
                    const selected = activeCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {selected ? "✓ " : "+ "}
                        {CATEGORY_LABELS[cat].split("（")[0]}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="pt-1">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                其他主訴補充（選填，將一併寫入 30 秒急診交接單）
              </label>
              <input
                value={otherComplaintNote}
                onChange={(e) => setOtherComplaintNote(e.target.value)}
                placeholder="若有上方未涵蓋的複合狀況或細節，可在此自由補充..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
              />
            </div>
          </section>

          {/* Part A: Syndrome-Specific Multi-Select Questions + "Other" Option */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                Part A / 主訴專屬檢核（支援複選與其他狀況）
              </p>
              <h3 className="text-sm font-semibold text-slate-950 mt-0.5">
                {activeCategories.map((c) => CATEGORY_LABELS[c]).join(" ＋ ")}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                若毛孩同時出現多種表現，每一題皆可<strong>複選多個選項</strong>，也可點擊「＋其他狀況」補充。
              </p>
            </div>

            <div className="space-y-5">
              {questions.map((q, idx) => {
                const pickedList = answers[q.id] || [];
                const otherOpen = Boolean(expandedOtherIds[q.id] || otherSectionNotes[q.id]);
                return (
                  <div key={q.id} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900">
                        <span className="text-slate-400 mr-1.5 tabular-nums">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        {q.question}
                        <span className="ml-1.5 text-[11px] font-normal text-slate-400">（可複選）</span>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOtherIds((prev) => ({ ...prev, [q.id]: !otherOpen }))
                        }
                        className="text-[11px] font-medium text-brand-700 hover:underline"
                      >
                        {otherOpen ? "收合其他補充" : "＋ 其他狀況補充"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const selected = pickedList.includes(opt.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => toggleQuestionOption(q.id, opt.value)}
                            className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition flex items-center justify-between gap-2 ${
                              selected
                                ? "border-brand-700 bg-brand-50/70 text-brand-900 ring-1 ring-brand-700"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/60"
                            }`}
                          >
                            <span>{opt.label}</span>
                            {selected && <Check className="h-3.5 w-3.5 text-brand-700 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    {otherOpen && (
                      <input
                        value={otherSectionNotes[q.id] || ""}
                        onChange={(e) =>
                          setOtherSectionNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="請輸入此題的其他具體狀況補充..."
                        className="w-full rounded-lg border border-brand-200 bg-brand-50/30 px-3 py-2 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Part B: Independent Atomic Vital Signs Matrix (Multi-Select) + Objective Measurements */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                Part B / 基礎生命徵象獨立檢核（ABCDE・可複選）
              </p>
              <h3 className="text-sm font-semibold text-slate-950 mt-0.5">
                各項指標彼此獨立且支援複選，並可選填客觀體溫與休息呼吸次數
              </h3>
            </div>

            <div className="divide-y divide-slate-100">
              {ATOMIC_VITAL_QUESTIONS.map((vq) => {
                const picked = vitals[vq.key] || [];
                return (
                  <div key={vq.key} className="py-3.5 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">{vq.label}</p>
                      {vq.key === "breathing" && activePet.species === "cat" && (
                        <span className="text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                          貓咪張口呼吸屬獨立紅燈警訊
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {vq.options.map((opt) => {
                        const selected = picked.includes(opt.value);
                        const isDangerOpt =
                          opt.redFlag || (opt.catOnlyRedFlag && activePet.species === "cat");
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => toggleVitalOption(vq.key, opt.value)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                              selected
                                ? isDangerOpt
                                  ? "border-rose-600 bg-rose-600 text-white"
                                  : "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white"
                            }`}
                          >
                            {selected && <Check className="h-3 w-3" />}
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Optional Objective Measurements + Other Vital Observation */}
              <div className="pt-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      客觀體溫（℃，選填）
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={tempInput}
                      onChange={(e) => setTempInput(e.target.value)}
                      placeholder="若有量測請填（犬貓正常約 38.0–39.2）"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      休息呼吸次數（次／分，選填）
                    </label>
                    <input
                      type="number"
                      value={rrInput}
                      onChange={(e) => setRrInput(e.target.value)}
                      placeholder="若有計數請填（熟睡正常多 <30 次／分）"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">
                    其他生命徵象或外觀補充（選填）
                  </label>
                  <input
                    value={otherSectionNotes["vitals_other"] || ""}
                    onChange={(e) =>
                      setOtherSectionNotes((prev) => ({
                        ...prev,
                        vitals_other: e.target.value,
                      }))
                    }
                    placeholder="例如：耳朵四肢冰冷、流口水、瞳孔大小不一..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <button
                onClick={() => setStep("input")}
                className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                返回修改主訴
              </button>
              <button
                onClick={handleEvaluate}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                產出行動建議與 30 秒交接單
              </button>
            </div>
          </section>
        </div>
      )}

      {/* STEP 3: RESULT & 30s SOAP HANDOVER */}
      {step === "result" && currentResult && (
        <div className="space-y-5 animate-fade">
          <DisclaimerBanner label="合規提示" />

          <section
            className={`rounded-2xl bg-white border border-slate-200/90 border-l-4 ${
              LEVEL_META[currentResult.level].border
            } p-5 sm:p-6 shadow-elevated space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
                  LEVEL_META[currentResult.level].pill
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${LEVEL_META[currentResult.level].dot}`} />
                {LEVEL_META[currentResult.level].label}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                再評估時間窗：{currentResult.reevalWindow}
              </span>
            </div>

            <div>
              <h3 className={`text-lg font-semibold tracking-tight ${LEVEL_META[currentResult.level].title}`}>
                {currentResult.actionTitle}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-600">
                {currentResult.actionSummary}
              </p>
            </div>

            {currentResult.firstAidWarnings && currentResult.firstAidWarnings.length > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-rose-900 flex items-center gap-1.5">
                  <AlertOctagon className="h-4 w-4 text-rose-600 shrink-0" />
                  出發前安全注意事項（避免搬運與處置二度傷害）
                </p>
                <ul className="space-y-1 text-xs text-rose-900 list-disc pl-4 leading-relaxed">
                  {currentResult.firstAidWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 space-y-1.5">
              <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
                惡化立即轉紅燈警戒線
              </p>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {currentResult.escalationConditions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </section>

          {isHeartRelatedEmergency(currentResult) && (
            <section
              data-testid="breathing-triage-entry"
              className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-hairline space-y-3"
            >
              <h4 className="text-sm font-semibold text-slate-950">休息呼吸次數</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                可以現在量一次。量測結果會記在照護追蹤，不會改動上面的燈號。
              </p>
              <BreathingGuide />
              <button
                type="button"
                onClick={openBreathingCounter}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white"
              >
                量休息呼吸次數
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>
          )}

          <section className="rounded-2xl bg-white border border-slate-200/90 shadow-elevated overflow-hidden">
            <div className="bg-zinc-950 px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  30-Second Emergency Handover Summary ・ 非醫療診斷
                </p>
                <h4 className="text-base font-semibold mt-1 tracking-tight">
                  {activePet.name} ・ {activePet.species === "cat" ? "貓" : "犬"} / {activePet.ageYears} 歲 /{" "}
                  {activePet.neutered ? "已絕育" : "未絕育"}
                  {activePet.sex === "male" ? "公" : "母"} / {activePet.weightKg} kg
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white transition"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  診間掃碼交接
                </button>
                <a
                  href={`https://line.me/R/msg/text/?${encodeURIComponent(
                    buildSoapPlainText(currentResult)
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  LINE 傳送
                </a>
                <button
                  onClick={handleCopySoapText}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-white transition"
                >
                  {copiedSoap ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedSoap ? "已複製" : "複製文字"}
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    01 / 主訴與時間軸 (Subjective)
                  </p>
                  <p className="text-slate-800 leading-relaxed text-xs sm:text-[13px]">
                    {currentResult.chiefComplaintTimeline}
                  </p>
                  {currentResult.otherComplaintNote && (
                    <p className="text-brand-800 font-medium pt-1">
                      其他補充主訴：{currentResult.otherComplaintNote}
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    02 / 逐項觀察與生命徵象 (Objective)
                  </p>
                  <ul className="space-y-1 text-slate-700 list-disc pl-4">
                    {currentResult.keyObservations.map((o) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                  {currentResult.multimodalNote && (
                    <p className="pt-1 text-brand-700 font-medium flex items-center gap-1">
                      <Paperclip className="h-3.5 w-3.5" />
                      {currentResult.multimodalNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  03 / 飼主授權帶入之病史與用藥基線
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block mb-0.5">既有病史</span>
                    <span className="font-medium text-slate-800">
                      {currentResult.authorizedHistory.chronicConditions.join("、")}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block mb-0.5">目前用藥</span>
                    <span className="font-medium text-slate-800">
                      {currentResult.authorizedHistory.activeMedsSummary.join("；")}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block mb-0.5">過敏／不良反應</span>
                    <span className="font-medium text-slate-800">
                      {currentResult.authorizedHistory.allergies.join("、")}
                    </span>
                  </div>
                </div>
                {currentResult.authorizedHistory.recentChronicSnapshot && (
                  <div className="mt-2 rounded-lg bg-rose-50 border border-rose-200/80 px-3 py-2 text-rose-900 font-medium">
                    近期照護追蹤快照：{currentResult.authorizedHistory.recentChronicSnapshot}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  onClick={handleSyncToDiary}
                  disabled={currentResult.syncedToDiary}
                  className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-xs font-semibold text-white hover:bg-brand-800 disabled:bg-emerald-700 transition"
                >
                  <FileText className="h-4 w-4" strokeWidth={1.75} />
                  {currentResult.syncedToDiary
                    ? "已回寫今日健康日記與就診紀錄"
                    : "儲存並回寫至健康日記"}
                </button>
                <button
                  onClick={() => jumpToVetJournal(currentResult.suggestedJournalQuery)}
                  className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-900 hover:bg-slate-50 transition"
                >
                  <BookOpenCheck className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                  切換獸醫師端・查最新 JAVMA / JVIM 文獻
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                {isDemoActive ? "桃園急診／專科收治量能導流（Demo 示範院所）" : "尋找附近急診與出發前電聯確認"}
              </h4>
              <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 rounded-full">
                有營業不等於此刻可收治・出發前務必先電聯
              </span>
            </div>

            <a
              href="https://www.google.com/maps/search/24小時+動物醫院+急診/"
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <MapPin className="h-4 w-4" />
              開啟 Google 地圖搜尋離我最近的 24 小時動物急診醫院
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            {isDemoActive && currentResult.recommendedClinics.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {currentResult.recommendedClinics.map((clinic) => {
                  const statusTone =
                    clinic.intakeStatus === "open"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : clinic.intakeStatus === "busy"
                      ? "bg-amber-50 border-amber-200 text-amber-800"
                      : "bg-slate-100 border-slate-200 text-slate-600";
                  const statusLabel =
                    clinic.intakeStatus === "open"
                      ? "現在可收急診"
                      : clinic.intakeStatus === "busy"
                      ? "夜間單醫忙碌中"
                      : "日間門診";

                  return (
                    <div
                      key={clinic.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{clinic.name}</p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {clinic.district}・約 {clinic.distanceKm} km
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {clinic.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">{clinic.note}</p>
                      </div>
                      <button
                        onClick={() =>
                          showToast(
                            "先電聯確認收治",
                            `示範院所 ${clinic.name}（${clinic.phone}），出發前請確認值班醫師可立即接診。`
                          )
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition"
                      >
                        <Phone className="h-3.5 w-3.5" strokeWidth={1.75} />
                        示範電聯確認（{clinic.phone}）
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* QR / DJ1 Share Code Modal for Clinic Desk */}
          <Modal
            open={showQrModal}
            onClose={() => setShowQrModal(false)}
            title="出示給急診櫃檯／獸醫師端掃碼交接"
            eyebrow="Clinic Desk Handover Code"
          >
            {(() => {
              const djCode = buildDjShareCode(currentResult);
              return (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-col items-center justify-center gap-2 py-2">
                    <QrMark text={djCode} sizeClass="h-44 w-44" label="急診交接 QR" />
                    <p className="text-[11px] text-slate-500 text-center">
                      獸醫師端可掃描或貼上下方 <code className="font-mono">DJ1.*</code> 交接碼，3 秒展開結構化病歷摘要
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <span className="flex-1 truncate font-mono text-[11px] text-slate-700 px-1">
                      {djCode}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(djCode);
                        setCopiedDjCode(true);
                        setTimeout(() => setCopiedDjCode(false), 2000);
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 shrink-0"
                    >
                      {copiedDjCode ? "已複製" : "複製交接碼"}
                    </button>
                  </div>
                </div>
              );
            })()}
          </Modal>
        </div>
      )}
    </div>
  );
}
