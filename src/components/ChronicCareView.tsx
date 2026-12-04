"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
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
  "眼神呆滯、呼喚反應變慢",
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

  const [newGluVal, setNewGluVal] = useState("168");
  const [newGluRel, setNewGluRel] = useState<
    "餐前" | "注射後 2h" | "注射後 4h" | "注射後 6h" | "注射後 8h" | "睡前"
  >("注射後 4h");
  const [insSlot, setInsSlot] = useState("20:00 晚");
  const [insSite, setInsSite] = useState<"左肩胛" | "右肩胛" | "左側腹" | "右側腹">("右肩胛");
  const [insFed, setInsFed] = useState(true);
  const [insDupAlert, setInsDupAlert] = useState<{ by: string; at: string; slot: string } | null>(null);
  const [checkedHypo, setCheckedHypo] = useState<string[]>([]);

  const [newBpVal, setNewBpVal] = useState("152");
  const [newBpStress, setNewBpStress] = useState<"放鬆" | "輕微緊張" | "高度緊張">("放鬆");
  const [checkedHtnRed, setCheckedHtnRed] = useState<string[]>([]);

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
    <div className="space-y-5 animate-fade">
      <DisclaimerBanner compact label="慢性病居家追蹤・目標區間與劑量一律由獸醫師設定" />

      {/* Clean Segmented Tabs */}
      <div className="inline-grid grid-cols-3 w-full sm:w-auto gap-1 rounded-xl bg-slate-200/70 p-1">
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
              className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                active ? "bg-white text-slate-950 shadow-hairline" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === DIABETES === */}
      {tab === "diabetes" && (
        <div className="space-y-5">
          {/* Hypoglycemia Red Flag Check */}
          <section className="rounded-2xl bg-white border border-slate-200/90 border-l-4 border-l-rose-600 p-4 sm:p-5 shadow-hairline space-y-3">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-600" strokeWidth={1.75} />
              低血糖可觀察徵兆快篩（勾選任一項即建議改走急診）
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
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                      checked
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-300"
                    }`}
                  >
                    {sign}
                  </button>
                );
              })}
            </div>
            {checkedHypo.length > 0 && (
              <div className="rounded-xl bg-rose-600 p-3.5 text-white flex flex-wrap items-center justify-between gap-2 animate-fade">
                <span className="text-xs font-semibold">
                  已知糖尿病合併低血糖警戒徵兆：請立即聯絡獸醫師或改走急診模式（切勿自行調整劑量）
                </span>
                <button
                  onClick={() => setOwnerTab("triage")}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700"
                >
                  前往急診分級 <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Glucose Curve */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Blood Glucose Curve
                </p>
                <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                  單日血糖曲線（{activePet.name}）
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  綠色區間為獸醫師設定目標範圍（100–250 mg/dL）
                </p>
              </div>
              {latestFructosamine && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs tabular-nums">
                  <span className="text-slate-500">院所果糖胺 </span>
                  <span className="font-semibold text-slate-900">
                    {latestFructosamine.value} {latestFructosamine.unit}
                  </span>
                </div>
              )}
            </div>

            {petGlucose.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={petGlucose} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="timeLabel" tick={{ fontSize: 10, fill: "#64748B" }} />
                    <YAxis domain={[60, 320]} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip
                      contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                      formatter={(v: number) => [`${v} mg/dL`, "居家血糖"]}
                    />
                    <ReferenceArea y1={100} y2={250} fill="#10B981" fillOpacity={0.1} />
                    <Line
                      type="monotone"
                      dataKey="valueMgDl"
                      stroke="#0F766E"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#0F766E", strokeWidth: 2, stroke: "#fff" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                尚無血糖紀錄（切換寵物至「麻糬」可檢視完整示範曲線，或於下方新增）。
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
              <input
                type="number"
                value={newGluVal}
                onChange={(e) => setNewGluVal(e.target.value)}
                placeholder="血糖數值 (mg/dL)"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
              />
              <select
                value={newGluRel}
                onChange={(e) => setNewGluRel(e.target.value as typeof newGluRel)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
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
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                登錄讀值
              </button>
            </div>
          </section>

          {/* Insulin Rotation */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3.5">
            <div>
              <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                <Syringe className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                胰島素注射記錄與部位輪替（家庭防重複注射）
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                劑量與針筒規格僅由獸醫師設定；漏打或不確定是否已施打時，切勿自行補打。
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={insSlot}
                onChange={(e) => setInsSlot(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2"
              >
                <option value="08:00 早">08:00 早（可測試防呆）</option>
                <option value="20:00 晚">20:00 晚</option>
              </select>
              <select
                value={insSite}
                onChange={(e) => setInsSite(e.target.value as typeof insSite)}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2"
              >
                <option value="左肩胛">左肩胛</option>
                <option value="右肩胛">右肩胛</option>
                <option value="左側腹">左側腹</option>
                <option value="右側腹">右側腹</option>
              </select>
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={insFed}
                  onChange={(e) => setInsFed(e.target.checked)}
                />
                注射前已進食
              </label>
              <button
                onClick={handleLogInsulin}
                className="rounded-lg bg-brand-700 px-3 py-2 font-semibold text-white hover:bg-brand-800"
              >
                完成注射勾選
              </button>
            </div>

            {petInsulin.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {petInsulin.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-xs flex flex-wrap justify-between gap-2 tabular-nums"
                  >
                    <span className="font-medium text-slate-900">
                      {ins.date} {ins.slotLabel}・{ins.site}（{ins.fedBefore ? "已進食" : "未進食"}）
                    </span>
                    <span className="text-slate-500">
                      {ins.givenBy} 於 {ins.givenAt} 記錄
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* === HYPERTENSION === */}
      {tab === "hypertension" && (
        <div className="space-y-5">
          <section className="rounded-2xl bg-white border border-slate-200/90 border-l-4 border-l-rose-600 p-4 sm:p-5 shadow-hairline space-y-3">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-rose-600" strokeWidth={1.75} />
              高血壓急性眼部／神經警戒（勾選任一項即建議急診）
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
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                      checked
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-slate-50 text-slate-700 border-slate-200"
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
                className="w-full rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white"
              >
                請立即聯絡獸醫師或切換至急診紅燈模式
              </button>
            )}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                Systolic Blood Pressure
              </p>
              <h3 className="text-base font-semibold text-slate-950 mt-0.5">
                收縮壓趨勢與眼科眼底追蹤
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                虛線為獸醫師參考目標值（160 mmHg）；每筆記錄標註量測方式與緊張度。
              </p>
            </div>

            {petBp.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={petBp} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748B" }} />
                    <YAxis domain={[110, 210]} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip
                      contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                      formatter={(v: number) => [`${v} mmHg`, "收縮壓"]}
                    />
                    <ReferenceLine y={160} stroke="#D97706" strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="systolicMmHg" stroke="#E11D48" strokeWidth={2.5} dot={{ r: 4.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                尚無血壓紀錄（切換至「麻糬」可檢視示範趨勢，或於下方新增）。
              </p>
            )}

            <div className="space-y-2">
              {petBp
                .filter((b) => b.fundusNote)
                .map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700 flex items-start gap-2"
                  >
                    <Eye className="h-4 w-4 text-brand-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <div>
                      <span className="font-semibold text-slate-900 tabular-nums">{b.date} 眼底紀錄：</span>
                      {b.fundusNote}
                    </div>
                  </div>
                ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
              <input
                type="number"
                value={newBpVal}
                onChange={(e) => setNewBpVal(e.target.value)}
                placeholder="收縮壓 mmHg"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
              />
              <select
                value={newBpStress}
                onChange={(e) => setNewBpStress(e.target.value as typeof newBpStress)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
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
                className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800"
              >
                登錄收縮壓
              </button>
            </div>
          </section>
        </div>
      )}

      {/* === EPILEPSY === */}
      {tab === "epilepsy" && (
        <div className="space-y-5">
          {/* Sleek Matte Obsidian Seizure Timer */}
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 sm:p-6 text-white shadow-elevated space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Seizure Event Timer ・ 超過 5 分鐘或 24h 叢集即提示急診紅燈
                </p>
                <div className="mt-1.5 text-4xl font-semibold font-mono tracking-tight tabular-nums">
                  {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:
                  {String(elapsedSec % 60).padStart(2, "0")}
                </div>
              </div>
              <button
                onClick={() => setTimerRunning((r) => !r)}
                className={`h-12 w-12 rounded-xl flex items-center justify-center transition ${
                  timerRunning
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-brand-600 hover:bg-brand-500"
                }`}
              >
                {timerRunning ? <Square className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
              </button>
            </div>

            {elapsedSec >= 300 && (
              <div className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold">
                發作已達 5 分鐘警戒門檻，請立即聯絡獸醫師或前往 24H 急診院所。
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                value={szObs}
                onChange={(e) => setSzObs(e.target.value)}
                placeholder="記錄發作外觀觀察（例如：側倒、四肢划動、流口水）..."
                className="rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-white placeholder:text-zinc-500 focus:border-brand-500 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2">
                <label className="flex items-center gap-1.5 cursor-pointer text-zinc-300">
                  <input
                    type="checkbox"
                    checked={szCluster}
                    onChange={(e) => setSzCluster(e.target.checked)}
                  />
                  24h 內多次發作（叢集）
                </label>
                <button
                  onClick={handleSaveSeizure}
                  className="rounded-md bg-white px-3 py-1 font-semibold text-zinc-950 hover:bg-zinc-200 transition"
                >
                  儲存日誌
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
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
                className="text-[11px] font-medium text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200/80"
              >
                漏藥處理原則
              </button>
            </div>

            {petSeizures.length > 0 ? (
              <>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={petSeizures}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                        formatter={(v: number) => [`${v} 秒`, "持續時間"]}
                      />
                      <Bar dataKey="durationSec" fill="#0F766E" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                  {petSeizures.map((sz) => (
                    <div key={sz.id} className="bg-white p-3.5 text-xs space-y-1">
                      <div className="flex justify-between font-semibold text-slate-900 tabular-nums">
                        <span>{sz.timestamp}・持續 {sz.durationSec} 秒</span>
                        <span className="text-slate-400 font-normal">記錄者：{sz.recordedBy}</span>
                      </div>
                      <p className="text-slate-600">{sz.observation}</p>
                      <p className="text-[11px] text-slate-400">
                        可能誘因：{sz.possibleTrigger}・發作後恢復約 {sz.postIctalRecoveryMin} 分鐘
                      </p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                尚無發作日誌（切換上方寵物至「歐弟」可檢視示範資料）。
              </p>
            )}
          </section>
        </div>
      )}

      {/* Duplicate Insulin Modal */}
      {insDupAlert && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-rose-200 space-y-4 animate-fade">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertOctagon className="h-6 w-6 shrink-0" strokeWidth={1.75} />
              <div>
                <h3 className="text-base font-semibold text-slate-950">請勿重複注射胰島素</h3>
                <p className="text-xs text-rose-700">高風險防呆：本劑次已有注射紀錄</p>
              </div>
            </div>
            <p className="rounded-xl bg-rose-50/80 border border-rose-200/80 p-3.5 text-xs text-rose-950 leading-relaxed">
              今日 <strong>{insDupAlert.slot}</strong> 已由 <strong>{insDupAlert.by}</strong> 於{" "}
              <strong className="tabular-nums">{insDupAlert.at}</strong> 完成注射。重複施打可能導致嚴重低血糖，請先與家人確認並聯絡獸醫師。
            </p>
            <button
              onClick={() => setInsDupAlert(null)}
              className="w-full rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              我已了解，停止操作
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
