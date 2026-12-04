"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  FileSpreadsheet,
  MessageSquare,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useAppStore } from "@/lib/store";

type SubTab = "diary" | "blood" | "visits";

export function DiaryAndLabsView() {
  const {
    activePet,
    diaries,
    bloodTests,
    visits,
    addDiaryEntry,
    addDiaryMessage,
    addBloodTest,
    toggleVisitAuth,
    showToast,
  } = useAppStore();

  const [subTab, setSubTab] = useState<SubTab>("diary");
  const [selectedDiaryId, setSelectedDiaryId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showNewDiary, setShowNewDiary] = useState(false);
  const [newDiaryForm, setNewDiaryForm] = useState({
    mood: "良好" as "良好" | "偏低" | "焦躁" | "虛弱",
    appetite: "正常" as "正常" | "減少" | "拒食",
    waterIntake: "正常" as "正常" | "增加" | "減少",
    elimination: "排尿與排便正常",
    summary: "",
  });

  const petReports = useMemo(
    () =>
      bloodTests
        .filter((b) => b.petId === activePet.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [bloodTests, activePet.id]
  );

  const availableMetricCodes = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; unit: string; refLow: number; refHigh: number }
    >();
    petReports.forEach((r) => {
      r.metrics.forEach((m) => {
        map.set(m.code, {
          code: m.code,
          name: m.name,
          unit: m.unit,
          refLow: m.refLow,
          refHigh: m.refHigh,
        });
      });
    });
    return Array.from(map.values());
  }, [petReports]);

  const [selectedMetricCode, setSelectedMetricCode] = useState<string>("");
  const activeMetric =
    availableMetricCodes.find((m) => m.code === selectedMetricCode) ||
    availableMetricCodes[0];

  const chartData = useMemo(() => {
    if (!activeMetric) return [];
    return petReports
      .map((r) => {
        const hit = r.metrics.find((m) => m.code === activeMetric.code);
        if (!hit) return null;
        return {
          date: r.date.slice(5),
          fullDate: r.date,
          value: hit.value,
        };
      })
      .filter(Boolean) as { date: string; fullDate: string; value: number }[];
  }, [petReports, activeMetric]);

  const discussItems = useMemo(() => {
    const latest = petReports[petReports.length - 1];
    if (!latest) return [];
    return latest.metrics.filter((m) => m.value > m.refHigh || m.value < m.refLow);
  }, [petReports]);

  const [showOcrModal, setShowOcrModal] = useState(false);
  const [ocrDate, setOcrDate] = useState("2026-12-05");
  const [ocrCrea, setOcrCrea] = useState("2.1");
  const [ocrGlu, setOcrGlu] = useState("172");
  const [ocrConfirmed, setOcrConfirmed] = useState(false);

  const [visitSearch, setVisitSearch] = useState("");
  const petVisits = useMemo(
    () =>
      visits
        .filter((v) => v.petId === activePet.id)
        .filter((v) =>
          visitSearch.trim()
            ? `${v.clinicName} ${v.chiefComplaint} ${v.clinicalNotes}`
                .toLowerCase()
                .includes(visitSearch.toLowerCase())
            : true
        ),
    [visits, activePet.id, visitSearch]
  );

  const petDiaries = useMemo(
    () => diaries.filter((d) => d.petId === activePet.id),
    [diaries, activePet.id]
  );

  const currentDiary =
    petDiaries.find((d) => d.id === selectedDiaryId) || petDiaries[0];

  const handleSaveDiary = () => {
    if (!newDiaryForm.summary.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    addDiaryEntry({
      petId: activePet.id,
      date: today,
      ...newDiaryForm,
      tags: ["居家觀察"],
    });
    setNewDiaryForm({ ...newDiaryForm, summary: "" });
    setShowNewDiary(false);
  };

  const handleConfirmOcr = () => {
    if (!ocrConfirmed) return;
    addBloodTest({
      petId: activePet.id,
      date: ocrDate,
      labName: "拍照 OCR 擷取（經飼主核對）",
      sourceType: "拍照OCR",
      verifiedBy: "飼主已人工確認入帳",
      metrics: [
        { code: "GLU", name: "血糖 Glucose", value: Number(ocrGlu) || 172, unit: "mg/dL", refLow: 74, refHigh: 159 },
        { code: "CREA", name: "肌酸酐 Creatinine", value: Number(ocrCrea) || 2.1, unit: "mg/dL", refLow: 0.8, refHigh: 2.4 },
      ],
    });
    setShowOcrModal(false);
    setOcrConfirmed(false);
  };

  return (
    <div className="space-y-5 animate-fade">
      {/* Clean Segmented Tabs */}
      <div className="inline-grid grid-cols-3 w-full sm:w-auto gap-1 rounded-xl bg-slate-200/70 p-1">
        {[
          { id: "diary" as const, label: "健康日記", icon: Calendar },
          { id: "blood" as const, label: "血檢趨勢", icon: Activity },
          { id: "visits" as const, label: "就診紀錄", icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-white text-slate-950 shadow-hairline"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === TAB 1: HEALTH DIARY === */}
      {subTab === "diary" && (
        <div className="space-y-5">
          {/* AI Pre-Visit Summary */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Pre-Visit Brief
                </p>
                <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                  {activePet.name}・下次就診前重點清單
                </h3>
              </div>
              <button
                onClick={() => setShowNewDiary((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                記錄今日觀察
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
              <li>
                累計已整理 <span className="font-semibold text-slate-900 tabular-nums">{petDiaries.length}</span> 則居家觀察與患部影像時間軸。
              </li>
              {discussItems.length > 0 ? (
                <li>
                  最近血檢中共有{" "}
                  <span className="font-semibold text-amber-800">
                    {discussItems.map((m) => `${m.name} (${m.value} ${m.unit})`).join("、")}
                  </span>{" "}
                  標記為「建議與獸醫師討論」。
                </li>
              ) : (
                <li>最近一次血檢項目皆位於報告參考區間內。</li>
              )}
            </ul>
            <DisclaimerBanner compact label="就診前整理" />
          </section>

          {/* Add New Diary Drawer */}
          {showNewDiary && (
            <section className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-4 animate-fade">
              <h4 className="text-sm font-semibold text-slate-950">新增今日觀察（診間對齊格式）</h4>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">精神</label>
                  <select
                    value={newDiaryForm.mood}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        mood: e.target.value as typeof newDiaryForm.mood,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="良好">良好</option>
                    <option value="偏低">偏低</option>
                    <option value="焦躁">焦躁</option>
                    <option value="虛弱">虛弱</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">食慾</label>
                  <select
                    value={newDiaryForm.appetite}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        appetite: e.target.value as typeof newDiaryForm.appetite,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="正常">正常</option>
                    <option value="減少">減少</option>
                    <option value="拒食">拒食</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 font-medium">飲水</label>
                  <select
                    value={newDiaryForm.waterIntake}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        waterIntake: e.target.value as typeof newDiaryForm.waterIntake,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 p-2 bg-slate-50"
                  >
                    <option value="正常">正常</option>
                    <option value="增加">增加</option>
                    <option value="減少">減少</option>
                  </select>
                </div>
              </div>
              <input
                value={newDiaryForm.elimination}
                onChange={(e) => setNewDiaryForm({ ...newDiaryForm, elimination: e.target.value })}
                placeholder="排尿與排便觀察..."
                className="w-full rounded-lg border border-slate-200 p-2.5 text-xs bg-slate-50 focus:bg-white focus:border-brand-700 focus:outline-none"
              />
              <textarea
                value={newDiaryForm.summary}
                onChange={(e) => setNewDiaryForm({ ...newDiaryForm, summary: e.target.value })}
                rows={2}
                placeholder="記錄具體可觀察變化（如分泌物變化、步態或術後恢復狀況）..."
                className="w-full rounded-lg border border-slate-200 p-2.5 text-xs bg-slate-50 focus:bg-white focus:border-brand-700 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowNewDiary(false)}
                  className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  onClick={handleSaveDiary}
                  className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-800"
                >
                  儲存至時間軸
                </button>
              </div>
            </section>
          )}

          {/* Date Selector Strip */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {petDiaries.map((d) => {
              const active = currentDiary?.id === d.id;
              return (
                <button
                  key={d.id}
                  onClick={() => setSelectedDiaryId(d.id)}
                  className={`shrink-0 rounded-xl px-4 py-2.5 text-left text-xs border transition ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 shadow-hairline"
                      : "bg-white text-slate-700 border-slate-200/80 hover:border-slate-300"
                  }`}
                >
                  <div className="font-semibold tabular-nums">{d.date}</div>
                  <div className={`text-[10px] mt-0.5 ${active ? "text-slate-300" : "text-slate-400"}`}>
                    {d.tags[0] || "日常觀察"}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Diary Card */}
          {currentDiary ? (
            <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-semibold text-slate-950 tabular-nums">
                  {currentDiary.date}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {currentDiary.tags.map((t) => (
                    <span
                      key={t}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium border ${
                        t.includes("急診")
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-slate-50 text-slate-600 border-slate-200"
                      }`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {[
                  { k: "精神狀態", v: currentDiary.mood },
                  { k: "食慾表現", v: currentDiary.appetite },
                  { k: "飲水狀況", v: currentDiary.waterIntake },
                  { k: "排泄觀察", v: currentDiary.elimination },
                ].map((cell) => (
                  <div key={cell.k} className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3">
                    <span className="text-[10px] text-slate-400 block mb-0.5">{cell.k}</span>
                    <span className="font-semibold text-slate-900 line-clamp-1">{cell.v}</span>
                  </div>
                ))}
              </div>

              <p className="text-sm leading-relaxed text-slate-700">{currentDiary.summary}</p>

              {currentDiary.photoCaption && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <Camera className="h-4 w-4 text-slate-600" strokeWidth={1.75} />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        患部／術後外觀追蹤影像（模擬示範）
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{currentDiary.photoCaption}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 shrink-0 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <Check className="h-3 w-3" /> 清晰對焦
                  </span>
                </div>
              )}

              {/* Two-way Clinic Communication */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-brand-700" strokeWidth={1.75} />
                  醫病雙向留言紀錄
                </p>

                <div className="space-y-2">
                  {currentDiary.messages.length === 0 && (
                    <p className="text-xs text-slate-400">尚無留言紀錄。</p>
                  )}
                  {currentDiary.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3.5 text-xs ${
                        m.senderRole === "owner"
                          ? "bg-slate-50 border border-slate-200/70 text-slate-800 ml-4"
                          : "bg-brand-50/60 border border-brand-200/70 text-slate-900 mr-4"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold flex items-center gap-1.5">
                          {m.senderName}
                          {m.senderRole !== "owner" && (
                            <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[9px] font-medium text-white">
                              院所端
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">{m.timestamp}</span>
                      </div>
                      <p className="leading-relaxed text-slate-700">{m.content}</p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && replyText.trim()) {
                        addDiaryMessage(currentDiary.id, replyText);
                        setReplyText("");
                      }
                    }}
                    placeholder="輸入給獸醫師／助理的補充觀察..."
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      if (!replyText.trim()) return;
                      addDiaryMessage(currentDiary.id, replyText);
                      setReplyText("");
                    }}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-white hover:bg-slate-800 transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-400 border border-slate-200/80">
              尚無日記資料，請點擊右上角新增今日觀察。
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: BLOOD TEST TRACKER === */}
      {subTab === "blood" && (
        <div className="space-y-5">
          <DisclaimerBanner compact label="血檢趨勢整理・非診斷" />

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Clinical Pathology Trends
                </p>
                <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                  {activePet.name}・血檢單項趨勢比對
                </h3>
              </div>
              <button
                onClick={() => setShowOcrModal((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                OCR 建檔（人工確認）
              </button>
            </div>

            {showOcrModal && (
              <div className="rounded-xl border border-brand-600/30 bg-brand-50/40 p-4 space-y-3 animate-fade">
                <p className="text-xs font-semibold text-slate-900">
                  OCR 擷取欄位核對（確認無誤後方可入帳）
                </p>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">採樣日期</label>
                    <input
                      type="date"
                      value={ocrDate}
                      onChange={(e) => setOcrDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Glucose (mg/dL)</label>
                    <input
                      type="number"
                      value={ocrGlu}
                      onChange={(e) => setOcrGlu(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Creatinine (mg/dL)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ocrCrea}
                      onChange={(e) => setOcrCrea(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocrConfirmed}
                    onChange={(e) => setOcrConfirmed(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  已核對原始檢驗報告之數值、單位與參考區間無誤
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setShowOcrModal(false)}
                    className="rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:bg-white"
                  >
                    取消
                  </button>
                  <button
                    disabled={!ocrConfirmed}
                    onClick={handleConfirmOcr}
                    className="rounded-lg bg-brand-700 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    確認入帳
                  </button>
                </div>
              </div>
            )}

            {availableMetricCodes.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {availableMetricCodes.map((m) => {
                    const selected = activeMetric?.code === m.code;
                    return (
                      <button
                        key={m.code}
                        onClick={() => setSelectedMetricCode(m.code)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>

                {activeMetric && (
                  <div className="rounded-xl bg-slate-50/70 p-4 border border-slate-200/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                      <span className="font-semibold text-slate-900">
                        {activeMetric.name}（{activeMetric.unit}）
                      </span>
                      <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full tabular-nums">
                        報告參考區間 {activeMetric.refLow} – {activeMetric.refHigh} {activeMetric.unit}
                      </span>
                    </div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#64748B" }} domain={["auto", "auto"]} />
                          <Tooltip
                            contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                            formatter={(val: number) => [`${val} ${activeMetric.unit}`, activeMetric.name]}
                            labelFormatter={(label) => `採樣日期：${label}`}
                          />
                          <ReferenceArea
                            y1={activeMetric.refLow}
                            y2={activeMetric.refHigh}
                            fill="#10B981"
                            fillOpacity={0.1}
                          />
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
                  </div>
                )}

                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-amber-950">
                    建議與獸醫師討論的項目（僅依原報告參考區間標記，不作疾病判讀）
                  </p>
                  {discussItems.length === 0 ? (
                    <p className="text-xs text-slate-600">最近一次報告項目皆位於參考區間內。</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {discussItems.map((m) => (
                        <div
                          key={m.code}
                          className="rounded-lg bg-white border border-amber-200 px-3 py-1.5 text-xs tabular-nums"
                        >
                          <span className="font-semibold text-slate-900">{m.name}</span>
                          <span className="font-semibold text-amber-800 ml-1.5">
                            {m.value} {m.unit}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            (參考 {m.refLow}–{m.refHigh})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 py-8 text-center">
                尚無血檢報告，請點擊右上角「OCR 建檔」新增。
              </p>
            )}
          </section>
        </div>
      )}

      {/* === TAB 3: CLINIC VISITS === */}
      {subTab === "visits" && (
        <div className="space-y-4">
          <DisclaimerBanner compact label="結構化就診史與授權分享" />

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={visitSearch}
              onChange={(e) => setVisitSearch(e.target.value)}
              placeholder="搜尋院所名稱、主訴或診療備註..."
              className="w-full rounded-xl border border-slate-200/90 bg-white pl-10 pr-4 py-2.5 text-xs focus:border-brand-700 focus:outline-none shadow-hairline"
            />
          </div>

          <div className="space-y-3">
            {petVisits.map((v) => (
              <section
                key={v.id}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-brand-700 tabular-nums">{v.date}</span>
                      <span className="text-slate-300">/</span>
                      <span className="text-sm font-semibold text-slate-950">{v.clinicName}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {v.vetName}・主訴：{v.chiefComplaint}
                    </p>
                  </div>
                  {v.nextFollowUpDate && (
                    <span className="rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-medium text-amber-800 tabular-nums">
                      建議回診 {v.nextFollowUpDate}
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50/80 border border-slate-200/60 p-3.5 text-xs text-slate-600 space-y-1.5">
                  <p>
                    <span className="font-semibold text-slate-900">院所備註：</span>
                    {v.clinicalNotes}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-900">照護指示：</span>
                    {v.careInstructions}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={v.authorizedForEmergency}
                      onChange={() => toggleVisitAuth(v.id)}
                      className="rounded border-slate-300"
                    />
                    <ShieldCheck className="h-3.5 w-3.5 text-brand-700" />
                    授權帶入 30 秒急診交接單
                  </label>
                  <button
                    onClick={() =>
                      showToast(
                        "已建立跨院授權分享包",
                        `已打包 ${v.date} 授權就診紀錄（飼主可隨時撤回）。`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    授權分享至他院
                  </button>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
