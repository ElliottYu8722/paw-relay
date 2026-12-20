import { generatePetFriendCode } from "./petUtils.ts";

export type PatientSortKey = "ownerName" | "petName" | "caseNo";

export interface PatientDirectoryFields {
  id: string;
  name: string;
  ownerName?: string;
  caseNo?: string;
  friendCode?: string;
}

/** A cloud link that belongs to one vet. Other vets at the same clinic are excluded. */
export interface VetPatientScopeLink {
  vetId: string;
  petId: string;
  petName: string;
  ownerName: string;
  caseNo: string;
  species?: string;
  breed?: string;
  friendCode?: string;
}

export interface ScopedVetPatient extends PatientDirectoryFields {
  species?: string;
  breed?: string;
  hasLocalChart: boolean;
}

export const FRIEND_CODE_NOT_FOUND = "找不到符合的毛孩好友碼";

export function filterPatientDirectory<T extends PatientDirectoryFields>(
  pets: T[],
  query: string
): T[] {
  const needle = query.trim().toLocaleLowerCase("zh-Hant");
  if (!needle) return [...pets];
  return pets.filter((pet) =>
    [pet.ownerName, pet.name, pet.caseNo].some((field) =>
      (field || "").toLocaleLowerCase("zh-Hant").includes(needle)
    )
  );
}

export function sortPatientDirectory<T extends PatientDirectoryFields>(
  pets: T[],
  key: PatientSortKey
): T[] {
  const valueOf = (pet: T) => {
    if (key === "petName") return pet.name || "";
    if (key === "caseNo") return pet.caseNo || "";
    return pet.ownerName || "";
  };
  return [...pets].sort((a, b) =>
    valueOf(a).localeCompare(valueOf(b), "zh-Hant", { numeric: true, sensitivity: "base" })
  );
}

export function listPatientDirectory<T extends PatientDirectoryFields>(
  pets: T[],
  query: string,
  sort: PatientSortKey
): T[] {
  return sortPatientDirectory(filterPatientDirectory(pets, query), sort);
}

/**
 * The vet directory is the logged-in doctor's cloud links only.
 * Owner name and case number come from that link, not from another vet's local chart.
 */
export function scopePatientsToVet<T extends PatientDirectoryFields & { species?: string; breed?: string }>(
  localPets: T[],
  links: VetPatientScopeLink[],
  vetId: string
): ScopedVetPatient[] {
  return links
    .filter((link) => link.vetId === vetId)
    .map((link) => {
      const local = localPets.find((pet) => pet.id === link.petId);
      return {
        id: link.petId,
        name: link.petName || local?.name || "",
        ownerName: link.ownerName,
        caseNo: link.caseNo,
        friendCode: link.friendCode || local?.friendCode,
        species: link.species || local?.species,
        breed: link.breed || local?.breed,
        hasLocalChart: Boolean(local),
      };
    });
}

/**
 * Match a friend code exactly. An unknown code returns an error and never
 * substitutes some other patient.
 */
export function lookupPetByFriendCode<T extends PatientDirectoryFields>(
  pets: T[],
  code: string
): { pet: T | null; error: string | null } {
  const clean = code.trim().toUpperCase();
  if (!clean) return { pet: null, error: null };
  const pet =
    pets.find(
      (item) => (item.friendCode || generatePetFriendCode(item.id, item.name)).toUpperCase() === clean
    ) ?? null;
  if (!pet) return { pet: null, error: FRIEND_CODE_NOT_FOUND };
  return { pet, error: null };
}

function normalizeSpecies(raw?: string): string {
  const value = (raw || "").trim().toLowerCase();
  if (value === "cat" || value.includes("貓")) return "cat";
  if (value === "dog" || value.includes("犬") || value.includes("狗")) return "dog";
  return value || "other";
}

/** Match an incoming DJ1 emergency handoff pet against existing patients. */
export function matchHandoffToPatient<T extends PatientDirectoryFields & { species?: string }>(
  patients: T[],
  incoming: { name?: string; species?: string } | null | undefined
): T | null {
  const targetName = (incoming?.name || "").trim().toLocaleLowerCase("zh-Hant");
  if (!targetName) return null;
  const targetSpecies = normalizeSpecies(incoming?.species);
  const exact = patients.find(
    (p) =>
      p.name.trim().toLocaleLowerCase("zh-Hant") === targetName &&
      (!incoming?.species || normalizeSpecies(p.species) === targetSpecies)
  );
  if (exact) return exact;
  return (
    patients.find((p) => p.name.trim().toLocaleLowerCase("zh-Hant") === targetName) ?? null
  );
}

/** Suggest a readable next clinic case number, e.g. PR-7K3P-02. */
export function suggestNextCaseNo(doctorCode: string, existingCount: number): string {
  const suffix = doctorCode.replace(/^DR-/i, "").replace(/[^A-Z0-9]/gi, "").toUpperCase() || "VET";
  const seq = String(Math.max(1, existingCount + 1)).padStart(2, "0");
  return `PR-${suffix}-${seq}`;
}
