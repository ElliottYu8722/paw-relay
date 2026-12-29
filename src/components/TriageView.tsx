"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertOctagon,
  ArrowRight,
  Camera,
  Car,
  Check,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  QrCode,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BreathingGuide } from "@/components/BreathingCounter";
import { ErCapacityBoard } from "@/components/ErCapacityBoard";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { Modal } from "@/components/Modal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { QrMark } from "@/components/QrMark";
import { VoiceButton } from "@/components/VoiceButton";
import {
  analyzeComplaintWithAi,
  extractRuleCriticalPrechecks,
  generateAiHandoverSummary,
  type AiFollowUpAnswer,
  type AiTriageExtraction,
} from "@/lib/ai/triageAssist";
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
    title: "action-title-red",
    label: "紅燈・立即就醫行動",
  },
  amber: {
    dot: "bg-amber-500",
    border: "border-l-amber-500",
    pill: "bg-amber-50 text-amber-800 border-amber-200",
    title: "action-title-amber",
    label: "黃燈・盡速預約或電聯諮詢",
  },
  green: {
    dot: "bg-emerald-600",
    border: "border-l-emerald-600",
    pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
    title: "action-title-green",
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
  const [showSystemPicker, setShowSystemPicker] = useState(false);
  const [showAllHandovers, setShowAllHandovers] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiExtraction, setAiExtraction] = useState<AiTriageExtraction | null>(null);
  const [aiFollowUpResponses, setAiFollowUpResponses] = useState<Record<string, string>>({});
  const [summarizingAi, setSummarizingAi] = useState(false);
  const handoverRequestIdRef = useRef<string | null>(null);
  const prevPetIdRef = useRef<string | null>(activePet?.id ?? null);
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
    const nextId = activePet?.id ?? null;
    if (prevPetIdRef.current && nextId && prevPetIdRef.current !== nextId) {
      handoverRequestIdRef.current = null;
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
      setAiExtraction(null);
      setAiFollowUpResponses({});
      setAnalyzingAi(false);
      setSummarizingAi(false);
      setCurrentResult(null);
    }
    prevPetIdRef.current = nextId;
  }, [activePet?.id]);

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
      setAiExtraction(null);
      setAiFollowUpResponses({});
      setSummarizingAi(false);
      handoverRequestIdRef.current = null;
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
    setAiExtraction(null);
    setAiFollowUpResponses({});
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

  const handleProceedManual = () => {
    const combined = `${symptomText || ""} ${otherComplaintNote || ""}`.trim();
    const ruleCritical = extractRuleCriticalPrechecks(activePet, combined);
    setAiExtraction(null);
    setAiFollowUpResponses({});
    if (ruleCritical.categories.length > 0) {
      setSelectedCategories((prev) => {
        const merged = Array.from(
          new Set<TriageCategory>([
            ...prev.filter((c) => c !== "general"),
            ...ruleCritical.categories,
          ])
        );
        return merged.length > 0 ? merged : ["general"];
      });
    }
    setAnswers(ruleCritical.precheckedAnswers);
    setOtherSectionNotes({});
    setVitals({
      ...EMPTY_VITALS,
      ...ruleCritical.precheckedVitals,
    });
    setStep("questions");
    window.scrollTo(0, 0);
  };

  const handleAnalyzeWithAiAndProceed = async () => {
    if (!activePet) return;
    setAnalyzingAi(true);
    try {
      const extraction = await analyzeComplaintWithAi({
        pet: activePet,
        complaintText: symptomText,
        otherNote: otherComplaintNote,
      });
      setAiExtraction(extraction);
      setSelectedCategories(extraction.categories);
      setAnswers(extraction.precheckedAnswers);
      setOtherSectionNotes({});
      setAiFollowUpResponses({});
      setVitals({
        ...EMPTY_VITALS,
        ...extraction.precheckedVitals,
      });
      setStep("questions");
      window.scrollTo(0, 0);

      const precheckedCount =
        Object.values(extraction.precheckedAnswers).reduce((sum, list) => sum + list.length, 0) +
        Object.values(extraction.precheckedVitals).reduce(
          (sum, list) => sum + (list ? list.length : 0),
          0
        );
      if (extraction.source === "gemini") {
        showToast(
          "Gemini AI 已整理主訴重點",
          precheckedCount > 0 || extraction.followUpQuestions.length > 0
            ? `已預勾 ${precheckedCount} 項檢核並提出 ${extraction.followUpQuestions.length} 題補問，請飼主確認。`
            : "已拆解時間軸與系統分類，請接續確認檢核項目。"
        );
      } else if (extraction.fallbackNotice) {
        showToast("已自動切回本機快速檢核", "AI 暫時無法連線，仍由臨床安全規則完整把關。", "amber");
      }
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleEvaluate = () => {
    const tempVal = tempInput.trim() !== "" ? Number(tempInput) : undefined;
    const rrVal = rrInput.trim() !== "" ? Number(rrInput) : undefined;

    const answeredFollowUps: AiFollowUpAnswer[] = (aiExtraction?.followUpQuestions || [])
      .map((fq) => ({
        question: fq.question,
        answer: (aiFollowUpResponses[fq.id] || "").trim(),
      }))
      .filter((item) => Boolean(item.answer));

    // Step 1: Rule engine deterministically locks RED / AMBER / GREEN (AI can NEVER downgrade this)
    const baseResult = evaluateTriageRuleEngine({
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

    const enrichedResult: SoapHandover = {
      ...baseResult,
      keyObservations: [
        ...baseResult.keyObservations,
        ...answeredFollowUps.map((qa) => `AI 補問確認｜${qa.question}：${qa.answer}`),
      ],
      aiOnsetTimeline: aiExtraction?.onsetTimeline,
      aiFollowUpQa: answeredFollowUps.length > 0 ? answeredFollowUps : undefined,
    };

    handoverRequestIdRef.current = enrichedResult.id;
    setCurrentResult(enrichedResult);
    setStep("result");
    window.scrollTo(0, 0);

    // Step 2: Generate AI structured 30-second handover summary without EVER modifying rule-locked level
    setSummarizingAi(true);
    void generateAiHandoverSummary({
      pet: activePet,
      handover: enrichedResult,
      followUpAnswers: answeredFollowUps,
      onsetTimeline: aiExtraction?.onsetTimeline,
    })
      .then((aiRes) => {
        if (handoverRequestIdRef.current !== enrichedResult.id) return;
        setCurrentResult((prev) => {
          if (!prev || prev.id !== enrichedResult.id) return prev;
          return {
            ...prev,
            aiStructuredSummary: aiRes.summary,
            aiPreVisitReminders: aiRes.preVisitReminders,
            aiSummarySource: aiRes.source,
          };
        });
      })
      .finally(() => {
        if (handoverRequestIdRef.current === enrichedResult.id) {
          setSummarizingAi(false);
        }
      });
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
      `行動分級（規則鎖定）：${ho.actionTitle}`,
      ho.aiStructuredSummary
        ? `AI 30 秒結構化交接摘要（${ho.aiSummarySource === "gemini" ? "Gemini AI" : "本機規則備援"}）：\n${ho.aiStructuredSummary}`
        : "",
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
      summary: ho.aiStructuredSummary || ho.actionSummary,
      from: "owner",
    });

  const handleCopySoapText = async () => {
    if (!currentResult) return;
    try {
      await navigator.clipboard.writeText(buildSoapPlainText(currentResult));
      setCopiedSoap(true);
      showToast("已複製交接單", "可直接傳給院所或家人。");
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
    setAiExtraction(null);
    setAiFollowUpResponses({});
    setSummarizingAi(false);
    handoverRequestIdRef.current = null;
    setCurrentResult(null);
  };

  const canProceedToQuestions =
    symptomText.trim().length > 0 || otherComplaintNote.trim().length > 0;

  const stepIndex = step === "input" ? 1 : step === "questions" ? 2 : 3;

  return (
    <div className="space-y-4 animate-fade">
      {/* Compact Header + 3-Step Progress Strip */}
      <section className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 shadow-hairline space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-950">
              急診分級與交接單
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums">
              {activePet.name} · {activePet.breed || "米克斯"} · {activePet.ageYears}歲 {activePet.weightKg}kg
            </span>
          </div>
          {step !== "input" && (
            <button
              type="button"
              onClick={resetFlow}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              重來
            </button>
          )}
        </div>

        {/* 3-Step Progress Bar */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px]" role="navigation" aria-label="急診分級步驟">
          {[
            { num: 1, id: "input" as const, label: "1. 說狀況" },
            { num: 2, id: "questions" as const, label: "2. 快速檢核" },
            { num: 3, id: "result" as const, label: "3. 分級交接單" },
          ].map((item) => {
            const active = stepIndex === item.num;
            const completed = stepIndex > item.num;
            const clickable = completed;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!clickable && !active}
                onClick={() => {
                  if (item.id === "input") setStep("input");
                  else if (item.id === "questions" && completed) setStep("questions");
                }}
                className={`rounded-lg px-2.5 py-1.5 font-semibold text-center transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : completed
                    ? "bg-brand-50 text-brand-800 hover:bg-brand-100"
                    : "bg-slate-100 text-slate-400 cursor-default"
                }`}
              >
                {completed ? "✓ " : ""}
                {item.label}
              </button>
            );
          })}
        </div>

        {activePet.highRiskFactors.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activePet.highRiskFactors.map((f) => (
              <span
                key={f}
                className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {f}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* STEP 1: INPUT */}
      {step === "input" && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-slate-900">
                {activePet.name} 現在有什麼異常？
              </label>
              {canProceedToQuestions && (
                <div className="flex flex-wrap items-center gap-1">
                  {activeCategories.map((c) => (
                    <span
                      key={c}
                      className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-semibold text-brand-800"
                    >
                      {CATEGORY_LABELS[c].split("（")[0]}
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
                setAiExtraction(null);
                setAiFollowUpResponses({});
              }}
              rows={3}
              placeholder={`例如：${activePet.name} 剛發生車禍擦撞、頻繁進出貓砂盆排不出尿、突然後腳無力、或多次嘔吐...`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10 transition"
            />

            {/* Quick Symptom Toggle Chips (No duplicate input on repeated clicks + Car Accident!) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  點選常見症狀（可複選，再點一次取消）
                </p>
                <button
                  type="button"
                  onClick={() => setShowOtherInput((v) => !v)}
                  className="text-[11px] font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  {showOtherInput ? "收合補充" : "補充其他狀況"}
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
                  onChange={(e) => {
                    setOtherComplaintNote(e.target.value);
                    setAiExtraction(null);
                    setAiFollowUpResponses({});
                  }}
                  placeholder="請輸入其他觀察到的異常表現、發生經過或特殊環境暴露..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-brand-700 focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <VoiceButton
                  inputRef={symptomRef}
                  onText={(heard) => {
                    setSymptomText((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
                    setAiExtraction(null);
                    setAiFollowUpResponses({});
                  }}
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

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  disabled={!canProceedToQuestions || analyzingAi}
                  onClick={handleProceedManual}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition"
                >
                  直接點選清單
                </button>
                <button
                  type="button"
                  disabled={!canProceedToQuestions || analyzingAi}
                  onClick={() => void handleAnalyzeWithAiAndProceed()}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition"
                >
                  {analyzingAi ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      AI 正在拆解症狀與缺漏...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      AI 整理狀況並進入檢核
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </>
                  )}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              口語描述可由 Gemini AI 拆解症狀、時間軸與缺漏資訊並提出 1–2 題補問；若 AI 無法連線會自動退回本機點選，最終燈號一律由臨床規則鎖定、不降級、不提供 AI 診斷與推薦用藥。
            </p>

            {mediaPreview && (
              <div className="flex items-center gap-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-700">
                <Paperclip className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                <span className="truncate">{mediaNote}</span>
              </div>
            )}
          </section>

          {petHandovers.length > 0 && (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-600">
                  歷史交接單（{petHandovers.length}）
                </h3>
                {petHandovers.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setShowAllHandovers((v) => !v)}
                    className="text-[11px] font-semibold text-brand-700 hover:underline"
                  >
                    {showAllHandovers ? "只看最新 2 筆" : `展開全部 (${petHandovers.length})`}
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {(showAllHandovers ? petHandovers : petHandovers.slice(0, 2)).map((ho) => (
                  <button
                    key={ho.id}
                    onClick={() => {
                      handoverRequestIdRef.current = null;
                      setSummarizingAi(false);
                      setCurrentResult(ho);
                      setStep("result");
                      window.scrollTo(0, 0);
                    }}
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-2.5 text-left hover:border-slate-300 hover:bg-white transition flex items-center justify-between gap-3"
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
        <div className="space-y-4 animate-fade">
          <section className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3.5 shadow-hairline space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                  {symptomText || otherComplaintNote}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">檢核系統：</span>
                  {activeCategories.map((c) => (
                    <span
                      key={c}
                      className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800"
                    >
                      {CATEGORY_LABELS[c].split("（")[0]}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSystemPicker((v) => !v)}
                className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                {showSystemPicker ? "收合調整" : "調整系統／補充"}
              </button>
            </div>

            {showSystemPicker && (
              <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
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
                <input
                  value={otherComplaintNote}
                  onChange={(e) => {
                    setOtherComplaintNote(e.target.value);
                    setAiExtraction(null);
                    setAiFollowUpResponses({});
                  }}
                  placeholder="補充其他複合狀況或細節（選填）..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
                />
              </div>
            )}
          </section>

          {/* AI Extraction + Dynamic Clarifying Follow-up Questions (1-2 questions) */}
          {aiExtraction && aiExtraction.source === "gemini" && (
            <section className="rounded-2xl bg-gradient-to-br from-brand-50/70 via-white to-slate-50 border border-brand-200/90 p-4 sm:p-5 shadow-hairline space-y-3.5 animate-fade">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <Sparkles className="h-3 w-3" />
                    Gemini AI 語意拆解（請飼主確認）
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    燈號由規則鎖定・AI 絕不降級
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2.5 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    擷取發作時間軸
                  </p>
                  <p className="font-medium text-slate-800">{aiExtraction.onsetTimeline}</p>
                </div>
                <div className="rounded-xl bg-white/90 border border-slate-200/80 px-3 py-2.5 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    偵測到的敘述重點
                  </p>
                  {aiExtraction.extractedSymptoms.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {aiExtraction.extractedSymptoms.map((sym) => (
                        <span
                          key={sym}
                          className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-medium text-brand-900"
                        >
                          {sym}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-600">已自動對應下方系統檢核清單</p>
                  )}
                </div>
              </div>

              {aiExtraction.missingInfo.length > 0 && (
                <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 text-[11px] text-amber-950">
                  <span className="font-semibold">AI 偵測敘述尚缺資訊：</span>
                  {aiExtraction.missingInfo.join("、")}
                </div>
              )}

              {aiExtraction.followUpQuestions.length > 0 && (
                <div className="space-y-3 pt-1 border-t border-brand-100">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">
                      AI 動態追問（補齊最關鍵的 {aiExtraction.followUpQuestions.length} 項資訊）
                    </h4>
                    <span className="text-[10px] text-slate-500">選填，回答後會一併寫入急診交接單</span>
                  </div>
                  {aiExtraction.followUpQuestions.map((fq, idx) => {
                    const currentAns = aiFollowUpResponses[fq.id] || "";
                    return (
                      <div
                        key={fq.id}
                        className="rounded-xl bg-white border border-slate-200/90 p-3 space-y-2"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            <span className="text-brand-700 mr-1">Q{idx + 1}.</span>
                            {fq.question}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{fq.reason}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {fq.options.map((opt) => {
                            const selected = currentAns === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setAiFollowUpResponses((prev) => ({
                                    ...prev,
                                    [fq.id]: selected ? "" : opt,
                                  }))
                                }
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                                  selected
                                    ? "border-brand-700 bg-brand-700 text-white"
                                    : "border-slate-200 bg-slate-50/80 text-slate-700 hover:border-brand-400 hover:bg-white"
                                }`}
                              >
                                {selected ? "✓ " : ""}
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          value={currentAns}
                          onChange={(e) =>
                            setAiFollowUpResponses((prev) => ({
                              ...prev,
                              [fq.id]: e.target.value,
                            }))
                          }
                          placeholder="或直接輸入補充回答..."
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {aiExtraction && aiExtraction.source === "rule_fallback" && aiExtraction.fallbackNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-950 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0" />
              <span>{aiExtraction.fallbackNotice}</span>
            </div>
          )}

          {/* Part A: Syndrome-Specific Multi-Select Questions + "Other" Option */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950">
                主訴狀況檢核（每題皆可複選）
              </h3>
              <span className="text-[11px] text-slate-400">勾選有觀察到的表現即可</span>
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
                        const rulePrechecked = Boolean(
                          aiExtraction?.rulePrecheckedAnswers?.[q.id]?.includes(opt.value)
                        );
                        const aiPrechecked = Boolean(
                          !rulePrechecked &&
                            aiExtraction?.source === "gemini" &&
                            aiExtraction.precheckedAnswers[q.id]?.includes(opt.value)
                        );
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
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span>{opt.label}</span>
                              {rulePrechecked && (
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                                  規則預勾
                                </span>
                              )}
                              {aiPrechecked && (
                                <span className="rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800">
                                  AI 預勾
                                </span>
                              )}
                            </span>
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

          {/* Part B: Independent Atomic Vital Signs Matrix (Multi-Select) + Optional Objective Measurements */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950">
                基礎生命徵象（可複選）
              </h3>
              <span className="text-[11px] text-slate-400">沒有異常可略過</span>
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
                        const rulePrechecked = Boolean(
                          aiExtraction?.rulePrecheckedVitals?.[vq.key]?.includes(opt.value)
                        );
                        const aiPrechecked = Boolean(
                          !rulePrechecked &&
                            aiExtraction?.source === "gemini" &&
                            aiExtraction.precheckedVitals[vq.key]?.includes(opt.value)
                        );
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
                            <span>{opt.label}</span>
                            {rulePrechecked && (
                              <span
                                className={`rounded px-1 py-0.5 text-[9px] font-semibold ${
                                  selected
                                    ? "bg-white/20 text-white"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                規則
                              </span>
                            )}
                            {aiPrechecked && (
                              <span
                                className={`rounded px-1 py-0.5 text-[9px] font-semibold ${
                                  selected
                                    ? "bg-white/20 text-white"
                                    : "bg-brand-100 text-brand-800"
                                }`}
                              >
                                AI
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Optional Objective Measurements + Other Vital Observation (Collapsed by default) */}
              <details className="pt-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900">
                  選填：填寫體溫、休息呼吸次數或其他觀察
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-800 mb-1">
                        體溫（℃，選填）
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={tempInput}
                        onChange={(e) => setTempInput(e.target.value)}
                        placeholder="犬貓正常約 38.0–39.2"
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
                        placeholder="熟睡正常多 <30 次／分"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      其他外觀或生命徵象補充（選填）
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
              </details>
            </div>
          </section>

          {/* Sticky Action Bar for Easy 1-Tap Submit */}
          <div className="sticky bottom-20 md:bottom-4 z-30 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md p-3 shadow-elevated flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep("input")}
              className="rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              ← 修改主訴
            </button>
            <button
              type="button"
              onClick={handleEvaluate}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
              產出分級與 30 秒交接單
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: RESULT & 30s SOAP HANDOVER */}
      {step === "result" && currentResult && (
        <div className="space-y-5 animate-fade">
          <DisclaimerBanner label="合規提示（看診前分流端不提供疾病診斷與推薦用藥；處方用藥僅於看診後由獸醫師開立）" />

          <section
            className={`rounded-2xl bg-white border border-slate-200/90 border-l-4 ${
              LEVEL_META[currentResult.level].border
            } p-5 sm:p-6 shadow-elevated space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
                    LEVEL_META[currentResult.level].pill
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${LEVEL_META[currentResult.level].dot}`} />
                  {LEVEL_META[currentResult.level].label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" />
                  規則引擎鎖定・AI 絕不降級
                </span>
              </div>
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

          <section className="rounded-2xl bg-white border border-slate-200/90 shadow-elevated overflow-clip">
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
              {/* 00 / Gemini AI 30-Second Structured Handover Summary */}
              {(summarizingAi || Boolean(currentResult.aiStructuredSummary)) && (
                <div className="rounded-xl border border-brand-200/90 bg-brand-50/40 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-800 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-brand-700" />
                      00 / AI 30 秒結構化交接摘要（不含 AI 診斷與推薦用藥）
                    </p>
                    {summarizingAi ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Gemini AI 整理中...
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          currentResult.aiSummarySource === "gemini"
                            ? "bg-brand-700 text-white border-brand-700"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        {currentResult.aiSummarySource === "gemini"
                          ? "Gemini AI 結構化整理"
                          : "本機規則整理（離線備援）"}
                      </span>
                    )}
                  </div>
                  {currentResult.aiStructuredSummary ? (
                    <p className="text-slate-800 leading-relaxed whitespace-pre-line text-xs sm:text-[13px]">
                      {currentResult.aiStructuredSummary}
                    </p>
                  ) : (
                    <p className="text-slate-500 text-xs">
                      正在彙整本次主訴、時間軸與已確認的檢核重點...
                    </p>
                  )}
                  {currentResult.aiPreVisitReminders && currentResult.aiPreVisitReminders.length > 0 && (
                    <ul className="pt-1.5 border-t border-brand-200/60 space-y-1 text-[11px] text-brand-950 list-disc pl-4">
                      {currentResult.aiPreVisitReminders.map((tip) => (
                        <li key={tip}>{tip}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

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

              <div className="pt-1">
                <button
                  onClick={handleSyncToDiary}
                  disabled={currentResult.syncedToDiary || summarizingAi}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-xs font-semibold text-white hover:bg-brand-800 disabled:bg-emerald-700 disabled:opacity-70 transition"
                >
                  <FileText className="h-4 w-4" strokeWidth={1.75} />
                  {currentResult.syncedToDiary
                    ? "已回寫今日健康日記與就診紀錄"
                    : summarizingAi
                    ? "等待 AI 交接摘要完成..."
                    : "儲存並回寫至健康日記"}
                </button>
              </div>
            </div>
          </section>

          <ErCapacityBoard handover={currentResult} summarizingAi={summarizingAi} />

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
