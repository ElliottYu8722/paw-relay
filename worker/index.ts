import { clientIpFromHeaders, proxyAiRequest } from "../src/lib/ai/proxy.ts";
import { createD1CloudStore, type D1Database } from "../src/lib/cloud/d1.ts";
import { handleCloud } from "../src/lib/cloud/http.ts";
import { fallbackCloudStore } from "../src/lib/cloud/store.ts";

export interface ChatBinding {
  idFromName(name: string): string;
  get(id: string): { fetch(request: Request): Promise<Response> };
}

export interface R2ObjectLike {
  body: ReadableStream | ArrayBuffer | string;
  httpMetadata?: { contentType?: string };
  size?: number;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectLike | null>;
}

export interface WorkerEnv {
  ASSETS: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  GEMINI_API_KEY?: string;
  GEMINI_UPSTREAM?: string;
  BOARD_ADMIN_TOKEN?: string;
  CHAT?: ChatBinding;
  DB?: D1Database;
  MEDIA?: R2BucketLike;
}

export { CommunityHub } from "./hub.ts";

const FALLBACK = "AI 暫時不能用，請直接點清單。";

function jsonError(status: number): Response {
  return new Response(JSON.stringify({ error: FALLBACK }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function routePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

/** POST /api/ai 轉送 Gemini。其他 /api 拒絕。頁面交給靜態資源。 */
export async function handleWorkerRequest(request: Request, env: WorkerEnv, fetchImpl?: typeof fetch): Promise<Response> {
  const path = routePath(new URL(request.url).pathname);
  if (path === "/api/ai") {
    if (request.method !== "POST") return jsonError(405);
    return proxyAiRequest(request, {
      apiKey: env.GEMINI_API_KEY || "",
      upstream: env.GEMINI_UPSTREAM,
      ip: clientIpFromHeaders(request.headers),
      fetchImpl,
    });
  }
  if (path === "/api/cloud/media" && request.method === "POST") {
    if (!env.MEDIA) {
      return new Response(JSON.stringify({ error: "尚未綁定 R2 媒體儲存空間，已改用本機儲存。" }), {
        status: 501,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const contentType = request.headers.get("content-type") || "application/octet-stream";
    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 50 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: "檔案大小須介於 1B 至 50MB 之間。" }), {
        status: 413,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const key = `media-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await env.MEDIA.put(key, buf, { httpMetadata: { contentType } });
    return new Response(
      JSON.stringify({
        key,
        url: `/api/cloud/media/${key}`,
        contentType,
        size: buf.byteLength,
      }),
      { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
  const mediaMatch = path.match(/^\/api\/cloud\/media\/([a-zA-Z0-9._-]+)$/);
  if (mediaMatch && request.method === "GET") {
    if (!env.MEDIA) {
      return new Response(JSON.stringify({ error: "媒體儲存空間未啟用。" }), {
        status: 404,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const obj = await env.MEDIA.get(mediaMatch[1]);
    if (!obj) return new Response("Not Found", { status: 404 });
    return new Response(obj.body as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }
  if (path.startsWith("/api/cloud")) {
    if (env.DB) return handleCloud(request, createD1CloudStore(env.DB));
    if (env.CHAT) {
      const stub = env.CHAT.get(env.CHAT.idFromName("community"));
      return stub.fetch(request);
    }
    return handleCloud(request, fallbackCloudStore());
  }
  if (path.startsWith("/api/chat") || path.startsWith("/api/board") || path.startsWith("/api/photos") || path.startsWith("/api/care")) {
    if (!env.CHAT) {
      return new Response(JSON.stringify({ error: "留言服務暫時不能用。" }), {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
    const stub = env.CHAT.get(env.CHAT.idFromName("community"));
    return stub.fetch(request);
  }
  if (path.startsWith("/api/")) return jsonError(404);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("method", { status: 405 });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleWorkerRequest(request, env);
  },
};
