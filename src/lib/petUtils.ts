import { DefecationStatus, DiaryEntry, PetProfile, Species, UrinationStatus } from "@/types/pet";

export const DOG_BREED_KEYWORDS = [
  "狗",
  "犬",
  "土狗",
  "米克斯犬",
  "柴",
  "柯基",
  "貴賓",
  "法鬥",
  "巴哥",
  "黃金",
  "拉布拉多",
  "臘腸",
  "博美",
  "馬爾濟斯",
  "瑪爾濟斯",
  "吉娃娃",
  "哈士奇",
  "邊牧",
  "米格魯",
  "雪納瑞",
  "薩摩耶",
  "比熊",
  "西施",
  "約克夏",
  "秋田",
  "杜賓",
  "牧羊",
  "鬆獅",
];

export const CAT_BREED_KEYWORDS = [
  "貓",
  "美短",
  "英短",
  "布偶",
  "橘貓",
  "三花",
  "賓士",
  "折耳",
  "波斯",
  "緬因",
  "曼赤肯",
  "暹羅",
  "加菲",
  "挪威森林",
  "玳瑁",
];

/**
 * Infers species from a user-entered breed string.
 * Returns null when ambiguous (e.g., plain "米克斯") so user selection is preserved.
 */
export function inferSpeciesFromBreed(breed: string): Species | null {
  const normalized = breed.trim().toLowerCase();
  if (!normalized) return null;

  const isDog =
    DOG_BREED_KEYWORDS.some((kw) => normalized.includes(kw)) ||
    /\b(dog|canine|shiba|corgi|poodle|husky|beagle|chihuahua|golden|labrador)\b/i.test(normalized);
  const isCat =
    CAT_BREED_KEYWORDS.some((kw) => normalized.includes(kw)) ||
    /\b(cat|feline|ragdoll|persian|siamese|bengal)\b/i.test(normalized);

  if (isDog && !isCat) return "dog";
  if (isCat && !isDog) return "cat";
  return null;
}

export const MALE_CAT_URINARY_REMINDER = "公貓（排尿異常高敏提醒）";

/**
 * Computes clinical high-risk reminder tags strictly from current species, sex, age, and chronic history.
 * Male-cat urinary reminder is ONLY emitted when species === "cat" && sex === "male".
 */
export function computeHighRiskFactors(params: {
  species: Species;
  sex: "male" | "female";
  ageYears: number;
  chronicConditions: string[];
}): string[] {
  const riskFactors: string[] = [];
  if (params.ageYears >= 10) riskFactors.push(`高齡（${params.ageYears} 歲）`);
  if (params.ageYears < 1) riskFactors.push("幼齡（<1 歲）");
  if (params.species === "cat" && params.sex === "male") {
    riskFactors.push(MALE_CAT_URINARY_REMINDER);
  }
  params.chronicConditions.forEach((c) => {
    const trimmed = c.trim();
    if (trimmed) riskFactors.push(`既有病史：${trimmed}`);
  });
  return riskFactors;
}

/**
 * Defensive sanitizer ensuring non-male-cat pets can never carry stale male-cat reminders.
 */
export function sanitizePetHighRiskFactors(pet: PetProfile): PetProfile {
  const isMaleCat = pet.species === "cat" && pet.sex === "male";
  const filtered = (pet.highRiskFactors || []).filter((factor) => {
    if (!isMaleCat && (factor.includes("公貓") || factor.includes("排尿異常高敏提醒"))) {
      return false;
    }
    return true;
  });
  return { ...pet, highRiskFactors: filtered };
}

export const URINATION_STATUS_OPTIONS: UrinationStatus[] = [
  "正常",
  "頻尿",
  "尿量減少",
  "無尿・排尿困難",
  "血尿",
  "其他",
];

export const DEFECATION_STATUS_OPTIONS: DefecationStatus[] = [
  "正常成型",
  "偏軟",
  "腹瀉水瀉",
  "便秘・未排便",
  "血便・黑便",
  "其他",
];

export interface ResolvedEliminationField {
  status: string;
  note?: string;
  isAbnormal: boolean;
  isLegacyFallback: boolean;
}

export function resolveUrination(
  entry: Pick<DiaryEntry, "urinationStatus" | "urinationNote" | "elimination">
): ResolvedEliminationField {
  if (entry.urinationStatus) {
    return {
      status: entry.urinationStatus,
      note: entry.urinationNote?.trim() || undefined,
      isAbnormal: entry.urinationStatus !== "正常",
      isLegacyFallback: false,
    };
  }
  const legacy = entry.elimination?.trim();
  if (!legacy || legacy === "正常" || legacy === "排尿與排便正常") {
    return { status: "正常", isAbnormal: false, isLegacyFallback: true };
  }
  return {
    status: "舊版紀錄",
    note: legacy,
    isAbnormal: /無尿|困難|血尿|頻尿|異常|減少|急診/.test(legacy),
    isLegacyFallback: true,
  };
}

export function resolveDefecation(
  entry: Pick<DiaryEntry, "defecationStatus" | "defecationNote" | "elimination">
): ResolvedEliminationField {
  if (entry.defecationStatus) {
    return {
      status: entry.defecationStatus,
      note: entry.defecationNote?.trim() || undefined,
      isAbnormal: entry.defecationStatus !== "正常成型",
      isLegacyFallback: false,
    };
  }
  const legacy = entry.elimination?.trim();
  if (!legacy || legacy === "正常" || legacy === "排尿與排便正常") {
    return { status: "正常成型", isAbnormal: false, isLegacyFallback: true };
  }
  return {
    status: "舊版未分項",
    note: legacy,
    isAbnormal: /軟|腹瀉|水瀉|便秘|血便|黑便|異常/.test(legacy),
    isLegacyFallback: true,
  };
}

export function extractEditableElimination(
  entry: Pick<DiaryEntry, "urinationStatus" | "urinationNote" | "defecationStatus" | "defecationNote" | "elimination">
): {
  urinationStatus: UrinationStatus;
  urinationNote: string;
  defecationStatus: DefecationStatus;
  defecationNote: string;
} {
  const legacy = entry.elimination?.trim() || "";
  const isLegacyNormal = !legacy || legacy === "正常" || legacy === "排尿與排便正常";

  return {
    urinationStatus: entry.urinationStatus ?? (isLegacyNormal ? "正常" : "其他"),
    urinationNote:
      entry.urinationStatus !== undefined
        ? entry.urinationNote || ""
        : isLegacyNormal
        ? ""
        : legacy,
    defecationStatus: entry.defecationStatus ?? (isLegacyNormal ? "正常成型" : "其他"),
    defecationNote:
      entry.defecationStatus !== undefined
        ? entry.defecationNote || ""
        : isLegacyNormal
        ? ""
        : legacy,
  };
}
