#!/usr/bin/env node
/* 產生每位成員的獨立介紹頁(m/<id>.html)與 sitemap.xml。
   目的:讓 Google 搜尋「成員姓名」就找得到。名錄首頁是 JS 單頁程式(內容由 app.js 依 data.js
   在瀏覽器裡畫出來,成員內頁是 #/member/<id> 這種 hash 網址,Google 會當成同一頁),
   所以每位成員另外產生一頁「不用 JS 就看得到內容」的靜態頁:
   - 姓名、專業、公司職稱、組別、標語、服務項目、適合引薦、我有/我要、網站、照片都直接寫在 HTML 裡;
   - canonical 指向自己、可被索引,附 JSON-LD(Person)與 og/twitter 標籤(LINE/FB 分享預覽照舊);
   - 頁內有按鈕回名錄成員內頁(index.html#/member/<id>)看完整介紹與分享,並列出同組其他成員的連結,
     讓爬蟲能一頁接一頁走完全部成員;
   - 頁面只有一段內嵌 CSS、不載任何 JS,手機開起來幾乎瞬間完成。
   sitemap.xml(repo 根目錄)列出首頁、visitor.html 與每一頁 m/,方便提交到 Google Search Console。

   用法:在 repo 根目錄執行  node tools/build-member-pages.mjs
   GitHub Action(sync.yml)每次發布後會自動重跑;舊成員的頁面會自動清掉。 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import SITE from "../site-config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_BASE = SITE.SITE_BASE;
const OUT_DIR = join(ROOT, "m");

const src = readFileSync(join(ROOT, "data.js"), "utf8");
const GROUPS = new Function(src + ";return GROUPS;")();

const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* id 直接拿來當檔名,所以只收安全字元:"../index" 這種值會讓 join() 跳出 m/,
   把產生出來的頁面寫進 repo 其他地方(例如蓋掉首頁)。Worker 已擋在入口,這裡再擋一次,
   涵蓋直接改 repo 的情況。 */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const list = v => (Array.isArray(v) ? v : (v ? [v] : [])).map(x => String(x ?? "").trim()).filter(Boolean);
const hasPhoto = m => !!(m.image && !/^data:/.test(m.image));
const pageUrl = m => SITE_BASE + "m/" + encodeURIComponent(m.id) + ".html";

function ogImage(m){
  // 內嵌 data: 圖片無法當 og:image,退回站台預設圖
  if(hasPhoto(m)) return SITE_BASE + "images/" + encodeURIComponent(m.image);
  return SITE_BASE + "og-image.png";
}

// 只收 http/https 網址,javascript: 之類的一律不出連結
function safeUrl(u){
  try{ const x = new URL(String(u || "").trim()); return /^https?:$/.test(x.protocol) ? x.href : ""; }
  catch{ return ""; }
}

// 顏色與字體取自 styles.css 的 :root(紅色主色)
const CSS = `:root{--red:#C8102E;--red-dark:#A50D26;--red-50:#FDF3F5;--ink:#1B1C22;--muted:#6E727E;--border:#EAEBEF;--bg:#fff;--soft:#F8F8F9}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",Helvetica,Arial,sans-serif;background:var(--soft);color:var(--ink);line-height:1.6;overflow-wrap:anywhere}
a{color:var(--red-dark)}header{background:var(--red);padding:12px 16px}header a{color:#fff;text-decoration:none;font-weight:700}
main{max-width:720px;margin:0 auto;padding:16px}.card{background:var(--bg);border:1px solid var(--border);border-radius:20px;padding:20px;box-shadow:0 6px 20px -6px rgba(27,28,34,.12)}
.top{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.ph{width:144px;height:auto;aspect-ratio:4/5;object-fit:cover;border-radius:14px;background:#EEF0F3;flex:none}
h1{margin:0;font-size:1.75rem;line-height:1.25}.job{margin:4px 0 0;font-weight:700;color:var(--red-dark)}.co,.grp{margin:2px 0 0;color:var(--muted)}
.tag{margin:16px 0 0;padding:10px 14px;background:var(--red-50);border-radius:10px;font-weight:600}
h2{font-size:1rem;margin:20px 0 6px;color:var(--red-dark)}ul{margin:0;padding-left:1.2em}
.cta{display:block;margin:24px 0 0;padding:14px 16px;background:var(--red);color:#fff;text-align:center;border-radius:14px;font-weight:700;text-decoration:none}.cta:hover{background:var(--red-dark)}
nav{margin-top:20px}nav ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}nav li a{display:inline-block;padding:6px 12px;border:1px solid var(--border);border-radius:999px;background:var(--bg);text-decoration:none;color:var(--ink)}
footer{text-align:center;padding:8px 16px 32px}`;

function section(label, items){
  if(!items.length) return "";
  return `<h2>${esc(label)}</h2><ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>\n`;
}

