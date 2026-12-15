/* 成員公開介紹頁(m/)與 sitemap.xml 的產生器測試:
   這些頁面存在的唯一理由是「讓 Google 用名字搜得到夥伴」,所以鎖住會讓它失效的回歸:
   noindex、canonical 指向 # 網址、自動跳轉、名字沒出現在 title/h1、JSON-LD 壞掉、sitemap 漏人。 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, stampSections } from "../tools/build-member-pages.mjs";
import SITE from "../site-config.js";
import { seats } from "../tools/directory-text.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let n = 0;
const test = (name, fn) => { fn(); n++; console.log("✓", name); };

const groups = [{
  code: "Z9", name: "測試組", leader: "王小明",
  members: [
    { id: "z_m1", number: "007", name: "王小明", title: "水電\u000B工程", company: "小明<水電>有限公司", companyPosition: "負責人",
      services: ["冷氣安裝", "配電\u000B修繕"], targets: ["新成屋"], have: [], want: [], tagline: ["一通電話"],
      image: "z_m1.jpg", card: "", products: ["p1.jpg", "data:image/png;base64,AAAA"], website: "https://example.com/?a=1&b=2",
      updatedAt: "2026-11-02T10:00:00Z", dataIssue: true },
    { id: "z_m2", number: "008", name: "李</script>四", title: "會計", services: [], targets: [], image: "data:image/png;base64,AAAA" },
  ],
}];
const { files, sitemap, count } = build(groups);
const p1 = files.get("z_m1.html"), p2 = files.get("z_m2.html");

test("每位成員一頁 + 每組一頁 + 一覽頁 + 三個分會專題", () => {
  assert.equal(count, 2);
  assert.deepEqual([...files.keys()].sort(), ["bni-yunlin.html", "food.html", "g/Z9.html", "index.html", "recruiting.html", "z_m1.html", "z_m2.html"]);
});

test("可被索引、canonical 指向自己、不自動跳轉", () => {
  for(const html of files.values()){
    assert.doesNotMatch(html, /noindex/);
    assert.doesNotMatch(html, /http-equiv="refresh"/i);
    assert.doesNotMatch(html, /location\.(replace|href)/);
    assert.doesNotMatch(html, /rel="canonical" href="[^"]*#/);
  }
  assert.match(p1, new RegExp(`<link rel="canonical" href="${SITE.SITE_BASE}m/z_m1.html">`));
});

test("名字出現在 title、h1、description,內容是伺服器端 HTML", () => {
  // 標題 = 姓名｜專業｜公司(省略「有限公司」省空間)｜分會:搜行業、搜公司都對得上
  assert.match(p1, new RegExp(`<title>王小明｜水電 工程｜小明&lt;水電&gt;｜(?:[^｜<]+・)?${SITE.ORG_NAME}</title>`));
  assert.match(p1, /<h1>王小明<\/h1>/);
  assert.match(p1, /<meta name="description" content="王小明｜小明&lt;水電&gt;有限公司負責人。專精水電 工程。BNI 雲林・雲榮鑽石分會 Z9・測試組夥伴。服務項目：冷氣安裝、配電、修繕。/);
  assert.match(p1, /<li>冷氣安裝<\/li><li>配電<\/li><li>修繕<\/li>/);
  assert.match(p1, /資料正在向本人確認中/);
  assert.match(p1, /<span class="badge">組長<\/span>/);
  assert.doesNotMatch(p1, /\u000B/);
});

test("頁面照片用 WebP 縮圖(有的話),og:image / JSON-LD 仍用原圖", () => {
  assert.match(p1, /<img class="photo" src="\.\.\/images\/z_m1\.jpg"/, "沒有縮圖時退回原圖");
  const withThumb = build(groups, { hasThumb: rel => rel === "t/z_m1-m.webp" }).files.get("z_m1.html");
  assert.match(withThumb, /<img class="photo" src="\.\.\/images\/t\/z_m1-m\.webp"/);
  assert.match(withThumb, new RegExp(`<meta property="og:image" content="${SITE.SITE_BASE}images/z_m1\\.jpg">`));

  const mediaGroups = [{ code: "Z9", name: "測試組", members: [{ id: "z_m9", name: "王測試", image: "z_m9.jpg", card: "c1.jpg", products: ["p1.jpg"] }] }];
  const noMediaThumb = build(mediaGroups, { hasThumb: () => false }).files.get("z_m9.html");
  assert.match(noMediaThumb, /<section class="card"><h2>名片<\/h2><img src="\.\.\/images\/c1\.jpg"/);
  assert.match(noMediaThumb, /<div class="products"><img src="\.\.\/images\/p1\.jpg"/);
  const hasMediaThumb = build(mediaGroups, { hasThumb: rel => rel === "t/c1-l.webp" || rel === "t/p1-m.webp" }).files.get("z_m9.html");
  assert.match(hasMediaThumb, /<section class="card"><h2>名片<\/h2><img src="\.\.\/images\/t\/c1-l\.webp"/);
  assert.match(hasMediaThumb, /<div class="products"><img src="\.\.\/images\/t\/p1-m\.webp"/);
});

const graph = html => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x => JSON.parse(x[1]));
  assert.equal(blocks.length, 1, "一頁一個 @graph");
  const nodes = blocks[0]["@graph"];
  const byType = t => nodes.find(n => n["@type"] === t);
  // 所有 {"@id": …} 參照都要指得到同一頁的節點(Google 只在同頁內合併)
  const ids = new Set(nodes.map(n => n["@id"]));
  const refs = JSON.stringify(nodes).match(/\{"@id":"[^"]+"\}/g) || [];
  for(const r of refs) assert.ok(ids.has(JSON.parse(r)["@id"]), "懸空的 @id 參照:" + r);
  return { nodes, byType };
};

test("JSON-LD:ProfilePage → Person,且不會被 </script> 截斷", () => {
  const g2 = graph(p2);
  const person2 = g2.byType("Person");
  assert.equal(person2.name, "李</script>四");
  assert.equal(person2.image, undefined, "內嵌 data: 照片不能當 schema image");
  const { byType } = graph(p1);
  const page = byType("ProfilePage"), ld1 = byType("Person");
  assert.equal(page["@id"], SITE.SITE_BASE + "m/z_m1.html");
  assert.equal(page.mainEntity["@id"], ld1["@id"]);
  assert.equal(page.dateModified, "2026-11-02");
  assert.equal(ld1.worksFor.name, "小明<水電>有限公司");
  assert.equal(ld1.worksFor.url, "https://example.com/?a=1&b=2");
  assert.equal(ld1.jobTitle, "負責人");
  assert.equal(ld1.hasOccupation.name, "水電 工程");
  assert.equal(ld1.image, SITE.SITE_BASE + "images/z_m1.jpg");
  assert.equal(byType("Organization").name, SITE.ORG_NAME);
  assert.equal(ld1.memberOf["@id"], byType("Organization")["@id"]);
  const crumbs = byType("BreadcrumbList").itemListElement;
  assert.deepEqual(crumbs.map(c => c.item), [SITE.SITE_BASE, SITE.SITE_BASE + "m/", SITE.SITE_BASE + "m/g/Z9.html", SITE.SITE_BASE + "m/z_m1.html"]);
  assert.match(p2, /<h1>李&lt;\/script&gt;四<\/h1>/);
});

test("內部連結:同組夥伴、小組頁、一覽頁互相連得到", () => {
  assert.match(p1, /href="z_m2\.html"/, "同組夥伴互連");
  assert.match(p2, /href="z_m1\.html"/);
  assert.match(p1, /href="g\/Z9\.html"/, "成員頁連到小組頁");
  const gp = files.get("g/Z9.html");
  assert.match(gp, /href="\.\.\/z_m1\.html"/);
  assert.match(gp, /href="\.\.\/z_m2\.html"/);
  assert.match(gp, new RegExp(`<link rel="canonical" href="${SITE.SITE_BASE}m/g/Z9.html">`));
  assert.match(gp, /<h1>Z9・測試組<\/h1>/);
  const { byType } = graph(gp);
  assert.deepEqual(byType("CollectionPage").mainEntity.itemListElement.map(x => x.url), [SITE.SITE_BASE + "m/z_m1.html", SITE.SITE_BASE + "m/z_m2.html"]);
  assert.match(files.get("index.html"), /href="g\/Z9\.html"/);
  const lineHref = [...p1.matchAll(/href="(https:\/\/line\.me\/R\/share\?text=[^"]+)"/g)][0];
  assert.ok(lineHref, "成員靜態頁要有 LINE 轉傳／請人引薦連結");
  const lineText = decodeURIComponent(lineHref[1]);
  assert.ok(lineText.includes("王小明") && lineText.includes("m/z_m1.html"), "LINE 轉傳文案需帶入成員姓名與個人頁網址");
  assert.match(p1, /<a class="btn" href="\.\.\/images\/z_m1\.jpg" download="王小明_水電 工程\.jpg">下載照片<\/a>/, "成員靜態頁照片下載檔名為姓名_專業別.jpg");
  assert.doesNotMatch(p2, /download="/, "內嵌 data: 圖片不輸出壞掉的下載連結");
});

test("關於段落用完整句子寫出公司、專業、服務、適合對象", () => {
  assert.match(p1, /<p class="about">王小明是小明&lt;水電&gt;有限公司負責人，專精水電 工程，提供冷氣安裝、配電、修繕服務，特別適合新成屋。/);
  assert.match(p1, /的組長，/);
});

test("小組頁網址用組 id(改代號不會斷),沒有 id 才用代號;同 slug 不互蓋", () => {
  const out = build([
    { id: "g7", code: "A1", name: "甲", members: [{ id: "a1", name: "甲一" }] },
    { code: "B2", name: "乙", members: [{ id: "b1", name: "乙一" }] },
    { id: "g7", code: "C", name: "丙", members: [{ id: "c1", name: "丙一" }] },
    { id: "g9", code: "D", name: "空組", members: [] },
  ]).files;
  assert.ok(out.has("g/g7.html") && out.has("g/B2.html") && out.has("g/g7-2.html"));
  assert.ok(!out.has("g/g9.html"), "沒有成員的組不產生頁面");
});

test("GA4:留空不輸出任何 script;填了只載入 analytics.js 並帶 ID,路徑依層級正確;不合法 ID 不輸出", () => {
  const on = build(groups, { seo: { AREA: "", GA4_ID: "G-TEST1234" } }).files;
  assert.match(on.get("z_m1.html"), /<script src="\.\.\/analytics\.js\?v=2" data-ga4="G-TEST1234" data-member="z_m1" defer><\/script>/);
  const gp = [...on.keys()].find(k => k.startsWith("g/"));
  assert.match(on.get(gp), /<script src="\.\.\/\.\.\/analytics\.js\?v=2" data-ga4="G-TEST1234" defer>/);
  for(const html of on.values()) assert.doesNotMatch(html.replace(/<script src="(\.\.\/)+analytics\.js[^>]*><\/script>/g, ""), /<script src=/);
  const bad = build(groups, { seo: { AREA: "", GA4_ID: 'G-1"><script>' } }).files;
  for(const html of bad.values()) assert.doesNotMatch(html, /analytics\.js|data-ga4/);
});

test("頁面輕量:不載入 data.js / app.js / 外部 CSS,內嵌 data: 圖片不輸出(唯一例外是 GA4 的 analytics.js)", () => {
  for(const html of files.values()){
    assert.doesNotMatch(html.replace(/<script src="(\.\.\/)+analytics\.js[^>]*><\/script>/g, ""), /<script src=/);
    assert.doesNotMatch(html, /rel="stylesheet"/);
    assert.doesNotMatch(html, /src="data:/);
  }
});

test("一覽頁連到每位成員", () => {
  const idx = files.get("index.html");
  assert.match(idx, /href="z_m1\.html"/);
  assert.match(idx, /href="z_m2\.html"/);
});

test("sitemap 列出首頁、一覽頁、小組頁與每位成員,lastmod 與照片正確", () => {
  assert.match(sitemap, new RegExp(`<loc>${SITE.SITE_BASE}m/g/Z9.html</loc><lastmod>2026-11-02</lastmod>`));
  assert.match(sitemap, /m\/z_m1\.html<\/loc><lastmod>2026-11-02<\/lastmod><image:image><image:loc>[^<]+images\/z_m1\.jpg<\/image:loc>/);
  assert.doesNotMatch(sitemap, /data:image/);
  assert.match(sitemap, /visitor\.html<\/loc>/);
  assert.match(sitemap, new RegExp(`<loc>${SITE.SITE_BASE}</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE.SITE_BASE}m/</loc>`));
  assert.match(sitemap, /m\/z_m1\.html<\/loc><lastmod>2026-11-02<\/lastmod>/);
  assert.match(sitemap, /m\/z_m2\.html<\/loc><\/url>/, "沒有日期、沒有照片就不寫");
});

test("site-config 的 AREA 填了才出現在標題、描述與分會資料(不替個別夥伴猜地址)", () => {
  const out = build(groups, { seo: { AREA: "雲林", ORG_ALIASES: ["BNI 測試分會"], FACEBOOK_URL: "https://www.facebook.com/profile.php?id=100076164792526" } }).files;
  const page = out.get("z_m1.html");
  assert.match(page, new RegExp(`<title>[^<]*｜BNI 雲林・${SITE.ORG_NAME}</title>`));
  assert.match(page, /<meta name="description" content="[^"]*雲林・/);
  assert.match(page, /<a href="https:\/\/www\.facebook\.com\/profile\.php\?id=100076164792526" target="_blank" rel="noopener noreferrer">Facebook 粉專<\/a>/);
  const org = graph(page).byType("Organization");
  assert.deepEqual(org.alternateName, ["BNI 測試分會"]);
  assert.equal(org.areaServed.name, "雲林");
  assert.deepEqual(org.sameAs, ["https://www.facebook.com/profile.php?id=100076164792526"]);
  assert.equal(graph(page).byType("Person").homeLocation, undefined);
  const plain = build(groups, { seo: { AREA: "", FACEBOOK_URL: "javascript:alert(1)" } }).files.get("z_m1.html");
  assert.doesNotMatch(plain, /雲林|Facebook 粉專|javascript:/);
  assert.equal(graph(plain).byType("Organization").sameAs, undefined);
});

/* 只用 schema.org 真的有、且掛在正確型別上的屬性(2026-12 對照 schemaorg-current-https.jsonld 驗過)。
   新增屬性時先到 https://validator.schema.org 確認,再加進這張表。 */
