import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_POSTS } from "./demoBoard.ts";
import {
  createInvite,
  createPost,
  deleteConversation,
  emptyHub,
  readPhoto,
  savePhoto,
  hashToken,
  joinInvite,
  listInbox,
  listMessages,
  postMessage,
  removeVet,
  replyPost,
  reportTarget,
  setClinicPrefs,
  setShare,
  adminSetBadge,
} from "./engine.ts";
import { ownerNudge, RED_HINTS, WAIT_HINT } from "./etiquette.ts";
import {
  composeQuestion,
  DEFAULT_QUICK_REPLIES,
  draftPrompt,
  DRAFT_LABEL,
  enqueue,
  insertIntoDraft,
  prepareDraft,
  sortInbox,
  speechSupported,
  dropQueued,
} from "./helpers.ts";
import { handleCommunity } from "./http.ts";
import { cleanPublicText } from "./privacy.ts";
import { memoryStore } from "./store.ts";
import { handleWorkerRequest } from "../../../worker/index.ts";

const NOW = Date.parse("2026-12-08T00:00:00.000Z");

async function pair() {
  const owner = await hashToken("owner-device");
  const vet = await hashToken("vet-device");
  let state = emptyHub();
  const invite = createInvite(state, { tokenHash: owner, petId: "pet-1", petName: "布丁", ownerName: "林小姐", now: NOW });
  assert.equal(invite.ok, true);
  if (!invite.ok) throw new Error("invite");
  state = invite.state;
  const joined = joinInvite(state, { tokenHash: vet, code: invite.value.code, clinicName: "快樂動物醫院", now: NOW });
  assert.equal(joined.ok, true);
  if (!joined.ok) throw new Error("join");
  return { state: joined.state, owner, vet, code: invite.value.code, id: joined.value.conversationId };
}

test("invite code is 128 bits and a second clinic is a separate conversation", async () => {
  const { state, owner, code } = await pair();
  assert.equal(code.length, 22);
  const other = await hashToken("other-vet");
  const again = joinInvite(state, { tokenHash: other, code, clinicName: "夜診醫院", now: NOW });
  assert.equal(again.ok, true);
  if (!again.ok) return;
  assert.notEqual(again.value.conversationId, state.conversations[0].id);
  const inbox = listInbox(again.state, owner, NOW);
  assert.equal(inbox.length, 2);
});

test("owner and vet exchange messages, unread, read, delete and remove", async () => {
  const paired = await pair();
  const sent = postMessage(paired.state, { tokenHash: paired.owner, conversationId: paired.id, text: "牠不太吃", now: NOW + 5000 });
  assert.equal(sent.ok, true);
  if (!sent.ok) return;
  const vetInbox = listInbox(sent.state, paired.vet, NOW + 1000);
  assert.equal(vetInbox[0].unread, 1);
  const reply = postMessage(sent.state, { tokenHash: paired.vet, conversationId: paired.id, text: "請補拍照片", now: NOW + 2000 });
  assert.equal(reply.ok, true);
  if (!reply.ok) return;
  const read = listMessages(reply.state, paired.owner, paired.id);
  assert.equal(read.ok, true);
  if (!read.ok) return;
  assert.equal(read.value.messages.length, 2);
  assert.equal(read.value.messages[0].read, false);
  const removed = removeVet(reply.state, { tokenHash: paired.owner, conversationId: paired.id });
  assert.equal(removed.ok, true);
  if (!removed.ok) return;
  const blocked = postMessage(removed.state, { tokenHash: paired.vet, conversationId: paired.id, text: "還在嗎", now: NOW });
  assert.equal(blocked.ok, false);
  const deleted = deleteConversation(removed.state, { tokenHash: paired.owner, conversationId: paired.id });
  assert.equal(deleted.ok, true);
  if (!deleted.ok) return;
  assert.equal(listInbox(deleted.state, paired.vet, NOW).length, 0);
});

