"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertOctagon,
  ArrowRight,
  BookOpenCheck,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  MapPin,
  Paperclip,
  Phone,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { useAppStore } from "@/lib/store";
import {
  CATEGORY_LABELS,
  detectCategory,
  evaluateTriageRuleEngine,
  getDynamicQuestions,
  TRIAGE_PRESET_SCENARIOS,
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

const QUICK_SYMPTOM_CHIPS = [
  { label: "排尿異常／無尿", template: "頻繁進出廁所或貓砂盆、排尿困難或無尿液排出。" },
  { label: "吐血／誤吞尖銳異物", template: "疑似誤吞尖銳異物（如玻璃、骨頭）或出現吐血、出血現象。" },
  { label: "呼吸急促／張口喘", template: "呼吸明顯費力、起伏劇烈或出現張口呼吸。" },
  { label: "誤食毒物／藥物", template: "疑似誤食巧克力、百合、人類藥物或不明毒物。" },
  { label: "眼部突發紅腫", template: "眼睛突然緊閉睜不開、明顯紅腫、流淚或混濁。" },
  { label: "抽搐／突然無力", template: "出現肢體抽動、抽搐、走路搖晃或突然虛弱無力。" },
];

export function TriageView() {
  const {
    isDemoActive,
    activePet,
    meds,
    glucose,
    insulin,
    seizures,
    handovers,
    saveHandover,
    jumpToVetJournal,
    pendingDemoScenarioId,
    clearPendingDemoScenario,
    showToast,
  } = useAppStore();

  const [step, setStep] = useState<"input" | "questions" | "result">("input");
  const [symptomText, setSymptomText] = useState("");
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaNote, setMediaNote] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentResult, setCurrentResult] = useState<SoapHandover | null>(null);
  const [copiedSoap, setCopiedSoap] = useState(false);

  const category = useMemo(() => detectCategory(symptomText), [symptomText]);
  const questions = useMemo(
    () => (activePet ? getDynamicQuestions(category, activePet) : []),
    [category, activePet]
  );

  const activeMeds = useMemo(
    () =>
      activePet
        ? meds.filter((m) => m.petId === activePet.id && m.status === "active")
        : [],
    [meds, activePet]
  );

  const recentChronicSnapshot = useMemo(() => {
    if (!activePet) return undefined;
    const parts: string[] = [];
    const petGlucose = glucose.filter((g) => g.petId === activePet.id);
    const petInsulin = insulin.filter((i) => i.petId === activePet.id);
    const petSeizures = seizures.filter((s) => s.petId === activePet.id);
    if (petInsulin[0]) {
      parts.push(
        `最近胰島素 ${petInsulin[0].givenAt}（${petInsulin[0].doseUnits}，注射前${
          petInsulin[0].fedBefore ? "已進食" : "未進食"
        }）`
      );
    }
    if (petGlucose.length > 0) {
      const latest = petGlucose[petGlucose.length - 1];
      parts.push(`最近居家血糖 ${latest.valueMgDl} mg/dL（${latest.timeLabel}）`);
    }
    if (petSeizures[0]) {
      parts.push(`最近發作 ${petSeizures[0].timestamp}（持續 ${petSeizures[0].durationSec} 秒）`);
    }
    return parts.length ? parts.join("；") : undefined;
  }, [activePet, glucose, insulin, seizures]);

  const petHandovers = useMemo(
    () => (activePet ? handovers.filter((h) => h.petId === activePet.id) : []),
    [handovers, activePet]
  );

  useEffect(() => {
    if (!pendingDemoScenarioId) return;
    const preset = TRIAGE_PRESET_SCENARIOS.find((s) => s.id === pendingDemoScenarioId);
    if (preset) {
      setSymptomText(preset.symptomText);
      setMediaNote(preset.mediaNote);
      setMediaPreview("preset");
      setAnswers({});
      setCurrentResult(null);
      setStep("questions");
    }
    clearPendingDemoScenario();
  }, [pendingDemoScenarioId, clearPendingDemoScenario]);

  if (!activePet) {
    return <NoPetOnboarding contextTitle="急診事前分級與 30 秒交接單" />;
  }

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
    const result = evaluateTriageRuleEngine({
      pet: activePet,
      activeMeds,
      symptomText,
      category,
      answers,
      hasMedia: Boolean(mediaPreview),
      mediaNote: mediaNote || undefined,
      recentChronicSnapshot,
      includeDemoClinics: isDemoActive,
    });
    setCurrentResult(result);
    setStep("result");
  };

  const handleSyncToDiary = () => {
    if (!currentResult) return;
    saveHandover(currentResult, true);
    setCurrentResult({ ...currentResult, syncedToDiary: true });
  };

  const handleCopySoapText = async () => {
    if (!currentResult) return;
    const text = [
      `【PawRelay 30 秒急診預先交接單（供獸醫師參考，非醫療診斷）】`,
      `毛孩：${activePet.name}（${activePet.species === "cat" ? "貓" : "犬"}／${activePet.breed}／${activePet.ageYears}歲／${activePet.weightKg}kg）`,
      `行動分級：${currentResult.actionTitle}`,
      `主訴時間軸：${currentResult.chiefComplaintTimeline}`,
      `關鍵觀察：${currentResult.keyObservations.join("；")}`,
      `既有病史：${currentResult.authorizedHistory.chronicConditions.join("、")}`,
      `目前用藥：${currentResult.authorizedHistory.activeMedsSummary.join("；")}`,
      `過敏史：${currentResult.authorizedHistory.allergies.join("、")}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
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
    setAnswers({});
    setMediaPreview(null);
    setMediaNote("");
    setCurrentResult(null);
  };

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
              自動依您輸入的症狀切換對應臨床追問題庫，並整合{" "}
              <span className="font-medium text-slate-900">{activePet.name}</span>{" "}
              已授權的病史與用藥產出交接單，不執行醫療診斷。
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
            <span>{activePet.breed}</span>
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
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-slate-900">
                描述目前觀察到的異常變化
              </label>
              {symptomText.trim() && (
                <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[11px] font-medium text-brand-800">
                  偵測分類：{CATEGORY_LABELS[category]}
                </span>
              )}
            </div>

            <textarea
              value={symptomText}
              onChange={(e) => setSymptomText(e.target.value)}
              rows={3}
              placeholder={`例如：${activePet.name} 吃到碎玻璃一直吐血、頻繁蹲砂盆無尿、或呼吸很喘...`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10 transition"
            />

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-400">常見狀況快速帶入</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SYMPTOM_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() =>
                      setSymptomText((prev) =>
                        prev.trim() ? `${prev.trim()} ${chip.template}` : chip.template
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 transition"
                  >
                    + {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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

              <button
                disabled={!symptomText.trim()}
                onClick={() => {
                  setAnswers({});
                  setStep("questions");
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition"
              >
                進入對應關鍵追問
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

      {/* STEP 2: DYNAMIC QUESTIONS */}
      {step === "questions" && (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-elevated space-y-6 animate-fade">
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 text-xs text-slate-700 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                主訴紀錄
              </p>
              <span className="rounded bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                已切換至「{CATEGORY_LABELS[category]}」專屬追問
              </span>
            </div>
            <p className="text-sm text-slate-900 leading-relaxed">{symptomText}</p>
            {mediaNote && (
              <p className="text-brand-700 font-medium flex items-center gap-1.5 pt-1">
                <Paperclip className="h-3.5 w-3.5" />
                {mediaNote}
              </p>
            )}
          </div>

          <div className="space-y-5">
            {questions.map((q, idx) => (
              <div key={q.id} className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900">
                  <span className="text-slate-400 mr-1.5 tabular-nums">0{idx + 1}</span>
                  {q.question}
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
                        className={`rounded-xl border px-3.5 py-3 text-left text-xs font-medium transition flex items-center justify-between gap-2 ${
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
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              onClick={() => setStep("input")}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 transition"
            >
              返回修改
            </button>
            <button
              onClick={handleEvaluate}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
              產出行動建議與 30 秒交接單
            </button>
          </div>
          <p className="text-[11px] text-slate-400 text-right">
            若關鍵資訊缺漏，系統將依安全護欄自動採取保守升級原則。
          </p>
        </section>
      )}

      {/* STEP 3: RESULT & 30s SOAP HANDOVER */}
      {step === "result" && currentResult && (
        <div className="space-y-5 animate-fade">
          <DisclaimerBanner label="合規提示" />

          {/* Action Level Card */}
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

            {/* Critical Do-Not-Harm Warnings (e.g., Do NOT induce vomiting for glass!) */}
            {currentResult.firstAidWarnings && currentResult.firstAidWarnings.length > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-rose-900 flex items-center gap-1.5">
                  <AlertOctagon className="h-4 w-4 text-rose-600 shrink-0" />
                  出發前安全注意事項（避免二度傷害）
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

          {/* 30-Second SOAP Pre-Handover Card */}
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
              <button
                onClick={handleCopySoapText}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-white transition"
              >
                {copiedSoap ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSoap ? "已複製文字" : "複製傳至 LINE"}
              </button>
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
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    02 / 關鍵觀察與附件 (Objective)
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
                    慢性病最新快照：{currentResult.authorizedHistory.recentChronicSnapshot}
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

          {/* Real-world Nearby 24H Hospital Search + Demo Clinics (ONLY in Demo Mode) */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                {isDemoActive ? "桃園急診／專科導流方向（Demo 示範院所）" : "尋找附近急診與出發前電聯確認"}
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
                {currentResult.recommendedClinics.map((clinic) => (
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
                        {clinic.singleVetNightShift && (
                          <span className="shrink-0 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            夜間單醫值班
                          </span>
                        )}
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
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
