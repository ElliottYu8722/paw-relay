"use client";

import React from "react";
import {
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
import { evaluateMetricRangeStatus } from "@/lib/labOcr";
import type { BloodMetricValue } from "@/types/pet";

export interface BloodTrendPoint {
  date: string;
  fullDate: string;
  value: number;
  unit: string;
}

/**
 * Computes an explicit padded Y-axis domain so BOTH the IDEXX normal range band (emerald)
 * AND the abnormal high / low range bands (rose) are always clearly visible behind the curve.
 */
export function computeLabChartDomain(
  points: BloodTrendPoint[],
  refLow: number,
  refHigh: number
): [number, number] {
  const values = points.map((p) => p.value);
  const rawMin = values.length ? Math.min(...values, refLow) : refLow;
  const rawMax = values.length ? Math.max(...values, refHigh) : refHigh;
  const span = Math.max(refHigh - refLow, rawMax - rawMin, 1);
  const pad = span * 0.28;
  const yMin = Math.max(0, Number((Math.min(rawMin, refLow) - pad).toFixed(2)));
  const yMax = Number((Math.max(rawMax, refHigh) + pad).toFixed(2));
  return [yMin, yMax > yMin ? yMax : yMin + 10];
}

export function BloodRangeTrendChart({
  metricName,
  unit,
  refLow,
  refHigh,
  data,
}: {
  metricName: string;
  unit: string;
  refLow: number;
  refHigh: number;
  data: BloodTrendPoint[];
}) {
  const [yMin, yMax] = computeLabChartDomain(data, refLow, refHigh);

  return (
    <div className="rounded-xl bg-white p-4 border border-slate-200/80 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <span className="font-semibold text-slate-950">
            {metricName}（{unit}）
          </span>
          <span className="ml-2 text-[11px] font-medium text-brand-700">
            IDEXX 參考區間：{refLow} – {refHigh} {unit}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-medium text-emerald-900">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/60 border border-emerald-500" />
            正常 Range 底色
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 font-medium text-rose-900">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-300/60 border border-rose-500" />
            不正常 Range 底色（偏高／偏低）
          </span>
        </div>
      </div>

      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 18, left: -8, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" strokeOpacity={0.55} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
            <YAxis
              domain={[yMin, yMax]}
              allowDataOverflow
              tick={{ fontSize: 11, fill: "#64748B" }}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "1px solid #CBD5E1",
                fontSize: 12,
                backgroundColor: "#FFFFFF",
                color: "#0F172A",
              }}
              formatter={(val: number) => {
                const st = evaluateMetricRangeStatus(val, refLow, refHigh);
                const tag =
                  st === "high"
                    ? "（高於 IDEXX 正常區間）"
                    : st === "low"
                    ? "（低於 IDEXX 正常區間）"
                    : "（IDEXX 正常區間內）";
                return [`${val} ${unit} ${tag}`, metricName];
              }}
              labelFormatter={(label) => `採樣日期：${label}`}
            />

            {/* Abnormal High Background Band */}
            {yMax > refHigh && (
              <ReferenceArea
                y1={refHigh}
                y2={yMax}
                fill="#FDA4AF"
                fillOpacity={0.28}
                ifOverflow="extendDomain"
              />
            )}

            {/* IDEXX Normal Reference Background Band */}
            <ReferenceArea
              y1={refLow}
              y2={refHigh}
              fill="#34D399"
              fillOpacity={0.22}
              ifOverflow="extendDomain"
            />

            {/* Abnormal Low Background Band */}
            {refLow > yMin && (
              <ReferenceArea
                y1={yMin}
                y2={refLow}
                fill="#FDA4AF"
                fillOpacity={0.28}
                ifOverflow="extendDomain"
              />
            )}

            <ReferenceLine y={refHigh} stroke="#E11D48" strokeDasharray="4 4" strokeOpacity={0.55} />
            {refLow > 0 && (
              <ReferenceLine y={refLow} stroke="#059669" strokeDasharray="4 4" strokeOpacity={0.55} />
            )}

            <Line
              type="monotone"
              dataKey="value"
              stroke="#0F172A"
              strokeWidth={2.5}
              dot={(props: { cx?: number; cy?: number; payload?: BloodTrendPoint }) => {
                const { cx, cy, payload } = props;
                if (cx === undefined || cy === undefined || !payload) return <g />;
                const st = evaluateMetricRangeStatus(payload.value, refLow, refHigh);
                const fill = st === "normal" ? "#059669" : "#E11D48";
                return (
                  <circle
                    key={`${payload.fullDate}-${payload.value}`}
                    cx={cx}
                    cy={cy}
                    r={5.5}
                    fill={fill}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                );
              }}
              activeDot={{ r: 7 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * Visual IDEXX Catalyst / VetConnect 3-zone inline bar (Abnormal Low | Normal | Abnormal High)
 */
function IdexxVisualRangeBar({
  value,
  refLow,
  refHigh,
}: {
  value: number;
  refLow: number;
  refHigh: number;
}) {
  const status = evaluateMetricRangeStatus(value, refLow, refHigh);
  const span = Math.max(refHigh - refLow, 0.001);

  // Map marker position across 3 equal visual thirds: [0..25% low] [25%..75% normal] [75%..100% high]
  let percent = 50;
  if (value < refLow) {
    const ratio = refLow > 0 ? Math.max(0, value / refLow) : 0;
    percent = Math.max(5, Math.min(23, ratio * 23));
  } else if (value > refHigh) {
    const excess = Math.min(1, (value - refHigh) / Math.max(span, refHigh * 0.5 || 1));
    percent = Math.max(77, Math.min(95, 77 + excess * 18));
  } else {
    const ratio = (value - refLow) / span;
    percent = 26 + ratio * 48;
  }

  return (
    <div className="w-32 sm:w-40 space-y-1">
      <div className="relative h-3 w-full rounded-full overflow-hidden flex border border-slate-200/80">
        <div className="w-1/4 h-full bg-rose-200/85" title="低於正常區間" />
        <div className="w-2/4 h-full bg-emerald-200/90 border-x border-white/70" title="IDEXX 正常參考區間" />
        <div className="w-1/4 h-full bg-rose-200/85" title="高於正常區間" />
        <span
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full ring-2 ring-white shadow ${
            status === "normal" ? "bg-emerald-700" : "bg-rose-600"
          }`}
          style={{ left: `${percent}%` }}
        />
      </div>
      <div className="flex justify-between text-[9px] text-slate-400 tabular-nums px-0.5">
        <span>低</span>
        <span className="text-emerald-700 font-medium">
          {refLow}–{refHigh}
        </span>
        <span>高</span>
      </div>
    </div>
  );
}

export function IdexxBloodReportTable({
  metrics,
  compact = false,
}: {
  metrics: BloodMetricValue[];
  compact?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 px-1 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-emerald-900 font-medium">
          <span className="h-3 w-3 rounded bg-emerald-100 border border-emerald-300" />
          綠底：IDEXX 正常參考區間
        </span>
        <span className="inline-flex items-center gap-1.5 text-rose-900 font-medium">
          <span className="h-3 w-3 rounded bg-rose-100 border border-rose-300" />
          紅／粉底：超出 IDEXX 參考區間（偏高或偏低）
        </span>
      </div>

      {/* Mobile stacked red/green table so status badge & 3-zone range bar are always visible without horizontal clipping */}
      <div className="sm:hidden rounded-xl border border-slate-200/80 overflow-hidden divide-y divide-slate-200/70 tabular-nums">
        {metrics.map((m) => {
          const status = evaluateMetricRangeStatus(m.value, m.refLow, m.refHigh);
          const isNormal = status === "normal";
          return (
            <div
              key={`mob-${m.code}-${m.name}`}
              className={`px-3 py-2.5 space-y-1.5 box-border ${
                isNormal ? "lab-row-normal bg-emerald-50/65" : "lab-row-abnormal bg-rose-50/90"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-xs text-slate-900 leading-snug">{m.name}</div>
                  <div className="text-[10px] text-slate-500">
                    {m.code}
                    {m.category ? ` ・ ${m.category}` : ""}
                  </div>
                </div>
                {isNormal ? (
                  <span className="shrink-0 inline-flex items-center rounded-md bg-emerald-100/90 border border-emerald-300 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                    正常區間內
                  </span>
                ) : (
                  <span className="shrink-0 inline-flex items-center rounded-md bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-900">
                    {status === "high" ? "↑ 高於參考區間" : "↓ 低於參考區間"}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`text-sm font-bold leading-none ${
                    isNormal ? "text-emerald-900" : "text-rose-700"
                  }`}
                >
                  {m.value}{" "}
                  <span className="text-[11px] font-normal text-slate-500">{m.unit}</span>
                </div>
                {!compact ? (
                  <IdexxVisualRangeBar value={m.value} refLow={m.refLow} refHigh={m.refHigh} />
                ) : (
                  <span className="text-[11px] text-slate-600 font-medium">
                    參考：{m.refLow}–{m.refHigh} {m.unit}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop / tablet full 5-column table */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/90 border-b border-slate-200/80 text-[11px] text-slate-600">
            <tr>
              <th className="px-3.5 py-2.5 font-semibold">檢驗項目 (IDEXX)</th>
              <th className="px-3.5 py-2.5 font-semibold">檢驗值</th>
              <th className="px-3.5 py-2.5 font-semibold">IDEXX 參考區間</th>
              {!compact && <th className="px-3.5 py-2.5 font-semibold">區間落點圖示</th>}
              <th className="px-3.5 py-2.5 font-semibold">狀態標記</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 tabular-nums">
            {metrics.map((m) => {
              const status = evaluateMetricRangeStatus(m.value, m.refLow, m.refHigh);
              const isNormal = status === "normal";
              return (
                <tr
                  key={m.code + m.name}
                  className={
                    isNormal
                      ? "lab-row-normal bg-emerald-50/55 hover:bg-emerald-50/80 transition"
                      : "lab-row-abnormal bg-rose-50/85 hover:bg-rose-100/70 transition"
                  }
                >
                  <td className="px-3.5 py-2.5">
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {m.code}
                      {m.category ? ` ・ ${m.category}` : ""}
                    </div>
                  </td>
                  <td
                    className={`px-3.5 py-2.5 text-sm font-bold ${
                      isNormal ? "text-emerald-900" : "text-rose-700"
                    }`}
                  >
                    {m.value}{" "}
                    <span className="text-[11px] font-normal text-slate-500">{m.unit}</span>
                  </td>
                  <td className="px-3.5 py-2.5 text-slate-700 font-medium">
                    {m.refLow} – {m.refHigh} <span className="text-[10px] text-slate-500">{m.unit}</span>
                  </td>
                  {!compact && (
                    <td className="px-3.5 py-2.5">
                      <IdexxVisualRangeBar value={m.value} refLow={m.refLow} refHigh={m.refHigh} />
                    </td>
                  )}
                  <td className="px-3.5 py-2.5">
                    {isNormal ? (
                      <span className="inline-flex items-center rounded-md bg-emerald-100/90 border border-emerald-300 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                        正常區間內
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-900">
                        {status === "high" ? "↑ 高於參考區間" : "↓ 低於參考區間"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
