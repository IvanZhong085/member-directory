# AGENTS.md：給 AI 程式助手的專案說明

這份檔案給任何接手這個 repo 的 AI 助手（Antigravity、Gemini、Claude、Copilot…）讀。**動手前先讀完這份，再讀 `docs/DECISIONS.md`（為什麼這樣做）和 `docs/ROADMAP.md`（還沒做的事）。**

> **狀態標記**：文件裡 ✅ = 已解決、已上線，**不要重做**；⏳ = 未解決；🙋 = 需要 Ivan 本人（帳號登入或拍板）。哪些做完、哪些還沒做，以 `docs/ROADMAP.md` 的「⏳ 未解決」與「✅ 已解決」兩節為準。做完一項就把 ⏳ 改成 ✅ 並寫上 PR 編號與日期。

## 這是什麼

BNI 雲榮鑽石分會（雲林）的會員名錄網站。純靜態網站，放在 GitHub Pages：<https://ivanzhong085.github.io/member-directory/>。

- 前台：`index.html` + `app.js`（總覽 → 產業小組 → 夥伴頁），`groups.html`（產業小組表）、`visitor.html`（來賓參訪）、`spotlight.html`（夥伴聚光燈產生器）。
- 後台：`admin.html` + `admin.js` + `admin-logic.js`（帳號密碼登入，總管理員／組長／唯讀三種角色）。
- 發布中介：`worker/publish-relay.js`，一支 Cloudflare Worker。GitHub 權杖只在 Worker 裡，瀏覽器永遠碰不到。
- 搜尋引擎頁：`m/<id>.html`（夥伴頁）、`m/g/<組>.html`（小組頁）、`m/index.html`、`sitemap.xml`，全部由產生器產生。
- 設定單一來源：`site-config.js`（分會名稱、網址、表單網址、彈出廣告 `POPUP_AD`、GA4 等）。各頁與 Node 工具共用。

完整的使用與部署說明在 `README.md`，Worker 部署在 `worker/README.md`。

## 專案主人與溝通方式

- 主人 Ivan，用**繁體中文**溝通。文件、提交訊息、PR 說明、程式註解都寫繁體中文。
- **從第一性原理出發**：先找出問題的根本原因，量測後再動手，不要只修表面症狀。例如「廣告不見了」的原因是設定 `frequency:"once"`，不是程式壞掉；「網站很慢」的原因是照片太大，不是 JS。
- **能自己做的都自己做**，只在真的需要他本人時才問（他的 Google 帳號登入、Cloudflare 後台、要他點合併）。不要把可以自動化的步驟丟回給他。
- 他不是工程師：回報時先講結果，用白話，不要堆術語。

## 資料怎麼流動（最重要）

```
後台發布 ──► Worker ──► GitHub data/<組>.json（真實來源）
                               │  push 觸發
                               ▼
            .github/workflows/sync.yml「同步網站資料」
            內嵌照片轉檔 → WebP 縮圖 → data.js → data-version 戳記 → m/ 頁面 + sitemap → roster.csv
                               │  workflow_run
                               ▼
            render-groups.yml「渲染產業小組表」→ groups.jpg / groups-2.jpg / groups.json
                               │  workflow_run
                               ▼
            test.yml「併發回歸測試」對最新 main 再測一次
```

- **`data/*.json` 是唯一真實來源**。`data.js`、`m/`、`sitemap.xml`、`roster.csv`、`images/t/`、`groups*.jpg` 都是產出物，**不要手改**，改了會被下一次同步蓋掉。
- 成員 id 必須以所屬小組的內部 id 開頭（Worker 用這個前綴判斷照片權限與回收區）。不要在 `data/*.json` 之間剪貼搬人，換組請用後台的「換組…」。
- 機器人（GITHUB_TOKEN）推上 main 的提交**不會觸發 on.push 的 CI**，所以 test.yml 另外接在渲染之後、每天 07:17（台灣時間）也跑。

