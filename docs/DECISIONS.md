# 設計決策紀錄：為什麼這樣做

程式碼只記錄「做了什麼」，這份記錄「為什麼」。每條都寫：遇到什麼問題、根本原因、怎麼決定、放棄了什麼。要推翻任何一條前，先確認當初的原因已經不存在。

**狀態標記**：✅ 已上線（不用再做）／⏳ 未完成（細節在 `docs/ROADMAP.md`）。除非標了 ⏳，本檔每一條都已經合併上線。依主題分類，括號是相關 PR 編號。

---

## 一、架構與安全

### 純靜態網站 + Cloudflare Worker 代為發布（#1–#3、#23）

**狀態：✅ 已上線（2026-07-19、#23 2026-07-28）**
- **問題**：組長們不會用 Git，但網站要能多人編輯。
- **決定**：網站放 GitHub Pages（免費、免維運），編輯時由 Worker 拿著 GitHub 權杖代為提交。權杖只存在 Worker 的加密變數裡，任何瀏覽器都不會保管它，組長只需要帳號密碼。
- **放棄**：把權杖給前端（一外流就整個 repo 被接管）、架資料庫後端（Ivan 一個人維護不起）。

### 資料按小組拆檔，權限由伺服器依路徑強制（#25）

**狀態：✅ 已上線（2026-07-28）**
- **問題**：原本組長「只能改自己那組」只是前端隱藏，開發者工具就能繞過。
- **決定**：真實來源改成 `data/_index.json` + 每組一個 `data/<組>.json`。Worker 依檔案路徑判斷：組長只能寫自己那一個檔，夾帶別組檔案整批拒絕。`data.js` 改成由 Action 合併的產出物，前台不用改。
- **好處**：權限變成真的，而且不同組可以同時發布，不會互相卡住。

### 移除 CSV、PPT 批次匯入（#24）

**狀態：✅ 已上線（2026-07-28）**
- **原因**：拆檔之後每組 5–10 人由組長自己維護，一次動整份名錄的批次工具變成最大風險（一張錯表毀掉全會資料），而且跨組動作違反分組權限。只保留匯出 CSV 做核對。

### 角色解析改白名單，新增唯讀角色（#35）

**狀態：✅ 已上線（2026-08-06）**
- **根本原因**：舊寫法是「不是組長就當總管理員」，打錯字的角色（`Viewer`、`readonly`）會靜默提權。
- **決定**：只認得 owner／leader／viewer 三個字，不認得的帳號整筆不生效。寧可讓人發現登不進去，也不要安靜地提權。唯讀的總開關放在 `handlePublish` 最前面，因為照片路徑不經過資料檔的權限檢查。

### 一次發布 = 一個 commit；認領是伺服器端交易；後台讀權威來源（#47）

**狀態：✅ 已上線（2026-08-13）**
- **問題**：逐檔 PUT 會部分成功；兩位組長同時認領同一人會重複；後台讀 Pages 落後 1–4 分鐘。
- **決定**：用 Git Data API（blob → tree → commit → ref，`force:false`）原子發布；`/claim` 在 Worker 內完成，第二位拿到 `already_claimed`；後台改用 Worker `/read` 讀 GitHub 最新內容。
- **測試方針**：這個專案的錯誤幾乎都是「兩個人同時操作」的交錯，所以 `tests/concurrency.test.mjs` 用真實 Worker 程式碼配一個忠實的假 GitHub 重現交錯。

### 待認領申請者的照片放私有 R2，不放公開 repo（#47）

**狀態：✅ 已上線（2026-08-13）**
- **原因**：`_pending.json` 在公開 repo，以前申請者的照片和名片以 base64 寫在裡面，永遠留在 git 歷史。
- **決定**：照片進私有 R2，認領那一刻才寫進 repo。刻意**不提供**退回寫進 JSON 的備援，那個退路正是要消滅的東西。

### 新夥伴表單、資料更新表單都走「先審核再套用」（#27、#54、#55）

**狀態：✅ 新夥伴表單已上線（2026-07-30）；⏳ 資料更新表單程式已合併但入口隱藏中，見 ROADMAP**
- **原因**：Google 表單只靠「選名字」辨識身分，拿到網址的人都能冒名。
- **決定**：表單內容先進待認領區或私有 R2 的 `updates/`，組長看新舊對照、逐欄勾選後才由 Worker 交易寫入。表單用獨立的 `INTAKE_SECRET`，只能寫申請區，拿不到任何 session。

