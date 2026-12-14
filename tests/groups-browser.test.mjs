import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.GROUPS_ARTIFACT_DIR || join(tmpdir(), "member-directory-groups-test");
await mkdir(out, { recursive: true });
const mime = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".css": "text/css", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  try {
    const path = resolve(root, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (!path.startsWith(resolve(root) + sep)) { res.writeHead(403).end(); return; }
    const content = await readFile(path);
    res.writeHead(200, { "Content-Type": (mime[extname(path)] || "application/octet-stream") + "; charset=utf-8" });
    res.end(content);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 }, deviceScaleFactor: 2 });
  // 本機驗證不連到發布 Worker、Google 或其他外部服務。
  await context.route("**/*", route => {
    if (new URL(route.request().url()).hostname !== "127.0.0.1") return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const groups = require("../data.js");
  const count = groups.reduce((n, g) => n + g.members.length, 0);
  await page.goto(base + "/index.html");
  await page.getByRole("link", { name: /對外產業小組圖/ }).waitFor();
  assert.equal(await page.getByRole("link", { name: /對外產業小組圖/ }).getAttribute("href"), "groups.html?view=public-single");
  await page.setViewportSize({ width: 390, height: 844 });
  const button = await page.getByRole("link", { name: /對外產業小組圖/ }).boundingBox();
  assert.ok(button.x >= 0 && button.x + button.width <= 391, "首頁對外入口不得溢出手機寬度");
  await page.setViewportSize({ width: 1400, height: 950 });

  async function ready(view = "") {
    await page.goto(base + "/groups.html" + view);
    await page.waitForFunction(() => document.getElementById("public-status")?.dataset.state === "ready");
    await page.evaluate(() => document.fonts.ready);
  }
  async function fits(label) {
    const issues = await page.evaluate(() => {
      const grid = document.querySelector(".grid").getBoundingClientRect();
      const issues = [];
      for (const group of document.querySelectorAll(".g")) {
        if (group.getBoundingClientRect().bottom > grid.bottom + 3) issues.push("group below grid");
      }
      for (const el of document.querySelectorAll(".g-h, .company, .position")) {
        if (el.scrollWidth > el.clientWidth + 2) issues.push("horizontal overflow: " + el.textContent);
      }
      for (const row of document.querySelectorAll(".public .g-list li")) {
        const name = row.querySelector(".n").getBoundingClientRect();
        const company = row.querySelector(".company").getBoundingClientRect();
        const position = row.querySelector(".position").getBoundingClientRect();
        if (company.top < name.bottom - 1 || position.top < company.bottom - 1) issues.push("overlapping member lines");
      }
      return issues;
    });
    assert.deepEqual(issues, [], label);
  }
  async function download(label, format = "jpg", expected = [5120, 2880]) {
    const waiting = page.waitForEvent("download");
    await page.locator("#btn-" + format).click();
    const file = await waiting;
    const path = join(out, label + "." + format);
    await file.saveAs(path);
    assert.equal(await file.failure(), null);
    const suffix = label.startsWith("internal") ? "_產業小組表_第" + await page.locator("#internal-page-select").inputValue() + "張" : "_對外產業小組圖";
    assert.ok(file.suggestedFilename().endsWith(suffix + "." + format));
    const bytes = await readFile(path);
    assert.equal(bytes.readUInt16BE(0), format === "png" ? 0x8950 : 0xffd8);
    const dimensions = await page.evaluate(data => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
      image.onerror = reject;
      image.src = data;
    }), "data:image/" + (format === "png" ? "png" : "jpeg") + ";base64," + bytes.toString("base64"));
    assert.deepEqual(dimensions, expected, "桌面與手機都須匯出高畫質橫式海報");
    return file;
  }

  await ready();
  assert.equal(await page.locator(".g").count(), 6);
  assert.equal(await page.locator("#internal-page-select option").count(), 2);
  assert.equal(await page.locator(".n").count(), groups.slice(0,6).reduce((n,g)=>n+g.members.length,0));
  const groupCodes = () => page.locator("#grid .g-h").evaluateAll(nodes=>nodes.map(el=>el.textContent.split("/")[0]));
  assert.deepEqual(await groupCodes(), groups.slice(0,6).map(g=>g.code));
  assert.match(await page.locator("#mast-title").innerText(), /成交破億/);
  assert.ok(await page.locator(".leader").count());
  assert.ok(await page.locator(".recruit").count());
  assert.equal(await page.locator(".company").count(), 0);
  const internalRows = await page.locator("#grid").innerHTML();
  await fits("內部第一張不可溢出");
  assert.deepEqual(await page.evaluate(() => [".g-h", "li.leader .n", "li:not(.leader) .n", "li:not(.leader):not(.recruit) .t", ".recruit .t"]
    .map(selector => getComputedStyle(document.querySelector(selector)).fontWeight)), ["700", "700", "500", "400", "500"]);
  await download("internal-1");
  await download("internal-1", "png");
  await page.locator(".sheet").screenshot({path:join(out,"internal-1-desktop.png")});
  await page.locator("#mast-title").fill("自訂內部標題");
  await page.locator("#sheet-date").fill("2026 /11/23");
  await page.locator("#internal-page-select").selectOption("2");
  assert.deepEqual(await groupCodes(), groups.slice(6).map(g=>g.code));
  assert.equal(new URL(page.url()).searchParams.get("page"), "2");
  assert.equal(await page.locator("#mast-title").innerText(), "自訂內部標題");
  assert.equal(await page.locator("#sheet-date").innerText(), "2026 /11/23");
  await fits("內部第二張不可溢出");
  await download("internal-2");
  await page.locator(".sheet").screenshot({path:join(out,"internal-2-desktop.png")});
  await page.emulateMedia({media:"print"});
  await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
  assert.equal(await page.locator("#large-print .sheet").count(),2);
  assert.deepEqual(await page.locator("#large-print .g-h").evaluateAll(nodes=>nodes.map(el=>el.textContent.split("/")[0])),groups.map(g=>g.code));
  assert.equal(await page.locator("#large-print .n").count(),count);
  assert.deepEqual(await page.locator("#large-print .sheet").evaluateAll(sheets=>sheets.flatMap(sheet=>{
    const bottom=sheet.querySelector(".grid").getBoundingClientRect().bottom;
    return [...sheet.querySelectorAll(".g")].filter(g=>g.getBoundingClientRect().bottom>bottom+3).map(g=>g.textContent);
  })),[],"兩張列印頁都不能溢出");
  await page.pdf({path:join(out,"internal-two-pages.pdf"),preferCSSPageSize:true,printBackground:true});
  const internalPdf=await readFile(join(out,"internal-two-pages.pdf"));
  assert.equal([...internalPdf.toString("latin1").matchAll(/\/Type\s*\/Page\b/g)].length,2,"內部 PDF 必須恰好兩頁");
  await page.emulateMedia({media:"screen"});
  await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
  assert.equal(await page.locator("#large-print .sheet").count(),0);
  assert.equal(await page.locator("#internal-page-select").inputValue(),"2","列印後保留目前頁次");
  await page.setViewportSize({width:390,height:844});
  await fits("內部手機版不可溢出");
  await download("internal-2-mobile");
  await download("internal-2-mobile", "png");
  // 模擬手機第一次編碼失敗，保留原檔格式、頁次與舊版解析度。
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(callback) {
      HTMLCanvasElement.prototype.toBlob = original;
      callback(null);
    };
  });
  await download("internal-2-retry", "png", [3508, 1973]);
  assert.equal(await page.locator("#btn-png").isEnabled(), true);
  assert.ok(await page.locator(".sheet").evaluate(el=>el.getBoundingClientRect().width<=390));
  await page.setViewportSize({width:1400,height:950});
  await page.locator("#internal-page-select").selectOption("1");

  await page.locator("#view-mode").selectOption("public");
  assert.match(await page.title(), /^對外產業小組圖/);
  assert.equal(await page.locator(".company").count(), count);
  assert.equal(await page.locator(".position").count(), count);
  assert.equal(await page.locator(".leader, .recruit, .sep").count(), 0);
  assert.ok(!(await page.locator(".sheet").innerText()).includes("成交破億"));
  assert.ok(!(await page.locator(".sheet").innerText()).includes("豬肉屠宰批發零售"));
  assert.ok(await page.locator(".company").evaluateAll(nodes => nodes.some(el => el.textContent !== "公司待補")));
  assert.ok(await page.locator(".position").evaluateAll(nodes => nodes.some(el => el.textContent !== "職位待確認")));
  await fits("對外桌面版不可溢出");
  await page.locator(".sheet").screenshot({ path: join(out, "public-desktop.png") });
  await download("public");
  await download("public", "png");
  const background = (await readFile(join(root, "group-sheet-bg.svg"))).toString("base64");
  const preview = await page.evaluate(background => {
    const sheet = document.querySelector(".sheet").cloneNode(true);
    sheet.querySelector(".sheet-bg").src = "data:image/svg+xml;base64," + background;
    const qr = document.createElement("img");
    qr.src = document.querySelector("#foot-qr-canvas").toDataURL();
    qr.alt = "完整會員名錄 QR code";
    qr.style.cssText = "width:44px;height:44px";
    sheet.querySelector("canvas").replaceWith(qr);
    sheet.querySelectorAll("[contenteditable]").forEach(el => el.removeAttribute("contenteditable"));
    return '<!doctype html><html lang="zh-Hant"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>對外產業小組圖 — 本機預覽</title><style>' + document.querySelector("style").textContent +
      '</style><body><div class="toolbar">本機預覽：' +
      document.getElementById("public-status").textContent + '</div>' + sheet.outerHTML + '</body></html>';
  }, background);
  await writeFile(join(out, "public-preview.html"), preview);
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await fits("對外列印版不可溢出");
  await page.pdf({ path: join(out, "public-print.pdf"), preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.locator("#view-mode").selectOption("internal");
  assert.equal(await page.locator("#grid").innerHTML(), internalRows, "切回內部要還原目前頁次的全部列");
  assert.equal(await page.locator("#mast-title").innerText(), "自訂內部標題", "切換版本要保留使用者自訂標題");

  await page.setViewportSize({ width: 390, height: 844 });
  await ready("?view=public");
  await fits("手機長公司名需要換行");
  await page.screenshot({ path: join(out, "public-mobile.png"), fullPage: true });
  await download("public-mobile-export");
  const restored = await page.evaluate(() => document.querySelector(".sheet").getBoundingClientRect().width);
  assert.ok(restored <= 390, "匯出後需還原手機版面");

  // 超長公司名、長英文、缺職位、來源更正後姓名都經過真正 DOM 與 JPG 路徑。
  const fixture = structuredClone(groups);
  fixture[0].members[0].name = "曾俊楷"; // 合成測試，不是實際姓名更正。
  fixture[0].leader = "曾俊楷";
  // 要長到任何字型、任何 fit 縮放下都必定跨行;37 字在 CI 字型下曾剛好塞進一行。
  fixture[0].members[0].company = "臺灣跨國食品農產冷鏈加工物流整合永續發展研發技術顧問服務股份有限公司暨亞太區域農漁畜產品供應鏈整合管理中心";
  fixture[0].members[0].companyPosition = "";
  fixture[0].members[1].company = "InternationalFoodAndAgricultureSupplyChainCorporationGlobalResearchAndDevelopmentConsultingServices";
  fixture[0].members[0].phone = "PRIVATE-PHONE";
  fixture[0].members[0].taxId = "PRIVATE-TAX";
  await page.route("**/data.js?*", route => route.fulfill({
    contentType: "application/javascript", body: "const GROUPS = " + JSON.stringify(fixture) + ";"
  }));
  await page.route("**/data/_public-profiles.json", route => route.fulfill({
    contentType: "application/json", body: "{}"
  }));
  await page.setViewportSize({ width: 1400, height: 950 });
  await ready("?view=public");
  await page.locator("#mast-title").fill("版面測試（合成資料，非實際姓名更正）");
  await fits("長公司名與更正姓名不可溢出");
  const wrap = await page.locator(".company").first().evaluate(el => ({
    height: el.getBoundingClientRect().height, width: el.getBoundingClientRect().width,
    lineHeight: parseFloat(getComputedStyle(el).lineHeight), fontSize: getComputedStyle(el).fontSize
  }));
  assert.ok(wrap.height > wrap.lineHeight * 1.5, "長公司名必須實際跨行，不能只驗短字串: " + JSON.stringify(wrap));
  assert.equal(await page.locator(".n").first().innerText(), "曾俊楷");
  assert.match(await page.locator(".position").first().innerText(), /職位待確認/);
  assert.ok(!(await page.locator(".sheet").innerText()).includes("PRIVATE-"));
  await page.locator(".sheet").screenshot({ path: join(out, "public-long-company-fixture.png") });
  await download("public-long-company-fixture");
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await fits("長公司名列印不可溢出");
  await page.emulateMedia({ media: "screen" });

  await page.route("**/data/_public-profiles.json", route => route.fulfill({ status: 503, body: "" }));
  await page.goto(base + "/groups.html?view=public");
  await page.waitForFunction(() => document.getElementById("public-status").dataset.state === "ready");
  assert.equal(await page.locator(".n").count(), count, "圖表直接使用主資料，不受舊補充檔影響");
  assert.equal(await page.locator(".position").nth(1).innerText(), fixture[0].members[1].companyPosition);

  // 人數與招募項目持續增加時，內部兩張都必須自動收行距／縮字，在畫面放大後的樣子下也不能壓進品牌帶。
  // 2026-11 招募項目變多後，原本「量完才放大、容許 2px」的作法在 CI 字型下整排被推出版面。
  await page.unroute("**/data.js?*");
  for (const extra of [0, 2, 5, 8]) {
    const grown = structuredClone(groups);
    let serial = 0;
    grown.forEach((g, i) => {
      g.recruiting = [...(g.recruiting || []), "  前後空白招募  "];
      for (let j = 0; j < extra; j++) {
        if ((i + j) % 2) g.members.push({ name: "測試員" + serial++, title: "測試用專業別名稱" + j });
        else g.recruiting.push("新增招募項目" + j);
      }
    });
    await page.route("**/data.js?*", route => route.fulfill({
      contentType: "application/javascript", body: "const GROUPS = " + JSON.stringify(grown) + ";"
    }));
    for (const internal of [1, 2]) {
      await page.setViewportSize({ width: 1400, height: 950 });
      await ready("?page=" + internal);
      if (extra === 0) assert.ok(await page.getByText("前後空白招募", { exact: true }).count(), "招募項目要去掉前後空白");
      for (const width of [1000, 1180, 1253, 1400, 1517, 1900]) {
        await page.setViewportSize({ width, height: 950 });
        await page.evaluate(() => window.dispatchEvent(new Event("resize")));
        const over = await page.evaluate(() => {
          const bottom = document.querySelector(".grid").getBoundingClientRect().bottom;
          return Math.max(...[...document.querySelectorAll(".g")].map(g => g.getBoundingClientRect().bottom)) - bottom;
        });
        assert.ok(over <= 0.5, `內部第 ${internal} 張每組多 ${extra} 筆、視窗 ${width}px 不可溢出：${over.toFixed(2)}px`);
      }
    }
    await page.unroute("**/data.js?*");
  }
  assert.deepEqual(errors, [], "頁面不得發生 JavaScript 錯誤");
  console.log(`groups-browser: PASS (${groups.length} 組 ${count} 人；雙模式、JPG、PDF、手機、長公司名、更正姓名、單一主資料)`);
  console.log(`預覽目錄: ${out}`);
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
}
