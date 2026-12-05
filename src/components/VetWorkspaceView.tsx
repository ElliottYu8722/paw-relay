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
  Stethoscope,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { JournalFilterKey, searchVeterinaryJournals } from "@/lib/journalClient";
import { useAppStore } from "@/lib/store";
import { JournalArticle } from "@/types/pet";

const QUICK_VET_QUERIES = [
  {
    label: "貓 SGLT2 糖尿病新療法",
    query: "feline diabetes mellitus SGLT2 inhibitor bexagliflozin velagliflozin",
  },
  {
    label: "ACVIM 系統性高血壓共識",
    query: "ACVIM consensus systemic hypertension dogs cats",
  },
  {
    label: "犬癲癇共識與臨床試驗",
    query: "canine idiopathic epilepsy ACVIM consensus",
  },
  {
    label: "公貓尿道阻塞急診處置",
    query: "feline urethral obstruction emergency",
  },
  {
    label: "小動物角膜潰瘍最新文獻",
    query: "corneal ulcer canine feline treatment",
  },
];

export function VetWorkspaceView() {
  const { activePet, handovers, bloodTests, meds, vetJournalSeedQuery } = useAppStore();

  const [query, setQuery] = useState(vetJournalSeedQuery);
  const [isComposingQuery, setIsComposingQuery] = useState(false);
  const [journal, setJournal] = useState<JournalFilterKey>("all");
  const [trialsOnly, setTrialsOnly] = useState(false);
  const [consensusOnly, setConsensusOnly] = useState(false);
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(true);
  const [sort, setSort] = useState<"date" | "relevance">("date");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hitCount, setHitCount] = useState<number>(0);
  const [articles, setArticles] = useState<JournalArticle[]>([]);
  const [expandedPmid, setExpandedPmid] = useState<string | null>(null);

  const latestHandover = useMemo(
    () => (activePet ? handovers.find((h) => h.petId === activePet.id) || null : null),
    [handovers, activePet]
  );

  const latestBloodFlags = useMemo(() => {
    if (!activePet) return [];
    const reports = bloodTests.filter((b) => b.petId === activePet.id);
    const latest = reports[reports.length - 1];
    if (!latest) return [];
    return latest.metrics.filter((m) => m.value > m.refHigh || m.value < m.refLow);
  }, [bloodTests, activePet]);

  const activeMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id && m.status === "active") : []),
    [meds, activePet]
  );

  const runSearch = useCallback(
    async (overrideQuery?: string) => {
      const targetQ = (overrideQuery ?? query).trim();
      if (!targetQ) return;
      setLoading(true);
      setError(null);
      try {
        const res = await searchVeterinaryJournals({
          query: targetQ,
          journal,
          trialsOnly,
          consensusOnly,
          openAccessOnly,
          recentOnly,
          sort,
        });
        setArticles(res.articles);
        setHitCount(res.hitCount);
        if (res.articles[0]) {
          setExpandedPmid(res.articles[0].pmid);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "無法連線至 PubMed 檢索服務");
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
    <div className="space-y-6 animate-fade">
      {/* Matte Obsidian Clinical Pro Header */}
      <section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 sm:p-6 text-white shadow-elevated">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-500">
              <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.75} />
              Veterinary Evidence Workspace
            </p>
            <h2 className="text-xl font-semibold tracking-tight">
              30 秒交接病史與最新同儕審查期刊即時檢索
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              直接即時連線 NCBI PubMed 公開索引，聚焦 JAVMA、JVIM（ACVIM 官方期刊與共識）、JVECC 與 Vet Ophthalmol，突破教科書出版時差，快速查閱最新臨床試驗與試驗治療文獻。
            </p>
          </div>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-[11px] text-zinc-300 shrink-0">
            <p className="font-semibold text-white">即時實證來源</p>
            <p className="text-zinc-400 mt-0.5">NCBI PubMed / PMC</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              公開即時連線中
            </p>
          </div>
        </div>
      </section>

      {/* Incoming Patient Context Strip (ONLY shows real pet if created, NEVER fake data!) */}
      {activePet ? (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Authorized Patient Context
              </p>
              <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                {activePet.name} ・ {activePet.breed} ・{" "}
                <span className="tabular-nums">
                  {activePet.ageYears} 歲 / {activePet.weightKg} kg
                </span>
              </h3>
            </div>
            {latestHandover && (
              <button
                onClick={() => {
                  setQuery(latestHandover.suggestedJournalQuery);
                  runSearch(latestHandover.suggestedJournalQuery);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
              >
                <BookOpenCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                以此病例帶入文獻查詢
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                最新交接主訴
              </p>
              <p className="text-slate-700 line-clamp-3 leading-relaxed">
                {latestHandover?.chiefComplaintTimeline || "尚無急診交接紀錄"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                目前使用中處方藥
              </p>
              <p className="text-slate-700 line-clamp-3 leading-relaxed">
                {activeMeds.length
                  ? activeMeds.map((m) => `${m.name}${m.eyeSide ? ` (${m.eyeSide})` : ""}`).join("；")
                  : "尚無登錄使用中處方"}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/50 border border-amber-200/80 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 mb-1">
                血檢待討論項目
              </p>
              <p className="text-amber-950 line-clamp-3 leading-relaxed tabular-nums">
                {latestBloodFlags.length
                  ? latestBloodFlags.map((m) => `${m.code}: ${m.value} ${m.unit}`).join("、")
                  : "目前無超出參考區間項目"}
              </p>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            目前尚無飼主端同步之寵物病例檔（乾淨模式）；您可直接於下方即時搜尋最新獸醫實證文獻。
          </span>
        </section>
      )}

      {/* Live Journal Search Engine */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            獸醫期刊與臨床試驗檢索（JAVMA / JVIM / JVECC / Vet Ophthalmol）
          </h3>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {loading
              ? "檢索中..."
              : `共 ${hitCount.toLocaleString()} 篇相符文獻（顯示前 ${articles.length} 篇）`}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isComposingQuery) return;
            runSearch();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onCompositionStart={() => setIsComposingQuery(true)}
              onCompositionEnd={() => setIsComposingQuery(false)}
              placeholder="輸入英文臨床關鍵字、藥物或試驗主題（如 feline SGLT2, ACVIM epilepsy, corneal ulcer）..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 py-2.5 text-xs sm:text-sm focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="shrink-0 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition inline-flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            檢索
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_VET_QUERIES.map((preset) => (
            <button
              key={preset.label}
              onClick={() => {
                setQuery(preset.query);
                runSearch(preset.query);
              }}
              className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-slate-400 hover:bg-white transition"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">期刊範圍</span>
            {[
              { id: "all" as const, label: "全部核心期刊" },
              { id: "JAVMA" as const, label: "JAVMA" },
              { id: "JVIM" as const, label: "JVIM (ACVIM)" },
              { id: "JVECC" as const, label: "JVECC" },
              { id: "VOP" as const, label: "Vet Ophthalmol" },
            ].map((j) => (
              <button
                key={j.id}
                onClick={() => setJournal(j.id)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold border transition ${
                  journal === j.id
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                }`}
              >
                {j.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-2">
              {[
                { label: "只看臨床試驗 / Clinical Trials", checked: trialsOnly, set: setTrialsOnly },
                { label: "ACVIM 共識 / 臨床指引", checked: consensusOnly, set: setConsensusOnly },
                { label: "僅限 PMC 免費全文", checked: openAccessOnly, set: setOpenAccessOnly },
                { label: "近 5 年發表", checked: recentOnly, set: setRecentOnly },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 cursor-pointer text-[11px] font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as "date" | "relevance")}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
            >
              <option value="date">最新發表優先</option>
              <option value="relevance">關鍵字相關度</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800">
            檢索連線異常：{error}。請確認網路狀態或調整關鍵字後重試。
          </div>
        )}

        {loading && (
          <div className="space-y-3 py-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        )}

        {!loading && !error && articles.length === 0 && (
          <div className="rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500 border border-slate-200/60">
            此篩選條件下無相符文獻，建議放寬「臨床試驗」或切回「全部核心期刊」重新檢索。
          </div>
        )}

        {!loading && articles.length > 0 && (
          <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 overflow-hidden">
            {articles.map((art) => {
              const isOpen = expandedPmid === art.pmid;
              return (
                <article
                  key={art.pmid + art.title}
                  className="bg-white p-4 sm:p-5 hover:bg-slate-50/40 transition space-y-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                    <span className="rounded bg-slate-900 text-white px-2 py-0.5">
                      {art.journal}
                    </span>
                    <span className="rounded bg-slate-100 text-slate-600 px-2 py-0.5 tabular-nums">
                      {art.pubDate}
                    </span>
                    {art.isOpenAccess && (
                      <span className="rounded bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5">
                        Open Access 全文
                      </span>
                    )}
                    {art.isConsensus && (
                      <span className="rounded bg-brand-50 border border-brand-200 text-brand-800 px-2 py-0.5">
                        Consensus / Guideline
                      </span>
                    )}
                    {art.isClinicalTrial && (
                      <span className="rounded bg-amber-50 border border-amber-200 text-amber-900 px-2 py-0.5">
                        Clinical Trial
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-semibold text-slate-950 leading-snug">
                    {art.title}
                  </h4>

                  <p className="text-[11px] text-slate-400">
                    {art.authors.join(", ")} {art.pmid ? `・PMID ${art.pmid}` : ""}
                  </p>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isOpen
                      ? art.abstract
                      : `${art.abstract.slice(0, 220)}${art.abstract.length > 220 ? "..." : ""}`}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      onClick={() => setExpandedPmid(isOpen ? null : art.pmid)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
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
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                        >
                          <FileText className="h-3 w-3" />
                          PMC 免費全文
                        </a>
                      )}
                      <a
                        href={art.pubmedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
                      >
                        PubMed 原文
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <DisclaimerBanner compact label="獸醫師端實證參考" />
    </div>
  );
}
