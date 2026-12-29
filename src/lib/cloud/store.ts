import { toClinicView } from "./logic.ts";
import { seedSnapshot } from "./seed.ts";
import type {
  ClinicView,
  CloudSnapshot,
  CreateDeliveryInput,
  CreateLinkInput,
  Delivery,
  ForwardDeliveryResult,
  PatchDeliveryInput,
  PetLookup,
  RegisterVetInput,
  UpdateClinicStatusInput,
  Vet,
  VetLookup,
  VetPatientLink,
} from "./types.ts";

export class CloudInputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface CloudStore {
  listClinics(now: number): Promise<ClinicView[]>;
  listClinicVets(clinicId: string): Promise<Vet[]>;
  updateClinicStatus(id: string, input: UpdateClinicStatusInput, now: number): Promise<ClinicView | null>;
  lookupVet(code: string): Promise<VetLookup | null>;
  registerVet(input: RegisterVetInput, now: number): Promise<VetLookup>;
  lookupPetByFriendCode(friendCode: string): Promise<PetLookup | null>;
  listPatients(vetId: string): Promise<VetPatientLink[]>;
  createLink(input: CreateLinkInput, now: number): Promise<VetPatientLink>;
  listDeliveries(targetType: string, targetId: string): Promise<Delivery[]>;
  createDelivery(input: CreateDeliveryInput, now: number): Promise<Delivery>;
  patchDelivery(id: string, patch: PatchDeliveryInput, now: number): Promise<Delivery | null>;
  forwardDeliveryToVet(
    deliveryId: string,
    vetId: string,
    forwardedBy: string,
    now: number
  ): Promise<ForwardDeliveryResult | null>;
}

function nid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

function text(value: string, label: string, max = 80): string {
  const clean = value.trim();
  if (!clean) throw new CloudInputError(`請填寫${label}。`);
  if (clean.length > max) throw new CloudInputError(`${label}太長。`);
  return clean;
}

export function normalizeDoctorCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function normalizeSnapshot(raw: CloudSnapshot | null | undefined): CloudSnapshot | null {
  if (!raw || !Array.isArray(raw.clinics) || !Array.isArray(raw.vets)) return null;
  return {
    clinics: raw.clinics,
    vets: raw.vets,
    links: Array.isArray(raw.links) ? raw.links : [],
    deliveries: Array.isArray(raw.deliveries) ? raw.deliveries : [],
    logs: Array.isArray(raw.logs) ? raw.logs : [],
  };
}

