import { handleCloud } from "../src/lib/cloud/http.ts";
import { createMemoryCloudStore } from "../src/lib/cloud/store.ts";
import type { CloudSnapshot } from "../src/lib/cloud/types.ts";
import { handleCommunity } from "../src/lib/community/http.ts";
import { normalizeHub, type HubState } from "../src/lib/community/engine.ts";
import { memoryStore } from "../src/lib/community/store.ts";

function DurableBase(): new (...args: unknown[]) => { ctx: HubCtx; env: HubEnv } {
  const found = (globalThis as { DurableObject?: new (...args: unknown[]) => { ctx: HubCtx; env: HubEnv } }).DurableObject;
  return found ?? (class {} as new (...args: unknown[]) => { ctx: HubCtx; env: HubEnv });
}

interface HubCtx {
  storage: { sql: { exec: (query: string, ...args: unknown[]) => { toArray?: () => { doc?: string }[] } } };
}

interface HubEnv {
  BOARD_ADMIN_TOKEN?: string;
}

function readCloud(ctx: HubCtx): CloudSnapshot | null {
  ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS cloud (id INTEGER PRIMARY KEY CHECK (id = 1), doc TEXT NOT NULL)");
  const cursor = ctx.storage.sql.exec("SELECT doc FROM cloud WHERE id = 1");
  const rows = cursor.toArray?.() ?? [];
  if (!rows.length || !rows[0]?.doc) return null;
  try {
    return JSON.parse(rows[0].doc) as CloudSnapshot;
  } catch {
    return null;
  }
}

function writeCloud(ctx: HubCtx, snapshot: CloudSnapshot) {
  ctx.storage.sql.exec(
    "INSERT INTO cloud (id, doc) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc",
    JSON.stringify(snapshot)
  );
}

function readDoc(ctx: HubCtx): HubState {
  const cursor = ctx.storage.sql.exec("SELECT doc FROM hub WHERE id = 1");
  const rows = cursor.toArray?.() ?? [];
  if (!rows.length || !rows[0]?.doc) return normalizeHub(null);
  try {
    return normalizeHub(JSON.parse(rows[0].doc) as HubState);
  } catch {
    return normalizeHub(null);
  }
}

/** 單一 SQLite Durable Object，私密對話和公開版共用。 */
export class CommunityHub extends DurableBase() {
  ctx: HubCtx;
  env: HubEnv;
  private tail: Promise<void> = Promise.resolve();

  constructor(ctx: HubCtx, env: HubEnv) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS hub (id INTEGER PRIMARY KEY CHECK (id = 1), doc TEXT NOT NULL)");
  }

  async fetch(request: Request): Promise<Response> {
    const run = this.tail.then(async () => {
      const ctx = this.ctx;
      const path = new URL(request.url).pathname.replace(/\/$/, "") || "/";
      if (path.startsWith("/api/cloud")) {
        const cloud = createMemoryCloudStore({
          snapshot: readCloud(ctx),
          now: Date.now(),
          onChange: (snapshot) => writeCloud(ctx, snapshot),
        });
        return handleCloud(request, cloud);
      }
      const store = memoryStore(readDoc(ctx), (state) => {
        ctx.storage.sql.exec(
          "INSERT INTO hub (id, doc) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc",
          JSON.stringify(state)
        );
      });
      return handleCommunity(request, { store, adminToken: this.env.BOARD_ADMIN_TOKEN || "" });
    });
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}
