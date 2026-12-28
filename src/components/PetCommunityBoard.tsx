"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  HeartHandshake,
  MapPin,
  Megaphone,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  ThumbsUp,
  X,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { PhotoLightbox } from "@/components/Modal";
import { StoredImage } from "@/components/StoredImage";
import {
  BOARD_CATEGORIES,
  BOARD_CATEGORY_MAP,
  buildShareHelpText,
  filterCommunityPosts,
  formatRelativePostTime,
  GENERAL_QUICK_REPLIES,
  normalizeBoardCategory,
  QUICK_REGIONS,
  QUICK_STATUS_UPDATES,
  URGENT_HELP_TAGS,
  URGENT_QUICK_REPLIES,
  type BoardCategoryId,
  type CommunityBoardPost,
} from "@/lib/community/boardModel";
import { DEMO_POSTS } from "@/lib/community/demoBoard";
import {
  BOARD_REMINDERS,
  matchingRedRules,
  URGENT_HINT,
} from "@/lib/community/etiquette";
import { cleanPublicText } from "@/lib/community/privacy";
import { saveImageToDb } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import { useAppStore } from "@/lib/store";

const LEGACY_BOARD_KEY = "paw_relay_local_board_v1";
export const BOARD_STORAGE_KEY_V2 = "paw_relay_local_board_v2";