## 鐵律（違反會出事）

1. **絕對不要 `git reset` main、不要 force-push main。** main 上一直有自動同步機器人推的夥伴資料，重設會把之後的資料一起丟掉。
2. **合併前先記回滾點**：在 `docs/ROLLBACK.md` 寫下合併前 main 的 SHA 和這次改了什麼；合併後補上合併提交。Ivan 喜歡這樣做：先記回滾點，再合併讓他上線實測。
3. **撤回一律用 PR 的 Revert**（`git revert -m 1 <合併提交>`），一次撤一個功能。
4. **前台改了 JS/CSS/設定，要把 HTML 裡的 `?v=` 版本號加一**。GitHub Pages 快取 10 分鐘，不升版本號，使用者會拿到舊檔。
5. **不放任何秘密進 repo**：GitHub 權杖、`ADMIN_USERS`、`SESSION_SECRET`、`INTAKE_SECRET` 都只在 Cloudflare Worker 的加密變數裡。repo 是公開的。
6. **Worker 改了不會自動上線**。部署要 Ivan 把程式碼貼進 Cloudflare。所以前端要能在「Worker 還是舊版」時正常運作（用 `/ping` 回的 `caps` 判斷，沒有就隱藏功能）。能只改前端就只改前端。
7. **安全是伺服器端的事**：前端隱藏按鈕只是體驗，權限一定要在 Worker 依路徑與角色檢查。角色解析用白名單，不認得的一律不給權限。
8. **拆功能或大範圍刪除後必跑 `node tools/check-dead-code.mjs`**，零疑似才可提交，並實測被刪功能的鄰居。
9. 不要猜夥伴的個人資料（地址、電話等），沒有就留空。

## 怎麼測試

```bash
# Node 測試（不需要瀏覽器），CI 依序跑這些：
node tests/concurrency.test.mjs
node tests/pending-r2.test.mjs
node tests/capacity.test.mjs
node tests/member-update.test.mjs
node tests/recycle.test.mjs
node tests/logic.test.mjs
node tests/google-form.test.mjs
node tests/groups-view.test.mjs
node tests/member-pages.test.mjs
node tests/data-guard.test.mjs
node tests/company-merge.test.mjs
node tools/check-dead-code.mjs

# 瀏覽器測試（需要 Playwright + Chromium），例如：
node tests/popup-ad-browser.test.mjs
node tests/analytics-browser.test.mjs
node tests/admin-fast-load-browser.test.mjs
```

- 完整清單以 `.github/workflows/test.yml` 為準。
- 本機看網站：在 repo 根目錄 `python3 -m http.server 8899`，開 `http://127.0.0.1:8899/`。Worker 在本機連不到，後台發布、瀏覽數會靜默失敗，屬正常。
- 更多實測技巧（後台怎麼跳過密碼鎖、怎麼攔 Worker 請求、中文檔名陷阱）在 `.claude/skills/verify/SKILL.md`。
- 動到發布、認領、套用路徑時，在 `tests/concurrency.test.mjs` 補「兩個人同時操作」的情境。這個專案的錯誤幾乎都出在交錯，不是語法。
- 新增 schema.org 屬性要加進 `tests/member-pages.test.mjs` 的 `SCHEMA_OK` 白名單。

## 改東西的流程

1. 從 main 開分支，改完開 PR（說明用繁體中文：為什麼、改了什麼、怎麼測、回滾點）。
2. CI 綠燈（已知會紅的 ⏳ 項目見 `docs/ROADMAP.md`），在 `docs/ROLLBACK.md` 記回滾點。
3. 合併後到正式站實測一次，再回報 Ivan。
4. 新的設計決定寫進 `docs/DECISIONS.md`（標 ✅ 與 PR、日期），新的待辦寫進 `docs/ROADMAP.md`（標 ⏳）；做完的待辦改成 ✅ 移到「已解決」，讓下一個接手的人（或 AI）不會重做。
