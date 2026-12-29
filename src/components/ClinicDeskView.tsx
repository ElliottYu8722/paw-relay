"use client";

import React, { useState } from "react";
import { Building2, Phone, QrCode, RefreshCw, Send, X } from "lucide-react";
import { DeliveryList } from "@/components/DeliveryList";
import { Modal } from "@/components/Modal";
import { QrHandoffScanner } from "@/components/QrHandoffScanner";
import {
  createDelivery,
  fetchClinics,
  forwardDeliveryToVet,
  listClinicVets,
  listDeliveries,
  patchDelivery,
  updateClinicStatus,
} from "@/lib/cloud/client";
import { ER_DISCLAIMER, SURGE_PROMPT } from "@/lib/cloud/logic";
import { ER_STATUS_LABEL, formatRelativeTime } from "@/lib/cloud/format";
import { useCloudSession } from "@/lib/cloud/session";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import type { ClinicReply, ClinicView, ErStatus, UrgencyLevel } from "@/lib/cloud/types";
import { decodeShare, type SharePayload } from "@/lib/share";
import { useAppStore } from "@/lib/store";

const STATUS_BUTTONS: { status: ErStatus; className: string }[] = [
  { status: "available", className: "bg-emerald-600 text-white hover:bg-emerald-500" },
  { status: "busy", className: "bg-amber-600 text-white hover:bg-amber-500" },
  { status: "full", className: "bg-rose-600 text-white hover:bg-rose-500" },
  { status: "closed", className: "bg-slate-800 text-white hover:bg-slate-700" },
];

function shareLevelToUrgency(level?: SharePayload["level"]): UrgencyLevel {
  if (level === "red") return "red";
  if (level === "yellow") return "amber";
  return "green";
}

function urgencyBadgeMeta(level?: SharePayload["level"]) {
  if (level === "red") return { label: "紅燈急診", className: "bg-rose-100 text-rose-800 border-rose-200" };
  if (level === "yellow") return { label: "黃燈優先", className: "bg-amber-100 text-amber-900 border-amber-200" };
  return { label: "綠燈觀察", className: "bg-emerald-100 text-emerald-800 border-emerald-200" };
}

