/* 即時上線（<5 秒上線）與後台委派編輯瀏覽器端對端測試。
   驗證：
   1. index.html?noad：GET /live 回傳新版後就地重繪（名字、側欄、搜尋索引、/live-img/ 圖片）
   2. groups.html、visitor.html、spotlight.html：收到 groups-updated 後同步刷新
   3. 舊版 Worker（GET /live 回 405）：正常降級、無錯誤
   4. admin.html：batchRead 批次讀檔、委派欄位輸入、快速新增、上/下移、複製、刪除+復原、
      發布回 liveUpdated → Toast 提示「5 秒內」、寫入 sessionStorage 交接給同分頁前台。

   執行：node tests/live-browser.test.mjs */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE_GROUPS = require("../data.js");
const root = fileURLToPath(new URL("../", import.meta.url));

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://localhost");
    const p = resolve(root, "." + decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname));
    if(!p.startsWith(resolve(root) + sep)){ res.writeHead(403).end(); return; }
    const mime = {
      ".html":"text/html", ".js":"text/javascript", ".css":"text/css",
      ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg",
      ".webp":"image/webp", ".svg":"image/svg+xml", ".txt":"text/plain",
    }[extname(p)];
    res.setHeader("Content-Type", (mime || "application/octet-stream") + (mime && mime.startsWith("image/") ? "" : "; charset=utf-8"));
    res.end(await readFile(p));
  } catch {
    res.writeHead(404).end();
  }
});