### 防止舊草稿蓋掉別人的修改；刪錯可救回（#56、#58）

**狀態：✅ 已上線（2026-10-04）**
- **事故**：2026/10/1 有人用 8 月留在瀏覽器裡的舊草稿發布，六個組檔整檔被換回 8 月版本，刪掉 9 月加入的夥伴、復活已刪的人。
- **決定**：舊草稿用「來源版本／草稿／網站最新」三方合併，只套用真的改過的格子；無法判斷時直接擋下發布，不再有「繼續＝覆蓋」。刪掉的夥伴進私有回收區，可一鍵救回。

### 名單驟減防呆（#74）

**狀態：✅ 已上線（2026-12-01）**
- **原因**：一次壞發布就能經由自動同步清空整個前台、m/ 頁、sitemap 和 Google 試算表。
- **決定**：`build-data.mjs` 遇到名單變空、一次少超過 10 位、兩成或 2 組時拒絕重建。真要大量刪除，手動跑「同步網站資料」並勾 `allow_shrink`。

### Worker 改動盡量少

**狀態：✅ 現行原則**
- **原因**：Worker 要 Ivan 手動貼進 Cloudflare 才會上線，每次部署都要他本人。
- **作法**：能只改前端就只改前端；前端用 `/ping` 回的 `caps` 判斷 Worker 版本，舊版時隱藏新功能，所以「先合併、晚部署」也安全（#54、#58、#90）。

---

## 二、自動化與快取

### 產出物全由 GitHub Action 產生（#4、#21、#30）

**狀態：✅ 已上線**
- `sync.yml` 是前台更新的必經之路。產出物完全由 `data/` 決定，所以推送被拒時重抓 main 重算永遠安全。`concurrency` 只保留一個 pending，收斂靠的是重試迴圈，**不要拿掉重試迴圈**。
- 單一來源原則（#21）：m/ 分享頁只由 `tools/build-member-pages.mjs` 產生，CSV 欄位只定義在 `csv-schema.js`，分會名稱與網址只在 `site-config.js`。兩邊要人工同步的邏輯遲早會漂移。

### 發布後重新整理就看得到（#30、#34）

**狀態：✅ 已上線（2026-08-01）**
- **根本原因**：GitHub Pages 對所有檔案回 `max-age=600`，`index.html` 本身也被快取。
- **決定**：`data.js` 網址帶內容雜湊；另外 `data-fresh.js` 用 `no-store` 問 `data-version.txt`，對不上就換網址重載。設兩道防打轉：同一版本只重載一次、整個分頁最多兩次。
- **衍生規則**：改前台 JS/CSS/設定，要升 HTML 裡的 `?v=` 版本號。

### 機器人提交後再測一次，失敗開 issue（#74）

**狀態：✅ 自動測試已上線（2026-12-01）；⏳ 開 issue 通知沒送出（Issues 關閉），見 ROADMAP**
- **原因**：GITHUB_TOKEN 推的提交不會觸發 CI。11/30 資料一改，產業小組圖就溢出，沒人發現。
- **決定**：test.yml 接在「渲染產業小組表」之後、每天 07:17 也跑；main 失敗時開 `site-alert` issue。瀏覽器測試每步 `if: !cancelled()`，前一步紅了後面照跑。`render-groups.mjs` 溢出就不輸出，寧可保留上一版正確的圖。

---

## 三、速度

### 照片改 WebP 縮圖（#64）

**狀態：✅ 已上線（2026-12-01）**
- **量測**：正式站首屏手機 0.8 秒、桌機 0.14 秒，本來就不慢；真正的浪費是首頁載入 3.4MB 原圖再被縮小。
- **決定**：`images/t/<名>-{s,m,l}.webp`（96/480/800px），找不到縮圖退回原圖。桌機首頁 3.5MB → 0.33MB。分享卡、og 預覽、後台照舊用原圖。

### 後台秒開（#90）

**狀態：✅ 已上線（2026-12-07）**
- **根本原因**：Worker `/read` 逐檔讀 14 個檔（每檔約 0.2 秒），加上前端一串依序請求，登入要 3.5–4 秒。
- **決定（只改前端）**：每個檔一個 `/read` 平行讀；先用 localStorage 快取畫面，伺服器資料回來前畫面設 `inert` 不能編輯；登出清快取。桌機 3.5 秒 → 0.36 秒。
- **刻意不做**：再快要改 Worker（`MIN_LOGIN_MS` 300ms 是防暴力破解的下限），不值得讓 Ivan 再部署一次。

