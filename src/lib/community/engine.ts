import { titleFromVet } from "../carePlan.ts";
import { matchingRedRules } from "./etiquette.ts";
import { DEFAULT_QUICK_REPLIES } from "./helpers.ts";
import { cleanPublicText, dataUrlBytes, spamReason } from "./privacy.ts";

export const IMAGE_MAX_BYTES = 500 * 1024;
export const TEXT_MAX = 2000;
export const TITLE_MAX = 80;
export const BODY_MAX = 4000;
export const REPORT_HIDE_AT = 3;
export const CATEGORIES = [
  "急需協助",
  "照護經驗",
  "生活交流",
  "寵物友善資訊",
  "飲食",
  "行為",
  "照護",
  "異寵",
  "其他",
] as const;
export const SPECIES = ["貓", "犬", "兔", "鳥", "鼠", "其他"] as const;

export interface Participant {
  tokenHash: string;
  role: "owner" | "vet";
  displayName: string;
  lastReadAt: string;
}

export interface PetShare {
  profile?: { name: string; species: string; ageYears: string; weightKg: string; sex: string; neutered: string; breed?: string };
  labs?: { name: string; value: string; unit: string; critical: boolean; date: string }[];
  prevention?: { label: string; dateGiven: string; nextDue: string }[];
  meds?: { name: string; route: string; status: string }[];
  triage?: { level: string; title: string; at: string };
  daily?: { level: string; text: string; at: string };
  folders?: {
    name: string;
    status: "open" | "closed";
    entries: { id: string; at: string; title: string; detail: string; alert: boolean; photoRef?: string }[];
    trend: { date: string; weightKg: number | null }[];
  }[];
}

export interface Conversation {
  id: string;
  petId: string;
  petName: string;
  clinicName: string;
  ownerName: string;
  createdAt: string;
  replyHours: string;
  participants: Participant[];
  share: PetShare | null;
}

export interface ClinicPrefs {
  clinicName: string;
  quickReplies: string[];
  replyHours: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderRole: "owner" | "vet";
  senderName: string;
  text: string;
  image?: string;
  photoId?: string;
  createdAt: string;
  imageNote?: string;
}

export interface Invite {
  code: string;
  petId: string;
  petName: string;
  ownerName: string;
  ownerTokenHash: string;
  createdAt: string;
}

export interface BoardPost {
  id: string;
  title: string;
  body: string;
  category: string;
  species: string;
  nickname: string;
  tokenHash: string;
  image?: string;
  createdAt: string;
  hidden: boolean;
  reports: string[];
  imageNote?: string;
  region?: string;
  urgentTag?: string;
  urgencyNote?: string;
  resolved?: boolean;
  statusUpdate?: string;
  statusUpdatedAt?: string;
}

export interface BoardReply {
  id: string;
  postId: string;
  body: string;
  nickname: string;
  tokenHash: string;
  image?: string;
  createdAt: string;
  hidden: boolean;
  reports: string[];
  imageNote?: string;
}

export interface StoredPhoto {
  id: string;
  data: string;
  at: string;
}

export interface RemoteCareTask {
  id: string;
  conversationId: string;
  petId: string;
  kind: "med" | "watch" | "revisit";
  title: string;
  due: string;
  createdAt: string;
  doneDates: string[];
}

export interface HubState {
  invites: Invite[];
  conversations: Conversation[];
  messages: ChatMessage[];
  clinics: ClinicPrefs[];
  posts: BoardPost[];
  replies: BoardReply[];
  badges: string[];
  photos: StoredPhoto[];
  careTasks: RemoteCareTask[];
  hits: { key: string; at: number }[];
}

export function emptyHub(): HubState {
  return { invites: [], conversations: [], messages: [], clinics: [], posts: [], replies: [], badges: [], photos: [], careTasks: [], hits: [] };
}

export function normalizeHub(raw: Partial<HubState> | null | undefined): HubState {
  const base = emptyHub();
  if (!raw) return base;
  return {
    invites: raw.invites ?? [],
    conversations: raw.conversations ?? [],
    messages: raw.messages ?? [],
    clinics: raw.clinics ?? [],
    posts: raw.posts ?? [],
    replies: raw.replies ?? [],
    badges: raw.badges ?? [],
    photos: raw.photos ?? [],
    careTasks: raw.careTasks ?? [],
    hits: raw.hits ?? [],
  };
}