const SCHEMA_OK = {
  WebPage: ["url", "name", "description", "inLanguage", "isPartOf", "breadcrumb"],
  ProfilePage: ["url", "name", "description", "inLanguage", "isPartOf", "breadcrumb", "mainEntity", "primaryImageOfPage", "dateModified"],
  CollectionPage: ["url", "name", "description", "inLanguage", "isPartOf", "breadcrumb", "mainEntity", "dateModified"],
  Person: ["name", "url", "description", "memberOf", "image", "jobTitle", "hasOccupation", "worksFor", "knowsAbout"],
  Occupation: ["name", "skills"],
  Organization: ["name", "url", "alternateName", "areaServed", "sameAs", "logo", "image", "parentOrganization"],
  AdministrativeArea: ["name"],
  WebSite: ["url", "name", "alternateName", "inLanguage", "publisher"],
  BreadcrumbList: ["itemListElement"],
  ItemList: ["numberOfItems", "itemListElement"],
  ListItem: ["position", "name", "item", "url"],
  ImageObject: ["url"],
};
test("結構化資料只用 schema.org 合法的型別與屬性", () => {
  const walk = (n, where) => {
    if(Array.isArray(n)) return n.forEach(x => walk(x, where));
    if(!n || typeof n !== "object") return;
    if(n["@type"]){
      const ok = SCHEMA_OK[n["@type"]];
      assert.ok(ok, `${where}: 未驗證的型別 ${n["@type"]}`);
      for(const k of Object.keys(n)) if(!k.startsWith("@")) assert.ok(ok.includes(k), `${where}: ${n["@type"]} 不該有 ${k}`);
    }
    for(const v of Object.values(n)) walk(v, where);
  };
  const real = build(new Function(readFileSync(join(ROOT, "data.js"), "utf8") + ";return GROUPS;")(), { seo: { AREA: "某地", ORG_ALIASES: ["x"] } }).files;
  for(const [f, html] of [...files, ...real]) walk(graph(html).nodes, f);
  for(const f of ["index.html", "visitor.html"]) walk(graph(readFileSync(join(ROOT, f), "utf8")).nodes, f);
});

