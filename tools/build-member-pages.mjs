#!/usr/bin/env node
/* 產生每位成員的公開介紹頁(m/<id>.html)、成員一覽(m/index.html)與 sitemap.xml。

   ── 為什麼要有這些「靜態頁」──────────────────────────────────────────
   名錄首頁是 index.html#/member/<id>:成員資料由 JS 從 data.js 畫出來,網址又用 # 區分。
   Google 把 # 後面的部分視為「同一頁」,所以 90 位夥伴在搜尋引擎眼中只有一個網址、
   沒有任何一位的名字是那個網址本身的內容 → 搜名字永遠找不到。
   以前的 m/ 頁又加了 noindex、canonical 指向 # 網址、一打開就跳走,等於明確叫 Google 別收。

   現在每位夥伴有一個「真的網址 + 伺服器直接給的完整 HTML」:
     • 姓名寫在 <title>、<h1>、description、JSON-LD(schema.org Person)裡
     • canonical 指向自己、可被索引,不自動跳轉(跳轉會讓 Google 把這頁當成首頁的別名)
     • 單一 HTML、CSS 內嵌,不載入 data.js / app.js → 打開只需一個請求 + 一張照片
     • 頁面下方連回名錄完整版(分享工具、QR、存通訊錄都還在那裡)
   m/index.html 列出全部夥伴並互相連結,sitemap.xml 給 Search Console 提交用。

   公開的欄位與名錄成員頁完全相同(名錄本來就是公開網站),只是讓搜尋引擎讀得到。

   用法:在 repo 根目錄執行  node tools/build-member-pages.mjs
   同步網站資料的 workflow 每次發布都會自動跑;舊成員的頁面會自動清掉。 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import SITE from "../site-config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_BASE = SITE.SITE_BASE;
const ORG = SITE.ORG_NAME;
const OUT_DIR = join(ROOT, "m");

/* data.js 裡偶爾有從投影片貼過來的 \u000B(垂直定位字元),當換行看;其他控制字元在 HTML/XML 都不合法,一律拿掉 */
const clean = s => String(s ?? "").replace(/\u000B/g, "\n").replace(/[\u0000-\u0008\u000C\u000E-\u001F\u007F]/g, "").trim();
const esc = s => clean(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const list = a => (Array.isArray(a) ? a : []).flatMap(x => clean(x).split("\n")).map(x => x.trim()).filter(Boolean);
const oneLine = s => clean(s).replace(/\s*\n\s*/g, " ");
/* JSON-LD 放在 <script> 裡,"</" 會提早結束 script,轉成 < */
const jsonLd = o => JSON.stringify(o).replace(/</g, "\\u003c");

const isRemoteImage = img => img && !/^data:/.test(img);
/* 頁面上的照片用 tools/build-thumbs.mjs 產生的 480px WebP 縮圖(平均約 15KB),原圖動輒 70~250KB。
   這頁是 Google 搜尋進來的人第一眼看到的,越輕越好。縮圖不存在時(例如還沒同步)退回原圖;
   og:image / JSON-LD 仍用原圖,讓 LINE、Google 拿到清楚的大圖。 */
const defaultHasThumb = rel => existsSync(join(ROOT, "images", rel));
const thumbRel = img => "t/" + img.replace(/\.[^.]+$/, "") + "-m.webp";
const photoPath = (img, hasThumb) => /\.(jpe?g|png|webp)$/i.test(img) && hasThumb(thumbRel(img))
  ? "t/" + encodeURIComponent(img.replace(/\.[^.]+$/, "") + "-m.webp")
  : encodeURIComponent(img);
const imageUrl = img => SITE_BASE + "images/" + encodeURIComponent(img);
const memberUrl = m => SITE_BASE + "m/" + encodeURIComponent(m.id) + ".html";
const hasWebsite = m => /^https?:\/\//.test(clean(m.website));

/* 頁面共用的極簡樣式(內嵌,不另外請求 styles.css)。色票同 styles.css。 */
const CSS = `
:root{--red:#C8102E;--red-dark:#A50D26;--red-50:#FDF3F5;--ink:#1B1C22;--muted:#6E727E;--border:#EAEBEF;--bg-soft:#F8F8F9}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;line-height:1.65;-webkit-text-size-adjust:100%}
a{color:var(--red-dark)}
.top{border-bottom:3px solid var(--red);padding:12px 16px}
.top a{color:var(--ink);text-decoration:none;font-weight:800;letter-spacing:.02em}
.top small{display:block;color:var(--muted);font-weight:600;font-size:11px;letter-spacing:.12em}
main{max-width:760px;margin:0 auto;padding:20px 16px 48px}
.crumb{font-size:13px;color:var(--muted);margin-bottom:14px}
.crumb a{color:var(--muted)}
.hero{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}
.photo{width:180px;max-width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:16px;background:var(--bg-soft);border:1px solid var(--border)}
.hero-text{flex:1;min-width:220px}
.badge{display:inline-block;font-size:12px;font-weight:700;color:var(--red-dark);background:var(--red-50);border-radius:999px;padding:3px 10px;margin:0 6px 6px 0}
h1{font-size:32px;line-height:1.25;margin:4px 0 4px}
.title{font-size:18px;font-weight:700;color:var(--red-dark)}
.company{color:var(--muted);margin-top:4px}
.tagline{margin-top:12px;padding-left:12px;border-left:3px solid var(--red);white-space:pre-line;font-weight:600}
.notice{margin-top:16px;padding:10px 14px;border-radius:10px;background:#FFF8EB;border:1px solid #F0D9A8;color:#8A6116;font-size:14px}
section{margin-top:22px}
h2{font-size:15px;margin:0 0 6px;color:var(--ink);border-bottom:1px solid var(--border);padding-bottom:6px}
ul{margin:0;padding-left:20px}
.cta{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}
.btn{display:inline-block;text-decoration:none;font-weight:700;border-radius:999px;padding:10px 18px;border:2px solid var(--red);color:var(--red-dark)}
.btn.primary{background:var(--red);color:#fff}
.products{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.products img,.card img{width:100%;border-radius:10px;border:1px solid var(--border)}
.card img{max-width:420px}
.group{margin-top:26px}
.people{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.people a{display:block;padding:10px 12px;border:1px solid var(--border);border-radius:12px;text-decoration:none;color:var(--ink)}
.people b{display:block}
.people span{font-size:13px;color:var(--muted)}
footer{border-top:1px solid var(--border);color:var(--muted);font-size:13px;text-align:center;padding:18px 16px}
@media (max-width:520px){h1{font-size:26px}.photo{width:100%;max-width:260px}}
`.trim().replace(/\n/g, "");

function head({ title, desc, url, image, ogType, extra = "" }){
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(ORG)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<style>${CSS}</style>
${extra}</head>`;
}

const topBar = `<header class="top"><a href="../index.html">${esc(ORG)}<small>MEMBER DIRECTORY</small></a></header>`;
const foot = `<footer>${esc(ORG)}會員名錄 · <a href="../index.html">回名錄首頁</a> · <a href="./">全部夥伴</a> · <a href="../visitor.html">來賓參訪報名</a></footer>`;

function section(label, items){
  if(!items.length) return "";
  return `<section><h2>${esc(label)}</h2><ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>`;
}

function describe(m){
  const parts = [];
  const company = oneLine(m.company);
  const who = [oneLine(m.title), company, oneLine(m.companyPosition)].filter(Boolean).join("・");
  parts.push(`${oneLine(m.name)}${who ? "（" + who + "）" : ""}，${ORG}會員。`);
  const services = list(m.services), targets = list(m.targets);
  if(services.length) parts.push("服務項目：" + services.join("、") + "。");
  if(targets.length) parts.push("適合引薦：" + targets.join("、") + "。");
  return parts.join("").slice(0, 160);
}

function memberPage(m, g, isLeader, hasThumb){
  const name = oneLine(m.name);
  const company = oneLine(m.company);
  const title = [name, company || oneLine(m.title), ORG].filter(Boolean).join("｜");
  const desc = describe(m);
  const url = memberUrl(m);
  const img = isRemoteImage(m.image) ? imageUrl(m.image) : SITE_BASE + "og-image.png";
  const appLink = "../index.html#/member/" + encodeURIComponent(m.id);
  const groupLabel = `${clean(g.code)}・${clean(g.name)}`;

  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    "name": name,
    "url": url,
    "description": desc,
    "memberOf": { "@type": "Organization", "name": ORG, "url": SITE_BASE },
  };
  if(isRemoteImage(m.image)) person.image = img;
  if(oneLine(m.companyPosition)) person.jobTitle = oneLine(m.companyPosition);
  else if(oneLine(m.title)) person.jobTitle = oneLine(m.title);
  if(company){
    person.worksFor = { "@type": "Organization", "name": company };
    if(hasWebsite(m)) person.worksFor.url = clean(m.website);
  }
  const knows = list(m.services);
  if(knows.length) person.knowsAbout = knows;
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": ORG + "會員名錄", "item": SITE_BASE },
      { "@type": "ListItem", "position": 2, "name": "全部夥伴", "item": SITE_BASE + "m/" },
      { "@type": "ListItem", "position": 3, "name": name, "item": url },
    ],
  };
  const ld = `<script type="application/ld+json">${jsonLd(person)}</script>\n<script type="application/ld+json">${jsonLd(crumbs)}</script>\n`;

  const photo = isRemoteImage(m.image)
    ? `<img class="photo" src="../images/${photoPath(m.image, hasThumb)}" alt="${esc(name)} 的照片" width="180" height="225">`
    : "";
  const tagline = list(m.tagline);
  /* 公司名與職稱已在標題區,這裡只在有官網時補一個連結,避免同一行字出現兩次 */
  const companyBlock = hasWebsite(m) ? `<section><h2>公司網站</h2><p style="margin:0"><a href="${esc(m.website)}" rel="noopener nofollow" target="_blank">${esc(company) || "公司網站"} ↗</a></p></section>` : "";
  const card = isRemoteImage(m.card) ? `<section class="card"><h2>名片</h2><img src="../images/${encodeURIComponent(m.card)}" alt="${esc(name)} 的名片" loading="lazy"></section>` : "";
  const products = (m.products || []).filter(isRemoteImage);
  const productBlock = products.length ? `<section><h2>商品／服務照片</h2><div class="products">${products.map((p, i) => `<img src="../images/${encodeURIComponent(p)}" alt="${esc(name)} 的商品照片 ${i + 1}" loading="lazy">`).join("")}</div></section>` : "";

  return `${head({ title, desc, url, image: img, ogType: "profile", extra: ld })}
<body>
${topBar}
<main>
<nav class="crumb" aria-label="路徑"><a href="../index.html">名錄首頁</a> › <a href="./#${esc(clean(g.code))}">${esc(groupLabel)}</a> › ${esc(name)}</nav>
<article>
<div class="hero">
${photo}
<div class="hero-text">
<span class="badge">${esc(groupLabel)}</span>${isLeader ? `<span class="badge">組長</span>` : ""}${clean(m.number) ? `<span class="badge">編號 ${esc(m.number)}</span>` : ""}
<h1>${esc(name)}</h1>
${clean(m.title) ? `<div class="title">${esc(oneLine(m.title))}</div>` : ""}
${company ? `<div class="company">${esc(company)}${oneLine(m.companyPosition) ? "・" + esc(oneLine(m.companyPosition)) : ""}</div>` : ""}
${tagline.length ? `<div class="tagline">${esc(tagline.join("\n"))}</div>` : ""}
</div>
</div>
${m.dataIssue ? `<div class="notice">這位夥伴的資料正在向本人確認中，以下內容可能有誤或尚未補齊。</div>` : ""}
${section("服務項目", list(m.services))}
${section("適合引薦對象", list(m.targets))}
${section("我有…", list(m.have))}
${section("我要…", list(m.want))}
${companyBlock}
${clean(m.business_items) ? `<section><h2>主要營業項目</h2><p style="margin:0;white-space:pre-line">${esc(m.business_items)}</p></section>` : ""}
${card}
${productBlock}
<div class="cta">
<a class="btn primary" href="${esc(appLink)}">在名錄中查看・分享／QR／存通訊錄</a>
<a class="btn" href="../visitor.html?m=${encodeURIComponent(m.id)}">想認識${esc(name)}？報名參訪</a>
</div>
</article>
</main>
${foot}
</body>
</html>
`;
}

function indexPage(groups){
  const url = SITE_BASE + "m/";
  const total = groups.reduce((n, g) => n + g.members.length, 0);
  const title = `全部夥伴一覽｜${ORG}會員名錄`;
  const desc = `${ORG}全部 ${total} 位會員夥伴的姓名、公司與專業項目一覽。`;
  const body = groups.map(g => `<section class="group" id="${esc(clean(g.code))}"><h2>${esc(clean(g.code))}・${esc(clean(g.name))}</h2><ul class="people">${
    g.members.map(m => `<li><a href="${encodeURIComponent(m.id)}.html"><b>${esc(oneLine(m.name))}</b><span>${esc([oneLine(m.company), oneLine(m.title)].filter(Boolean).join("・"))}</span></a></li>`).join("")
  }</ul></section>`).join("\n");
  return `${head({ title, desc, url, image: SITE_BASE + "og-image.png", ogType: "website" })}
<body>
${topBar}
<main>
<nav class="crumb" aria-label="路徑"><a href="../index.html">名錄首頁</a> › 全部夥伴</nav>
<h1>全部夥伴一覽</h1>
<p style="color:var(--muted);margin:0">${esc(ORG)}共 ${total} 位夥伴，依產業小組排列。</p>
${body}
</main>
${foot}
</body>
</html>
`;
}

function sitemap(members){
  const day = s => { const d = new Date(clean(s)); return isNaN(d) ? "" : d.toISOString().slice(0, 10); };
  const xmlEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const rows = [
    { loc: SITE_BASE },
    { loc: SITE_BASE + "m/" },
    ...members.map(m => ({ loc: memberUrl(m), lastmod: day(m.updatedAt) })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.map(r => `  <url><loc>${xmlEsc(r.loc)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
}

/* id 直接拿來當檔名,所以只收安全字元:"../index" 這種值會讓 join() 跳出 m/,
   把產生出來的頁面寫進 repo 其他地方(例如蓋掉首頁)。Worker 已擋在入口,這裡再擋一次,
   涵蓋直接改 repo 的情況。"index" 也保留給成員一覽頁。 */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function build(GROUPS, { hasThumb = defaultHasThumb } = {}){
  const files = new Map();
  const groups = [];
  const all = [];
  for(const g of GROUPS){
    const leaderName = clean(g.leader);
    const leader = (g.members || []).find(m => clean(m.name) === leaderName) || null;
    const members = [];
    for(const m of g.members || []){
      if(!m.id){ console.warn("略過沒有 id 的成員:", m.name); continue; }
      if(!ID_RE.test(String(m.id)) || m.id === "index"){
        throw new Error(`成員 id 含不合法字元,拒絕產生分享頁:${JSON.stringify(m.id)}(${m.name})`);
      }
      files.set(m.id + ".html", memberPage(m, g, m === leader, hasThumb));
      members.push(m);
      all.push(m);
    }
    groups.push({ ...g, members });
  }
  files.set("index.html", indexPage(groups));
  return { files, sitemap: sitemap(all), count: all.length };
}

if(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]){
  const src = readFileSync(join(ROOT, "data.js"), "utf8");
  const GROUPS = new Function(src + ";return GROUPS;")();
  const { files, sitemap: xml, count } = build(GROUPS);
  mkdirSync(OUT_DIR, { recursive: true });
  for(const [f, html] of files) writeFileSync(join(OUT_DIR, f), html);
  writeFileSync(join(ROOT, "sitemap.xml"), xml);
  // 清掉已不存在的成員頁,避免刪人之後留下殭屍連結
  let removed = 0;
  for(const f of readdirSync(OUT_DIR)){
    if(f.endsWith(".html") && !files.has(f)){ unlinkSync(join(OUT_DIR, f)); removed++; }
  }
  console.log(`已產生 ${count} 頁成員介紹頁 + 成員一覽(m/)與 sitemap.xml,清除 ${removed} 頁失效頁。`);
}
