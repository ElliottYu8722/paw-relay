"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  acquireScreenWakeLock,
  BREATHING_GUIDE_STEPS,
  BreathChartRow,
  BreathDurationSec,
  BreathReading,
  BreathState,
  breathStateLabel,
  breathsPerMinute,
  dismissBreathingGuide,
  isBreathingGuideDismissed,
  notifyMeasurementDone,
  thresholdAlert,
} from "@/lib/breathingRate";

export function BreathingGuide({ onDismiss }: { onDismiss?: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 space-y-2">
      <p className="font-semibold text-slate-900">量測步驟</p>
      <ol className="space-y-1.5">
        {BREATHING_GUIDE_STEPS.map((step, index) => (
          <li key={step} className="flex items-start gap-2">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
              {index + 1}
            </span>
            <span className="leading-relaxed">{step}</span>
          </li>
        ))}
      </ol>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
        >
          知道了
        </button>
      )}
    </div>
  );
}

export function BreathingCounter({
  threshold,
  onSave,
}: {
  threshold?: number | null;
  onSave: (reading: BreathReading) => void;
}) {
  const [state, setState] = useState<BreathState>("asleep");
  const [durationSec, setDurationSec] = useState<BreathDurationSec>(30);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [remaining, setRemaining] = useState(30);
  const [taps, setTaps] = useState(0);
  const [resultBpm, setResultBpm] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const tapsRef = useRef(0);
  const stateRef = useRef<BreathState>(state);
  const durationRef = useRef<BreathDurationSec>(durationSec);
  const savedRef = useRef(false);
  const runRef = useRef(0);
  const onSaveRef = useRef(onSave);
  stateRef.current = state;
  durationRef.current = durationSec;
  onSaveRef.current = onSave;

  useEffect(() => {
    try {
      setShowGuide(!isBreathingGuideDismissed(window.localStorage));
    } catch {
      setShowGuide(true);
    }
  }, []);

  useEffect(() => {
    if (phase === "idle") setRemaining(durationSec);
  }, [durationSec, phase]);

  const finish = (runId: number) => {
    if (runRef.current !== runId || savedRef.current) return;
    savedRef.current = true;
    const duration = durationRef.current;
    const tapCount = tapsRef.current;
    const bpm = breathsPerMinute(tapCount, duration);
    notifyMeasurementDone(navigator);
    setResultBpm(bpm);
    setPhase("done");
    setRemaining(0);
    onSaveRef.current({
      state: stateRef.current,
      bpm,
      tapCount,
      durationSec: duration,
    });
  };

  useEffect(() => {
    if (phase !== "running") return;
    const runId = runRef.current;
    const total = durationRef.current;
    const deadline = Date.now() + total * 1000;
    let released = false;
    let sentinel: { release: () => Promise<void> } | null = null;

    const takeLock = () => {
      acquireScreenWakeLock(navigator).then((lock) => {
        if (released || runRef.current !== runId) {
          lock?.release().catch(() => undefined);
          return;
        }
        sentinel = lock;
      });
    };
    takeLock();

    const onVisible = () => {
      if (document.visibilityState === "visible") takeLock();
    };
    document.addEventListener("visibilitychange", onVisible);

    const timer = window.setInterval(() => {
      if (runRef.current !== runId) return;
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(timer);
        finish(runId);
      }
    }, 200);

    return () => {
      released = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release().catch(() => undefined);
    };
    // The run id captured above is the session boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const reset = () => {
    runRef.current += 1;
    savedRef.current = false;
    tapsRef.current = 0;
    setTaps(0);
    setResultBpm(null);
    setRemaining(durationRef.current);
    setPhase("idle");
  };

  const start = () => {
    if (phase === "running") return;
    runRef.current += 1;
    savedRef.current = false;
    tapsRef.current = 0;
    setTaps(0);
    setResultBpm(null);
    setRemaining(durationRef.current);
    setPhase("running");
  };

  const tap = () => {
    if (phase !== "running") return;
    tapsRef.current += 1;
    setTaps(tapsRef.current);
  };

  const alertText = resultBpm === null ? null : thresholdAlert(resultBpm, threshold);
  const locked = phase === "running";

  return (
    <div data-testid="breathing-counter" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-slate-950">休息呼吸次數</h4>
        <p className="mt-0.5 text-[11px] text-slate-500">看著胸口起伏，每呼吸一次點一下</p>
      </div>

      {showGuide && (
        <BreathingGuide
          onDismiss={() => {
            try {
              dismissBreathingGuide(window.localStorage);
            } catch {
              // Still hide it for this visit.
            }
            setShowGuide(false);
          }}
        />
      )}

      <div className="flex flex-wrap gap-3 text-xs">
        <div className="space-y-1">
          <p className="text-slate-500">這次狀態</p>
          <div className="flex gap-1.5">
            {(["asleep", "awake_rest"] as const).map((option) => (
              <button
                key={option}
                type="button"
                disabled={locked}
                onClick={() => setState(option)}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  state === option
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-200"
                }`}
              >
                {breathStateLabel(option)}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-slate-500">計時</p>
          <div className="flex gap-1.5">
            {([30, 60] as const).map((option) => (
              <button
                key={option}
                type="button"
                disabled={locked}
                onClick={() => setDurationSec(option)}
                className={`rounded-lg border px-3 py-1.5 font-semibold tabular-nums ${
                  durationSec === option
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-200"
                }`}
              >
                {option} 秒
              </button>
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        data-testid="breathing-tap"
        onClick={tap}
        disabled={phase !== "running"}
        className={`flex w-full min-h-52 flex-col items-center justify-center gap-1 rounded-3xl border-2 px-4 py-6 transition ${
          phase === "running"
            ? "border-slate-900 bg-slate-900 text-white"
            : "border-slate-200 bg-slate-50 text-slate-900"
        } disabled:cursor-default disabled:opacity-100`}
      >
        <span className="text-[11px] font-medium opacity-80">剩餘秒數</span>
        <span className="text-6xl font-semibold tabular-nums leading-none">{remaining}</span>
        <span className="mt-3 text-sm font-semibold tabular-nums">已點 {taps} 次</span>
        <span className="text-[11px] opacity-80">{phase === "running" ? "點一下" : "按開始後再點"}</span>
      </button>

      <div className="flex gap-2">
        <button
          type="button"
          data-testid="breathing-start"
          onClick={start}
          disabled={locked}
          className="flex-1 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          開始
        </button>
        <button
          type="button"
          data-testid="breathing-reset"
          onClick={reset}
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
        >
          重來
        </button>
      </div>

      {phase === "done" && resultBpm !== null && (
        <div data-testid="breathing-result" className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-500">結果</p>
          <p className="text-2xl font-semibold tabular-nums text-slate-950">每分鐘 {resultBpm} 次</p>
          <p className="text-xs text-slate-600">
            {breathStateLabel(state)}・{durationSec} 秒・點了 {taps} 次
          </p>
          <p className="text-[11px] font-medium text-brand-800">
            已自動帶入下方「呼吸次數」欄位，可直接修改數值或點「新增紀錄」儲存。
          </p>
          {alertText && (
            <p role="status" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-950">
              {alertText}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function BreathingTrendChart({
  rows,
  unit,
  threshold,
  filter,
  onFilter,
}: {
  rows: BreathChartRow[];
  unit: string;
  threshold?: number | null;
  filter: "all" | BreathState;
  onFilter: (next: "all" | BreathState) => void;
}) {
  const filters: { id: "all" | BreathState; label: string }[] = [
    { id: "all", label: "全部" },
    { id: "asleep", label: "睡著" },
    { id: "awake_rest", label: "醒著休息" },
  ];

  return (
    <div data-testid="breathing-chart" className="space-y-3">
      <div className="flex flex-wrap gap-1.5 text-xs">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onFilter(item.id)}
            className={`rounded-lg border px-2.5 py-1 font-semibold ${
              filter === item.id
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">尚無呼吸次數紀錄。量完會出現在這裡。</p>
      ) : (
        <div className="h-52 w-full text-slate-600">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "currentColor" }} />
              <YAxis
                allowDecimals={false}
                domain={[
                  (dataMin: number) => {
                    const floor = typeof threshold === "number" ? Math.min(dataMin, threshold) : dataMin;
                    return Math.max(0, Math.floor(floor) - 2);
                  },
                  (dataMax: number) => {
                    const ceil = typeof threshold === "number" ? Math.max(dataMax, threshold) : dataMax;
                    return Math.ceil(ceil) + 2;
                  },
                ]}
                tick={{ fontSize: 11, fill: "currentColor" }}
              />
              <Tooltip
                contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
                formatter={(value, name) =>
                  typeof value === "number" ? [`${value} ${unit}`, name] : ["—", name]
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {typeof threshold === "number" && Number.isFinite(threshold) && (
                <ReferenceLine
                  y={threshold}
                  stroke="#B45309"
                  strokeDasharray="4 4"
                  label={{ value: "提醒值", fill: "#B45309", fontSize: 11 }}
                />
              )}
              {(filter === "all" || filter === "asleep") && (
                <Line
                  type="monotone"
                  dataKey="asleep"
                  name="睡著"
                  stroke="#0F766E"
                  strokeWidth={2.5}
                  connectNulls
                  dot={{ r: 4, fill: "#0F766E", strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              )}
              {(filter === "all" || filter === "awake_rest") && (
                <Line
                  type="monotone"
                  dataKey="awakeRest"
                  name="醒著休息"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  connectNulls
                  dot={{ r: 4, fill: "#1D4ED8", strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
