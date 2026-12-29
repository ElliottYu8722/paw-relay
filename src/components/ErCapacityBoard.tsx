"use client";

import React, { useEffect, useMemo, useState } from "react";
import { MapPin, Phone, RefreshCw, Send } from "lucide-react";
import { createDelivery, fetchClinics, listDeliveries, patchDelivery } from "@/lib/cloud/client";
import { ER_DISCLAIMER } from "@/lib/cloud/logic";
import { CLINIC_REPLY_LABEL, ER_STATUS_LABEL, formatRelativeTime } from "@/lib/cloud/format";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import { generatePetFriendCode } from "@/lib/petUtils";
import { useAppStore } from "@/lib/store";
import type { SoapHandover } from "@/types/pet";

const RESOURCE_BADGES = [
  { key: "oxygenCage" as const, label: "氧氣籠" },
  { key: "erSurgery" as const, label: "急診手術" },
  { key: "icuWard" as const, label: "住院ICU" },
];

export function ErCapacityBoard({
  handover,
  summarizingAi = false,
}: {
  handover: SoapHandover | null;
  summarizingAi?: boolean;
}) {
  const { activePet, activeMember, friendConnections, showToast } = useAppStore();
  const board = useCloudPoll(true, "clinics", fetchClinics);
  const [targetMode, setTargetMode] = useState<"clinic_er" | "vet" | null>(null);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [vetId, setVetId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const [sentTarget, setSentTarget] = useState<{ type: "clinic_er" | "vet"; id: string } | null>(null);

  useEffect(() => {
    setSentId(null);
    setSentTarget(null);
    setVetId(null);
  }, [handover?.id, activePet?.id]);
  const sentInbox = useCloudPoll(Boolean(sentTarget), sentTarget ? `${sentTarget.type}:${sentTarget.id}` : "none", () =>
    sentTarget ? listDeliveries(sentTarget.type, sentTarget.id) : Promise.resolve([])
  );
  const sent = useMemo(
    () => (sentId ? (sentInbox.data || []).find((row) => row.id === sentId) || null : null),
    [sentId, sentInbox.data]
  );

  const linkedVets = useMemo(
    () =>
      activePet
        ? friendConnections.filter((row) => row.petId === activePet.id && row.vetId && row.doctorCode)
        : [],
    [friendConnections, activePet]
  );

  const send = async () => {
    if (!activePet || !handover || !targetMode) return;
    const targetId = targetMode === "clinic_er" ? clinicId : vetId;
    if (!targetId) {
      showToast("請先選擇收件對象", targetMode === "clinic_er" ? "選一間急診院所。" : "選一位主治醫師。", "amber");
      return;
    }
    setSending(true);
    try {
      const handoverSummary = handover.aiStructuredSummary
        ? `${handover.actionTitle}\n${handover.aiStructuredSummary}`
        : `${handover.actionTitle}。${handover.chiefComplaintTimeline}`;
      const delivery = await createDelivery({
        petId: activePet.id,
        petName: activePet.name,
        ownerName: activeMember?.name || "飼主",
        kind: "er_handover",
        targetType: targetMode,
        targetId,
        senderRole: "owner",
        senderName: activeMember?.name || "飼主",
        urgencyLevel: handover.level,
        payload: {
          summary: handoverSummary,
          actionTitle: handover.actionTitle,
          chiefComplaint: handover.chiefComplaintTimeline,
          aiStructuredSummary: handover.aiStructuredSummary,
          aiSummarySource: handover.aiSummarySource,
          keyObservations: handover.keyObservations.slice(0, 10),
          species: activePet.species,
          breed: activePet.breed || "",
          friendCode: activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name),
        },
      });
      setSentId(delivery.id);
      setSentTarget({ type: targetMode, id: targetId });
      showToast("急診交接已送出", targetMode === "clinic_er" ? "院方急診收件匣已收到。" : "已送到主治醫師的個人收件匣。");
    } catch (err) {
      showToast("雲端暫時連不上", err instanceof Error ? err.message : "請再試一次。", "amber");
    } finally {
      setSending(false);
    }
  };

  const markEnRoute = async (minutes: number) => {
    if (!sentId) return;
    try {
      await patchDelivery(sentId, { etaMinutes: minutes });
      await sentInbox.refresh();
      showToast("已告訴院方你在路上", `約 ${minutes} 分鐘抵達。`);
    } catch (err) {
      showToast("出發狀態沒有送出", err instanceof Error ? err.message : "請再試一次。", "amber");
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
          <MapPin className="h-4 w-4 text-brand-700" />
          急診量能（雲端即時）
        </h3>
        <button
          type="button"
          onClick={() => void board.refresh()}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新整理
        </button>
      </div>
      <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-medium text-amber-950">
        {board.data?.disclaimer || ER_DISCLAIMER}
      </p>
      {board.error && <p className="text-xs text-rose-700">{board.error}</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(board.data?.clinics || []).map((clinic) => {
          const meta = ER_STATUS_LABEL[clinic.effectiveStatus];
          const selected = clinicId === clinic.id;
          return (
            <article
              key={clinic.id}
              className={`rounded-xl border p-4 space-y-2 ${selected ? "border-slate-950 ring-2 ring-slate-950" : "border-slate-200 bg-slate-50/50"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-950">{clinic.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {clinic.district} ・ {formatRelativeTime(clinic.erStatusUpdatedAt)}更新
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-white border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-900">
                  {meta.mark} {meta.label}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {RESOURCE_BADGES.filter((item) => clinic[item.key]).map((item) => (
                  <span key={item.key} className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                    {item.label}
                  </span>
                ))}
              </div>
              <a
                href={`tel:${clinic.phone.replace(/-/g, "")}`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700"
              >
                <Phone className="h-3.5 w-3.5" />
                {clinic.phone}
              </a>
              {handover && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetMode("clinic_er");
                    setClinicId(clinic.id);
                  }}
                  className="w-full rounded-lg bg-slate-950 px-3 py-2 text-[11px] font-semibold text-white"
                >
                  {selected ? "已選這間院所" : "傳給這間院方急診"}
                </button>
              )}
            </article>
          );
        })}
      </div>

      <a
        href="https://www.google.com/maps/search/24小時+動物醫院+急診/"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700"
      >
        <MapPin className="h-3.5 w-3.5" />
        開啟 Google 地圖搜尋 24 小時動物急診
      </a>

      {handover && activePet && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <p className="text-sm font-semibold text-slate-950">送出這份急診交接</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTargetMode("clinic_er")}
              className={`rounded-xl px-3 py-3 text-xs font-semibold ${
                targetMode === "clinic_er" ? "bg-slate-950 text-white" : "bg-white border border-slate-200 text-slate-800"
              }`}
            >
              傳給院方急診
            </button>
            <button
              type="button"
              onClick={() => setTargetMode("vet")}
              className={`rounded-xl px-3 py-3 text-xs font-semibold ${
                targetMode === "vet" ? "bg-brand-700 text-white" : "bg-white border border-slate-200 text-slate-800"
              }`}
            >
              傳給我的主治醫師
            </button>
          </div>
          {targetMode === "vet" && (
            <div className="space-y-2">
              {linkedVets.length === 0 ? (
                <p className="text-xs text-slate-600">請先到醫病好友輸入獸醫師代碼（例如 DR-7K3P）。</p>
              ) : (
                linkedVets.map((vet) => (
                  <button
                    key={vet.id}
                    type="button"
                    onClick={() => setVetId(vet.vetId || null)}
                    className={`w-full rounded-xl border px-3 py-2 text-left text-xs ${
                      vetId === vet.vetId ? "border-brand-700 bg-brand-50" : "border-slate-200 bg-white"
                    }`}
                  >
                    <span className="font-semibold text-slate-950">{vet.vetName}</span>
                    <span className="block font-mono text-[11px] text-brand-800">{vet.doctorCode}</span>
                    <span className="block text-[11px] text-slate-500">{vet.clinicName}</span>
                  </button>
                ))
              )}
            </div>
          )}
          <button
            type="button"
            disabled={
              sending ||
              summarizingAi ||
              !targetMode ||
              (targetMode === "clinic_er" && !clinicId) ||
              (targetMode === "vet" && !vetId)
            }
            onClick={() => void send()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-3 text-xs font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="h-3.5 w-3.5" />
            {sending
              ? "送出中"
              : summarizingAi
              ? "等待 AI 交接摘要..."
              : "送出急診交接"}
          </button>
          {sent && sent.targetType === "clinic_er" && (
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-900">交接已送到院方</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void markEnRoute(15)} className="rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-semibold text-white">
                  我正在前往（15 分鐘抵達）
                </button>
                <button type="button" onClick={() => void markEnRoute(30)} className="rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-semibold text-white">
                  我正在前往（30 分鐘抵達）
                </button>
              </div>
              {typeof sent.etaMinutes === "number" && (
                <p className="text-[11px] font-semibold text-sky-900">出發中：約 {sent.etaMinutes} 分鐘抵達</p>
              )}
              <p className="text-xs text-slate-700">
                {sent.clinicReply
                  ? `院方回覆：${CLINIC_REPLY_LABEL[sent.clinicReply]}`
                  : "等待院方一鍵回覆。這頁會自動更新。"}
              </p>
              {(() => {
                const p = sent.payload as
                  | { forwardedToVetName?: string; forwardedToDoctorCode?: string }
                  | undefined;
                if (!p?.forwardedToVetName) return null;
                return (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900">
                    院方已轉派給 {p.forwardedToVetName}
                    {p.forwardedToDoctorCode ? `（${p.forwardedToDoctorCode}）` : ""}接手查看，不需重複傳送。
                  </p>
                );
              })()}
            </div>
          )}
          {sent && sent.targetType === "vet" && (
            <p className="text-xs font-semibold text-emerald-800">已送到主治醫師的個人收件匣。</p>
          )}
        </div>
      )}
    </section>
  );
}
