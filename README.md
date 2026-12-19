# PawRelay 毛護接力 — AI 寵物全週期照護與獸醫實證協作平台

> **2026 法國皇家 AI for Pets（獸醫照護組）實戰與 Demo 原型**
> 同一份寵物健康檔，貫穿 **就醫前（LINE 急診分級與桃園導流）→ 就醫中（30 秒交接單 × 獸醫師最新 JAVMA / JVIM 實證文獻檢索）→ 診後（健康日記、血檢趨勢、家庭防重複給藥、三大慢性病追蹤與共好健康點數）**。

## 核心功能一覽

1. **飼主端（Owner Mode）**
   - **急診事前檢傷＆30 秒交接單**：紅／黃／綠燈規則護欄（高危紅燈優先、資訊不足保守升級、高風險族群修飾）、桃園示範院所導流與「先電聯確認」提醒、30 秒類 SOAP 交接單一鍵回寫今日日記。
   - **健康日記・血檢趨勢・就診紀錄**：日期膠囊跳日、醫病雙向留言、血檢 OCR 人工確認入帳與 Recharts 參考區間趨勢圖、「建議與獸醫師討論」標記、就診授權分享。
   - **臨床影像報告資料夾（CT／MRI／X光／超音波／外觀）**：當天無拍攝即不顯示空資料夾；有影像時自動依日期建立資料夾，並僅顯示當日實際有照片之子分類資料夾（展開檢視照片、上方可新增小標題如「胸腔左側躺」、下方可新增註解如 `bronchiointerstitial pattern +++`），支援院方建立傳輸給飼主，亦可由飼主自行新增。
   - **用藥紀錄＆家庭成員共享**：眼藥水 `OD/OS/OU` 標記、家庭角色切換、**紅色防重複給藥彈窗警示**、完整操作稽核紀錄。
   - **三大慢性病追蹤**：糖尿病（單日血糖曲線＋果糖胺並列＋胰島素部位輪替與防重複注射＋低血糖紅燈快篩）、高血壓（收縮壓趨勢＋眼底時間軸）、癲癇（即時發作計時器＋發作日誌）。
   - **共好健康點數**：診後配合累點、排除捐款、獸醫師審閱衛教文＋互動 3 題小測驗（錯題自動高亮原文段落）。
2. **獸醫師專屬端（Vet Mode）**
   - 同步檢視飼主授權之 30 秒交接單、用藥與血檢待討論項目。
   - **免費即時連線 PubMed / Europe PMC**：支援限定 **JAVMA**、**JVIM (ACVIM)**、**JVECC**、**Vet Ophthalmology**，以及一鍵篩選 **ACVIM 共識指引**、**臨床試驗（Clinical Trials）** 與 **Open Access 免費全文**。
3. **跨平台交付（Web / PWA / LINE / iOS / Android）**
   - 內建 `manifest.json`（iPhone / Android 瀏覽器「加入主畫面」即為全螢幕 App）。
   - 內建 `/api/line/webhook`（LINE Messaging API 急診 Flex Message 回覆架構）。
   - 內建 `capacitor.config.ts` 與 `.github/workflows/build-android-apk.yml`（可於本機 Xcode 建置 iOS，或透過 GitHub Actions 雲端打包 Android `.apk`）。

## 快速啟動（免任何 API Key 即可完整運作）

```bash
npm install
npm run dev
# 開啟 http://localhost:3000
```

## 第二階段雲端（D1／本機後備）

登入閘門有三個身分：飼主、個人獸醫師（`DR-7K3P` 李妍慧、`DR-9M2Q` 余仁雋、`DR-4B8N` 陳柏宇）、診所急診端。沒有綁定 `DB` 時，Worker 會把雲端收件匣放在 Durable Object，本機 `server.ts` 則用記憶體，示範院所會直接可用。

預覽或正式環境要接上 Cloudflare D1：

```bash
npx wrangler d1 create paw-relay-cloud
# 把輸出的 database_id 寫進 wrangler.jsonc 的 d1_databases[0].database_id

npx wrangler d1 migrations apply paw-relay-cloud --remote
npm run build
npx wrangler deploy
```

本機 Worker 開發可以先套用本機 migration，再啟動：

```bash
npx wrangler d1 migrations apply paw-relay-cloud --local
npx wrangler dev
```

靜態頁面本身不含 API。要用雲端收件匣，請走 `npm run serve`（先 build）或上面的 Worker。

## 選配升級（填入 `.env.local` 立即啟用）

參考 `.env.example`：
- `GEMINI_API_KEY`：啟用「獸醫期刊繁體中文重點綜合整理」與「AI 口語主訴結構化濃縮」。
- `LINE_CHANNEL_SECRET` & `LINE_CHANNEL_ACCESS_TOKEN`：啟用 LINE 官方帳號真實 Webhook 回覆與家庭給藥推播。
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`：啟用多裝置雲端同步。

## 打包 Android `.apk` 與 iOS App（Capacitor）

1. 先將本專案推送至 GitHub 並免費部署至 **Vercel**，取得 HTTPS 網址（例如 `https://paw-relay.vercel.app`）。
2. **Android `.apk`（免裝 Android Studio）**：到 GitHub Repo → **Actions** → 執行 `Build Android APK (Capacitor)`，填入 Vercel 網址即可下載編譯完成的 `.apk`。
3. **iOS App（本機 Xcode）**：
   ```bash
   npm install @capacitor/ios
   CAPACITOR_SERVER_URL=https://你的網址 npx cap add ios
   CAPACITOR_SERVER_URL=https://你的網址 npx cap sync ios
   npx cap open ios
   ```

## 合規聲明

> 本作品提供之資訊僅供輔助參考，不能取代獸醫師之診斷、治療或專業建議。貓犬之健康與營養需求可能因個體狀況而異，如有健康疑慮或需要調整飲食與照護方式，請諮詢合格獸醫師。