export const PHOTO_ON_PHONE = "照片在飼主手機上，請飼主當面出示";

export function savePhoto(state: HubState, input: { data: string; now: number }): Out<{ id: string }> {
  if (!input.data.startsWith("data:image/") || dataUrlBytes(input.data) > IMAGE_MAX_BYTES) {
    return fail(state, 413, PHOTO_ON_PHONE);
  }
  const next = hit(state, "photo:public", input.now, 30, 60_000);
  if (!next) return fail(state, 429, "照片太多了，請稍後再傳。");
  const photo: StoredPhoto = { id: randomId(16), data: input.data, at: new Date(input.now).toISOString() };
  return pass({ ...next, photos: [...next.photos, photo].slice(-40) }, { id: photo.id });
}

export function readPhoto(state: HubState, id: string): Out<{ image: string }> {
  const photo = state.photos.find((item) => item.id === id);
  if (!photo) return fail(state, 404, "找不到這張照片。");
  return pass(state, { image: photo.data });
}

export function randomId(bytes = 16): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let bin = "";
  for (const byte of buf) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Ok<T> = { ok: true; state: HubState; value: T };
type Err = { ok: false; state: HubState; status: number; error: string };
type Out<T> = Ok<T> | Err;

function fail(state: HubState, status: number, error: string): Err {
  return { ok: false, state, status, error };
}

function pass<T>(state: HubState, value: T): Ok<T> {
  return { ok: true, state, value };
}

function hit(state: HubState, key: string, now: number, limit: number, windowMs: number): HubState | null {
  const hits = state.hits.filter((item) => now - item.at < 60 * 60 * 1000);
  const recent = hits.filter((item) => item.key === key && now - item.at < windowMs);
  if (recent.length >= limit) return null;
  return { ...state, hits: [...hits, { key, at: now }] };
}

function member(conversation: Conversation, tokenHash: string): Participant | undefined {
  return conversation.participants.find((item) => item.tokenHash === tokenHash);
}

function clinicOf(state: HubState, clinicName: string): ClinicPrefs {
  return (
    state.clinics.find((item) => item.clinicName === clinicName) ?? {
      clinicName,
      quickReplies: [...DEFAULT_QUICK_REPLIES],
      replyHours: "",
    }
  );
}

function keepImage(state: HubState, image: string | undefined): { image?: string; note?: string } {
  if (!image) return {};
  const stored =
    state.messages.filter((item) => item.image).length +
    state.posts.filter((item) => item.image).length +
    state.replies.filter((item) => item.image).length;
  if (!image.startsWith("data:image/") || dataUrlBytes(image) > IMAGE_MAX_BYTES || stored >= 24) {
    return { note: "照片超過限制，這則只留下文字。" };
  }
  return { image };
}

export function createInvite(
  state: HubState,
  input: { tokenHash: string; petId: string; petName: string; ownerName: string; now: number }
): Out<{ code: string; path: string }> {
  if (!input.tokenHash || !input.petId || !input.petName.trim()) return fail(state, 400, "請先選一隻毛孩。");
  const code = randomId(16);
  const invite: Invite = {
    code,
    petId: input.petId,
    petName: input.petName.trim().slice(0, 40),
    ownerName: input.ownerName.trim().slice(0, 40) || "飼主",
    ownerTokenHash: input.tokenHash,
    createdAt: new Date(input.now).toISOString(),
  };
  return pass({ ...state, invites: [...state.invites, invite] }, { code, path: `/?join=${code}` });
}

