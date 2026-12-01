/* 成員公開介紹頁(m/)與 sitemap.xml 的產生器測試:
   這些頁面存在的唯一理由是「讓 Google 用名字搜得到夥伴」,所以鎖住會讓它失效的回歸:
   noindex、canonical 指向 # 網址、自動跳轉、名字沒出現在 title/h1、JSON-LD 壞掉、sitemap 漏人。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../tools/build-member-pages.mjs";
import SITE from "../site-config.js";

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

test("每位成員一頁 + 一覽頁", () => {
  assert.equal(count, 2);
  assert.deepEqual([...files.keys()].sort(), ["index.html", "z_m1.html", "z_m2.html"]);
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
  assert.match(p1, /<title>王小明｜小明&lt;水電&gt;有限公司｜/);
  assert.match(p1, /<h1>王小明<\/h1>/);
  assert.match(p1, /<meta name="description" content="王小明（/);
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
});

test("JSON-LD 是合法的 schema.org Person,且不會被 </script> 截斷", () => {
  const blocks = [...p2.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x => JSON.parse(x[1]));
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0]["@type"], "Person");
  assert.equal(blocks[0].name, "李</script>四");
  assert.equal(blocks[0].image, undefined, "內嵌 data: 照片不能當 schema image");
  const ld1 = JSON.parse(p1.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld1.worksFor.name, "小明<水電>有限公司");
  assert.equal(ld1.worksFor.url, "https://example.com/?a=1&b=2");
  assert.equal(ld1.jobTitle, "負責人");
  assert.equal(ld1.image, SITE.SITE_BASE + "images/z_m1.jpg");
  assert.equal(ld1.memberOf.name, SITE.ORG_NAME);
  assert.match(p2, /<h1>李&lt;\/script&gt;四<\/h1>/);
});

test("頁面輕量:不載入 data.js / app.js / 外部 CSS,內嵌 data: 圖片不輸出", () => {
  for(const html of files.values()){
    assert.doesNotMatch(html, /<script src=/);
    assert.doesNotMatch(html, /rel="stylesheet"/);
    assert.doesNotMatch(html, /src="data:/);
  }
});

test("一覽頁連到每位成員", () => {
  const idx = files.get("index.html");
  assert.match(idx, /href="z_m1\.html"/);
  assert.match(idx, /href="z_m2\.html"/);
});

test("sitemap 列出首頁、一覽頁與每位成員,lastmod 正確", () => {
  assert.match(sitemap, new RegExp(`<loc>${SITE.SITE_BASE}</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE.SITE_BASE}m/</loc>`));
  assert.match(sitemap, /m\/z_m1\.html<\/loc><lastmod>2026-11-02<\/lastmod>/);
  assert.match(sitemap, /m\/z_m2\.html<\/loc><\/url>/);
});

test("不合法的 id 拒絕產生", () => {
  assert.throws(() => build([{ code: "X", name: "x", members: [{ id: "../index", name: "壞" }] }]));
  assert.throws(() => build([{ code: "X", name: "x", members: [{ id: "index", name: "撞名" }] }]));
});

test("repo 內的 m/ 與 sitemap.xml 跟 data.js 同步(有人改了資料沒重跑會擋下)", () => {
  const G = new Function(readFileSync(join(ROOT, "data.js"), "utf8") + ";return GROUPS;")();
  const out = build(G);
  for(const [f, html] of out.files) assert.equal(readFileSync(join(ROOT, "m", f), "utf8"), html, `m/${f} 過期`);
  assert.equal(readFileSync(join(ROOT, "sitemap.xml"), "utf8"), out.sitemap);
});

console.log(`\n${n} 項全部通過`);
