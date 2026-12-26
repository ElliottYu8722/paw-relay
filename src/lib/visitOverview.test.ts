import test from "node:test";
import assert from "node:assert/strict";
import { buildPetDateOverviews } from "./visitOverview.ts";
import { createMemoryCloudStore } from "./cloud/store.ts";
import { handleCloud } from "./cloud/http.ts";

test("buildPetDateOverviews groups same-day visits, labs, imaging/DICOM, and prevention newest-first", () => {
  const overviews = buildPetDateOverviews({
    petId: "pet-1",
    visits: [
      {
        id: "v1",
        petId: "pet-1",
        date: "2026-12-20",
        clinicName: "桃園 24H",
        vetName: "李妍慧醫師",
        chiefComplaint: "食慾下降",
        ddx: "CKD stage 2",
        assessmentPlan: "SQ fluid",
        rxPlan: "Maropitant",
        clinicalNotes: "穩定",
        careInstructions: "多喝水",
        attachments: [],
        authorizedForEmergency: true,
      },
    ],
    bloodTests: [
      {
        id: "b1",
        petId: "pet-1",
        date: "2026-12-20",
        labName: "IDEXX",
        sourceType: "PDF",
        verifiedBy: "李妍慧醫師",
        metrics: [],
      },
      {
        id: "b2",
        petId: "pet-1",
        date: "2026-12-10",
        labName: "IDEXX",
        sourceType: "PDF",
        verifiedBy: "李妍慧醫師",
        metrics: [],
      },
    ],
    imagingReports: [
      {
        id: "i1",
        petId: "pet-1",
        date: "2026-12-20",
        modality: "超音波",
        createdByRole: "vet",
        createdAt: "2026-12-20 14:00",
        photos: [
          { id: "p1", title: "腎臟長軸", mediaKind: "dicom", photoRef: "/api/cloud/media/abc" },
        ],
      },
    ],
    prevention: [],
  });

  assert.equal(overviews.length, 2);
  assert.equal(overviews[0]?.date, "2026-12-20");
  assert.equal(overviews[0]?.visits.length, 1);
  assert.equal(overviews[0]?.visits[0]?.ddx, "CKD stage 2");
  assert.equal(overviews[0]?.bloodTests.length, 1);
  assert.equal(overviews[0]?.totalImagingCount, 1);
  assert.equal(overviews[1]?.date, "2026-12-10");
  assert.equal(overviews[1]?.bloodTests.length, 1);
});

test("cloud API supports two-way chat messages with media attachments", async () => {
  const store = createMemoryCloudStore({ now: 1700000000000 });
  const res = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/deliveries", {
      method: "POST",
      body: JSON.stringify({
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "message",
        targetType: "vet",
        targetId: "vet-lee",
        senderRole: "owner",
        senderName: "林小姐",
        payload: {
          summary: "語音訊息（6 秒）",
          attachment: { kind: "audio", url: "/api/cloud/media/voice-123", durationSec: 6 },
        },
      }),
    }),
    store,
    1700000000000
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { delivery: { kind: string; payload: { attachment?: { kind: string } } } };
  assert.equal(body.delivery.kind, "message");
  assert.equal(body.delivery.payload.attachment?.kind, "audio");
});

test("cloud API preserves vet identity metadata on owner deliveries and marks them read via PATCH", async () => {
  const store = createMemoryCloudStore({ now: 1700000000000 });
  const createRes = await handleCloud(
    new Request("http://127.0.0.1/api/cloud/deliveries", {
      method: "POST",
      body: JSON.stringify({
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "visit",
        targetType: "owner",
        targetId: "pet-pudding",
        senderRole: "vet",
        senderName: "李妍慧醫師",
        payload: {
          summary: "今日看診重點已同步",
          vetId: "vet-lee",
          vetName: "李妍慧醫師",
          clinicName: "桃園 24H 急診動物醫院",
        },
      }),
    }),
    store,
    1700000000000
  );
  assert.equal(createRes.status, 200);
  const created = (await createRes.json()) as {
    delivery: { id: string; readAt: string | null; payload: { vetId?: string; clinicName?: string } };
  };
  assert.equal(created.delivery.readAt, null);
  assert.equal(created.delivery.payload.vetId, "vet-lee");
  assert.equal(created.delivery.payload.clinicName, "桃園 24H 急診動物醫院");

  const patchRes = await handleCloud(
    new Request(`http://127.0.0.1/api/cloud/deliveries/${created.delivery.id}`, {
      method: "PATCH",
      body: JSON.stringify({ read: true }),
    }),
    store,
    1700000005000
  );
  assert.equal(patchRes.status, 200);
  const patched = (await patchRes.json()) as { delivery: { id: string; readAt: string | null } };
  assert.ok(patched.delivery.readAt, "readAt should be populated after marking delivery read");
});
