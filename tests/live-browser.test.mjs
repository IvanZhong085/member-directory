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
    // 名字重繪會早於瀏覽器發送懶載入圖片請求，等實際圖片回應再核對。
    await Promise.all([
      page.waitForResponse(res => new URL(res.url()).pathname === "/live-img/" + encodeURIComponent(liveImgName)),
      page.goto(base + "/index.html?noad#/group/" + encodeURIComponent(liveGroups[0].id))
    ]);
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

  /* ── Part 4：商務對接搜尋雷達、總圖可點成員、一鍵引薦、重抽卡包與參訪脈絡送出 ── */
  {
    const ctx = await browser.newContext({ viewport:{ width:1280, height:900 } });
    const errors = [];
    const visitorPayloads = [];
    await ctx.route("**/*", route => {
      const u = new URL(route.request().url());
      if(u.hostname === "127.0.0.1") return route.continue();
      if(u.hostname !== "member-directory-relay.retetrhjj123.workers.dev") return route.abort();
      const cors = { "Access-Control-Allow-Origin":"*", "Cache-Control":"no-store" };
      const json = (b, st = 200) => route.fulfill({ status:st, contentType:"application/json", headers:cors, body: JSON.stringify(b) });
      if(u.pathname === "/ping") return json({ ok:true, caps:{ visitor:true, live:true } });
      if(u.pathname === "/visitor"){
        visitorPayloads.push(route.request().postDataJSON());
        return json({ ok:true });
      }
      if(u.pathname === "/live") return json({ ok:true, live:false, fresh:true });
      if(u.pathname === "/views") return json({ ok:true, count:1 });
      return json({ ok:true });
    });

    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.__copied = [];
      window.__downloads = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: t => { window.__copied.push(String(t)); return Promise.resolve(); } },
      });
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function(){
        if(this.download){
          window.__downloads.push({ download: this.download, href: this.href });
          return;
        }
        return origClick.apply(this, arguments);
      };
    });

    // 1. 首頁按鈕與重抽卡包 + 對接標籤數量 + 分會 Facebook 入口
    await page.goto(base + "/index.html?noad");
    await page.waitForSelector(".match-radar .radar-chip");
    ok(await page.locator(".hero-pill-visitor").isVisible(), "首頁顯示來賓報名入口鈕");
    ok((await page.locator(".hero-pill-fb").getAttribute("href") || "").includes("facebook.com"), "首頁顯示分會 Facebook 粉專按鈕");
    ok((await page.locator("#footer-fb").getAttribute("href") || "").includes("facebook.com"), "頁尾顯示分會 Facebook 粉專連結");
    ok((await page.locator(".match-radar .radar-chip").count()) >= 3, "首頁顯示熱門商務對接關鍵字標籤");
    // 首頁直接從兩個關鍵字找齊四組夥伴，原來分享出去的名單連結仍能開啟。
    const foodGroups = BASE_GROUPS.filter(g => ["A1","A2","B1","B2"].includes(g.code) && g.members.length);
    const partners = foodGroups.flatMap(g => g.members);
    const memberLinks = () => page.locator("#app .member-card").evaluateAll(nodes => nodes.map(a => a.getAttribute("href")));
    const searchChip = word => page.locator(`.match-radar a[href="#/search/${encodeURIComponent(word)}"]`);
    for (const word of ["餐飲", "食品"]) {
      const chip = searchChip(word);
      const count = Number(await chip.locator(".radar-n").textContent());
      await chip.click();
      await page.waitForSelector(".result-title .q");
      const links = await memberLinks();
      const unique = new Set(links);
      ok(partners.every(m => unique.has("#/member/" + encodeURIComponent(m.id))), word + "包含四組全體夥伴");
      assert.equal(links.length, unique.size);
      assert.equal(count, links.length + await page.locator(".seat-card").count());
      assert.ok((await page.locator(".search-nudge b").textContent()).includes(links.length + " 位"));
      for(const card of await page.locator(".seat-card").all()){
        const params = new URL(await card.locator(".seat-cta").getAttribute("href"), page.url()).searchParams;
        assert.equal(params.get("seat"), await card.locator(".seat-name").textContent());
        assert.ok(!params.has("q"));
      }
      await page.goBack();
      await chip.waitFor();
    }
    assert.equal(await page.locator('.match-radar a[href="#/food"]').count(), 0);
    const checkPartners = async expected => {
      await page.waitForSelector(".food-filters [aria-current=page]");
      const links = await memberLinks();
      assert.deepEqual(links, expected.map(m => "#/member/" + encodeURIComponent(m.id)));
      ok(links.length === new Set(links).size, "對接夥伴不重複且沒有招募席次");
    };
    await page.goto(base + "/index.html?noad#/food");
    await checkPartners(partners);
    for (const group of foodGroups) {
      const filter = page.locator(`.food-filters a[href="#/food/${group.code}"]`);
      await filter.click();
      await page.waitForSelector(`.food-filters a[href="#/food/${group.code}"][aria-current=page]`);
      await checkPartners(group.members);
    }
    await page.locator('.food-filters a[href="#/food"]').click();
    await page.waitForSelector('.food-filters a[href="#/food"][aria-current=page]');
    await checkPartners(partners);
    await page.locator("#app .member-card").first().click();
    await page.waitForSelector(".detail-card");
    await page.goBack();
    await checkPartners(partners);
    await page.locator('.breadcrumb a[href="#/"]').click();
    const foodCount = async () => Number(await searchChip("食品").locator(".radar-n").textContent());
    const original = await foodCount();
    await searchChip("食品").click();
    await page.waitForSelector(".result-title .q");
    // 新增的夥伴完全沒寫這兩個詞，仍應同步出現在搜尋及首頁數量中。
    const extra = { id: "food-test", name: "測試夥伴", title: "新專業" };
    await page.evaluate(({ code, extra }) => {
      GROUPS.find(g => g.code === code).members.push(extra);
      window.dispatchEvent(new Event("groups-updated"));
    }, { code: foodGroups.at(-1).code, extra });
    assert.equal(await page.locator('.search-sec-related a[href="#/member/food-test"]').count(), 1);
    await page.fill("#search-input", "食品加工");
    await page.waitForFunction(() => document.querySelector(".result-title .q")?.textContent === "食品加工");
    assert.equal(await page.locator(".search-sec-related").count(), 0);
    await page.click("#search-clear");
    assert.equal(await foodCount(), original + 1);
    await page.evaluate(code => {
      GROUPS.find(g => g.code === code).members.pop();
      window.dispatchEvent(new Event("groups-updated"));
    }, foodGroups.at(-1).code);
    assert.equal(await foodCount(), original);
    await page.click('[data-act="open-pack"]');
    await page.waitForSelector("dialog.pad.pad-draw[open]");
    ok(true, "點擊「抽專業卡包」可重新開啟卡包對話框");
    await page.keyboard.press("Escape");

    // 2. 點擊「餐飲」驗證三層搜尋對接結果與高亮命中片段
    await searchChip("餐飲").click();
    await page.waitForSelector(".search-sec-target .match-reason mark");
    ok((await page.locator(".search-sec").first().textContent()).includes("提供相關專業／服務"), "搜尋顯示提供相關專業／服務區");
    ok((await page.locator(".search-sec-target").textContent()).includes("正在找「餐飲」相關客戶或合作對象"), "搜尋區分出正在找這類客戶／合作對象的老闆");
    ok((await page.locator(".search-sec-target .match-reason mark").first().textContent()) === "餐飲", "卡片標註命中欄位並高亮關鍵字");
    ok(await page.locator(".search-nudge").isVisible(), "搜尋結果底部附來賓參訪引導");

    // 3. 總圖點成員直接開啟個人頁並測試「請幫我引薦」複製鈕與「下載照片」JPG 檔名
    const firstMember = BASE_GROUPS[0].members[0];
    await page.goto(base + "/groups.html");
    await page.waitForFunction(() => document.querySelector("#public-status")?.dataset.state === "ready");
    await page.locator(`#grid li[data-mid="${firstMember.id}"]`).first().click();
    await page.waitForSelector("#share-intro");
    await page.click("#share-intro");
    await page.waitForFunction(() => /已複製引薦訊息/.test(document.getElementById("share-intro")?.textContent || ""));
    const copiedList = await page.evaluate(() => window.__copied);
    ok(copiedList.some(t => t.includes(firstMember.name) && t.includes(`m/${firstMember.id}.html`)), "「請幫我引薦」複製含姓名與個人頁連結的文案");
    if(firstMember.image){
      await page.click("#share-photo");
      await page.waitForFunction(() => window.__downloads && window.__downloads.length > 0);
      const dls = await page.evaluate(() => window.__downloads);
      ok(dls[0].download.startsWith(firstMember.name + "_") && dls[0].download.endsWith(".jpg") && dls[0].href.startsWith("blob:"),
         "「下載照片」輸出 blob 原圖且檔名為「姓名_專業別.jpg」：" + dls[0].download);
    }

    // 4. 來賓參訪頁帶著 ?m= 送出時，referrer 附上想認識對象
    await page.goto(base + "/visitor.html?m=" + encodeURIComponent(firstMember.id));
    await page.waitForSelector("#cta-form:not([hidden])");
    ok((await page.locator("#v-fb-foot").getAttribute("href") || "").includes("facebook.com"), "來賓頁顯示分會 Facebook 粉專連結");
    ok((await page.locator("#v-interest-hint").textContent()).includes(firstMember.name), "參訪表單顯示即將自動附上的想認識夥伴提示");
    await page.fill("#v-name", "王來賓");
    await page.fill("#v-phone", "0912345678");
    await page.fill("#v-line", "wang_guest");
    await page.fill("#v-job", "餐飲設備");
    await page.click("#cta-submit");
    await page.waitForFunction(() => /報名成功/.test(document.getElementById("cta-msg")?.textContent || ""));
    ok(visitorPayloads.length === 1 && visitorPayloads[0].referrer.includes("想認識 " + firstMember.name), "參訪表單送出時把想認識對象併入 referrer 欄位");
    ok(!(await page.locator("#next-steps").textContent()).includes("記得跟"), "未手填引薦人時，完成頁不誤顯示聯絡引薦人步驟");

    // 5. 真正按席次連結送出到上方的攔截器，驗證接待端收到的備註，不提交正式報名。
    await page.goto(base + "/m/recruiting.html");
    const opening = page.locator(".openings a").first();
    if(await opening.count()){
      const params = new URL(await opening.getAttribute("href"), page.url()).searchParams;
      const code = BASE_GROUPS.find(g => g.id === params.get("g")).code;
      const name = await opening.textContent();
      await opening.click();
      await page.waitForSelector("#cta-form:not([hidden])");
      await page.fill("#v-name", "測試來賓");
      await page.fill("#v-phone", "0912345678");
      await page.fill("#v-line", "test_guest");
      await page.fill("#v-job", name);
      await page.fill("#v-ref", "測試引薦人");
      await page.click("#cta-submit");
      await page.waitForFunction(() => /報名成功/.test(document.getElementById("cta-msg")?.textContent || ""));
      ok(visitorPayloads.length === 2 && visitorPayloads[1].referrer === "測試引薦人｜參訪席次：" + code + "・" + name,
         "來賓報名保留手填引薦人及感興趣的席次，不誤記成找供應商");
      assert.doesNotMatch(await page.locator("#next-steps").textContent(), /參訪席次/);
    }

    ok(errors.length === 0, "第二批全流程無頁面錯誤：" + errors.join(" | "));
    await ctx.close();
  }

  console.log(`live-browser: PASS (${passed} 項)`);
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
}
