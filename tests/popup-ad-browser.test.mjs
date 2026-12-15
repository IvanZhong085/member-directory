// 開站彈出廣告:出現時機、關閉方式、每天一次、檔期與開關、手機寬度。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
const pw = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = pw.chromium || pw.default.chromium;
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.POPUP_ARTIFACT_DIR || join(tmpdir(), "member-directory-popup-test");
await mkdir(out, { recursive: true });
const mime = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".css": "text/css", ".txt": "text/plain" };

// 測試可以把 site-config.js 換成指定的 POPUP_AD 設定
let popupOverride = null;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = resolve(root, "." + decodeURIComponent(url.pathname));
    if (!path.startsWith(resolve(root) + sep)) { res.writeHead(403).end(); return; }
    let content = await readFile(path);
    if (popupOverride && path.endsWith(sep + "site-config.js")) {
      content = content.toString() + `\nSITE.POPUP_AD = ${JSON.stringify(popupOverride)};\n`;
    }
    res.writeHead(200, { "Content-Type": (mime[extname(path)] || "application/octet-stream") + "; charset=utf-8" });
    res.end(content);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function fresh(viewport = { width: 1280, height: 860 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.route("**/*", route =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  return { context, page, errors };
}
const dialog = page => page.locator("dialog.pad");

try {
  // 1. 首頁的按鈕不擋住名錄，圖片未下載也可手動抽卡。Esc 關閉後仍可再抽。
  {
    const { context, page, errors } = await fresh();
    let releaseImages;
    const imagesHeld = new Promise(r => { releaseImages = r; });
    await page.route(/\.(jpe?g|png|webp|svg)(\?|$)/, async route => { await imagesHeld; route.continue().catch(() => {}); });
    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    const pack = page.getByRole("button", { name: "抽專業卡包" });
    assert.equal(await dialog(page).count(), 0);
    assert.ok(await page.locator("#search-input").isEditable());
    await pack.click({ timeout: 3000 });
    await dialog(page).waitFor({ state: "visible", timeout: 3000 });
    releaseImages();
    assert.ok(await page.getByRole("dialog", { name: /朋友/ }).isVisible(), "對話框要有可朗讀的標題");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "關閉廣告",
      "打開時焦點應在關閉鈕,不在廣告連結");
    assert.equal(await page.locator("dialog.pad .pad-skip").count(), 0, "不放「不再顯示」按鈕(用 × 或點外面關)");
    // 抽卡:專業別來自產業小組招募項目;一次抽 3 張、不重複、都在清單裡
    const cfgItems = await page.evaluate(() => GROUPS.flatMap(g => [...new Set((g.recruiting || []).map(s => String(s).trim()).filter(Boolean))]));
    assert.equal(await page.evaluate(() => SITE.POPUP_AD.categories), "groups", "預設要跟產業小組招募項目同步");
    assert.equal(await page.evaluate(() => SITE.POPUP_AD.mode), "draw");
    assert.ok(cfgItems.length > 0);
    assert.match(await page.locator("dialog.pad .pad-p").textContent(), new RegExp(`${cfgItems.length} 個專業別`), "文案的數量要跟清單一致");
    const drawn = async () => page.locator("dialog.pad .pad-front h3").allTextContents();
    await page.waitForFunction(() => document.querySelector(".pad-deck")?.classList.contains("pad-flip"));
    const first = await drawn();
    assert.equal(first.length, 3);
    assert.equal(new Set(first).size, 3, "同一批不能重複");
    for (const x of first) assert.ok(cfgItems.includes(x), x + " 不在招募項目裡");
    // 「我認識」→ LINE 分享,訊息帶抽到的專業別與參訪網址
    const line = decodeURIComponent(await page.locator("dialog.pad .pad-acts .pad-cta").getAttribute("href"));
    assert.ok(line.startsWith("https://line.me/R/share?text="), line);
    for (const x of first) assert.ok(line.includes(x), "LINE 訊息要帶 " + x);
    assert.ok(line.includes("visitor.html"));
    // 「換一批」:動畫期間按鈕停用,換完是另外 3 張(和上一批不重疊)
    await page.getByRole("button", { name: "換一批" }).click();
    assert.ok(await page.getByRole("button", { name: "換一批" }).isDisabled(), "翻牌中不能連按");
    await page.waitForFunction(() => !document.querySelector(".pad-again").disabled, null, { timeout: 10000 });
    const second = await drawn();
    assert.equal(second.filter(x => first.includes(x)).length, 0, "換一批不能抽到剛剛那幾張");
    for (const x of second) assert.ok(cfgItems.includes(x));
    // 卡包開箱:翻完後卡包要淡出,不能蓋在卡片上
    assert.equal(await page.evaluate(() => SITE.POPUP_AD.draw.rareChance), 0.03, "彩蛋機率 3%");
    assert.match(await page.locator("dialog.pad .pad-hint").textContent(), /3% 機會抽到稀有彩卡/, "要告訴大家有 3% 稀有彩卡");
    assert.ok(await page.evaluate(() => document.querySelector(".pad-stage").classList.contains("st-deal")));
    // 列表版(mode 拿掉)仍可用:由第 3 段圖片廣告測試涵蓋小視窗,這裡不重複
    const ctaBox = await page.locator("dialog.pad .pad-cta").boundingBox();
    assert.ok(ctaBox.y + ctaBox.height <= 860, "電腦版分享按鈕要在畫面內");
    await page.screenshot({ path: join(out, "desktop.png") });
    await page.keyboard.press("Escape");
    await dialog(page).waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => SITE.POPUP_AD.autoOpen), false);
    assert.ok(await pack.evaluate(el => el === document.activeElement), "關閉後焦點回到抽卡入口");
    await page.reload();
    assert.equal(await dialog(page).count(), 0);
    await pack.click();
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    await page.keyboard.press("Escape");
    await dialog(page).waitFor({ state: "detached" });
    // ?ad 強制顯示;點 × 關閉
    await page.goto(base + "/index.html?ad");
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    await page.getByRole("button", { name: "關閉廣告" }).click();
    await dialog(page).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 1b. 彩蛋:?ad=rare 強制全部變彩卡;Math.random 固定 0.5 時(> 3%)一張都不會是彩卡
  {
    const { context, page, errors } = await fresh({ width: 375, height: 667 });
    await page.goto(base + "/index.html?ad=rare");
    await page.waitForFunction(() => document.querySelector(".pad-deck")?.classList.contains("pad-flip"));
    assert.equal(await page.locator("dialog.pad .pad-front.pad-rare").count(), 3, "?ad=rare 三張都要是彩卡");
    await page.waitForFunction(() => document.querySelector(".pad-luck")?.classList.contains("on"), null, { timeout: 8000 });
    assert.match(await page.locator("dialog.pad .pad-luck").textContent(), /稀有彩卡/);
    await page.screenshot({ path: join(out, "mobile-rare.png") });
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    const { context, page, errors } = await fresh();
    await page.addInitScript(() => { Math.random = () => 0.5; });
    await page.goto(base + "/index.html?ad");
    await page.waitForFunction(() => document.querySelector(".pad-deck")?.classList.contains("pad-flip"));
    assert.equal(await page.locator("dialog.pad .pad-front.pad-rare").count(), 0, "沒中 3% 時不能出彩卡");
    assert.equal(await page.locator("dialog.pad .pad-luck").textContent(), "");
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 2. 手機寬度:不溢出、可點遮罩關閉
  {
    const { context, page, errors } = await fresh({ width: 375, height: 667 });
    await page.goto(base + "/index.html");
    assert.equal(await dialog(page).count(), 0);
    await page.locator("[data-act=open-pack]").click();
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    const box = await dialog(page).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y >= 0 && box.y + box.height <= 667, "手機上要完整在畫面內");
    const cta = await page.locator("dialog.pad .pad-cta").boundingBox();
    assert.ok(cta.y >= 0 && cta.y + cta.height <= 667, "手機上報名按鈕不用捲動就看得到(固定在底部)");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375, "不能出現橫向捲動");
    await page.screenshot({ path: join(out, "mobile.png") });
    await page.mouse.click(5, 5);
    await dialog(page).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 3. 圖片廣告:點「×」關閉;圖片只有在要彈出時才下載
  {
    popupOverride = { enabled: true, id: "img-test", image: "og-image.png", imageAlt: "測試圖", title: "圖片廣告",
      text: "有圖片的版本", link: "https://example.com/", linkText: "看更多", delayMs: 0 };
    const { context, page, errors } = await fresh({ width: 375, height: 667 });
    await page.goto(base + "/index.html");
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    assert.equal(await page.locator("dialog.pad .pad-cta").getAttribute("target"), "_blank", "站外連結開新分頁");
    await page.locator("dialog.pad img").evaluate(img => img.decode());
    const box = await dialog(page).boundingBox();
    assert.ok(box.y + box.height <= 667, "有圖時也不能超出手機畫面(內容可捲動)");
    await page.screenshot({ path: join(out, "mobile-image.png") });
    await page.getByRole("button", { name: "關閉廣告" }).click();
    await dialog(page).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 4. 分享的個人連結、分組連結(含 Google 個人頁「在名錄中查看」按鈕)不能被廣告擋住
  popupOverride = { enabled: true, id: "always-test", frequency: "always", title: "每次回首頁", text: "x" };
  for (const hash of ["#/member/g1_m1", "#/group/g1"]) {
    const { context, page, errors } = await fresh({ width: 390, height: 844 });
    await page.goto(base + "/index.html" + hash);
    await page.waitForLoadState("load");
    await page.waitForTimeout(500);
    assert.equal(await dialog(page).count(), 0, hash + " 不應出現廣告");
    // 仍相容舊設定，指定每次自動開啟時要能重播
    await page.goto(base + "/index.html");
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    await page.reload();
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 4b. daily / once:看過之後重新整理不再出現(always 由第 4 段涵蓋)
  for (const freq of ["daily", "once"]) {
    popupOverride = { enabled: true, id: "freq-" + freq, frequency: freq, title: "頻率測試", text: "x", delayMs: 0 };
    const { context, page, errors } = await fresh();
    await page.goto(base + "/index.html");
    await dialog(page).waitFor({ state: "visible", timeout: 5000 });
    await page.keyboard.press("Escape");
    await dialog(page).waitFor({ state: "detached" });
    await page.reload();
    await page.waitForLoadState("load");
    await page.waitForTimeout(500);
    assert.equal(await dialog(page).count(), 0, freq + " 看過後重新整理不應再出現");
    // ?ad-campaign 之類的參數不能被當成 ?ad(強制顯示)
    await page.goto(base + "/index.html?ad-campaign=x");
    await page.waitForTimeout(500);
    assert.equal(await dialog(page).count(), 0, "?ad-campaign 不應強制顯示");
    assert.deepEqual(errors, []);
    await context.close();
  }
  popupOverride = null;

  // 5. 關閉/檔期外/?noad:不建 DOM、不下載圖片
  for (const [label, cfg, query] of [
    ["enabled:false", { enabled: false, image: "og-image.png", title: "x" }, ""],
    ["檔期已過", { enabled: true, endDate: "2000-01-01", image: "og-image.png", title: "x", delayMs: 0 }, ""],
    ["檔期未到", { enabled: true, startDate: "2999-01-01", image: "og-image.png", title: "x", delayMs: 0 }, ""],
    ["?noad", { enabled: true, image: "og-image.png", title: "x", delayMs: 0 }, "?noad"],
  ]) {
    popupOverride = cfg;
    const { context, page, errors } = await fresh();
    const imgRequests = [];
    page.on("request", r => { if (r.url().includes("og-image.png")) imgRequests.push(r.url()); });
    await page.goto(base + "/index.html" + query);
    await page.waitForLoadState("load");
    await page.waitForTimeout(500);
    assert.equal(await dialog(page).count(), 0, label + " 不應出現廣告");
    assert.deepEqual(imgRequests, [], label + " 不應下載廣告圖片");
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("✓ 開站彈出廣告測試通過;截圖在 " + out);
} finally {
  await browser.close();
  server.close();
}
