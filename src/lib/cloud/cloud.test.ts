import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ownerInboxLine } from "./format.ts";
import { handleCloud } from "./http.ts";
import { ER_DISCLAIMER, STATUS_FRESH_MS, SURGE_WINDOW_MS } from "./logic.ts";
import { createMemoryCloudStore, resetFallbackCloudStore } from "./store.ts";
import type { ClinicView, Delivery } from "./types.ts";
import { handleWorkerRequest, type WorkerEnv } from "../../../worker/index.ts";

const NOW = Date.parse("2026-12-19T12:00:00.000Z");

function storeAt(now = NOW) {
  return createMemoryCloudStore({ now });
}

async function clinicNamed(store: ReturnType<typeof storeAt>, id: string, now = NOW): Promise<ClinicView> {
  const clinics = await store.listClinics(now);
  const found = clinics.find((row) => row.id === id);
  assert.ok(found, id);
  return found;
}

test("migration defines the phase 2 cloud tables", () => {
  const sql = readFileSync(new URL("../../../migrations/0001_phase2_cloud.sql", import.meta.url), "utf8");
  for (const table of ["clinics", "vets", "vet_patient_links", "deliveries", "clinic_status_logs"]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.match(sql, /doctor_code TEXT NOT NULL UNIQUE/);
  assert.match(sql, /target_type TEXT NOT NULL/);
  assert.match(sql, /clinic_reply TEXT/);
  assert.match(sql, /er_status_updated_at TEXT NOT NULL/);
  assert.match(sql, /oxygen_cage INTEGER NOT NULL/);
});

test("doctor code lookup is case-insensitive and returns the clinic", async () => {
  const store = storeAt();
  const lee = await store.lookupVet("dr-7k3p");
  const again = await store.lookupVet("DR-7K3P");
  assert.ok(lee && again);
  assert.equal(lee.vetId, "vet-lee");
  assert.equal(lee.vetName, "李妍慧醫師");
  assert.equal(lee.doctorCode, "DR-7K3P");
  assert.equal(lee.clinicId, "clinic-ty-24h");
  assert.equal(lee.clinicName, "桃園 24H 急診動物醫院");
  assert.equal(lee.clinicPhone, "03-000-0124");
  assert.equal(again.vetId, lee.vetId);
  const yu = await store.lookupVet("DR-9M2Q");
  assert.ok(yu);
  assert.equal(yu.clinicId, lee.clinicId);
  assert.notEqual(yu.vetId, lee.vetId);
  assert.equal(await store.lookupVet("DR-NOPE"), null);
});

test("vets in the same clinic keep separate patient lists", async () => {
  const store = storeAt();
  const lee = await store.lookupVet("DR-7K3P");
  const yu = await store.lookupVet("DR-9M2Q");
  assert.ok(lee && yu);
  const extra = await store.createLink(
    {
      vetId: lee.vetId,
      petId: "pet-new",
      petName: "小新",
      ownerName: "王小姐",
      species: "cat",
      breed: "米克斯",
      friendCode: "PAW-NEW001",
    },
    NOW
  );
  const again = await store.createLink(
    {
      vetId: lee.vetId,
      petId: "pet-new",
      petName: "小新",
      ownerName: "王小姐",
      species: "cat",
      friendCode: "PAW-NEW001",
    },
    NOW
  );
  assert.equal(again.id, extra.id);
  const leeIds = (await store.listPatients(lee.vetId)).map((row) => row.petId);
  const yuIds = (await store.listPatients(yu.vetId)).map((row) => row.petId);
  assert.ok(leeIds.includes("pet-pudding"));
  assert.ok(leeIds.includes("pet-new"));
  assert.equal(leeIds.includes("pet-mochi"), false);
  assert.ok(yuIds.includes("pet-mochi"));
  assert.equal(yuIds.includes("pet-pudding"), false);
  assert.equal(yuIds.includes("pet-new"), false);
});

test("clinic status expires after 90 minutes and writes an audit row", async () => {
  const store = storeAt();
  const fresh = await clinicNamed(store, "clinic-ty-24h");
  assert.equal(fresh.effectiveStatus, "available");
  assert.equal(fresh.disclaimer, ER_DISCLAIMER);
  assert.ok(fresh.recentLog.some((row) => row.status === "available" && row.updatedBy === "急診櫃台"));

  const staleDemo = await clinicNamed(store, "clinic-nk-night");
  assert.equal(staleDemo.erStatus, "available");
  assert.equal(staleDemo.effectiveStatus, "stale");

  const updated = await store.updateClinicStatus(
    "clinic-zl-care",
    { status: "full", oxygenCage: false, erSurgery: true, icuWard: true, updatedBy: "急診櫃台" },
    NOW
  );
  assert.ok(updated);
  assert.equal(updated.erStatus, "full");
  assert.equal(updated.effectiveStatus, "full");
  assert.equal(updated.oxygenCage, false);
  assert.equal(updated.erSurgery, true);
  assert.equal(updated.recentLog[0]?.status, "full");
  assert.equal(updated.recentLog[0]?.updatedBy, "急診櫃台");

  await store.updateClinicStatus("clinic-ty-24h", { status: "available", updatedBy: "夜班" }, NOW - STATUS_FRESH_MS);
  const stillFresh = await clinicNamed(store, "clinic-ty-24h", NOW);
  assert.equal(stillFresh.effectiveStatus, "available");
  const expired = await clinicNamed(store, "clinic-ty-24h", NOW + 1);
  assert.equal(expired.erStatus, "available");
  assert.equal(expired.effectiveStatus, "stale");
});

test("surge prompt needs 3 red ER handovers in 30 minutes while available", async () => {
  const store = storeAt();
  const send = (i: number, when: number, urgency: "red" | "amber" = "red", kind: "er_handover" | "visit" = "er_handover") =>
    store.createDelivery(
      {
        petId: `pet-${i}`,
        petName: `毛孩${i}`,
        ownerName: "飼主",
        kind,
        targetType: "clinic_er",
        targetId: "clinic-ty-24h",
        senderRole: "owner",
        senderName: "飼主",
        urgencyLevel: urgency,
        payload: { summary: "急診交接" },
      },
      when
    );

  await send(1, NOW);
  await send(2, NOW);
  let view = await clinicNamed(store, "clinic-ty-24h");
  assert.equal(view.surgePrompt, false);
  await send(3, NOW - SURGE_WINDOW_MS);
  view = await clinicNamed(store, "clinic-ty-24h");
  assert.equal(view.surgePrompt, true);

  await send(4, NOW, "amber");
  await send(5, NOW, "red", "visit");
  const other = storeAt();
  await other.createDelivery(
    {
      petId: "pet-x",
      petName: "別院",
      ownerName: "飼主",
      kind: "er_handover",
      targetType: "clinic_er",
      targetId: "clinic-zl-care",
      senderRole: "owner",
      senderName: "飼主",
      urgencyLevel: "red",
      payload: {},
    },
    NOW
  );
  assert.equal((await clinicNamed(store, "clinic-zl-care")).surgePrompt, false);

  const busy = await store.updateClinicStatus("clinic-ty-24h", { status: "busy", updatedBy: "急診櫃台" }, NOW);
  assert.ok(busy);
  assert.equal(busy.surgePrompt, false);

  const old = storeAt();
  for (let i = 0; i < 3; i += 1) await send.call(old, i, NOW);
  await old.createDelivery(
    {
      petId: "old",
      petName: "舊",
      ownerName: "飼主",
      kind: "er_handover",
      targetType: "clinic_er",
      targetId: "clinic-ty-24h",
      senderRole: "owner",
      senderName: "飼主",
      urgencyLevel: "red",
      payload: {},
    },
    NOW - SURGE_WINDOW_MS - 1
  );
  const onlyOld = storeAt();
  for (let i = 0; i < 3; i += 1) {
    await onlyOld.createDelivery(
      {
        petId: `old-${i}`,
        petName: "舊",
        ownerName: "飼主",
        kind: "er_handover",
        targetType: "clinic_er",
        targetId: "clinic-ty-24h",
        senderRole: "owner",
        senderName: "飼主",
        urgencyLevel: "red",
        payload: {},
      },
      NOW - SURGE_WINDOW_MS - 1
    );
  }
  assert.equal((await clinicNamed(onlyOld, "clinic-ty-24h")).surgePrompt, false);
});

test("cloud inbox isolates targets and clinic reply is two-way", async () => {
  const store = storeAt();
  const owner = await store.createDelivery(
    {
      petId: "pet-pudding",
      petName: "布丁",
      ownerName: "林小姐",
      kind: "visit",
      targetType: "owner",
      targetId: "pet-pudding",
      senderRole: "vet",
      senderName: "李妍慧醫師",
      payload: { summary: "請觀察精神與食慾。" },
    },
    NOW
  );
  const er = await store.createDelivery(
    {
      petId: "pet-pudding",
      petName: "布丁",
      ownerName: "林小姐",
      kind: "er_handover",
      targetType: "clinic_er",
      targetId: "clinic-ty-24h",
      senderRole: "owner",
      senderName: "林小姐",
      urgencyLevel: "red",
      payload: { summary: "一直喘氣" },
    },
    NOW
  );
  const vetMail = await store.createDelivery(
    {
      petId: "pet-pudding",
      petName: "布丁",
      ownerName: "林小姐",
      kind: "er_handover",
      targetType: "vet",
      targetId: "vet-lee",
      senderRole: "owner",
      senderName: "林小姐",
      urgencyLevel: "amber",
      payload: { summary: "想先問主治醫師" },
    },
    NOW
  );

  const ownerBox = (await store.listDeliveries("owner", "pet-pudding")).map((row) => row.id);
  assert.ok(ownerBox.includes(owner.id));
  assert.equal(ownerBox.includes(er.id), false);
  const vetBox = await store.listDeliveries("vet", "vet-lee");
  assert.ok(vetBox.some((row) => row.id === vetMail.id));
  assert.equal(vetBox.some((row) => row.id === er.id || row.id === owner.id), false);
  assert.equal((await store.listDeliveries("vet", "vet-yu")).some((row) => row.id === vetMail.id), false);

  const accepted = await store.patchDelivery(er.id, { clinicReply: "accepted", etaMinutes: 15 }, NOW);
  assert.ok(accepted);
  assert.equal(accepted.clinicReply, "accepted");
  assert.equal(accepted.clinicReplyAt, new Date(NOW).toISOString());
  assert.equal(accepted.etaMinutes, 15);
  assert.equal(accepted.urgencyLevel, "red");

  const redirected = await store.patchDelivery(er.id, { clinicReply: "redirect_suggested" }, NOW + 1000);
  assert.equal(redirected?.clinicReply, "redirect_suggested");
  assert.equal(redirected?.urgencyLevel, "red");
});

test("http routes lookup, isolation, expiry, surge, inbox, and reply", async () => {
  const store = storeAt();
  const lookup = await handleCloud(new Request("http://127.0.0.1/api/cloud/vets/lookup?code=dr-9m2q"), store, NOW);
  assert.equal(lookup.status, 200);
  const vet = (await lookup.json()) as { vetId: string; clinicName: string; doctorCode: string };
  assert.equal(vet.doctorCode, "DR-9M2Q");
  assert.equal(vet.clinicName, "桃園 24H 急診動物醫院");

  const missing = await handleCloud(new Request("http://127.0.0.1/api/cloud/vets/lookup?code=NO"), store, NOW);
  assert.equal(missing.status, 404);

  const linked = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/links", {
      method: "POST",
      body: JSON.stringify({
        vetId: "vet-yu",
        petId: "pet-only-yu",
        petName: "只給余醫師",
        ownerName: "陳先生",
        species: "cat",
        friendCode: "PAW-YU1",
      }),
    }),
    store,
    NOW
  );
  assert.equal(linked.status, 200);
  const leePatients = await handleCloud(new Request("http://127.0.0.1/api/cloud/vets/vet-lee/patients"), store, NOW);
  const yuPatients = await handleCloud(new Request("http://127.0.0.1/api/cloud/vets/vet-yu/patients"), store, NOW);
  const leeBody = (await leePatients.json()) as { patients: { petId: string }[] };
  const yuBody = (await yuPatients.json()) as { patients: { petId: string }[] };
  assert.equal(leeBody.patients.some((row) => row.petId === "pet-only-yu"), false);
  assert.equal(yuBody.patients.some((row) => row.petId === "pet-only-yu"), true);

  const clinics = await handleCloud(new Request("http://127.0.0.1/api/cloud/clinics"), store, NOW);
  const clinicBody = (await clinics.json()) as { clinics: ClinicView[]; disclaimer: string };
  assert.equal(clinicBody.disclaimer, ER_DISCLAIMER);
  assert.equal(clinicBody.clinics.find((row) => row.id === "clinic-nk-night")?.effectiveStatus, "stale");

  for (let i = 0; i < 3; i += 1) {
    const sent = await handleCloud(
      new Request("http://127.0.0.1/api/cloud/deliveries", {
        method: "POST",
        body: JSON.stringify({
          petId: `surge-${i}`,
          petName: "急",
          ownerName: "飼主",
          kind: "er_handover",
          targetType: "clinic_er",
          targetId: "clinic-art-warm",
          senderRole: "owner",
          senderName: "飼主",
          urgencyLevel: "red",
          payload: { summary: "紅燈" },
        }),
      }),
      store,
      NOW
    );
    assert.equal(sent.status, 200);
  }
  await handleCloud(
    new Request("http://127.0.0.1/api/cloud/clinics/clinic-art-warm/status", {
      method: "POST",
      body: JSON.stringify({ status: "available", updatedBy: "急診櫃台", oxygenCage: true }),
    }),
    store,
    NOW
  );
  const after = await handleCloud(new Request("http://127.0.0.1/api/cloud/clinics"), store, NOW);
  const afterBody = (await after.json()) as { clinics: ClinicView[] };
  const warm = afterBody.clinics.find((row) => row.id === "clinic-art-warm");
  assert.equal(warm?.effectiveStatus, "available");
  assert.equal(warm?.surgePrompt, true);
  assert.equal(warm?.recentLog[0]?.updatedBy, "急診櫃台");

  const created = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/deliveries", {
      method: "POST",
      body: JSON.stringify({
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "er_handover",
        targetType: "clinic_er",
        targetId: "clinic-ty-24h",
        senderRole: "owner",
        senderName: "林小姐",
        urgencyLevel: "red",
        payload: { summary: "出發前交接" },
      }),
    }),
    store,
    NOW
  );
  const delivery = ((await created.json()) as { delivery: Delivery }).delivery;
  const eta = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/deliveries/${delivery.id}`, {
      method: "PATCH",
      body: JSON.stringify({ etaMinutes: 30, urgencyLevel: "green" }),
    }),
    store,
    NOW
  );
  const etaBody = ((await eta.json()) as { delivery: Delivery }).delivery;
  assert.equal(etaBody.etaMinutes, 30);
  assert.equal(etaBody.urgencyLevel, "red");
  const reply = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/deliveries/${delivery.id}`, {
      method: "PATCH",
      body: JSON.stringify({ clinicReply: "redirect_suggested" }),
    }),
    store,
    NOW
  );
  const replyBody = ((await reply.json()) as { delivery: Delivery }).delivery;
  assert.equal(replyBody.clinicReply, "redirect_suggested");
  const inbox = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/deliveries?targetType=clinic_er&targetId=clinic-ty-24h"),
    store,
    NOW
  );
  const inboxBody = (await inbox.json()) as { deliveries: Delivery[] };
  assert.equal(inboxBody.deliveries.some((row) => row.id === delivery.id && row.clinicReply === "redirect_suggested"), true);
});