### 全站回應速度與載入優化（#93）

**狀態：✅ 已全部上線並完成正式站實測（#93，2026-12-09）**
- **根本原因**：體感遲鈍主要來自刻意等待與多餘重繪——搜尋 150ms 防抖、分組卡交錯進場動畫最長延到 780ms、來賓頁阻塞載入約 2MB Google Fonts、`groups.html` 線性迴圈試縮放規模、跨組切換與後台編輯／刷新重複重建整份 DOM 與事件、名片／產品圖／聚光燈／後台預覽仍載原圖、首頁預先下載用不到的 `qrcode.js`，以及發布後得等 60–80 秒 Action＋Pages 重編譯才公開上線。
- **決定（不動 `data/*.json`；涵蓋前後台與 Worker 即時層）**：
  - 前台名錄（`index.html`、`styles.css?v=8`、`app.js?v=12`）：全站腳本加 `defer`、`qrcode.js` 改點擊分享卡時按需載入、加入 `speculationrules` 預取站內連結、`touch-action:manipulation` 與卡片 `content-visibility:auto`；建立索引 Map 並快取首頁與分組 DOM（從快取秒開）、進場動畫縮至 80ms、搜尋改 IME 安全的 `requestAnimationFrame` 即時繪製；個人頁先墊 `-m.webp` 縮圖背景，名片改 `-l.webp`、產品圖改 `-m.webp`，閒置預載前後位夥伴縮圖， hover/觸控意圖預載目標圖；更新瀏覽數改就地更新快取節點避免破壞快取；監聽 `groups-updated` 重建索引並就地套用最新名單與 `/live-img/` 照片。
  - 來賓頁（`visitor.html`）：移除 3 支阻塞的 Google Fonts 樣式表，`.hero h1` 改系統襯線字型、去掉 `.hstat` `backdrop-filter:blur(2px)`、加 `speculationrules` 與 `groups-updated` 就地重繪。
  - 產業小組表（`groups.html`）：Google Fonts 改非阻塞 `preload`；`fitGrid()` 改二分搜尋 `fitScaleBinary` 並共用 `Range` 加速匯出，單張 JPG 繪圖加單行快速路徑；監聽 `groups-updated` 同步頁數、選單與圖表。
  - 聚光燈與分享卡（`spotlight.html`、`spotlight.js?v=3`、`sharecard.js?v=8`）：加查表 Map 與圖片快取、預覽縮圖改 `-s.webp`、預載相鄰夥伴圖片、分享卡畫布快取免重繪秒下載、支援 `/live-img/` 跨域載入與 `groups-updated` 更新選單。
  - 靜態個人頁（`tools/build-member-pages.mjs`、`m/`、`sitemap.xml`）：名片改 `-l.webp`、產品圖改 `-m.webp`、加 `decoding="async"` 與 `speculationrules`（`og:image` 與 JSON-LD 仍留原圖）。
  - 後台編輯加速（`admin.html`、`admin.js?v=17`）：卡片加 `content-visibility:auto`、預覽改載 `-m.webp`（附 `data-full` 原圖退路）、`clone` 優先用 `structuredClone`、事件委派 `wireMemberList` 取代逐卡綁定、新增／移動／複製／刪除與側邊欄就地更新 DOM 節點（`syncSidebarActiveItem`、`syncMemberCardOrder`、`replaceMemberCard`）、`bootData()` 若快取與線上資料相同就保留 DOM 不閃爍、裁切與縮圖改用 `URL.createObjectURL`、`120ms` 防抖 `validate()`、記憶化 `renderDash()`、`buildPublishPayload()` 平行雜湊照片並與 `normalizePhotosInMemory()` 共用 `photoMap`、`utf8ToB64` 分塊、支援新版 Worker `batchRead` 批次讀取。
  - 發布後 5 秒內公開上線（R2 Live Overlay：`worker/publish-relay.js`、`data-fresh.js?v=2`、各頁 Worker `preconnect`、`sync.yml`、`tools/build-thumbs.mjs`）：沿用既有 `PENDING_IMAGES` R2 存 `live/snapshot.json`（15 分鐘視窗、ETag CAS、外部 PR 改動 `main` 核對 GitHub `HEAD` 並重建、`superseded` 版本鏈讓舊快取 0 次 GitHub API 讀取直接升級）與 `live/img/<name>`（24 小時 TTL）；`/publish`、`/claim`、`/member-update-apply`、`/recycle-restore` 皆即時寫入，管理員同分頁靠 `sessionStorage` 零等待交接；完全向下相容舊版 Worker；另加 `sync.yml` `sharp` 快取及 `build-thumbs.mjs` 已雜湊縮圖跳過＋4 並發轉檔加速產線。
