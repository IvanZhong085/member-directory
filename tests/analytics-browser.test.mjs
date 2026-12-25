// 流量分析(analytics.js):留空不載入、填了才送;夥伴內頁的虛擬路徑;3 分鐘事件;點擊事件;?notrack。
// 不連 Google:所有外部請求一律擋掉,只檢查 window.dataLayer 裡排隊的事件。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
const pw = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = pw.chromium || pw.default.chromium;
const root = fileURLToPath(new URL("../", import.meta.url));
const mime = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".css": "text/css", ".webp": "image/webp" };

let gaId = "";   // 測試把 site-config.js 的 GA4_ID 換成這個值
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = resolve(root, "." + decodeURIComponent(url.pathname));
    if (!path.startsWith(resolve(root) + sep)) { res.writeHead(403).end(); return; }
    let content = await readFile(path);
    if (path.endsWith(sep + "site-config.js")) {
      content = content.toString() + `\nSITE.GA4_ID = ${JSON.stringify(gaId)};\nSITE.POPUP_AD.enabled = false;\n`;
    }
    res.writeHead(200, { "Content-Type": (mime[extname(path)] || "application/octet-stream") + "; charset=utf-8" });
    res.end(content);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function fresh() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  const external = [];
  await context.route("**/*", route => {
    const u = new URL(route.request().url());
    if (u.hostname === "127.0.0.1") return route.continue();
    external.push(u.href);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  return { context, page, errors, external };
}
// dataLayer 裡的 gtag("event", name, params) 呼叫
const events = page => page.evaluate(() =>
  (window.dataLayer || []).filter(a => a && a[0] === "event").map(a => ({ name: a[1], params: a[2] || {} })));
const firstMemberId = async page => page.evaluate(() => GROUPS.find(g => (g.members || []).length).members[0].id);

let passed = 0;
try {
  // 1. GA4_ID 留空:不載入 Google、不建立 gtag
  {
    gaId = "";
    const { context, page, errors, external } = await fresh();
    await page.goto(base + "/index.html");
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => typeof window.gtag), "undefined");
    assert.deepEqual(external.filter(u => u.includes("googletagmanager")), []);
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }

  gaId = "G-TEST1234";
  // 2. 首頁 + 夥伴內頁:各送一次 page_view,內頁用虛擬路徑且帶 member_id;存通訊錄送 save_contact
  {
    const { context, page, errors, external } = await fresh();
    await page.goto(base + "/index.html?q=PrivateTest");
    await page.waitForTimeout(300);
    assert.ok(external.some(u => u.startsWith("https://www.googletagmanager.com/gtag/js?id=G-TEST1234")), "要載入 gtag");
    const id = await firstMemberId(page);
    await page.evaluate(id => { location.hash = "#/member/" + encodeURIComponent(id); }, id);
    await page.waitForSelector("#share-vcard");
    await page.waitForTimeout(200);
    const pv = (await events(page)).filter(e => e.name === "page_view");
    assert.equal(pv.length, 2, JSON.stringify(pv));
    assert.equal(pv[0].params.page_location, base + "/index.html");
    assert.equal(pv[1].params.page_location, base + "/member/" + id);
    assert.equal(pv[1].params.member_id, id);
    const analytics = await page.evaluate(() => window.dataLayer.map(a => Array.from(a)));
    const config = analytics.find(a => a[0] === "config")[2];
    assert.ok(!JSON.stringify(analytics).includes("PrivateTest"));
    assert.equal(config.page_location,base+"/index.html");
    assert.equal(config.allow_ad_personalization_signals,false);
    assert.ok(!pv[1].params.page_title.includes(await page.locator(".detail-name").innerText()));
    assert.equal(pv[1].params.page_referrer,"");
    await page.click("#share-vcard").catch(() => {});
    const sc = (await events(page)).filter(e => e.name === "save_contact");
    assert.equal(sc.length, 1); assert.equal(sc[0].params.member_id, id);
    // 搜尋:打字過程只送一次 view_search_results,不算 page_view
    for (const t of ["水", "水電"]) await page.evaluate(t => { location.hash = "#/search/" + encodeURIComponent(t); }, t);
    await page.waitForTimeout(1800);
    const ev = await events(page);
    const sr = ev.filter(e => e.name === "view_search_results");
    assert.equal(sr.length, 1); assert.equal(sr[0].params.search_term, undefined);
    assert.ok(!JSON.stringify(ev).includes("水電"));
    assert.equal(ev.filter(e => e.name === "page_view").length, 2);
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }

  // 3. 前景累計滿 3 分鐘才送 engaged_3min,且只送一次(跨頁不重送)
  {
    const { context, page, errors } = await fresh();
    await page.clock.install();
    await page.goto(base + "/groups.html");
    await page.clock.runFor(170000);
    assert.equal((await events(page)).filter(e => e.name === "engaged_3min").length, 0, "170 秒還不能送");
    await page.clock.runFor(15000);
    assert.equal((await events(page)).filter(e => e.name === "engaged_3min").length, 1);
    await page.goto(base + "/visitor.html?q=PrivateTest");
    assert.equal(await page.evaluate(()=>typeof window.gtag), "undefined");
    await page.clock.runFor(200000);
    assert.equal((await events(page)).filter(e => e.name === "engaged_3min").length, 0, "同一次造訪換頁後不再送");
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }

  // 4. m/ 夥伴頁(產生器寫 data-ga4)也能送,member_id 取自頁面標記
  {
    const { context, page, errors } = await fresh();
    await page.goto(base + "/index.html");
    const id = await firstMemberId(page);
    await page.route(base + "/m/" + id + ".html", r => r.fulfill({ contentType: "text/html",
      body: `<!doctype html><html><head><title>x</title><script src="../analytics.js?v=3" data-ga4="G-TEST1234" data-member="${id}" defer></script></head><body><a href="https://example.com/">site</a></body></html>` }));
    await page.goto(base + "/m/" + encodeURIComponent(id) + ".html");
    await page.waitForTimeout(200);
    const pv = (await events(page)).filter(e => e.name === "page_view");
    assert.equal(pv.length, 1); assert.equal(pv[0].params.member_id, id);
    await page.evaluate(() => document.querySelector("a").addEventListener("click", e => e.preventDefault()));
    await page.click("a");
    const wc = (await events(page)).filter(e => e.name === "website_click");
    assert.equal(wc.length, 1); assert.equal(wc[0].params.link_domain, "example.com"); assert.equal(wc[0].params.member_id, id);
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }

  // 專題和段落錨點不能誤計成會員或多筆瀏覽。
  {
    const { context, page, errors } = await fresh();
    await page.goto(base + "/m/food.html");
    await page.waitForTimeout(150);
    await page.locator('a[href="#guide"]').first().click();
    await page.waitForTimeout(150);
    const views = (await events(page)).filter(e => e.name === "page_view");
    assert.equal(views.length, 1);
    assert.equal(views[0].params.page_location, base + "/m/food.html");
    assert.equal(views[0].params.member_id, undefined);
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }

  // 5. ?notrack 之後不追蹤。恢復需本人在隱私頁按下按鈕。
  {
    const { context, page, errors } = await fresh();
    await page.goto(base + "/index.html?notrack");
    await page.goto(base + "/index.html");
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => typeof window.gtag), "undefined");
    await page.goto(base + "/index.html?track");
    assert.equal(await page.evaluate(() => typeof window.gtag), "undefined");
    await page.goto(base + "/privacy.html");
    await page.click("#restore-analytics");
    await page.goto(base + "/index.html");
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => typeof window.gtag), "function");
    assert.deepEqual(errors, []);
    await context.close(); passed++;
  }
  console.log(`✓ analytics-browser: ${passed} 組全部通過`);
} finally {
  await browser.close();
  server.close();
}
