"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Copy,
  Handshake,
  Link2,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
} from "lucide-react";
import { DeliveryList } from "@/components/DeliveryList";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { QrMark } from "@/components/QrMark";
import { createLink, listDeliveries, lookupVet } from "@/lib/cloud/client";
import { DEMO_VET_LOGINS } from "@/lib/cloud/seed";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import type { VetLookup } from "@/lib/cloud/types";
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
    showToast,
  } = useAppStore();

  const [subTab, setSubTab] = useState<"friends" | "board">("friends");
  const [copiedFriendCode, setCopiedFriendCode] = useState(false);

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
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            subTab === "friends"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Handshake className="h-3.5 w-3.5" strokeWidth={1.75} />
          獸醫師加好友＆病歷接收 ({petConnections.length})
        </button>
        <button
          onClick={() => setSubTab("board")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            subTab === "board"
              ? "bg-white text-slate-950 shadow-hairline"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
          醫病禮儀公開交流版
        </button>
      </div>

      {/* === TAB 1: VET <-> OWNER FRIEND BINDING & PORTABLE SYNC === */}
      {subTab === "friends" && (
        <div className="space-y-5">
          {/* Pet's Exclusive Friend Card & QR Code */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="space-y-2 max-w-xl">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Vet-Owner Two-Way Friend Code
                </p>
                <h2 className="text-lg font-semibold text-slate-950">
                  {activePet.name} 的專屬醫病好友碼
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  看診時出示此好友碼或 QR Code 給獸醫師，加為好友後獸醫師即可直接將<strong>就診紀錄、診後白話摘要、IDEXX 血檢報告與預防針紀錄</strong>一鍵傳送至您的手機！
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="rounded-xl bg-slate-950 px-4 py-2 font-mono text-sm font-bold tracking-wider text-white">
                    {petFriendCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPetCode}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
                  >
                    {copiedFriendCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedFriendCode ? "已複製好友碼" : "複製好友碼"}
                  </button>
                  <a
                    href={`https://line.me/R/msg/text/?${encodeURIComponent(
                      `您好，這是毛孩「${activePet.name}」的 PawRelay 醫病好友碼：${petFriendCode}，歡迎加為好友傳送診後摘要與血檢報告！`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                    LINE 傳給醫院
                  </a>
                </div>
              </div>

              <div className="shrink-0 self-center sm:self-auto">
                <QrMark text={petFriendCode} sizeClass="h-32 w-32" label="毛孩好友碼 QR" />
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950">雲端收件匣（從雲端同步醫師傳來的紀錄）</h3>
              <button
                type="button"
                onClick={() => void inbox.refresh()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                重新整理
              </button>
            </div>
            <p className="text-slate-500">這份收件匣存在雲端。換一支手機打開同一個毛孩，也能看到醫師傳來的就診、照護、血檢與影像紀錄。</p>
            {inbox.error && <p className="text-rose-700">{inbox.error}</p>}
            <DeliveryList deliveries={inbox.data || []} audience="owner" />
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                value={syncCodeInput}
                onChange={(e) => setSyncCodeInput(e.target.value)}
                placeholder="若對方改傳 PAWSYNC1 文字碼，可貼在這裡"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleImportSyncPacket}
                disabled={!syncCodeInput.trim()}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-800 disabled:opacity-40"
              >
                <Link2 className="h-3.5 w-3.5" />
                貼上文字碼
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-950">獸醫師代碼（例如 DR-7K3P）</h3>
            <p className="text-slate-500">輸入個人醫師代碼後，會先顯示醫院名稱與醫師姓名。確認後才綁定，同一間醫院的醫師各自管理自己的病患。</p>
            <form onSubmit={handleLookupDoctor} className="flex flex-col sm:flex-row gap-2">
              <input
                value={doctorCodeInput}
                onChange={(e) => {
                  setDoctorCodeInput(e.target.value.toUpperCase());
                  setLookup(null);
                  setLookupError(null);
                }}
                placeholder="獸醫師代碼（例如 DR-7K3P）"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono uppercase"
              />
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">
                查詢醫師
              </button>
            </form>
            {lookupError && <p className="text-rose-700">{lookupError}</p>}
            {lookup && (
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 space-y-2">
                <p className="text-sm font-semibold text-slate-950">{lookup.clinicName}</p>
                <p className="text-slate-700">{lookup.vetName} ・ {lookup.doctorCode}</p>
                <button
                  type="button"
                  disabled={binding}
                  onClick={() => void bindVet(lookup)}
                  className="rounded-lg bg-brand-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
                >
                  確認綁定這位醫師
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {DEMO_VET_LOGINS.map((vet) => {
                const already = petConnections.some((row) => row.doctorCode === vet.doctorCode || row.vetId === vet.vetId);
                return (
                  <div key={vet.doctorCode} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <p className="font-mono text-[10px] font-semibold text-brand-800">{vet.doctorCode}</p>
                    <p className="font-semibold text-slate-950">{vet.clinicName}</p>
                    <p className="text-[11px] text-slate-500">{vet.vetName}</p>
                    <button
                      type="button"
                      disabled={already || binding}
                      onClick={() => void bindVet(vet)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-semibold disabled:bg-emerald-50 disabled:text-emerald-800"
                    >
                      {already ? "已綁定這位醫師" : "用這個代碼綁定"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Connected Clinics & Granular Authorization Toggles */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-950 flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-brand-700" />
                {activePet.name} 已綁定之獸醫師／院所好友與資料授權
              </h3>
              <span className="text-[11px] text-slate-400">可隨時細部開關授權範圍</span>
            </div>

            {petConnections.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-8 text-center text-slate-500">
                尚未綁定獸醫師。請輸入獸醫師代碼，例如 DR-7K3P。
              </div>
            ) : (
              <div className="space-y-3">
                {petConnections.map((conn) => (
                  <div
                    key={conn.id}
                    className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-semibold text-slate-950">{conn.clinicName}</h4>
                            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              <Stethoscope className="h-2.5 w-2.5 inline mr-0.5" />
                              好友連線中
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            主治：{conn.vetName} ・ 醫師代碼：{conn.doctorCode || conn.clinicCode} ・ 綁定於 {conn.connectedAt}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFriendConnection(conn.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="解除好友綁定"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {(
                        [
                          { k: "shareHandover", label: "急診交接單" },
                          { k: "shareLabs", label: "IDEXX 血檢" },
                          { k: "shareImaging", label: "影像報告" },
                          { k: "shareMeds", label: "處方用藥" },
                          { k: "shareDiary", label: "日記與便尿紀錄" },
                          { k: "sharePrevention", label: "預防針與寄生蟲" },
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
                            {perm.label}：{on ? "已授權" : "未授權"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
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
