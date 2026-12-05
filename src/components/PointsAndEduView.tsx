"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Info,
  ShieldCheck,
} from "lucide-react";
import { EDU_ARTICLES } from "@/data/demoData";
import { useAppStore } from "@/lib/store";

export function PointsAndEduView() {
  const { pointHistory, completedEduIds, completeEduQuiz } = useAppStore();

  const [selectedArticleId, setSelectedArticleId] = useState<string>(EDU_ARTICLES[0].id);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [quizFeedback, setQuizFeedback] = useState<{
    passed: boolean;
    wrongParagraphIndex?: number;
    message: string;
  } | null>(null);

  const totalPoints = useMemo(
    () => pointHistory.reduce((sum, item) => sum + item.points, 0),
    [pointHistory]
  );

  const activeArticle =
    EDU_ARTICLES.find((a) => a.id === selectedArticleId) || EDU_ARTICLES[0];
  const isCompleted = completedEduIds.includes(activeArticle.id);

  const handleSubmitQuiz = () => {
    for (const q of activeArticle.quiz) {
      const picked = selectedAnswers[q.id];
      if (picked === undefined) {
        setQuizFeedback({
          passed: false,
          message: "請先完成所有理解小測驗題目再提交。",
        });
        return;
      }
      if (picked !== q.correctIndex) {
        setQuizFeedback({
          passed: false,
          wrongParagraphIndex: q.sourceParagraphIndex,
          message: `${q.explanation}（已於上方高亮對應原文段落）`,
        });
        return;
      }
    }

    setQuizFeedback({
      passed: true,
      message: `全部答對，已核實發放共好健康點數 +${activeArticle.points} 點。`,
    });
    completeEduQuiz(activeArticle.id, activeArticle.title, activeArticle.points);
  };

  return (
    <div className="space-y-5 animate-fade">
      {/* Points Summary Card */}
      <section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 sm:p-6 text-white shadow-elevated space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Co-Wellbeing Health Points
            </p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="text-4xl font-semibold tracking-tight tabular-nums">
                {totalPoints}
              </span>
              <span className="text-xs text-zinc-400 font-medium">已核實共好點數</span>
            </div>
          </div>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 px-4 py-3 text-[11px] text-zinc-300 space-y-1 max-w-xs">
            <p className="font-semibold text-white">制度核心原則</p>
            <p>・準時回診、按時給藥、居家監測與衛教學習累點</p>
            <p>・明確排除捐款換點，不要求院所調降專業診療費</p>
          </div>
        </div>

        <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 text-[11px] text-zinc-400 flex items-start gap-2">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-zinc-500" />
          <span>
            提案構想（待驗證）：醫療自付額折抵兌換金擬由合作夥伴、贊助者或保險提撥；相關資金流與法規尚待檢視，目前僅為核實規則示意。
          </span>
        </div>
      </section>

      {/* Vet-Reviewed Education + Quiz */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
            Vet-Reviewed Micro-Learning
          </p>
          <h3 className="text-base font-semibold text-slate-950 mt-0.5 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            零門檻衛教閱讀與理解小測驗
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            題目嚴格取材自經獸醫師審閱之原文，不新增醫療建議；每篇限領一次。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {EDU_ARTICLES.map((art) => {
            const active = art.id === activeArticle.id;
            const done = completedEduIds.includes(art.id);
            return (
              <button
                key={art.id}
                onClick={() => {
                  setSelectedArticleId(art.id);
                  setSelectedAnswers({});
                  setQuizFeedback(null);
                }}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                    : "border-slate-200/80 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between text-[10px] mb-1.5">
                  <span className="font-semibold text-slate-500">{art.category}</span>
                  {done ? (
                    <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                      <Check className="h-3 w-3" /> +{art.points}
                    </span>
                  ) : (
                    <span className="text-brand-700 font-semibold tabular-nums">+{art.points} 點</span>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                  {art.title}
                </p>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
            <span className="font-semibold text-slate-950 text-sm">{activeArticle.title}</span>
            <span className="text-[11px] text-slate-400">
              {activeArticle.reviewedBy}・約 {activeArticle.readTimeMin} 分鐘
            </span>
          </div>
          {activeArticle.paragraphs.map((p, idx) => {
            const highlighted = quizFeedback?.wrongParagraphIndex === idx;
            return (
              <p
                key={idx}
                className={`text-xs leading-relaxed rounded-lg p-2.5 transition ${
                  highlighted
                    ? "bg-amber-50 border border-amber-300 text-amber-950 font-medium"
                    : "text-slate-600"
                }`}
              >
                {highlighted && (
                  <span className="font-semibold text-amber-800 mr-1.5">[對應原文段落]</span>
                )}
                {p}
              </p>
            );
          })}
        </div>

        <div className="space-y-3">
          {activeArticle.quiz.map((q, qIdx) => (
            <div key={q.id} className="rounded-xl border border-slate-200/80 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-900">
                <span className="text-slate-400 mr-1.5 tabular-nums">Q{qIdx + 1}</span>
                {q.question}
              </p>
              <div className="space-y-1.5">
                {q.options.map((opt, optIdx) => {
                  const chosen = selectedAnswers[q.id] === optIdx;
                  return (
                    <button
                      key={opt}
                      onClick={() =>
                        setSelectedAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                      }
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition flex items-center justify-between ${
                        chosen
                          ? "border-brand-700 bg-brand-50/70 font-semibold text-brand-900"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{opt}</span>
                      {chosen && <Check className="h-3.5 w-3.5 text-brand-700 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {quizFeedback && (
            <div
              className={`rounded-xl p-3.5 text-xs font-medium border ${
                quizFeedback.passed
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-amber-50 border-amber-200 text-amber-950"
              }`}
            >
              {quizFeedback.message}
            </div>
          )}

          <button
            disabled={isCompleted}
            onClick={handleSubmitQuiz}
            className="w-full rounded-xl bg-slate-900 py-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-emerald-700 transition inline-flex items-center justify-center gap-1.5"
          >
            {isCompleted ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                已完成測驗並核實 +{activeArticle.points} 點
              </>
            ) : (
              <>
                <Award className="h-4 w-4" />
                提交理解小測驗
              </>
            )}
          </button>
        </div>
      </section>

      {/* Auditable Ledger */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" />
          可稽核點數明細
        </h4>
        <div className="divide-y divide-slate-100">
          {pointHistory.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-400">
              目前尚未累積點數。完成上方衛教理解小測驗、按時登錄給藥或居家監測紀錄即可開始累積。
            </p>
          )}
          {pointHistory.map((item) => (
            <div
              key={item.id}
              className="py-3 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    {item.category}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">{item.date}</span>
                  <span className="text-[10px] text-emerald-700 font-medium">
                    {item.verificationStatus}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-800 truncate">{item.title}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold text-brand-700 tabular-nums">
                +{item.points}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
