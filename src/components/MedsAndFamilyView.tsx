"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Bug,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  History,
  Pencil,
  Pill,
  Plus,
  Shield,
  ShieldAlert,
  Stethoscope,
  Syringe,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { Modal } from "@/components/Modal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import {
  downloadMedicationCalendarIcs,
  downloadPreventionCalendarIcs,
} from "@/lib/icsExport";
import { getLocalTime, getLocalToday, useAppStore } from "@/lib/store";
import {
  FamilyRole,
  Medication,
  PreventionKind,
  PreventionRecord,
} from "@/types/pet";

type SubView = "meds" | "prevention";

const PRESET_DOSE_TIME_SLOTS = [
  "07:00 晨間",
  "08:00 早",
  "12:00 午",
  "16:00 下午",
  "20:00 晚",
  "22:30 睡前",
];

const PREVENTION_KIND_META: Record<
  PreventionKind,
  { label: string; defaultIntervalDays: number; badgeClass: string }
> = {
  vaccine: {
    label: "預防針／核心疫苗",
    defaultIntervalDays: 365,
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  heartworm: {
    label: "心絲蟲預防",
    defaultIntervalDays: 30,
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
  flea: {
    label: "體外寄生蟲（跳蚤／壁蝨）",
    defaultIntervalDays: 30,
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
  },
  deworm: {
    label: "體內腸道寄生蟲驅蟲",
    defaultIntervalDays: 90,
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
};

function addDaysToIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function evaluateDueStatus(
  nextDue: string,
  today: string
): { label: string; pillClass: string; daysDiff: number } {
  const dueMs = new Date(`${nextDue}T00:00:00`).getTime();
  const todayMs = new Date(`${today}T00:00:00`).getTime();
  const daysDiff = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  if (daysDiff < 0) {
    return {
      label: `已逾期 ${Math.abs(daysDiff)} 天`,
      pillClass: "bg-rose-100 text-rose-900 border-rose-300",
      daysDiff,
    };
  }
  if (daysDiff <= 30) {
    return {
      label: `${daysDiff} 天後到期`,
      pillClass: "bg-amber-100 text-amber-950 border-amber-300",
      daysDiff,
    };
  }
  return {
    label: `保護有效中（剩 ${daysDiff} 天）`,
    pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    daysDiff,
  };
}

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
    prevention,
    addPrevention,
    updatePrevention,
    deletePrevention,
    auditLogs,
    recordMedDose,
    updateMedStatus,
    showToast,
  } = useAppStore();

  const [subView, setSubView] = useState<SubView>("meds");

  const [dupAlert, setDupAlert] = useState<{
    medId: string;
    medName: string;
    slotLabel: string;
    existingBy: string;
    existingAt: string;
    chosenTime?: string;
    chosenDate?: string;
  } | null>(null);

  // Per-slot owner-selectable actual dosing time & date (`medId::slot` -> { time, date })
  const [slotTimeSelection, setSlotTimeSelection] = useState<
    Record<string, { time: string; date: string }>
  >({});
  const [editingSlotTimeKeys, setEditingSlotTimeKeys] = useState<Record<string, boolean>>({});

  // Add Family Member form
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [memberRelation, setMemberRelation] = useState("");
  const [memberRole, setMemberRole] = useState<FamilyRole>("caregiver");

  // Add / Edit Medication form (with interactive Owner-selectable time points!)
  const [showMedForm, setShowMedForm] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<string[]>(["08:00 早", "20:00 晚"]);
  const [customSlotTime, setCustomSlotTime] = useState("13:30");
  const [customSlotNote, setCustomSlotNote] = useState("飯後");
  const [medForm, setMedForm] = useState({
    name: "",
    ingredient: "",
    dosage: "1 顆",
    route: "口服" as Medication["route"],
    eyeSide: "OD (右眼)" as NonNullable<Medication["eyeSide"]>,
    prescribingClinic: "",
    prescribingVet: "",
    clinicReasonNote: "",
    remainingDoses: "14",
  });

  // Parasite & Vaccine Prevention CRUD state
  const [showPrevForm, setShowPrevForm] = useState(false);
  const [editingPrevId, setEditingPrevId] = useState<string | null>(null);
  const [prevFilter, setPrevFilter] = useState<PreventionKind | "all">("all");
  const [prevForm, setPrevForm] = useState({
    kind: "vaccine" as PreventionKind,
    label: "",
    brandOrBatch: "",
    clinicName: "",
    vetName: "",
    dateGiven: getLocalToday(),
    nextDue: addDaysToIso(getLocalToday(), 365),
    note: "",
  });

  const today = getLocalToday();

  const petMeds = useMemo(
    () => (activePet ? meds.filter((m) => m.petId === activePet.id) : []),
    [meds, activePet]
  );

  const petPreventions = useMemo(() => {
    if (!activePet) return [];
    return prevention
      .filter((p) => p.petId === activePet.id)
      .filter((p) => (prevFilter === "all" ? true : p.kind === prevFilter))
      .sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  }, [prevention, activePet, prevFilter]);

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
    return <NoPetOnboarding contextTitle="用藥時間點、寄生蟲預防針與家庭共享" />;
  }

  const hasMultipleEyeDrops =
    petMeds.filter((m) => m.route === "點眼" && m.status === "active").length >= 2;

  const getSlotChosenDateTime = (medId: string, slot: string) => {
    const key = `${medId}::${slot}`;
    return slotTimeSelection[key] || { time: getLocalTime(), date: today };
  };

  const setSlotChosenTime = (medId: string, slot: string, nextTime: string) => {
    const key = `${medId}::${slot}`;
    setSlotTimeSelection((prev) => ({
      ...prev,
      [key]: { date: prev[key]?.date || today, time: nextTime },
    }));
  };

  const setSlotChosenDate = (medId: string, slot: string, nextDate: string) => {
    const key = `${medId}::${slot}`;
    setSlotTimeSelection((prev) => ({
      ...prev,
      [key]: { time: prev[key]?.time || getLocalTime(), date: nextDate },
    }));
  };

  const handleDoseClick = (medId: string, medName: string, slotLabel: string) => {
    const chosen = getSlotChosenDateTime(medId, slotLabel);
    const res = recordMedDose(
      medId,
      slotLabel,
      "given",
      false,
      chosen.time,
      chosen.date
    );
    if (res.duplicate) {
      setDupAlert({
        medId,
        medName,
        slotLabel,
        existingBy: res.existingBy || "其他家人",
        existingAt: res.existingAt || "稍早",
        chosenTime: chosen.time,
        chosenDate: chosen.date,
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

  const toggleScheduleSlot = (slot: string) => {
    setSelectedSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot].sort()
    );
  };

  const addCustomTimeSlot = () => {
    if (!customSlotTime) return;
    const label = customSlotNote.trim()
      ? `${customSlotTime} ${customSlotNote.trim()}`
      : customSlotTime;
    if (!selectedSlots.includes(label)) {
      setSelectedSlots((prev) => [...prev, label].sort());
    }
    setCustomSlotNote("");
  };

  const openAddMedForm = () => {
    setEditingMedId(null);
    setSelectedSlots(["08:00 早", "20:00 晚"]);
    setMedForm({
      name: "",
      ingredient: "",
      dosage: "1 顆",
      route: "口服",
      eyeSide: "OD (右眼)",
      prescribingClinic: activePet.primaryClinic,
      prescribingVet: "",
      clinicReasonNote: "",
      remainingDoses: "14",
    });
    setShowMedForm(true);
  };

  const openEditMedForm = (med: Medication) => {
    setEditingMedId(med.id);
    setSelectedSlots(med.slots.length ? [...med.slots] : ["08:00 早"]);
    setMedForm({
      name: med.name,
      ingredient: med.ingredient,
      dosage: med.dosage,
      route: med.route,
      eyeSide: med.eyeSide || "OD (右眼)",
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
    const slots = selectedSlots.length ? selectedSlots : ["08:00 早"];

    const payload = {
      name: medForm.name.trim(),
      ingredient: medForm.ingredient.trim() || medForm.name.trim(),
      dosage: medForm.dosage.trim() || "依處方",
      route: medForm.route,
      eyeSide: medForm.route === "點眼" ? medForm.eyeSide : undefined,
      frequencyText: `每日 ${slots.length} 次`,
      slots,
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

  // === PREVENTION (VACCINES & PARASITES) HANDLERS ===
  const openAddPrev = (defaultKind: PreventionKind = "vaccine") => {
    setEditingPrevId(null);
    const todayIso = getLocalToday();
    setPrevForm({
      kind: defaultKind,
      label:
        defaultKind === "vaccine"
          ? activePet.species === "cat"
            ? "貓三合一無佐劑核心疫苗"
            : "犬十合一核心疫苗"
          : defaultKind === "heartworm"
          ? "每月心絲蟲預防投藥"
          : defaultKind === "flea"
          ? "體外跳蚤壁蝨預防滴劑／口服錠"
          : "體內廣效腸道寄生蟲驅蟲",
      brandOrBatch: "",
      clinicName: activePet.primaryClinic,
      vetName: "",
      dateGiven: todayIso,
      nextDue: addDaysToIso(todayIso, PREVENTION_KIND_META[defaultKind].defaultIntervalDays),
      note: "",
    });
    setShowPrevForm(true);
  };

  const openEditPrev = (rec: PreventionRecord) => {
    setEditingPrevId(rec.id);
    setPrevForm({
      kind: rec.kind,
      label: rec.label,
      brandOrBatch: rec.brandOrBatch || "",
      clinicName: rec.clinicName || "",
      vetName: rec.vetName || "",
      dateGiven: rec.dateGiven,
      nextDue: rec.nextDue,
      note: rec.note || "",
    });
    setShowPrevForm(true);
  };

  const handleSavePrevention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prevForm.label.trim()) return;
    const payload = {
      kind: prevForm.kind,
      label: prevForm.label.trim(),
      brandOrBatch: prevForm.brandOrBatch.trim() || undefined,
      clinicName: prevForm.clinicName.trim() || undefined,
      vetName: prevForm.vetName.trim() || undefined,
      dateGiven: prevForm.dateGiven,
      nextDue: prevForm.nextDue,
      note: prevForm.note.trim() || undefined,
    };
    if (editingPrevId) {
      updatePrevention(editingPrevId, payload);
    } else {
      addPrevention({
        petId: activePet.id,
        ...payload,
      });
    }
    setShowPrevForm(false);
    setEditingPrevId(null);
  };

  return (
    <div className="space-y-5 animate-fade">
      {/* Sub-navigation: Medications vs Parasites & Vaccines */}
      <div className="inline-grid grid-cols-2 w-full sm:w-auto gap-1 rounded-xl bg-slate-200/70 p-1">
        <button
          onClick={() => setSubView("meds")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            subView === "meds"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Pill className="h-3.5 w-3.5" strokeWidth={1.75} />
          處方用藥 ({petMeds.length})
        </button>
        <button
          onClick={() => setSubView("prevention")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            subView === "prevention"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Shield className="h-3.5 w-3.5" strokeWidth={1.75} />
          疫苗＆驅蟲 ({prevention.filter((p) => p.petId === activePet.id).length})
        </button>
      </div>

      {/* === SUBVIEW 1: MEDICATIONS & COMPACT FAMILY BAR === */}
      {subView === "meds" && (
        <>
          {/* Compact 1-Line Family Role Switcher */}
          <section className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3 shadow-hairline space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                <Users className="h-3.5 w-3.5 text-brand-700" strokeWidth={1.75} />
                操作者
              </span>
              <div className="flex flex-wrap items-center gap-1.5 flex-1">
                {familyMembers.map((member) => {
                  const active = member.id === activeMember.id;
                  return (
                    <div
                      key={member.id}
                      onClick={() => setActiveMemberId(member.id)}
                      className={`cursor-pointer inline-flex items-center gap-1.5 rounded-full border pl-1 pr-2.5 py-1 transition ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full ${
                          active ? "bg-white/20 text-white" : `${member.avatarColor} text-white`
                        } text-[10px] font-semibold flex items-center justify-center shrink-0`}
                      >
                        {member.name.slice(0, 1)}
                      </span>
                      <span className="font-semibold text-[11px]">{member.name}</span>
                      {familyMembers.length > 1 && member.id !== "self-owner" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFamilyMember(member.id);
                          }}
                          className={`ml-0.5 ${active ? "text-white/70 hover:text-white" : "text-slate-400 hover:text-rose-600"}`}
                          title="移除成員"
                          aria-label={`移除 ${member.name}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowAddMember((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
                >
                  <UserPlus className="h-3 w-3 text-brand-700" />
                  新增家人
                </button>
              </div>
            </div>

            {showAddMember && (
              <form
                onSubmit={handleCreateMember}
                className="rounded-xl border border-brand-600/35 bg-brand-50/35 p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs animate-fade"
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
          </section>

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

          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {activePet.name} 的處方用藥
            </h3>
            <button
              onClick={openAddMedForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              新增用藥
            </button>
          </div>

          {/* Add / Edit Medication Form with Interactive Owner-Selectable Time Points */}
          {showMedForm && (
            <form
              onSubmit={handleSubmitMed}
              className="rounded-2xl bg-white border border-brand-600/40 p-5 shadow-elevated space-y-4 text-xs animate-fade"
            >
              <h4 className="text-sm font-semibold text-slate-950">
                {editingMedId ? "編輯處方與給藥時間點" : "新增處方用藥（由飼主自由選擇給藥時間點）"}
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

              {/* Owner-Selectable Dosing Schedule Time Points */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-brand-700" />
                    選擇每日給藥時間點（可複選常用時段，或用時間選擇器自訂精確幾點幾分）
                  </label>
                  <span className="text-[11px] text-brand-700 font-semibold">
                    每日 {selectedSlots.length} 次
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_DOSE_TIME_SLOTS.map((preset) => {
                    const active = selectedSlots.includes(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => toggleScheduleSlot(preset)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        {active ? <Check className="h-3 w-3" /> : "+"}
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Time Picker Adder */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="time"
                    value={customSlotTime}
                    onChange={(e) => setCustomSlotTime(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 tabular-nums font-semibold"
                  />
                  <input
                    value={customSlotNote}
                    onChange={(e) => setCustomSlotNote(e.target.value)}
                    placeholder="時段標籤（選填，如：飯後、下午茶）"
                    className="flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={addCustomTimeSlot}
                    className="rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white hover:bg-brand-800"
                  >
                    ＋ 加入自訂時間點
                  </button>
                </div>

                {selectedSlots.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70">
                    <span className="text-[11px] text-slate-500">已選給藥時間：</span>
                    {selectedSlots.map((slot) => (
                      <span
                        key={slot}
                        className="inline-flex items-center gap-1 rounded-full bg-brand-50 border border-brand-200 px-2.5 py-0.5 text-[11px] font-semibold text-brand-900 tabular-nums"
                      >
                        {slot}
                        <button
                          type="button"
                          onClick={() => toggleScheduleSlot(slot)}
                          className="text-brand-700 hover:text-rose-600"
                          title="移除此時段"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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

          {/* Medications List with Owner-Selectable Actual Dose Time */}
          {petMeds.length === 0 ? (
            <div className="rounded-2xl bg-white p-10 text-center space-y-1.5 border border-slate-200/80">
              <p className="text-sm font-semibold text-slate-800">目前尚無用藥排程</p>
              <p className="text-xs text-slate-500">
                點擊上方「新增處方用藥」輸入院所開立之藥物並自由選擇給藥時間點。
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
                            "已匯出行事曆",
                            "打開檔案即可加入提醒。"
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
                        title="編輯處方與給藥時間點"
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

                  {/* Daily Slots with Clean 1-Tap Logging & On-Demand Time Adjuster */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {med.slots.map((slot) => {
                      const slotKey = `${med.id}::${slot}`;
                      const chosen = getSlotChosenDateTime(med.id, slot);
                      const timeOpen = Boolean(editingSlotTimeKeys[slotKey]);
                      const latestDayLog = med.logs.find(
                        (l) => l.date === chosen.date && l.slotLabel === slot
                      );
                      const isGiven = latestDayLog?.status === "given";
                      const isMissed = latestDayLog?.status === "missed";
                      const isVomited = latestDayLog?.status === "vomited";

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
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 tabular-nums">
                                {slot}
                              </p>
                              {latestDayLog ? (
                                <p
                                  className={`text-[11px] mt-0.5 tabular-nums ${
                                    isGiven ? "text-emerald-800" : "text-amber-900"
                                  }`}
                                >
                                  {latestDayLog.takenBy} · <strong>{latestDayLog.takenAt}</strong>{" "}
                                  {isGiven ? "已給藥" : isMissed ? "漏給" : "吐出"}
                                </p>
                              ) : (
                                <p className="text-[11px] text-slate-400 mt-0.5">尚未登錄</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingSlotTimeKeys((prev) => ({
                                  ...prev,
                                  [slotKey]: !prev[slotKey],
                                }))
                              }
                              className="shrink-0 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500 hover:text-slate-900 transition"
                            >
                              <Clock className="h-3 w-3 text-brand-700" />
                              {timeOpen ? "完成" : "改時間"}
                            </button>
                          </div>

                          {timeOpen && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-1">
                              <input
                                type="date"
                                value={chosen.date}
                                onChange={(e) => setSlotChosenDate(med.id, slot, e.target.value)}
                                className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] tabular-nums"
                              />
                              <input
                                type="time"
                                value={chosen.time}
                                onChange={(e) => setSlotChosenTime(med.id, slot, e.target.value)}
                                className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold tabular-nums"
                              />
                            </div>
                          )}

                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={activeMember.role === "viewer"}
                              onClick={() => handleDoseClick(med.id, med.name, slot)}
                              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                                isGiven
                                  ? "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                                  : "bg-slate-900 text-white hover:bg-slate-800"
                              }`}
                            >
                              {isGiven ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                  已給藥
                                </>
                              ) : (
                                `打卡已給藥`
                              )}
                            </button>
                            <button
                              disabled={activeMember.role === "viewer"}
                              onClick={() =>
                                recordMedDose(
                                  med.id,
                                  slot,
                                  "missed",
                                  true,
                                  chosen.time,
                                  chosen.date
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-600 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-40 transition"
                            >
                              漏給
                            </button>
                            <button
                              disabled={activeMember.role === "viewer"}
                              onClick={() =>
                                recordMedDose(
                                  med.id,
                                  slot,
                                  "vomited",
                                  true,
                                  chosen.time,
                                  chosen.date
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-40 transition"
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

          {/* Collapsed Audit Log */}
          {auditLogs.length > 0 && (
            <details className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3 shadow-hairline text-xs">
              <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-slate-400" />
                家庭操作紀錄（最近 {Math.min(8, auditLogs.length)} 筆）
              </summary>
              <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto mt-2.5 pt-2 border-t border-slate-100">
                {auditLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="py-2 text-xs">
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
            </details>
          )}

          <DisclaimerBanner compact label="用藥紀錄僅供提醒與核對，調藥或停藥請洽原開立獸醫師。" />
        </>
      )}

      {/* === SUBVIEW 2: PARASITE & VACCINE PREVENTION RECORDS === */}
      {subView === "prevention" && (
        <div className="space-y-4 animate-fade">
          <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-950">
                  {activePet.name}・疫苗＆驅蟲護照
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  記錄疫苗、心絲蟲與內外驅蟲到期日，可匯出手機行事曆提醒。
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openAddPrev("vaccine")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Syringe className="h-3.5 w-3.5" />
                  新增預防針紀錄
                </button>
                <button
                  type="button"
                  onClick={() => openAddPrev("heartworm")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition"
                >
                  <Bug className="h-3.5 w-3.5" />
                  新增寄生蟲驅蟲
                </button>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all" as const, label: "全部防護紀錄" },
                { id: "vaccine" as const, label: "預防針／疫苗" },
                { id: "heartworm" as const, label: "心絲蟲預防" },
                { id: "flea" as const, label: "跳蚤／壁蝨（體外）" },
                { id: "deworm" as const, label: "腸道驅蟲（體內）" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPrevFilter(item.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition ${
                    prevFilter === item.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Add / Edit Prevention Form */}
            {showPrevForm && (
              <form
                onSubmit={handleSavePrevention}
                className="rounded-xl border border-brand-600/40 bg-brand-50/25 p-4 space-y-3 text-xs animate-fade"
              >
                <h4 className="text-sm font-semibold text-slate-950">
                  {editingPrevId ? "編輯預防針／驅蟲紀錄" : "新增預防針或寄生蟲預防紀錄"}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-slate-600 mb-1">防護類別</label>
                    <select
                      value={prevForm.kind}
                      onChange={(e) => {
                        const k = e.target.value as PreventionKind;
                        setPrevForm((prev) => ({
                          ...prev,
                          kind: k,
                          nextDue: addDaysToIso(
                            prev.dateGiven,
                            PREVENTION_KIND_META[k].defaultIntervalDays
                          ),
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 font-medium"
                    >
                      <option value="vaccine">預防針／核心疫苗</option>
                      <option value="heartworm">心絲蟲預防</option>
                      <option value="flea">體外寄生蟲（跳蚤／壁蝨）</option>
                      <option value="deworm">體內腸道驅蟲</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">疫苗／驅蟲項目名稱 *</label>
                    <input
                      required
                      value={prevForm.label}
                      onChange={(e) => setPrevForm({ ...prevForm, label: e.target.value })}
                      placeholder="例：貓三合一無佐劑疫苗、全能貓 S、犬心寶、一錠除..."
                      className="w-full rounded-lg border border-slate-200 bg-white p-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-slate-600 mb-1">廠牌／疫苗批號（選填）</label>
                    <input
                      value={prevForm.brandOrBatch}
                      onChange={(e) => setPrevForm({ ...prevForm, brandOrBatch: e.target.value })}
                      placeholder="例：Purevax Lot#A812"
                      className="w-full rounded-lg border border-slate-200 bg-white p-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">施打／投藥日期 *</label>
                    <input
                      type="date"
                      required
                      value={prevForm.dateGiven}
                      onChange={(e) => {
                        const given = e.target.value;
                        setPrevForm((prev) => ({
                          ...prev,
                          dateGiven: given,
                          nextDue: addDaysToIso(
                            given,
                            PREVENTION_KIND_META[prev.kind].defaultIntervalDays
                          ),
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">下次建議到期日 *</label>
                    <input
                      type="date"
                      required
                      value={prevForm.nextDue}
                      onChange={(e) => setPrevForm({ ...prevForm, nextDue: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    value={prevForm.clinicName}
                    onChange={(e) => setPrevForm({ ...prevForm, clinicName: e.target.value })}
                    placeholder="施打院所（居家投藥可填居家）"
                    className="rounded-lg border border-slate-200 bg-white p-2"
                  />
                  <input
                    value={prevForm.vetName}
                    onChange={(e) => setPrevForm({ ...prevForm, vetName: e.target.value })}
                    placeholder="負責獸醫師（選填）"
                    className="rounded-lg border border-slate-200 bg-white p-2"
                  />
                  <input
                    value={prevForm.note}
                    onChange={(e) => setPrevForm({ ...prevForm, note: e.target.value })}
                    placeholder="施打部位或反應備註（例：右後肢皮下、無過敏）"
                    className="rounded-lg border border-slate-200 bg-white p-2"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPrevForm(false);
                      setEditingPrevId(null);
                    }}
                    className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-white"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-brand-700 px-4 py-1.5 font-semibold text-white hover:bg-brand-800"
                  >
                    {editingPrevId ? "儲存變更" : "儲存防護紀錄"}
                  </button>
                </div>
              </form>
            )}

            {/* Prevention Cards */}
            {petPreventions.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-800">尚無此類別之預防針或寄生蟲紀錄</p>
                <p className="text-xs text-slate-500">
                  點擊上方「新增預防針紀錄」或「新增寄生蟲驅蟲」建立防護時程。
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {petPreventions.map((rec) => {
                  const meta = PREVENTION_KIND_META[rec.kind];
                  const due = evaluateDueStatus(rec.nextDue, today);
                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200/90 bg-slate-50/45 p-4 flex flex-col justify-between gap-3 text-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tabular-nums ${due.pillClass}`}
                          >
                            {due.label}
                          </span>
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-sm font-semibold text-slate-950">{rec.label}</h4>
                            {rec.sentByVet && (
                              <span className="inline-flex items-center gap-1 rounded bg-brand-700 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                <Stethoscope className="h-2.5 w-2.5" />
                                院所登錄
                              </span>
                            )}
                          </div>
                          {rec.brandOrBatch && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              廠牌／批號：{rec.brandOrBatch}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-white border border-slate-200/70 p-2.5 tabular-nums">
                          <div>
                            <span className="text-[10px] text-slate-400 block">施打／投藥日</span>
                            <span className="font-semibold text-slate-800">{rec.dateGiven}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block">下次建議到期日</span>
                            <span className="font-semibold text-brand-800">{rec.nextDue}</span>
                          </div>
                        </div>

                        {(rec.clinicName || rec.note) && (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {[
                              rec.clinicName
                                ? `${rec.clinicName}${rec.vetName ? `（${rec.vetName}）` : ""}`
                                : "",
                              rec.note || "",
                            ]
                              .filter(Boolean)
                              .join(" ・ ")}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                        <button
                          type="button"
                          onClick={() => {
                            downloadPreventionCalendarIcs(activePet, rec);
                            showToast(
                              "已匯出提醒",
                              `到期前會提醒 ${rec.label}。`
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-brand-700" />
                          加入行事曆提醒
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditPrev(rec)}
                            className="p-1.5 text-slate-400 hover:text-slate-900"
                            title="編輯"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePrevention(rec.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                            title="刪除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Duplicate Dose Prevention Modal */}
      <Modal
        open={Boolean(dupAlert)}
        onClose={() => setDupAlert(null)}
        borderClass="border-rose-200"
        headerIcon={
          <div className="h-9 w-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
            <AlertOctagon className="h-5 w-5 text-rose-600" strokeWidth={1.75} />
          </div>
        }
        eyebrow="本劑次已有家庭成員記錄完成給藥"
        title="重複給藥防呆警示"
        footer={
          dupAlert ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setDupAlert(null)}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                停止操作・先與家人確認
              </button>
              <button
                type="button"
                onClick={() => {
                  recordMedDose(
                    dupAlert.medId,
                    dupAlert.slotLabel,
                    "given",
                    true,
                    dupAlert.chosenTime,
                    dupAlert.chosenDate
                  );
                  setDupAlert(null);
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
              >
                仍要補記
              </button>
            </div>
          ) : undefined
        }
      >
        {dupAlert && (
          <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 p-3.5 text-xs text-rose-950 leading-relaxed">
            <strong>
              {dupAlert.medName}（{dupAlert.slotLabel}）
            </strong>
            已由 <strong>{dupAlert.existingBy}</strong> 於{" "}
            <strong className="tabular-nums">{dupAlert.existingAt}</strong> 登錄給藥。請先與家人核對實際狀況，切勿重複給藥。
          </div>
        )}
      </Modal>
    </div>
  );
}