test("不合法的 id 拒絕產生", () => {
  assert.throws(() => build([{ code: "X", name: "x", members: [{ id: "../index", name: "壞" }] }]));
  assert.throws(() => build([{ code: "X", name: "x", members: [{ id: "index", name: "撞名" }] }]));
});

test("專題頁保留成員與專業的界線，跨組只看服務與專業，資料更動時能重算", () => {
  const roster = [
    { id: "ga", code: "A2", name: "蔬果", members: [{ id: "ga_1", name: "測試甲", title: "其他" }] },
    { id: "gb", code: "H", name: "營運", members: [
      { id: "gb_1", name: "測試乙", title: "顧問", want: ["食品"], targets: ["冷鏈"], have: ["食品"] },
      { id: "gb_2", name: "測試丙", title: "餐飲包材", services: ["醬料製作", "餐飲包材"], dataIssue: true },
      { id: "gb_3", name: "測試丁", title: "設備", services: ["點餐系統"] },
    ] },
    { id: "gc", code: "Z", name: "測試組", members: [], recruiting: [" 外送 & 物流 ", "外送 & 物流", "", "</script>"] },
  ];
  const result = build(roster);
  const food = result.files.get("food.html");
  const entries = graph(food).byType("CollectionPage").mainEntity;
  assert.equal(entries.numberOfItems, 3);
  assert.deepEqual(entries.itemListElement.map(x => x.name), ["測試甲", "測試丙", "測試丁"]);
  assert.doesNotMatch(food, /gb_1\.html/);
  assert.match(food, /資料待本人確認/);
  assert.equal((food.match(/href="gb_2\.html"/g) || []).length, 1);
  const recruit = result.files.get("recruiting.html");
  assert.equal(graph(recruit).byType("CollectionPage").mainEntity.numberOfItems, 2);
  assert.match(recruit, /外送 &amp; 物流/);
  assert.match(recruit, /&lt;\/script&gt;/);
  assert.ok(result.files.has("g/gc.html"), "只招募的組也可以參訪");
  assert.doesNotMatch(result.sections["index.html"].home, /<p><\/p>/);
  assert.doesNotMatch(result.files.get("index.html"), /<ul class="people"><\/ul>/);
  assert.match(result.sections["index.html"].home, /外送 &amp; 物流/);
  roster[0].code = "D";
  roster[1].members.length = 1;
  roster[2].recruiting = [" ", ""];
  const next = build(roster);
  assert.doesNotMatch(next.files.get("food.html"), /href="g[ab]_\d\.html"/);
  assert.doesNotMatch(next.files.get("recruiting.html"), /外送|href="#group-gc"/);
  assert.ok(!next.files.has("g/gc.html"));
});