test("oversized photo keeps the text and rate limit trips", async () => {
  const paired = await pair();
  const big = `data:image/jpeg;base64,${"A".repeat(700_000)}`;
  const saved = postMessage(paired.state, {
    tokenHash: paired.owner,
    conversationId: paired.id,
    text: "照片可能太大",
    image: big,
    now: NOW,
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.value.warning?.includes("照片"), true);
  assert.equal(saved.value.message.image, undefined);
  let state = saved.state;
  let limited = false;
  for (let i = 0; i < 25; i += 1) {
    const next = postMessage(state, { tokenHash: paired.owner, conversationId: paired.id, text: `第${i}則`, now: NOW + i });
    if (!next.ok) {
      limited = next.status === 429;
      break;
    }
    state = next.state;
  }
  assert.equal(limited, true);
});

test("public board strips private details, hides after reports, and badges need an admin secret", async () => {
  const author = await hashToken("author");
  const created = createPost(emptyHub(), {
    tokenHash: author,
    title: "換飼料",
    body: "請打 0912-345-678 或 me@example.com，LINE ID: fluffy，BUN 42 CREA 3.1",
    category: "飲食",
    species: "貓",
    nickname: "小安",
    now: NOW,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.match(created.value.post.body, /已隱藏電話/);
  assert.match(created.value.post.body, /已隱藏信箱/);
  assert.match(created.value.post.body, /已隱藏 LINE/);
  assert.match(created.value.post.body, /已隱藏檢驗數字/);
  assert.equal(created.value.post.vet, false);
  const reply = replyPost(created.state, { tokenHash: await hashToken("reader"), postId: created.value.post.id, body: "慢慢換就好", nickname: "路人", now: NOW });
  assert.equal(reply.ok, true);
  let state = reply.ok ? reply.state : created.state;
  const listedFirst = (await import("./engine.ts")).listPosts(state, { sort: "replies" });
  assert.equal(listedFirst.posts[0]?.latestReply?.body, "慢慢換就好");
  assert.equal(listedFirst.posts[0]?.latestReply?.nickname, "路人");
  for (const name of ["a", "b", "c"]) {
    const reported = reportTarget(state, { tokenHash: await hashToken(name), postId: created.value.post.id, now: NOW });
    assert.equal(reported.ok, true);
    if (!reported.ok) return;
    state = reported.state;
  }
  const listed = (await import("./engine.ts")).listPosts(state, {});
  assert.equal(listed.posts.length, 0);
  const denied = adminSetBadge(state, { adminOk: false, tokenHash: author, grant: true });
  assert.equal(denied.ok, false);
  const granted = adminSetBadge(state, { adminOk: true, tokenHash: author, grant: true });
  assert.equal(granted.ok, true);
});

test("private chat text is not copied onto the public board", async () => {
  const paired = await pair();
  const secret = postMessage(paired.state, { tokenHash: paired.owner, conversationId: paired.id, text: "私密：今晚尿不出來", now: NOW });
  assert.equal(secret.ok, true);
  if (!secret.ok) return;
  const post = createPost(secret.state, {
    tokenHash: paired.owner,
    title: "公開問題",
    body: "想問飲水碗要幾個",
    category: "照護",
    species: "犬",
    nickname: "林小姐",
    now: NOW,
  });
  assert.equal(post.ok, true);
  if (!post.ok) return;
  assert.doesNotMatch(post.value.post.body, /尿不出/);
});

test("etiquette, nudges, quick replies, drafts and inbox order", () => {
  assert.match(WAIT_HINT, /稍等一下/);
  const nudge = ownerNudge(
    [
      { senderRole: "owner", text: "第一則", createdAt: "2026-12-08T00:00:00.000Z" },
      { senderRole: "owner", text: "第二則", createdAt: "2026-12-08T00:01:00.000Z" },
      { senderRole: "owner", text: "牠一直喘", createdAt: "2026-12-08T00:02:00.000Z" },
    ],
    Date.parse("2026-12-08T00:12:00.000Z")
  );
  assert.equal(nudge.wait, true);
  assert.equal(nudge.urgent, true);
  assert.ok(nudge.rules.includes("R01"));
  assert.equal(ownerNudge([{ senderRole: "owner", text: "嗨", createdAt: "2026-12-08T00:00:00.000Z" }], NOW).wait, false);
  const draft = insertIntoDraft("已看到", DEFAULT_QUICK_REPLIES[0]);
  assert.match(draft, /建議盡快到院/);
  assert.doesNotMatch(draft, /已送出/);
  assert.match(composeQuestion({ species: "貓", age: "4 歲", onset: "昨晚", symptoms: ["喘"], note: "" }), /物種：貓/);
  assert.match(draftPrompt({ petSummary: "布丁", transcript: "不太吃" }), /不要寫病名/);
  assert.equal(DRAFT_LABEL.includes("請修改"), true);
  const prepared = prepareDraft("可能是急性膀胱炎。請多休息。");
  assert.match(prepared.text, /多休息/);
  assert.doesNotMatch(prepared.text, /膀胱炎/);
  assert.equal(speechSupported(null), false);
  assert.equal(speechSupported({ webkitSpeechRecognition: function Speech() {} }), true);
  const sorted = sortInbox([
    { id: "plain", unread: 0, urgent: false, waitingMs: 999 },
    { id: "red", unread: 0, urgent: true, waitingMs: 10 },
    { id: "unread", unread: 2, urgent: false, waitingMs: 5 },
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ["red", "unread", "plain"]);
  assert.ok(RED_HINTS.length >= 8);
  const memory = new Map<string, string>();
  const store = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) };
  enqueue(store, { localId: "1", kind: "chat", payload: { text: "待送" } });
  assert.equal(dropQueued(store, "1").length, 0);
});

test("clinic reply hours and authorized share stay on that conversation", async () => {
  const paired = await pair();
  const prefs = setClinicPrefs(paired.state, {
    tokenHash: paired.vet,
    clinicName: "快樂動物醫院",
    quickReplies: ["已收到，看診空檔回覆"],
    replyHours: "平日 19:00 後統一回覆",
  });
  assert.equal(prefs.ok, true);
  if (!prefs.ok) return;
  assert.equal(prefs.state.conversations[0].replyHours, "平日 19:00 後統一回覆");
  const shared = setShare(prefs.state, {
    tokenHash: paired.owner,
    conversationId: paired.id,
    share: { profile: { name: "布丁", species: "貓", ageYears: "4", weightKg: "4.2", sex: "公", neutered: "未知" }, labs: [] },
  });
  assert.equal(shared.ok, true);
  if (!shared.ok) return;
  const view = listMessages(shared.state, paired.vet, paired.id);
  assert.equal(view.ok, true);
  if (!view.ok) return;
  assert.equal(view.value.conversation.share?.profile?.name, "布丁");
  assert.deepEqual(view.value.conversation.quickReplies, ["已收到，看診空檔回覆"]);
});

test("demo posts are labeled samples and http routes hide the admin secret", async () => {
  assert.ok(DEMO_POSTS.every((item) => item.label === "範例" && item.sample));
  const store = memoryStore();
  const missing = await handleCommunity(
    new Request("http://127.0.0.1/api/board/admin/badge", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Board-Admin": "nope" },
      body: JSON.stringify({ token: "device", grant: true }),
    }),
    { store, adminToken: "" }
  );
  const body = (await missing.json()) as { error: string };
  assert.equal(missing.status, 403);
  assert.match(body.error, /沒有人會顯示獸醫師標示/);
  assert.doesNotMatch(JSON.stringify(body), /BOARD_ADMIN/);
  const cleaned = cleanPublicText("地址先不寫，電話 02-12345678");
  assert.match(cleaned.text, /已隱藏電話/);
});

test("worker chat route uses the binding and fails closed without it", async () => {
  const store = memoryStore();
  const env = {
    ASSETS: { async fetch() { return new Response("ok"); } },
    CHAT: {
      idFromName: () => "community",
      get: () => ({ fetch: (request: Request) => handleCommunity(request, { store, adminToken: "" }) }),
    },
  };
  const response = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/chat/invites", {
      method: "POST",
      headers: { Authorization: "Bearer device-a", "Content-Type": "application/json" },
      body: JSON.stringify({ petId: "p1", petName: "麻糬", ownerName: "王小明" }),
    }),
    env
  );
  assert.equal(response.status, 200);
  const invite = (await response.json()) as { code: string };
  assert.equal(invite.code.length, 22);
  const down = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/board/posts"),
    { ASSETS: env.ASSETS }
  );
  assert.equal(down.status, 503);
});