function pageHTML(m, g){
  const services = list(m.services), targets = list(m.targets), have = list(m.have), want = list(m.want);
  const tagline = list(m.tagline).join(" ");
  const company = String(m.company || "").trim(), position = String(m.companyPosition || "").trim();
  const job = String(m.title || "").trim();
  const groupLabel = [g.code, g.name].filter(Boolean).join(" ");
  const title = [m.name, company || job, SITE.ORG_NAME].filter(Boolean).join("｜");
  const ogTitle = job ? `${m.name}｜${job}` : String(m.name);

  // 描述:姓名・公司職稱・專業(分會 組別);服務項目;適合引薦
  const head = [m.name, company && (company + position), job].filter(Boolean).join("・");
  const descParts = [head + `(${SITE.ORG_NAME}${groupLabel ? " " + groupLabel : ""})`];
  if(services.length) descParts.push("服務項目：" + services.join("、"));
  if(targets.length) descParts.push("適合引薦：" + targets.join("、"));
  const desc = descParts.join("；").slice(0, 160);

  const url = pageUrl(m);
  const target = "../index.html#/member/" + encodeURIComponent(m.id);
  const web = safeUrl(m.website);

  const ld = { "@context": "https://schema.org", "@type": "Person", name: m.name, url,
    memberOf: { "@type": "Organization", name: SITE.ORG_NAME } };
  if(job) ld.jobTitle = job;
  if(company) ld.worksFor = { "@type": "Organization", name: company };
  if(hasPhoto(m)) ld.image = ogImage(m);
  if(web) ld.sameAs = [web];
  if(services.length) ld.knowsAbout = services;
  // "<" 轉成 <,資料裡就算有 "</script>" 也跳不出這段 script
  const ldJson = JSON.stringify(ld).replace(/</g, "\\u003c");

  const others = g.members.filter(o => o !== m && o.id && ID_RE.test(String(o.id)));
  const photo = hasPhoto(m)
    ? `<img class="ph" src="../images/${esc(encodeURIComponent(m.image))}" alt="${esc(m.name)} 的照片" width="144" height="180" decoding="async">`
    : "";

  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="${esc(SITE.ORG_NAME)}">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(ogImage(m))}">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<script type="application/ld+json">${ldJson}</script>
<style>${CSS}</style>
</head>
<body>
<header><a href="../index.html">${esc(SITE.ORG_NAME)} 會員名錄</a></header>
<main>
<article class="card">
<div class="top">${photo}<div>
<h1>${esc(m.name)}</h1>
${job ? `<p class="job">${esc(job)}</p>` : ""}
${company ? `<p class="co">${esc(company)}${position ? "・" + esc(position) : ""}</p>` : ""}
${groupLabel ? `<p class="grp">${esc(SITE.ORG_NAME)}・${esc(groupLabel)}</p>` : ""}
</div></div>
${tagline ? `<p class="tag">${esc(tagline)}</p>` : ""}
${section("服務項目", services)}${section("適合引薦", targets)}${section("我有", have)}${section("我要", want)}${web ? `<h2>網站</h2><p><a href="${esc(web)}" rel="nofollow noopener" target="_blank">${esc(web)}</a></p>\n` : ""}<a class="cta" href="${esc(target)}">在名錄中查看完整介紹・分享</a>
</article>
${others.length ? `<nav aria-label="同組成員"><h2>${esc(groupLabel || "同組")} 的其他成員</h2><ul>${others.map(o =>
  `<li><a href="${esc(encodeURIComponent(o.id))}.html">${esc(o.name)}${o.title ? "｜" + esc(o.title) : ""}</a></li>`).join("")}</ul></nav>` : ""}
</main>
<footer><a href="../index.html">← 回 ${esc(SITE.ORG_NAME)} 會員名錄首頁</a></footer>
</body>
</html>
`;
}

mkdirSync(OUT_DIR, { recursive: true });

const wanted = new Set();
const sitemapPages = [];
let count = 0;
for(const g of GROUPS){
  for(const m of g.members){
    if(!m.id){ console.warn("略過沒有 id 的成員:", m.name); continue; }
    if(!ID_RE.test(String(m.id))){
      throw new Error(`成員 id 含不合法字元,拒絕產生分享頁:${JSON.stringify(m.id)}(${m.name})`);
    }
    const file = m.id + ".html";
    wanted.add(file);
    writeFileSync(join(OUT_DIR, file), pageHTML(m, g));
    sitemapPages.push({ loc: pageUrl(m), lastmod: m.updatedAt });
    count++;
  }
}

// 清掉已不存在的成員頁,避免刪人之後留下殭屍連結
let removed = 0;
for(const f of readdirSync(OUT_DIR)){
  if(f.endsWith(".html") && !wanted.has(f)){ unlinkSync(join(OUT_DIR, f)); removed++; }
}

/* sitemap.xml:只列公開、想被搜尋到的頁面(admin/groups/spotlight 是 noindex,不列)。
   lastmod 取成員的 updatedAt,不是合法日期就省略(寫錯日期比不寫更糟)。 */
function isoDate(v){
  if(!v) return "";
  const d = new Date(v);
  return isNaN(d) ? "" : d.toISOString().slice(0, 10);
}
const urls = [{ loc: SITE_BASE }, { loc: SITE_BASE + "visitor.html" }, ...sitemapPages];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => {
  const lm = isoDate(u.lastmod);
  return `  <url><loc>${esc(u.loc)}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}</url>`;
}).join("\n")}
</urlset>
`;
writeFileSync(join(ROOT, "sitemap.xml"), sitemap);

console.log(`已產生 ${count} 頁成員介紹頁(m/),清除 ${removed} 頁失效頁;sitemap.xml 共 ${urls.length} 個網址。`);
