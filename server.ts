import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { forwardAi, MAX_BODY_BYTES, rejectAiEarly } from "./src/lib/ai/proxy.ts";
import { handleCloud } from "./src/lib/cloud/http.ts";
import { createMemoryCloudStore, normalizeSnapshot } from "./src/lib/cloud/store.ts";
import type { CloudSnapshot } from "./src/lib/cloud/types.ts";
import { handleCommunity } from "./src/lib/community/http.ts";
import { normalizeHub, type HubState } from "./src/lib/community/engine.ts";
import { memoryStore } from "./src/lib/community/store.ts";

const PORT = Number(process.env.PORT || 41773);
const DIST = resolve("out");
const CHAT_FILE = resolve(".chat-dev.json");
const CLOUD_FILE = resolve(".cloud-dev.json");

function loadChatFile(): HubState | undefined {
  if (!existsSync(CHAT_FILE)) return undefined;
  try {
    return normalizeHub(JSON.parse(readFileSync(CHAT_FILE, "utf8")) as HubState);
  } catch {
    return undefined;
  }
}

function loadCloudFile(): CloudSnapshot | null {
  if (!existsSync(CLOUD_FILE)) return null;
  try {
    return normalizeSnapshot(JSON.parse(readFileSync(CLOUD_FILE, "utf8")) as CloudSnapshot);
  } catch {
    return null;
  }
}

const cloudStore = createMemoryCloudStore({
  snapshot: loadCloudFile(),
  now: Date.now(),
  onChange(snapshot) {
    try {
      writeFileSync(CLOUD_FILE, JSON.stringify(snapshot));
    } catch {
      // 寫不了檔就留在記憶體，本機雲端收件匣仍可用。
    }
  },
});

const chatStore = memoryStore(loadChatFile(), (state) => {
  try {
    writeFileSync(CHAT_FILE, JSON.stringify(state));
  } catch {
    // 寫不了檔就留在記憶體，本機仍可對話。
  }
});

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function headersFrom(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  return headers;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("too big"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function writeNode(res: ServerResponse, response: Response) {
  const raw = Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status, {
    "Content-Type": response.headers.get("content-type") || "application/json; charset=utf-8",
    "Content-Length": raw.length,
  });
  res.end(raw);
}

export async function handleAi(req: IncomingMessage, res: ServerResponse, fetchImpl: typeof fetch = fetch) {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const early = rejectAiEarly(headersFrom(req), clientIp(req), apiKey);
  if (early) {
    req.resume();
    await writeNode(res, early);
    return;
  }
  let raw = "";
  try {
    raw = await readBody(req);
  } catch (error) {
    const status = (error as { status?: number }).status === 413 ? 413 : 400;
    await writeNode(
      res,
      new Response(JSON.stringify({ error: status === 413 ? "檔案太大，這次沒有用 AI。" : "AI 暫時不能用，請直接點清單。" }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      })
    );
    return;
  }
  await writeNode(
    res,
    await forwardAi(raw, {
      apiKey,
      upstream: process.env.GEMINI_UPSTREAM,
      fetchImpl,
    })
  );
}

function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const requested = decodeURIComponent(url.pathname);
  const safe = normalize(requested).replace(/^(\.\.[/\\])+/, "");
  let file = resolve(DIST, "." + safe);
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(DIST, "index.html");
  }
  if (!existsSync(file)) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
  createReadStream(file).pipe(res);
}

function readLimited(req: IncomingMessage, max: number): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) {
        reject(Object.assign(new Error("too big"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleCloudNode(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host || "127.0.0.1";
  const headers = headersFrom(req);
  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      body = await readLimited(req, 96 * 1024);
    } catch {
      await writeNode(
        res,
        new Response(JSON.stringify({ error: "內容太長。" }), {
          status: 413,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        })
      );
      return;
    }
  }
  const request = new Request(`http://${host}${req.url || "/"}`, { method: req.method, headers, body });
  await writeNode(res, await handleCloud(request, cloudStore));
}

async function handleCommunityNode(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host || "127.0.0.1";
  const headers = headersFrom(req);
  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      body = await readLimited(req, 800 * 1024);
    } catch {
      await writeNode(
        res,
        new Response(JSON.stringify({ error: "檔案太大，這則只保留文字。" }), {
          status: 413,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        })
      );
      return;
    }
  }
  const request = new Request(`http://${host}${req.url || "/"}`, { method: req.method, headers, body });
  await writeNode(res, await handleCommunity(request, { store: chatStore, adminToken: process.env.BOARD_ADMIN_TOKEN || "" }));
}

export function createAppServer() {
  return createServer((req, res) => {
    const path = (req.url || "").split("?")[0];
    if (path.startsWith("/api/cloud")) {
      void handleCloudNode(req, res);
      return;
    }
    if (path.startsWith("/api/chat") || path.startsWith("/api/board") || path.startsWith("/api/photos") || path.startsWith("/api/care")) {
      void handleCommunityNode(req, res);
      return;
    }
    if (req.method === "POST" && path === "/api/ai") {
      void handleAi(req, res);
      return;
    }
    if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(req, res);
      return;
    }
    res.writeHead(405).end("method");
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  createAppServer().listen(PORT, "0.0.0.0", () => {
    console.log(`頂急毛醫 http://127.0.0.1:${PORT}`);
  });
}