export function joinInvite(
  state: HubState,
  input: { tokenHash: string; code: string; clinicName: string; now: number }
): Out<{ conversationId: string }> {
  const invite = state.invites.find((item) => item.code === input.code.trim());
  if (!invite) return fail(state, 404, "找不到這個邀請碼。");
  const clinicName = input.clinicName.trim().slice(0, 40);
  if (!clinicName) return fail(state, 400, "請寫院所名稱。");
  if (input.tokenHash === invite.ownerTokenHash) return fail(state, 400, "請用另一台裝置，以院所身份加入。");
  const existing = state.conversations.find(
    (item) => item.petId === invite.petId && item.clinicName === clinicName && member(item, invite.ownerTokenHash)?.role === "owner"
  );
  const nowIso = new Date(input.now).toISOString();
  if (existing) {
    if (member(existing, input.tokenHash)) return pass(state, { conversationId: existing.id });
    const conversations = state.conversations.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            participants: [...item.participants, { tokenHash: input.tokenHash, role: "vet" as const, displayName: clinicName, lastReadAt: nowIso }],
          }
        : item
    );
    return pass({ ...state, conversations }, { conversationId: existing.id });
  }
  const conversation: Conversation = {
    id: `c_${randomId(9)}`,
    petId: invite.petId,
    petName: invite.petName,
    clinicName,
    ownerName: invite.ownerName,
    createdAt: nowIso,
    replyHours: clinicOf(state, clinicName).replyHours,
    share: null,
    participants: [
      { tokenHash: invite.ownerTokenHash, role: "owner", displayName: invite.ownerName, lastReadAt: nowIso },
      { tokenHash: input.tokenHash, role: "vet", displayName: clinicName, lastReadAt: nowIso },
    ],
  };
  return pass({ ...state, conversations: [...state.conversations, conversation] }, { conversationId: conversation.id });
}

export interface InboxRow {
  id: string;
  petId: string;
  petName: string;
  clinicName: string;
  ownerName: string;
  role: "owner" | "vet";
  unread: number;
  lastText: string;
  lastAt: string;
  lastSenderRole: "owner" | "vet" | "";
  replyHours: string;
  waitingMs: number;
  urgent: boolean;
}

export function listInbox(state: HubState, tokenHash: string, now: number): InboxRow[] {
  return state.conversations
    .filter((item) => member(item, tokenHash))
    .map((item) => {
      const self = member(item, tokenHash)!;
      const msgs = state.messages.filter((message) => message.conversationId === item.id);
      const last = msgs[msgs.length - 1];
      const unread = msgs.filter((message) => message.senderRole !== self.role && message.createdAt > self.lastReadAt).length;
      const latestOwner = [...msgs].reverse().find((message) => message.senderRole === "owner");
      const unanswered = last?.senderRole === "owner";
      const urgent = Boolean(unanswered && latestOwner && matchingRedRules(latestOwner.text).length);
      const waitingMs = unanswered && last ? Math.max(0, now - Date.parse(last.createdAt)) : 0;
      return {
        id: item.id,
        petId: item.petId,
        petName: item.petName,
        clinicName: item.clinicName,
        ownerName: item.ownerName,
        role: self.role,
        unread,
        lastText: last?.text || "",
        lastAt: last?.createdAt || item.createdAt,
        lastSenderRole: last?.senderRole || "",
        replyHours: item.replyHours,
        waitingMs,
        urgent,
      };
    });
}

export function listMessages(state: HubState, tokenHash: string, conversationId: string): Out<{
  conversation: {
    id: string;
    petName: string;
    clinicName: string;
    ownerName: string;
    role: "owner" | "vet";
    replyHours: string;
    share: PetShare | null;
    quickReplies: string[];
  };
  messages: (ChatMessage & { read: boolean })[];
}> {
  const conversation = state.conversations.find((item) => item.id === conversationId);
  if (!conversation || !member(conversation, tokenHash)) return fail(state, 404, "沒有這則對話。");
  const self = member(conversation, tokenHash)!;
  const others = conversation.participants.filter((item) => item.role !== self.role);
  const messages = state.messages
    .filter((item) => item.conversationId === conversationId)
    .map((item) => ({
      ...item,
      read: others.length > 0 && others.every((person) => person.lastReadAt >= item.createdAt),
    }));
  return pass(state, {
    conversation: {
      id: conversation.id,
      petName: conversation.petName,
      clinicName: conversation.clinicName,
      ownerName: conversation.ownerName,
      role: self.role,
      replyHours: conversation.replyHours,
      share: self.role === "vet" ? conversation.share : conversation.share,
      quickReplies: clinicOf(state, conversation.clinicName).quickReplies,
    },
    messages,
  });
}

