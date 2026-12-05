"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FlaskConical,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Stethoscope,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { StoredImage } from "@/components/StoredImage";
import { JournalFilterKey, searchVeterinaryJournals } from "@/lib/journalClient";
import { resolveDefecation, resolveUrination } from "@/lib/petUtils";
import { useAppStore } from "@/lib/store";
import { JournalArticle } from "@/types/pet";

const QUICK_VET_QUERIES = [
  {
    label: "貓 SGLT2 糖尿病新療法",
    query: "feline diabetes mellitus SGLT2 inhibitor bexagliflozin velagliflozin",
  },
  {
    label: "貓傳腹 GS-441524",
    query: "貓傳腹 GS-441524",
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
    label: "犬貓淋巴瘤新試驗治療",
    query: "淋巴瘤 chemotherapy clinical trial",
  },
];

type VetCaseTab = "overview" | "labs_trackers" | "diary_reply";

export function VetWorkspaceView() {
  const {
    activePet,
    handovers,
    diaries,
    bloodTests,
    meds,
    careTrackers,
    trackerEntries,
    vetJournalSeedQuery,
    addDiaryMessage,
    toggleVetMedConfirm,
  } = useAppStore();

  const [caseTab, setCaseTab] = useState<VetCaseTab>("overview");
  const [vetReplyDrafts, setVetReplyDrafts] = useState<Record<string, string>>({});
  const [composingDiaryId, setComposingDiaryId] = useState<string | null>(null);

  // PubMed Search State (with debounce & Chinese translation support)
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
  const [translatedInfo, setTranslatedInfo] = useState<string | null>(null);
  const [expandedPmid, setExpandedPmid] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const latestHandover = useMemo(
    () => (activePet ? handovers.find((h) => h.petId === activePet.id) || null : null),
    [handovers, activePet]
  );

  const petReports = useMemo(
    () =>
      activePet
        ? bloodTests
            .filter((b) => b.petId === activePet.id)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [bloodTests, activePet]
  );

  const petDiaries = useMemo(
    () => (activePet ? diaries.filter((d) => d.petId === activePet.id) : []),
    [diaries, activePet]
  );

  const petMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id) : []),
    [meds, activePet]
  );

  const petTrackers = useMemo(
    () => (activePet ? careTrackers.filter((t) => t.petId === activePet.id) : []),
    [careTrackers, activePet]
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
        setTranslatedInfo(res.wasTranslated && res.translatedQuery ? res.translatedQuery : null);
        if (res.articles[0]) setExpandedPmid(res.articles[0].pmid);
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

  // Debounced filter/query reaction (prevents NCBI 429 rate-limiting on rapid filter clicks!)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runSearch(vetJournalSeedQuery);
    }, 380);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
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
              Veterinary Clinical & Evidence Workspace
            </p>
            <h2 className="text-xl font-semibold tracking-tight">
              診間病例協作工作台 × 最新期刊（JAVMA / JVIM）中英即時檢索
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              完整檢視飼主授權之交接單、血檢總表、自訂追蹤計畫與日記，可直接於此核對處方與回覆飼主留言；下方支援直接輸入中文或英文臨床關鍵字即時檢索 NCBI PubMed 期刊與臨床試驗。
            </p>
          </div>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-[11px] text-zinc-300 shrink-0">
            <p className="font-semibold text-white">即時實證來源</p>
            <p className="text-zinc-400 mt-0.5">NCBI PubMed / PMC</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              支援中英詞彙轉換＋防限流快取
            </p>
          </div>
        </div>
      </section>

      {/* REAL TWO-WAY VET PATIENT WORKSPACE */}
      {activePet ? (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Authorized Patient Chart
              </p>
              <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                {activePet.name} ・ {activePet.species === "cat" ? "貓" : "犬"} / {activePet.breed} ・{" "}
                <span className="tabular-nums">
                  {activePet.ageYears} 歲 / {activePet.weightKg} kg
                </span>
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {latestHandover && (
                <button
                  onClick={() => {
                    setQuery(latestHandover.suggestedJournalQuery);
                    runSearch(latestHandover.suggestedJournalQuery);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 transition"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  帶入病例查最新文獻
                </button>
              )}
            </div>
          </div>

          {/* Vet Case Sub-Tabs */}
          <div className="inline-grid grid-cols-3 w-full sm:w-auto gap-1 rounded-xl bg-slate-100 p-1 text-xs">
            {[
              { id: "overview" as const, label: "交接與用藥核對" },
              { id: "labs_trackers" as const, label: "血檢總表與追蹤" },
              { id: "diary_reply" as const, label: `日記雙向回覆 (${petDiaries.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setCaseTab(t.id)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  caseTab === t.id ? "bg-white text-slate-950 shadow-hairline" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Sub-Tab 1: Handover + Vet Medication Confirmation */}
          {caseTab === "overview" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  最新 30 秒急診交接摘要
                </p>
                {latestHandover ? (
                  <>
                    <p className="font-semibold text-slate-900">{latestHandover.actionTitle}</p>
                    <p className="text-slate-700 leading-relaxed">{latestHandover.chiefComplaintTimeline}</p>
                    <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                      {latestHandover.keyObservations.slice(0, 6).map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-slate-400">尚無急診交接紀錄。</p>
                )}
              </div>

              <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  目前用藥（點擊標記「院所已核對」同步至飼主端）
                </p>
                {petMeds.length === 0 ? (
                  <p className="text-slate-400">尚無登錄處方用藥。</p>
                ) : (
                  <div className="space-y-2">
                    {petMeds.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-lg bg-white border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {m.name} {m.eyeSide ? `(${m.eyeSide})` : ""}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {m.dosage}・{m.frequencyText}
                          </p>
                        </div>
                        <button
                          onClick={() => toggleVetMedConfirm(m.id)}
                          className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                            m.vetConfirmed
                              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                              : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <Check className="h-3 w-3" />
                          {m.vetConfirmed ? "院所已核對" : "標記核對"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sub-Tab 2: Full Lab Table & Care Trackers Overview */}
          {caseTab === "labs_trackers" && (
            <div className="space-y-4 text-xs">
              <div>
                <p className="font-semibold text-slate-900 mb-2">最新血檢完整數值表</p>
                {petReports[0] ? (
                  <div className="rounded-xl border border-slate-200/80 overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200/80">
                        <tr>
                          <th className="px-3 py-2">項目 ({petReports[0].date})</th>
                          <th className="px-3 py-2">數值</th>
                          <th className="px-3 py-2">參考區間</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {petReports[0].metrics.map((m) => {
                          const out = m.value > m.refHigh || m.value < m.refLow;
                          return (
                            <tr key={m.code} className={out ? "bg-amber-50/50" : ""}>
                              <td className="px-3 py-2 font-medium text-slate-900">{m.name}</td>
                              <td className={`px-3 py-2 font-semibold ${out ? "text-amber-800" : ""}`}>
                                {m.value} {m.unit}
                              </td>
                              <td className="px-3 py-2 text-slate-500">
                                {m.refLow}–{m.refHigh} {m.unit}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400">尚無血檢報告。</p>
                )}
              </div>

              <div>
                <p className="font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-brand-700" />
                  進行中之照護追蹤計畫 ({petTrackers.length})
                </p>
                {petTrackers.length === 0 ? (
                  <p className="text-slate-400">尚未建立照護追蹤計畫。</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {petTrackers.map((t) => {
                      const recent = trackerEntries.filter((e) => e.trackerId === t.id).slice(0, 2);
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">{t.title}</span>
                            <span className="text-[10px] rounded bg-white border border-slate-200 px-1.5 py-0.5 text-slate-500">
                              {t.categoryTag}
                            </span>
                          </div>
                          {recent.length === 0 ? (
                            <p className="text-[11px] text-slate-400">尚無登錄數據</p>
                          ) : (
                            recent.map((e) => (
                              <p key={e.id} className="text-[11px] text-slate-600 tabular-nums">
                                {e.timestamp}｜
                                {e.values
                                  ? Object.entries(e.values)
                                      .map(([k, v]) => {
                                        const def = t.metricDefs.find((m) => m.key === k);
                                        return `${def?.label || k} ${v}${def?.unit || ""}`;
                                      })
                                      .join("、")
                                  : e.note || `${e.treatmentSlot || ""} ${e.substance || ""}`}
                              </p>
                            ))
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sub-Tab 3: REAL Vet Two-Way Diary Reply! */}
          {caseTab === "diary_reply" && (
            <div className="space-y-3 text-xs">
              {petDiaries.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">尚無飼主日記紀錄。</p>
              ) : (
                petDiaries.slice(0, 5).map((d) => {
                  const urination = resolveUrination(d);
                  const defecation = resolveDefecation(d);
                  return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-950 tabular-nums">
                        {d.date} {d.time ? `· ${d.time}` : ""}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        精神：{d.mood}｜食慾：{d.appetite}｜飲水：{d.waterIntake}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div
                        className={`rounded-lg border px-3 py-2 ${
                          urination.isAbnormal
                            ? "bg-amber-50/70 border-amber-200/80"
                            : "bg-white border-slate-200/80"
                        }`}
                      >
                        <span className="text-[10px] text-slate-400 block">排尿觀察</span>
                        <span
                          className={`font-semibold ${
                            urination.isAbnormal ? "text-amber-900" : "text-slate-900"
                          }`}
                        >
                          {urination.status}
                        </span>
                        {urination.note && (
                          <span className="text-[11px] text-slate-600 ml-1.5">
                            — {urination.note}
                          </span>
                        )}
                      </div>
                      <div
                        className={`rounded-lg border px-3 py-2 ${
                          defecation.isAbnormal
                            ? "bg-amber-50/70 border-amber-200/80"
                            : "bg-white border-slate-200/80"
                        }`}
                      >
                        <span className="text-[10px] text-slate-400 block">排便觀察</span>
                        <span
                          className={`font-semibold ${
                            defecation.isAbnormal ? "text-amber-900" : "text-slate-900"
                          }`}
                        >
                          {defecation.status}
                        </span>
                        {defecation.note && (
                          <span className="text-[11px] text-slate-600 ml-1.5">
                            — {defecation.note}
                          </span>
                        )}
                      </div>
                    </div>

                    {d.summary.trim() && (
                      <p className="text-slate-700 leading-relaxed">{d.summary}</p>
                    )}
                    {d.photoRef && (
                      <StoredImage
                        photoRef={d.photoRef}
                        alt="日記照片"
                        className="h-24 w-24 rounded-lg object-cover border border-slate-200"
                      />
                    )}
                    {d.messages.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-200/70">
                        {d.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-lg px-3 py-2 ${
                              m.senderRole === "owner"
                                ? "bg-white border border-slate-200/70"
                                : "bg-brand-50 border border-brand-200/70"
                            }`}
                          >
                            <span className="font-semibold text-slate-900 mr-1.5">
                              {m.senderName} ({m.timestamp}):
                            </span>
                            <span className="text-slate-700">{m.content}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        value={vetReplyDrafts[d.id] || ""}
                        onChange={(e) =>
                          setVetReplyDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                        }
                        onCompositionStart={() => setComposingDiaryId(d.id)}
                        onCompositionEnd={() => setComposingDiaryId(null)}
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            composingDiaryId !== d.id &&
                            !e.nativeEvent.isComposing &&
                            e.keyCode !== 229
                          ) {
                            e.preventDefault();
                            const txt = (vetReplyDrafts[d.id] || "").trim();
                            if (txt) {
                              addDiaryMessage(d.id, txt, "vet");
                              setVetReplyDrafts((prev) => ({ ...prev, [d.id]: "" }));
                            }
                          }
                        }}
                        placeholder="以「執業獸醫師」身分回覆此則日記（即時同步至飼主端）..."
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-brand-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const txt = (vetReplyDrafts[d.id] || "").trim();
                          if (!txt) return;
                          addDiaryMessage(d.id, txt, "vet");
                          setVetReplyDrafts((prev) => ({ ...prev, [d.id]: "" }));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3.5 py-2 font-semibold text-white hover:bg-brand-800"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        回覆飼主
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline text-xs text-slate-500">
          目前尚無飼主端建立的寵物病例檔（乾淨模式）；您仍可直接於下方即時搜尋最新獸醫實證文獻。
        </section>
      )}

      {/* LIVE PUBMED JOURNAL & CLINICAL TRIAL ENGINE */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            獸醫期刊與臨床試驗檢索（支援中文或英文輸入）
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
              placeholder="輸入中文或英文臨床關鍵字（如：貓傳腹、胰臟炎、淋巴瘤、feline SGLT2、ACVIM epilepsy）..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-4 py-2.5 text-xs sm:text-sm focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/10"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="shrink-0 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition inline-flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            檢索
          </button>
        </form>

        {translatedInfo && (
          <p className="text-[11px] text-brand-800 bg-brand-50 border border-brand-200 rounded-lg px-3 py-1.5">
            已自動轉換中文臨床詞彙至英文 PubMed 檢索式：<code className="font-mono font-semibold">{translatedInfo}</code>
          </p>
        )}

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
            檢索連線異常：{error}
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
            此篩選條件下無相符文獻，建議放寬「臨床試驗」或切換「全部核心期刊」再搜。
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
