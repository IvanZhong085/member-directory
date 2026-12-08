---
trigger: always_on
---

# 會員名錄專案規則

動手前先讀 repo 根目錄的 `AGENTS.md`，再讀 `docs/DECISIONS.md`（為什麼這樣做）和 `docs/ROADMAP.md`（待辦與已知問題）。

文件裡 ✅ = 已解決、已上線，不要重做；⏳ = 未解決；🙋 = 需要 Ivan 本人。以 `docs/ROADMAP.md` 為準。

最重要的幾條（完整版在 AGENTS.md）：

- 用繁體中文溝通與寫文件；從第一性原理找根本原因，量測後再動手。
- `data/*.json` 是唯一真實來源；`data.js`、`m/`、`sitemap.xml`、`roster.csv`、`images/t/`、`groups*.jpg` 是 GitHub Action 產生的，不要手改。
- 絕對不要 reset 或 force-push main：自動同步機器人一直在推夥伴資料。撤回用 PR 的 Revert。
- 合併前在 `docs/ROLLBACK.md` 記回滾點。
- 前台改了 JS/CSS/設定要升 HTML 裡的 `?v=` 版本號。
- 不放任何秘密進 repo；Worker 改了要人工部署，前端要能在舊版 Worker 下正常運作。