export function postMessage(
  state: HubState,
  input: { tokenHash: string; conversationId: string; text: string; image?: string; photoId?: string; imageNote?: string; now: number }
): Out<{ message: ChatMessage; warning?: string }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || !member(conversation, input.tokenHash)) return fail(state, 404, "沒有這則對話。");
  const self = member(conversation, input.tokenHash)!;
  const text = input.text.trim().slice(0, TEXT_MAX);
  const photoId = input.photoId && state.photos.some((item) => item.id === input.photoId) ? input.photoId : undefined;
  const image = photoId ? {} : keepImage(state, input.image);
  const imageNote = input.imageNote || image.note;
  if (!text && !image.image && !photoId) {
    return fail(state, 400, imageNote || "請寫一些文字。");
  }
  const blocked = spamReason(text);
  if (blocked) return fail(state, 400, blocked);
  const next = hit(state, `chat:${input.tokenHash}`, input.now, 20, 60_000);
  if (!next) return fail(state, 429, "訊息太密了，請稍後再送。");
  const message: ChatMessage = {
    id: `m_${randomId(9)}`,
    conversationId: conversation.id,
    senderRole: self.role,
    senderName: self.displayName,
    text,
    image: image.image,
    photoId,
    imageNote,
    createdAt: new Date(input.now).toISOString(),
  };
  const messages = [...next.messages, message].filter((item) => {
    const siblings = [...next.messages, message].filter((row) => row.conversationId === item.conversationId);
    return siblings.indexOf(item) >= siblings.length - 200;
  });
  return pass({ ...next, messages }, { message, warning: image.note });
}

export function markRead(state: HubState, input: { tokenHash: string; conversationId: string; at: string }): Out<{ ok: true }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || !member(conversation, input.tokenHash)) return fail(state, 404, "沒有這則對話。");
  const conversations = state.conversations.map((item) =>
    item.id !== conversation.id
      ? item
      : {
          ...item,
          participants: item.participants.map((person) =>
            person.tokenHash === input.tokenHash ? { ...person, lastReadAt: input.at || person.lastReadAt } : person
          ),
        }
  );
  return pass({ ...state, conversations }, { ok: true });
}

export function deleteConversation(state: HubState, input: { tokenHash: string; conversationId: string }): Out<{ ok: true }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || !member(conversation, input.tokenHash)) return fail(state, 404, "沒有這則對話。");
  if (member(conversation, input.tokenHash)?.role !== "owner") return fail(state, 403, "只有飼主可以刪除對話。");
  return pass(
    {
      ...state,
      conversations: state.conversations.filter((item) => item.id !== conversation.id),
      messages: state.messages.filter((item) => item.conversationId !== conversation.id),
    },
    { ok: true }
  );
}

export function removeVet(state: HubState, input: { tokenHash: string; conversationId: string }): Out<{ ok: true }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || !member(conversation, input.tokenHash)) return fail(state, 404, "沒有這則對話。");
  if (member(conversation, input.tokenHash)?.role !== "owner") return fail(state, 403, "只有飼主可以移出院所。");
  const conversations = state.conversations.map((item) =>
    item.id === conversation.id ? { ...item, participants: item.participants.filter((person) => person.role !== "vet") } : item
  );
  return pass({ ...state, conversations }, { ok: true });
}

export function setShare(state: HubState, input: { tokenHash: string; conversationId: string; share: PetShare | null }): Out<{ ok: true }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || member(conversation, input.tokenHash)?.role !== "owner") return fail(state, 403, "只有飼主可以授權。");
  const conversations = state.conversations.map((item) => (item.id === conversation.id ? { ...item, share: input.share } : item));
  return pass({ ...state, conversations }, { ok: true });
}

export function setClinicPrefs(
  state: HubState,
  input: { tokenHash: string; clinicName: string; quickReplies: string[]; replyHours: string }
): Out<ClinicPrefs> {
  const clinicName = input.clinicName.trim();
  const allowed = state.conversations.some((item) => item.clinicName === clinicName && member(item, input.tokenHash)?.role === "vet");
  if (!allowed) return fail(state, 403, "只有這間院所的獸醫師可以改。");
  const prefs: ClinicPrefs = {
    clinicName,
    quickReplies: input.quickReplies.map((item) => item.trim()).filter(Boolean).slice(0, 12).map((item) => item.slice(0, 80)),
    replyHours: input.replyHours.trim().slice(0, 80),
  };
  const clinics = [...state.clinics.filter((item) => item.clinicName !== clinicName), prefs];
  const conversations = state.conversations.map((item) => (item.clinicName === clinicName ? { ...item, replyHours: prefs.replyHours } : item));
  return pass({ ...state, clinics, conversations }, prefs);
}