function loadInitialBoardPosts(): CommunityBoardPost[] {
  if (typeof localStorage === "undefined") return DEMO_POSTS;
  try {
    const savedV2 = localStorage.getItem(BOARD_STORAGE_KEY_V2);
    if (savedV2) {
      const parsed = JSON.parse(savedV2) as CommunityBoardPost[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p) => ({
          ...p,
          category: normalizeBoardCategory(p.category),
          replies: Array.isArray(p.replies) ? p.replies : [],
        }));
      }
    }
    // Migrate non-sample user posts from v1 if present, alongside upgraded DEMO_POSTS
    const savedV1 = localStorage.getItem(LEGACY_BOARD_KEY);
    if (savedV1) {
      const parsedV1 = JSON.parse(savedV1) as Array<Partial<CommunityBoardPost> & { id?: string }>;
      if (Array.isArray(parsedV1)) {
        const userPosts: CommunityBoardPost[] = parsedV1
          .filter((p) => p && !p.sample && p.title && p.body)
          .map((p) => ({
            id: p.id || `post-migrated-${Date.now()}`,
            title: String(p.title),
            body: String(p.body),
            category: normalizeBoardCategory(p.category),
            species: p.species || "貓",
            nickname: p.nickname || "飼主",
            createdAt: p.createdAt || new Date().toISOString(),
            isMine: true,
            replies: Array.isArray(p.replies) ? p.replies : [],
          }));
        if (userPosts.length > 0) return [...userPosts, ...DEMO_POSTS];
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEMO_POSTS;
}

export function countOpenUrgentPosts(): number {
  const list = loadInitialBoardPosts();
  return list.filter((p) => p.category === "急需協助" && !p.resolved).length;
}

const DEFAULT_OPEN_URGENT_COUNT = DEMO_POSTS.filter(
  (p) => p.category === "急需協助" && !p.resolved
).length;

export { DEFAULT_OPEN_URGENT_COUNT };

export function PetCommunityBoard({
  onUrgentCountChange,
}: {
  onUrgentCountChange?: (count: number) => void;
}) {
  const { activePet, setOwnerTab, showToast } = useAppStore();

  const [posts, setPosts] = useState<CommunityBoardPost[]>(DEMO_POSTS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPosts(loadInitialBoardPosts());
    setHydrated(true);
  }, []);
  const [activeCategory, setActiveCategory] = useState<BoardCategoryId | "全部">("全部");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyUnresolvedUrgent, setOnlyUnresolvedUrgent] = useState(false);

  // Composer state (collapsed by default so feed is immediately visible)
  const [showComposer, setShowComposer] = useState(false);
  const [draftCat, setDraftCat] = useState<BoardCategoryId>("照護經驗");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftRegion, setDraftRegion] = useState("");
  const [draftUrgentTag, setDraftUrgentTag] = useState<string>("");
  const [draftUrgencyNote, setDraftUrgencyNote] = useState("");
  const [draftPhotoRef, setDraftPhotoRef] = useState<string | undefined>(undefined);
  const [isComposingTitle, setIsComposingTitle] = useState(false);
  const [isComposingReplyId, setIsComposingReplyId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Per-post UI states
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [expandedReplyIds, setExpandedReplyIds] = useState<Record<string, boolean>>({});
  const [statusEditorPostId, setStatusEditorPostId] = useState<string | null>(null);
  const [statusUpdateText, setStatusUpdateText] = useState("");
  const [statusMarkResolved, setStatusMarkResolved] = useState(true);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);

  const persistPosts = (next: CommunityBoardPost[]) => {
    setPosts(next);
    try {
      localStorage.setItem(BOARD_STORAGE_KEY_V2, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const openUrgentCount = useMemo(
    () => posts.filter((p) => p.category === "急需協助" && !p.resolved).length,
    [posts]
  );

  useEffect(() => {
    if (!hydrated) return;
    onUrgentCountChange?.(openUrgentCount);
  }, [hydrated, openUrgentCount, onUrgentCountChange]);

  const visiblePosts = useMemo(
    () =>
      filterCommunityPosts(posts, {
        category: activeCategory,
        query: searchQuery,
        onlyUnresolvedUrgent: activeCategory === "急需協助" ? onlyUnresolvedUrgent : false,
      }),
    [posts, activeCategory, searchQuery, onlyUnresolvedUrgent]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 全部: posts.length };
    for (const c of BOARD_CATEGORIES) counts[c.id] = 0;
    for (const p of posts) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [posts]);

  const activeCatMeta = BOARD_CATEGORY_MAP[draftCat];
  const draftPrivacyPreview = useMemo(
    () => cleanPublicText(`${draftTitle}\n${draftBody}\n${draftRegion}`),
    [draftTitle, draftBody, draftRegion]
  );
  const urgentRedRulesInDraft = useMemo(
    () => matchingRedRules(`${draftTitle} ${draftBody}`),
    [draftTitle, draftBody]
  );

  const openComposerWithCategory = (cat: BoardCategoryId) => {
    setDraftCat(cat);
    setShowComposer(true);
  };

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      const ref = await saveImageToDb(compressed);
      setDraftPhotoRef(ref);
    } catch {
      showToast("照片讀取失敗", "請重新選擇圖片檔案。", "amber");
    }
    e.target.value = "";
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || !draftBody.trim() || isComposingTitle) return;

    const cleanTitle = cleanPublicText(draftTitle);
    const cleanBody = cleanPublicText(draftBody);
    if (cleanTitle.blocked || cleanBody.blocked) {
      showToast("未發佈貼文", cleanTitle.blocked || cleanBody.blocked || "請調整用字後重試。", "amber");
      return;
    }

    const removed = Array.from(new Set([...cleanTitle.removed, ...cleanBody.removed]));
    const speciesLabel =
      activePet?.species === "dog"
        ? "犬"
        : activePet?.species === "rabbit"
        ? "兔"
        : activePet?.species === "bird"
        ? "鳥"
        : "貓";

    const newPost: CommunityBoardPost = {
      id: `post-${Date.now()}`,
      title: cleanTitle.text.trim(),
      body: cleanBody.text.trim(),
      category: draftCat,
      species: speciesLabel,
      nickname: activePet ? `${activePet.name}的家長` : "毛孩家長",
      region: activeCatMeta.showRegion && draftRegion.trim() ? cleanPublicText(draftRegion).text.trim() : undefined,
      urgentTag: draftCat === "急需協助" && draftUrgentTag ? draftUrgentTag : undefined,
      urgencyNote:
        draftCat === "急需協助" && draftUrgencyNote.trim()
          ? cleanPublicText(draftUrgencyNote).text.trim()
          : undefined,
      photoRef: draftPhotoRef,
      resolved: false,
      boostCount: 0,
      isMine: true,
      createdAt: new Date().toISOString(),
      replies: [],
    };

    persistPosts([newPost, ...posts]);
    setDraftTitle("");
    setDraftBody("");
    setDraftRegion("");
    setDraftUrgentTag("");
    setDraftUrgencyNote("");
    setDraftPhotoRef(undefined);
    setShowComposer(false);
    setActiveCategory("全部");

    showToast(
      draftCat === "急需協助" ? "已發佈並置頂「急需協助」" : "已發佈至毛寶交流區",
      removed.length > 0
        ? `為保護隱私已自動隱藏：${removed.join("、")}。`
        : draftCat === "急需協助"
        ? "找到資源後可隨時點「更新進度／已解決」通知大家！"
        : "感謝分享與交流。"
    );
  };

  const handleToggleBoost = (postId: string) => {
    const next = posts.map((p) => {
      if (p.id !== postId) return p;
      const nextBoosted = !p.boostedByMe;
      const base = p.boostCount || 0;
      return {
        ...p,
        boostedByMe: nextBoosted,
        boostCount: Math.max(0, base + (nextBoosted ? 1 : -1)),
      };
    });
    persistPosts(next);
  };

  const handleCopyShare = async (post: CommunityBoardPost) => {
    const text = buildShareHelpText(post);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPostId(post.id);
      showToast("已複製求分享文案", "可直接貼到 LINE 群組或 Threads 協助擴散！");
      setTimeout(() => setCopiedPostId((curr) => (curr === post.id ? null : curr)), 2200);
    } catch {
      showToast("無法自動複製", "請長按貼文內容手動複製。", "amber");
    }
  };

  const openStatusEditor = (post: CommunityBoardPost) => {
    setStatusEditorPostId(post.id);
    setStatusUpdateText(post.statusUpdate || "");
    setStatusMarkResolved(true);
  };

  const handleSaveStatusUpdate = (postId: string) => {
    const cleaned = statusUpdateText.trim() ? cleanPublicText(statusUpdateText) : null;
    if (cleaned?.blocked) {
      showToast("未更新進度", cleaned.blocked, "amber");
      return;
    }
    const next = posts.map((p) =>
      p.id === postId
        ? {
            ...p,
            resolved: statusMarkResolved,
            statusUpdate: cleaned?.text.trim() || (statusMarkResolved ? "感謝大家幫忙🙏 狀況已順利解決！" : p.statusUpdate),
            statusUpdatedAt: new Date().toISOString(),
          }
        : p
    );
    persistPosts(next);
    setStatusEditorPostId(null);
    setStatusUpdateText("");
    showToast(
      statusMarkResolved ? "已標記為「已解決」" : "已置頂最新進度更新",
      statusMarkResolved ? "貼文已解除緊急置頂並保留感謝記錄。" : "大家一打開就能看到最新進展！"
    );
  };

  const handleReopenUrgent = (postId: string) => {
    const next = posts.map((p) =>
      p.id === postId
        ? {
            ...p,
            resolved: false,
            statusUpdatedAt: new Date().toISOString(),
          }
        : p
    );
    persistPosts(next);
    showToast("已重新開啟急需協助", "貼文已重新置頂於列表最上方。");
  };

  const handleAddReply = (postId: string) => {
    const raw = (replyDrafts[postId] || "").trim();
    if (!raw) return;
    const cleaned = cleanPublicText(raw);
    if (cleaned.blocked) {
      showToast("回覆未送出", cleaned.blocked, "amber");
      return;
    }
    const next = posts.map((p) =>
      p.id === postId
        ? {
            ...p,
            replies: [
              ...p.replies,
              {
                id: `rep-${Date.now()}`,
                body: cleaned.text.trim(),
                nickname: activePet ? `${activePet.name}的家長` : "熱心飼主",
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : p
    );
    persistPosts(next);
    setReplyDrafts((prev) => ({ ...prev, [postId]: "" }));
    setExpandedReplyIds((prev) => ({ ...prev, [postId]: true }));
    if (cleaned.removed.length > 0) {
      showToast("已送出回覆", `為保護隱私已自動隱藏：${cleaned.removed.join("、")}。`);
    }
  };

  return (
    <div className="space-y-4 animate-fade">
      {/* Header + 1-Tap Action Strip */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-950">毛寶交流區</h2>
              {openUrgentCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  <Megaphone className="h-3 w-3" />
                  {openUrgentCount} 則急需協助中
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              急難物資互助・日常照護經驗・寵物友善資源分享（與醫療急診分級分開，不混淆）
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openComposerWithCategory("急需協助")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition shadow-hairline"
            >
              <Megaphone className="h-3.5 w-3.5" />
              發起急需協助
            </button>
            <button
              type="button"
              onClick={() =>
                showComposer && draftCat !== "急需協助"
                  ? setShowComposer(false)
                  : openComposerWithCategory("照護經驗")
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-hairline"
            >
              <Plus className="h-3.5 w-3.5" />
              發表交流
            </button>
          </div>
        </div>

        {/* Category Filter Pills + Search */}
        <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveCategory("全部")}
              className={`shrink-0 rounded-full border px-3 py-1.5 font-semibold transition ${
                activeCategory === "全部"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300"
              }`}
            >
              全部 ({categoryCounts["全部"]})
            </button>
            {BOARD_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              const isUrgent = cat.id === "急需協助";
              const count = isUrgent ? openUrgentCount : categoryCounts[cat.id] || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold transition ${
                    active
                      ? cat.activeTabClass
                      : isUrgent && openUrgentCount > 0
                      ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  {isUrgent && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                  {cat.label}
                  {count > 0 && (
                    <span className="text-[10px] opacity-85 tabular-nums">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋地區（如林口、桃園）、物資（氧氣機）或關鍵字..."
                className="w-full box-border rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-8 py-2 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="清除搜尋"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {activeCategory === "急需協助" && (
              <button
                type="button"
                onClick={() => setOnlyUnresolvedUrgent((v) => !v)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  onlyUnresolvedUrgent
                    ? "border-rose-600 bg-rose-50 text-rose-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {onlyUnresolvedUrgent ? "✓ 只看急需中" : "只看急需中"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* === ON-DEMAND COMPOSER FORM === */}
      {showComposer && (
        <form
          onSubmit={handleCreatePost}
          className={`rounded-2xl bg-white border-2 p-4 sm:p-5 shadow-elevated space-y-3.5 text-xs animate-fade ${
            draftCat === "急需協助" ? "border-rose-300" : "border-brand-600/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                {draftCat === "急需協助" ? "發起在地急需協助（將自動置頂）" : "發表毛寶交流區貼文"}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">{activeCatMeta.shortDesc}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              aria-label="收合發文表單"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4 Visual Category Selector Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BOARD_CATEGORIES.map((cat) => {
              const selected = draftCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setDraftCat(cat.id)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    selected
                      ? cat.id === "急需協助"
                        ? "border-rose-600 bg-rose-50 text-rose-900 ring-1 ring-rose-500"
                        : "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="font-bold text-xs flex items-center gap-1">
                    {cat.id === "急需協助" && <Megaphone className="h-3 w-3 shrink-0" />}
                    {cat.label}
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 line-clamp-1 ${
                      selected
                        ? cat.id === "急需協助"
                          ? "text-rose-700"
                          : "text-slate-300"
                        : "text-slate-500"
                    }`}
                  >
                    {cat.shortDesc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Clear Distinction from ER Triage when posting "急需協助" */}
          {draftCat === "急需協助" && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex flex-wrap items-center justify-between gap-2 text-rose-950">
              <div className="flex items-start gap-2 min-w-[200px] flex-1">
                <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed">
                  <strong>這裡適合在地物資互助</strong>（急借氧氣機／鋼瓶、居家物資、捐血、協尋）。
                  若毛孩正處於呼吸窘迫、休克或危急症狀，請<strong>同步聯絡動物醫院或開啟急診分級</strong>，勿單純等待留言。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOwnerTab("triage")}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700"
              >
                開啟急診分級 <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Urgent Quick-Need Chips (1-tap reduces typing while stressed!) */}
          {draftCat === "急需協助" && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                需要哪類協助？（快選標籤，點一下即可）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {URGENT_HELP_TAGS.map((tag) => {
                  const picked = draftUrgentTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setDraftUrgentTag(picked ? "" : tag)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        picked
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-rose-300"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Region + Urgency Timeframe (shown for 急需協助 & 寵物友善資訊) */}
          {activeCatMeta.showRegion && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  所在地區{draftCat === "急需協助" ? "（建議填寫，同區飼主一眼就看到）" : "（選填）"}
                </label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={draftRegion}
                    onChange={(e) => setDraftRegion(e.target.value)}
                    placeholder="例：林口／上龜山 A7 A8"
                    className="w-full box-border rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 focus:bg-white focus:border-brand-700 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {QUICK_REGIONS.map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setDraftRegion(reg)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-brand-600 hover:text-brand-800"
                    >
                      {reg}
                    </button>
                  ))}
                </div>
              </div>

              {draftCat === "急需協助" && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    急迫時效提醒（選填）
                  </label>
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={draftUrgencyNote}
                      onChange={(e) => setDraftUrgencyNote(e.target.value)}
                      placeholder="例：家裡氧氣鋼瓶只能撐 1 小時"
                      className="w-full box-border rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 focus:bg-white focus:border-brand-700 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Title & Body */}
          <div className="space-y-2">
            <input
              required
              value={draftTitle}
              onCompositionStart={() => setIsComposingTitle(true)}
              onCompositionEnd={() => setIsComposingTitle(false)}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={activeCatMeta.placeholderTitle}
              className="w-full box-border rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-900 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
            <textarea
              required
              rows={3}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              placeholder={activeCatMeta.placeholderBody}
              className="w-full box-border rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 leading-relaxed focus:bg-white focus:border-brand-700 focus:outline-none"
            />
          </div>

          {/* Photo Preview + Privacy Shield + Urgent Red Symptom Hint */}
          {draftPhotoRef && (
            <div className="relative inline-block rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
              <StoredImage photoRef={draftPhotoRef} alt="附圖預覽" className="max-h-36 object-contain" />
              <button
                type="button"
                onClick={() => setDraftPhotoRef(undefined)}
                aria-label="移除附圖"
                className="absolute top-1.5 right-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {draftPrivacyPreview.removed.length > 0 && (
            <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
              隱私防護：送出前將自動隱藏 {draftPrivacyPreview.removed.join("、")}，避免個資外洩。
            </p>
          )}

          {urgentRedRulesInDraft.length > 0 && draftCat !== "急需協助" && (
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

          {/* Footer: Photo Upload + Submit */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Camera className="h-3.5 w-3.5 text-brand-700" />
                {draftPhotoRef ? "更換附圖" : "附上照片（選填）"}
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handleAttachPhoto}
                className="hidden"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="rounded-xl px-3.5 py-2 font-medium text-slate-600 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isComposingTitle}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold text-white transition shadow-hairline ${
                  draftCat === "急需協助"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                {draftCat === "急需協助" ? "發佈並置頂求助" : "發佈貼文"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* === FEED LIST === */}
      {visiblePosts.length === 0 ? (
        <section className="rounded-2xl bg-white border border-dashed border-slate-200 p-8 text-center space-y-2 text-xs">
          <p className="font-semibold text-slate-800">目前這個分類或關鍵字沒有相符的貼文</p>
          <p className="text-slate-500">可以清除搜尋條件，或成為第一位發起交流的家長！</p>
          <div className="flex justify-center gap-2 pt-2">
            {(searchQuery || activeCategory !== "全部" || onlyUnresolvedUrgent) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveCategory("全部");
                  setOnlyUnresolvedUrgent(false);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
              >
                顯示全部貼文
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                openComposerWithCategory(activeCategory === "全部" ? "照護經驗" : activeCategory)
              }
              className="rounded-xl bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800"
            >
              ＋ 發表第一篇
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-3.5">
          {visiblePosts.map((post) => {
            const catMeta = BOARD_CATEGORY_MAP[post.category] || BOARD_CATEGORY_MAP["照護經驗"];
            const isUrgent = post.category === "急需協助";
            const isActiveUrgent = isUrgent && !post.resolved;
            const canManageStatus = isUrgent && (post.isMine || post.sample);
            const isEditingStatus = statusEditorPostId === post.id;
            const repliesExpanded = Boolean(expandedReplyIds[post.id]);
            const shownReplies = repliesExpanded ? post.replies : post.replies.slice(-2);
            const hiddenReplyCount = Math.max(0, post.replies.length - shownReplies.length);
            const quickReplies = isActiveUrgent ? URGENT_QUICK_REPLIES : GENERAL_QUICK_REPLIES;

            return (
              <article
                key={post.id}
                className={`rounded-2xl bg-white border overflow-hidden shadow-hairline transition ${
                  isActiveUrgent
                    ? "border-rose-300 ring-1 ring-rose-100"
                    : post.resolved
                    ? "border-emerald-200/80"
                    : "border-slate-200/85"
                }`}
              >
                {/* Top Status Banner for Urgent Help Posts */}
                {isUrgent && (
                  <div
                    className={`px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold ${
                      isActiveUrgent
                        ? "bg-rose-50 border-b border-rose-200/80 text-rose-800"
                        : "bg-emerald-50 border-b border-emerald-200/80 text-emerald-800"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {isActiveUrgent ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Megaphone className="h-3 w-3" />
                          置頂・急需協助中
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          已解決・感謝大家
                        </span>
                      )}
                      {post.region && (
                        <span className="inline-flex items-center gap-0.5 font-bold">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {post.region}
                        </span>
                      )}
                      {post.urgentTag && (
                        <span className="rounded bg-white/80 border border-current/15 px-1.5 py-0.5 text-[10px]">
                          {post.urgentTag}
                        </span>
                      )}
                    </div>

                    {isActiveUrgent && post.urgencyNote && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-100/90 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                        <Clock className="h-3 w-3" />
                        {post.urgencyNote}
                      </span>
                    )}
                  </div>
                )}

                <div className="p-4 sm:p-5 space-y-3 text-xs">
                  {/* Meta Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${catMeta.badgeClass}`}
                      >
                        {post.category}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {post.species}
                      </span>
                      {!isUrgent && post.region && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          <MapPin className="h-2.5 w-2.5" />
                          {post.region}
                        </span>
                      )}
                      {post.sample && (
                        <span className="rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          示範貼文
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-slate-500">{post.nickname}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatRelativePostTime(post.createdAt)}
                    </span>
                  </div>

                  {/* Pinned Top Progress Update (like Threads "-更新-") */}
                  {post.statusUpdate && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 space-y-0.5 ${
                        post.resolved
                          ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                          : "bg-sky-50 border-sky-200 text-sky-950"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="h-3 w-3" />
                          最新進度更新
                        </span>
                        {post.statusUpdatedAt && (
                          <span className="opacity-70 font-normal">
                            {formatRelativePostTime(post.statusUpdatedAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium leading-relaxed whitespace-pre-line">
                        {post.statusUpdate}
                      </p>
                    </div>
                  )}

                  {/* Title & Body */}
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-bold text-slate-950 leading-snug">{post.title}</h4>
                    <p className="text-slate-700 leading-relaxed whitespace-pre-line break-words">
                      {post.body}
                    </p>
                  </div>

                  {/* Attached Photo */}
                  {post.photoRef && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950/5 max-w-md">
                      <StoredImage
                        photoRef={post.photoRef}
                        alt={post.title}
                        onClick={(url) => setZoomPhotoUrl(url)}
                        className="max-h-60 w-full object-contain cursor-zoom-in"
                      />
                    </div>
                  )}

                  {/* Inline Status Update / Resolve Editor (for Urgent Help posts) */}
                  {isEditingStatus && (
                    <div className="rounded-xl border border-brand-300 bg-slate-50 p-3.5 space-y-2.5 animate-fade">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-slate-900">更新求助進度（將置頂顯示在內文最上方）</p>
                        <button
                          type="button"
                          onClick={() => setStatusEditorPostId(null)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_STATUS_UPDATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() => {
                              setStatusUpdateText(tpl.text);
                              setStatusMarkResolved(tpl.markResolved);
                            }}
                            className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:border-brand-600 hover:text-brand-800"
                          >
                            ＋ {tpl.label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={statusUpdateText}
                        onChange={(e) => setStatusUpdateText(e.target.value)}
                        placeholder="例：感謝大家🙏 已聯絡到可以現在送過來的廠商，先沒辦法一一回覆..."
                        className="w-full box-border rounded-lg border border-slate-200 bg-white p-2.5 text-xs focus:border-brand-700 focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={statusMarkResolved}
                            onChange={(e) => setStatusMarkResolved(e.target.checked)}
                            className="rounded accent-emerald-600"
                          />
                          同時標記為「已解決」（取消紅色置頂）
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setStatusEditorPostId(null)}
                            className="rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-white"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveStatusUpdate(post.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            儲存更新
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleBoost(post.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                          post.boostedByMe
                            ? isUrgent
                              ? "border-rose-300 bg-rose-50 text-rose-700"
                              : "border-brand-300 bg-brand-50 text-brand-800"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {isUrgent ? (
                          <HeartHandshake className="h-3.5 w-3.5" />
                        ) : (
                          <ThumbsUp className="h-3.5 w-3.5" />
                        )}
                        {isUrgent ? "幫推" : "實用"}
                        {(post.boostCount || 0) > 0 && (
                          <span className="tabular-nums">{post.boostCount}</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyShare(post)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition"
                      >
                        {copiedPostId === post.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            已複製
                          </>
                        ) : (
                          <>
                            <Share2 className="h-3.5 w-3.5" />
                            {isActiveUrgent ? "複製求分享" : "複製分享"}
                          </>
                        )}
                      </button>

                      <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-500">
                        <MessageCircle className="h-3.5 w-3.5" />
                        {post.replies.length} 則回覆
                      </span>
                    </div>

                    {canManageStatus && (
                      <div className="flex items-center gap-1.5">
                        {post.resolved ? (
                          <button
                            type="button"
                            onClick={() => handleReopenUrgent(post.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            重新開啟求助
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openStatusEditor(post)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 transition"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            更新進度／已解決
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Replies Thread */}
                  {post.replies.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {hiddenReplyCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReplyIds((prev) => ({ ...prev, [post.id]: true }))
                          }
                          className="text-[11px] font-semibold text-brand-700 hover:underline"
                        >
                          展開先前 {hiddenReplyCount} 則回覆...
                        </button>
                      )}
                      {shownReplies.map((rep) => (
                        <div
                          key={rep.id}
                          className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0 leading-relaxed">
                            <span className="font-semibold text-slate-800 mr-1.5">
                              {rep.nickname}
                              {rep.vet ? "・獸醫師" : ""}：
                            </span>
                            <span className="text-slate-700 whitespace-pre-line break-words">
                              {rep.body}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                            {formatRelativePostTime(rep.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Warm Reply Chips + Reply Input */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {quickReplies.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [post.id]: prev[post.id]?.trim()
                                ? `${prev[post.id].trim()} ${chip}`
                                : chip,
                            }))
                          }
                          className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:border-brand-500 hover:text-brand-800 transition"
                        >
                          ＋ {chip}
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        value={replyDrafts[post.id] || ""}
                        onCompositionStart={() => setIsComposingReplyId(post.id)}
                        onCompositionEnd={() => setIsComposingReplyId(null)}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            isComposingReplyId !== post.id &&
                            !e.nativeEvent.isComposing &&
                            e.keyCode !== 229
                          ) {
                            e.preventDefault();
                            handleAddReply(post.id);
                          }
                        }}
                        placeholder={
                          isActiveUrgent
                            ? "提供物資支援、附近廠商資訊或幫推..."
                            : "友善回覆經驗分享（不代替獸醫診斷）..."
                        }
                        className="flex-1 min-w-0 box-border rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:border-brand-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddReply(post.id)}
                        disabled={!(replyDrafts[post.id] || "").trim()}
                        className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition"
                      >
                        回覆
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Single-Line Collapsible Etiquette & Legal Reminder (decluttered) */}
      <details className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer font-semibold text-amber-950 flex items-center justify-between gap-2 list-none">
          <span>毛寶交流區版規與隱私保護說明（嚴守獸醫師法第 10 條）</span>
          <ChevronDown className="h-3.5 w-3.5 text-amber-700 shrink-0" />
        </summary>
        <ul className="mt-2 pt-2 border-t border-amber-200/60 list-disc pl-4 text-amber-900 space-y-1 text-[11px] leading-relaxed">
          {BOARD_REMINDERS.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>

      <DisclaimerBanner
        compact
        label="毛寶交流區僅供物資互助與日常照護經驗交流，不代替獸醫師看診或開藥（獸醫師法第 10 條）。"
      />

      <PhotoLightbox url={zoomPhotoUrl} onClose={() => setZoomPhotoUrl(null)} />
    </div>
  );
}
