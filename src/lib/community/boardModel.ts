export type BoardCategoryId = "急需協助" | "照護經驗" | "生活交流" | "寵物友善資訊";

export interface BoardCategoryMeta {
  id: BoardCategoryId;
  label: string;
  shortDesc: string;
  badgeClass: string;
  activeTabClass: string;
  placeholderTitle: string;
  placeholderBody: string;
  showRegion: boolean;
}

export const BOARD_CATEGORIES: readonly BoardCategoryMeta[] = [
  {
    id: "急需協助",
    label: "急需協助",
    shortDesc: "急借氧氣機／照護物資・捐血募集・走失協尋",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    activeTabClass: "bg-rose-600 text-white border-rose-600",
    placeholderTitle: "例：林口／上龜山急借氧氣鋼瓶或氧氣機（僅剩 1 小時）",
    placeholderBody:
      "說明需要的物資或協助、毛孩目前狀況與所在區域（請勿直接張貼私人手機或門牌，可先用留言聯繫）...",
    showRegion: true,
  },
  {
    id: "照護經驗",
    label: "照護經驗",
    shortDesc: "飲食換糧・餵藥技巧・術後與慢性病居家照顧",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    activeTabClass: "bg-teal-700 text-white border-teal-700",
    placeholderTitle: "例：心臟病毛孩居家餵藥與環境濕度控制心得",
    placeholderBody: "分享您的日常照護做法或提問（提醒：公開交流僅供經驗參考，不代替獸醫師診斷）...",
    showRegion: false,
  },
  {
    id: "生活交流",
    label: "生活交流",
    shortDesc: "日常互動・行為習慣・用品心得與毛孩生活分享",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    activeTabClass: "bg-amber-600 text-white border-amber-600",
    placeholderTitle: "例：上班八小時怎麼安排毛孩飲水與環境豐富化？",
    placeholderBody: "聊聊毛孩的日常趣事、用品挑選或生活疑問...",
    showRegion: false,
  },
  {
    id: "寵物友善資訊",
    label: "寵物友善資訊",
    shortDesc: "24H 氧氣租借廠商・友善餐廳民宿・外出推車公園",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    activeTabClass: "bg-emerald-700 text-white border-emerald-700",
    placeholderTitle: "例：北桃園／林口可夜間急送的寵物氧氣機廠商整理",
    placeholderBody: "分享實用的寵物友善店家、備用照護資源、外出交通或公園環境資訊...",
    showRegion: true,
  },
] as const;

export const BOARD_CATEGORY_MAP: Record<BoardCategoryId, BoardCategoryMeta> = {
  急需協助: BOARD_CATEGORIES[0],
  照護經驗: BOARD_CATEGORIES[1],
  生活交流: BOARD_CATEGORIES[2],
  寵物友善資訊: BOARD_CATEGORIES[3],
};

export const URGENT_HELP_TAGS = [
  "氧氣機／氧氣鋼瓶",
  "居家照護物資",
  "急徵捐血毛孩",
  "走失協尋",
  "臨時接送／互助",
] as const;

export const QUICK_REGIONS = [
  "台北市",
  "新北市",
  "林口／龜山",
  "桃園市",
  "新竹縣市",
  "台中市",
  "台南市",
  "高雄市",
] as const;

export const QUICK_STATUS_UPDATES = [
  {
    label: "已借到／聯絡到廠商",
    text: "感謝大家🙏 已聯絡到可以現在送過來的廠商，先沒辦法一一回覆，真的很謝謝大家的幫忙！",
    markResolved: true,
  },
  {
    label: "已平安解決",
    text: "感謝大家關心與協助🙏 目前狀況已順利解決，謝謝每位幫忙轉發與留言的朋友！",
    markResolved: true,
  },
  {
    label: "更新最新需求",
    text: "目前仍急需協助，補充最新狀況：",
    markResolved: false,
  },
] as const;

export const URGENT_QUICK_REPLIES = [
  "我可以借出／提供支援！",
  "幫推高調🙏 希望附近飼主看到",
  "推薦附近可急送的氧氣／物資資源：",
  "已轉發分享給同區毛孩社團！",
] as const;

export const GENERAL_QUICK_REPLIES = [
  "感謝分享，好實用！",
  "我家毛孩也有類似經驗～",
  "請問可以多分享一些細節嗎？",
] as const;