export function createPost(
  state: HubState,
  input: {
    tokenHash: string;
    title: string;
    body: string;
    category: string;
    species: string;
    nickname: string;
    image?: string;
    region?: string;
    urgentTag?: string;
    urgencyNote?: string;
    now: number;
  }
): Out<{ post: ReturnType<typeof publicPost>; removed: string[]; warning?: string }> {
  const titleClean = cleanPublicText(input.title);
  const bodyClean = cleanPublicText(input.body);
  if (titleClean.blocked) return fail(state, 400, titleClean.blocked);
  if (bodyClean.blocked) return fail(state, 400, bodyClean.blocked);
  const title = titleClean.text.slice(0, TITLE_MAX);
  const body = bodyClean.text.slice(0, BODY_MAX);
  if (!title || !body) return fail(state, 400, "請寫標題和內容。");
  if (!CATEGORIES.includes(input.category as (typeof CATEGORIES)[number])) return fail(state, 400, "請選分類。");
  if (!SPECIES.includes(input.species as (typeof SPECIES)[number])) return fail(state, 400, "請選物種。");
  const region = input.region ? cleanPublicText(input.region).text.slice(0, 40) : undefined;
  const urgentTag = input.urgentTag ? input.urgentTag.trim().slice(0, 32) : undefined;
  const urgencyNote = input.urgencyNote ? cleanPublicText(input.urgencyNote).text.slice(0, 60) : undefined;
  const image = keepImage(state, input.image);
  const next = hit(state, `post:${input.tokenHash}`, input.now, 6, 10 * 60_000);
  if (!next) return fail(state, 429, "貼文太密了，請稍後再發。");
  const post: BoardPost = {
    id: `p_${randomId(9)}`,
    title,
    body,
    category: input.category,
    species: input.species,
    nickname: input.nickname.trim().slice(0, 24) || "訪客",
    tokenHash: input.tokenHash,
    image: image.image,
    imageNote: image.note,
    region: region || undefined,
    urgentTag: urgentTag || undefined,
    urgencyNote: urgencyNote || undefined,
    resolved: false,
    createdAt: new Date(input.now).toISOString(),
    hidden: false,
    reports: [],
  };
  return pass({ ...next, posts: [...next.posts, post].slice(-200) }, {
    post: publicPost(next, post),
    removed: [...titleClean.removed, ...bodyClean.removed],
    warning: image.note,
  });
}

export function updatePostStatus(
  state: HubState,
  input: {
    tokenHash: string;
    postId: string;
    resolved?: boolean;
    statusUpdate?: string;
    now: number;
  }
): Out<{ post: ReturnType<typeof publicPost>; removed: string[] }> {
  const post = state.posts.find((item) => item.id === input.postId && !item.hidden);
  if (!post) return fail(state, 404, "找不到這則貼文。");
  if (post.tokenHash !== input.tokenHash) return fail(state, 403, "只有原發文裝置可以更新這則貼文進度。");
  const updateClean = input.statusUpdate !== undefined ? cleanPublicText(input.statusUpdate) : null;
  if (updateClean?.blocked) return fail(state, 400, updateClean.blocked);
  const updated: BoardPost = {
    ...post,
    resolved: input.resolved !== undefined ? Boolean(input.resolved) : post.resolved,
    statusUpdate:
      updateClean !== null ? updateClean.text.slice(0, 300) || undefined : post.statusUpdate,
    statusUpdatedAt: new Date(input.now).toISOString(),
  };
  const nextState: HubState = {
    ...state,
    posts: state.posts.map((item) => (item.id === post.id ? updated : item)),
  };
  return pass(nextState, {
    post: publicPost(nextState, updated),
    removed: updateClean?.removed || [],
  });
}

function publicPost(state: HubState, post: BoardPost) {
  const { tokenHash: _hidden, reports: _reports, ...rest } = post;
  return { ...rest, vet: state.badges.includes(post.tokenHash), reports: post.reports.length };
}