- **實測成效（本機無競爭 Chrome & 模擬延遲）**：
  - 首頁載入：DCL 547ms → 304ms、FCP 428ms → 300ms、Load 948ms → 434ms、總下載 352 KB → 308 KB；切換小組（冷啟動）raf2 155.8ms → 41.4ms（已快取 raf1 12.3ms）、進場動畫 780ms → 80ms；搜尋輸入到出結果 166ms（可見 212.5ms）→ 8.2ms（raf1；raf2 23.3ms）；切夥伴詳細頁 raf1 53.4ms → 37.7ms（raf2 95.7ms → 74.0ms），例如 `m/g3_m7.html` 名片 177 KB → 26 KB、產品圖 240 KB + 391 KB → 18 KB + 29 KB。
  - 來賓頁：38 請求 / 2019 KB → 7 請求 / 131 KB（減重約 93%）。
  - 產業小組表（1400px）：內部縮放 328.6ms → 25.4ms、切對外總覽 771.8ms → 147.5ms、切完整單張 73.3ms → 33.0ms、單張 6600×5057 JPG 匯出 2911ms → 1263ms。
  - 聚光燈：下一位 107.1ms → 71.8ms（raf1；raf2 79.9ms），已畫分享卡觸發下載 0.6ms。
  - 後台操作（12 人大組 G，本機無競爭 Chrome）：切組預覽縮圖 82 KB → 19 KB；成員欄位輸入 10 字 8.1ms → 1.2ms；組名輸入 5 字 6.2ms → 0.6ms；成員下移 8.9ms（raf1 10.8ms）→ 1.8ms（raf1 4.4ms）；快速新增 73.9ms（raf1 74.8ms）→ 26.3ms（raf1 27.2ms）；刪除成員 30.3ms（raf1 39.4ms）→ 1.8ms（raf1 14.5ms）。
  - 發布到公開上線（模擬 GitHub API 150ms、R2 40ms 往返，含 1 張照片）：冷啟動首次發布 + `/live` 重建 + `/live-img` 共 1.94 秒（1941.7ms）；後續熱發布 + `/live` + `/live-img` 共 1.27 秒（1273.6ms）。
  - 正式站實測（2026-12-09，帳號 ivan 實測 A2 組冷／熱發布並立即還原）：後台登入載入 1.78 秒，發布完成後全新空白分頁 2.37 秒（冷）／1.71 秒（熱）即從 R2 `/live` 看到最新內容，0 個 console 錯誤。
- **刻意不做**：不新增 R2 bucket 或環境變數，且前端維持相容未部署舊版 Worker；分享卡與 `og:image` 維持原圖（後台實際存檔仍為原圖檔名，僅列表預覽載 `-m.webp`）；保留開卡包驚喜動畫；用 `speculationrules` 的 `prefetch` 而不用 `prerender`（避免未點進去就灌水 GA4 與瀏覽數）。

---

## 四、搜尋引擎（SEO）

### 夥伴頁要是真的靜態頁（#63）

**狀態：✅ 已上線（2026-12-01）**
- **根本原因**：名錄網址是 `index.html#/member/<id>`，Google 把 `#` 後面當同一頁，90 位夥伴只算一個網址；舊的 `m/` 頁還設了 `noindex` 並立刻跳轉。
- **決定**：`m/<id>.html` 改成可索引的靜態介紹頁，內容寫在 HTML 裡、canonical 指向自己，加 `sitemap.xml`。

### 標題含專業別、結構化資料、小組頁（#82）

**狀態：✅ 已上線（2026-12-02）**
- 標題「姓名｜專業｜公司｜分會」，因為人們搜的是「豬肉批發」不是名字。單一 JSON-LD `@graph`（ProfilePage → Person、Organization、WebSite、BreadcrumbList）。12 個小組頁做內部連結。`AREA="雲林"`。
- **刻意不做**：FAQPage（Google 2023/8 起一般網站不顯示）、robots.txt（這是專案子路徑，根目錄 robots.txt 屬於使用者網站）、猜夥伴地址。

