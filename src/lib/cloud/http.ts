import { ER_DISCLAIMER } from "./logic.ts";
import { CloudInputError } from "./store.ts";
import type { CloudStore } from "./store.ts";
import {
  CLINIC_REPLIES,
  DELIVERY_KINDS,
  ER_STATUSES,
  TARGET_TYPES,
  URGENCY_LEVELS,
  type ClinicReply,
  type Delivery,
  type DeliveryKind,
  type DeliveryTargetType,
  type ErStatus,
  type UrgencyLevel,
} from "./types.ts";

const MAX_BODY = 96 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (!site) return true;
  return site === "same-origin" || site === "none";
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function present(delivery: Delivery): Delivery {
  let payload: unknown = {};
  try {
    payload = JSON.parse(delivery.payloadJson) as unknown;
  } catch {
    payload = {};
  }
  return { ...delivery, payload };
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY) throw new CloudInputError("內容太長。", 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new CloudInputError("內容太長。", 413);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof CloudInputError) throw error;
    throw new CloudInputError("內容讀不懂。");
  }
}

export async function handleCloud(request: Request, store: CloudStore, now = Date.now()): Promise<Response> {
  if (!sameOrigin(request)) return json(403, { error: "這則沒有送出。" });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  let body: Record<string, unknown> = {};
  if (request.method !== "GET" && request.method !== "HEAD") {
    try {
      body = await readBody(request);
    } catch (error) {
      const status = error instanceof CloudInputError ? error.status : 400;
      const message = error instanceof CloudInputError ? error.message : "內容讀不懂。";
      return json(status, { error: message });
    }
  }

  try {
    if (path === "/api/cloud/clinics" && request.method === "GET") {
      const clinics = await store.listClinics(now);
      return json(200, { clinics, disclaimer: ER_DISCLAIMER });
    }

    const clinicVetsPath = path.match(/^\/api\/cloud\/clinics\/([^/]+)\/vets$/);
    if (clinicVetsPath && request.method === "GET") {
      const vets = await store.listClinicVets(decodeURIComponent(clinicVetsPath[1]));
      return json(200, { vets });
    }

    const statusPath = path.match(/^\/api\/cloud\/clinics\/([^/]+)\/status$/);
    if (statusPath && request.method === "POST") {
      const status = oneOf(body.status, ER_STATUSES);
      if (!status) return json(400, { error: "狀態只能是空閒、稍忙、滿載或休診。" });
      const updatedBy = typeof body.updatedBy === "string" ? body.updatedBy : "";
      const clinic = await store.updateClinicStatus(
        decodeURIComponent(statusPath[1]),
        {
          status: status as ErStatus,
          oxygenCage: typeof body.oxygenCage === "boolean" ? body.oxygenCage : undefined,
          erSurgery: typeof body.erSurgery === "boolean" ? body.erSurgery : undefined,
          icuWard: typeof body.icuWard === "boolean" ? body.icuWard : undefined,
          updatedBy,
        },
        now
      );
      if (!clinic) return json(404, { error: "找不到這間診所。" });
      return json(200, { clinic });
    }

    if (path === "/api/cloud/vets/lookup" && request.method === "GET") {
      const vet = await store.lookupVet(url.searchParams.get("code") || "");
      if (!vet) return json(404, { error: "找不到這組獸醫師代碼。" });
      return json(200, vet);
    }

    if (path === "/api/cloud/vets" && request.method === "POST") {
      const vet = await store.registerVet(
        {
          vetName: String(body.vetName || ""),
          clinicName: String(body.clinicName || ""),
          clinicId: typeof body.clinicId === "string" ? body.clinicId : undefined,
          specialty: typeof body.specialty === "string" ? body.specialty : undefined,
        },
        now
      );
      return json(200, vet);
    }

    if (path === "/api/cloud/pets/lookup" && request.method === "GET") {
      const pet = await store.lookupPetByFriendCode(url.searchParams.get("friendCode") || "");
      if (!pet) return json(404, { error: "雲端找不到這組毛孩好友碼。" });
      return json(200, pet);
    }

    const patientsPath = path.match(/^\/api\/cloud\/vets\/([^/]+)\/patients$/);
    if (patientsPath && request.method === "GET") {
      const patients = await store.listPatients(decodeURIComponent(patientsPath[1]));
      return json(200, { patients });
    }

    if (path === "/api/cloud/links" && request.method === "POST") {
      const link = await store.createLink(
        {
          vetId: String(body.vetId || ""),
          petId: String(body.petId || ""),
          petName: String(body.petName || ""),
          ownerName: String(body.ownerName || ""),
          caseNo: typeof body.caseNo === "string" ? body.caseNo : "",
          species: String(body.species || ""),
          breed: typeof body.breed === "string" ? body.breed : "",
          friendCode: String(body.friendCode || ""),
        },
        now
      );
      return json(200, { link });
    }

    if (path === "/api/cloud/deliveries" && request.method === "GET") {
      const targetType = oneOf(url.searchParams.get("targetType"), TARGET_TYPES);
      const targetId = (url.searchParams.get("targetId") || "").trim();
      if (!targetType || !targetId) return json(400, { error: "請指定收件匣。" });
      const deliveries = (await store.listDeliveries(targetType, targetId)).map(present);
      return json(200, { deliveries });
    }

    if (path === "/api/cloud/deliveries" && request.method === "POST") {
      const kind = oneOf(body.kind, DELIVERY_KINDS);
      const targetType = oneOf(body.targetType, TARGET_TYPES);
      if (!kind || !targetType) return json(400, { error: "收件種類不正確。" });
      const urgency = body.urgencyLevel == null || body.urgencyLevel === "" ? null : oneOf(body.urgencyLevel, URGENCY_LEVELS);
      if (body.urgencyLevel != null && body.urgencyLevel !== "" && !urgency) {
        return json(400, { error: "燈號不正確。" });
      }
      const eta = body.etaMinutes == null || body.etaMinutes === "" ? null : Number(body.etaMinutes);
      if (eta != null && (!Number.isInteger(eta) || eta < 1 || eta > 240)) {
        return json(400, { error: "抵達時間不正確。" });
      }
      const delivery = present(
        await store.createDelivery(
          {
            petId: String(body.petId || ""),
            petName: String(body.petName || ""),
            ownerName: String(body.ownerName || "飼主"),
            kind: kind as DeliveryKind,
            targetType: targetType as DeliveryTargetType,
            targetId: String(body.targetId || ""),
            senderRole: String(body.senderRole || ""),
            senderName: String(body.senderName || ""),
            urgencyLevel: urgency as UrgencyLevel | null,
            etaMinutes: eta,
            payload: body.payload ?? {},
          },
          now
        )
      );
      return json(200, { delivery });
    }

    const forwardPath = path.match(/^\/api\/cloud\/deliveries\/([^/]+)\/forward$/);
    if (forwardPath && request.method === "POST") {
      const vetId = typeof body.vetId === "string" ? body.vetId.trim() : "";
      if (!vetId) return json(400, { error: "請先選擇要轉派的值班獸醫師。" });
      const forwardedBy = typeof body.forwardedBy === "string" ? body.forwardedBy : "急診櫃台";
      const result = await store.forwardDeliveryToVet(
        decodeURIComponent(forwardPath[1]),
        vetId,
        forwardedBy,
        now
      );
      if (!result) return json(404, { error: "找不到這則急診交接。" });
      return json(200, {
        sourceDelivery: present(result.sourceDelivery),
        vetDelivery: present(result.vetDelivery),
        vet: result.vet,
      });
    }

    const patchPath = path.match(/^\/api\/cloud\/deliveries\/([^/]+)$/);
    if (patchPath && request.method === "PATCH") {
      const hasEta = Object.prototype.hasOwnProperty.call(body, "etaMinutes");
      const hasReply = Object.prototype.hasOwnProperty.call(body, "clinicReply");
      const hasRead = body.read === true;
      if (!hasEta && !hasReply && !hasRead) return json(400, { error: "沒有要更新的內容。" });
      let eta: number | undefined;
      if (hasEta) {
        eta = Number(body.etaMinutes);
        if (!Number.isInteger(eta) || eta < 1 || eta > 240) return json(400, { error: "抵達時間不正確。" });
      }
      let clinicReply: ClinicReply | undefined;
      if (hasReply) {
        const reply = oneOf(body.clinicReply, CLINIC_REPLIES);
        if (!reply) return json(400, { error: "回覆只能是已收到或建議改往他院。" });
        clinicReply = reply;
      }
      const delivery = await store.patchDelivery(
        decodeURIComponent(patchPath[1]),
        { read: hasRead, etaMinutes: eta, clinicReply },
        now
      );
      if (!delivery) return json(404, { error: "找不到這則收件。" });
      return json(200, { delivery: present(delivery) });
    }

    return json(404, { error: "找不到這個雲端路徑。" });
  } catch (error) {
    if (error instanceof CloudInputError) return json(error.status, { error: error.message });
    const message = error instanceof Error ? error.message : "";
    if (/no such table/i.test(message)) {
      return json(503, { error: "雲端資料表還沒建立，請先套用 D1 migration。" });
    }
    return json(503, { error: "雲端暫時連不上。" });
  }
}
