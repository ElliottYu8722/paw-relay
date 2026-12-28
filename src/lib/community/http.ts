import {
  adminDeletePost,
  adminHide,
  adminSetBadge,
  createInvite,
  createPost,
  deleteConversation,
  getPost,
  readPhoto,
  savePhoto,
  hashToken,
  joinInvite,
  listCareTasks,
  listInbox,
  listMessages,
  listPosts,
  publishCareTasks,
  markRead,
  postMessage,
  removeVet,
  replyPost,
  reportTarget,
  setClinicPrefs,
  setShare,
  updatePostStatus,
  type PetShare,
} from "./engine.ts";
import { sortInbox } from "./helpers.ts";
import type { HubStore } from "./store.ts";

const MAX_BODY = 800 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY) throw Object.assign(new Error("big"), { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw Object.assign(new Error("big"), { status: 413 });
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export async function handleCommunity(request: Request, options: { store: HubStore; adminToken: string }): Promise<Response> {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return json(403, { error: "這則沒有送出。" });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const now = Date.now();
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const tokenHash = token ? await hashToken(token) : "";
  let body: Record<string, unknown> = {};
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      body = await readJson(request);
    } catch (error) {
      const status = (error as { status?: number }).status === 413 ? 413 : 400;
      return json(status, { error: status === 413 ? "檔案太大，這則只保留文字。" : "內容讀不懂。" });
    }
  }

  try {
    if (path === "/api/chat/invites" && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        createInvite(state, {
          tokenHash,
          petId: String(body.petId || ""),
          petName: String(body.petName || ""),
          ownerName: String(body.ownerName || ""),
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/chat/join" && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        joinInvite(state, { tokenHash, code: String(body.code || ""), clinicName: String(body.clinicName || ""), now })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/chat/inbox" && request.method === "GET") {
      if (!tokenHash) return json(200, { conversations: [] });
      const rows = await options.store.transact((state) => ({ state, value: listInbox(state, tokenHash, now) }));
      return json(200, { conversations: sortInbox(rows.value) });
    }
    const messagesPath = path.match(/^\/api\/chat\/conversations\/([^/]+)\/messages$/);
    if (messagesPath && request.method === "GET") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) => listMessages(state, tokenHash, decodeURIComponent(messagesPath[1])));
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (messagesPath && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        postMessage(state, {
          tokenHash,
          conversationId: decodeURIComponent(messagesPath[1]),
          text: String(body.text || ""),
          image: body.image ? String(body.image) : undefined,
          photoId: body.photoId ? String(body.photoId) : undefined,
          imageNote: body.imageNote ? String(body.imageNote) : undefined,
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const readPath = path.match(/^\/api\/chat\/conversations\/([^/]+)\/read$/);
    if (readPath && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        markRead(state, { tokenHash, conversationId: decodeURIComponent(readPath[1]), at: String(body.at || new Date(now).toISOString()) })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const convPath = path.match(/^\/api\/chat\/conversations\/([^/]+)$/);
    if (convPath && request.method === "DELETE") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        deleteConversation(state, { tokenHash, conversationId: decodeURIComponent(convPath[1]) })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const removePath = path.match(/^\/api\/chat\/conversations\/([^/]+)\/remove-vet$/);
    if (removePath && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        removeVet(state, { tokenHash, conversationId: decodeURIComponent(removePath[1]) })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const sharePath = path.match(/^\/api\/chat\/conversations\/([^/]+)\/share$/);
    if (sharePath && request.method === "PUT") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        setShare(state, {
          tokenHash,
          conversationId: decodeURIComponent(sharePath[1]),
          share: (body.share as PetShare | null) ?? null,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/chat/clinic" && request.method === "PUT") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        setClinicPrefs(state, {
          tokenHash,
          clinicName: String(body.clinicName || ""),
          quickReplies: Array.isArray(body.quickReplies) ? body.quickReplies.map((item) => String(item)) : [],
          replyHours: String(body.replyHours || ""),
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/photos" && request.method === "POST") {
      const result = await options.store.transact((state) => savePhoto(state, { data: String(body.image || ""), now }));
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const photoPath = path.match(/^\/api\/photos\/([^/]+)$/);
    if (photoPath && request.method === "GET") {
      const result = await options.store.transact((state) => readPhoto(state, decodeURIComponent(photoPath[1])));
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/board/posts" && request.method === "GET") {
      const result = await options.store.transact((state) => ({
        state,
        value: listPosts(state, {
          sort: url.searchParams.get("sort") || "new",
          q: url.searchParams.get("q") || "",
          category: url.searchParams.get("category") || "",
          species: url.searchParams.get("species") || "",
        }),
      }));
      return json(200, result.value);
    }
    if (path === "/api/board/posts" && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        createPost(state, {
          tokenHash,
          title: String(body.title || ""),
          body: String(body.body || ""),
          category: String(body.category || ""),
          species: String(body.species || ""),
          nickname: String(body.nickname || ""),
          image: body.image ? String(body.image) : undefined,
          region: body.region ? String(body.region) : undefined,
          urgentTag: body.urgentTag ? String(body.urgentTag) : undefined,
          urgencyNote: body.urgencyNote ? String(body.urgencyNote) : undefined,
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const statusPath = path.match(/^\/api\/board\/posts\/([^/]+)\/status$/);
    if (statusPath && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        updatePostStatus(state, {
          tokenHash,
          postId: decodeURIComponent(statusPath[1]),
          resolved: typeof body.resolved === "boolean" ? body.resolved : undefined,
          statusUpdate: typeof body.statusUpdate === "string" ? body.statusUpdate : undefined,
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const postPath = path.match(/^\/api\/board\/posts\/([^/]+)$/);
    if (postPath && request.method === "GET") {
      const result = await options.store.transact((state) => getPost(state, decodeURIComponent(postPath[1])));
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const replyPath = path.match(/^\/api\/board\/posts\/([^/]+)\/replies$/);
    if (replyPath && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        replyPost(state, {
          tokenHash,
          postId: decodeURIComponent(replyPath[1]),
          body: String(body.body || ""),
          nickname: String(body.nickname || ""),
          image: body.image ? String(body.image) : undefined,
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/board/report" && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        reportTarget(state, {
          tokenHash,
          postId: body.postId ? String(body.postId) : undefined,
          replyId: body.replyId ? String(body.replyId) : undefined,
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const adminOk = sameSecret(options.adminToken, String(request.headers.get("x-board-admin") || ""));
    if (path === "/api/board/admin/badge" && request.method === "POST") {
      const target = String(body.token || "");
      const targetHash = target ? await hashToken(target) : "";
      const result = await options.store.transact((state) =>
        adminSetBadge(state, { adminOk: Boolean(options.adminToken) && adminOk, tokenHash: targetHash, grant: body.grant !== false })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/board/admin/hide" && request.method === "POST") {
      const result = await options.store.transact((state) =>
        adminHide(state, {
          adminOk: Boolean(options.adminToken) && adminOk,
          postId: body.postId ? String(body.postId) : undefined,
          replyId: body.replyId ? String(body.replyId) : undefined,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    const adminDelete = path.match(/^\/api\/board\/admin\/posts\/([^/]+)$/);
    if (adminDelete && request.method === "DELETE") {
      const result = await options.store.transact((state) =>
        adminDeletePost(state, { adminOk: Boolean(options.adminToken) && adminOk, postId: decodeURIComponent(adminDelete[1]) })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path === "/api/care/tasks" && request.method === "GET") {
      if (!tokenHash) return json(200, { tasks: [] });
      const result = await options.store.transact((state) => ({ state, value: listCareTasks(state, tokenHash) }));
      return json(200, result.value);
    }
    if (path === "/api/care/tasks" && request.method === "POST") {
      if (!tokenHash) return json(401, { error: "這台裝置還沒有留言身分。" });
      const result = await options.store.transact((state) =>
        publishCareTasks(state, {
          tokenHash,
          conversationId: String(body.conversationId || ""),
          note: String(body.note || ""),
          tasks: Array.isArray(body.tasks) ? (body.tasks as { kind?: string; title?: string; due?: string }[]) : [],
          now,
        })
      );
      return result.ok ? json(200, result.value) : json(result.status, { error: result.error });
    }
    if (path.startsWith("/api/chat") || path.startsWith("/api/board") || path.startsWith("/api/photos") || path.startsWith("/api/care")) {
      return json(404, { error: "沒有這個功能。" });
    }
    return json(404, { error: "沒有這個功能。" });
  } catch {
    return json(500, { error: "留言暫時不能用。" });
  }
}
