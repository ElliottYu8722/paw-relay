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
  Plus,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { getLocalToday, useAppStore } from "@/lib/store";
import { FamilyRole, Medication } from "@/types/pet";

export function MedsAndFamilyView() {
  const {
    activePet,
    familyMembers,
    activeMember,
    setActiveMemberId,
    addFamilyMember,
    removeFamilyMember,
    meds,
    addMedication,
    deleteMedication,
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

  // Add Family Member form
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [memberRelation, setMemberRelation] = useState("");
  const [memberRole, setMemberRole] = useState<FamilyRole>("caregiver");

  // Add Medication form
  const [showAddMed, setShowAddMed] = useState(false);
  const [medForm, setMedForm] = useState({
    name: "",
    dosage: "1 顆",
    route: "口服" as Medication["route"],
    eyeSide: "OD (右眼)" as NonNullable<Medication["eyeSide"]>,
    slotsText: "08:00 早, 20:00 晚",
    prescribingClinic: "",
    prescribingVet: "",
    clinicReasonNote: "",
    remainingDoses: "14",
  });

  const today = useMemo(() => getLocalToday(), []);

  const petMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id) : []),
    [meds, activePet]
  );

  if (!activePet) {
    return <NoPetOnboarding contextTitle="用藥紀錄與家庭防重複給藥" />;
  }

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

  const handleCreateMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) return;
    addFamilyMember(memberName, memberRelation, memberRole);
    setMemberName("");
    setMemberRelation("");
    setShowAddMember(false);
  };

  const handleCreateMed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medForm.name.trim()) return;
    const slots = medForm.slotsText
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    addMedication({
      petId: activePet.id,
      name: medForm.name.trim(),
      ingredient: medForm.name.trim(),
      dosage: medForm.dosage.trim() || "依處方",
      route: medForm.route,
      eyeSide: medForm.route === "點眼" ? medForm.eyeSide : undefined,
      frequencyText: `每日 ${slots.length || 1} 次`,
      slots: slots.length ? slots : ["08:00 早"],
      prescribingClinic: medForm.prescribingClinic.trim() || activePet.primaryClinic,
      prescribingVet: medForm.prescribingVet.trim() || "原開立獸醫師",
      clinicReasonNote: medForm.clinicReasonNote.trim() || "依院所處方登錄",
      status: "active",
      vetConfirmed: false,
      remainingDoses: Number(medForm.remainingDoses) || 14,
    });
    setMedForm({
      ...medForm,
      name: "",
      clinicReasonNote: "",
    });
    setShowAddMed(false);
  };

  return (
    <div className="space-y-5 animate-fade">
      <DisclaimerBanner compact label="用藥紀錄・僅依院所處方排程・不提供劑量建議" />

      {/* Real Editable Family Sharing Section */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-slate-950">
              家庭成員共享照護（防重複給藥同步）
            </h3>
          </div>
          <button
            onClick={() => setShowAddMember((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <UserPlus className="h-3.5 w-3.5 text-brand-700" />
            新增家庭成員
          </button>
        </div>

        {showAddMember && (
          <form
            onSubmit={handleCreateMember}
            className="rounded-xl border border-brand-600/35 bg-brand-50/35 p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs animate-fade"
          >
            <input
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="成員名稱（例：爸爸）"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
            />
            <input
              value={memberRelation}
              onChange={(e) => setMemberRelation(e.target.value)}
              placeholder="關係（例：共同照顧者）"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
            />
            <select
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as FamilyRole)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
            >
              <option value="caregiver">照顧者（可勾選給藥）</option>
              <option value="admin">管理者</option>
              <option value="viewer">僅檢視權限</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800"
            >
              加入群組
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {familyMembers.map((member) => {
            const active = member.id === activeMember.id;
            return (
              <div
                key={member.id}
                onClick={() => setActiveMemberId(member.id)}
                className={`cursor-pointer rounded-xl border p-3 text-left transition flex items-center justify-between gap-2 ${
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
                <div className="flex items-center gap-1 shrink-0">
                  {active && <Check className="h-3.5 w-3.5 text-slate-900" />}
                  {familyMembers.length > 1 && member.id !== "self-owner" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFamilyMember(member.id);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="移除成員"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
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

      {/* Medication Header + Add Button */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">
          {activePet.name}・處方用藥與每日排程
        </h3>
        <button
          onClick={() => setShowAddMed((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <Plus className="h-3.5 w-3.5" />
          新增處方用藥
        </button>
      </div>

      {/* Add Medication Drawer */}
      {showAddMed && (
        <form
          onSubmit={handleCreateMed}
          className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-3 text-xs animate-fade"
        >
          <h4 className="text-sm font-semibold text-slate-950">依院所處方新增用藥</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={medForm.name}
              onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
              placeholder="藥品名稱（依藥袋登載）*"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
            <input
              value={medForm.dosage}
              onChange={(e) => setMedForm({ ...medForm, dosage: e.target.value })}
              placeholder="單次劑量（例：1 滴、半顆）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
            <select
              value={medForm.route}
              onChange={(e) =>
                setMedForm({ ...medForm, route: e.target.value as Medication["route"] })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            >
              <option value="口服">口服</option>
              <option value="點眼">點眼（可標註眼別 OD/OS/OU）</option>
              <option value="皮下注射">皮下注射</option>
              <option value="外用">外用</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {medForm.route === "點眼" && (
              <select
                value={medForm.eyeSide}
                onChange={(e) =>
                  setMedForm({
                    ...medForm,
                    eyeSide: e.target.value as NonNullable<Medication["eyeSide"]>,
                  })
                }
                className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              >
                <option value="OD (右眼)">OD (右眼)</option>
                <option value="OS (左眼)">OS (左眼)</option>
                <option value="OU (雙眼)">OU (雙眼)</option>
              </select>
            )}
            <input
              value={medForm.slotsText}
              onChange={(e) => setMedForm({ ...medForm, slotsText: e.target.value })}
              placeholder="給藥時段（逗號分隔，如 08:00 早, 20:00 晚）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:col-span-2"
            />
            <input
              type="number"
              value={medForm.remainingDoses}
              onChange={(e) => setMedForm({ ...medForm, remainingDoses: e.target.value })}
              placeholder="剩餘總劑數"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={medForm.prescribingClinic}
              onChange={(e) => setMedForm({ ...medForm, prescribingClinic: e.target.value })}
              placeholder="開立院所名稱（選填）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
            <input
              value={medForm.clinicReasonNote}
              onChange={(e) => setMedForm({ ...medForm, clinicReasonNote: e.target.value })}
              placeholder="院所備註（選填）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddMed(false)}
              className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-brand-700 px-4 py-1.5 font-semibold text-white hover:bg-brand-800"
            >
              儲存用藥排程
            </button>
          </div>
        </form>
      )}

      {/* Medications List */}
      {petMeds.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center space-y-1.5 border border-slate-200/80">
          <p className="text-sm font-semibold text-slate-800">目前尚無用藥排程</p>
          <p className="text-xs text-slate-500">
            點擊上方「新增處方用藥」輸入院所開立之藥物與每日給藥時段。
          </p>
        </div>
      ) : (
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

                <div className="flex items-center gap-2">
                  <select
                    value={med.status}
                    onChange={(e) => updateMedStatus(med.id, e.target.value as typeof med.status)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="active">目前使用中</option>
                    <option value="stopped">已停用</option>
                    <option value="unsure">待回診確認</option>
                  </select>
                  <button
                    onClick={() => deleteMedication(med.id)}
                    title="刪除此用藥"
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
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
                            點擊登錄並通知家庭成員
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
      )}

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
      {auditLogs.length > 0 && (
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
      )}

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
