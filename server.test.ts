import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import test from "node:test";
import { createAppServer, handleAi } from "./server.ts";
import { assessmentPrompt } from "./src/lib/daily/model.ts";
import { forwardAi, generationForUpstream } from "./src/lib/ai/proxy.ts";
import { GEMINI_MODEL } from "./src/lib/ai/model.ts";

function listen(handler: Parameters<typeof createServer>[0]) {
  const server = createServer(handler);
  return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        port: address.port,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

test("proxy hides the key and uses the configured model", async () => {
  process.env.GEMINI_API_KEY = "test-secret-not-for-clients";
  process.env.GEMINI_UPSTREAM = "https://gemini.example.test";
  let seenUrl = "";
  const app = await listen((req, res) => {
    void handleAi(req, res, async (url) => {
      seenUrl = String(url);
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"ruleIds\":[\"R01\",\"R02\"]}" }] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
  });
  const response = await fetch(`http://127.0.0.1:${app.port}/api/ai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "貓一直喘" }] }] }),
  });
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.match(text, /R01/);
  assert.doesNotMatch(text, /test-secret/);
  assert.match(seenUrl, new RegExp(`/models/${GEMINI_MODEL}:generateContent`));
  assert.match(seenUrl, /key=test-secret-not-for-clients/);
  await app.close();
});

test("daily requests get a json schema and a 503 is retried without logging the key", async () => {
  const prompt = assessmentPrompt("體重 4300g", "watch");
  const config = generationForUpstream([{ role: "user", parts: [{ text: prompt }] }], { temperature: 0.2 });
  assert.equal(config.responseMimeType, "application/json");
  const schema = config.responseSchema as { properties: { level: { enum: string[] }; text: { type: string } } };
  assert.deepEqual(schema.properties.level.enum, ["watch", "recheck", "triage"]);
  assert.equal(schema.properties.text.type, "STRING");
  const other = generationForUpstream([{ role: "user", parts: [{ text: "喘" }] }], { temperature: 0.2 });
  assert.equal(other.responseSchema, undefined);

  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "));
  };
  let calls = 0;
  try {
    const recovered = await forwardAi(
      JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2 } }),
      {
        apiKey: "test-secret-not-for-clients",
        upstream: "https://gemini.example.test",
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) return new Response("busy", { status: 503 });
          return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"level\":\"watch\",\"text\":\"食量變少。\"}" }] } }] }), { status: 200 });
        },
      }
    );
    assert.equal(recovered.status, 200);
    assert.equal(calls, 2);
    assert.match(warnings.join("\n"), /gemini http 503/);
    assert.doesNotMatch(warnings.join("\n"), /test-secret/);
    calls = 0;
    warnings.length = 0;
    const failed = await forwardAi(
      JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }),
      {
        apiKey: "test-secret-not-for-clients",
        upstream: "https://gemini.example.test",
        fetchImpl: async () => {
          calls += 1;
          return new Response("down", { status: 503 });
        },
      }
    );
    const body = (await failed.json()) as { error: string };
    assert.equal(failed.status, 503);
    assert.equal(calls, 3);
    assert.match(body.error, /請直接點清單/);
    assert.doesNotMatch(JSON.stringify(body), /test-secret/);
  } finally {
    console.warn = original;
  }
});

test("missing key and oversized body fail in plain words", async () => {
  delete process.env.GEMINI_API_KEY;
  const app = await listen((req, res) => {
    void handleAi(req, res);
  });
  try {
  const missing = await fetch(`http://127.0.0.1:${app.port}/api/ai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [] }),
  });
  const missingBody = (await missing.json()) as { error: string };
  assert.equal(missing.status, 503);
  assert.match(missingBody.error, /請直接點清單/);
  process.env.GEMINI_API_KEY = "test-secret-not-for-clients";
  const big = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port: app.port,
        path: "/api/ai",
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": String(13 * 1024 * 1024) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") })
        );
      }
    );
    req.on("error", reject);
    req.end("{}");
  });
  assert.equal(big.status, 413);
  assert.match(big.body, /太大/);
  } finally {
    await app.close();
  }
});

test("static server serves .mjs PDF worker with text/javascript MIME type", async () => {
  const srv = createAppServer();
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  assert.ok(addr && typeof addr !== "string");
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/pdf.worker.min.mjs`, {
      method: "HEAD",
      headers: { Connection: "close" },
    });
    await res.body?.cancel();
    if (res.status === 200) {
      assert.match(res.headers.get("content-type") || "", /text\/javascript/);
    }
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
