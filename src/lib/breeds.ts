import type { Species } from "../types/pet.ts";

export const CAT_BREEDS = [
  "米克斯",
  "英國短毛貓",
  "美國短毛貓",
  "蘇格蘭摺耳貓",
  "布偶貓",
  "暹羅貓",
  "波斯貓",
  "異國短毛貓",
  "緬因貓",
  "曼赤肯",
  "俄羅斯藍貓",
  "孟加拉貓",
  "斯芬克斯",
  "金吉拉",
  "挪威森林貓",
];

export const DOG_BREEDS = [
  "米克斯",
  "柴犬",
  "柯基",
  "博美",
  "吉娃娃",
  "臘腸犬",
  "法鬥",
  "雪納瑞",
  "馬爾濟斯",
  "比熊",
  "西施",
  "黃金獵犬",
  "拉布拉多",
  "哈士奇",
  "台灣犬",
  "邊境牧羊犬",
  "巴哥",
  "貴賓",
  "米格魯",
];

const ALIASES: [string, string][] = [
  ["豺犬", "柴犬"],
  ["貆貆", "柴犬"],
  ["赤柴", "柴犬"],
  ["英短", "英國短毛貓"],
  ["美短", "美國短毛貓"],
  ["摺耳", "蘇格蘭摺耳貓"],
  ["折耳", "蘇格蘭摺耳貓"],
  ["加菲", "異國短毛貓"],
  ["邊牧", "邊境牧羊犬"],
  ["拉布", "拉布拉多"],
  ["黃金", "黃金獵犬"],
  ["法鬥", "法鬥"],
  ["臘腸", "臘腸犬"],
];

export function breedChoices(species: Species): string[] {
  if (species === "cat") return CAT_BREEDS;
  if (species === "dog") return DOG_BREEDS;
  return [];
}

export function filterBreeds(species: Species, query: string): string[] {
  const list = breedChoices(species);
  const q = query.trim();
  if (!q) return list;
  return list.filter((name) => name.includes(q) || ALIASES.some(([alias, canonical]) => canonical === name && alias.includes(q)));
}

export function normalizeStoredBreed(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export function breedStillFits(species: Species, breed: string): boolean {
  if (!breed || breed === "不確定") return true;
  const list = breedChoices(species);
  if (!list.length) return true;
  return list.includes(breed);
}

export function breedText(breed?: string): string {
  return breed?.trim() || "品種未填";
}

/** One breed chip at a time. Custom text selects 其他, never 不確定 as well. */
export function breedPressed(value: string, species: Species): { uncertain: boolean; other: boolean; named: string | null } {
  const list = breedChoices(species);
  if (value === "不確定") return { uncertain: true, other: false, named: null };
  if (value && list.includes(value)) return { uncertain: false, other: false, named: value };
  if (value) return { uncertain: false, other: true, named: null };
  return { uncertain: false, other: false, named: null };
}
