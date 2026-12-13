import LZString from "lz-string";
import type {
  BloodTestReport,
  ClinicVisit,
  FriendConnection,
  ImagingReportRecord,
  PreventionRecord,
} from "../types/pet.ts";

/**
 * Portable Vet <-> Owner Transfer Packet (PAWSYNC1.*)
 * Works across completely separate devices via QR code, LINE link, or copy-paste code
 * even on static GitHub Pages with zero backend servers!
 */
export interface VetToOwnerSyncPacket {
  v: 1;
  kind: "vet_push";
  sentAt: string;
  clinicName: string;
  vetName: string;
  clinicCode: string;
  targetPetName?: string;
  targetPetFriendCode?: string;
  friendConnection?: Omit<FriendConnection, "id" | "petId">;
  visit?: Omit<ClinicVisit, "id" | "petId">;
  bloodTest?: Omit<BloodTestReport, "id" | "petId" | "photoRef">;
  prevention?: Omit<PreventionRecord, "id" | "petId">;
  imagingReports?: Omit<ImagingReportRecord, "id" | "petId">[];
}

const SYNC_PREFIX = "PAWSYNC1.";

export function encodeVetSyncPacket(packet: VetToOwnerSyncPacket): string {
  return SYNC_PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify(packet));
}

export function decodeVetSyncPacket(raw: string): VetToOwnerSyncPacket | null {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(SYNC_PREFIX);
  const body =
    idx >= 0 ? trimmed.slice(idx + SYNC_PREFIX.length).split(/[\s#&]/)[0] : trimmed;
  try {
    const json = LZString.decompressFromEncodedURIComponent(body);
    if (!json) return null;
    const parsed = JSON.parse(json) as VetToOwnerSyncPacket;
    if (!parsed || parsed.v !== 1 || parsed.kind !== "vet_push") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildVetSyncShareUrl(code: string, baseUrl?: string): string {
  const originBase =
    baseUrl ||
    (typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}`
      : "https://elliottyu8722.github.io/paw-relay/");
  const cleanBase = originBase.split("?")[0].split("#")[0];
  return `${cleanBase}?vet_sync=${encodeURIComponent(code)}`;
}
