"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  BellRing,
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

  const today = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  }, []);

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
    <div className="space-y-4 animate-pop">
      <DisclaimerBanner compact label="用藥紀錄・僅依院所處方排程・不提供劑量建議" />

      {/* Family Role Switcher Demo Banner */}
      <div className="rounded-3xl bg-white p-4 shadow-soft border border-ivory-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-tealcare-600" />
            <h3 className="text-sm font-bold text-tealcare-900">
              家庭成員共享照護（防重複給藥即時示範）
            </h3>
          </div>
          <span className="text-[10px] bg-tealcare-50 text-tealcare-800 px-2 py-0.5 rounded-full font-bold">
            切換成員測試防呆
          </span>
        </div>
        <p className="text-xs text-slate-600">
          試試看先用「媽媽」勾選一劑，再切換成「爸爸」點同一劑次——系統會立刻跳出**紅色防重複給藥警示**並同步 LINE 通知！
        </p>
        <div className="grid grid-cols-3 gap-2">
          {FAMILY_MEMBERS.map((member) => {
            const active = member.id === activeMember.id;
            return (
              <button
                key={member.id}
                onClick={() => setActiveMemberId(member.id)}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  active
                    ? "border-tealcare-600 bg-tealcare-50 ring-2 ring-tealcare-200"
                    : "border-slate-200 bg-ivory-50 hover:border-tealcare-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-6 w-6 rounded-full ${member.avatarColor} text-white text-[11px] font-bold flex items-center justify-center shrink-0`}
                  >
                    {member.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{member.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {member.role === "admin"
                        ? "管理者"
                        : member.role === "caregiver"
                        ? "照顧者"
                        : "僅檢視"}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Multiple Eye Drop Spacing Reminder */}
      {hasMultipleEyeDrops && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 flex items-start gap-2">
          <Eye className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
          <span>
            <span className="font-bold">多種眼藥水一般性提醒：</span>
            同時使用多種眼藥水時，藥物之間通常需間隔數分鐘，實際點藥順序與間隔請依原開立獸醫師指示。
          </span>
        </div>
      )}

      {/* Medication Cards */}
      <div className="space-y-3">
        {petMeds.map((med) => (
          <div
            key={med.id}
            className="rounded-3xl bg-white p-5 shadow-soft border border-ivory-200 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill className="h-4 w-4 text-tealcare-600" />
                  <h4 className="text-sm font-bold text-slate-900">{med.name}</h4>
                  {med.eyeSide && (
                    <span className="rounded-lg bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                      {med.eyeSide}
                    </span>
                  )}
                  {med.vetConfirmed && (
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                      院所已核對 ✓
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  途徑：{med.route}｜劑量：{med.dosage}｜頻次：{med.frequencyText}
                </p>
                <p className="text-[11px] text-slate-500">
                  開立院所：{med.prescribingClinic}（{med.prescribingVet}）｜{med.clinicReasonNote}
                </p>
              </div>

              <select
                value={med.status}
                onChange={(e) =>
                  updateMedStatus(med.id, e.target.value as typeof med.status)
                }
                className="rounded-xl border border-slate-200 bg-ivory-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="active">目前使用中</option>
                <option value="stopped">已停用</option>
                <option value="unsure">有疑問（待回診確認）</option>
              </select>
            </div>

            {med.remainingDoses <= 5 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 font-medium">
                🔔 剩餘估算劑量不足（剩約 {med.remainingDoses} 劑），請洽詢原開立院所確認是否需續領。
              </div>
            )}

            {/* Today's Dose Checklist */}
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
                    className={`rounded-2xl border p-3.5 text-left transition flex items-center justify-between gap-2 ${
                      givenToday
                        ? "border-emerald-300 bg-emerald-50/70"
                        : "border-slate-200 bg-ivory-50 hover:border-tealcare-500"
                    } ${activeMember.role === "viewer" ? "opacity-60 cursor-not-allowed" : ""}`}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">{slot}</p>
                      {givenToday ? (
                        <p className="text-[11px] text-emerald-800 mt-0.5 font-medium">
                          已由 {givenToday.takenBy} 於 {givenToday.takenAt} 給藥
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          點擊勾選並同步通知家庭成員
                        </p>
                      )}
                    </div>
                    {givenToday ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    ) : (
                      <BellRing className="h-4 w-4 text-tealcare-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Allergy & Adverse Reactions */}
      <div className="rounded-3xl bg-white p-4 shadow-soft border border-ivory-200 space-y-1.5">
        <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
          <ShieldAlert className="h-4 w-4" />
          {activePet.name}｜過敏與不良反應登載（授權自動帶入急診交接單）
        </p>
        <p className="text-xs text-slate-700">{activePet.allergies.join("、")}</p>
      </div>

      {/* Family Audit Trail */}
      <div className="rounded-3xl bg-white p-4 shadow-soft border border-ivory-200 space-y-2.5">
        <h4 className="text-xs font-bold text-tealcare-900 flex items-center gap-1.5">
          <History className="h-4 w-4 text-tealcare-600" />
          家庭共享操作紀錄（稽核軌跡）
        </h4>
        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {auditLogs.slice(0, 8).map((log) => (
            <div key={log.id} className="rounded-xl bg-ivory-50 px-3 py-2 text-[11px] text-slate-700">
              <div className="flex justify-between text-slate-500">
                <span className="font-bold text-tealcare-900">
                  {log.actor}・{log.action}
                </span>
                <span>{log.timestamp}</span>
              </div>
              <p className="mt-0.5">{log.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Duplicate Dose Prevention Modal */}
      {dupAlert && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white p-6 shadow-2xl border-2 border-red-400 space-y-4 animate-pop">
            <div className="flex items-center gap-3 text-red-700">
              <div className="h-11 w-11 rounded-2xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertOctagon className="h-6 w-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold">⚠️ 重複給藥防呆警示！</h3>
                <p className="text-xs text-red-800">本劑次已有家庭成員完成給藥紀錄</p>
              </div>
            </div>

            <div className="rounded-2xl bg-red-50 p-3.5 text-xs text-red-950 leading-relaxed">
              <strong>{dupAlert.medName}（{dupAlert.slotLabel}）</strong>已由{" "}
              <strong>{dupAlert.existingBy}</strong> 於 <strong>{dupAlert.existingAt}</strong> 記錄完成給藥。
              請先與家人確認實際狀況，<strong>切勿重複給藥</strong>；若有疑慮請聯絡原開立獸醫師。
            </div>

            <div className="flex gap-2.5">
              <button
                onClick={() => setDupAlert(null)}
                className="flex-1 rounded-2xl bg-red-600 py-3 text-xs font-bold text-white hover:bg-red-700 transition"
              >
                停止操作，先與家人確認
              </button>
              <button
                onClick={() => {
                  recordMedDose(dupAlert.medId, dupAlert.slotLabel, true);
                  setDupAlert(null);
                }}
                className="rounded-2xl border border-slate-300 px-3.5 py-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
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
