# PawRelay 跨 Agent 協作規範（Antigravity ↔ Grok Bot）

本檔案適用於所有在本專案協作的 AI Agent，力求精簡省額度、一次做對、不互相覆蓋。

## 1. 角色分工與交棒協議（`HANDOFF.md`）
- **開工前**：先執行 `git pull`（若本機有 `origin` 與 `zzxx` 兩遠端請先 `git fetch` 確認無落後），並閱讀根目錄的 `HANDOFF.md`。
- **分工原則**：
  - **Antigravity（仁雋端）**：功能開發、Bug 修正、單元測試、型別與建置驗證。
  - **Grok Bot（昱勝端）**：Cloudflare Workers（`paw-relay-rj-preview`）部署、線上 `GEMINI_API_KEY` 實測、瀏覽器／跨裝置驗收與回報待修問題。
- **交棒動作**：完成任務後更新 `HANDOFF.md`（更新最新 commit、將「目前輪到」切換給對方、條列結果或具體待修點），再 commit & push。**切勿同時在未 pull 的情況下修改同一檔案**。

## 2. 不可違反的臨床與安全紅線
1. **規則鎖定燈號**：急診紅／黃／綠燈一律由 `evaluateTriageRuleEngine` 決定，AI 絕不降級。
2. **規則分類優先全保留**：`sanitizeAiTriageExtraction` 必先放入並保留全部非 `general` 的規則分類，只限制 AI 額外新增數量；AI 預勾必經 `hasComplaintEvidence` 原文依據驗證（default-deny），未提及項目不得預勾。
3. **前後端安全邊界一致**：看診前分流端與 AI 30 秒交接摘要不輸出 AI 診斷病名與推薦用藥；看診後飼主用藥頁保留獸醫師正式開立之藥名與成分名。
4. **急診轉派安全**：醫院急診端轉派選單預設為「請選擇醫師」（未選禁送），後端僅允許轉派同院所 `clinic_er` 案件。
5. **不推敏感與大檔**：嚴禁提交 `.env`、API 金鑰、暫存快取或未追蹤的 `.pdf` 大檔。

## 3. 提交前必過驗證（有改程式碼時）
```bash
npm run eval:ai && npm test && npx tsc --noEmit && npx tsc -p tsconfig.worker.json --noEmit && npm run build
```
- 不得跳過測試；若涉及線上 Gemini 實測，執行 `GEMINI_API_KEY=... npm run eval:ai` 並把真實數據記錄於 `docs/AI_ACCURACY_BENCHMARK.md`（禁止估算或捏造數據）。
