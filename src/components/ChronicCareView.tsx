"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Eye,
  HeartPulse,
  Play,
  Plus,
  Square,
  Syringe,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { useAppStore } from "@/lib/store";

type ChronicTab = "diabetes" | "hypertension" | "epilepsy";

const HYPO_SIGNS = [
  "突然異常虛弱或站不穩",
  "步態搖晃、撞到家具",
  "眼神呆滯、叫不太動",
  "肌肉抽動或抽搐",
];

const HTN_RED_FLAGS = [
  "突然看不見或撞到東西",
  "瞳孔異常放大對光無反應",
  "步態不穩、意識改變或抽搐",
];

export function ChronicCareView() {
  const {
    activePet,
    setOwnerTab,
    glucose,
    insulin,
    bp,
    seizures,
    bloodTests,
    addGlucoseReading,
    addInsulinRecord,
    addBpRecord,
    addSeizureRecord,
    showToast,
  } = useAppStore();

  const defaultTab: ChronicTab = activePet.chronicConditions.some((c) => c.includes("癲癇"))
    ? "epilepsy"
    : "diabetes";
  const [tab, setTab] = useState<ChronicTab>(defaultTab);

  // Diabetes state
  const [newGluVal, setNewGluVal] = useState("168");
  const [newGluRel, setNewGluRel] = useState<"餐前" | "注射後 2h" | "注射後 4h" | "注射後 6h" | "注射後 8h" | "睡前">("注射後 4h");
  const [insSlot, setInsSlot] = useState("20:00 晚");
  const [insSite, setInsSite] = useState<"左肩胛" | "右肩胛" | "左側腹" | "右側腹">("右肩胛");
  const [insFed, setInsFed] = useState(true);
  const [insDupAlert, setInsDupAlert] = useState<{ by: string; at: string; slot: string } | null>(null);
  const [checkedHypo, setCheckedHypo] = useState<string[]>([]);

  // Hypertension state
  const [newBpVal, setNewBpVal] = useState("152");
  const [newBpStress, setNewBpStress] = useState<"放鬆" | "輕微緊張" | "高度緊張">("放鬆");
  const [checkedHtnRed, setCheckedHtnRed] = useState<string[]>([]);

  // Epilepsy live stopwatch
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [szObs, setSzObs] = useState("");
  const [szCluster, setSzCluster] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const petGlucose = useMemo(
    () => glucose.filter((g) => g.petId === activePet.id),
    [glucose, activePet.id]
  );
  const petInsulin = useMemo(
    () => insulin.filter((i) => i.petId === activePet.id),
    [insulin, activePet.id]
  );
  const petBp = useMemo(
    () => bp.filter((b) => b.petId === activePet.id),
    [bp, activePet.id]
  );
  const petSeizures = useMemo(
    () => seizures.filter((s) => s.petId === activePet.id),
    [seizures, activePet.id]
  );

  const latestFructosamine = useMemo(() => {
    const reports = bloodTests.filter((b) => b.petId === activePet.id);
    const latest = reports[reports.length - 1];
    return latest?.metrics.find((m) => m.code === "FRUC");
  }, [bloodTests, activePet.id]);

  const today = new Date().toISOString().slice(0, 10);

  const handleLogInsulin = () => {
    const res = addInsulinRecord({
      petId: activePet.id,
      date: today,
      slotLabel: insSlot,
      insulinName: "模擬長效胰島素（U-100 示範）",
      concentration: "100 IU/mL",
      syringeType: "U-100 專用針筒",
      doseUnits: "依院所處方登錄（示範 1.5 U）",
      site: insSite,
      fedBefore: insFed,
    });
    if (res.duplicate) {
      setInsDupAlert({ by: res.existingBy || "家人", at: res.existingAt || "稍早", slot: insSlot });
    }
  };

  const handleSaveSeizure = () => {
    setTimerRunning(false);
    const dur = Math.max(10, elapsedSec);
    addSeizureRecord({
      petId: activePet.id,
      timestamp: `${today} ${new Date().toTimeString().slice(0, 5)}`,
      date: today,
      durationSec: dur,
      observation: szObs.trim() || "飼主使用計時器記錄之發作事件（飼主觀察，非診斷）",
      cluster24h: szCluster,
      postIctalRecoveryMin: 15,
      possibleTrigger: "待與獸醫師討論",
    });
    setElapsedSec(0);
    setSzObs("");
    setSzCluster(false);
  };

  return (
    <div className="space-y-4 animate-pop">
      <DisclaimerBanner compact label="慢性病居家追蹤・目標區間與劑量一律由獸醫師設定" />

      {/* Chronic Module Switcher */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-ivory-200/70 p-1.5">
        {[
          { id: "diabetes" as const, label: "糖尿病", icon: Syringe },
          { id: "hypertension" as const, label: "高血壓", icon: HeartPulse },
          { id: "epilepsy" as const, label: "癲癇日誌", icon: Zap },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                active ? "bg-white text-tealcare-800 shadow-soft" : "text-slate-600"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === DIABETES MODULE === */}
      {tab === "diabetes" && (
        <div className="space-y-4">
          {/* Hypoglycemia Red Flag Quick Check */}
          <div className="rounded-3xl border-2 border-red-200 bg-red-50/70 p-4 space-y-2.5">
            <p className="text-xs font-bold text-red-900 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-red-600" />
              低血糖可觀察徵兆快篩（勾選任一項立即建議改走急診）
            </p>
            <div className="flex flex-wrap gap-2">
              {HYPO_SIGNS.map((sign) => {
                const checked = checkedHypo.includes(sign);
                return (
                  <button
                    key={sign}
                    onClick={() =>
                      setCheckedHypo((prev) =>
                        checked ? prev.filter((s) => s !== sign) : [...prev, sign]
                      )
                    }
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                      checked
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-white text-red-900 border-red-200 hover:bg-red-100"
                    }`}
                  >
                    {checked ? "✓ " : ""}{sign}
                  </button>
                );
              })}
            </div>
            {checkedHypo.length > 0 && (
              <div className="rounded-2xl bg-red-600 p-3.5 text-white flex flex-wrap items-center justify-between gap-2 animate-pop">
                <span className="text-xs font-bold">
                  🚨 已知糖尿病合併低血糖警戒徵兆：請立即聯絡獸醫師或改走急診模式（切勿自行調整劑量）
                </span>
                <button
                  onClick={() => setOwnerTab("triage")}
                  className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-red-700"
                >
                  立即前往急診紅燈 →
                </button>
              </div>
            )}
          </div>

          {/* Glucose Curve + Clinic Fructosamine Side-by-side */}
          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-tealcare-900">
                  📈 單日血糖曲線（{activePet.name}）
                </h3>
                <p className="text-[11px] text-slate-500">
                  綠色陰影為「獸醫師設定之目標區間：100–250 mg/dL」（系統不自行設定閾值）
                </p>
              </div>
              {latestFructosamine && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs">
                  <span className="text-slate-600">院所最新果糖胺：</span>
                  <span className="font-bold text-amber-900">
                    {latestFructosamine.value} {latestFructosamine.unit}
                  </span>
                </div>
              )}
            </div>

            {petGlucose.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={petGlucose} margin={{ top: 10, right: 16, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis dataKey="timeLabel" tick={{ fontSize: 10 }} />
                    <YAxis domain={[60, 320]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => [`${v} mg/dL`, "居家血糖"]} />
                    <ReferenceArea y1={100} y2={250} fill="#10B981" fillOpacity={0.12} />
                    <Line
                      type="monotone"
                      dataKey="valueMgDl"
                      stroke="#146E65"
                      strokeWidth={3}
                      dot={{ r: 4, fill: "#146E65" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                此寵物尚無血糖曲線（切換上方寵物至「麻糬」可看完整糖尿病示範，或直接於下方登錄）。
              </p>
            )}

            {/* Quick Add Glucose */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <input
                type="number"
                value={newGluVal}
                onChange={(e) => setNewGluVal(e.target.value)}
                placeholder="數值 (mg/dL)"
                className="rounded-xl border border-slate-200 bg-ivory-50 px-3 py-2"
              />
              <select
                value={newGluRel}
                onChange={(e) => setNewGluRel(e.target.value as typeof newGluRel)}
                className="rounded-xl border border-slate-200 bg-ivory-50 px-3 py-2"
              >
                <option value="餐前">餐前</option>
                <option value="注射後 2h">注射後 2h</option>
                <option value="注射後 4h">注射後 4h</option>
                <option value="注射後 6h">注射後 6h</option>
                <option value="注射後 8h">注射後 8h</option>
              </select>
              <button
                onClick={() =>
                  addGlucoseReading({
                    petId: activePet.id,
                    timestamp: `${today} ${new Date().toTimeString().slice(0, 5)}`,
                    timeLabel: `${new Date().toTimeString().slice(0, 5)} ${newGluRel}`,
                    valueMgDl: Number(newGluVal) || 160,
                    relativeToMeal: newGluRel,
                    source: "手持血糖機",
                  })
                }
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-tealcare-600 px-3 py-2 font-bold text-white hover:bg-tealcare-700"
              >
                <Plus className="h-3.5 w-3.5" />
                登錄血糖
              </button>
            </div>
          </div>

          {/* Insulin Injection Log + Duplicate Protection */}
          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-3">
            <h4 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
              <Syringe className="h-4 w-4 text-tealcare-600" />
              胰島素注射記錄＆部位輪替（家庭防重複注射）
            </h4>
            <p className="text-[11px] text-slate-500">
              處方劑量與針筒規格僅由獸醫師設定登錄；漏打或不確定時切勿自行補打，請聯絡獸醫師。
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={insSlot}
                onChange={(e) => setInsSlot(e.target.value)}
                className="rounded-xl border border-slate-200 bg-ivory-50 p-2"
              >
                <option value="08:00 早">08:00 早（試點重複警示）</option>
                <option value="20:00 晚">20:00 晚</option>
              </select>
              <select
                value={insSite}
                onChange={(e) => setInsSite(e.target.value as typeof insSite)}
                className="rounded-xl border border-slate-200 bg-ivory-50 p-2"
              >
                <option value="左肩胛">左肩胛</option>
                <option value="右肩胛">右肩胛</option>
                <option value="左側腹">左側腹</option>
                <option value="右側腹">右側腹</option>
              </select>
              <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-ivory-50 px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={insFed}
                  onChange={(e) => setInsFed(e.target.checked)}
                />
                注射前已進食
              </label>
              <button
                onClick={handleLogInsulin}
                className="rounded-xl bg-tealcare-800 px-3 py-2 font-bold text-white hover:bg-tealcare-900"
              >
                勾選完成注射
              </button>
            </div>

            {petInsulin.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {petInsulin.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs flex flex-wrap justify-between gap-2"
                  >
                    <span className="font-bold text-emerald-900">
                      {ins.date} {ins.slotLabel}｜部位：{ins.site}（{ins.fedBefore ? "已進食" : "未進食"}）
                    </span>
                    <span className="text-emerald-800">
                      由 {ins.givenBy} 於 {ins.givenAt} 記錄
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* === HYPERTENSION MODULE === */}
      {tab === "hypertension" && (
        <div className="space-y-4">
          <div className="rounded-3xl border-2 border-red-200 bg-red-50/70 p-4 space-y-2">
            <p className="text-xs font-bold text-red-900">
              👁️ 高血壓急性眼部／神經警戒觀察（勾選任一項立即建議急診）
            </p>
            <div className="flex flex-wrap gap-2">
              {HTN_RED_FLAGS.map((sign) => {
                const checked = checkedHtnRed.includes(sign);
                return (
                  <button
                    key={sign}
                    onClick={() =>
                      setCheckedHtnRed((p) =>
                        checked ? p.filter((x) => x !== sign) : [...p, sign]
                      )
                    }
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                      checked
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-white text-red-900 border-red-200"
                    }`}
                  >
                    {sign}
                  </button>
                );
              })}
            </div>
            {checkedHtnRed.length > 0 && (
              <button
                onClick={() => setOwnerTab("triage")}
                className="w-full rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white"
              >
                🚨 請立即聯絡獸醫師或進入急診紅燈模式 →
              </button>
            )}
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-tealcare-900">
                💓 收縮壓趨勢（標註量測方式與緊張度）
              </h3>
              <p className="text-[11px] text-slate-500">
                虛線為獸醫師設定參考目標值（160 mmHg）；不同量測方式（都卜勒／示波法）與緊張度將分開註記。
              </p>
            </div>

            {petBp.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={petBp} margin={{ top: 10, right: 16, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis domain={[110, 210]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => [`${v} mmHg`, "收縮壓"]} />
                    <ReferenceLine y={160} stroke="#D9820B" strokeDasharray="4 4" />
                    <Line
                      type="monotone"
                      dataKey="systolicMmHg"
                      stroke="#D9383A"
                      strokeWidth={3}
                      dot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                尚無血壓紀錄（切換至「麻糬」可看示範趨勢，或直接於下方登錄）。
              </p>
            )}

            {/* Eye Fundus Linked Notes */}
            <div className="space-y-2">
              {petBp
                .filter((b) => b.fundusNote)
                .map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-950 flex items-start gap-2"
                  >
                    <Eye className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">{b.date} 眼科眼底時間軸：</span>
                      {b.fundusNote}
                    </div>
                  </div>
                ))}
            </div>

            {/* Quick Add BP */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <input
                type="number"
                value={newBpVal}
                onChange={(e) => setNewBpVal(e.target.value)}
                placeholder="收縮壓 mmHg"
                className="rounded-xl border border-slate-200 bg-ivory-50 px-3 py-2"
              />
              <select
                value={newBpStress}
                onChange={(e) => setNewBpStress(e.target.value as typeof newBpStress)}
                className="rounded-xl border border-slate-200 bg-ivory-50 px-3 py-2"
              >
                <option value="放鬆">量測狀態：放鬆</option>
                <option value="輕微緊張">量測狀態：輕微緊張</option>
                <option value="高度緊張">量測狀態：高度緊張</option>
              </select>
              <button
                onClick={() =>
                  addBpRecord({
                    petId: activePet.id,
                    date: today,
                    systolicMmHg: Number(newBpVal) || 150,
                    method: "都卜勒 (Doppler)",
                    cuffSize: "#2 號袖帶",
                    limb: "尾巴根部",
                    stressLevel: newBpStress,
                    location: "居家",
                  })
                }
                className="rounded-xl bg-tealcare-600 px-3 py-2 font-bold text-white hover:bg-tealcare-700"
              >
                + 登錄血壓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === EPILEPSY MODULE === */}
      {tab === "epilepsy" && (
        <div className="space-y-4">
          {/* Live Seizure Timer */}
          <div className="rounded-3xl bg-gradient-to-br from-slate-900 to-tealcare-900 p-5 text-white shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] text-tealcare-200 font-semibold">
                  ⚡ 癲癇發作即時輔助計時器（超過 5 分鐘或 24h 多次發作即提示急診紅燈）
                </p>
                <div className="mt-1 text-4xl font-bold font-mono tracking-wider">
                  {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:
                  {String(elapsedSec % 60).padStart(2, "0")}
                </div>
              </div>
              <button
                onClick={() => setTimerRunning((r) => !r)}
                className={`h-14 w-14 rounded-2xl flex items-center justify-center shadow-lg transition ${
                  timerRunning
                    ? "bg-red-500 hover:bg-red-600"
                    : "bg-tealcare-500 hover:bg-tealcare-400"
                }`}
              >
                {timerRunning ? <Square className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
              </button>
            </div>

            {elapsedSec >= 300 && (
              <div className="rounded-xl bg-red-600 px-3 py-2 text-xs font-bold">
                🚨 發作已達 5 分鐘！請立即前往 24H 急診院所！
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-900">
              <input
                value={szObs}
                onChange={(e) => setSzObs(e.target.value)}
                placeholder="記錄外觀觀察（例如：側倒抽動、流口水）..."
                className="rounded-xl bg-white/95 px-3 py-2"
              />
              <div className="flex items-center justify-between gap-2 bg-white/10 rounded-xl px-3 py-2 text-white">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={szCluster}
                    onChange={(e) => setSzCluster(e.target.checked)}
                  />
                  24h 內多次發作（叢集）
                </label>
                <button
                  onClick={handleSaveSeizure}
                  className="rounded-lg bg-white px-3 py-1 font-bold text-tealcare-900"
                >
                  儲存日誌
                </button>
              </div>
            </div>
          </div>

          {/* Seizure History & Duration Chart */}
          <div className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-tealcare-900 flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-tealcare-600" />
                發作日誌與持續秒數紀錄（{activePet.name}）
              </h3>
              <button
                onClick={() =>
                  showToast(
                    "抗癲癇藥漏給提醒",
                    "若不確定是否已給藥，切勿自行補雙倍劑量，請先查家庭共享紀錄並聯絡獸醫師。",
                    "amber"
                  )
                }
                className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200"
              >
                漏藥安全提醒
              </button>
            </div>

            {petSeizures.length > 0 ? (
              <>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={petSeizures}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => [`${v} 秒`, "持續時間"]} />
                      <Bar dataKey="durationSec" fill="#146E65" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2">
                  {petSeizures.map((sz) => (
                    <div
                      key={sz.id}
                      className="rounded-2xl bg-ivory-50 border border-ivory-200 p-3.5 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>{sz.timestamp}｜持續 {sz.durationSec} 秒</span>
                        <span className="text-slate-500">記錄者：{sz.recordedBy}</span>
                      </div>
                      <p className="text-slate-700">{sz.observation}</p>
                      <p className="text-[11px] text-slate-500">
                        可能誘因／備註：{sz.possibleTrigger}｜發作後恢復約 {sz.postIctalRecoveryMin} 分鐘
                      </p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                此寵物尚無發作日誌（切換上方寵物至「歐弟」可看癲癇追蹤示範）。
              </p>
            )}
          </div>
        </div>
      )}

      {/* Duplicate Insulin Modal */}
      {insDupAlert && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white p-6 shadow-2xl border-2 border-red-500 space-y-4 animate-pop">
            <div className="flex items-center gap-3 text-red-700">
              <AlertOctagon className="h-8 w-8 shrink-0" />
              <div>
                <h3 className="text-base font-bold">⛔ 請勿重複注射胰島素！</h3>
                <p className="text-xs text-red-800">高風險警示：本劑次已有注射紀錄</p>
              </div>
            </div>
            <p className="rounded-2xl bg-red-50 p-3.5 text-xs text-red-950 leading-relaxed">
              今日 <strong>{insDupAlert.slot}</strong> 已由 <strong>{insDupAlert.by}</strong> 於{" "}
              <strong>{insDupAlert.at}</strong> 完成胰島素注射。重複注射可能導致嚴重低血糖，請先與家人確認並聯絡獸醫師！
            </p>
            <button
              onClick={() => setInsDupAlert(null)}
              className="w-full rounded-2xl bg-red-600 py-3 text-xs font-bold text-white hover:bg-red-700"
            >
              我已了解，停止重複注射
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
