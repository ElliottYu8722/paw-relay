"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  MessageCircle,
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

  // Blood test state
  const petReports = useMemo(
    () =>
      bloodTests
        .filter((b) => b.petId === activePet.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [bloodTests, activePet.id]
  );

  const availableMetricCodes = useMemo(() => {
    const map = new Map<string, { code: string; name: string; unit: string; refLow: number; refHigh: number }>();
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
          outOfRange: hit.value > hit.refHigh || hit.value < hit.refLow,
        };
      })
      .filter(Boolean) as { date: string; fullDate: string; value: number; outOfRange: boolean }[];
  }, [petReports, activeMetric]);

  const discussItems = useMemo(() => {
    const latest = petReports[petReports.length - 1];
    if (!latest) return [];
    return latest.metrics.filter((m) => m.value > m.refHigh || m.value < m.refLow);
  }, [petReports]);

  // OCR demo modal state
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [ocrDate, setOcrDate] = useState("2026-12-05");
  const [ocrCrea, setOcrCrea] = useState("2.1");
  const [ocrGlu, setOcrGlu] = useState("172");
  const [ocrConfirmed, setOcrConfirmed] = useState(false);

  // Visits filter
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
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate()
    ).padStart(2, "0")}`;
    addDiaryEntry({
      petId: activePet.id,
      date: dateStr,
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
    <div className="space-y-4 animate-pop">
      {/* Sub Navigation Pills */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-ivory-200/70 p-1.5">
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
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                active
                  ? "bg-white text-tealcare-800 shadow-soft"
                  : "text-slate-600 hover:text-tealcare-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === TAB 1: HEALTH DIARY === */}
      {subTab === "diary" && (
        <div className="space-y-4">
          {/* AI Pre-Visit Summary Card */}
          <div className="rounded-3xl bg-gradient-to-r from-tealcare-50 to-ivory-100 border border-tealcare-200/80 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-tealcare-900">
                📑 {activePet.name}｜下次就診前重點清單（AI 整理）
              </h3>
              <button
                onClick={() => setShowNewDiary((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl bg-tealcare-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-tealcare-700 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                記錄今日觀察
              </button>
            </div>
            <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
              <li>
                近 7 日已記錄 <span className="font-bold text-tealcare-800">{petDiaries.length}</span> 則居家觀察與患部影像時間軸。
              </li>
              {discussItems.length > 0 ? (
                <li>
                  最近一次血檢共有{" "}
                  <span className="font-bold text-amber-800">
                    {discussItems.map((m) => `${m.name} (${m.value} ${m.unit})`).join("、")}
                  </span>{" "}
                  標記為「建議與獸醫師討論的項目」。
                </li>
              ) : (
                <li>近期已建檔檢驗項目皆位於報告所載參考區間內。</li>
              )}
              <li>所有紀錄整理自飼主與院所既有資料，非醫療診斷或處方。</li>
            </ul>
            <DisclaimerBanner compact label="就診前整理" />
          </div>

          {/* Add New Diary Drawer */}
          {showNewDiary && (
            <div className="rounded-3xl bg-white p-5 border border-tealcare-300 shadow-card space-y-3 animate-pop">
              <h4 className="text-sm font-bold text-tealcare-900">新增今日觀察（整理給獸醫師看）</h4>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">精神</label>
                  <select
                    value={newDiaryForm.mood}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        mood: e.target.value as typeof newDiaryForm.mood,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2 bg-ivory-50"
                  >
                    <option value="良好">良好</option>
                    <option value="偏低">偏低</option>
                    <option value="焦躁">焦躁</option>
                    <option value="虛弱">虛弱</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">食慾</label>
                  <select
                    value={newDiaryForm.appetite}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        appetite: e.target.value as typeof newDiaryForm.appetite,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2 bg-ivory-50"
                  >
                    <option value="正常">正常</option>
                    <option value="減少">減少</option>
                    <option value="拒食">拒食</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">飲水</label>
                  <select
                    value={newDiaryForm.waterIntake}
                    onChange={(e) =>
                      setNewDiaryForm({
                        ...newDiaryForm,
                        waterIntake: e.target.value as typeof newDiaryForm.waterIntake,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2 bg-ivory-50"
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
                placeholder="排尿／排便觀察..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-ivory-50"
              />
              <textarea
                value={newDiaryForm.summary}
                onChange={(e) => setNewDiaryForm({ ...newDiaryForm, summary: e.target.value })}
                rows={2}
                placeholder="輸入今天觀察到的具體變化（例如：眼睛分泌物減少、走路姿勢、術後傷口狀況）..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs bg-ivory-50"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowNewDiary(false)}
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  onClick={handleSaveDiary}
                  className="rounded-xl bg-tealcare-600 px-4 py-2 text-xs font-bold text-white hover:bg-tealcare-700"
                >
                  儲存至時間軸
                </button>
              </div>
            </div>
          )}

          {/* Date Capsule Bar */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {petDiaries.map((d) => {
              const active = currentDiary?.id === d.id;
              return (
                <button
                  key={d.id}
                  onClick={() => setSelectedDiaryId(d.id)}
                  className={`shrink-0 rounded-2xl px-4 py-2 text-xs font-bold border transition ${
                    active
                      ? "bg-tealcare-800 text-white border-tealcare-800 shadow-soft"
                      : "bg-white text-slate-700 border-ivory-200 hover:border-tealcare-400"
                  }`}
                >
                  <div>{d.date}</div>
                  <div className={`text-[10px] mt-0.5 ${active ? "text-tealcare-200" : "text-slate-400"}`}>
                    {d.tags[0] || "日常觀察"}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Diary Card */}
          {currentDiary ? (
            <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-tealcare-900">{currentDiary.date}</span>
                  {currentDiary.tags.map((t) => (
                    <span
                      key={t}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        t.includes("急診")
                          ? "bg-red-100 text-red-800"
                          : "bg-tealcare-50 text-tealcare-800"
                      }`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {/* 4 Observation Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
                  <span className="text-[10px] text-slate-500 block">精神狀態</span>
                  <span className="font-bold text-slate-900">{currentDiary.mood}</span>
                </div>
                <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
                  <span className="text-[10px] text-slate-500 block">食慾表現</span>
                  <span className="font-bold text-slate-900">{currentDiary.appetite}</span>
                </div>
                <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
                  <span className="text-[10px] text-slate-500 block">飲水狀況</span>
                  <span className="font-bold text-slate-900">{currentDiary.waterIntake}</span>
                </div>
                <div className="rounded-2xl bg-ivory-50 p-3 border border-ivory-200">
                  <span className="text-[10px] text-slate-500 block">排泄觀察</span>
                  <span className="font-bold text-slate-900 line-clamp-1">{currentDiary.elimination}</span>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-800">{currentDiary.summary}</p>

              {/* Visual Photo Tracking Card */}
              {currentDiary.photoCaption && (
                <div
                  className={`rounded-2xl bg-gradient-to-br ${
                    currentDiary.photoTone || "from-tealcare-50 to-ivory-100"
                  } p-4 border border-tealcare-200/60 flex items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 rounded-xl bg-white/90 flex items-center justify-center shadow-sm">
                      <Camera className="h-5 w-5 text-tealcare-700" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-tealcare-900">患部／術後外觀追蹤影像（模擬展示）</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">{currentDiary.photoCaption}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-white/80 px-2.5 py-1 text-[10px] font-bold text-tealcare-800">
                    影像清晰 ✓
                  </span>
                </div>
              )}

              {/* Two-Way Owner <-> Clinic Comments */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <p className="text-xs font-bold text-tealcare-900 flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4 text-tealcare-600" />
                  飼主 ↔ 獸醫師／助理 雙向溝通紀錄
                </p>

                <div className="space-y-2">
                  {currentDiary.messages.length === 0 && (
                    <p className="text-xs text-slate-400">尚無留言，可在此詢問院所診後照護問題。</p>
                  )}
                  {currentDiary.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3 text-xs ${
                        m.senderRole === "owner"
                          ? "bg-ivory-100 text-slate-800 ml-4"
                          : "bg-tealcare-50 border border-tealcare-200/70 text-tealcare-950 mr-4"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold">
                          {m.senderName}{" "}
                          {m.senderRole !== "owner" && (
                            <span className="ml-1 rounded bg-tealcare-600 px-1.5 py-0.5 text-[9px] text-white">
                              院所端
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-slate-400">{m.timestamp}</span>
                      </div>
                      <p className="leading-relaxed">{m.content}</p>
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
                    placeholder="輸入給獸醫師／助理的觀察留言..."
                    className="flex-1 rounded-xl border border-slate-200 bg-ivory-50 px-3 py-2 text-xs focus:border-tealcare-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      if (!replyText.trim()) return;
                      addDiaryMessage(currentDiary.id, replyText);
                      setReplyText("");
                    }}
                    className="rounded-xl bg-tealcare-600 px-3.5 py-2 text-white hover:bg-tealcare-700 transition"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-white p-8 text-center text-xs text-slate-500 border border-ivory-200">
              尚無日記資料，請點選右上角「記錄今日觀察」。
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: BLOOD TEST TRACKER === */}
      {subTab === "blood" && (
        <div className="space-y-4">
          <DisclaimerBanner compact label="血檢趨勢整理・非診斷" />

          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-tealcare-900">
                  🩸 {activePet.name}｜血檢報告單項趨勢圖
                </h3>
                <p className="text-[11px] text-slate-500">
                  參考區間以原始報告所載為準（綠色陰影帶）；超出項目僅標記為「建議與獸醫師討論」。
                </p>
              </div>
              <button
                onClick={() => setShowOcrModal((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-tealcare-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-tealcare-700 transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                上傳／OCR 建檔（含人工確認）
              </button>
            </div>

            {showOcrModal && (
              <div className="rounded-2xl border-2 border-tealcare-300 bg-tealcare-50/50 p-4 space-y-3 animate-pop">
                <p className="text-xs font-bold text-tealcare-900">
                  📄 血檢報告 OCR 擷取結果人工確認（確認無誤才正式入帳）
                </p>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">採樣日期</label>
                    <input
                      type="date"
                      value={ocrDate}
                      onChange={(e) => setOcrDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Glucose (mg/dL)</label>
                    <input
                      type="number"
                      value={ocrGlu}
                      onChange={(e) => setOcrGlu(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Creatinine (mg/dL)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ocrCrea}
                      onChange={(e) => setOcrCrea(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocrConfirmed}
                    onChange={(e) => setOcrConfirmed(e.target.checked)}
                    className="rounded text-tealcare-600"
                  />
                  我已核對原始紙本／PDF 報告數值、單位與參考區間無誤
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setShowOcrModal(false)}
                    className="rounded-xl px-3 py-1.5 text-xs text-slate-600 hover:bg-white"
                  >
                    取消
                  </button>
                  <button
                    disabled={!ocrConfirmed}
                    onClick={handleConfirmOcr}
                    className="rounded-xl bg-tealcare-600 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                  >
                    確認入帳並更新趨勢
                  </button>
                </div>
              </div>
            )}

            {/* Metric Selector Pills */}
            {availableMetricCodes.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {availableMetricCodes.map((m) => {
                    const selected = activeMetric?.code === m.code;
                    return (
                      <button
                        key={m.code}
                        onClick={() => setSelectedMetricCode(m.code)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                          selected
                            ? "bg-tealcare-800 text-white border-tealcare-800"
                            : "bg-ivory-50 text-slate-700 border-ivory-200 hover:border-tealcare-400"
                        }`}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>

                {/* Recharts Line Chart */}
                {activeMetric && (
                  <div className="rounded-2xl bg-ivory-50/70 p-3 border border-ivory-200">
                    <div className="flex items-center justify-between mb-2 px-1 text-xs">
                      <span className="font-bold text-tealcare-900">
                        {activeMetric.name}（單位：{activeMetric.unit}）
                      </span>
                      <span className="text-[11px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full font-medium">
                        報告參考區間：{activeMetric.refLow} – {activeMetric.refHigh} {activeMetric.unit}
                      </span>
                    </div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} domain={["auto", "auto"]} />
                          <Tooltip
                            formatter={(val: number) => [`${val} ${activeMetric.unit}`, activeMetric.name]}
                            labelFormatter={(label) => `採樣日期：${label}`}
                          />
                          <ReferenceArea
                            y1={activeMetric.refLow}
                            y2={activeMetric.refHigh}
                            fill="#10B981"
                            fillOpacity={0.12}
                          />
                          <Line
                            type="monotone"
                            dataKey="value"
                            stroke="#146E65"
                            strokeWidth={3}
                            dot={{ r: 5, fill: "#146E65", strokeWidth: 2, stroke: "#fff" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Discuss With Vet Flagged Items */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
                  <p className="text-xs font-bold text-amber-950">
                    📌 最近一次報告「建議與獸醫師討論的項目」（僅比對報告參考區間，不作疾病判讀）
                  </p>
                  {discussItems.length === 0 ? (
                    <p className="text-xs text-emerald-800">
                      最近一次報告之已登錄項目皆在該份報告參考區間內。
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {discussItems.map((m) => (
                        <div
                          key={m.code}
                          className="rounded-xl bg-white border border-amber-300 px-3 py-2 text-xs"
                        >
                          <span className="font-bold text-slate-900">{m.name}</span>：
                          <span className="font-bold text-amber-800 ml-1">
                            {m.value} {m.unit}
                          </span>
                          <span className="text-[10px] text-slate-500 ml-1.5">
                            (報告區間 {m.refLow}–{m.refHigh})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 py-6 text-center">
                此寵物尚無血檢報告，請點擊上方「上傳／OCR 建檔」新增。
              </p>
            )}
          </div>
        </div>
      )}

      {/* === TAB 3: CLINIC VISITS === */}
      {subTab === "visits" && (
        <div className="space-y-4">
          <DisclaimerBanner compact label="就診紀錄與授權分享" />

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={visitSearch}
              onChange={(e) => setVisitSearch(e.target.value)}
              placeholder="搜尋院所、主訴、照護備註..."
              className="w-full rounded-2xl border border-ivory-200 bg-white pl-10 pr-4 py-2.5 text-xs focus:border-tealcare-500 focus:outline-none shadow-soft"
            />
          </div>

          <div className="space-y-3">
            {petVisits.map((v) => (
              <div
                key={v.id}
                className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-tealcare-50 px-2.5 py-0.5 text-xs font-bold text-tealcare-800">
                        {v.date}
                      </span>
                      <span className="text-xs font-bold text-slate-900">{v.clinicName}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      看診獸醫師：{v.vetName}｜主訴：{v.chiefComplaint}
                    </p>
                  </div>
                  {v.nextFollowUpDate && (
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                      建議回診：{v.nextFollowUpDate}
                    </span>
                  )}
                </div>

                <div className="rounded-2xl bg-ivory-50 p-3 text-xs text-slate-700 space-y-1">
                  <p>
                    <span className="font-bold text-slate-900">院所記載備註：</span>
                    {v.clinicalNotes}
                  </p>
                  <p>
                    <span className="font-bold text-slate-900">照護指示：</span>
                    {v.careInstructions}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={v.authorizedForEmergency}
                      onChange={() => toggleVisitAuth(v.id)}
                      className="rounded text-tealcare-600"
                    />
                    <ShieldCheck className="h-3.5 w-3.5 text-tealcare-600" />
                    授權自動帶入「30 秒急診交接單」
                  </label>
                  <button
                    onClick={() =>
                      showToast(
                        "已產生跨院授權分享連結（模擬）",
                        `已依飼主授權範圍打包 ${v.date} 就診紀錄（可隨時撤回授權）。`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-tealcare-200 bg-tealcare-50/70 px-3 py-1.5 text-xs font-bold text-tealcare-800 hover:bg-tealcare-100 transition"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    授權分享給其他院所
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
