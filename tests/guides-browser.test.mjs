/* 模擬 GitHub Pages 專案子路徑，檔案只從本機讀取，絕不送出報名或流量事件。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";
import SITE from "../site-config.js";
import groups from "../data.js";
import { seats } from "../tools/directory-text.mjs";
const published = groups.filter(g => g.members.length || seats(g).length);

const root = fileURLToPath(new URL("../", import.meta.url));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
// Chrome 的推測預取不一定會經過 route。使用獨立本機網址，避免預取正式站舊頁。
const prefix = new URL(SITE.SITE_BASE).pathname;
const mime = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".webp":"image/webp",
  ".png":"image/png", ".svg":"image/svg+xml", ".jpg":"image/jpeg", ".txt":"text/plain" };
const server = createServer((req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if(!path.startsWith(prefix)) return res.writeHead(404).end();
    const file = resolve(root, decodeURIComponent(path.slice(prefix.length)) + (path.endsWith("/") ? "index.html" : ""));
    if(!file.startsWith(resolve(root) + sep) || !mime[extname(file)]) return res.writeHead(404).end();
    const content = readFileSync(file);
    res.writeHead(200, {"Content-Type":mime[extname(file)]}).end(content);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port + prefix;
const urls = [...readFileSync(resolve(root, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(x=>x[1].replace(SITE.SITE_BASE,base));
const pages = new Set(urls);
const errors = [];
async function open(javaScriptEnabled, width, formStatus = "ready"){
  const context = await browser.newContext({ javaScriptEnabled, viewport:{ width, height:844 }, reducedMotion:"reduce" });
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if(url.href === SITE.RELAY_URL + "/ping"){
      if(formStatus === "offline") return route.abort();
      return route.fulfill({ json:{ ok:true, caps:{ visitor:formStatus === "ready" } }, headers:{"Access-Control-Allow-Origin":"*"} });
    }
    if(url.href.startsWith(base)) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror",e => errors.push(e.message));
  return page;
}
async function checkFallback(page){
  const buttons = page.locator("#cta .cta-btn:visible");
  assert.equal(await buttons.count(), SITE.VISITOR_FORM_URL ? 1 : 0);
  if(SITE.VISITOR_FORM_URL) assert.equal(await buttons.first().getAttribute("href"), SITE.VISITOR_FORM_URL);
}
async function layout(page) {
  const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(dimensions[0] <= dimensions[1], page.url() + " 橫向溢出 " + dimensions);
  assert.equal(await page.locator("h1").count(), 1, page.url());
}
try {
  const raw = await open(false, 320);
  const reachable = new Set([base]);
  // 只走首頁連得到的站內連結，避免看似互相連結的孤立頁面混過測試。
  for(const url of reachable){
    const response = await raw.goto(url);
    assert.equal(response.status(), 200, url);
    await layout(raw);
    const links = await raw.evaluate(() => Array.from(document.links, a => a.href));
    assert.equal(await raw.locator('script[type="application/ld+json"]').count(), 1, url);
    assert.equal(await raw.locator("link[rel=canonical]").getAttribute("href"), url.replace(base, SITE.SITE_BASE));
    for(const href of links){
      if(!href.startsWith(base)) continue;
      const target = new URL(href);
      if(target.hash && !target.hash.startsWith("#/") && target.pathname === new URL(url).pathname){
        assert.ok(await raw.evaluate(id => !!document.getElementById(id), target.hash.slice(1)), "找不到段落 " + href);
      }
      target.hash = target.search = "";
      if(target.href === base + "index.html") target.pathname = new URL(base).pathname;
      if(pages.has(target.href)) reachable.add(target.href);
      else if(target.href.startsWith(base + "m/")) assert.fail("無效名錄連結 " + href);
    }
  }
  assert.deepEqual(reachable, pages);
  await raw.goto(base);
  assert.equal(await raw.locator("#app a[href^='m/g/']").count(), published.length);
  const first = groups.flatMap(g=>g.members)[0];
  await raw.locator(`#app a[href="m/${first.id}.html"]`).click();
  assert.equal(await raw.locator("h1").textContent(), first.name.trim());
  await raw.goto(base + "visitor.html");
  await checkFallback(raw);
  await raw.locator("#groups .gchip").first().click();
  assert.ok(raw.url().startsWith(base + "m/g/"));
  await raw.context().close();
  console.log("✓ 關閉 JavaScript 仍可瀏覽 " + urls.length + " 個網址，320px 無溢出");

  for(const status of ["offline", "disabled"]){
    const fallback = await open(true, 390, status);
    await fallback.goto(base + "visitor.html#cta");
    await fallback.waitForLoadState("networkidle");
    await checkFallback(fallback);
    await fallback.context().close();
  }
  console.log("✓ 無腳本、服務未開啟或連線中斷，報名區僅保留設定好的外部表單");
  for(const width of [390, 1280]){
    const page = await open(true, width);
    await page.goto(base);
    await page.locator(".group-card").first().waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.locator('footer a[href="m/bni-yunlin.html"]').click();
    await layout(page);
    assert.equal(await page.locator("table tbody tr").count(), published.length);
    await page.locator('.crumb a[href="food.html"]').click();
    await layout(page);
    const people = await page.locator(".suppliers .people a").evaluateAll(as=>as.map(a=>a.href));
    assert.equal(people.length, new Set(people).size);
    for(const g of groups.filter(g => SITE.FOOD_GROUP_CODES.includes(g.code))){
      for(const m of g.members) assert.ok(people.includes(base + "m/" + m.id + ".html"));
    }
    if(people.length){
      await page.locator(".jumps a").first().click();
      await page.locator(".suppliers .people a").first().click();
      assert.equal(page.url(), people[0]);
      assert.ok((await page.title()).includes("BNI"));
      await page.locator('footer a[href="./recruiting.html"]').click();
    } else await page.locator('.crumb a[href="recruiting.html"]').click();
    await layout(page);
    if(await page.locator(".openings a").count()){
      const seat = page.locator(".openings a").first();
      const target = new URL(await seat.getAttribute("href"), page.url());
      await seat.click();
      await page.locator("#cta-context").waitFor();
      const label = await page.locator("#cta-context").textContent();
      const name = target.searchParams.get("seat");
      const group = groups.find(g=>g.id===target.searchParams.get("g"));
      assert.ok(name && !target.searchParams.has("q") && seats(group).includes(name));
      assert.ok(label.includes(name) && label.includes(group.name) && label.includes("席次"));
      assert.doesNotMatch(label, /你在找/);
      await page.locator("#cta-form").waitFor();
      assert.equal(await page.locator("#cta .cta-btn:visible").count(), 1);
      assert.equal(await page.locator("#v-ref").evaluate(el=>el.maxLength), 99 - ("參訪席次：" + group.code + "・" + name).length);
      assert.ok((await page.locator("#v-interest-hint").innerText()).includes("參訪席次：" + group.code + "・" + name));
      await layout(page);
      // 即時資料移除席次後，清掉過時的報名備註，不把已失效席次改寫成搜尋意圖。
      await page.evaluate(id => {
        GROUPS.find(g=>g.id===id).recruiting = [];
        window.dispatchEvent(new Event("groups-updated"));
      }, group.id);
      assert.match(await page.locator("#cta-context").textContent(), /請向接待夥伴確認/);
      assert.ok(await page.locator("#v-interest-hint").isHidden());
      assert.equal(await page.locator("#v-ref").evaluate(el=>el.maxLength), 100);
      await page.goto(base + "visitor.html?g=" + group.id + "&q=" + encodeURIComponent("包材"));
      assert.match(await page.locator("#cta-context").textContent(), /你在找「包材」/);
      await page.locator("#groups .gchip").first().click();
      assert.ok(page.url().startsWith(base + "m/g/"));
    }
    await page.context().close();
    console.log("✓ " + width + "px 分會指南 → 食品 → 夥伴 → 席次 → 報名提示 → 小組");
  }
  {
    const page = await open(true, 390);
    const bodies = [];
    await page.route(SITE.RELAY_URL + "/visitor", async route => {
      bodies.push(route.request().postDataJSON());
      return route.fulfill({json:{ok:true}, headers:{"Access-Control-Allow-Origin":"*"}});
    });
    for(const accept of [false,true]){
      await page.goto(base + "privacy.html");
      await page.goto(base + "visitor.html#q=OnlyWithConsent");
      await page.locator("#cta-form").waitFor();
      assert.equal(page.url().includes("OnlyWithConsent"),false);
      assert.equal(await page.locator("#v-include").isChecked(),false);
      if(accept) await page.check("#v-include");
      for(const field of ["name","phone","line","job"]) await page.fill("#v-"+field,"測試用");
      await page.click("#cta-submit");
      await page.locator("#cta-msg.ok").waitFor();
      assert.equal(bodies.at(-1).referrer.includes("OnlyWithConsent"),accept);
      assert.equal(await page.locator("script[src*=analytics]").count(),0);
      assert.equal(await page.inputValue("#v-phone"),"");
    }
    await page.goto(base + "privacy.html");
    await layout(page);
    assert.equal(await page.locator("#contact-link").getAttribute("href"),SITE.FACEBOOK_URL);
    for(const path of ["admin.html","visitor.html"]){
      await page.evaluate(url=>{
        const frame=document.createElement("iframe");
        frame.src=url; document.body.appendChild(frame);
      },base+path);
      const child=page.frameLocator("iframe");
      await child.getByText(/獨立分頁/).waitFor();
      assert.equal(await child.locator("#lock-pass,#cta-form").count(),0);
      await page.locator("iframe").evaluate(el=>el.remove());
    }
    await page.context().close();
    console.log("✓ 僅勾選後送出搜尋詞，報名不載入分析程式，欄位送出後清空");
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); server.close(); }