export function createMemoryCloudStore(options?: {
  now?: number;
  snapshot?: CloudSnapshot | null;
  onChange?: (snapshot: CloudSnapshot) => void;
}): CloudStore {
  const seeded = options?.snapshot ? normalizeSnapshot(options.snapshot) : null;
  let state: CloudSnapshot = seeded ?? seedSnapshot(options?.now ?? Date.now());
  let tail: Promise<void> = Promise.resolve();

  const read = <T>(fn: (snap: CloudSnapshot) => T): Promise<T> => {
    const run = tail.then(() => fn(clone(state)));
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  const mutate = <T>(fn: (draft: CloudSnapshot) => T): Promise<T> => {
    const run = tail.then(() => {
      const draft = clone(state);
      const value = fn(draft);
      state = draft;
      options?.onChange?.(clone(state));
      return value;
    });
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  return {
    listClinics(now) {
      return read((snap) => snap.clinics.map((clinic) => toClinicView(clinic, snap.logs, snap.deliveries, now)));
    },
    listClinicVets(clinicId) {
      return read((snap) => snap.vets.filter((row) => row.clinicId === clinicId));
    },
    updateClinicStatus(id, input, now) {
      return mutate((snap) => {
        const clinic = snap.clinics.find((row) => row.id === id);
        if (!clinic) return null;
        const updatedBy = text(input.updatedBy, "更新者", 40);
        clinic.erStatus = input.status;
        if (typeof input.oxygenCage === "boolean") clinic.oxygenCage = input.oxygenCage;
        if (typeof input.erSurgery === "boolean") clinic.erSurgery = input.erSurgery;
        if (typeof input.icuWard === "boolean") clinic.icuWard = input.icuWard;
        const createdAt = new Date(now).toISOString();
        clinic.erStatusUpdatedAt = createdAt;
        clinic.erStatusUpdatedBy = updatedBy;
        snap.logs.push({
          id: nid("log"),
          clinicId: clinic.id,
          status: input.status,
          updatedBy,
          createdAt,
        });
        return toClinicView(clinic, snap.logs, snap.deliveries, now);
      });
    },
    lookupVet(code) {
      return read((snap) => {
        const doctorCode = normalizeDoctorCode(code);
        if (!doctorCode) return null;
        const vet = snap.vets.find((row) => row.doctorCode === doctorCode);
        if (!vet) return null;
        const clinic = snap.clinics.find((row) => row.id === vet.clinicId);
        if (!clinic) return null;
        return {
          vetId: vet.id,
          vetName: vet.name,
          doctorCode: vet.doctorCode,
          clinicId: clinic.id,
          clinicName: clinic.name,
          clinicPhone: clinic.phone,
        };
      });
    },
    registerVet(input, now) {
      return mutate((snap) => {
        const vetName = text(input.vetName, "醫師姓名", 40);
        const clinicName = text(input.clinicName, "院所名稱", 60);
        const specialty = (input.specialty || "一般臨床").trim().slice(0, 40) || "一般臨床";
        let clinic =
          (input.clinicId && snap.clinics.find((row) => row.id === input.clinicId)) ||
          snap.clinics.find((row) => row.name === clinicName) ||
          null;
        if (!clinic) {
          clinic = {
            id: nid("clinic"),
            name: clinicName,
            phone: "",
            district: "自訂院所",
            erStatus: "available",
            oxygenCage: false,
            erSurgery: false,
            icuWard: false,
            erStatusUpdatedAt: new Date(now).toISOString(),
            erStatusUpdatedBy: vetName,
          };
          snap.clinics.push(clinic);
        }
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let doctorCode = "";
        for (let attempt = 0; attempt < 20; attempt += 1) {
          let suffix = "";
          for (let i = 0; i < 4; i += 1) {
            suffix += chars[Math.floor(Math.random() * chars.length)];
          }
          const candidate = `DR-${suffix}`;
          if (!snap.vets.some((v) => v.doctorCode === candidate)) {
            doctorCode = candidate;
            break;
          }
        }
        if (!doctorCode) doctorCode = `DR-${nid("").slice(-4).toUpperCase()}`;
        const vet = {
          id: nid("vet"),
          clinicId: clinic.id,
          name: vetName,
          doctorCode,
          specialty,
        };
        snap.vets.push(vet);
        return {
          vetId: vet.id,
          vetName: vet.name,
          doctorCode: vet.doctorCode,
          clinicId: clinic.id,
          clinicName: clinic.name,
          clinicPhone: clinic.phone,
        };
      });
    },
    lookupPetByFriendCode(friendCode) {
      return read((snap) => {
        const clean = normalizeDoctorCode(friendCode);
        if (!clean) return null;
        const match = snap.links
          .slice()
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          .find((row) => row.friendCode.trim().toUpperCase() === clean);
        if (!match) return null;
        return {
          petId: match.petId,
          petName: match.petName,
          ownerName: match.ownerName,
          caseNo: match.caseNo,
          species: match.species,
          breed: match.breed,
          friendCode: match.friendCode,
        };
      });
    },
    listPatients(vetId) {
      return read((snap) =>
        snap.links
          .filter((row) => row.vetId === vetId)
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      );
    },
    createLink(input, now) {
      return mutate((snap) => {
        const vet = snap.vets.find((row) => row.id === input.vetId);
        if (!vet) throw new CloudInputError("找不到這位獸醫師。", 404);
        const petId = text(input.petId, "毛孩", 80);
        const existing = snap.links.find((row) => row.vetId === vet.id && row.petId === petId);
        if (existing) return existing;
        const link: VetPatientLink = {
          id: nid("link"),
          vetId: vet.id,
          petId,
          petName: text(input.petName, "毛孩名字"),
          ownerName: text(input.ownerName, "飼主", 40),
          caseNo: (input.caseNo || "").trim() || `NO-${petId.slice(-4).toUpperCase()}`,
          species: text(input.species, "物種", 40),
          breed: (input.breed || "").trim().slice(0, 80),
          friendCode: text(input.friendCode, "好友碼", 40),
          createdAt: new Date(now).toISOString(),
        };
        snap.links.push(link);
        return link;
      });
    },
    listDeliveries(targetType, targetId) {
      return read((snap) =>
        snap.deliveries
          .filter((row) => row.targetType === targetType && row.targetId === targetId)
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      );
    },
    createDelivery(input, now) {
      return mutate((snap) => {
        const payloadJson = JSON.stringify(input.payload ?? {});
        if (payloadJson.length > 48_000) throw new CloudInputError("這則內容太長。");
        const delivery: Delivery = {
          id: nid("del"),
          petId: text(input.petId, "毛孩", 80),
          petName: text(input.petName, "毛孩名字"),
          ownerName: text(input.ownerName || "飼主", "飼主", 40),
          kind: input.kind,
          targetType: input.targetType,
          targetId: text(input.targetId, "收件對象", 80),
          senderRole: text(input.senderRole, "寄件身分", 40),
          senderName: text(input.senderName, "寄件者"),
          urgencyLevel: input.urgencyLevel ?? null,
          etaMinutes: input.etaMinutes ?? null,
          clinicReply: null,
          clinicReplyAt: null,
          payloadJson,
          createdAt: new Date(now).toISOString(),
          readAt: null,
        };
        snap.deliveries.push(delivery);
        return delivery;
      });
    },
    patchDelivery(id, patch, now) {
      return mutate((snap) => {
        const delivery = snap.deliveries.find((row) => row.id === id);
        if (!delivery) return null;
        if (patch.read && !delivery.readAt) delivery.readAt = new Date(now).toISOString();
        if (typeof patch.etaMinutes === "number") delivery.etaMinutes = patch.etaMinutes;
        if (patch.clinicReply) {
          delivery.clinicReply = patch.clinicReply;
          delivery.clinicReplyAt = new Date(now).toISOString();
        }
        return delivery;
      });
    },
    forwardDeliveryToVet(deliveryId, vetId, forwardedBy, now) {
      return mutate((snap) => {
        const source = snap.deliveries.find((row) => row.id === deliveryId);
        if (!source) return null;
        if (source.targetType !== "clinic_er") {
          throw new CloudInputError("僅支援轉派急診院所收件匣內的案件。", 400);
        }
        const vet = snap.vets.find((row) => row.id === vetId);
        if (!vet) throw new CloudInputError("找不到指定的值班獸醫師。", 404);
        if (vet.clinicId !== source.targetId) {
          throw new CloudInputError("只能轉派給本院所的值班獸醫師。", 403);
        }
        const clinic = snap.clinics.find((row) => row.id === source.targetId) || null;
        const clinicName = clinic?.name || "急診院所";
        const actor = forwardedBy.trim().slice(0, 40) || "急診櫃台";
        const isoNow = new Date(now).toISOString();

        let srcPayload: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(source.payloadJson) as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            srcPayload = parsed as Record<string, unknown>;
          }
        } catch {
          srcPayload = {};
        }

        const existingPetLink = snap.links.find((row) => row.petId === source.petId);
        const hasVetLink = snap.links.some((row) => row.vetId === vet.id && row.petId === source.petId);
        if (!hasVetLink) {
          const species =
            typeof srcPayload.species === "string" && srcPayload.species.trim()
              ? srcPayload.species.trim()
              : existingPetLink?.species || "cat";
          const breed =
            typeof srcPayload.breed === "string" && srcPayload.breed.trim()
              ? srcPayload.breed.trim()
              : existingPetLink?.breed || "";
          const friendCode =
            typeof srcPayload.friendCode === "string" && srcPayload.friendCode.trim()
              ? srcPayload.friendCode.trim()
              : existingPetLink?.friendCode || `ER-${source.petId.slice(-6).toUpperCase()}`;
          snap.links.push({
            id: nid("link"),
            vetId: vet.id,
            petId: source.petId,
            petName: source.petName,
            ownerName: source.ownerName,
            caseNo: `ER-${source.petId.slice(-4).toUpperCase()}`,
            species,
            breed,
            friendCode,
            createdAt: isoNow,
          });
        }

        const vetPayload = {
          ...srcPayload,
          forwardedFromClinicId: clinic?.id || source.targetId,
          forwardedFromClinicName: clinicName,
          forwardedBy: actor,
          forwardedAt: isoNow,
          sourceDeliveryId: source.id,
        };
        const vetDelivery: Delivery = {
          id: nid("del"),
          petId: source.petId,
          petName: source.petName,
          ownerName: source.ownerName,
          kind: source.kind,
          targetType: "vet",
          targetId: vet.id,
          senderRole: "clinic_er",
          senderName: `${clinicName} ${actor}（急診轉派）`,
          urgencyLevel: source.urgencyLevel,
          etaMinutes: source.etaMinutes,
          clinicReply: null,
          clinicReplyAt: null,
          payloadJson: JSON.stringify(vetPayload),
          createdAt: isoNow,
          readAt: null,
        };
        snap.deliveries.push(vetDelivery);

        if (!source.clinicReply) {
          source.clinicReply = "accepted";
          source.clinicReplyAt = isoNow;
        }
        source.payloadJson = JSON.stringify({
          ...srcPayload,
          forwardedToVetId: vet.id,
          forwardedToVetName: vet.name,
          forwardedToDoctorCode: vet.doctorCode,
          forwardedAt: isoNow,
          forwardedDeliveryId: vetDelivery.id,
        });

        return {
          sourceDelivery: source,
          vetDelivery,
          vet,
        };
      });
    },
  };
}

let fallbackStore: CloudStore | null = null;

export function fallbackCloudStore(): CloudStore {
  if (!fallbackStore) fallbackStore = createMemoryCloudStore({ now: Date.now() });
  return fallbackStore;
}

export function resetFallbackCloudStore(): void {
  fallbackStore = null;
}