await new Promise(r => server.listen(30000 + Math.floor(Math.random() * 10000), "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

try {
  /* ── Part 1：公開各頁即時接收 GET /live（不等 GitHub Pages 重編譯） ── */
  {
    const ctx = await browser.newContext({ viewport:{ width:1280, height:900 } });
    const errors = [];
    const liveImgName = BASE_GROUPS[0].members[0].id + "_x_live998877.png";
    const liveGroups = JSON.parse(JSON.stringify(BASE_GROUPS));
    const origName = liveGroups[0].members[0].name;
    const liveName = origName + "・即時測試";
    liveGroups[0].members[0].name = liveName;
    liveGroups[0].members[0].image = liveImgName;
    liveGroups[0].name = liveGroups[0].name + "LIVE";

    let liveMode = "live"; // "live" | "405"
    let imgRequests = 0;

    await ctx.route("**/*", async route => {
      const u = new URL(route.request().url());
      if(u.hostname === "127.0.0.1") return route.continue();
      if(u.hostname !== "member-directory-relay.retetrhjj123.workers.dev") return route.abort();
      const cors = { "Access-Control-Allow-Origin":"*", "Cache-Control":"no-store" };
      if(u.pathname === "/live"){
        if(liveMode === "405"){
          return route.fulfill({ status:405, contentType:"application/json", headers:cors,
            body: JSON.stringify({ ok:false, error:"method_not_allowed" }) });
        }
        return route.fulfill({ status:200, contentType:"application/json", headers:cors,
          body: JSON.stringify({
            ok:true, live:true, fresh:false, version:"live1234", at: Date.now(),
            groups: liveGroups, liveImages: [liveImgName],
          }) });
      }
      if(u.pathname === "/live-img/" + encodeURIComponent(liveImgName)){
        imgRequests++;
        return route.fulfill({ status:200, contentType:"image/png", headers:cors, body: PNG_1X1 });
      }
      if(u.pathname === "/views"){
        return route.fulfill({ status:200, contentType:"application/json", headers:cors, body: JSON.stringify({ ok:true, count:1 }) });
      }
      return route.fulfill({ status:200, contentType:"application/json", headers:cors, body: JSON.stringify({ ok:true }) });
    });

    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));

    // index.html?noad#/group/<first>：即時名稱、圖片(/live-img/)、側欄、搜尋索引皆更新
    await page.goto(base + "/index.html?noad#/group/" + encodeURIComponent(liveGroups[0].id));
    await page.waitForFunction(nm => document.body.textContent.includes(nm), liveName);
    const idxCheck = await page.evaluate(({ nm, imgNm, gName }) => {
      const imgs = [...document.querySelectorAll("img")].map(el => el.getAttribute("src") || "");
      return {
        hasLiveImg: imgs.some(s => s.includes("/live-img/" + encodeURIComponent(imgNm))),
        sidebarHasGroup: (document.getElementById("dir-nav")?.textContent || "").includes(gName),
        cardHasName: document.body.textContent.includes(nm),
      };
    }, { nm: liveName, imgNm: liveImgName, gName: liveGroups[0].name });
    ok(idxCheck.cardHasName && idxCheck.sidebarHasGroup, "index.html 就地換上即時成員名與側欄分組名");
    ok(idxCheck.hasLiveImg && imgRequests > 0, "index.html 從 Worker /live-img/ 載入最新照片");

    // 確認搜尋索引已重建
    await page.fill("#search-input", "即時測試");
    await page.waitForFunction(nm => (document.getElementById("app")?.textContent || "").includes(nm), liveName);
    ok(true, "index.html 搜尋索引同步更新為即時名單");

    // groups.html：收到 groups-updated 後重繪
    await page.goto(base + "/groups.html");
    await page.waitForFunction(nm => document.body.textContent.includes(nm), liveName);
    ok(true, "groups.html 收到 groups-updated 立即更新成員名");

    // visitor.html：組名更新
    await page.goto(base + "/visitor.html?m=" + encodeURIComponent(liveGroups[0].members[0].id));
    await page.waitForFunction(({ gName, nm }) => {
      const t = document.body.textContent;
      return t.includes(gName) && t.includes(nm);
    }, { gName: liveGroups[0].name, nm: liveName });
    ok(true, "visitor.html 收到 groups-updated 更新分組晶片與邀請脈絡");

    // spotlight.html：夥伴選單與文案帶入即時名稱
    await page.goto(base + "/spotlight.html?m=" + encodeURIComponent(liveGroups[0].members[0].id));
    await page.waitForFunction(nm => (document.getElementById("sp-text")?.value || "").includes(nm), liveName);
    ok(true, "spotlight.html 收到 groups-updated 更新文案與選單");

    // 舊版 Worker 退路（GET /live 回 405）
    const p2 = await ctx.newPage();
    p2.on("pageerror", e => errors.push(e.message));
    liveMode = "405";
    const live405 = p2.waitForResponse(r => new URL(r.url()).pathname === "/live");
    await p2.goto(base + "/index.html?noad");
    const resp405 = await live405;
    await p2.waitForSelector(".group-card");
    const fallbackText = await p2.evaluate(() => document.body.textContent);
    ok(resp405.status() === 405 && fallbackText.includes(BASE_GROUPS[0].name) && errors.length === 0, "舊版 Worker 回 405 時靜默降級且無頁面錯誤");
    await ctx.close();
  }

  /* ── Part 2：後台委派編輯、快速操作與發布交接給前台（<5s 同一瀏覽器立即看到） ── */
  {
    const ctx = await browser.newContext({ viewport:{ width:1280, height:900 } });
    const errors = [];
    const readBatches = [];
    let holdLive = null;

    await ctx.route("**/*", async route => {
      const u = new URL(route.request().url());
      if(u.hostname === "127.0.0.1") return route.continue();
      if(u.hostname !== "member-directory-relay.retetrhjj123.workers.dev") return route.abort();
      const cors = { "Access-Control-Allow-Origin":"*", "Cache-Control":"no-store" };
      const json = (b, st = 200) => route.fulfill({ status:st, contentType:"application/json", headers:cors, body: JSON.stringify(b) });
      if(u.pathname === "/ping") return json({ ok:true, caps:{ files:true, read:true, live:true, batchRead:true } });
      if(u.pathname === "/read"){
        const { paths } = route.request().postDataJSON();
        readBatches.push(paths);
        const files = {};
        for(const p of paths){
          try{ const text = await readFile(resolve(root, p), "utf8"); files[p] = { exists:true, text, hash:"h-" + p, blobSha:"b-" + p }; }
          catch{ files[p] = { exists:false }; }
        }
        return json({ ok:true, files });
      }
      if(u.pathname === "/publish"){
        return json({ ok:true, filesWritten:1, newHashes:{}, newBlobShas:{}, liveUpdated:true, liveVersion:"deadbeef" });
      }
      if(u.pathname === "/live"){
        if(holdLive) await holdLive.p;
        return json({ ok:false, error:"method_not_allowed" }, 405);
      }
      return json({ ok:true });
    });

    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => d.accept());
    await page.addInitScript(() => {
      sessionStorage.setItem("member-directory-session-v1",
        JSON.stringify({ token:"test-sess", exp: Date.now() + 3600000, user:"owner", role:"owner" }));
    });

    await page.goto(base + "/admin.html");
    await page.waitForFunction(() => !document.body.classList.contains("adm-syncing") && document.querySelectorAll(".mem-card").length > 0);
    const initialCount = await page.locator(".mem-card").count();

    // 委派輸入文字
    const firstCard = page.locator(".mem-card").first();
    const origFirstName = await firstCard.locator('[data-f="name"]').inputValue();
    const editedName = origFirstName + "・後台發布";
    await firstCard.locator('[data-f="name"]').fill(editedName);
    await firstCard.locator('[data-f="companyPosition"]').fill("經理・測試");
    await firstCard.locator('[data-f="companyPosition"]').blur();

    // 快速新增 + Enter
    await page.fill("#quick-add-name", "快加新夥伴");
    await page.press("#quick-add-name", "Enter");
    ok(await page.locator(".mem-card").count() === initialCount + 1, "快速新增僅插入一張卡片（總數 +1）");

    // 複製最後一張、下移、刪除＋復原
    await page.locator(".mem-card").first().locator('[data-act="down"]').click();
    ok((await page.locator(".mem-card").nth(1).locator('[data-f="name"]').inputValue()) === editedName, "下移成員只對調節點且順序正確");
    await page.locator(".mem-card").nth(1).locator('[data-act="up"]').click();
    ok((await page.locator(".mem-card").first().locator('[data-f="name"]').inputValue()) === editedName, "上移恢復原本順位");

    await page.locator(".mem-card").last().locator('[data-act="dup"]').click();
    ok(await page.locator(".mem-card").count() === initialCount + 2, "複製成員插入下一位");

    await page.locator(".mem-card").last().locator('[data-act="del"]').click();
    ok(await page.locator(".mem-card").count() === initialCount + 1, "刪除成員即時移除節點");
    await page.locator("#toast .toast-action").click();
    ok(await page.locator(".mem-card").count() === initialCount + 2, "點 Toast 復原救回成員");

    // 按發布 → 確認 5 秒內上線提示 + sessionStorage 交接 + 前台未等 /live 就先顯示新版
    const pubDone = page.waitForResponse(r => new URL(r.url()).pathname === "/publish");
    await page.click("#btn-publish");
    await pubDone;
    await page.waitForFunction(() => /5 秒內/.test(document.getElementById("toast")?.textContent || ""));
    const handoffRaw = await page.evaluate(() => sessionStorage.getItem("live-groups-v1"));
    const handoff = JSON.parse(handoffRaw);
    ok(handoff && handoff.fromAdmin === true && handoff.version === "deadbeef" &&
       handoff.groups[0].members.some(m => m.name === editedName),
       "發布成功後 toast 顯示「5 秒內」且把最新名單交接進 sessionStorage");

    // 卡住 /live 回應，直接前往前台，驗證同步從 sessionStorage 立即渲染出剛發布的新名單
    let releaseLive;
    holdLive = { p: new Promise(r => { releaseLive = r; }) };
    await page.goto(base + "/index.html?noad#/group/" + encodeURIComponent(BASE_GROUPS[0].id));
    await page.waitForSelector(".member-card");
    const syncText = await page.evaluate(() => document.getElementById("app")?.textContent || "");
    ok(syncText.includes(editedName), "管理員前往前台時，/live 還沒回來就已同步顯示剛發布的內容");
    releaseLive();

    ok(errors.length === 0, "全流程無頁面錯誤：" + errors.join(" | "));
    await ctx.close();
  }

  /* ── Part 3：無斜線短路由（#group/、#member/、#search/）容錯與正規化 ── */
  {
    const ctx = await browser.newContext({ viewport:{ width:1280, height:900 } });
    const errors = [];
    await ctx.route("**/*", route =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));

    const firstGroup = BASE_GROUPS[0];
    const firstMember = firstGroup.members[0];

    await page.goto(base + "/index.html?noad#group/" + encodeURIComponent(firstGroup.id));
    await page.waitForFunction(nm => (document.getElementById("app")?.textContent || "").includes(nm), firstGroup.name);
    ok(new URL(page.url()).hash === "#/group/" + encodeURIComponent(firstGroup.id), "無斜線 #group/<id> 正確導向並正規化");

    await page.goto(base + "/index.html?noad#member/" + encodeURIComponent(firstMember.id));
    await page.waitForFunction(nm => (document.querySelector(".detail-name")?.textContent || "").includes(nm), firstMember.name);
    ok(new URL(page.url()).hash === "#/member/" + encodeURIComponent(firstMember.id), "無斜線 #member/<id> 正確導向並正規化");

    await page.goto(base + "/index.html?noad#search/" + encodeURIComponent(firstMember.name));
    await page.waitForFunction(nm => (document.getElementById("app")?.textContent || "").includes(nm), firstMember.name);
    ok(new URL(page.url()).hash.startsWith("#/search/"), "無斜線 #search/<詞> 正確導向並正規化");

    ok(errors.length === 0, "無斜線短路由無頁面錯誤：" + errors.join(" | "));
    await ctx.close();
  }

  console.log(`live-browser: PASS (${passed} 項)`);
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
}
