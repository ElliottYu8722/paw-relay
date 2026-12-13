export const DOG_BCS = [
  "骨頭從遠處就看得到・沒有脂肪",
  "肋骨腰椎骨盆明顯",
  "摸得到肋骨可能看得到・腰身和縮腹很明顯",
  "輕鬆摸到肋骨・從上看腰身明顯",
  "理想・摸得到肋骨但看不到・有腰身有縮腹",
  "肋骨上有一點多的脂肪・腰身不明顯",
  "要用力才摸到肋骨・腰身幾乎沒有・尾根有脂肪",
  "摸不太到肋骨・沒有腰身・肚子圓",
  "全身厚脂肪・脖子四肢也有・肚子明顯撐大",
];

export const CAT_BCS = [
  "肋骨很明顯・沒有脂肪・肚子極度內縮",
  "肋骨明顯・腰椎明顯",
  "輕鬆摸到肋骨・腰身明顯",
  "腰身看得出來・稍微縮腹",
  "理想・比例勻稱・摸得到肋骨・肚子脂肪少",
  "肚子脂肪開始有但不明顯",
  "摸不太到肋骨・肚子變圓",
  "沒有腰身・肚子明顯圓・下背有脂肪",
  "臉和四肢都有厚脂肪・肚子撐大",
];

export function bcsLines(species: "cat" | "dog"): string[] {
  return species === "cat" ? CAT_BCS : DOG_BCS;
}

export function bcsIdeal(species: "cat" | "dog", score: number): boolean {
  if (species === "cat") return score === 5;
  return score === 4 || score === 5;
}

/** Old 5-band picker: 1 很瘦, 2 偏瘦, 3 理想, 4 偏圓, 5 很圓. */
export function mapBcsBand(band: number): number | null {
  const table: Record<number, number> = { 1: 1, 2: 3, 3: 5, 4: 7, 5: 9 };
  return table[band] ?? null;
}

export function displayBcs(input: { bcs?: number | null; bcsScore?: number | null; bcsScale?: "band" | "wsava" }): number | null {
  if (input.bcsScale === "band" && input.bcs) return mapBcsBand(input.bcs);
  const score = input.bcsScore ?? input.bcs;
  if (score && score >= 1 && score <= 9) return score;
  return null;
}

export const STOOL_LINES = [
  "非常乾硬、碎成一顆顆小顆粒",
  "成形有節・理想",
  "條狀表面濕潤・可成形",
  "很濕的軟條・撿起會留痕",
  "很濕的堆狀・還有形狀",
  "有紋理但不成形",
  "水狀平攤",
];