### 首頁搜「BNI 雲榮分會」要對得上（#89）

**狀態：✅ 已上線（2026-12-06）**
- **根本原因**：中文搜尋時「雲榮分會」對不上「雲榮鑽石分會」，而且首頁看得到的字裡沒有「BNI」。
- **決定**：首頁標題、描述、hero、頁尾靜態文字都寫「BNI 雲榮鑽石分會（雲榮分會）」與雲林；Organization JSON-LD 加別名。

---

## 五、彈出廣告（POPUP_AD）

目的：讓訪客幫分會找從缺的專業別。設定全在 `site-config.js`，改設定不用動程式。

**狀態：✅ 以下全部已上線（#62–#84，2026-12-01 至 12-03）。現行設定：`mode:"draw"`、`frequency:"always"`、`id:"pack-2026-12b"`。**

- **從缺專業別只有一個來源**（#69）：`categories:"groups"` 直接讀各組的招募項目，和產業小組圖同一份資料，後台改了就同步。
- **一打開就出現**（#69）：原本等 `load` 再延遲 1.2 秒，改成 defer 腳本執行時立刻顯示。
- **只在首頁出現**（#73）：分享出去的個人連結 `#/member/…` 不能被廣告擋住。
- **抽卡互動、卡包開箱、3% 稀有彩卡**（#76、#78、#80）：Ivan 要更好玩、更願意分享；「我認識！傳 LINE」直接帶入抽到的專業別。全用 CSS/JS，不加圖片或函式庫；`prefers-reduced-motion` 不播動畫。
- **沒有「不再顯示」按鈕**（#76）：Ivan 的要求，只能用 ×、Esc、點外面關閉。
- **每次進首頁都出現 `frequency:"always"`**（#84）：「廣告不見了」的根本原因是 `once`，看過一次就永遠不再出現，連站長自己都看不到。Ivan 選了 always。
- 換一檔新廣告要換 `id`。`?ad` 強制顯示、`?ad=rare` 看彩卡、`?noad` 會議投影時暫時關掉。

---

## 六、量測

### GA4（#86、#88）

**狀態：✅ 已上線（2026-12-06）**
- **原因**：12 月目標「一萬人、每人 3 分鐘以上」，但原本只有 Worker `/views` 累計開啟次數，量不到人數、停留時間、來源。先量測才知道哪招有效。
- **決定**：`analytics.js` 在 `GA4_ID` 留空時完全不啟動。事件含虛擬路徑 `/member/<id>`、`engaged_3min`（前景累計 3 分鐘）、點電話／LINE／官網、`generate_lead`（不送個資）。`?notrack` 讓組長自己測試時不計入。後台不追蹤。
- **刻意不做**：開 GA4「根據瀏覽記錄事件變更網頁」，只會灌大頁面瀏覽數。

---

## 七、產業小組表

**狀態：✅ 已上線（#59 2026-10-04、#61 2026-10-29、#67／#74 2026-12-01；#93 2026-12-08 修復 groups-browser 測試）。**

- 自動渲染成 JPG（#59），因為外部的 LINE bot（Apps Script）沒有瀏覽器，需要現成圖片；名錄版本沒變就跳過，避免多餘提交。
- 字體放大（#61）、溢出時先套縮放再量、容許值歸零（#67），溢出就不發布（#74）。
- 二分搜尋縮放與單張排版修正（#93，2026-12-08）：`fitGrid()` 改為二分搜尋 `fitScaleBinary`（對外版下限降至 0.40、內部版 0.50），把對外列印版 `+4.6px` 溢出修正為 `-3.7px`（`scale 0.60`）；`.sheet.single` 調整 `line-height: 1.48` 與級距（`.n` 24px、`.details` 20px、`.g-h` 23px）避免 Noto Sans CJK 漢字上下裁切重疊；`tools/render-single-overview.mjs` 改從 `data/_public-profiles.json` 動態計算預期無資料人數與動態標題文字。

---

## 八、商務對接與外分會／來賓轉化（第二批改版）