test("owner inbox text drops disease names and drug names", () => {
  const hidden = ownerInboxLine("這隻貓有糖尿病，服用 Amoxicillin 5mg，請每天兩次。");
  assert.doesNotMatch(hidden, /糖尿病|Amoxicillin|mg|待確認/);
  assert.equal(ownerInboxLine("請觀察精神與食慾。"), "請觀察精神與食慾。");
  assert.equal(ownerInboxLine(""), "");
});

test("worker serves cloud routes without a D1 binding", async () => {
  resetFallbackCloudStore();
  const env: WorkerEnv = {
    ASSETS: { async fetch() { return new Response("ok"); } },
  };
  const response = await handleWorkerRequest(new Request("http://127.0.0.1/api/cloud/vets/lookup?code=DR-4B8N"), env);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { vetName: string; clinicName: string; doctorCode: string };
  assert.equal(body.doctorCode, "DR-4B8N");
  assert.equal(body.vetName, "陳柏宇醫師");
  assert.equal(body.clinicName, "中壢慈愛動物醫院");
  const missing = await handleWorkerRequest(new Request("http://127.0.0.1/api/other", { method: "POST", body: "{}" }), env);
  assert.equal(missing.status, 404);
});

test("registerVet creates a clean doctor with 0 patients and pet friendCode lookup auto-resolves", async () => {
  const store = createMemoryCloudStore({ now: NOW });
  const regRes = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/vets", {
      method: "POST",
      body: JSON.stringify({ vetName: "王小明醫師", clinicName: "台北示範動物醫院" }),
    }),
    store,
    NOW
  );
  assert.equal(regRes.status, 200);
  const newVet = (await regRes.json()) as { vetId: string; doctorCode: string; vetName: string; clinicName: string };
  assert.match(newVet.doctorCode, /^DR-[A-Z0-9]{4}$/);
  assert.equal(newVet.vetName, "王小明醫師");

  const patientsRes = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/vets/${newVet.vetId}/patients`),
    store,
    NOW
  );
  const patientsBody = (await patientsRes.json()) as { patients: unknown[] };
  assert.equal(patientsBody.patients.length, 0);

  const petLookupRes = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/pets/lookup?friendCode=PAW-MCH112"),
    store,
    NOW
  );
  assert.equal(petLookupRes.status, 200);
  const petBody = (await petLookupRes.json()) as { petId: string; petName: string; ownerName: string };
  assert.equal(petBody.petId, "pet-mochi");
  assert.equal(petBody.petName, "麻糬");
  assert.equal(petBody.ownerName, "陳先生");
});

test("worker media endpoints upload and stream binary DICOM/video via R2 binding", async () => {
  const bucket = new Map<string, { body: ArrayBuffer; contentType: string }>();
  const env: WorkerEnv = {
    ASSETS: { async fetch() { return new Response("ok"); } },
    MEDIA: {
      async put(key, value, options) {
        bucket.set(key, {
          body: value as ArrayBuffer,
          contentType: options?.httpMetadata?.contentType || "application/octet-stream",
        });
      },
      async get(key) {
        const hit = bucket.get(key);
        if (!hit) return null;
        return { body: hit.body, httpMetadata: { contentType: hit.contentType }, size: hit.body.byteLength };
      },
    },
  };
  const payload = new Uint8Array([1, 2, 3, 4, 5]);
  const up = await handleWorkerRequest(
    new Request("http://127.0.0.1/api/cloud/media", {
      method: "POST",
      headers: { "Content-Type": "application/dicom" },
      body: payload,
    }),
    env
  );
  assert.equal(up.status, 200);
  const upBody = (await up.json()) as { url: string; size: number };
  assert.equal(upBody.size, 5);

  const down = await handleWorkerRequest(new Request(`http://127.0.0.1${upBody.url}`), env);
  assert.equal(down.status, 200);
  assert.equal(down.headers.get("content-type"), "application/dicom");
  const bytes = new Uint8Array(await down.arrayBuffer());
  assert.deepEqual(Array.from(bytes), [1, 2, 3, 4, 5]);
});