export interface CommunityBoardReply {
  id: string;
  body: string;
  nickname: string;
  createdAt: string;
  vet?: boolean;
  helpfulTag?: string;
}

export interface CommunityBoardPost {
  id: string;
  sample?: boolean;
  label?: string;
  title: string;
  body: string;
  category: BoardCategoryId;
  species: string;
  nickname: string;
  createdAt: string;
  region?: string;
  urgentTag?: string;
  urgencyNote?: string;
  photoRef?: string;
  resolved?: boolean;
  statusUpdate?: string;
  statusUpdatedAt?: string;
  boostCount?: number;
  boostedByMe?: boolean;
  isMine?: boolean;
  replies: CommunityBoardReply[];
}

/** Normalize legacy or shorthand category strings into the 4 clean community categories. */
export function normalizeBoardCategory(raw?: string): BoardCategoryId {
  const val = (raw || "").trim();
  if (val === "急需協助" || val === "緊急" || val === "緊急求助" || val === "緊急救助") {
    return "急需協助";
  }
  if (val === "寵物友善資訊" || val === "寵物友善" || val === "友善資訊") {
    return "寵物友善資訊";
  }
  if (val === "生活交流" || val === "行為" || val === "異寵" || val === "其他") {
    return "生活交流";
  }
  // Legacy: 照護經驗 / 照護 / 飲食 / 飲食營養 / 術後生活 / 老年安養
  return "照護經驗";
}

/** Pin unresolved "急需協助" posts to the top (newest first), followed by all other posts newest first. */
export function sortCommunityPosts(posts: CommunityBoardPost[]): CommunityBoardPost[] {
  return [...posts].sort((a, b) => {
    const aPinned = a.category === "急需協助" && !a.resolved ? 1 : 0;
    const bPinned = b.category === "急需協助" && !b.resolved ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function filterCommunityPosts(
  posts: CommunityBoardPost[],
  options: {
    category?: BoardCategoryId | "全部";
    query?: string;
    onlyUnresolvedUrgent?: boolean;
  }
): CommunityBoardPost[] {
  const q = (options.query || "").trim().toLowerCase();
  const filtered = posts.filter((post) => {
    if (options.category && options.category !== "全部" && post.category !== options.category) {
      return false;
    }
    if (options.onlyUnresolvedUrgent && (post.category !== "急需協助" || post.resolved)) {
      return false;
    }
    if (q) {
      const hay = [
        post.title,
        post.body,
        post.region || "",
        post.urgentTag || "",
        post.urgencyNote || "",
        post.statusUpdate || "",
        post.species,
        post.category,
        post.nickname,
      ]
        .join("\n")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return sortCommunityPosts(filtered);
}

/** Generate clean copy-paste share text for LINE / Threads / IG so neighbors can spread urgent requests fast. */
export function buildShareHelpText(post: CommunityBoardPost): string {
  const lines: string[] = [];
  if (post.category === "急需協助") {
    const prefix = post.resolved ? "✅【已解決・感謝大家】" : "⚠️【毛寶急需協助・求分享】";
    const loc = post.region ? `｜📍${post.region}` : "";
    lines.push(`${prefix}${loc}`);
  } else {
    const loc = post.region ? `｜📍${post.region}` : "";
    lines.push(`【毛寶交流區・${post.category}${loc}】`);
  }

  if (post.statusUpdate?.trim()) {
    lines.push(`-更新- ${post.statusUpdate.trim()}`);
  }
  lines.push(post.title);
  if (post.urgentTag || post.urgencyNote) {
    lines.push(
      [post.urgentTag ? `需求：${post.urgentTag}` : "", post.urgencyNote ? `時效：${post.urgencyNote}` : ""]
        .filter(Boolean)
        .join("｜")
    );
  }
  lines.push(post.body);
  lines.push(`— 來自 PawRelay 毛護接力・毛寶交流區（${post.species}・${post.nickname}）`);
  return lines.join("\n");
}

/** Format human-friendly relative timestamps for board posts and status updates. */
export function formatRelativePostTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso.slice(0, 10);
  const diff = Math.max(0, nowMs - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "剛剛";
  if (mins < 60) return `${mins} 分鐘前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  return iso.slice(0, 10);
}