export function listPosts(
  state: HubState,
  query: { sort?: string; q?: string; category?: string; species?: string }
): { posts: ReturnType<typeof publicPost>[] } {
  const q = (query.q || "").trim().toLowerCase();
  let posts = state.posts.filter((item) => !item.hidden);
  if (query.category) posts = posts.filter((item) => item.category === query.category);
  if (query.species) posts = posts.filter((item) => item.species === query.species);
  if (q) {
    posts = posts.filter((item) =>
      `${item.title}\n${item.body}\n${item.nickname}\n${item.region || ""}\n${item.urgentTag || ""}`
        .toLowerCase()
        .includes(q)
    );
  }
  const replyCount = (id: string) => state.replies.filter((item) => item.postId === id && !item.hidden).length;
  posts.sort((a, b) => {
    const aUrgentOpen = a.category === "急需協助" && !a.resolved ? 1 : 0;
    const bUrgentOpen = b.category === "急需協助" && !b.resolved ? 1 : 0;
    if (aUrgentOpen !== bUrgentOpen) return bUrgentOpen - aUrgentOpen;
    if (query.sort === "replies") {
      const diff = replyCount(b.id) - replyCount(a.id);
      if (diff) return diff;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
  return {
    posts: posts.map((item) => {
      const latest = [...state.replies].reverse().find((reply) => reply.postId === item.id && !reply.hidden);
      return {
        ...publicPost(state, item),
        replies: replyCount(item.id),
        latestReply: latest ? { nickname: latest.nickname, body: latest.body, vet: state.badges.includes(latest.tokenHash) } : null,
      };
    }),
  };
}

export function getPost(state: HubState, id: string): Out<{ post: ReturnType<typeof publicPost> & { replies: number }; replies: object[] }> {
  const post = state.posts.find((item) => item.id === id && !item.hidden);
  if (!post) return fail(state, 404, "找不到這則貼文。");
  const replies = state.replies
    .filter((item) => item.postId === id && !item.hidden)
    .map((item) => ({
      id: item.id,
      postId: item.postId,
      body: item.body,
      nickname: item.nickname,
      createdAt: item.createdAt,
      image: item.image,
      imageNote: item.imageNote,
      vet: state.badges.includes(item.tokenHash),
      reports: item.reports.length,
    }));
  return pass(state, { post: { ...publicPost(state, post), replies: replies.length }, replies });
}

export function replyPost(
  state: HubState,
  input: { tokenHash: string; postId: string; body: string; nickname: string; image?: string; now: number }
): Out<{ reply: object; removed: string[]; warning?: string }> {
  const post = state.posts.find((item) => item.id === input.postId && !item.hidden);
  if (!post) return fail(state, 404, "找不到這則貼文。");
  const cleaned = cleanPublicText(input.body);
  if (cleaned.blocked) return fail(state, 400, cleaned.blocked);
  const body = cleaned.text.slice(0, TEXT_MAX);
  const image = keepImage(state, input.image);
  if (!body && !image.image) return fail(state, 400, image.note || "請寫回覆。");
  const next = hit(state, `reply:${input.tokenHash}`, input.now, 12, 10 * 60_000);
  if (!next) return fail(state, 429, "回覆太密了，請稍後再送。");
  const reply: BoardReply = {
    id: `r_${randomId(9)}`,
    postId: post.id,
    body,
    nickname: input.nickname.trim().slice(0, 24) || "訪客",
    tokenHash: input.tokenHash,
    image: image.image,
    imageNote: image.note,
    createdAt: new Date(input.now).toISOString(),
    hidden: false,
    reports: [],
  };
  return pass({ ...next, replies: [...next.replies, reply] }, {
    reply: { id: reply.id, body: reply.body, nickname: reply.nickname, createdAt: reply.createdAt, vet: next.badges.includes(input.tokenHash) },
    removed: cleaned.removed,
    warning: image.note,
  });
}

function hideIfNeeded<T extends { hidden: boolean; reports: string[] }>(item: T, tokenHash: string): T {
  if (item.reports.includes(tokenHash)) return item;
  const reports = [...item.reports, tokenHash];
  return { ...item, reports, hidden: reports.length >= REPORT_HIDE_AT };
}

export function reportTarget(
  state: HubState,
  input: { tokenHash: string; postId?: string; replyId?: string; now: number }
): Out<{ hidden: boolean }> {
  const next = hit(state, `report:${input.tokenHash}`, input.now, 10, 60 * 60_000);
  if (!next) return fail(state, 429, "檢舉太多次了，請稍後。");
  if (input.replyId) {
    const reply = next.replies.find((item) => item.id === input.replyId);
    if (!reply) return fail(next, 404, "找不到這則回覆。");
    const updated = hideIfNeeded(reply, input.tokenHash);
    return pass({ ...next, replies: next.replies.map((item) => (item.id === reply.id ? updated : item)) }, { hidden: updated.hidden });
  }
  const post = next.posts.find((item) => item.id === input.postId);
  if (!post) return fail(next, 404, "找不到這則貼文。");
  const updated = hideIfNeeded(post, input.tokenHash);
  return pass({ ...next, posts: next.posts.map((item) => (item.id === post.id ? updated : item)) }, { hidden: updated.hidden });
}

export function adminSetBadge(state: HubState, input: { adminOk: boolean; tokenHash: string; grant: boolean }): Out<{ vet: boolean }> {
  if (!input.adminOk) return fail(state, 403, "管理員密碼不對，或尚未設定。沒有人會顯示獸醫師標示。");
  const badges = input.grant ? [...new Set([...state.badges, input.tokenHash])] : state.badges.filter((item) => item !== input.tokenHash);
  return pass({ ...state, badges }, { vet: input.grant });
}

export function adminHide(state: HubState, input: { adminOk: boolean; postId?: string; replyId?: string }): Out<{ ok: true }> {
  if (!input.adminOk) return fail(state, 403, "管理員密碼不對，或尚未設定。");
  if (input.replyId) {
    return pass(
      { ...state, replies: state.replies.map((item) => (item.id === input.replyId ? { ...item, hidden: true } : item)) },
      { ok: true }
    );
  }
  return pass(
    { ...state, posts: state.posts.map((item) => (item.id === input.postId ? { ...item, hidden: true } : item)) },
    { ok: true }
  );
}

const TASK_KINDS = new Set(["med", "watch", "revisit"]);

export function publishCareTasks(
  state: HubState,
  input: {
    tokenHash: string;
    conversationId: string;
    note: string;
    tasks: { kind?: string; title?: string; due?: string }[];
    now: number;
  }
): Out<{ tasks: RemoteCareTask[] }> {
  const conversation = state.conversations.find((item) => item.id === input.conversationId);
  if (!conversation || !member(conversation, input.tokenHash)) return fail(state, 404, "沒有這則對話。");
  if (member(conversation, input.tokenHash)?.role !== "vet") return fail(state, 403, "只有獸醫師能送出待辦。");
  const note = String(input.note || "");
  const created: RemoteCareTask[] = [];
  for (const item of input.tasks.slice(0, 12)) {
    const title = String(item.title || "").trim().slice(0, 40);
    const kind = String(item.kind || "");
    if (!TASK_KINDS.has(kind) || !titleFromVet(title, note)) continue;
    created.push({
      id: randomId(12),
      conversationId: conversation.id,
      petId: conversation.petId,
      kind: kind as RemoteCareTask["kind"],
      title,
      due: String(item.due || "").slice(0, 10),
      createdAt: new Date(input.now).toISOString(),
      doneDates: [],
    });
  }
  if (!created.length) return fail(state, 400, "沒有可送出的待辦。");
  return pass({ ...state, careTasks: [...state.careTasks, ...created].slice(-200) }, { tasks: created });
}

export function listCareTasks(state: HubState, tokenHash: string): { tasks: RemoteCareTask[] } {
  if (!tokenHash) return { tasks: [] };
  const allowed = new Set(state.conversations.filter((item) => member(item, tokenHash)).map((item) => item.id));
  return { tasks: state.careTasks.filter((item) => allowed.has(item.conversationId)) };
}

export function adminDeletePost(state: HubState, input: { adminOk: boolean; postId: string }): Out<{ ok: true }> {
  if (!input.adminOk) return fail(state, 403, "管理員密碼不對，或尚未設定。");
  return pass(
    {
      ...state,
      posts: state.posts.filter((item) => item.id !== input.postId),
      replies: state.replies.filter((item) => item.postId !== input.postId),
    },
    { ok: true }
  );
}