test("clinic ER desk can list clinic vets and 1-click forward ER handover to a duty vet", async () => {
  const store = storeAt();

  const vetsRes = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/clinics/clinic-ty-24h/vets"),
    store,
    NOW
  );
  assert.equal(vetsRes.status, 200);
  const vetsBody = (await vetsRes.json()) as { vets: { id: string; name: string; doctorCode: string }[] };
  assert.equal(vetsBody.vets.length, 2);
  assert.ok(vetsBody.vets.some((v) => v.id === "vet-lee" && v.doctorCode === "DR-7K3P"));
  assert.ok(vetsBody.vets.some((v) => v.id === "vet-yu" && v.doctorCode === "DR-9M2Q"));

  const created = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/deliveries", {
      method: "POST",
      body: JSON.stringify({
        petId: "pet-er-new-01",
        petName: "球球",
        ownerName: "張小姐",
        kind: "er_handover",
        targetType: "clinic_er",
        targetId: "clinic-ty-24h",
        senderRole: "owner",
        senderName: "張小姐",
        urgencyLevel: "red",
        etaMinutes: 15,
        payload: {
          summary: "紅燈・張口呼吸且腹部用力起伏",
          species: "cat",
          breed: "英國短毛貓",
          friendCode: "PAW-BAL001",
        },
      }),
    }),
    store,
    NOW
  );
  assert.equal(created.status, 200);
  const erDelivery = ((await created.json()) as { delivery: Delivery }).delivery;

  const forwardRes = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/deliveries/${erDelivery.id}/forward`, {
      method: "POST",
      body: JSON.stringify({ vetId: "vet-yu", forwardedBy: "夜班急診櫃台" }),
    }),
    store,
    NOW + 30_000
  );
  assert.equal(forwardRes.status, 200);
  const forwarded = (await forwardRes.json()) as {
    sourceDelivery: Delivery;
    vetDelivery: Delivery;
    vet: { id: string; name: string; doctorCode: string };
  };

  // Original clinic delivery auto-accepts and records who took over
  assert.equal(forwarded.sourceDelivery.clinicReply, "accepted");
  assert.equal(
    (forwarded.sourceDelivery.payload as { forwardedToVetName?: string }).forwardedToVetName,
    "余仁雋醫師"
  );
  assert.equal(
    (forwarded.sourceDelivery.payload as { forwardedToDoctorCode?: string }).forwardedToDoctorCode,
    "DR-9M2Q"
  );

  // Target vet receives the unread ER handover with full urgency & ETA preserved
  assert.equal(forwarded.vetDelivery.targetType, "vet");
  assert.equal(forwarded.vetDelivery.targetId, "vet-yu");
  assert.equal(forwarded.vetDelivery.urgencyLevel, "red");
  assert.equal(forwarded.vetDelivery.etaMinutes, 15);
  assert.equal(forwarded.vetDelivery.readAt, null);

  const vetInbox = await store.listDeliveries("vet", "vet-yu");
  assert.ok(vetInbox.some((d) => d.id === forwarded.vetDelivery.id && d.petName === "球球"));

  // Patient is automatically linked to the assigned duty vet's directory (and isolated from other vets!)
  const yuPatients = await store.listPatients("vet-yu");
  const leePatients = await store.listPatients("vet-lee");
  assert.ok(yuPatients.some((p) => p.petId === "pet-er-new-01" && p.friendCode === "PAW-BAL001"));
  assert.equal(leePatients.some((p) => p.petId === "pet-er-new-01"), false);

  // Forwarding to a vet from another clinic must be rejected (403)
  const crossClinicRes = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/deliveries/${erDelivery.id}/forward`, {
      method: "POST",
      body: JSON.stringify({ vetId: "vet-chen", forwardedBy: "夜班急診櫃台" }),
    }),
    store,
    NOW + 40_000
  );
  assert.equal(crossClinicRes.status, 403);
});