test("食品專題區分食材、包材、監控和門市服務，不把檢驗或軟體供應商當成食材商", () => {
  const members = [
    ["食品包材"], ["食品包裝"], ["食品檢驗"], ["軟體服務", "食品業 ERP"],
    ["營養輔助食品批發"], ["食品加工"], ["資訊服務", "餐飲業 POS 系統"],
    ["食品冷鏈監控"], ["食品業者顧問"], ["廣告印刷", "商品標籤彩色貼紙"],
  ].map(([title, svc], i) => ({ id: "z_" + i, name: "測試" + i, title, services: svc ? [svc] : [] }));
  const html = build([{ id:"z", code:"C", name:"其他", members }]).files.get("food.html");
  const buckets = Object.fromEntries([...html.matchAll(/<section id="([^"]+)" class="suppliers">([\s\S]*?)<\/section>/g)]
    .map(([,id,body]) => [id, [...body.matchAll(/href="z_(\d+)\.html"/g)].map(m => Number(m[1]))]));
  assert.deepEqual(buckets, { packaging:[0,1,9], logistics:[7], store:[6], ingredients:[4,5] });
  assert.match(html, /商品標籤彩色貼紙/);
  assert.match(html, /冷鏈監控與倉儲規劃/);
});

test("專題名稱不會蓋掉夥伴頁，首頁區塊標記錯誤時中止同步", () => {
  for(const id of ["food","Bni-yunlin","recruiting","Index"]){
    assert.throws(() => build([{ members: [{ id }] }]), /保留名稱/);
  }
  assert.throws(() => build([{ members: [{ id:"n1" }, { id:"N1" }] }]), /重複/);
  const page = "<!-- directory:home --><!-- /directory:home -->";
  assert.throws(() => stampSections("", { home:"新" }), /缺失/);
  assert.throws(() => stampSections(page + page, { home:"新" }), /重複/);
  assert.ok(stampSections(page, { home:"$& $1" }).includes("$& $1"));
});

