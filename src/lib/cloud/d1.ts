import { toClinicView } from "./logic.ts";
import { seedSnapshot } from "./seed.ts";
import { CloudInputError, normalizeDoctorCode, type CloudStore } from "./store.ts";
import type {
  Clinic,
  ClinicReply,
  ClinicStatusLog,
  ClinicView,
  CreateDeliveryInput,
  CreateLinkInput,
  Delivery,
  DeliveryKind,
  DeliveryTargetType,
  ErStatus,
  ForwardDeliveryResult,
  PatchDeliveryInput,
  PetLookup,
  RegisterVetInput,
  UpdateClinicStatusInput,
  UrgencyLevel,
  Vet,
  VetLookup,
  VetPatientLink,
} from "./types.ts";

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown>;
}

type ClinicRow = {
  id: string;
  name: string;
  phone: string;
  district: string;
  er_status: ErStatus;
  oxygen_cage: number | boolean;
  er_surgery: number | boolean;
  icu_ward: number | boolean;
  er_status_updated_at: string;
  er_status_updated_by: string;
};

type LogRow = {
  id: string;
  clinic_id: string;
  status: ErStatus;
  updated_by: string;
  created_at: string;
};

type VetRow = {
  id: string;
  clinic_id: string;
  name: string;
  doctor_code: string;
  specialty: string;
};

type LinkRow = {
  id: string;
  vet_id: string;
  pet_id: string;
  pet_name: string;
  owner_name: string;
  case_no: string;
  species: string;
  breed: string;
  friend_code: string;
  created_at: string;
};

type DeliveryRow = {
  id: string;
  pet_id: string;
  pet_name: string;
  owner_name: string;
  kind: DeliveryKind;
  target_type: DeliveryTargetType;
  target_id: string;
  sender_role: string;
  sender_name: string;
  urgency_level: UrgencyLevel | null;
  eta_minutes: number | null;
  clinic_reply: ClinicReply | null;
  clinic_reply_at: string | null;
  payload_json: string;
  created_at: string;
  read_at: string | null;
};

function bit(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function num(value: boolean): number {
  return value ? 1 : 0;
}

function clinicFromRow(row: ClinicRow): Clinic {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    district: row.district,
    erStatus: row.er_status,
    oxygenCage: bit(row.oxygen_cage),
    erSurgery: bit(row.er_surgery),
    icuWard: bit(row.icu_ward),
    erStatusUpdatedAt: row.er_status_updated_at,
    erStatusUpdatedBy: row.er_status_updated_by,
  };
}

function logFromRow(row: LogRow): ClinicStatusLog {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    status: row.status,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
  };
}

function vetFromRow(row: VetRow): Vet {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    name: row.name,
    doctorCode: row.doctor_code,
    specialty: row.specialty,
  };
}

function linkFromRow(row: LinkRow): VetPatientLink {
  return {
    id: row.id,
    vetId: row.vet_id,
    petId: row.pet_id,
    petName: row.pet_name,
    ownerName: row.owner_name,
    caseNo: row.case_no,
    species: row.species,
    breed: row.breed,
    friendCode: row.friend_code,
    createdAt: row.created_at,
  };
}

