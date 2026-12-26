"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Handshake,
  Link2,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { MedicalChatView } from "@/components/MedicalChatView";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { QrMark } from "@/components/QrMark";
import { createLink, listDeliveries, lookupVet } from "@/lib/cloud/client";
import { DEMO_VET_LOGINS } from "@/lib/cloud/seed";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import type { Delivery, VetLookup } from "@/lib/cloud/types";
import { DEMO_POSTS } from "@/lib/community/demoBoard";
import {
  BOARD_REMINDERS,
  matchingRedRules,
  URGENT_HINT,
} from "@/lib/community/etiquette";
import { generatePetFriendCode } from "@/lib/petUtils";
import { useAppStore } from "@/lib/store";
import type { FriendConnection } from "@/types/pet";

interface LocalBoardPost {
  id: string;
  sample?: boolean;
  label?: string;
  title: string;
  body: string;
  category: string;
  species: string;
  nickname: string;
  createdAt: string;
  replies: { id: string; body: string; nickname: string; createdAt: string }[];
}

const BOARD_STORAGE_KEY = "paw_relay_local_board_v1";

export function ConnectAndChatView() {
  const {
    activePet,
    activeMember,
    setOwnerTab,
    friendConnections,
    addFriendConnection,
    removeFriendConnection,
    updateFriendPermissions,
    importVetSyncCode,
    readCloudDeliveryIds,
    markCloudDeliveriesRead,
    showToast,
  } = useAppStore();

  const [subTab, setSubTab] = useState<"friends" | "board">("friends");
  const [copiedFriendCode, setCopiedFriendCode] = useState(false);
  const [showPetQr, setShowPetQr] = useState(false);
  const [showAddDoctor, setShowAddDoctor] = useState(false);
  const [expandedDoctorIds, setExpandedDoctorIds] = useState<Record<string, boolean>>({});
  const autoConnectedKeysRef = useRef<Set<string>>(new Set());

  const [doctorCodeInput, setDoctorCodeInput] = useState("");
  const [lookup, setLookup] = useState<VetLookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);

  // Portable Vet -> Owner Sync Code (PAWSYNC1.*) receiver
  const [syncCodeInput, setSyncCodeInput] = useState("");

  // Community Etiquette Board state
  const [posts, setPosts] = useState<LocalBoardPost[]>(() => {
    if (typeof localStorage === "undefined") return DEMO_POSTS;
    try {
      const saved = localStorage.getItem(BOARD_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as LocalBoardPost[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEMO_POSTS;
  });
  const [newPostTitle, setNewPostTitle] = useState("");
  const [newPostBody, setNewPostBody] = useState("");
  const [newPostCat, setNewPostCat] = useState("照護經驗");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const petConnections = useMemo(
    () =>
      activePet
        ? friendConnections.filter((fc) => fc.petId === activePet.id)
        : [],
    [friendConnections, activePet]
  );

  const inbox = useCloudPoll(Boolean(activePet) && subTab === "friends", activePet?.id || "none", () =>
    listDeliveries("owner", activePet?.id || "")
  );

  // Auto-connect any vet who has already sent a message/report to this pet so the owner never has to add them again
  useEffect(() => {
    if (!activePet || !inbox.data || inbox.data.length === 0) return;
    const currentPetFriendCode =
      activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name);

    for (const del of inbox.data) {
      if (del.petId !== activePet.id || del.senderRole !== "vet") continue;
      const payload = (del.payload && typeof del.payload === "object" ? del.payload : {}) as {
        vetId?: string;
        vetName?: string;
        clinicName?: string;
      };
      const senderName = (payload.vetName || del.senderName || "").trim();
      const matchedDemo = DEMO_VET_LOGINS.find(
        (v) =>
          (payload.vetId && v.vetId === payload.vetId) ||
          (senderName && (v.vetName === senderName || senderName.includes(v.vetName)))
      );
      const resolvedVetId = payload.vetId || matchedDemo?.vetId || `vet-auto-${senderName || del.id}`;
      const resolvedVetName = matchedDemo?.vetName || senderName || "主治獸醫師";
      const resolvedClinicName = payload.clinicName || matchedDemo?.clinicName || "連線動物醫院";
      const resolvedDoctorCode = matchedDemo?.doctorCode || "CLOUD-AUTO";

      const alreadyLinked = petConnections.some(
        (conn) =>
          (conn.vetId && conn.vetId === resolvedVetId) ||
          (conn.doctorCode && resolvedDoctorCode !== "CLOUD-AUTO" && conn.doctorCode === resolvedDoctorCode) ||
          conn.vetName === resolvedVetName
      );
      const dedupeKey = `${activePet.id}:${resolvedVetId}:${resolvedVetName}`;
      if (alreadyLinked || autoConnectedKeysRef.current.has(dedupeKey)) continue;

      autoConnectedKeysRef.current.add(dedupeKey);
      addFriendConnection({
        petId: activePet.id,
        petName: activePet.name,
        petFriendCode: currentPetFriendCode,
        clinicCode: resolvedDoctorCode,
        doctorCode: resolvedDoctorCode,
        vetId: resolvedVetId,
        clinicName: resolvedClinicName,
        vetName: resolvedVetName,
        clinicPhone: matchedDemo?.clinicPhone,
        status: "connected",
        initiatedBy: "vet",
        permissions: {
          shareHandover: true,
          shareLabs: true,
          shareImaging: true,
          shareMeds: true,
          shareDiary: true,
          sharePrevention: true,
        },
      });
    }
  }, [activePet, inbox.data, petConnections, addFriendConnection]);

  const deliveryMatchesDoctor = (d: Delivery, conn: FriendConnection) => {
    if (!activePet || d.petId !== activePet.id) return false;
    const p = (d.payload && typeof d.payload === "object" ? d.payload : {}) as { vetId?: string };
    if (p.vetId && conn.vetId) return p.vetId === conn.vetId;
    return d.senderName === conn.vetName || d.senderName.includes(conn.vetName);
  };

  useEffect(() => {
    if (!activePet || !inbox.data || inbox.data.length === 0) return;
    const expandedConns = petConnections.filter((conn) => expandedDoctorIds[conn.id]);
    if (expandedConns.length === 0) return;
    const unreadIds: string[] = [];
    for (const d of inbox.data) {
      if (d.petId !== activePet.id || d.senderRole === "owner") continue;
      if (d.readAt || readCloudDeliveryIds[d.id]) continue;
      if (expandedConns.some((conn) => deliveryMatchesDoctor(d, conn))) {
        unreadIds.push(d.id);
      }
    }
    if (unreadIds.length > 0) {
      markCloudDeliveriesRead(unreadIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePet?.id, inbox.data, expandedDoctorIds, petConnections, readCloudDeliveryIds]);

  const toggleDoctorExpanded = (conn: FriendConnection) => {
    const nextOpen = !expandedDoctorIds[conn.id];
    setExpandedDoctorIds((prev) => ({ ...prev, [conn.id]: nextOpen }));
    if (nextOpen && inbox.data && activePet) {
      const unreadIds = inbox.data
        .filter(
          (d) =>
            d.senderRole !== "owner" &&
            !d.readAt &&
            !readCloudDeliveryIds[d.id] &&
            deliveryMatchesDoctor(d, conn)
        )
        .map((d) => d.id);
      if (unreadIds.length > 0) {
        markCloudDeliveriesRead(unreadIds);
      }
    }
  };

  if (!activePet) {
    return <NoPetOnboarding contextTitle="醫病加好友、診後摘要接收與社群交流" />;
  }

  const petFriendCode =
    activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name);

  const handleCopyPetCode = async () => {
    try {
      await navigator.clipboard.writeText(petFriendCode);
      setCopiedFriendCode(true);
      showToast("已複製好友碼", "交給獸醫師即可完成綁定。");
      setTimeout(() => setCopiedFriendCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const bindVet = async (next: VetLookup) => {
    if (petConnections.some((row) => row.vetId === next.vetId || row.doctorCode === next.doctorCode)) {
      showToast("已經綁定這位醫師", `${next.clinicName} ${next.vetName}`);
      return;
    }
    setBinding(true);
    try {
      await createLink({
        vetId: next.vetId,
        petId: activePet.id,
        petName: activePet.name,
        ownerName: activeMember.name,
        species: activePet.species,
        breed: activePet.breed || "",
        friendCode: petFriendCode,
      });
      addFriendConnection({
        petId: activePet.id,
        petName: activePet.name,
        petFriendCode,
        clinicCode: next.doctorCode,
        doctorCode: next.doctorCode,
        vetId: next.vetId,
        clinicName: next.clinicName,
        vetName: next.vetName,
        clinicPhone: next.clinicPhone,
        status: "connected",
        initiatedBy: "owner",
        permissions: {
          shareHandover: true,
          shareLabs: true,
          shareImaging: true,
          shareMeds: true,
          shareDiary: true,
          sharePrevention: true,
        },
      });
      setDoctorCodeInput("");
      setLookup(null);
      showToast("已綁定主治醫師", `${next.clinicName}・${next.vetName}`);
    } catch (err) {
      showToast("沒有完成綁定", err instanceof Error ? err.message : "請再試一次。", "amber");
    } finally {
      setBinding(false);
    }
  };

  const handleLookupDoctor = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = doctorCodeInput.trim();
    if (!clean) return;
    setLookupError(null);
    setLookup(null);
    try {
      const found = await lookupVet(clean);
      setLookup(found);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "找不到這組獸醫師代碼。");
    }
  };

  const handleTogglePermission = (
    conn: FriendConnection,
    key: keyof FriendConnection["permissions"]
  ) => {
    const currentVal = conn.permissions[key] ?? true;
    updateFriendPermissions(conn.id, {
      ...conn.permissions,
      [key]: !currentVal,
    });
  };

  const handleImportSyncPacket = () => {
    if (!syncCodeInput.trim()) return;
    const res = importVetSyncCode(syncCodeInput);
    if (res.ok) {
      setSyncCodeInput("");
      if (res.hasImaging) {
        setOwnerTab("imaging");
      }
    }
  };

  const urgentRulesInDraft = matchingRedRules(`${newPostTitle} ${newPostBody}`);

  const saveBoardPosts = (next: LocalBoardPost[]) => {
    setPosts(next);
    try {
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostTitle.trim() || !newPostBody.trim()) return;
    const post: LocalBoardPost = {
      id: `post-${Date.now()}`,
      title: newPostTitle.trim(),
      body: newPostBody.trim(),
      category: newPostCat,
      species: activePet.species === "cat" ? "貓" : "犬",
      nickname: `${activePet.name}的家長`,
      createdAt: new Date().toISOString(),
      replies: [],
    };
    saveBoardPosts([post, ...posts]);
    setNewPostTitle("");
    setNewPostBody("");
    showToast("已發佈貼文", "緊急狀況請改用急診分級。");
  };

  const handleAddReply = (postId: string) => {
    const txt = (replyDrafts[postId] || "").trim();
    if (!txt) return;
    const next = posts.map((p) =>
      p.id === postId
        ? {
            ...p,
            replies: [
              ...p.replies,
              {
                id: `rep-${Date.now()}`,
                body: txt,
                nickname: `${activePet.name}的家長`,
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : p
    );
    saveBoardPosts(next);
    setReplyDrafts((prev) => ({ ...prev, [postId]: "" }));
  };

  return (
    <div className="space-y-5 animate-fade">
      {/* Sub-Tabs */}
      <div className="inline-grid grid-cols-2 w-full sm:w-auto gap-1 rounded-xl bg-slate-200/70 p-1">
        <button
          onClick={() => setSubTab("friends")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            subTab === "friends"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Handshake className="h-3.5 w-3.5" strokeWidth={1.75} />
          醫師對話 ({petConnections.length})
        </button>
        <button
          onClick={() => setSubTab("board")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            subTab === "board"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
          照護交流版
        </button>
      </div>

      {/* === TAB 1: VET <-> OWNER FRIEND BINDING & PER-DOCTOR COLLAPSIBLE CHATS === */}
      {subTab === "friends" && (
        <div className="space-y-4">
          {/* Top Action Strip: Quick Add Doctor + Show Pet QR */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-brand-700" />
              {activePet.name} 的獸醫師（{petConnections.length}）
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowPetQr((v) => !v);
                  setShowAddDoctor(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  showPetQr
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                {showPetQr ? "收合毛孩 QR" : "出示毛孩 QR"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddDoctor((v) => !v);
                  setShowPetQr(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  showAddDoctor || petConnections.length === 0
                    ? "bg-brand-700 text-white"
                    : "bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                {showAddDoctor && petConnections.length > 0 ? "收合加好友" : "加醫師好友"}
              </button>
            </div>
          </div>

          {/* On-Demand Pet Friend Code / QR Card */}
          {showPetQr && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-hairline flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs animate-fade">
              <div className="space-y-2">
                <p className="font-semibold text-slate-900">{activePet.name} 的專屬醫病好友碼</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  看診時出示給獸醫師掃描或輸入，即可直接同步病歷與影像報告。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold tracking-wider text-white">
                    {petFriendCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPetCode}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 transition"
                  >
                    {copiedFriendCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedFriendCode ? "已複製" : "複製代碼"}
                  </button>
                </div>
              </div>
              <div className="shrink-0 self-center sm:self-auto">
                <QrMark text={petFriendCode} sizeClass="h-28 w-28" label="毛孩好友碼 QR" />
              </div>
            </section>
          )}

          {/* Add Doctor Panel (auto-open when no doctors yet, collapsible otherwise) */}
          {(showAddDoctor || petConnections.length === 0) && (
            <section className="rounded-2xl bg-white border border-brand-200/90 p-4 sm:p-5 shadow-hairline space-y-3 text-xs animate-fade">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">輸入獸醫師代碼加好友</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  若獸醫師已主動傳訊或報告給您，系統會自動連線，不需重複輸入。
                </p>
              </div>

              <form onSubmit={handleLookupDoctor} className="flex flex-col sm:flex-row gap-2">
                <input
                  value={doctorCodeInput}
                  onChange={(e) => {
                    setDoctorCodeInput(e.target.value.toUpperCase());
                    setLookup(null);
                    setLookupError(null);
                  }}
                  placeholder="輸入獸醫師代碼（例如 DR-7K3P）"
                  className="flex-1 box-border rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono uppercase focus:bg-white focus:border-brand-700 focus:outline-none"
                />
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 transition">
                  查詢醫師
                </button>
              </form>
              {lookupError && <p className="text-rose-700">{lookupError}</p>}
              {lookup && (
                <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">{lookup.vetName}</p>
                    <p className="text-[11px] text-slate-600">{lookup.clinicName} ・ {lookup.doctorCode}</p>
                  </div>
                  <button
                    type="button"
                    disabled={binding}
                    onClick={() => void bindVet(lookup)}
                    className="rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                  >
                    確認綁定
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {DEMO_VET_LOGINS.map((vet) => {
                  const already = petConnections.some(
                    (row) => row.doctorCode === vet.doctorCode || row.vetId === vet.vetId
                  );
                  return (
                    <div key={vet.doctorCode} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{vet.vetName}</p>
                        <p className="text-[10px] text-slate-500 truncate font-mono">{vet.doctorCode} · {vet.clinicName}</p>
                      </div>
                      <button
                        type="button"
                        disabled={already || binding}
                        onClick={() => void bindVet(vet)}
                        className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-800"
                      >
                        {already ? "已連線" : "加好友"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Per-Doctor Collapsible List (Chat + Permissions inside each doctor) */}
          <section className="space-y-2.5 text-xs">
            {petConnections.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-slate-200 p-8 text-center text-slate-500">
                尚未連線任何獸醫師，請於上方輸入醫師代碼，或點選範例醫師開始體驗。
              </div>
            ) : (
              <div className="space-y-2.5">
                {petConnections.map((conn) => {
                  const isExpanded = Boolean(expandedDoctorIds[conn.id]);
                  const doctorDeliveries = (inbox.data || []).filter((d) =>
                    deliveryMatchesDoctor(d, conn)
                  );
                  const doctorMsgCount = doctorDeliveries.length;
                  const doctorUnreadCount = doctorDeliveries.filter(
                    (d) => d.senderRole !== "owner" && !d.readAt && !readCloudDeliveryIds[d.id]
                  ).length;

                  return (
                    <div
                      key={conn.id}
                      className="rounded-2xl border border-slate-200/90 bg-white shadow-hairline overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleDoctorExpanded(conn)}
                        className="w-full box-border px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-semibold text-slate-950">{conn.vetName}</h4>
                              <span className="text-xs text-slate-500">{conn.clinicName}</span>
                              {doctorUnreadCount > 0 && (
                                <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {doctorUnreadCount} 則新訊息
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {conn.doctorCode || conn.clinicCode}
                              {doctorMsgCount > 0 ? ` ・ ${doctorMsgCount} 則紀錄` : " ・ 點擊開啟對話"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                          {isExpanded ? (
                            <>
                              收合 <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              對話 <ChevronRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-200/80 bg-white p-4 space-y-4">
                          <MedicalChatView
                            role="owner"
                            petId={activePet.id}
                            petName={activePet.name}
                            ownerName={activeMember.name}
                            vetId={conn.vetId}
                            vetName={conn.vetName}
                            clinicName={conn.clinicName}
                            onOpenImaging={() => setOwnerTab("imaging")}
                            onOpenRecords={() => setOwnerTab("records")}
                          />

                          <details className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-2.5">
                            <summary className="cursor-pointer font-semibold text-slate-700 hover:text-slate-950 flex items-center justify-between gap-2 list-none">
                              <span>授權給 {conn.vetName} 查閱的資料範圍與設定</span>
                              <span className="text-[11px] font-medium text-slate-400">展開調整</span>
                            </summary>
                            <div className="mt-3 pt-2.5 border-t border-slate-200/70 space-y-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {(
                                  [
                                    { k: "shareHandover", label: "急診交接單" },
                                    { k: "shareLabs", label: "IDEXX 血檢" },
                                    { k: "shareImaging", label: "影像報告" },
                                    { k: "shareMeds", label: "處方用藥" },
                                    { k: "shareDiary", label: "日記與便尿" },
                                    { k: "sharePrevention", label: "預防針與驅蟲" },
                                  ] as const
                                ).map((perm) => {
                                  const on = conn.permissions[perm.k] ?? true;
                                  return (
                                    <button
                                      key={perm.k}
                                      type="button"
                                      onClick={() => handleTogglePermission(conn, perm.k)}
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                        on
                                          ? "border-brand-700 bg-brand-50 text-brand-900"
                                          : "border-slate-200 bg-white text-slate-400"
                                      }`}
                                    >
                                      {on && <ShieldCheck className="h-3 w-3 text-brand-700" />}
                                      {perm.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `確定要解除與「${conn.vetName}（${conn.clinicName}）」的好友綁定嗎？`
                                      )
                                    ) {
                                      removeFriendConnection(conn.id);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                  title="解除好友綁定"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  解除好友綁定
                                </button>
                              </div>
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Collapsed Optional Backup Sync Code at the Bottom */}
          <details className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-hairline text-xs">
            <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900">
              備用同步碼匯入（選用・若對方改傳 PAWSYNC1 文字碼）
            </summary>
            <div className="mt-3 flex flex-col sm:flex-row gap-2">
              <input
                value={syncCodeInput}
                onChange={(e) => setSyncCodeInput(e.target.value)}
                placeholder="貼上 PAWSYNC1 文字碼"
                className="flex-1 box-border rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleImportSyncPacket}
                disabled={!syncCodeInput.trim()}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800 disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" />
                匯入同步碼
              </button>
            </div>
          </details>
        </div>
      )}

      {/* === TAB 2: VET-ETIQUETTE COMMUNITY BOARD === */}
      {subTab === "board" && (
        <div className="space-y-5 animate-fade">
          <DisclaimerBanner compact label="公開經驗交流版・嚴格遵守獸醫師法第 10 條，不進行隔空診斷或開藥建議" />

          <section className="rounded-2xl bg-amber-50/70 border border-amber-200/80 p-4 text-xs space-y-1.5">
            <p className="font-semibold text-amber-950">醫病溝通禮儀與版規提醒</p>
            <ul className="list-disc pl-4 text-amber-900 space-y-0.5">
              {BOARD_REMINDERS.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>

          <form
            onSubmit={handleCreatePost}
            className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3 text-xs"
          >
            <h3 className="text-sm font-semibold text-slate-950">發表日常照護／飲食經驗提問</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select
                value={newPostCat}
                onChange={(e) => setNewPostCat(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-medium"
              >
                <option value="照護經驗">照護經驗</option>
                <option value="飲食營養">飲食營養</option>
                <option value="術後生活">術後生活</option>
                <option value="老年安養">老年安養</option>
              </select>
              <input
                required
                value={newPostTitle}
                onChange={(e) => setNewPostTitle(e.target.value)}
                placeholder="主題標題（請勿貼出個人電話或地址）"
                className="sm:col-span-3 rounded-lg border border-slate-200 bg-slate-50 p-2"
              />
            </div>

            <textarea
              required
              rows={2}
              value={newPostBody}
              onChange={(e) => setNewPostBody(e.target.value)}
              placeholder="分享您的照護問題或經驗..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
            />

            {urgentRulesInDraft.length > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex flex-wrap items-center justify-between gap-2 text-rose-900">
                <span className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  {URGENT_HINT}
                </span>
                <button
                  type="button"
                  onClick={() => setOwnerTab("triage")}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  前往急診分級 <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 transition"
              >
                發佈貼文
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {posts.map((post) => (
              <section
                key={post.id}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-hairline space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      {post.category} ・ {post.species}
                    </span>
                    {post.sample && (
                      <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        本機示範貼文
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 font-medium">{post.nickname}</span>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {post.createdAt.slice(0, 10)}
                  </span>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-slate-950">{post.title}</h4>
                  <p className="text-slate-600 mt-1 leading-relaxed">{post.body}</p>
                </div>

                {post.replies.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    {post.replies.map((rep) => (
                      <div key={rep.id} className="rounded-lg bg-slate-50 p-2.5">
                        <span className="font-semibold text-slate-800 mr-1.5">{rep.nickname}：</span>
                        <span className="text-slate-600">{rep.body}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <input
                    value={replyDrafts[post.id] || ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                    }
                    placeholder="友善回覆經驗分享（不代替獸醫診斷）..."
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddReply(post.id)}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                  >
                    回覆
                  </button>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