export function ClinicDeskView() {
  const session = useCloudSession();
  const { showToast } = useAppStore();
  const clinicId = session.clinicId || "";
  const board = useCloudPoll(Boolean(clinicId), clinicId, fetchClinics);
  const inbox = useCloudPoll(Boolean(clinicId), `clinic:${clinicId}`, () =>
    listDeliveries("clinic_er", clinicId)
  );
  const clinicVets = useCloudPoll(Boolean(clinicId), `clinic-vets:${clinicId}`, () =>
    listClinicVets(clinicId)
  );
  const [saving, setSaving] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [forwardingId, setForwardingId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // ER Handoff QR / DJ1 code receiver
  const [djInput, setDjInput] = useState("");
  const [decoded, setDecoded] = useState<SharePayload | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [registeringEr, setRegisteringEr] = useState(false);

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

  const forwardToVet = async (deliveryId: string, vetId: string): Promise<boolean> => {
    if (!vetId) return false;
    setForwardingId(deliveryId);
    setNote(null);
    try {
      const res = await forwardDeliveryToVet(deliveryId, vetId, "急診櫃台");
      await inbox.refresh();
      showToast(
        `已轉派給 ${res.vet.name}`,
        `急診交接單已送入 ${res.vet.name}（${res.vet.doctorCode}）收件匣並自動加入病患目錄。`
      );
      return true;
    } catch (err) {
      setNote(err instanceof Error ? err.message : "轉派給獸醫師失敗");
      return false;
    } finally {
      setForwardingId(null);
    }
  };

  const handleDecode = (raw: string) => {
    const parsed = decodeShare(raw);
    if (!parsed) {
      showToast("交接碼格式不符", "請貼上或掃描 DJ1. 開頭的急診交接碼。", "amber");
      return;
    }
    setDjInput(raw.trim());
    setDecoded(parsed);
    showToast("已讀取急診交接碼", `${parsed.pet?.name || "急診病患"} 的 30 秒交接摘要已展開。`);
  };

  const handleRegisterToQueue = async () => {
    if (!decoded || !clinicId) return;
    setRegisteringEr(true);
    try {
      const petName = decoded.pet?.name || "現場急診毛孩";
      const summaryParts = [
        decoded.complaint,
        decoded.otherNote ? `補充：${decoded.otherNote}` : "",
        decoded.pet?.weightKg ? `體重 ${decoded.pet.weightKg}kg` : "",
      ].filter(Boolean);
      await createDelivery({
        petId: `er-walkin-${Date.now()}`,
        petName,
        ownerName: "現場掃碼飼主",
        kind: "er_handover",
        targetType: "clinic_er",
        targetId: clinicId,
        senderRole: "owner",
        senderName: `${petName}（現場掃碼交接）`,
        urgencyLevel: shareLevelToUrgency(decoded.level),
        payload: {
          summary: summaryParts.join("｜") || "現場掃描急診交接單",
          source: "clinic_qr_scan",
          species: decoded.pet?.species === "犬" ? "dog" : "cat",
          breed: decoded.pet?.breed || "",
        },
      });
      await inbox.refresh();
      await board.refresh();
      showToast("已登錄急診收件匣", `${petName} 已加入本院急診佇列。`);
      setDecoded(null);
      setDjInput("");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "登錄急診收件匣失敗");
    } finally {
      setRegisteringEr(false);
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
    <div className="space-y-5 animate-fade pb-12">
      {/* Clean light/dark consistent Clinic Header */}
      <section className="rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            <Building2 className="h-3.5 w-3.5" />
            Clinic ER Console
          </p>
          <h2 className="text-lg font-semibold text-slate-950 mt-0.5">{clinic?.name || "診所急診端"}</h2>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
            <span>{clinic ? clinic.district : "正在讀取雲端量能"}</span>
            {clinic?.phone && (
              <a
                href={`tel:${clinic.phone.replace(/-/g, "")}`}
                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-950"
              >
                <Phone className="h-3 w-3" />
                {clinic.phone}
              </a>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void board.refresh();
            void inbox.refresh();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新整理
        </button>
      </section>

      {(board.error || note) && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {note || board.error}
        </p>
      )}

      {/* 2-Column ER Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Capacity Control */}
        <div className="lg:col-span-7 space-y-5">
          {clinic && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4 shadow-hairline">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-950">一鍵急診量能控制</h3>
                <span className="text-[11px] text-slate-500">
                  {formatRelativeTime(clinic.erStatusUpdatedAt)}・{clinic.erStatusUpdatedBy}
                </span>
              </div>

              {clinic.effectiveStatus === "stale" && (
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                  {ER_STATUS_LABEL.stale.label}
                </p>
              )}

              {clinic.surgePrompt && (
                <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-950">{SURGE_PROMPT}</p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void pushStatus(clinic, "busy")}
                    className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    切換為稍忙
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {STATUS_BUTTONS.map((item) => {
                  const selected = clinic.erStatus === item.status;
                  const meta = ER_STATUS_LABEL[item.status];
                  return (
                    <button
                      key={item.status}
                      type="button"
                      disabled={saving}
                      onClick={() => void pushStatus(clinic, item.status)}
                      className={`min-h-[4.5rem] rounded-xl px-4 py-3 text-left text-sm font-semibold shadow-hairline disabled:opacity-60 transition ${item.className} ${
                        selected ? "ring-2 ring-offset-2 ring-slate-950" : "opacity-90 hover:opacity-100"
                      }`}
                    >
                      <span className="block text-base">{meta.mark}</span>
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    ["oxygenCage", "氧氣籠", clinic.oxygenCage],
                    ["erSurgery", "急診手術", clinic.erSurgery],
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
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      on
                        ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                        : "border-slate-200 bg-slate-50 text-slate-500"
                    }`}
                  >
                    {on ? "可用" : "關閉"}・{label}
                  </button>
                ))}
              </div>

              <p className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 text-[11px] text-amber-950">
                {ER_DISCLAIMER}（超過 90 分鐘未更新將自動轉為未即時更新）
              </p>

              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-600">最近狀態異動</h4>
                <ul className="space-y-1">
                  {clinic.recentLog.slice(0, 5).map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px]"
                    >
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
            </section>
          )}
        </div>

        {/* Right Column: QR / DJ1 Handoff Receiver + ER Inbox */}
        <div className="lg:col-span-5 space-y-5">
          {/* Receive Emergency Handoff Code */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-hairline">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                <QrCode className="h-4 w-4 text-rose-600" />
                接收急診交接碼
              </h3>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <QrCode className="h-3.5 w-3.5" />
                掃描 QR
              </button>
            </div>
            <p className="text-xs text-slate-500">
              飼主現場出示急診 QR 或貼上 <code className="font-mono">DJ1.*</code> 交接碼，即可展開 30 秒交接摘要並登錄本院急診收件匣。
            </p>
            <div className="flex gap-2">
              <input
                value={djInput}
                onChange={(e) => setDjInput(e.target.value)}
                placeholder="貼上 DJ1. 開頭交接碼..."
                className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs focus:bg-white focus:border-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleDecode(djInput)}
                disabled={!djInput.trim()}
                className="shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
              >
                解讀
              </button>
            </div>

            {decoded && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                        urgencyBadgeMeta(decoded.level).className
                      }`}
                    >
                      {urgencyBadgeMeta(decoded.level).label}
                    </span>
                    <p className="font-semibold text-slate-950">
                      {decoded.pet?.name || "急診病患"}（{decoded.pet?.species || "未填"}
                      {decoded.pet?.weightKg ? `・${decoded.pet.weightKg}kg` : ""}）
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDecoded(null)}
                    aria-label="關閉交接摘要"
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {decoded.complaint && <p className="text-slate-800 leading-relaxed">{decoded.complaint}</p>}
                {decoded.otherNote && (
                  <p className="text-slate-700 bg-white/80 rounded-lg px-2.5 py-1.5">
                    補充：{decoded.otherNote}
                  </p>
                )}
                <button
                  type="button"
                  disabled={registeringEr}
                  onClick={() => void handleRegisterToQueue()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  {registeringEr ? "登錄中..." : "登錄至本院急診收件匣"}
                </button>
              </div>
            )}
          </section>

          {/* Cloud ER Inbox */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-hairline">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950">
                急診收件匣 ({(inbox.data || []).length})
              </h3>
              {inbox.error && <span className="text-[11px] text-rose-700">{inbox.error}</span>}
            </div>
            <DeliveryList
              deliveries={inbox.data || []}
              audience="clinic"
              onReply={(id, clinicReply) => void reply(id, clinicReply)}
              replyingId={replyingId}
              clinicVets={clinicVets.data || []}
              onForwardToVet={(deliveryId, vetId) => forwardToVet(deliveryId, vetId)}
              forwardingId={forwardingId}
            />
          </section>
        </div>
      </div>

      <Modal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="掃描急診交接 QR"
        eyebrow="鏡頭掃描或相簿匯入"
        headerIcon={<QrCode className="h-4 w-4 text-rose-600" />}
      >
        {scannerOpen && (
          <QrHandoffScanner
            onScan={(code) => {
              setScannerOpen(false);
              handleDecode(code);
            }}
          />
        )}
      </Modal>
    </div>
  );
}