function deliveryFromRow(row: DeliveryRow): Delivery {
  return {
    id: row.id,
    petId: row.pet_id,
    petName: row.pet_name,
    ownerName: row.owner_name,
    kind: row.kind,
    targetType: row.target_type,
    targetId: row.target_id,
    senderRole: row.sender_role,
    senderName: row.sender_name,
    urgencyLevel: row.urgency_level,
    etaMinutes: row.eta_minutes,
    clinicReply: row.clinic_reply,
    clinicReplyAt: row.clinic_reply_at,
    payloadJson: row.payload_json,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

async function rows<T>(stmt: D1PreparedStatement): Promise<T[]> {
  const out = await stmt.all<T>();
  return out.results ?? [];
}

function nid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

async function seedIfEmpty(db: D1Database, now: number): Promise<void> {
  const count = await db.prepare("SELECT COUNT(*) AS n FROM clinics").first<{ n: number }>();
  if (count && Number(count.n) > 0) return;
  const snap = seedSnapshot(now);
  const statements: D1PreparedStatement[] = [];
  for (const clinic of snap.clinics) {
    statements.push(
      db
        .prepare(
          `INSERT INTO clinics (
            id, name, phone, district, er_status, oxygen_cage, er_surgery, icu_ward, er_status_updated_at, er_status_updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          clinic.id,
          clinic.name,
          clinic.phone,
          clinic.district,
          clinic.erStatus,
          num(clinic.oxygenCage),
          num(clinic.erSurgery),
          num(clinic.icuWard),
          clinic.erStatusUpdatedAt,
          clinic.erStatusUpdatedBy
        )
    );
  }
  for (const vet of snap.vets) {
    statements.push(
      db
        .prepare("INSERT INTO vets (id, clinic_id, name, doctor_code, specialty) VALUES (?, ?, ?, ?, ?)")
        .bind(vet.id, vet.clinicId, vet.name, vet.doctorCode, vet.specialty)
    );
  }
  for (const link of snap.links) {
    statements.push(
      db
        .prepare(
          `INSERT INTO vet_patient_links (
            id, vet_id, pet_id, pet_name, owner_name, case_no, species, breed, friend_code, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          link.id,
          link.vetId,
          link.petId,
          link.petName,
          link.ownerName,
          link.caseNo,
          link.species,
          link.breed,
          link.friendCode,
          link.createdAt
        )
    );
  }
  for (const log of snap.logs) {
    statements.push(
      db
        .prepare("INSERT INTO clinic_status_logs (id, clinic_id, status, updated_by, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(log.id, log.clinicId, log.status, log.updatedBy, log.createdAt)
    );
  }
  for (const delivery of snap.deliveries) {
    statements.push(
      db
        .prepare(
          `INSERT INTO deliveries (
            id, pet_id, pet_name, owner_name, kind, target_type, target_id, sender_role, sender_name,
            urgency_level, eta_minutes, clinic_reply, clinic_reply_at, payload_json, created_at, read_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          delivery.id,
          delivery.petId,
          delivery.petName,
          delivery.ownerName,
          delivery.kind,
          delivery.targetType,
          delivery.targetId,
          delivery.senderRole,
          delivery.senderName,
          delivery.urgencyLevel,
          delivery.etaMinutes,
          delivery.clinicReply,
          delivery.clinicReplyAt,
          delivery.payloadJson,
          delivery.createdAt,
          delivery.readAt
        )
    );
  }
  if (statements.length) await db.batch(statements);
}

async function loadBoard(db: D1Database, now: number): Promise<{ clinics: Clinic[]; logs: ClinicStatusLog[]; reds: Delivery[] }> {
  const cutoff = new Date(now - 30 * 60 * 1000).toISOString();
  const [clinicRows, logRows, redRows] = await Promise.all([
    rows<ClinicRow>(db.prepare("SELECT * FROM clinics")),
    rows<LogRow>(db.prepare("SELECT * FROM clinic_status_logs ORDER BY created_at DESC")),
    rows<DeliveryRow>(
      db
        .prepare(
          `SELECT * FROM deliveries
           WHERE target_type = 'clinic_er' AND kind = 'er_handover' AND urgency_level = 'red' AND created_at >= ?`
        )
        .bind(cutoff)
    ),
  ]);
  return {
    clinics: clinicRows.map(clinicFromRow),
    logs: logRows.map(logFromRow),
    reds: redRows.map(deliveryFromRow),
  };
}

export function createD1CloudStore(db: D1Database): CloudStore {
  let ready: Promise<void> | null = null;
  const ensure = () => {
    if (!ready) ready = seedIfEmpty(db, Date.now());
    return ready;
  };

  return {
    async listClinics(now) {
      await ensure();
      const board = await loadBoard(db, now);
      return board.clinics.map((clinic) => toClinicView(clinic, board.logs, board.reds, now));
    },
    async listClinicVets(clinicId) {
      await ensure();
      const list = await rows<VetRow>(
        db.prepare("SELECT * FROM vets WHERE clinic_id = ? ORDER BY name ASC").bind(clinicId)
      );
      return list.map(vetFromRow);
    },
    async updateClinicStatus(id, input: UpdateClinicStatusInput, now) {
      await ensure();
      const current = await db.prepare("SELECT * FROM clinics WHERE id = ?").bind(id).first<ClinicRow>();
      if (!current) return null;
      const clinic = clinicFromRow(current);
      const updatedBy = input.updatedBy.trim();
      if (!updatedBy) throw new CloudInputError("請填寫更新者。");
      const oxygen = typeof input.oxygenCage === "boolean" ? input.oxygenCage : clinic.oxygenCage;
      const surgery = typeof input.erSurgery === "boolean" ? input.erSurgery : clinic.erSurgery;
      const icu = typeof input.icuWard === "boolean" ? input.icuWard : clinic.icuWard;
      const createdAt = new Date(now).toISOString();
      const logId = nid("log");
      await db.batch([
        db
          .prepare(
            `UPDATE clinics
             SET er_status = ?, oxygen_cage = ?, er_surgery = ?, icu_ward = ?, er_status_updated_at = ?, er_status_updated_by = ?
             WHERE id = ?`
          )
          .bind(input.status, num(oxygen), num(surgery), num(icu), createdAt, updatedBy, id),
        db
          .prepare("INSERT INTO clinic_status_logs (id, clinic_id, status, updated_by, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(logId, id, input.status, updatedBy, createdAt),
      ]);
      const board = await loadBoard(db, now);
      const next = board.clinics.find((row) => row.id === id);
      return next ? toClinicView(next, board.logs, board.reds, now) : null;
    },
    async lookupVet(code): Promise<VetLookup | null> {
      await ensure();
      const doctorCode = normalizeDoctorCode(code);
      if (!doctorCode) return null;
      const vet = await db.prepare("SELECT * FROM vets WHERE doctor_code = ?").bind(doctorCode).first<VetRow>();
      if (!vet) return null;
      const clinic = await db.prepare("SELECT * FROM clinics WHERE id = ?").bind(vet.clinic_id).first<ClinicRow>();
      if (!clinic) return null;
      return {
        vetId: vet.id,
        vetName: vet.name,
        doctorCode: vet.doctor_code,
        clinicId: clinic.id,
        clinicName: clinic.name,
        clinicPhone: clinic.phone,
      };
    },
    async registerVet(input: RegisterVetInput, now): Promise<VetLookup> {
      await ensure();
      const vetName = input.vetName.trim().slice(0, 40);
      const clinicName = input.clinicName.trim().slice(0, 60);
      if (!vetName || !clinicName) throw new CloudInputError("請填寫醫師姓名與院所名稱。");
      const specialty = (input.specialty || "一般臨床").trim().slice(0, 40) || "一般臨床";
      let clinic: ClinicRow | null = null;
      if (input.clinicId) {
        clinic = await db.prepare("SELECT * FROM clinics WHERE id = ?").bind(input.clinicId).first<ClinicRow>();
      }
      if (!clinic) {
        clinic = await db.prepare("SELECT * FROM clinics WHERE name = ?").bind(clinicName).first<ClinicRow>();
      }
      if (!clinic) {
        const clinicId = nid("clinic");
        const createdAt = new Date(now).toISOString();
        await db
          .prepare(
            `INSERT INTO clinics (id, name, phone, district, er_status, oxygen_cage, er_surgery, icu_ward, er_status_updated_at, er_status_updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(clinicId, clinicName, "", "自訂院所", "available", 0, 0, 0, createdAt, vetName)
          .run();
        clinic = {
          id: clinicId,
          name: clinicName,
          phone: "",
          district: "自訂院所",
          er_status: "available",
          oxygen_cage: 0,
          er_surgery: 0,
          icu_ward: 0,
          er_status_updated_at: createdAt,
          er_status_updated_by: vetName,
        };
      }
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let doctorCode = "";
      for (let attempt = 0; attempt < 15; attempt += 1) {
        let suffix = "";
        for (let i = 0; i < 4; i += 1) {
          suffix += chars[Math.floor(Math.random() * chars.length)];
        }
        const candidate = `DR-${suffix}`;
        const taken = await db.prepare("SELECT id FROM vets WHERE doctor_code = ?").bind(candidate).first<{ id: string }>();
        if (!taken) {
          doctorCode = candidate;
          break;
        }
      }
      if (!doctorCode) doctorCode = `DR-${nid("").slice(-4).toUpperCase()}`;
      const vetId = nid("vet");
      await db
        .prepare("INSERT INTO vets (id, clinic_id, name, doctor_code, specialty) VALUES (?, ?, ?, ?, ?)")
        .bind(vetId, clinic.id, vetName, doctorCode, specialty)
        .run();
      return {
        vetId,
        vetName,
        doctorCode,
        clinicId: clinic.id,
        clinicName: clinic.name,
        clinicPhone: clinic.phone,
      };
    },
    async lookupPetByFriendCode(friendCode: string): Promise<PetLookup | null> {
      await ensure();
      const clean = normalizeDoctorCode(friendCode);
      if (!clean) return null;
      const row = await db
        .prepare("SELECT * FROM vet_patient_links WHERE UPPER(friend_code) = ? ORDER BY created_at DESC LIMIT 1")
        .bind(clean)
        .first<LinkRow>();
      if (!row) return null;
      return {
        petId: row.pet_id,
        petName: row.pet_name,
        ownerName: row.owner_name,
        caseNo: row.case_no,
        species: row.species,
        breed: row.breed,
        friendCode: row.friend_code,
      };
    },
    async listPatients(vetId) {
      await ensure();
      const list = await rows<LinkRow>(
        db.prepare("SELECT * FROM vet_patient_links WHERE vet_id = ? ORDER BY created_at DESC").bind(vetId)
      );
      return list.map(linkFromRow);
    },
    async createLink(input: CreateLinkInput, now) {
      await ensure();
      const vet = await db.prepare("SELECT id FROM vets WHERE id = ?").bind(input.vetId).first<{ id: string }>();
      if (!vet) throw new CloudInputError("找不到這位獸醫師。", 404);
      const petId = input.petId.trim();
      if (!petId || !input.petName.trim() || !input.ownerName.trim() || !input.friendCode.trim()) {
        throw new CloudInputError("請補齊毛孩與飼主資料。");
      }
      const existing = await db
        .prepare("SELECT * FROM vet_patient_links WHERE vet_id = ? AND pet_id = ?")
        .bind(input.vetId, petId)
        .first<LinkRow>();
      if (existing) return linkFromRow(existing);
      const link: VetPatientLink = {
        id: nid("link"),
        vetId: input.vetId,
        petId,
        petName: input.petName.trim(),
        ownerName: input.ownerName.trim(),
        caseNo: (input.caseNo || "").trim() || `NO-${petId.slice(-4).toUpperCase()}`,
        species: input.species.trim() || "other",
        breed: (input.breed || "").trim(),
        friendCode: input.friendCode.trim(),
        createdAt: new Date(now).toISOString(),
      };
      await db
        .prepare(
          `INSERT INTO vet_patient_links (
            id, vet_id, pet_id, pet_name, owner_name, case_no, species, breed, friend_code, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          link.id,
          link.vetId,
          link.petId,
          link.petName,
          link.ownerName,
          link.caseNo,
          link.species,
          link.breed,
          link.friendCode,
          link.createdAt
        )
        .run();
      return link;
    },
    async listDeliveries(targetType, targetId) {
      await ensure();
      const list = await rows<DeliveryRow>(
        db
          .prepare("SELECT * FROM deliveries WHERE target_type = ? AND target_id = ? ORDER BY created_at DESC")
          .bind(targetType, targetId)
      );
      return list.map(deliveryFromRow);
    },
    async createDelivery(input: CreateDeliveryInput, now) {
      await ensure();
      const payloadJson = JSON.stringify(input.payload ?? {});
      if (payloadJson.length > 48_000) throw new CloudInputError("這則內容太長。");
      const delivery: Delivery = {
        id: nid("del"),
        petId: input.petId.trim(),
        petName: input.petName.trim(),
        ownerName: (input.ownerName || "飼主").trim(),
        kind: input.kind,
        targetType: input.targetType,
        targetId: input.targetId.trim(),
        senderRole: input.senderRole.trim(),
        senderName: input.senderName.trim(),
        urgencyLevel: input.urgencyLevel ?? null,
        etaMinutes: input.etaMinutes ?? null,
        clinicReply: null,
        clinicReplyAt: null,
        payloadJson,
        createdAt: new Date(now).toISOString(),
        readAt: null,
      };
      if (!delivery.petId || !delivery.petName || !delivery.targetId || !delivery.senderName) {
        throw new CloudInputError("請補齊收件資料。");
      }
      await db
        .prepare(
          `INSERT INTO deliveries (
            id, pet_id, pet_name, owner_name, kind, target_type, target_id, sender_role, sender_name,
            urgency_level, eta_minutes, clinic_reply, clinic_reply_at, payload_json, created_at, read_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          delivery.id,
          delivery.petId,
          delivery.petName,
          delivery.ownerName,
          delivery.kind,
          delivery.targetType,
          delivery.targetId,
          delivery.senderRole,
          delivery.senderName,
          delivery.urgencyLevel,
          delivery.etaMinutes,
          delivery.clinicReply,
          delivery.clinicReplyAt,
          delivery.payloadJson,
          delivery.createdAt,
          delivery.readAt
        )
        .run();
      return delivery;
    },
    async patchDelivery(id, patch: PatchDeliveryInput, now) {
      await ensure();
      const current = await db.prepare("SELECT * FROM deliveries WHERE id = ?").bind(id).first<DeliveryRow>();
      if (!current) return null;
      const delivery = deliveryFromRow(current);
      if (patch.read && !delivery.readAt) delivery.readAt = new Date(now).toISOString();
      if (typeof patch.etaMinutes === "number") delivery.etaMinutes = patch.etaMinutes;
      if (patch.clinicReply) {
        delivery.clinicReply = patch.clinicReply;
        delivery.clinicReplyAt = new Date(now).toISOString();
      }
      await db
        .prepare("UPDATE deliveries SET eta_minutes = ?, clinic_reply = ?, clinic_reply_at = ?, read_at = ? WHERE id = ?")
        .bind(delivery.etaMinutes, delivery.clinicReply, delivery.clinicReplyAt, delivery.readAt, id)
        .run();
      return delivery;
    },
    async forwardDeliveryToVet(deliveryId, vetId, forwardedBy, now): Promise<ForwardDeliveryResult | null> {
      await ensure();
      const current = await db.prepare("SELECT * FROM deliveries WHERE id = ?").bind(deliveryId).first<DeliveryRow>();
      if (!current) return null;
      const source = deliveryFromRow(current);
      if (source.targetType !== "clinic_er") {
        throw new CloudInputError("僅支援轉派急診院所收件匣內的案件。", 400);
      }
      const vetRow = await db.prepare("SELECT * FROM vets WHERE id = ?").bind(vetId).first<VetRow>();
      if (!vetRow) throw new CloudInputError("找不到指定的值班獸醫師。", 404);
      const vet = vetFromRow(vetRow);
      if (vet.clinicId !== source.targetId) {
        throw new CloudInputError("只能轉派給本院所的值班獸醫師。", 403);
      }
      const clinicRow = await db.prepare("SELECT * FROM clinics WHERE id = ?").bind(source.targetId).first<ClinicRow>();
      const clinicName = clinicRow?.name || "急診院所";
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

      const existingForVet = await db
        .prepare("SELECT id FROM vet_patient_links WHERE vet_id = ? AND pet_id = ?")
        .bind(vet.id, source.petId)
        .first<{ id: string }>();

      const statements: D1PreparedStatement[] = [];
      if (!existingForVet) {
        const anyPetLink = await db
          .prepare("SELECT * FROM vet_patient_links WHERE pet_id = ? ORDER BY created_at DESC LIMIT 1")
          .bind(source.petId)
          .first<LinkRow>();
        const species =
          typeof srcPayload.species === "string" && srcPayload.species.trim()
            ? srcPayload.species.trim()
            : anyPetLink?.species || "cat";
        const breed =
          typeof srcPayload.breed === "string" && srcPayload.breed.trim()
            ? srcPayload.breed.trim()
            : anyPetLink?.breed || "";
        const friendCode =
          typeof srcPayload.friendCode === "string" && srcPayload.friendCode.trim()
            ? srcPayload.friendCode.trim()
            : anyPetLink?.friend_code || `ER-${source.petId.slice(-6).toUpperCase()}`;
        statements.push(
          db
            .prepare(
              `INSERT INTO vet_patient_links (
                id, vet_id, pet_id, pet_name, owner_name, case_no, species, breed, friend_code, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              nid("link"),
              vet.id,
              source.petId,
              source.petName,
              source.ownerName,
              `ER-${source.petId.slice(-4).toUpperCase()}`,
              species,
              breed,
              friendCode,
              isoNow
            )
        );
      }

      const vetPayload = {
        ...srcPayload,
        forwardedFromClinicId: clinicRow?.id || source.targetId,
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
      statements.push(
        db
          .prepare(
            `INSERT INTO deliveries (
              id, pet_id, pet_name, owner_name, kind, target_type, target_id, sender_role, sender_name,
              urgency_level, eta_minutes, clinic_reply, clinic_reply_at, payload_json, created_at, read_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            vetDelivery.id,
            vetDelivery.petId,
            vetDelivery.petName,
            vetDelivery.ownerName,
            vetDelivery.kind,
            vetDelivery.targetType,
            vetDelivery.targetId,
            vetDelivery.senderRole,
            vetDelivery.senderName,
            vetDelivery.urgencyLevel,
            vetDelivery.etaMinutes,
            vetDelivery.clinicReply,
            vetDelivery.clinicReplyAt,
            vetDelivery.payloadJson,
            vetDelivery.createdAt,
            vetDelivery.readAt
          )
      );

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
      statements.push(
        db
          .prepare("UPDATE deliveries SET clinic_reply = ?, clinic_reply_at = ?, payload_json = ? WHERE id = ?")
          .bind(source.clinicReply, source.clinicReplyAt, source.payloadJson, source.id)
      );

      await db.batch(statements);
      return { sourceDelivery: source, vetDelivery, vet };
    },
  };
}