**狀態：✅ 已上線（2026-12-09）**
- **問題**：網站已有 93 位夥伴完整資料（`targets` 92/93、`services` 91/93），但訪客與外分會難以直接看出商務合作機會：搜尋把「做該行業」與「正在找該類合作對象／客戶」混在一起且不顯示命中依據；`groups.html` 總圖成員列不能點；個人頁缺少跨分會一鍵引薦文案；`visitor.html` 顯示了 `?m=`/`?g=`/`?q=` 卻沒有實際寫進報名表單。
- **決定（純前端＋產生器，不動 `data/*.json` 與 Worker、維持開卡包 `always`）**：
  - **搜尋分層「商務對接雷達」**（`index.html`、`app.js?v=14`、`styles.css?v=9`）：將索引拆為 `_directFields`（服務／我有／營業項目／公司／口號／專業／姓名／組別）與 `_targetFields`（適合引薦對象／我要），搜尋頁依「提供相關專業／服務」「正在找相關客戶／合作對象」「招募中席次」三層顯示，每張卡自動亮顯第一條命中片段；首頁新增動態計數對接標籤、明確「我是來賓・報名參訪」入口與「再抽一包從缺專業」按鈕（`popup-ad.js?v=8` 匯出 `window.openPopupAd`，只在手動點擊時開啟，不影響自動關閉／零 DOM 不變式）。
  - **總圖無侵入式點擊**（`groups-view.js?v=3`、`groups.html`）：僅於成員列／招募席位／組標頭加上 `data-mid`/`data-gid`/`data-seat` 屬性，hover 與游標規則限定在 `@media screen` 的 `.sheet:not(.exporting)`，搭配 `#grid` 單一委派點擊監聽，維持 JPG 匯出、列印與溢出量測零變化。
  - **跨分會一鍵引薦＋來賓脈絡回傳**（`app.js?v=14`、`tools/build-member-pages.mjs`、`visitor.html`）：站內個人頁提供 `#share-intro` 複製引薦訊息、`m/` 靜態頁提供純連結 `LINE 轉傳／請人引薦`（零額外 JS）；`visitor.html` 不增加新表單欄位、不需重部署 Worker，將 `?m=`/`?g=`/`?q=` 脈絡自動併入既有的 `referrer`（引薦／備註）欄位送出，同時保留純手工填入的引薦人名字來決定成功頁步驟三文案。
  - **分會 Facebook 粉絲專頁單一來源**（`site-config.js` `FACEBOOK_URL`，#97）：集中寫在 `site-config.js`，首頁 Hero 快捷鈕與頁尾、來賓頁說明與頁尾、聚光燈產生器頂欄、後台儀表板快捷列、`m/` 靜態頁頁尾全部同步讀取（留空自動隱藏，且不塞進左側分組欄以免擠爆 720p/768p 筆電高度）；同時寫入首頁與 `m/` 的 Schema.org `Organization.sameAs`，讓搜尋引擎把分會網站與官方 Facebook 粉專關聯起來。
  - **網頁瀏覽維持 WebP 縮圖＋一鍵下載高畫質 `姓名_專業別.jpg` 原圖**：以線上 93 張夥伴照片實測，若前台直接改載原始 JPG（共 6.66 MB），首頁 48 顆頭像會從 67.4 KB 暴增至 3,263.5 KB（**48.4 倍**）、12 人分組頁從 143.9 KB 變 870.5 KB（**6.1 倍**）；就算同樣做三種尺寸縮圖只改存 JPG（quality 78），96px／480px／800px 仍分別比 WebP 大 **2.07 倍／2.10 倍／2.27 倍**，且伺服器圖片檔名受 Worker 權限規則約束必須以英數組 id 開頭，右鍵另存圖片仍只會拿到 `g9_m1.jpg` 而非中文姓名。因此保留前台 WebP 縮圖零降速，並於前台個人頁（照片右下角與分享列）、聚光燈產生器、後台夥伴卡與 `m/` 靜態頁提供「下載照片 JPG」，直接取用 `images/` 內原本保存的高畫質 JPG 原圖（跨網域 `/live-img/` 以 `fetch` 轉 `Blob` 確保 `download` 屬性生效、非 JPG 自動白底轉真 JPG），自動命名為 `姓名_專業別.jpg`。
- **刻意不做**：不強制把開卡包改回 `daily`（保留 Ivan 重視的開箱吸引力）；不為來賓頁新增 Worker 欄位以維持零後端部署摩擦；不在 `groups-view.js` 裡把文字包成 `<a>`（避免影響總圖文字排版與列印底線）。

