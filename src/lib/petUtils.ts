import { normalizeStoredBreed } from "./breeds.ts";
import type { DefecationStatus, DiaryEntry, PetProfile, Species, UrinationStatus } from "../types/pet.ts";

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
  "摺耳",
  "波斯",
  "緬因",
  "曼赤肯",
  "暹羅",
  "加菲",
  "挪威森林",
  "玳瑁",
];

export const FECAL_SCORE_META: {
  score: number;
  shortLabel: string;
  clinicalText: string;
  mappedStatus: DefecationStatus;
  ideal?: boolean;
}[] = [
  {
    score: 1,
    shortLabel: "1 分・極乾硬顆粒",
    clinicalText: "非常乾硬、碎成一顆顆小硬球，排便較費力",
    mappedStatus: "便秘・未排便",
  },
  {
    score: 2,
    shortLabel: "2 分・成形有節（理想）",
    clinicalText: "堅實成形有分節、撿起幾乎不留痕跡（理想狀態）",
    mappedStatus: "正常成型",
    ideal: true,
  },
  {
    score: 3,
    shortLabel: "3 分・微濕成形條狀",
    clinicalText: "條狀成形、表面微濕潤，撿起僅留極少痕跡",
    mappedStatus: "正常成型",
  },
  {
    score: 4,
    shortLabel: "4 分・濕軟留痕條狀",
    clinicalText: "很濕軟的條狀，撿起時會變形並在地面留痕",
    mappedStatus: "偏軟",
  },
  {
    score: 5,
    shortLabel: "5 分・極軟成堆狀",
    clinicalText: "極濕軟成小堆狀，尚看得出輪廓但無法整條撿起",
    mappedStatus: "偏軟",
  },
  {
    score: 6,
    shortLabel: "6 分・糊狀不成形",
    clinicalText: "泥糊狀有表面紋理，完全不成形狀",
    mappedStatus: "腹瀉水瀉",
  },
  {
    score: 7,
    shortLabel: "7 分・完全水瀉狀",
    clinicalText: "液體水狀平攤，無固體紋理",
    mappedStatus: "腹瀉水瀉",
  },
];

export function fecalScoreToStatus(score?: number | null): DefecationStatus {
  if (!score) return "正常成型";
  const hit = FECAL_SCORE_META.find((m) => m.score === score);
  return hit ? hit.mappedStatus : "正常成型";
}

export function generatePetFriendCode(petId: string, name: string): string {
  const seed = `${petId}-${name}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  let val = hash >>> 0;
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length);
  }
  return `PAW-${code}`;
}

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

export function sanitizePetHighRiskFactors(pet: PetProfile): PetProfile {
  const isMaleCat = pet.species === "cat" && pet.sex === "male";
  const filtered = (pet.highRiskFactors || []).filter((factor) => {
    if (!isMaleCat && (factor.includes("公貓") || factor.includes("排尿異常高敏提醒"))) {
      return false;
    }
    return true;
  });
  return {
    ...pet,
    breed: normalizeStoredBreed(pet.breed),
    friendCode: pet.friendCode || generatePetFriendCode(pet.id, pet.name),
    highRiskFactors: filtered,
  };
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
  volumeMl?: number;
  fecalScore?: number;
  isAbnormal: boolean;
  isLegacyFallback: boolean;
}

export function resolveUrination(
  entry: Pick<DiaryEntry, "urinationStatus" | "urinationNote" | "urinationVolumeMl" | "elimination">
): ResolvedEliminationField {
  if (entry.urinationStatus) {
    return {
      status: entry.urinationStatus,
      note: entry.urinationNote?.trim() || undefined,
      volumeMl: entry.urinationVolumeMl,
      isAbnormal: entry.urinationStatus !== "正常",
      isLegacyFallback: false,
    };
  }
  const legacy = entry.elimination?.trim();
  if (!legacy || legacy === "正常" || legacy === "排尿與排便正常") {
    return { status: "正常", volumeMl: entry.urinationVolumeMl, isAbnormal: false, isLegacyFallback: true };
  }
  return {
    status: "舊版紀錄",
    note: legacy,
    volumeMl: entry.urinationVolumeMl,
    isAbnormal: /無尿|困難|血尿|頻尿|異常|減少|急診/.test(legacy),
    isLegacyFallback: true,
  };
}

export function resolveDefecation(
  entry: Pick<DiaryEntry, "defecationStatus" | "defecationNote" | "fecalScore" | "elimination">
): ResolvedEliminationField {
  const scoreAbnormal =
    entry.fecalScore !== undefined && (entry.fecalScore <= 1 || entry.fecalScore >= 4);
  if (entry.defecationStatus) {
    return {
      status: entry.defecationStatus,
      note: entry.defecationNote?.trim() || undefined,
      fecalScore: entry.fecalScore,
      isAbnormal: entry.defecationStatus !== "正常成型" || scoreAbnormal,
      isLegacyFallback: false,
    };
  }
  const legacy = entry.elimination?.trim();
  if (!legacy || legacy === "正常" || legacy === "排尿與排便正常") {
    return {
      status: "正常成型",
      fecalScore: entry.fecalScore,
      isAbnormal: scoreAbnormal,
      isLegacyFallback: true,
    };
  }
  return {
    status: "舊版未分項",
    note: legacy,
    fecalScore: entry.fecalScore,
    isAbnormal: /軟|腹瀉|水瀉|便秘|血便|黑便|異常/.test(legacy) || scoreAbnormal,
    isLegacyFallback: true,
  };
}

export function extractEditableElimination(
  entry: Pick<
    DiaryEntry,
    | "urinationStatus"
    | "urinationNote"
    | "urinationVolumeMl"
    | "defecationStatus"
    | "defecationNote"
    | "fecalScore"
    | "elimination"
  >
): {
  urinationStatus: UrinationStatus;
  urinationVolumeMl: string;
  urinationNote: string;
  defecationStatus: DefecationStatus;
  fecalScore: number | undefined;
  defecationNote: string;
} {
  const legacy = entry.elimination?.trim() || "";
  const isLegacyNormal = !legacy || legacy === "正常" || legacy === "排尿與排便正常";

  return {
    urinationStatus: entry.urinationStatus ?? (isLegacyNormal ? "正常" : "其他"),
    urinationVolumeMl:
      entry.urinationVolumeMl !== undefined && entry.urinationVolumeMl !== null
        ? String(entry.urinationVolumeMl)
        : "",
    urinationNote:
      entry.urinationStatus !== undefined
        ? entry.urinationNote || ""
        : isLegacyNormal
        ? ""
        : legacy,
    defecationStatus: entry.defecationStatus ?? (isLegacyNormal ? "正常成型" : "其他"),
    fecalScore: entry.fecalScore,
    defecationNote:
      entry.defecationStatus !== undefined
        ? entry.defecationNote || ""
        : isLegacyNormal
        ? ""
        : legacy,
  };
}