test("vet care tasks reach the owner on the same conversation", async () => {
  const store = memoryStore();
  const invited = await handleCommunity(
    new Request("http://127.0.0.1/api/chat/invites", {
      method: "POST",
      headers: { Authorization: "Bearer owner-device", "Content-Type": "application/json" },
      body: JSON.stringify({ petId: "pet-1", petName: "布丁", ownerName: "林小姐" }),
    }),
    { store, adminToken: "" }
  );
  const invite = (await invited.json()) as { code: string };
  const joined = await handleCommunity(
    new Request("http://127.0.0.1/api/chat/join", {
      method: "POST",
      headers: { Authorization: "Bearer vet-device", "Content-Type": "application/json" },
      body: JSON.stringify({ code: invite.code, clinicName: "快樂動物醫院" }),
    }),
    { store, adminToken: "" }
  );
  const conversation = (await joined.json()) as { conversationId: string };
  const note = "每天早上點眼。觀察食慾。";
  const sent = await handleCommunity(
    new Request("http://127.0.0.1/api/care/tasks", {
      method: "POST",
      headers: { Authorization: "Bearer vet-device", "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: conversation.conversationId,
        note,
        tasks: [
          { kind: "med", title: "每天早上點眼" },
          { kind: "med", title: "Amoxicillin 每天" },
        ],
      }),
    }),
    { store, adminToken: "" }
  );
  assert.equal(sent.status, 200);
  const saved = (await sent.json()) as { tasks: { title: string; petId: string }[] };
  assert.deepEqual(saved.tasks.map((item) => item.title), ["每天早上點眼"]);
  assert.equal(saved.tasks[0].petId, "pet-1");
  const env = {
    ASSETS: { async fetch() { return new Response("ok"); } },
    CHAT: {
      idFromName: () => "community",
      get: () => ({ fetch: (request: Request) => handleCommunity(request, { store, adminToken: "" }) }),
    },
  };
  const listed = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/care/tasks", { headers: { Authorization: "Bearer owner-device" } }),
    env
  );
  assert.equal(listed.status, 200);
  const body = (await listed.json()) as { tasks: { title: string }[] };
  assert.deepEqual(body.tasks.map((item) => item.title), ["每天早上點眼"]);
  const blocked = await handleCommunity(
    new Request("http://127.0.0.1/api/care/tasks", {
      method: "POST",
      headers: { Authorization: "Bearer owner-device", "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: conversation.conversationId, note, tasks: [{ kind: "watch", title: "觀察食慾" }] }),
    }),
    { store, adminToken: "" }
  );
  assert.equal(blocked.status, 403);
});

test("a shared photo is stored by an unguessable id, not inside the chat text", () => {
  const tiny = "data:image/jpeg;base64,aaaa";
  const saved = savePhoto(emptyHub(), { data: tiny, now: NOW });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.value.id.length, 22);
  assert.equal(JSON.stringify(saved.value).includes("aaaa"), false);
  const loaded = readPhoto(saved.state, saved.value.id);
  assert.equal(loaded.ok, true);
  if (!loaded.ok) return;
  assert.equal(loaded.value.image, tiny);
  const missing = readPhoto(saved.state, "nope");
  assert.equal(missing.ok, false);
  const tooBig = savePhoto(emptyHub(), { data: `data:image/jpeg;base64,${"A".repeat(800_000)}`, now: NOW });
  assert.equal(tooBig.ok, false);
});
