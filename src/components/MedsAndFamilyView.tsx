"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  Bell,
  Check,
  CheckCircle2,
  Eye,
  History,
  Pill,
  ShieldAlert,
  Users,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { FAMILY_MEMBERS } from "@/data/demoData";
import { useAppStore } from "@/lib/store";

export function MedsAndFamilyView() {
  const {
    activePet,
    activeMember,
    setActiveMemberId,
    meds,
    auditLogs,
    recordMedDose,
    updateMedStatus,
  } = useAppStore();

  const [dupAlert, setDupAlert] = useState<{
    medId: string;
    medName: string;
    slotLabel: string;
    existingBy: string;
    existingAt: string;
  } | null>(null);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const petMeds = useMemo(
    () => meds.filter((m) => m.petId === activePet.id),
    [meds, activePet.id]
  );

  const hasMultipleEyeDrops =
    petMeds.filter((m) => m.route === "點眼" && m.status === "active").length >= 2;

  const handleDoseClick = (medId: string, medName: string, slotLabel: string) => {
    const res = recordMedDose(medId, slotLabel, false);
    if (res.duplicate) {
      setDupAlert({
        medId,
        medName,
        slotLabel,
        existingBy: res.existingBy || "其他家人",
        existingAt: res.existingAt || "稍早",
      });
    }
  };

  return (
    <div className="space-y-5 animate-fade">
      <DisclaimerBanner compact label="用藥紀錄・僅依院所處方排程・不提供劑量建議" />

      {/* Family Role Switcher */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-slate-950">
              家庭成員共享照護（防重複給藥同步）
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            切換操作者即可測試跨成員防呆警示
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {FAMILY_MEMBERS.map((member) => {
            const active = member.id === activeMember.id;
            return (
              <button
                key={member.id}
                onClick={() => setActiveMemberId(member.id)}
                className={`rounded-xl border p-3 text-left transition flex items-center justify-between gap-2 ${
                  active
                    ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                    : "border-slate-200/80 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-7 w-7 rounded-full ${member.avatarColor} text-white text-xs font-semibold flex items-center justify-center shrink-0`}
                  >
                    {member.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{member.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {member.role === "admin"
                        ? "管理者"
                        : member.role === "caregiver"
                        ? "照顧者"
                        : "僅檢視權限"}
                    </p>
                  </div>
                </div>
                {active && <Check className="h-3.5 w-3.5 text-slate-900 shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {hasMultipleEyeDrops && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5 shadow-hairline">
          <Eye className="h-4 w-4 text-brand-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>
            <strong className="text-slate-900 font-semibold">多種眼藥水一般性提醒：</strong>
            同時使用多種眼藥水時，藥物之間通常需間隔數分鐘，實際點藥順序與間隔請依原開立獸醫師指示。
          </span>
        </div>
      )}

      {/* Medications List */}
      <div className="space-y-3.5">
        {petMeds.map((med) => (
          <section
            key={med.id}
            className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
                  <h4 className="text-sm font-semibold text-slate-950">{med.name}</h4>
                  {med.eyeSide && (
                    <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                      {med.eyeSide}
                    </span>
                  )}
                  {med.vetConfirmed && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <Check className="h-3 w-3" /> 院所已核對
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {med.route}・{med.dosage}・{med.frequencyText}
                </p>
                <p className="text-[11px] text-slate-400">
                  {med.prescribingClinic}（{med.prescribingVet}）・{med.clinicReasonNote}
                </p>
              </div>

              <select
                value={med.status}
                onChange={(e) => updateMedStatus(med.id, e.target.value as typeof med.status)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="active">目前使用中</option>
                <option value="stopped">已停用</option>
                <option value="unsure">待回診確認</option>
              </select>
            </div>

            {med.remainingDoses <= 5 && (
              <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 px-3.5 py-2 text-xs text-amber-900">
                剩餘估算劑量不足（約剩 <span className="font-semibold tabular-nums">{med.remainingDoses}</span> 劑），請洽詢原開立院所確認。
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {med.slots.map((slot) => {
                const givenToday = med.logs.find(
                  (l) => l.date === today && l.slotLabel === slot && l.status === "given"
                );
                return (
                  <button
                    key={slot}
                    disabled={activeMember.role === "viewer"}
                    onClick={() => handleDoseClick(med.id, med.name, slot)}
                    className={`rounded-xl border p-3.5 text-left transition flex items-center justify-between gap-2 ${
                      givenToday
                        ? "border-emerald-200 bg-emerald-50/50"
                        : "border-slate-200/90 bg-slate-50/50 hover:border-slate-400 hover:bg-white"
                    } ${activeMember.role === "viewer" ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 tabular-nums">{slot}</p>
                      {givenToday ? (
                        <p className="text-[11px] text-emerald-800 mt-0.5 tabular-nums">
                          {givenToday.takenBy} 已於 {givenToday.takenAt} 給藥
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          點擊登錄並通知其他家庭成員
                        </p>
                      )}
                    </div>
                    {givenToday ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" strokeWidth={2} />
                    ) : (
                      <Bell className="h-4 w-4 text-slate-400 shrink-0" strokeWidth={1.75} />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Allergy Strip */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-hairline flex items-start gap-2.5 text-xs">
        <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
        <div>
          <p className="font-semibold text-slate-900">
            {activePet.name}・過敏與不良反應登載（授權帶入急診交接單）
          </p>
          <p className="text-slate-600 mt-0.5">{activePet.allergies.join("、")}</p>
        </div>
      </section>

      {/* Audit Log */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <History className="h-3.5 w-3.5" />
          家庭共享操作軌跡
        </h4>
        <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
          {auditLogs.slice(0, 8).map((log) => (
            <div key={log.id} className="py-2.5 text-xs">
              <div className="flex justify-between text-slate-500">
                <span className="font-semibold text-slate-900">
                  {log.actor}・{log.action}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">{log.timestamp}</span>
              </div>
              <p className="text-slate-600 mt-0.5">{log.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Duplicate Dose Prevention Modal */}
      {dupAlert && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white p-6 shadow-2xl border border-rose-200 space-y-4 animate-fade">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="h-10 w-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                <AlertOctagon className="h-5 w-5 text-rose-600" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-950">重複給藥防呆警示</h3>
                <p className="text-xs text-rose-700">本劑次已有家庭成員記錄完成給藥</p>
              </div>
            </div>

            <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 p-3.5 text-xs text-rose-950 leading-relaxed">
              <strong>{dupAlert.medName}（{dupAlert.slotLabel}）</strong>已由{" "}
              <strong>{dupAlert.existingBy}</strong> 於 <strong className="tabular-nums">{dupAlert.existingAt}</strong> 登錄給藥。請先與家人核對實際狀況，切勿重複給藥。
            </div>

            <div className="flex gap-2.5">
              <button
                onClick={() => setDupAlert(null)}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                停止操作・先與家人確認
              </button>
              <button
                onClick={() => {
                  recordMedDose(dupAlert.medId, dupAlert.slotLabel, true);
                  setDupAlert(null);
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                仍要補記
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
