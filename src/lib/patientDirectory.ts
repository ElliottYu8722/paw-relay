import { generatePetFriendCode } from "./petUtils.ts";

export type PatientSortKey = "ownerName" | "petName" | "caseNo";

export interface PatientDirectoryFields {
  id: string;
  name: string;
  ownerName?: string;
  caseNo?: string;
  friendCode?: string;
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
