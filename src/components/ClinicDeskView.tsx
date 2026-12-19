"use client";

import React, { useState } from "react";
import { Phone, RefreshCw } from "lucide-react";
import { DeliveryList } from "@/components/DeliveryList";
import { fetchClinics, listDeliveries, patchDelivery, updateClinicStatus } from "@/lib/cloud/client";
import { ER_DISCLAIMER, SURGE_PROMPT } from "@/lib/cloud/logic";
import { ER_STATUS_LABEL, formatRelativeTime } from "@/lib/cloud/format";
import { useCloudSession } from "@/lib/cloud/session";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import type { ClinicReply, ClinicView, ErStatus } from "@/lib/cloud/types";

const STATUS_BUTTONS: { status: ErStatus; className: string }[] = [
  { status: "available", className: "bg-emerald-600 text-white hover:bg-emerald-500" },
  { status: "busy", className: "bg-amber-600 text-white hover:bg-amber-500" },
  { status: "full", className: "bg-rose-600 text-white hover:bg-rose-500" },
  { status: "closed", className: "bg-zinc-900 text-white hover:bg-zinc-800" },
];

export function ClinicDeskView() {
  const session = useCloudSession();
  const clinicId = session.clinicId || "";
  const board = useCloudPoll(Boolean(clinicId), clinicId, fetchClinics);
  const inbox = useCloudPoll(Boolean(clinicId), `clinic:${clinicId}`, () => listDeliveries("clinic_er", clinicId));
  const [saving, setSaving] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const clinic = board.data?.clinics.find((row) => row.id === clinicId) || null;

  const pushStatus = async (
    next: ClinicView,
    status: ErStatus,
    overrides?: Partial<Pick<ClinicView, "oxygenCage" | "erSurgery" | "icuWard">>,
    updatedBy = "急診櫃台"
  ) => {
    setSaving(true);
    setNote(null);
    try {
      await updateClinicStatus(next.id, {
        status,
        oxygenCage: overrides?.oxygenCage ?? next.oxygenCage,
        erSurgery: overrides?.erSurgery ?? next.erSurgery,
        icuWard: overrides?.icuWard ?? next.icuWard,
        updatedBy,
      });
      await board.refresh();
      await inbox.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "雲端暫時連不上");
    } finally {
      setSaving(false);
    }
  };

  const reply = async (id: string, clinicReply: ClinicReply) => {
    setReplyingId(id);
    setNote(null);
    try {
      await patchDelivery(id, { clinicReply });
      await inbox.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "回覆沒有送出");
    } finally {
      setReplyingId(null);
    }
  };

  if (!clinicId) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        請先從登入閘門選擇診所急診端。
      </section>
    );
  }

  return (
    <div className="space-y-5 animate-fade pb-16">
      <section className="rounded-2xl bg-zinc-950 text-white p-5 sm:p-6 space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Clinic ER Desk</p>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{clinic?.name || "診所急診端"}</h2>
            <p className="text-xs text-zinc-300 mt-1">
              {clinic ? `${clinic.district} ・ ${clinic.phone}` : "正在讀取雲端量能"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void board.refresh();
              void inbox.refresh();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重新整理
          </button>
        </div>
      </section>

      {(board.error || note) && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{note || board.error}</p>
      )}

      {clinic && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 shadow-hairline">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-950">一鍵急診量能</h3>
            <span className="text-[11px] text-slate-500">
              {formatRelativeTime(clinic.erStatusUpdatedAt)}由 {clinic.erStatusUpdatedBy} 更新
            </span>
          </div>
          {clinic.effectiveStatus === "stale" && (
            <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
              {ER_STATUS_LABEL.stale.label}
            </p>
          )}
          {clinic.surgePrompt && (
            <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 space-y-2">
              <p className="text-sm font-semibold text-amber-950">{SURGE_PROMPT}</p>
              <button
                type="button"
                disabled={saving}
                onClick={() => void pushStatus(clinic, "busy")}
                className="rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white"
              >
                切換為稍忙
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STATUS_BUTTONS.map((item) => {
              const selected = clinic.erStatus === item.status;
              const meta = ER_STATUS_LABEL[item.status];
              return (
                <button
                  key={item.status}
                  type="button"
                  disabled={saving}
                  onClick={() => void pushStatus(clinic, item.status)}
                  className={`min-h-20 rounded-2xl px-4 py-4 text-left text-sm font-semibold shadow-hairline disabled:opacity-60 ${item.className} ${
                    selected ? "ring-4 ring-offset-2 ring-slate-950" : ""
                  }`}
                >
                  <span className="block text-lg">{meta.mark}</span>
                  {meta.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">再點一次目前狀態會更新時間，避免超過 90 分鐘後變成未即時更新。</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                ["oxygenCage", "氧氣籠可用", clinic.oxygenCage],
                ["erSurgery", "急診手術可接", clinic.erSurgery],
                ["icuWard", "住院／ICU", clinic.icuWard],
              ] as const
            ).map(([key, label, on]) => (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                disabled={saving}
                onClick={() =>
                  void pushStatus(
                    clinic,
                    clinic.erStatus,
                    { [key]: !on },
                    `急診櫃台・${label}${on ? "關閉" : "開啟"}`
                  )
                }
                className={`rounded-xl border px-3 py-3 text-xs font-semibold ${
                  on ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                {on ? "開" : "關"}・{label}
              </button>
            ))}
          </div>
          <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-medium text-amber-950">
            {ER_DISCLAIMER}
          </p>
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-700">最近狀態紀錄</h4>
            <ul className="space-y-1.5">
              {clinic.recentLog.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px]">
                  <span className="font-semibold text-slate-900">
                    {ER_STATUS_LABEL[row.status].mark} {ER_STATUS_LABEL[row.status].label}
                  </span>
                  <span className="text-slate-500">
                    {row.updatedBy} ・ {formatRelativeTime(row.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <a href={`tel:${clinic.phone.replace(/-/g, "")}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Phone className="h-3.5 w-3.5" />
            {clinic.phone}
          </a>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 shadow-hairline">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950">急診收件匣</h3>
          {inbox.error && <span className="text-[11px] text-rose-700">{inbox.error}</span>}
        </div>
        <DeliveryList
          deliveries={inbox.data || []}
          audience="clinic"
          onReply={(id, clinicReply) => void reply(id, clinicReply)}
          replyingId={replyingId}
        />
      </section>
    </div>
  );
}
