/** Gemini HTTP 狀態的飼主白話。不要把上游原文轉給畫面。 */
export function messageForGeminiHttp(status: number): string | null {
  if (status === 404) return "Google 目前不提供這個模型。這次沒有用 AI，急診清單照常可用。";
  if (status === 400 || status === 401 || status === 403) return "AI 暫時不能用，請直接點清單。";
  if (status === 429) return "AI 暫時太多人用，請直接點清單。";
  return null;
}