test("名錄與網站地圖逐頁對應，所有專題、成員與小組都能從真正的網址找到", () => {
  const G = new Function(readFileSync(join(ROOT, "data.js"), "utf8") + ";return GROUPS;")();
  const out = build(G);
  const urls = [...out.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(urls.length, out.files.size + 2);
  const home = out.sections["index.html"].home;
  const visitor = out.sections["visitor.html"].groups;
  const food = out.files.get("food.html");
  const seatHtml = out.files.get("recruiting.html");
  const visitorHTML = readFileSync(join(ROOT,"visitor.html"), "utf8");
  for(const key of ['name="description"', 'property="og:description"']){
    assert.ok(visitorHTML.split("<meta " + key)[1].split(">")[0].includes("瀏覽 " + out.count + " 筆夥伴介紹"));
  }
  for(const id of ["hero-total", "stat-members"]) assert.ok(visitorHTML.includes(`<b id="${id}">${out.count}</b>`));
  const expected = G.flatMap(g => seats(g).map(s => [g.id, s]));
  const actual = [...seatHtml.matchAll(/<a href="\.\.\/visitor\.html\?([^"]+)#cta">/g)].map(m => {
    const p = new URLSearchParams(m[1].replaceAll("&amp;", "&"));
    assert.ok(!p.has("q"));
    return [p.get("g"),p.get("seat")];
  });
  assert.deepEqual(actual, expected);
  for(const [file, html] of out.files){
    const url = SITE.SITE_BASE + "m/" + (file === "index.html" ? "" : file);
    assert.ok(urls.includes(url), file);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), file);
    assert.equal((html.match(/<h1[ >]/g)||[]).length, 1, file);
    assert.match(html, /<title>[^<]*BNI [^<]*雲林[^<]*<\/title>/);
    assert.match(html, /BNI 雲榮鑽石分會/);
    assert.match(html, /投嘉雲彰區域/);
    assert.ok(!html.includes('noindex'));
    const {byType} = graph(html);
    assert.equal((byType("CollectionPage") || byType("ProfilePage")).url, url);
    if(byType("ProfilePage")) assert.ok(html.includes(`data-member="${file.slice(0,-5)}"`));
    else assert.ok(!html.includes("data-member="));
  }
  for(const g of G){
    if(!g.members.length && !seats(g).length) continue;
    for(const html of [home, visitor]) assert.ok(html.includes(`href="m/g/${g.id}.html"`));
    for(const m of g.members){
      assert.ok(home.includes(`href="m/${m.id}.html"`));
      if(SITE.FOOD_GROUP_CODES.includes(g.code)) assert.ok(food.includes(`href="${m.id}.html"`));
    }
  }
});

test("repo 內的 m/ 與 sitemap.xml 跟 data.js 同步(有人改了資料沒重跑會擋下)", () => {
  const G = new Function(readFileSync(join(ROOT, "data.js"), "utf8") + ";return GROUPS;")();
  const out = build(G);
  for(const [f, html] of out.files) assert.equal(readFileSync(join(ROOT, "m", f), "utf8").replaceAll("\r\n","\n"), html, `m/${f} 過期`);
  const onDisk = [...readdirSync(join(ROOT, "m")), ...readdirSync(join(ROOT, "m", "g")).map(f => "g/" + f)].filter(f => f.endsWith(".html"));
  assert.deepEqual(onDisk.sort(), [...out.files.keys()].sort(), "m/ 裡有多餘或缺少的頁面");
  assert.equal(readFileSync(join(ROOT, "sitemap.xml"), "utf8").replaceAll("\r\n","\n"), out.sitemap);
  for(const [file, slots] of Object.entries(out.sections)){
    const raw = readFileSync(join(ROOT,file), "utf8").replaceAll("\r\n","\n");
    assert.equal(stampSections(raw, slots), raw, file + " 內的靜態區塊過期");
  }
});

console.log(`\n${n} 項全部通過`);
