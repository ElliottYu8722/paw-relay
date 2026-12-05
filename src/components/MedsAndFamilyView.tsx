"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  Eye,
  History,
  Pencil,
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
import { downloadMedicationCalendarIcs } from "@/lib/icsExport";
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
    updateMedication,
    deleteMedication,
    auditLogs,
    recordMedDose,
    updateMedStatus,
    showToast,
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

  // Add / Edit Medication form
  const [showMedForm, setShowMedForm] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medForm, setMedForm] = useState({
    name: "",
    ingredient: "",
    dosage: "1 顆",
    route: "口服" as Medication["route"],
    eyeSide: "OD (右眼)" as NonNullable<Medication["eyeSide"]>,
    slotsText: "08:00 早, 20:00 晚",
    prescribingClinic: "",
    prescribingVet: "",
    clinicReasonNote: "",
    remainingDoses: "14",
  });

  // Always compute live local date (fixes midnight stale date bug!)
  const today = getLocalToday();

  const petMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id) : []),
    [meds, activePet]
  );

  // Detect duplicate active ingredients (compliant flag: suggest discussing with vet)
  const duplicateIngredients = useMemo(() => {
    const activeOnly = petMeds.filter((m) => m.status === "active");
    const counts = new Map<string, number>();
    activeOnly.forEach((m) => {
      const key = m.ingredient.trim().toLowerCase();
      if (!key) return;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .filter(([, cnt]) => cnt >= 2)
      .map(([ing]) => ing);
  }, [petMeds]);

  if (!activePet) {
    return <NoPetOnboarding contextTitle="用藥紀錄與家庭防重複給藥" />;
  }

  const hasMultipleEyeDrops =
    petMeds.filter((m) => m.route === "點眼" && m.status === "active").length >= 2;

  const handleDoseClick = (medId: string, medName: string, slotLabel: string) => {
    const res = recordMedDose(medId, slotLabel, "given", false);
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

  const openAddMedForm = () => {
    setEditingMedId(null);
    setMedForm({
      name: "",
      ingredient: "",
      dosage: "1 顆",
      route: "口服",
      eyeSide: "OD (右眼)",
      slotsText: "08:00 早, 20:00 晚",
      prescribingClinic: activePet.primaryClinic,
      prescribingVet: "",
      clinicReasonNote: "",
      remainingDoses: "14",
    });
    setShowMedForm(true);
  };

  const openEditMedForm = (med: Medication) => {
    setEditingMedId(med.id);
    setMedForm({
      name: med.name,
      ingredient: med.ingredient,
      dosage: med.dosage,
      route: med.route,
      eyeSide: med.eyeSide || "OD (右眼)",
      slotsText: med.slots.join(", "),
      prescribingClinic: med.prescribingClinic,
      prescribingVet: med.prescribingVet,
      clinicReasonNote: med.clinicReasonNote,
      remainingDoses: String(med.remainingDoses),
    });
    setShowMedForm(true);
  };

  const handleSubmitMed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medForm.name.trim()) return;
    const slots = medForm.slotsText
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: medForm.name.trim(),
      ingredient: medForm.ingredient.trim() || medForm.name.trim(),
      dosage: medForm.dosage.trim() || "依處方",
      route: medForm.route,
      eyeSide: medForm.route === "點眼" ? medForm.eyeSide : undefined,
      frequencyText: `每日 ${slots.length || 1} 次`,
      slots: slots.length ? slots : ["08:00 早"],
      prescribingClinic: medForm.prescribingClinic.trim() || activePet.primaryClinic,
      prescribingVet: medForm.prescribingVet.trim() || "原開立獸醫師",
      clinicReasonNote: medForm.clinicReasonNote.trim() || "依院所處方登錄",
      remainingDoses: Number(medForm.remainingDoses) || 0,
    };

    if (editingMedId) {
      updateMedication(editingMedId, payload);
    } else {
      addMedication({
        petId: activePet.id,
        ...payload,
        status: "active",
        vetConfirmed: false,
      });
    }
    setEditingMedId(null);
    setShowMedForm(false);
  };

  return (
    <div className="space-y-5 animate-fade">
      <DisclaimerBanner compact label="用藥紀錄・僅依院所處方排程・不提供劑量或換藥建議" />

      {/* Family Role Switcher */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-700" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-slate-950">
              家庭成員共享照護（目前本機角色切換）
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

      {/* Duplicate Active Ingredient Notice */}
      {duplicateIngredients.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong className="font-semibold">建議與獸醫師討論：</strong>
            目前使用中處方偵測到相同標示成分（{duplicateIngredients.join("、")}），請於回診或用藥前與原開立獸醫師核對，切勿自行停藥。
          </span>
        </div>
      )}

      {hasMultipleEyeDrops && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 flex items-start gap-2.5 shadow-hairline">
          <Eye className="h-4 w-4 text-brand-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>
            <strong className="text-slate-900 font-semibold">多種眼藥水一般性提醒：</strong>
            同時使用多種眼藥水時，藥物之間通常需間隔數分鐘，實際點藥順序與間隔請依原開立獸醫師指示。
          </span>
        </div>
      )}

      {/* Medication Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">
          {activePet.name}・處方用藥與每日排程
        </h3>
        <button
          onClick={openAddMedForm}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <Plus className="h-3.5 w-3.5" />
          新增處方用藥
        </button>
      </div>

      {/* Add / Edit Medication Form */}
      {showMedForm && (
        <form
          onSubmit={handleSubmitMed}
          className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-3 text-xs animate-fade"
        >
          <h4 className="text-sm font-semibold text-slate-950">
            {editingMedId ? "編輯處方（既有給藥歷史將完整保留）" : "依院所處方新增用藥"}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={medForm.name}
              onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
              placeholder="藥品名稱（依藥袋登載）*"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
            <input
              value={medForm.ingredient}
              onChange={(e) => setMedForm({ ...medForm, ingredient: e.target.value })}
              placeholder="主成分（選填，用於重複成分比對）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
            <input
              value={medForm.dosage}
              onChange={(e) => setMedForm({ ...medForm, dosage: e.target.value })}
              placeholder="單次劑量（例：1 滴、半顆）"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <select
              value={medForm.route}
              onChange={(e) =>
                setMedForm({ ...medForm, route: e.target.value as Medication["route"] })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            >
              <option value="口服">口服</option>
              <option value="點眼">點眼（OD/OS/OU）</option>
              <option value="皮下注射">皮下注射</option>
              <option value="外用">外用</option>
            </select>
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
              placeholder="剩餘劑數"
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={medForm.prescribingClinic}
              onChange={(e) => setMedForm({ ...medForm, prescribingClinic: e.target.value })}
              placeholder="開立院所名稱"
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
              onClick={() => {
                setShowMedForm(false);
                setEditingMedId(null);
              }}
              className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-brand-700 px-4 py-1.5 font-semibold text-white hover:bg-brand-800"
            >
              {editingMedId ? "儲存修改" : "儲存用藥排程"}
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
                    {med.ingredient && med.ingredient !== med.name ? `・成分：${med.ingredient}` : ""}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {med.prescribingClinic}（{med.prescribingVet}）・{med.clinicReasonNote}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => {
                      downloadMedicationCalendarIcs(activePet, med);
                      showToast(
                        "已匯出手機行事曆提醒 (.ics)",
                        "點開下載的 .ics 檔案即可加入 iPhone / Android 系統每日定時鬧鐘提醒。"
                      );
                    }}
                    title="匯出至手機行事曆設定真實每日提醒"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <CalendarPlus className="h-3.5 w-3.5 text-brand-700" />
                    行事曆提醒
                  </button>
                  <select
                    value={med.status}
                    onChange={(e) => updateMedStatus(med.id, e.target.value as typeof med.status)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="active">使用中</option>
                    <option value="stopped">已停用</option>
                    <option value="unsure">待確認</option>
                  </select>
                  <button
                    onClick={() => openEditMedForm(med)}
                    title="編輯處方（保留歷史紀錄）"
                    className="p-1.5 text-slate-400 hover:text-slate-900"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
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

              {/* Daily Slots with 3-state logging (Given / Missed / Vomited) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {med.slots.map((slot) => {
                  const latestTodayLog = med.logs.find(
                    (l) => l.date === today && l.slotLabel === slot
                  );
                  const isGiven = latestTodayLog?.status === "given";
                  const isMissed = latestTodayLog?.status === "missed";
                  const isVomited = latestTodayLog?.status === "vomited";

                  return (
                    <div
                      key={slot}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                        isGiven
                          ? "border-emerald-200 bg-emerald-50/45"
                          : isMissed || isVomited
                          ? "border-amber-200 bg-amber-50/50"
                          : "border-slate-200/90 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 tabular-nums">{slot}</p>
                          {latestTodayLog ? (
                            <p
                              className={`text-[11px] mt-0.5 tabular-nums ${
                                isGiven ? "text-emerald-800" : "text-amber-900"
                              }`}
                            >
                              {latestTodayLog.takenBy} 於 {latestTodayLog.takenAt}{" "}
                              {isGiven ? "已完成給藥" : isMissed ? "標記漏給" : "記錄餵後吐出"}
                            </p>
                          ) : (
                            <p className="text-[11px] text-slate-400 mt-0.5">今日尚未記錄</p>
                          )}
                        </div>
                        {isGiven ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Bell className="h-4 w-4 text-slate-400 shrink-0" />
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          disabled={activeMember.role === "viewer"}
                          onClick={() => handleDoseClick(med.id, med.name, slot)}
                          className="flex-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition"
                        >
                          {isGiven ? "已給藥（再點測防呆）" : "勾選已給藥"}
                        </button>
                        <button
                          disabled={activeMember.role === "viewer"}
                          onClick={() => recordMedDose(med.id, slot, "missed", true)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-40 transition"
                        >
                          漏給
                        </button>
                        <button
                          disabled={activeMember.role === "viewer"}
                          onClick={() => recordMedDose(med.id, slot, "vomited", true)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-40 transition"
                        >
                          吐出
                        </button>
                      </div>
                    </div>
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
                  recordMedDose(dupAlert.medId, dupAlert.slotLabel, "given", true);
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
