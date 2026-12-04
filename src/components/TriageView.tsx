"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useAppStore } from "@/lib/store";
import {
  detectCategory,
  evaluateTriageRuleEngine,
  getDynamicQuestions,
  TRIAGE_PRESET_SCENARIOS,
} from "@/lib/triageEngine";
import { SoapHandover, TriageLevel } from "@/types/pet";

const LEVEL_STYLES: Record<
  TriageLevel,
  { bg: string; border: string; badge: string; text: string; label: string }
> = {
  red: {
    bg: "bg-red-50/90",
    border: "border-red-300",
    badge: "bg-triage-red text-white",
    text: "text-red-900",
    label: "紅燈｜立即就醫行動",
  },
  amber: {
    bg: "bg-amber-50/90",
    border: "border-amber-300",
    badge: "bg-triage-amber text-white",
    text: "text-amber-950",
    label: "黃燈｜盡速預約或電聯諮詢",
  },
  green: {
    bg: "bg-emerald-50/90",
    border: "border-emerald-300",
    badge: "bg-triage-green text-white",
    text: "text-emerald-950",
    label: "綠燈｜居家觀察與追蹤",
  },
};

export function TriageView() {
  const {
    activePet,
    setActivePetId,
    meds,
    glucose,
    insulin,
    seizures,
    handovers,
    saveHandover,
    jumpToVetJournal,
    showToast,
  } = useAppStore();

  const [step, setStep] = useState<"input" | "questions" | "result">("input");
  const [symptomText, setSymptomText] = useState("");
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaNote, setMediaNote] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentResult, setCurrentResult] = useState<SoapHandover | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);

  const category = useMemo(() => detectCategory(symptomText), [symptomText]);
  const questions = useMemo(
    () => getDynamicQuestions(category, activePet),
    [category, activePet]
  );

  const activeMeds = useMemo(
    () => meds.filter((m) => m.petId === activePet.id && m.status === "active"),
    [meds, activePet.id]
  );

  const recentChronicSnapshot = useMemo(() => {
    const parts: string[] = [];
    const petGlucose = glucose.filter((g) => g.petId === activePet.id);
    const petInsulin = insulin.filter((i) => i.petId === activePet.id);
    const petSeizures = seizures.filter((s) => s.petId === activePet.id);
    if (petInsulin[0]) {
      parts.push(
        `最近胰島素：${petInsulin[0].givenAt}（${petInsulin[0].doseUnits}，注射前${
          petInsulin[0].fedBefore ? "已進食" : "未進食"
        }）`
      );
    }
    if (petGlucose.length > 0) {
      const latest = petGlucose[petGlucose.length - 1];
      parts.push(`最近居家血糖：${latest.valueMgDl} mg/dL（${latest.timeLabel}）`);
    }
    if (petSeizures[0]) {
      parts.push(`最近發作紀錄：${petSeizures[0].timestamp}（持續 ${petSeizures[0].durationSec} 秒）`);
    }
    return parts.length ? parts.join("；") : undefined;
  }, [activePet.id, glucose, insulin, seizures]);

  const petHandovers = useMemo(
    () => handovers.filter((h) => h.petId === activePet.id),
    [handovers, activePet.id]
  );

  const handlePresetClick = (preset: (typeof TRIAGE_PRESET_SCENARIOS)[number]) => {
    setActivePetId(preset.petId);
    setSymptomText(preset.symptomText);
    setMediaNote(preset.mediaNote);
    setMediaPreview("preset");
    setAnswers({});
    setStep("questions");
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setMediaPreview(String(reader.result));
      setMediaNote(`已附現場影像：${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleEvaluate = async () => {
    setIsEvaluating(true);
    const payload = {
      pet: activePet,
      activeMeds,
      symptomText,
      category,
      answers,
      hasMedia: Boolean(mediaPreview),
      mediaNote: mediaNote || undefined,
      recentChronicSnapshot,
    };

    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = await res.json();
        setCurrentResult(json.handover);
      } else {
        setCurrentResult(evaluateTriageRuleEngine(payload));
      }
    } catch {
      setCurrentResult(evaluateTriageRuleEngine(payload));
    } finally {
      setIsEvaluating(false);
      setStep("result");
    }
  };

  const handleSyncToDiary = () => {
    if (!currentResult) return;
    saveHandover(currentResult, true);
    setCurrentResult({ ...currentResult, syncedToDiary: true });
  };

  const resetFlow = () => {
    setStep("input");
    setSymptomText("");
    setAnswers({});
    setMediaPreview(null);
    setMediaNote("");
    setCurrentResult(null);
  };

  return (
    <div className="space-y-5 animate-pop">
      {/* Stage Hero Card */}
      <div className="rounded-3xl bg-gradient-to-br from-tealcare-800 via-tealcare-700 to-tealcare-900 p-5 text-white shadow-card relative overflow-hidden">
        <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-tealcare-100 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" />
              就醫前・LINE 急診事前檢傷＆30 秒交接閉環
            </div>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight">
              夜間突發別慌張，30 秒整理給急診醫師
            </h2>
            <p className="mt-1 text-xs text-tealcare-100/90 leading-relaxed">
              自動帶入 <span className="font-semibold text-white">{activePet.name}</span>{" "}
              已授權的病史與用藥，依規則護欄給出紅／黃／綠行動層級與桃園院所導流方向（絕不做診斷）。
            </p>
          </div>
          {step !== "input" && (
            <button
              onClick={resetFlow}
              className="shrink-0 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/25 transition flex items-center gap-1"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新評估
            </button>
          )}
        </div>

        {/* Baseline Chip Strip */}
        <div className="mt-4 flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-lg bg-black/20 px-2.5 py-1 text-tealcare-50">
            {activePet.avatarEmoji} {activePet.name}｜{activePet.breed} {activePet.ageYears}歲{" "}
            {activePet.weightKg}kg
          </span>
          {activePet.highRiskFactors.map((f) => (
            <span
              key={f}
              className="rounded-lg bg-amber-400/20 border border-amber-300/30 px-2.5 py-1 text-amber-100"
            >
              高風險修飾：{f}
            </span>
          ))}
        </div>
      </div>

      {/* Step 1: Input */}
      {step === "input" && (
        <div className="space-y-4">
          {/* Quick Demo Scenarios */}
          <div className="rounded-3xl bg-white p-4 shadow-soft border border-ivory-200">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-bold text-tealcare-900">
                ⚡ 一鍵測試企劃書 Demo 情境
              </h3>
              <span className="text-[11px] text-slate-500">模擬情境，非真實病例</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {TRIAGE_PRESET_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => handlePresetClick(sc)}
                  className="rounded-xl border border-ivory-200 bg-ivory-50 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:border-tealcare-500 hover:bg-tealcare-50/70 hover:text-tealcare-900 transition"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Free Input Form */}
          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
            <div>
              <label className="block text-sm font-bold text-tealcare-900 mb-1.5">
                描述目前觀察到的異常現象（口語即可）
              </label>
              <textarea
                value={symptomText}
                onChange={(e) => setSymptomText(e.target.value)}
                rows={3}
                placeholder={`例如：${activePet.name} 剛剛開始呼吸很快、一直進出砂盆尿不出來、或是誤食了桌子上的東西...`}
                className="w-full rounded-2xl border border-slate-200 bg-ivory-50/60 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-tealcare-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-tealcare-100 transition"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-tealcare-300 bg-tealcare-50/50 px-3.5 py-2 text-xs font-semibold text-tealcare-800 hover:bg-tealcare-50 transition">
                <Camera className="h-4 w-4 text-tealcare-600" />
                <span>附加現場照片／短片（選填）</span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              <button
                disabled={!symptomText.trim()}
                onClick={() => {
                  setAnswers({});
                  setStep("questions");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-tealcare-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-tealcare-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                開始 2–3 題關鍵追問
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {mediaPreview && (
              <div className="flex items-center gap-3 rounded-2xl bg-ivory-100 p-3 text-xs text-tealcare-900">
                <CheckCircle2 className="h-4 w-4 text-tealcare-600 shrink-0" />
                <span className="truncate">{mediaNote}</span>
              </div>
            )}
          </div>

          {/* Previous Handovers Quick Access */}
          {petHandovers.length > 0 && (
            <div className="rounded-3xl bg-white p-4 shadow-soft border border-ivory-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-tealcare-900">
                  📋 {activePet.name} 的近期 30 秒交接單
                </h3>
                <span className="text-[11px] text-slate-500">點擊立即出示給急診團隊</span>
              </div>
              {petHandovers.map((ho) => (
                <button
                  key={ho.id}
                  onClick={() => {
                    setCurrentResult(ho);
                    setStep("result");
                  }}
                  className="w-full rounded-2xl border border-slate-100 bg-ivory-50/80 p-3.5 text-left hover:border-tealcare-300 transition flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          LEVEL_STYLES[ho.level].badge
                        }`}
                      >
                        {LEVEL_STYLES[ho.level].label}
                      </span>
                      <span className="text-[11px] text-slate-500">{ho.createdAt}</span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-800 truncate">
                      {ho.chiefComplaintTimeline}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 2: Dynamic Follow-up Questions */}
      {step === "questions" && (
        <div className="rounded-3xl bg-white p-5 shadow-card border border-ivory-200 space-y-5 animate-pop">
          <div className="rounded-2xl bg-ivory-100 p-3.5 text-xs text-slate-700">
            <span className="font-bold text-tealcare-900">已記錄主訴：</span>
            {symptomText}
            {mediaNote && (
              <div className="mt-1 text-tealcare-700 font-medium">📎 {mediaNote}</div>
            )}
          </div>

          <div className="space-y-4">
            {questions.map((q, idx) => (
              <div key={q.id} className="space-y-2">
                <p className="text-sm font-bold text-tealcare-900">
                  追問 {idx + 1}：{q.question}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt) => {
                    const selected = answers[q.id] === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: opt.value }))
                        }
                        className={`rounded-2xl border p-3 text-left text-xs font-medium transition ${
                          selected
                            ? "border-tealcare-600 bg-tealcare-50 text-tealcare-900 ring-2 ring-tealcare-200"
                            : "border-slate-200 bg-white text-slate-700 hover:border-tealcare-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <button
              onClick={() => setStep("input")}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              返回修改描述
            </button>
            <button
              onClick={handleEvaluate}
              disabled={isEvaluating}
              className="inline-flex items-center gap-2 rounded-xl bg-tealcare-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-tealcare-700 transition"
            >
              <ShieldCheck className="h-4 w-4" />
              {isEvaluating ? "檢傷護欄分析中..." : "產出行動建議與 30 秒交接單"}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 text-right">
            * 若有未填項目，系統將依安全護欄自動採「保守升級」原則。
          </p>
        </div>
      )}

      {/* Step 3: Result + Routing + 30s SOAP Handover */}
      {step === "result" && currentResult && (
        <div className="space-y-4 animate-pop">
          {/* Mandatory Official Disclaimer at Top of Result */}
          <DisclaimerBanner label="行動層級建議・非醫療診斷" />

          {/* Action Level Card */}
          <div
            className={`rounded-3xl border-2 p-5 shadow-card ${
              LEVEL_STYLES[currentResult.level].bg
            } ${LEVEL_STYLES[currentResult.level].border}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  LEVEL_STYLES[currentResult.level].badge
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {LEVEL_STYLES[currentResult.level].label}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                <Clock className="h-3.5 w-3.5" />
                再評估時間窗：{currentResult.reevalWindow}
              </span>
            </div>

            <h3 className={`mt-3 text-lg font-bold ${LEVEL_STYLES[currentResult.level].text}`}>
              {currentResult.actionTitle}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {currentResult.actionSummary}
            </p>

            {/* Escalation Guardrails */}
            <div className="mt-4 rounded-2xl bg-white/80 p-3.5 border border-black/5">
              <p className="text-xs font-bold text-slate-800 mb-1.5">
                ⚠️ 惡化立即轉紅燈警戒線：
              </p>
              <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                {currentResult.escalationConditions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* 30-Second SOAP Pre-Handover Card */}
          <div className="rounded-3xl bg-white border border-tealcare-200 shadow-card overflow-hidden">
            <div className="bg-tealcare-800 px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-tealcare-200">
                  PAWRELAY 30 秒急診預先交接摘要（供獸醫師參考，非醫療診斷）
                </p>
                <h4 className="text-base font-bold mt-0.5">
                  {activePet.avatarEmoji} {activePet.name}｜{activePet.species === "cat" ? "貓" : "犬"}／
                  {activePet.ageYears} 歲／{activePet.neutered ? "已絕育" : "未絕育"}
                  {activePet.sex === "male" ? "公" : "母"}／約 {activePet.weightKg} kg
                </h4>
              </div>
              <span className="text-[11px] bg-white/15 px-2.5 py-1 rounded-lg">
                {currentResult.createdAt}
              </span>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-ivory-50 p-3.5 border border-ivory-200">
                  <p className="font-bold text-tealcare-900 mb-1">1. 主訴與時間軸（S）</p>
                  <p className="text-slate-700 leading-relaxed">
                    {currentResult.chiefComplaintTimeline}
                  </p>
                </div>

                <div className="rounded-2xl bg-ivory-50 p-3.5 border border-ivory-200">
                  <p className="font-bold text-tealcare-900 mb-1">2. 關鍵觀察與多模態資料（O）</p>
                  <ul className="space-y-1 text-slate-700 list-disc pl-4">
                    {currentResult.keyObservations.map((o) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                  {currentResult.multimodalNote && (
                    <p className="mt-1.5 font-medium text-tealcare-700">
                      📎 {currentResult.multimodalNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-tealcare-50/50 p-3.5 border border-tealcare-100 space-y-1.5">
                <p className="font-bold text-tealcare-900">
                  3. 飼主授權帶入之病史、目前用藥與過敏紀錄
                </p>
                <p className="text-slate-700">
                  <span className="font-semibold">既有病史：</span>
                  {currentResult.authorizedHistory.chronicConditions.join("、")}
                </p>
                <p className="text-slate-700">
                  <span className="font-semibold">目前用藥：</span>
                  {currentResult.authorizedHistory.activeMedsSummary.join("；")}
                </p>
                <p className="text-slate-700">
                  <span className="font-semibold">過敏／不良反應：</span>
                  {currentResult.authorizedHistory.allergies.join("、")}
                </p>
                {currentResult.authorizedHistory.recentChronicSnapshot && (
                  <p className="text-red-800 font-medium bg-red-50 rounded-xl px-2.5 py-1.5">
                    🩺 慢性病最新快照：{currentResult.authorizedHistory.recentChronicSnapshot}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  onClick={handleSyncToDiary}
                  disabled={currentResult.syncedToDiary}
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-2xl bg-tealcare-600 px-4 py-3 text-xs font-bold text-white hover:bg-tealcare-700 disabled:bg-emerald-600/80 transition"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  {currentResult.syncedToDiary
                    ? "已回寫今日日記與就診紀錄 ✓"
                    : "一鍵回寫今日日記與就診紀錄"}
                </button>
                <button
                  onClick={() => jumpToVetJournal(currentResult.suggestedJournalQuery)}
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-tealcare-600 bg-white px-4 py-3 text-xs font-bold text-tealcare-800 hover:bg-tealcare-50 transition"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  切換獸醫師端｜查最新 JAVMA / JVIM 文獻
                </button>
              </div>
            </div>
          </div>

          {/* Taoyuan Demo Clinic Routing */}
          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-tealcare-600" />
                桃園急診／專科導流方向（示範場域資料）
              </h4>
              <span className="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full font-medium">
                出發前請先電聯確認收治
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {currentResult.recommendedClinics.map((clinic) => (
                <div
                  key={clinic.id}
                  className="rounded-2xl border border-slate-200 bg-ivory-50/70 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{clinic.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {clinic.district}・約 {clinic.distanceKm} km
                      </p>
                    </div>
                    {clinic.singleVetNightShift && (
                      <span className="shrink-0 rounded-lg bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        夜間單醫・務必先電聯
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {clinic.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded-md bg-white border border-tealcare-200 px-2 py-0.5 text-[10px] font-medium text-tealcare-800"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{clinic.note}</p>
                  <button
                    onClick={() =>
                      showToast(
                        "模擬先電聯確認收治",
                        `撥號至 ${clinic.name}（${clinic.phone}），建議主動告知交接單重點。`
                      )
                    }
                    className="w-full mt-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-tealcare-900 px-3 py-2 text-xs font-semibold text-white hover:bg-tealcare-800 transition"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    先電聯確認能否收治（{clinic.phone}）
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <Stethoscope className="h-3.5 w-3.5" />
            <span>本交接單可同步透過 LINE 官方帳號 Flex Message 推送給飼主與授權家庭成員</span>
          </div>
        </div>
      )}
    </div>
  );
}
