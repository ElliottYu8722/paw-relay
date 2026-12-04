"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  HeartHandshake,
  Info,
  ShieldCheck,
  Sparkles,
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
          message: `有題目尚待釐清：${q.explanation}（已為您高亮對應原文段落）`,
        });
        return;
      }
    }

    setQuizFeedback({
      passed: true,
      message: `太棒了！全部答對，已核實發放共好健康點數 +${activeArticle.points} 點。`,
    });
    completeEduQuiz(activeArticle.id, activeArticle.title, activeArticle.points);
  };

  return (
    <div className="space-y-4 animate-pop">
      {/* Points Balance Hero */}
      <div className="rounded-3xl bg-gradient-to-br from-tealcare-900 via-tealcare-800 to-emerald-900 p-5 text-white shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-tealcare-100">
              <HeartHandshake className="h-3.5 w-3.5" />
              共好健康點數・提升診後與慢性病配合度
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight">{totalPoints}</span>
              <span className="text-sm text-tealcare-200 font-medium">共好點數</span>
            </div>
          </div>
          <div className="rounded-2xl bg-black/25 px-3.5 py-2 text-[11px] text-tealcare-100 space-y-0.5 max-w-xs">
            <p className="font-bold text-white">核心原則（不折損醫療專業價值）</p>
            <p>✓ 準時回診、按時給藥、居家監測、衛教學習累點</p>
            <p>✕ 明確排除捐款換點，避免資源不平等</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-[11px] text-tealcare-50 flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            <strong>提案制度構想（待驗證）：</strong>
            點數折抵未來自付醫療費之兌換金擬由合作夥伴、贊助者或保險提撥，絕不要求院所調降專業診療費；相關資金流與法規尚待檢視，目前僅為規則與核實流程示意。
          </span>
        </div>
      </div>

      {/* Interactive Vet-Reviewed Education + Quiz */}
      <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-tealcare-600" />
              零門檻衛教學習＆理解小測驗（在家就能累點）
            </h3>
            <p className="text-[11px] text-slate-500">
              題目與解說皆嚴格取材自經獸醫師審閱之原文，不新增醫療建議；每篇限領一次。
            </p>
          </div>
        </div>

        {/* Article Picker */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                className={`rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-tealcare-600 bg-tealcare-50 ring-2 ring-tealcare-200"
                    : "border-slate-200 bg-ivory-50 hover:border-tealcare-300"
                }`}
              >
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="font-bold text-tealcare-800">{art.category}</span>
                  {done ? (
                    <span className="text-emerald-700 font-bold">已領 +{art.points} ✓</span>
                  ) : (
                    <span className="text-amber-700 font-bold">+{art.points} 點</span>
                  )}
                </div>
                <p className="text-xs font-bold text-slate-900 line-clamp-2">{art.title}</p>
              </button>
            );
          })}
        </div>

        {/* Article Body */}
        <div className="rounded-2xl bg-ivory-50 p-4 border border-ivory-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="font-bold text-tealcare-900 text-sm">{activeArticle.title}</span>
            <span>{activeArticle.reviewedBy}・約 {activeArticle.readTimeMin} 分鐘</span>
          </div>
          {activeArticle.paragraphs.map((p, idx) => {
            const highlighted = quizFeedback?.wrongParagraphIndex === idx;
            return (
              <p
                key={idx}
                className={`text-xs leading-relaxed rounded-xl p-2 transition ${
                  highlighted
                    ? "bg-amber-100 border border-amber-300 text-amber-950 font-medium"
                    : "text-slate-700"
                }`}
              >
                {highlighted && <span className="font-bold mr-1">👉 [對應重點段落]</span>}
                {p}
              </p>
            );
          })}
        </div>

        {/* 3-Question Quiz */}
        <div className="space-y-3">
          <p className="text-xs font-bold text-tealcare-900 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-tealcare-600" />
            理解小測驗（全對即自動核實 +{activeArticle.points} 點）
          </p>
          {activeArticle.quiz.map((q, qIdx) => (
            <div key={q.id} className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
              <p className="text-xs font-bold text-slate-900">
                Q{qIdx + 1}. {q.question}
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
                      className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition ${
                        chosen
                          ? "border-tealcare-600 bg-tealcare-50 font-bold text-tealcare-900"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-ivory-50"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {quizFeedback && (
            <div
              className={`rounded-2xl p-3 text-xs font-medium ${
                quizFeedback.passed
                  ? "bg-emerald-50 border border-emerald-200 text-emerald-900"
                  : "bg-amber-50 border border-amber-300 text-amber-950"
              }`}
            >
              {quizFeedback.message}
            </div>
          )}

          <button
            disabled={isCompleted}
            onClick={handleSubmitQuiz}
            className="w-full rounded-2xl bg-tealcare-600 py-3 text-xs font-bold text-white hover:bg-tealcare-700 disabled:bg-emerald-600/80 transition flex items-center justify-center gap-1.5"
          >
            {isCompleted ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                已完成本篇測驗並領取 +{activeArticle.points} 點
              </>
            ) : (
              <>
                <Award className="h-4 w-4" />
                提交小測驗並核實點數
              </>
            )}
          </button>
        </div>
      </div>

      {/* Points Verification Ledger */}
      <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-3">
        <h4 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-tealcare-600" />
          可稽核點數明細（診後配合優先・非捐款來源）
        </h4>
        <div className="space-y-2">
          {pointHistory.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-ivory-50 border border-ivory-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-tealcare-100 px-2 py-0.5 text-[10px] font-bold text-tealcare-900">
                    {item.category}
                  </span>
                  <span className="text-[10px] text-slate-500">{item.date}</span>
                  <span className="text-[10px] text-emerald-700 font-semibold">
                    {item.verificationStatus}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-800 truncate">{item.title}</p>
              </div>
              <span className="shrink-0 text-sm font-bold text-tealcare-700">+{item.points}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
