# 回滾紀錄

## 2026-12-31 補記認領驗收與照片型別

合併前的 main 為 `56275450c8279bde4cdb1bb13285733e4616d816`。只更新文件及兩行 JSDoc 型別註解。若需撤回，單獨 Revert 本次補記，保留 #114 功能及之後的收件資料。

## 2026-12-31 新夥伴照片質檢、重複送件與認領

合併前的 main 為 `ba3b84898797b1190f9f4f87991dca23ddcc7d47`，已含 A1 的正式認領與自動產出。本次功能改版不回寫任何已公開會員。

[PR #114](https://github.com/IvanZhong085/member-directory/pull/114) 合併提交為 `56275450c8279bde4cdb1bb13285733e4616d816`。合併前後測試通過。正式後台、Cloudflare 及原分會 Apps Script 程式均已重新載入核對。

網站單獨 Revert 本次功能 PR。分會 Apps Script 與 Cloudflare 需另外更新，可分別回到本分支的 `07bdb4d` 表單與 `25498f8` 發布服務，保留大型 PNG 備援、照片清理、私有待審與公開同意。保留觸發器和服務設定，切換前先核對待審狀態。勿回推舊名冊、清空待認領區或刪除 Google 原始回覆。

## 2026-12-25 補記名錄隱私改版驗收

文件更新前的 main 為 `d5d7979fe8f7b352edcea9ccf5daceb49d4c000c`。本次只補記 #112 的合併結果、設計與驗收範圍。如需撤回文字，單獨 Revert 本次文件 PR，保留網站、後端原始碼與後續資料。

## 2026-12-25 待審清單讀取與圖片格式核對

合併前的 main 為 `39978aad823e0b5ea3a1af1a4c5e1cab35703680`。明確區分單筆失敗與完整清單、圖片內容與大小、清單與單欄文字。若要復原，單獨 Revert 本次 PR，原服務需維持私有待審及新圖片確認。

[PR #112](https://github.com/IvanZhong085/member-directory/pull/112) 的合併提交為 `d5d7979fe8f7b352edcea9ccf5daceb49d4c000c`。合併前後測試通過，正式站檔案已比對。外部服務的部署與帳號驗收另依維運紀錄核對。

## 2026-12-25 發布服務核對新圖確認

合併前的 main 為 `1483d9d9cac2afed1797d3017c1849b3b40ead27`。補上一般發布、認領和套用照片的單次確認。撤回需保留對私有待審格式的支援，先確認兩端相容，避免介面漏送確認。不可還原整個 main。

[PR #111](https://github.com/IvanZhong085/member-directory/pull/111) 的合併提交為 `39978aad823e0b5ea3a1af1a4c5e1cab35703680`。網站正式版檔案已核對，發布服務另外驗收。

## 2026-12-25 後台同步完成後重新綁定照片與編輯欄位

合併前的 main 為 `dc7428ddfc3e51b3c655eed7d09b155b30a1e708`，已包含前次自動產圖。讓後台同步後的照片、名片與文字寫入正確的草稿及發布內容。撤回時只對這次修正的 PR 執行 Revert，保留 #109 和後續資料更新。

[PR #110](https://github.com/IvanZhong085/member-directory/pull/110) 的合併提交為 `1483d9d9cac2afed1797d3017c1849b3b40ead27`。正式站 125 個檔案及兩張產業圖核對通過。

## 2026-12-25 名錄隱私與發布檢查

合併前的 main 為 `06c1e17dca816f71ae84b059ca6500624f355f5b`。本次加強待認領、登入、草稿、圖片、參訪及統計的資料保護。現有名錄與圖片維持原樣，保留每日測試與通知。

網站如需回復，對本次 PR 單獨執行 Revert，保留其後的會員更新。Cloudflare Worker 及 Google 表單需分開確認版本與未完成的申請。若有收件異常，先保留原始回覆並暫停轉送，僅使用支援私有待審的版本處理。詳見 [部署與驗收](PRIVACY.md)。

[PR #109](https://github.com/IvanZhong085/member-directory/pull/109) 的合併提交為 `94792d50b875f53cc91d77be487985dcbff67914`。網站已驗收，後端版本分開核對。

## 2026-12-22 補記完整單張字級測試修正版本前

更新文件前的 main 為 `cee10013563416a1230e91507b608f5b90ae567c`。這次只補記 #107 的結果及通知狀態，需要撤回文件時可單獨 Revert 文件 PR。

## 2026-12-22 修正完整單張字級檢查前

合併前的 main 為 `13e0eef4603cb4b0e8aa417f134560e270f5a7f4`。完整單張依設計寬度檢查各欄最小字級，保留六欄版實測倍數。這次只調整測試與說明，網站畫面、名錄資料、每日排程及失敗通知維持原樣。

需要撤回時，請對這次測試修正的 PR 單獨執行 Revert。撤回後會恢復原本隨名單變動的倍數門檻。

[PR #107](https://github.com/IvanZhong085/member-directory/pull/107) 的合併提交為 `cee10013563416a1230e91507b608f5b90ae567c`。

## 2026-12-15 補記雲榮搜尋指南上線版本前

文件更新前的 main 為 `6b205073a6ab955a31e9e9f61ac48fbd3f77d9f7`。本次僅補記 #105 的決策、驗收與合併版本。需要撤回文件更新時可單獨 Revert 文件 PR。

## 2026-12-15 雲榮分會搜尋指南與招募導覽上線前

合併前的 main 為 `676cafec4ed4682d0dbbc2362dc6738ccdc9edeb`。本次新增分會、食品採購和招募三個專題，更新名錄與來賓頁靜態內容、結構化資料、網站地圖、卡包開啟方式、席次報名備註、流量辨識及同步測試。原有個人頁網址及餐飲、食品搜尋保留，會員資料與 Worker 均未修改。

需要撤回時，請對本次功能 PR 單獨執行 Revert，保留合併後的名錄新資料。再核對最新名錄的靜態頁、網站地圖、搜尋、卡包及參訪報名。

[PR #105](https://github.com/IvanZhong085/member-directory/pull/105) 的合併提交為 `6b205073a6ab955a31e9e9f61ac48fbd3f77d9f7`。

## 2026-12-15 補記餐飲與食品搜尋上線版本前

文件更新前的 main 為 `dbec2fac88bda3a85ddc610e7d3f54f931c839bc`。本次只補記 #103 的決策、進度及合併版本。若要撤回文件更新，可單獨 Revert 文件 PR。

## 2026-12-15 四組夥伴併入餐飲與食品搜尋前

改動前的 main 為 `c0da72ff0207e757cc7f62c307314d195ff9837d`。原本首頁有獨立的「食品餐飲夥伴」入口。本次改由「餐飲」和「食品」兩個搜尋結果直接納入 A1、A2、B1、B2 全體夥伴。已分享的 `#/food` 與分組連結仍可用。

需要撤回時請對本次功能 PR 執行 Revert，核對首頁獨立入口及原有搜尋和招募席次。會員資料與 Worker 均未修改。

[PR #103](https://github.com/IvanZhong085/member-directory/pull/103) 的合併提交為 `dbec2fac88bda3a85ddc610e7d3f54f931c839bc`。

## 2026-12-14 補記首頁食品餐飲夥伴對接上線版本前

文件更新前的 main 為 `30a1cf34a69d2786398791411e6aef3d8c17f124`。本次只補上 #101 的決策、進度及回滾紀錄。若要撤回文件更新，可單獨 Revert 文件 PR。

## 2026-12-14 首頁新增食品餐飲夥伴對接入口前

改動前的 main 為 `93bfadebf5f88a461bcd3ab3b7fd87ed0248f844`。首頁的「看誰能對接」原有七個關鍵字。本次新增 A1、A2、B1、B2 的合併名單與分組篩選，沿用既有公開名錄，未修改會員資料或 Worker。

需要撤回時請對本次功能 PR 執行 Revert，再確認原有關鍵字、招募席次和夥伴個人頁可正常使用。

[PR #101](https://github.com/IvanZhong085/member-directory/pull/101) 的合併提交為 `30a1cf34a69d2786398791411e6aef3d8c17f124`。

## 2026-12-14 補記產業小組圖上線版本前

文件更新前的 main 為 `d56fc8aca454946038ad7f55f541017a11d7bdc5`。本次只補齊 #99 的決策、進度及回滾紀錄。若要撤回文件更新，可單獨 Revert 文件 PR。

## 2026-12-14 產業小組表細字與高畫質匯出前

改動前的 main 為 `af7212b076bccd5aec93510aa5b9690ced310b8a`。舊版內部圖下載寬 3508px，完整單張寬 6600px，只有完整單張提供 PNG。

本次調整 `groups.html`、自動產圖工具、測試與說明。會員資料及 Worker 維持原狀。需要回復時對本次功能 PR 執行 Revert，讓「渲染產業小組表」依最新名錄重建兩張圖，並核對 `groups.json` 的版型與尺寸。

[PR #99](https://github.com/IvanZhong085/member-directory/pull/99) 的合併提交為 `96dab2f7b2f72236f739c2cb52a9d3e3a00a0a31`。後續自動產圖提交 `d56fc8aca454946038ad7f55f541017a11d7bdc5`，兩張 JPG 均為 4496 × 2528。

## 2026-12-09 新增夥伴高畫質 JPG 照片下載（檔名「姓名_專業別.jpg」）前

**回滾點：`0e2fe4268e6fb9c87a9b52a22b8b91d9b1d29dae`**（改動前的 main）。這時前台個人頁、聚光燈產生器、後台夥伴卡與 `m/` 靜態頁尚無一鍵下載原圖並自動命名為「`姓名_專業別.jpg`」的按鈕（對網頁上的縮圖按右鍵另存會存成內部 id 的 `.webp`）。

本次維持網頁瀏覽使用輕量 WebP 縮圖（不犧牲載入速度），僅於前端（`sharecard.js`、`app.js`、`styles.css`、`index.html`、`spotlight.html`、`spotlight.js`、`admin-logic.js`、`admin.js`、`admin.html`）與靜態頁產生器（`tools/build-member-pages.mjs` 及重建的 `m/`）新增原圖 JPG 下載入口，**不動 `data/*.json`、不動 Cloudflare Worker**。要撤回就在 GitHub 該 PR 頁面按「Revert」；不要直接把 `main` 重設回這個 SHA。

## 2026-12-09 新增分會 Facebook 粉絲專頁連結與結構化資料 sameAs 前

**回滾點：`32447da1042c43628b567121216e97b26aeb03a9`**（改動前的 main）。這時 `site-config.js` 尚未設定 `FACEBOOK_URL`，首頁、來賓頁、聚光燈、後台工具列與 `m/` 靜態頁尚未加上分會 Facebook 粉絲專頁入口，且 `Organization` 結構化資料尚未掛上 `sameAs`。

本次僅改前端設定與頁面（`site-config.js`、`index.html`、`app.js`、`styles.css`、`visitor.html`、`groups.html`、`spotlight.html`、`spotlight.js`、`admin.html`、`admin.js`）、靜態頁產生器與重建的 `m/`、測試與文件，**不動 `data/*.json`、不動 Cloudflare Worker**。要撤回就在 GitHub 該 PR 頁面按「Revert」（或將 `site-config.js` 的 `FACEBOOK_URL` 留空即可一鍵隱藏）；不要直接把 `main` 重設回這個 SHA。

## 2026-12-09 補升 styles.css?v=9 快取版本號與文件紀錄前

**回滾點：`3a0b7916248061ec81e6a643522bff1a074a5bd3`**（本次補丁前的 main）。這時 `index.html`、`spotlight.html`、`admin.html` 仍引用 `styles.css?v=8`，回訪使用者在 GitHub Pages 快取期間可能拿到不含第二批新樣式的舊 CSS。

本次僅改三頁 HTML 的 `styles.css?v=9` 版本號與文件紀錄，**不動 `data/*.json`、不動 Cloudflare Worker**。要撤回就在 GitHub 該 PR 頁面按「Revert」；不要直接把 `main` 重設回這個 SHA。

## 2026-12-09 第二批改版（商務對接搜尋雷達、小組總圖點人看頁、外分會一鍵引薦、來賓脈絡帶入與隨時重開卡包）前

**回滾點：`f30c95c48518011c44d33176d9b2b67cb6f6dd04`**（改版前的 main）。這時搜尋結果未區分「提供服務」與「正在找這類客戶／合作對象」且未亮顯命中原因、`groups.html` 成員列不可點擊、個人頁與 `m/` 尚無一鍵引薦訊息、`visitor.html` 未將 `?m=`/`?g=`/`?q=` 脈絡帶入表單送出，且首頁尚無「再抽一包從缺專業」重播按鈕。

本次改動涵蓋純前端檔案（`index.html`、`app.js`、`styles.css`、`popup-ad.js`、`groups-view.js`、`groups.html`、`visitor.html`）、靜態頁產生器（`tools/build-member-pages.mjs` 與重建的 `m/`）、測試與文件，**不動 `data/*.json`、不動 Cloudflare Worker、保留開站抽卡彈窗 `frequency:"always"`**。要撤回就在 GitHub 該 PR 頁面按「Revert」；不要直接把 `main` 重設回這個 SHA（會丟掉之後同步進來的夥伴資料）。

## 2026-12-09 第一批小修（路由容錯、版本號統一、分會別名補齊與 #93 文件結案）前

**回滾點：`67e564ed80da2cc6f41ebd7b2c2ef04805a086b8`**（改版前的 main）。這時路由尚未相容無斜線寫法（如 `#group/g9`）、各頁 `site-config.js?v=` 版本號尚未統一，且 `site-config.js` 的 `ORG_ALIASES` 尚未補上「BNI 雲榮分會」「雲榮分會」。

本次改動僅涵蓋前端小修（`app.js`、`site-config.js`、五頁 HTML 的 `?v=` 版本號、產生器重建的 `m/`）、測試與文件，**不動 `data/*.json`、不動 Cloudflare Worker**。要撤回就在 GitHub 該 PR 頁面按「Revert」；不要直接把 `main` 重設回這個 SHA（會丟掉之後同步進來的夥伴資料）。

## 2026-12-08 修復產業小組測試紅燈與全站速度優化前

**回滾點：`a9da47710e464ae90e4f47d4eee68741969060ce`**（改版前的 main）。這時 main 上的 `groups-browser` 測試長期紅燈（單張總覽空位比對與字高重疊失敗、對外列印版溢出 +4.6px），全站與後台操作有明顯等待，且發布後要等約 1–2 分鐘 Action＋Pages 重建完才會公開上線。

本次改動涵蓋前後台前端檔案、靜態頁面產生器（`m/` 與 `sitemap.xml`）、`sync.yml`、測試、文件與 Cloudflare Worker（`worker/publish-relay.js` 新增即時上線層 `/live` 與 `/live-img/*`、多路徑 `/read`），**不動 `data/*.json`**，且前後台保留對舊版 Worker 的相容性（Worker 還沒更新時不會壞）。要撤回就在 GitHub 該 PR 頁面按「Revert」（若已部署新版 Worker，可視情況切回前一版 Worker 程式碼）；不要直接把 `main` 重設回這個 SHA（會丟掉之後同步進來的夥伴資料）。

## 2026-12-07 後台秒開改版前

**回滾點：`83f12eb2051701927f6c542a00f03bcfd827831b`**（改版前的 main）。這時後台登入後要等 Worker 逐檔讀完 14 個資料檔（約 3.5～4 秒）才有畫面。

改版只動 admin.js、admin.html（版本號）與新增的測試，不動 Worker、不動資料。要撤回就在 GitHub 該 PR 頁面按「Revert」；不要直接把 main 重設回這個 SHA（會丟掉之後同步進來的夥伴資料）。撤回後這台裝置留下的快取（localStorage `member-directory-admin-cache-v1:*`）不會再被讀，不影響任何功能。

## 2026-12-02 夥伴頁搜尋引擎優化前

**回滾點：`590cfd484a0bd09772d68b8d867b4fc1521adbdc`**（#81 合併後的 main）。這時夥伴頁標題是「姓名｜公司｜分會」，沒有產業小組頁（m/g/）。

改版只動產生器與它產生的 m/、sitemap.xml，加上首頁與參訪頁的 canonical。要撤回就在 GitHub 該 PR 頁面按「Revert」，合併後同步 workflow 會用舊產生器重建頁面；不要直接把 main 重設回這個 SHA。

## 2026-12-02 加上稀有彩卡說明前

**回滾點：`3d7f24be4e9d95a2553c8497cdebe5ab9db3eb9c`**（#79 合併後的 main，卡包開箱版、還沒有 3% 說明）。

## 2026-12-02 卡包開箱抽卡動畫改版前

**回滾點（改版前的 main）：`549016d6f350fa39b4f06507695ec9a55f2ee9ba`**（提交訊息「自動渲染:產業小組表兩張 JPG」）。這時的彈出廣告是 #76 的翻卡版。

改版的 PR 合併後，合併提交會補在最下方的「合併紀錄」。要撤回改版，就在 GitHub 該 PR 頁面按「Revert」；作法和下方「怎麼回滾」相同，不要直接把 main 重設回這個 SHA。

## 2026-12-01 新功能上線前

**回滾點（合併前的 main）：`e5801db1aeb81b2dd2079551c7028fef435d5277`**（提交訊息「新夥伴申請待認領：蔡妤蓁」）

這之後依序合併的 PR：

| 順序 | PR | 內容 |
|---|---|---|
| 1 | 本文件 | 只新增 docs/ROLLBACK.md |
| 2 | #64 | 照片改用 WebP 縮圖（加快網站） |
| 3 | #63 | 夥伴個人頁 m/*.html 可被 Google 搜尋、sitemap.xml |
| 4 | #62 | 開站彈出廣告（誠徵專業別） |
| 5 | #67 | 對內產業小組圖第二張溢出 |

每個 PR 合併後的合併提交 SHA 會補在下方「合併紀錄」。

### 怎麼回滾

main 之後還會有自動同步機器人推送的資料（夥伴資料、照片、產業小組圖），所以**不要直接把 main 重設回上面的 SHA**，那會把之後同步進來的資料一起丟掉。

**只撤掉某一個功能（建議）**：在 GitHub 該 PR 頁面按「Revert」，會開一個撤銷 PR，合併即可。或用指令：

```bash
git revert -m 1 <該 PR 的合併提交 SHA>
git push
```

**全部撤掉**：依「合併紀錄」由下往上逐一 revert（先撤最後合併的）。

**只想看舊版長什麼樣**：`git checkout e5801db1aeb81b2dd2079551c7028fef435d5277`，或在 GitHub 網址列打 `.../tree/e5801db1aeb81b2dd2079551c7028fef435d5277` 瀏覽。

### 合併紀錄

| PR | 合併提交（revert 用這個） |
|---|---|
| #65 回滾紀錄文件 | `1d48f0befbf24506c193282be7538040b714682b` |
| #64 照片 WebP 縮圖 | `af83ee6ea048a49a989f5364bf8478a12d08baf4` |
| #63 可搜尋個人頁＋sitemap | `827b292b6f174b90c02bd1af2cf919dd60f81578` |
| #62 彈出廣告（經 #66 合併） | `577bde859ea2ce88a7fdc5b306f66fdb277250f5` |
| #67 產業小組圖溢出修正 | `20226b86ee1cbf18dd534858d0fdfcd805fa60fc` |
| #69 彈出廣告立即顯示＋專業別同步產業小組招募項目 | `6afd253dd2bdb4714d8397ce86c480ddc0602446` |
| #71 各組招募項目新增 31 項從缺專業別 | `3168f78d60731874690b0ff5e42e2de225c3f601` |
| #73 廣告只在首頁、同一則只看一次＋個人頁改用小圖 | `469a75b7c5c4f9edc9c8ffad2b63d050940b2263` |
| #74 名單驟減防呆＋自動同步後測試與失敗通知＋小組圖溢出不發布 | `fad63f19a5436229ba74c4e5318aacca538ef74a` |
| #76 彈出廣告改抽卡互動、移除「不再顯示」 | `c82b6210527a059d9cec127fd4a59e62e9fc85d1` |
| #78 卡包開箱抽卡動畫＋3% 稀有彩卡（回滾點 549016d） | `b6f3cbfab22c9cd994c2d1e6318adc8a11278358` |
| #80 抽卡廣告加上 3% 稀有彩卡說明（回滾點 3d7f24b） | `6ba57cd45bea6389ecd3b3c27a62601c71a69565` |
| #82 夥伴頁搜尋引擎優化＋產業小組頁＋地區雲林（回滾點 590cfd4） | `a5c839007b78a90a782b8533ed61b71b990a6bc3` |
| #84 彈出廣告改每次進首頁都出現（回滾點 3228646） | `433227baad8d372615f41d2a89a27a4da4efdd59` |
| #86 GA4 流量分析程式 | `a5dae02378db38c77b9f171dcb01e514f78817b0` |
| #88 啟用 GA4 評估 ID | `df580ee9f611ba7b704015d9a012f7df1be8bc5f` |
| #89 首頁補齊 BNI 與雲榮分會文字與結構化資料 | `398bd61d270c86c9fba46bcae121e9dde8ed2e3b` |
| #90 後台秒開（平行讀檔＋快取先畫） | `db04f3caf95b4eeb936eafff8b19278033b6943f` |
| #93 修復產業小組測試紅燈、全站與後台加速、5 秒內即時上線層（回滾點 a9da477） | `bfdfd4d391b602afe895113fe6dddd7dc9ae577f` |
| #94 第一批小修：路由容錯、版本號統一、分會別名補齊與 #93 文件結案（回滾點 67e564e） | `76b145eb419059b128f29e9487c6cf40463d2245` |
| #95 第二批改版：商務對接搜尋雷達、小組總圖點人看頁、一鍵引薦、來賓脈絡帶入與隨時重抽卡包（回滾點 f30c95c） | `490c992cf407d15c82feb5fad574378ef39f3baf` |
| #96 補升 styles.css?v=9 快取版本號並補齊 #95 回滾紀錄（回滾點 3a0b791） | `32447da1042c43628b567121216e97b26aeb03a9` |
| #97 新增分會 Facebook 粉絲專頁連結與結構化資料（回滾點 32447da） | `0b059a139efbf27beee990ad2f4a33ca91d225d7` |

#62 的廣告也可以不用 revert：把 `site-config.js` 的 `POPUP_AD` 關掉即可停用。
