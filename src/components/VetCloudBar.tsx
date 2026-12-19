"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { DeliveryList } from "@/components/DeliveryList";
import { listDeliveries, listPatients } from "@/lib/cloud/client";
import { useCloudSession } from "@/lib/cloud/session";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import { useAppStore } from "@/lib/store";

export function VetCloudBar() {
  const session = useCloudSession();
  const { setActivePetId, pets } = useAppStore();
  const vetId = session.vet?.vetId || "";
  const patients = useCloudPoll(Boolean(vetId), vetId, () => listPatients(vetId));
  const inbox = useCloudPoll(Boolean(vetId), `vet:${vetId}`, () => listDeliveries("vet", vetId));

  if (!session.vet) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        請從登入閘門選擇個人獸醫師代碼。個人收件匣只顯示這位醫師的訊息。
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-hairline space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">個人獸醫師</p>
          <h3 className="text-base font-semibold text-slate-950">
            {session.vet.vetName}
            <span className="ml-2 font-mono text-sm text-brand-800">{session.vet.doctorCode}</span>
          </h3>
          <p className="text-xs text-slate-500">{session.vet.clinicName}・只顯示這位醫師自己的病患</p>
        </div>
        <button
          type="button"
          onClick={() => {
            void patients.refresh();
            void inbox.refresh();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新整理
        </button>
      </div>
      {(patients.error || inbox.error) && (
        <p className="text-xs text-rose-700">{patients.error || inbox.error}</p>
      )}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-700">我的病患</p>
        <div className="flex flex-wrap gap-2">
          {(patients.data || []).map((patient) => {
            const local = pets.some((pet) => pet.id === patient.petId);
            return (
              <button
                key={patient.id}
                type="button"
                disabled={!local}
                onClick={() => setActivePetId(patient.petId)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs disabled:opacity-70"
              >
                <span className="block font-semibold text-slate-950">{patient.petName}</span>
                <span className="block text-[11px] text-slate-500">
                  {patient.caseNo} ・ {patient.ownerName}
                  {local ? "" : " ・ 雲端名單"}
                </span>
              </button>
            );
          })}
          {patients.data && patients.data.length === 0 && (
            <p className="text-xs text-slate-500">這位醫師還沒有綁定病患。</p>
          )}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-700">個人收件匣</p>
        <DeliveryList deliveries={inbox.data || []} audience="vet" />
      </div>
    </section>
  );
}
