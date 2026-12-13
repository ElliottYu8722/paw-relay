import assert from "node:assert/strict";
import test from "node:test";
import { GEMINI_MODEL } from "../src/lib/ai/model.ts";
import { handleCommunity } from "../src/lib/community/http.ts";
import { memoryStore } from "../src/lib/community/store.ts";
import { rejectAiEarly } from "../src/lib/ai/proxy.ts";
import { handleWorkerRequest, type WorkerEnv } from "./index.ts";

const env: WorkerEnv = {
  ASSETS: {
    async fetch() {
      return new Response("<title>頂急毛醫</title>", { status: 200, headers: { "content-type": "text/html" } });
    },
  },
};

test("missing worker secret tells the owner to use the checklist", async () => {
  const response = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "喘" }] }] }),
    }),
    env
  );
  const body = (await response.json()) as { error: string };
  assert.equal(response.status, 503);
  assert.match(body.error, /請直接點清單/);
  assert.doesNotMatch(JSON.stringify(body), /GEMINI|AIza|secret/);
});

test("worker only accepts POST /api/ai and still serves pages", async () => {
  assert.equal((await handleWorkerRequest(new Request("http://127.0.0.1/api/ai"), env)).status, 405);
  assert.equal(
    (await handleWorkerRequest(new Request("http://127.0.0.1/api/other", { method: "POST", body: "{}" }), env)).status,
    404
  );
  assert.equal((await handleWorkerRequest(new Request("http://127.0.0.1/", { method: "PUT" }), env)).status, 405);
  const page = await handleWorkerRequest(new Request("http://127.0.0.1/"), env);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /頂急毛醫/);
});

test("worker proxy uses the configured model and hides the secret", async () => {
  const headers = new Headers({ "content-length": String(13 * 1024 * 1024) });
  const tooBig = rejectAiEarly(headers, "198.51.100.8", "secret-worker-key");
  assert.equal(tooBig?.status, 413);
  assert.match(await tooBig!.text(), /太大/);

  let seen = "";
  const response = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", "cf-connecting-ip": "203.0.113.9" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "喘" }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    }),
    { ...env, GEMINI_API_KEY: "secret-worker-key", GEMINI_UPSTREAM: "https://gemini.example.test" },
    async (url, init) => {
      seen = String(url);
      const forwarded = JSON.parse(String(init?.body)) as { contents?: unknown };
      assert.ok(Array.isArray(forwarded.contents));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"ruleIds\":[\"R01\"]}" }] } }] }), {
        status: 200,
      });
    }
  );
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.match(text, /R01/);
  assert.doesNotMatch(text, /secret-worker-key/);
  assert.match(seen, new RegExp(`/models/${GEMINI_MODEL}:generateContent`));
  assert.match(seen, /key=secret-worker-key/);
});

test("worker photo route uploads and fetches by id", async () => {
  const store = memoryStore();
  const bound: WorkerEnv = {
    ...env,
    CHAT: {
      idFromName: () => "community",
      get: () => ({ fetch: (request: Request) => handleCommunity(request, { store, adminToken: "" }) }),
    },
  };
  const image = "data:image/jpeg;base64,aaaa";
  const uploaded = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    }),
    bound
  );
  assert.equal(uploaded.status, 200);
  const saved = (await uploaded.json()) as { id: string };
  assert.equal(saved.id.length, 22);
  const fetched = await handleWorkerRequest(new Request(`http://127.0.0.1/api/photos/${saved.id}`), bound);
  assert.equal(fetched.status, 200);
  const body = (await fetched.json()) as { image: string };
  assert.equal(body.image, image);
  const blocked = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    }),
    env
  );
  assert.equal(blocked.status, 503);
});
