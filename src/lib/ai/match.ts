import { allowedRuleIds, allowedToxinIds, keepKnownIds } from "./catalog.ts";

/** 模型漏勾時補上說得通的紅燈。飼主仍會自己確認。 */
export function conservativeRuleIds(text: string): string[] {
  const ids: string[] = [];
  if (/喘|張口|嘴巴張開|呼吸很吃力|呼吸費力/.test(text)) ids.push("R01");
  if (/躺|不太動|叫不醒|沒什麼反應|沒有反應|沒反應|站不起|倒下|癱/.test(text)) ids.push("R02");
  return ids;
}

export function finalizeSymptomMatch(text: string, modelRuleIds: unknown, modelToxinIds: unknown) {
  return {
    ruleIds: keepKnownIds([...((modelRuleIds as string[]) || []), ...conservativeRuleIds(text)], allowedRuleIds()),
    toxinIds: keepKnownIds(modelToxinIds, allowedToxinIds()),
  };
}
