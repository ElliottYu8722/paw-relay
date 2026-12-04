"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FlaskConical,
  Loader2,
  Search,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useAppStore } from "@/lib/store";
import { JournalArticle } from "@/types/pet";

const QUICK_VET_QUERIES = [
  { label: "🐱 貓 SGLT2 糖尿病新療法", query: "feline diabetes mellitus SGLT2 inhibitor bexagliflozin velagliflozin" },
  { label: "⚖️ ACVIM 系統性高血壓共識", query: "ACVIM consensus systemic hypertension dogs cats" },
  { label: "⚡ 犬癲癇治療共識與新試驗", query: "canine idiopathic epilepsy ACVIM consensus antiepileptic" },
  { label: "🚨 公貓尿道阻塞急診處置", query: "feline urethral obstruction emergency management" },
  { label: "👁️ 小動物角膜潰瘍最新文獻", query: "corneal ulcer canine feline treatment" },
];

export function VetWorkspaceView() {
  const { activePet, handovers, bloodTests, meds, vetJournalSeedQuery } = useAppStore();

  const [query, setQuery] = useState(vetJournalSeedQuery);
  const [journal, setJournal] = useState<"all" | "JAVMA" | "JVIM" | "JVECC" | "VOP">("all");
  const [trialsOnly, setTrialsOnly] = useState(false);
  const [consensusOnly, setConsensusOnly] = useState(false);
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(true);
  const [sort, setSort] = useState<"date" | "relevance">("date");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hitCount, setHitCount] = useState<number>(0);
  const [articles, setArticles] = useState<JournalArticle[]>([]);
  const [aiSynthesis, setAiSynthesis] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState<boolean>(false);
  const [expandedPmid, setExpandedPmid] = useState<string | null>(null);

  const latestHandover = useMemo(
    () => handovers.find((h) => h.petId === activePet.id) || handovers[0],
    [handovers, activePet.id]
  );

  const latestBloodFlags = useMemo(() => {
    const reports = bloodTests.filter((b) => b.petId === activePet.id);
    const latest = reports[reports.length - 1];
    if (!latest) return [];
    return latest.metrics.filter((m) => m.value > m.refHigh || m.value < m.refLow);
  }, [bloodTests, activePet.id]);

  const activeMeds = useMemo(
    () => meds.filter((m) => m.petId === activePet.id && m.status === "active"),
    [meds, activePet.id]
  );

  const runSearch = useCallback(
    async (overrideQuery?: string) => {
      const targetQ = (overrideQuery ?? query).trim();
      if (!targetQ) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          q: targetQ,
          journal,
          trials: String(trialsOnly),
          consensus: String(consensusOnly),
          oa: String(openAccessOnly),
          recent: String(recentOnly),
          sort,
        });
        const res = await fetch(`/api/journals/search?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "無法連線至期刊索引服務");
        }
        setArticles(data.articles || []);
        setHitCount(data.hitCount || 0);
        setAiSynthesis(data.aiSynthesis || null);
        setAiEnabled(Boolean(data.aiEnabled));
        if (data.articles?.[0]) {
          setExpandedPmid(data.articles[0].pmid);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "查詢發生錯誤");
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
    runSearch(vetJournalSeedQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vetJournalSeedQuery, journal, trialsOnly, consensusOnly, openAccessOnly, recentOnly, sort]);

  return (
    <div className="space-y-5 animate-pop">
      {/* Vet Mode Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-tealcare-900 to-slate-900 p-5 text-white shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-tealcare-500/25 border border-tealcare-300/30 px-3 py-1 text-[11px] font-semibold text-tealcare-100">
              <Stethoscope className="h-3.5 w-3.5" />
              執業獸醫師專屬工作台（Vet Evidence Mode）
            </span>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight">
              30 秒交接病史 × 即時串接 JAVMA / JVIM (ACVIM) 最新文獻
            </h2>
            <p className="mt-1 text-xs text-slate-300 leading-relaxed max-w-2xl">
              突破教科書出版時差：直接即時連線 PubMed 與 Europe PMC 公開索引，查找最新同儕審查文獻、ACVIM 共識指引與臨床試驗（Clinical Trials），輔助獸醫師臨床決策。
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2 text-[11px] text-tealcare-100">
            <p className="font-bold text-white">合法即時索引來源</p>
            <p>PubMed (NCBI) ・ Europe PMC</p>
            <p className="text-emerald-300 font-semibold mt-0.5">● 免費即時連線中</p>
          </div>
        </div>
      </div>

      {/* Incoming Patient 30s Clinical Context Strip */}
      <div className="rounded-3xl bg-white p-5 shadow-soft border border-tealcare-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-tealcare-700 uppercase tracking-wider">
              INCOMING PATIENT CONTEXT（飼主端授權同步）
            </p>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              {activePet.avatarEmoji} {activePet.name}｜{activePet.breed}・{activePet.ageYears} 歲・
              {activePet.weightKg} kg
            </h3>
          </div>
          {latestHandover && (
            <button
              onClick={() => {
                setQuery(latestHandover.suggestedJournalQuery);
                runSearch(latestHandover.suggestedJournalQuery);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tealcare-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-tealcare-700 transition"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              以此病例帶入期刊查詢
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
            <p className="font-bold text-tealcare-900 mb-1">最新交接主訴</p>
            <p className="text-slate-700 line-clamp-3">
              {latestHandover?.chiefComplaintTimeline || "近期無急診交接紀錄"}
            </p>
          </div>
          <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
            <p className="font-bold text-tealcare-900 mb-1">目前使用中處方藥</p>
            <p className="text-slate-700 line-clamp-3">
              {activeMeds.length
                ? activeMeds.map((m) => `${m.name}${m.eyeSide ? ` (${m.eyeSide})` : ""}`).join("；")
                : "無登錄使用中處方"}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/70 p-3 border border-amber-200">
            <p className="font-bold text-amber-950 mb-1">血檢待討論項目</p>
            <p className="text-amber-900 line-clamp-3">
              {latestBloodFlags.length
                ? latestBloodFlags.map((m) => `${m.code}: ${m.value} ${m.unit}`).join("、")
                : "最近一次血檢數值皆在報告參考區間內"}
            </p>
          </div>
        </div>
      </div>

      {/* Live Journal & Clinical Trial Search Engine */}
      <div className="rounded-3xl bg-white p-5 shadow-card border border-ivory-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
            <FlaskConical className="h-4 w-4 text-tealcare-600" />
            即時獸醫期刊＆臨床試驗檢索（JAVMA / JVIM / JVECC / Vet Ophthalmol）
          </h3>
          <span className="text-[11px] text-slate-500">
            {loading ? "即時檢索中..." : `共找到約 ${hitCount.toLocaleString()} 篇相符文獻（顯示前 ${articles.length} 篇）`}
          </span>
        </div>

        {/* Search Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="輸入英文臨床關鍵字、藥物或疾病（例如：feline diabetes SGLT2, ACVIM epilepsy, corneal ulcer）..."
              className="w-full rounded-2xl border border-slate-200 bg-ivory-50 pl-10 pr-4 py-3 text-xs sm:text-sm focus:border-tealcare-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-tealcare-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="shrink-0 rounded-2xl bg-tealcare-700 px-5 py-3 text-xs sm:text-sm font-bold text-white hover:bg-tealcare-800 disabled:opacity-50 transition inline-flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            搜尋最新文獻
          </button>
        </form>

        {/* Quick Preset Chips */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_VET_QUERIES.map((preset) => (
            <button
              key={preset.label}
              onClick={() => {
                setQuery(preset.query);
                runSearch(preset.query);
              }}
              className="rounded-xl border border-ivory-200 bg-ivory-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-tealcare-500 hover:bg-tealcare-50 hover:text-tealcare-900 transition"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Journal & Evidence Filters */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 mr-1">指定期刊：</span>
            {[
              { id: "all" as const, label: "全部頂尖獸醫期刊" },
              { id: "JAVMA" as const, label: "JAVMA" },
              { id: "JVIM" as const, label: "JVIM (ACVIM 官方)" },
              { id: "JVECC" as const, label: "JVECC (急診重症)" },
              { id: "VOP" as const, label: "Vet Ophthalmol (眼科)" },
            ].map((j) => (
              <button
                key={j.id}
                onClick={() => setJournal(j.id)}
                className={`rounded-xl px-3 py-1.5 text-[11px] font-bold border transition ${
                  journal === j.id
                    ? "bg-tealcare-800 text-white border-tealcare-800"
                    : "bg-white text-slate-700 border-slate-200 hover:border-tealcare-400"
                }`}
              >
                {j.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-50 border border-ivory-200 px-3 py-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={trialsOnly}
                  onChange={(e) => setTrialsOnly(e.target.checked)}
                />
                🧪 只看臨床試驗／試驗治療
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-50 border border-ivory-200 px-3 py-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={consensusOnly}
                  onChange={(e) => setConsensusOnly(e.target.checked)}
                />
                📜 ACVIM 共識／臨床指引
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-50 border border-ivory-200 px-3 py-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={openAccessOnly}
                  onChange={(e) => setOpenAccessOnly(e.target.checked)}
                />
                🔓 僅顯示 Open Access 全文
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-ivory-50 border border-ivory-200 px-3 py-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={recentOnly}
                  onChange={(e) => setRecentOnly(e.target.checked)}
                />
                📅 近 5 年發表
              </label>
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as "date" | "relevance")}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700"
            >
              <option value="date">排序：最新發表優先</option>
              <option value="relevance">排序：關鍵字相關度</option>
            </select>
          </div>
        </div>

        {/* Optional Gemini Traditional Chinese Synthesis Box */}
        {aiSynthesis ? (
          <div className="rounded-2xl bg-tealcare-50 border border-tealcare-200 p-4 space-y-1.5 text-xs text-tealcare-950">
            <p className="font-bold flex items-center gap-1.5 text-tealcare-900">
              <Sparkles className="h-4 w-4 text-tealcare-600" />
              AI 繁體中文實證重點整理（基於下方前 3 篇文獻摘要）
            </p>
            <div className="whitespace-pre-wrap leading-relaxed">{aiSynthesis}</div>
          </div>
        ) : (
          !aiEnabled &&
          articles.length > 0 && (
            <div className="rounded-2xl bg-ivory-100 border border-ivory-200 px-4 py-2.5 text-[11px] text-slate-600 flex items-center justify-between gap-2">
              <span>
                💡 目前已即時抓回真實 PubMed / Europe PMC 文獻。未來在 `.env.local` 填入免費 `GEMINI_API_KEY`，即可自動於此處產出繁體中文臨床重點綜合整理。
              </span>
            </div>
          )
        )}

        {/* Error State */}
        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-800">
            ⚠️ 期刊索引連線失敗：{error}（請確認網路連線正常，或放寬篩選條件再試）。
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-ivory-100 animate-pulse" />
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && articles.length === 0 && (
          <div className="rounded-2xl bg-ivory-50 p-8 text-center text-xs text-slate-500">
            在此篩選條件下未找到相符論文，建議取消勾選「只看臨床試驗」或切換為「全部頂尖獸醫期刊」再搜尋。
          </div>
        )}

        {/* Live Article Results */}
        {!loading && articles.length > 0 && (
          <div className="space-y-3">
            {articles.map((art) => {
              const isOpen = expandedPmid === art.pmid;
              return (
                <div
                  key={art.pmid + art.title}
                  className="rounded-2xl border border-slate-200 bg-ivory-50/50 p-4 hover:border-tealcare-300 transition space-y-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded-md bg-tealcare-800 text-white px-2 py-0.5">
                      {art.journal}
                    </span>
                    <span className="rounded-md bg-slate-200 text-slate-700 px-2 py-0.5">
                      {art.pubDate}
                    </span>
                    {art.isOpenAccess && (
                      <span className="rounded-md bg-emerald-100 text-emerald-800 px-2 py-0.5">
                        🔓 Open Access 全文
                      </span>
                    )}
                    {art.isConsensus && (
                      <span className="rounded-md bg-purple-100 text-purple-800 px-2 py-0.5">
                        📜 共識指引 / Guideline
                      </span>
                    )}
                    {art.isClinicalTrial && (
                      <span className="rounded-md bg-amber-100 text-amber-900 px-2 py-0.5">
                        🧪 Clinical Trial / 臨床試驗
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-bold text-slate-900 leading-snug">
                    {art.title}
                  </h4>

                  <p className="text-[11px] text-slate-500">
                    作者：{art.authors.join(", ")} {art.pmid ? `｜PMID: ${art.pmid}` : ""}
                  </p>

                  <div className="text-xs text-slate-700 leading-relaxed">
                    {isOpen ? art.abstract : `${art.abstract.slice(0, 210)}${art.abstract.length > 210 ? "..." : ""}`}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                    <button
                      onClick={() => setExpandedPmid(isOpen ? null : art.pmid)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-tealcare-700 hover:text-tealcare-900"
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
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 transition"
                        >
                          <FileText className="h-3 w-3" />
                          閱讀免費全文 (PMC)
                        </a>
                      )}
                      <a
                        href={art.pubmedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-tealcare-300 bg-white px-3 py-1.5 text-[11px] font-bold text-tealcare-800 hover:bg-tealcare-50 transition"
                      >
                        PubMed 原文
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <DisclaimerBanner compact label="獸醫師端實證參考" />
    </div>
  );
}
