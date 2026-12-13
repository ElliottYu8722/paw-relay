import { allowedRuleIds, allowedToxinIds, keepKnownIds } from "./catalog.ts";
import { prepareDraft } from "../community/helpers.ts";

export const PHOTO_TICK_NOTE = "呼吸、叫不醒、精神這些照片看不出來，請自己點。";
export const PHOTO_TICK_TAG = "AI 從照片看到，請確認";
export const PHOTO_TICK_FALLBACK = "AI 暫時不能用，請直接點清單。";

/** 照片對題只留目錄裡的題號，說明再走飼主過濾。 */
export function acceptPhotoTicks(raw: { ruleIds?: unknown; toxinIds?: unknown; caption?: unknown }): {
  ruleIds: string[];
  toxinIds: string[];
  caption: string;
} {
  return {
    ruleIds: keepKnownIds(raw.ruleIds, allowedRuleIds()),
    toxinIds: keepKnownIds(raw.toxinIds, allowedToxinIds()),
    caption: prepareDraft(String(raw.caption || "")).text,
  };
}
