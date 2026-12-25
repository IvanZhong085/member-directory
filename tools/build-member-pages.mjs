#!/usr/bin/env node
/* 產生每位成員的公開介紹頁(m/<id>.html)、產業小組頁(m/g/<組id>.html)、成員一覽(m/index.html)、三個專題、首頁與參訪頁的靜態區塊及 sitemap.xml。

   ── 為什麼要有這些「靜態頁」──────────────────────────────────────────
   名錄首頁是 index.html#/member/<id>:成員資料由 JS 從 data.js 畫出來,網址又用 # 區分。
   Google 把 # 後面的部分視為「同一頁」,所以 90 位夥伴在搜尋引擎眼中只有一個網址、
   沒有任何一位的名字是那個網址本身的內容 → 搜名字永遠找不到。

   現在每位夥伴有一個「真的網址 + 伺服器直接給的完整 HTML」,可被索引、canonical 指向自己、不自動跳轉。
   單一 HTML、CSS 內嵌,不載入 data.js / app.js → 打開只需一個請求 + 一張照片。

   ── 被搜到的三個條件,這支程式各自負責什麼 ───────────────────────────
   1. 找得到:sitemap.xml 列出每一頁(含照片、真實的 lastmod);每頁都有「同組夥伴」「其他小組」
      的一般 <a> 連結,Google 從任一頁進來都能走遍全站,也比較常回來重抓。
   2. 對得上搜尋字:人會搜「姓名」「公司」也會搜「行業(+地區)」。所以 <title> 是
      「姓名｜專業｜公司｜(地區・)分會」,description 與內文的「關於」段落用完整句子寫出
      專業、服務項目、適合引薦對象;產業小組頁把同一類專業集中在一頁,接得住「行業」類搜尋。
      地區只用 site-config.js 的 AREA(分會所在地),不替個別夥伴猜地址。
   3. 看得懂是誰:JSON-LD 用 Google 支援的 ProfilePage(mainEntity = Person),
      分會 Organization / WebSite 用固定 @id 串起來,BreadcrumbList 讓搜尋結果顯示路徑。
      不用 FAQPage:Google 自 2023/8 起只對政府與醫療網站顯示常見問題複合式結果,一般網站加了沒用。
   第 4 個(外部連結)是夥伴把自己的頁面貼到官網/社群,網站這邊做不到,見 README。

   公開的欄位與名錄成員頁完全相同(名錄本來就是公開網站),只是讓搜尋引擎讀得到。

   用法:在 repo 根目錄執行  node tools/build-member-pages.mjs
   同步網站資料的 workflow 每次發布都會自動跑;舊成員/舊小組的頁面會自動清掉。 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import SITE from "../site-config.js";
import { clean, esc, list, oneLine, groupLabel, seats } from "./directory-text.mjs";
import { GUIDES, guideLinks, guideContent, guideCss } from "./directory-guides.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_BASE = SITE.SITE_BASE;
const ORG = SITE.ORG_NAME;
const OUT_DIR = join(ROOT, "m");
const GROUP_DIR = "g";             // 產業小組頁放在 m/g/,和成員頁分開,檔名不可能撞到成員 id

/* JSON-LD 放在 <script> 裡,"</" 會提早結束 script,轉成 < */
const jsonLd = o => JSON.stringify(o).replace(/</g, "\\u003c");
const day = s => { const d = new Date(clean(s)); return isNaN(d) ? "" : d.toISOString().slice(0, 10); };
const maxDay = days => days.filter(Boolean).sort().pop() || "";

/* 分會所在地、別名與社群網址(選填)。AREA 例如「雲林」:填了才會出現在標題、描述與結構化資料。
   ORG_ALIASES 是大家可能用來搜分會的其他寫法(例如「BNI 雲榮鑽石分會」)。 */
let AREA, ALIASES, ORG_FULL, GA4_ID, FB_URL;
const brand = [SITE.NETWORK_NAME, ORG].join(" ");
const region = [SITE.NETWORK_NAME, SITE.REGION_NAME].join(" ");
function setSeoConfig({ AREA: area = "", ORG_ALIASES: aliases = [], GA4_ID: ga4 = "", FACEBOOK_URL: fb = "" } = {}){
  AREA = oneLine(area);
  GA4_ID = /^G-[A-Z0-9]{4,20}$/.test(ga4 || "") ? ga4 : "";
  FB_URL = /^https?:\/\/\S+$/.test(oneLine(fb)) ? oneLine(fb) : "";
  ALIASES = (Array.isArray(aliases) ? aliases : []).map(oneLine).filter(Boolean);
  ORG_FULL = AREA ? `${SITE.NETWORK_NAME} ${AREA}・${ORG}` : brand;          // 標題、描述裡的分會寫法
}

const isRemoteImage = img => img && !/^data:/.test(img);
/* 頁面上的照片用 tools/build-thumbs.mjs 產生的 WebP 縮圖(m=480px 約 15KB、s=96px 約 2KB),原圖動輒 70~250KB。
   縮圖不存在時(例如還沒同步)退回原圖;og:image / JSON-LD / sitemap 仍用原圖,讓 LINE、Google 拿到清楚的大圖。 */
const defaultHasThumb = rel => existsSync(join(ROOT, "images", rel));
const thumbRel = (img, size) => "t/" + img.replace(/\.[^.]+$/, "") + `-${size}.webp`;
const photoPath = (img, hasThumb, size = "m") => /\.(jpe?g|png|webp)$/i.test(img) && hasThumb(thumbRel(img, size))
  ? "t/" + encodeURIComponent(img.replace(/\.[^.]+$/, "") + `-${size}.webp`)
  : encodeURIComponent(img);
const imageUrl = img => SITE_BASE + "images/" + encodeURIComponent(img);
const memberUrl = m => SITE_BASE + "m/" + encodeURIComponent(m.id) + ".html";
const groupUrl = g => SITE_BASE + "m/" + GROUP_DIR + "/" + encodeURIComponent(g.slug) + ".html";
const hasWebsite = m => /^https?:\/\//.test(clean(m.website));

const ORG_ID = SITE_BASE + "#org";
const WEBSITE_ID = SITE_BASE + "#website";
/* 每頁都放完整的分會與網站節點(Google 只在同一頁內用 @id 合併),其他節點用 @id 指回來 */
function siteNodes(){
  const org = { "@type": "Organization", "@id": ORG_ID, "name": ORG, "url": SITE_BASE };
  org.parentOrganization = { "@type": "Organization", name: region, url: SITE.REGION_URL,
    parentOrganization: { "@type": "Organization", name: SITE.NETWORK_NAME, url: "https://www.bni.com/" } };
  org.logo = SITE_BASE + "favicon.svg";
  org.image = SITE_BASE + "og-image.png";
  if(ALIASES.length) org.alternateName = ALIASES;
  if(AREA) org.areaServed = { "@type": "AdministrativeArea", "name": AREA };
  if(FB_URL) org.sameAs = [FB_URL];
  const site = { "@type": "WebSite", "@id": WEBSITE_ID, "url": SITE_BASE, "name": ORG + "會員名錄", "inLanguage": "zh-Hant-TW", "publisher": { "@id": ORG_ID } };
  if(ALIASES.length) site.alternateName = ALIASES.slice(0, 2).map(name => name + "會員名錄");
  return [org, site];
}
function breadcrumb(id, items){
  return { "@type": "BreadcrumbList", "@id": id, "itemListElement": items.map(([name, item], i) => ({ "@type": "ListItem", "position": i + 1, "name": name, "item": item })) };
}
const ldScript = graph => `<script type="application/ld+json">${jsonLd({ "@context": "https://schema.org", "@graph": graph })}</script>\n`;

/* 中文 description 在搜尋結果大約顯示 80~100 字;重要的放前面,超過就在標點處截斷 */
function clip(s, max = 150){
  if(s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("、"), cut.lastIndexOf("，"));
  return (at > max * 0.6 ? cut.slice(0, at) : cut) + "…";
}

/* 頁面共用的極簡樣式(內嵌,不另外請求 styles.css)。色票同 styles.css。 */
const CSS = `
:root{--red:#C8102E;--red-dark:#A50D26;--red-50:#FDF3F5;--ink:#1B1C22;--muted:#6E727E;--border:#EAEBEF;--bg-soft:#F8F8F9}
*{box-sizing:border-box}
body{margin:0;overflow-wrap:anywhere;background:#fff;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;line-height:1.65;-webkit-text-size-adjust:100%}
a{color:var(--red-dark)}
.top{border-bottom:3px solid var(--red);padding:12px 16px}
.top a{color:var(--ink);text-decoration:none;font-weight:800;letter-spacing:.02em}
.top small{display:block;color:var(--muted);font-weight:600;font-size:11px;letter-spacing:.12em}
main{max-width:760px;margin:0 auto;padding:20px 16px 48px}
.crumb{font-size:13px;color:var(--muted);margin-bottom:14px}
.crumb a{color:var(--muted)}
.hero{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}
.photo{width:180px;max-width:100%;height:auto;aspect-ratio:4/5;object-fit:cover;object-position:50% 12%;border-radius:16px;background:var(--bg-soft);border:1px solid var(--border)}
.hero-text{flex:1;min-width:min(220px,100%)}
.badge{display:inline-block;font-size:12px;font-weight:700;color:var(--red-dark);background:var(--red-50);border-radius:999px;padding:3px 10px;margin:0 6px 6px 0;text-decoration:none}
h1{font-size:32px;line-height:1.25;margin:4px 0 4px}
.title{font-size:18px;font-weight:700;color:var(--red-dark)}
.company{color:var(--muted);margin-top:4px}
.tagline{margin-top:12px;padding-left:12px;border-left:3px solid var(--red);white-space:pre-line;font-weight:600}
.notice{margin-top:16px;padding:10px 14px;border-radius:10px;background:#FFF8EB;border:1px solid #F0D9A8;color:#8A6116;font-size:14px}
.about{margin:18px 0 0;color:#3A3C44}
section{margin-top:22px}
h2{font-size:15px;margin:0 0 6px;color:var(--ink);border-bottom:1px solid var(--border);padding-bottom:6px}
h2 a{color:inherit;text-decoration:none}
ul{margin:0;padding-left:20px}
.cta{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}
.btn{display:inline-block;text-decoration:none;font-weight:700;border-radius:999px;padding:10px 18px;border:2px solid var(--red);color:var(--red-dark)}
.btn.primary{background:var(--red);color:#fff}
.btn.line{border-color:#06C755;color:#057A35}
.products{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.products img,.card img{width:100%;border-radius:10px;border:1px solid var(--border)}
.card img{max-width:420px}
.group{margin-top:26px}
.people{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.people a{display:flex;gap:10px;align-items:center;height:100%;padding:10px 12px;border:1px solid var(--border);border-radius:12px;text-decoration:none;color:var(--ink)}
.people img{width:48px;height:60px;flex:none;object-fit:cover;object-position:50% 12%;border-radius:8px;background:var(--bg-soft)}
.people div{min-width:0}.people b{display:block}
.people span{display:block;font-size:13px;color:var(--muted)}
.people small{display:block;font-size:12px;color:var(--muted);margin-top:2px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.chips a,.chips span{display:inline-block;font-size:13px;border:1px solid var(--border);border-radius:999px;padding:4px 12px;text-decoration:none;color:var(--ink)}
.chips .now{background:var(--red-50);border-color:var(--red-50);color:var(--red-dark);font-weight:700}
.updated{margin-top:18px;font-size:12px;color:var(--muted)}
footer{border-top:1px solid var(--border);color:var(--muted);font-size:13px;text-align:center;padding:18px 16px}
@media (max-width:520px){h1{font-size:26px}.photo{width:100%;max-width:260px}}
`.trim().replace(/\n/g, "");

/* 流量分析:site-config.js 填了 GA4_ID 才輸出這一行;留空時頁面維持零外部程式。
   ID 寫在 data-ga4 上(夥伴頁不載入 site-config.js),只允許 G- 開頭的安全字元(setSeoConfig 驗證)。 */
const gaTag = (icon, memberId) => GA4_ID ? `<script src="${icon.replace(/favicon\.svg$/, "analytics.js")}?v=3" data-ga4="${GA4_ID}"${memberId ? ` data-member="${esc(memberId)}"` : ""} defer></script>\n` : "";

function head({ title, desc, url, image, imageAlt, ogType, icon, memberId, styles = "", extra = "" }){
  return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="UTF-8">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="max-image-preview:large">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="zh_TW">
<meta property="og:site_name" content="${esc(ORG)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/svg+xml" href="${icon}">
<style>${CSS}${styles}</style>
<script type="speculationrules">{"prefetch":[{"where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"*admin.html*"}},{"not":{"href_matches":"*notrack*"}},{"not":{"href_matches":"*noad*"}},{"not":{"selector_matches":"[download],[target=_blank]"}}]},"eagerness":"moderate"}]}</script>
${gaTag(icon, memberId)}${extra}</head>`;
}

/* up = 回到網站根目錄的相對路徑("../" 或 "../../"),m = 回到 m/ 的相對路徑 */
const topBar = up => `<header class="top"><a href="${up}index.html">${esc(brand)}<small>${esc(SITE.BRAND_SUB)}</small></a></header>`;
const foot = (up, m, current) => `<footer>${esc(brand)}${ALIASES[2] ? `（${esc(ALIASES[2])}）` : ""} · ${esc(region)}<br>${guideLinks(m, current)}<br>會員名錄 · <a href="${up}index.html">回名錄首頁</a> · <a href="${m}">全部夥伴</a> · <a href="${up}visitor.html">來賓參訪報名</a> · <a href="${up}privacy.html">隱私說明</a>${FB_URL ? ` · <a href="${esc(FB_URL)}" target="_blank" rel="noopener noreferrer">Facebook 粉專</a>` : ""}</footer>`;

function section(label, items){
  if(!items.length) return "";
  return `<section><h2>${esc(label)}</h2><ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>`;
}

/* 一位夥伴在列表裡的樣子(同組夥伴、小組頁、一覽頁共用) */
function personCard(m, href, { hasThumb, imgUp, showServices = false, code = "", service = "" }){
  const sub = [oneLine(m.title), oneLine(m.company)].filter(Boolean).join("・");
  const svc = showServices ? list(m.services).slice(0, 3).join("、") : service;
  const img = isRemoteImage(m.image) && imgUp
    ? `<img src="${imgUp}images/${photoPath(m.image, hasThumb, "s")}" alt="" width="48" height="60" loading="lazy" decoding="async">`
    : "";
  return `<li><a href="${href}">${img}<div><b>${esc(oneLine(m.name))}</b>${sub ? `<span>${esc(sub)}</span>` : ""}${svc ? `<small>${esc(svc)}</small>` : ""}${code ? `<small>${esc(code)} 組</small>` : ""}${m.dataIssue ? "<small>資料待本人確認</small>" : ""}</div></a></li>`;
}

function groupChips(groups, current, prefix){
  if(groups.length < 2) return "";
  return `<section><h2>其他產業小組</h2><ul class="chips">${groups.map(g => g === current
    ? `<li><span class="now" aria-current="page">${esc(groupLabel(g))}</span></li>`
    : `<li><a href="${prefix}${encodeURIComponent(g.slug)}.html">${esc(groupLabel(g))}</a></li>`).join("")}</ul></section>`;
}

/* 「姓名，公司職位，專精…」:description 與內文「關於」段落共用的事實,只用資料裡真的有的欄位 */
function facts(m, g, isLeader){
  const name = oneLine(m.name), company = oneLine(m.company), position = oneLine(m.companyPosition);
  const profession = oneLine(m.title);
  return { name, company, position, profession, services: list(m.services), targets: list(m.targets), gl: groupLabel(g), isLeader };
}

/* 「陞煇食品負責人」;職位本身很長或含多家公司時改成「A公司，B公司（A 總經理，B 負責人）」,避免黏成一串 */
function companyWithPosition(f){
  if(!f.company) return "";
  if(!f.position) return f.company;
  const simple = f.position.length <= 8 && !/[，,、;；\s]/.test(f.position) && !/[，,、;；]/.test(f.company);
  return simple ? f.company + f.position : `${f.company}（${f.position}）`;
}
/* 標題空間有限(約 30 個中文字):多家公司只取第一家、省略「(股份)有限公司」,搜尋時仍對得上公司名 */
const shortCompany = c => c.split(/[，,、;；]/)[0].replace(/(股份)?有限公司$/, "").trim() || c;

function describe(f){
  const parts = [f.name + (f.company ? `｜${companyWithPosition(f)}` : "") + "。"];
  if(f.profession) parts.push(`專精${f.profession}。`);
  parts.push(`${ORG_FULL}${f.gl ? " " + f.gl : ""}夥伴。`);
  if(f.services.length) parts.push("服務項目：" + f.services.join("、") + "。");
  if(f.targets.length) parts.push("適合引薦：" + f.targets.join("、") + "。");
  return clip(parts.join(""));
}

function aboutText(f){
  let s = f.name;
  if(f.company) s += `是${companyWithPosition(f)}`;
  if(f.profession) s += `${f.company ? "，" : ""}專精${f.profession}`;
  if(f.services.length) s += `，提供${f.services.slice(0, 5).join("、")}${f.services.length > 5 ? "等" : ""}服務`;
  if(f.targets.length) s += `，特別適合${f.targets.slice(0, 4).join("、")}`;
  s += "。";
  s += `${f.name}是${ORG_FULL}${f.gl ? `「${f.gl}」` : ""}的${f.isLeader ? "組長" : "夥伴"}，想認識或合作，歡迎透過分會夥伴引薦，或報名參訪每週例會。`;
  return s;
}

function memberPage(m, g, isLeader, ctx){
  const { hasThumb, groups } = ctx;
  const f = facts(m, g, isLeader);
  const { name, company, profession } = f;
  const title = [name, profession, company && shortCompany(company), ORG_FULL].filter(Boolean).join("｜");
  const desc = describe(f);
  const url = memberUrl(m);
  const gUrl = groupUrl(g);
  const img = isRemoteImage(m.image) ? imageUrl(m.image) : SITE_BASE + "og-image.png";
  const photoAlt = [name, profession, company].filter(Boolean).join("｜");
  const appLink = "../index.html#/member/" + encodeURIComponent(m.id);
  const gl = groupLabel(g);
  const modified = day(m.updatedAt);

  const person = {
    "@type": "Person",
    "@id": url + "#person",
    "name": name,
    "url": url,
    "description": desc,
    "memberOf": { "@id": ORG_ID },
  };
  if(isRemoteImage(m.image)) person.image = img;
  if(oneLine(m.companyPosition)) person.jobTitle = oneLine(m.companyPosition);
  else if(profession) person.jobTitle = profession;
  if(profession){
    person.hasOccupation = { "@type": "Occupation", "name": profession };
    if(f.services.length) person.hasOccupation.skills = f.services.join("、");
  }
  if(company){
    person.worksFor = { "@type": "Organization", "name": company };
    if(hasWebsite(m)) person.worksFor.url = clean(m.website);
  }
  if(f.services.length) person.knowsAbout = f.services;
  const page = {
    "@type": "ProfilePage",
    "@id": url,
    "url": url,
    "name": title,
    "description": desc,
    "inLanguage": "zh-Hant-TW",
    "isPartOf": { "@id": WEBSITE_ID },
    "breadcrumb": { "@id": url + "#breadcrumb" },
    "mainEntity": { "@id": url + "#person" },
  };
  if(isRemoteImage(m.image)) page.primaryImageOfPage = { "@type": "ImageObject", "url": img };
  if(modified) page.dateModified = modified;
  const crumbs = breadcrumb(url + "#breadcrumb", [
    [ORG + "會員名錄", SITE_BASE], ["全部夥伴", SITE_BASE + "m/"], [gl, gUrl], [name, url],
  ]);
  const ld = ldScript([page, person, crumbs, ...siteNodes()]);

  const photo = isRemoteImage(m.image)
    ? `<img class="photo" src="../images/${photoPath(m.image, hasThumb)}" alt="${esc(photoAlt)}" width="180" height="225" fetchpriority="high" decoding="async">`
    : "";
  const tagline = list(m.tagline);
  /* 公司名與職稱已在標題區,這裡只在有官網時補一個連結,避免同一行字出現兩次 */
  const companyBlock = hasWebsite(m) ? `<section><h2>公司網站</h2><p style="margin:0"><a href="${esc(m.website)}" rel="noopener" target="_blank">${esc(company) || "公司網站"} ↗</a></p></section>` : "";
  const card = isRemoteImage(m.card) ? `<section class="card"><h2>名片</h2><img src="../images/${photoPath(m.card, hasThumb, "l")}" alt="${esc(name)}的名片" loading="lazy" decoding="async"></section>` : "";
  const products = (m.products || []).filter(isRemoteImage);
  const productBlock = products.length ? `<section><h2>商品／服務照片</h2><div class="products">${products.map((p, i) => `<img src="../images/${photoPath(p, hasThumb, "m")}" alt="${esc(name)}的商品／服務照片 ${i + 1}${profession ? "（" + esc(profession) + "）" : ""}" loading="lazy" decoding="async">`).join("")}</div></section>` : "";
  const mates = g.members.filter(x => x !== m);
  const matesBlock = mates.length
    ? `<section><h2><a href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">同組夥伴・${esc(gl)}</a></h2><ul class="people">${mates.map(x => personCard(x, encodeURIComponent(x.id) + ".html", { hasThumb })).join("")}</ul><p style="margin:8px 0 0;font-size:14px"><a href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">看${esc(gl)}整組介紹 →</a></p></section>`
    : "";

  const introMsg = `嗨！我在 ${ORG} 會員名錄看到「${name}${profession ? "｜" + profession : ""}${company ? "（" + company + "）" : ""}」，對他的專業很有興趣，方便幫我引薦認識或安排 1-to-1 交流嗎？\n${url}`;
  const lineShareUrl = "https://line.me/R/share?text=" + encodeURIComponent(introMsg);
  const safePart = s => String(s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const rawExt = (/\.(png|webp)$/i.exec(clean(m.image))?.[1] || "jpg").toLowerCase();
  const photoDlName = ([safePart(name) || "member", safePart(profession)].filter(Boolean).join("_")) + "." + rawExt;
  const photoDlBtn = isRemoteImage(m.image)
    ? `\n<a class="btn" href="../images/${encodeURIComponent(m.image)}" download="${esc(photoDlName)}">下載照片</a>`
    : "";

  return `${head({ title, desc, url, image: img, imageAlt: photoAlt, ogType: "profile", memberId: m.id, icon: "../favicon.svg", extra: ld })}
<body>
${topBar("../")}
<main>
<nav class="crumb" aria-label="路徑"><a href="../index.html">名錄首頁</a> › <a href="./">全部夥伴</a> › <a href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">${esc(gl)}</a> › ${esc(name)}</nav>
<article>
<div class="hero">
${photo}
<div class="hero-text">
<a class="badge" href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">${esc(gl)}</a>${isLeader ? `<span class="badge">組長</span>` : ""}${clean(m.number) ? `<span class="badge">編號 ${esc(m.number)}</span>` : ""}
<h1>${esc(name)}</h1>
${profession ? `<div class="title">${esc(profession)}</div>` : ""}
${company ? `<div class="company">${esc(company)}${oneLine(m.companyPosition) ? "・" + esc(oneLine(m.companyPosition)) : ""}</div>` : ""}
${tagline.length ? `<div class="tagline">${esc(tagline.join("\n"))}</div>` : ""}
</div>
</div>
${m.dataIssue ? `<div class="notice">這位夥伴的資料正在向本人確認中，以下內容可能有誤或尚未補齊。</div>` : ""}
<p class="about">${esc(aboutText(f))}</p>
${section("服務項目", f.services)}
${section("適合引薦對象", f.targets)}
${section("我有…", list(m.have))}
${section("我要…", list(m.want))}
${companyBlock}
${clean(m.business_items) ? `<section><h2>主要營業項目</h2><p style="margin:0;white-space:pre-line">${esc(m.business_items)}</p></section>` : ""}
${card}
${productBlock}
<div class="cta">
<a class="btn primary" href="${esc(appLink)}">在名錄中查看・分享／QR／存通訊錄</a>
<a class="btn line" href="${esc(lineShareUrl)}" target="_blank" rel="noopener">LINE 轉傳／請人引薦</a>${photoDlBtn}
<a class="btn" href="../visitor.html?m=${encodeURIComponent(m.id)}">想認識${esc(name)}？報名參訪</a>
</div>
${modified ? `<p class="updated">資料更新：<time datetime="${modified}">${modified}</time></p>` : ""}
</article>
${matesBlock}
${groupChips(groups, g, GROUP_DIR + "/")}
</main>
${foot("../", "./")}
</body>
</html>
`;
}

function groupPage(g, ctx){
  const { hasThumb, groups } = ctx;
  const gl = groupLabel(g);
  const url = groupUrl(g);
  const n = g.members.length;
  const professions = [...new Set(g.members.map(m => oneLine(m.title)).filter(Boolean))];
  const recruiting = seats(g);
  const title = [gl, professions.slice(0, 3).join("、") + (professions.length > 3 ? "等" : ""), ORG_FULL].filter(Boolean).join("｜");
  const desc = clip(`${ORG_FULL}「${gl}」有 ${n} 筆夥伴介紹` + (professions.length ? `，專業涵蓋${professions.join("、")}` : "") + "。可直接查看每位夥伴的服務項目與適合引薦對象。");
  const firstImg = g.members.find(m => isRemoteImage(m.image));
  const ogImg = firstImg ? imageUrl(firstImg.image) : SITE_BASE + "og-image.png";
  const crumbs = breadcrumb(url + "#breadcrumb", [[ORG + "會員名錄", SITE_BASE], ["全部夥伴", SITE_BASE + "m/"], [gl, url]]);
  const coll = {
    "@type": "CollectionPage", "@id": url, "url": url, "name": title, "description": desc,
    "inLanguage": "zh-Hant-TW", "isPartOf": { "@id": WEBSITE_ID }, "breadcrumb": { "@id": url + "#breadcrumb" },
    "mainEntity": { "@type": "ItemList", "numberOfItems": n,
      "itemListElement": g.members.map((m, i) => ({ "@type": "ListItem", "position": i + 1, "url": memberUrl(m), "name": oneLine(m.name) })) },
  };
  const mod = maxDay(g.members.map(m => day(m.updatedAt)));
  if(mod) coll.dateModified = mod;
  const ld = ldScript([coll, crumbs, ...siteNodes()]);
  const recruitBlock = recruiting.length
    ? `<section><h2>本組正在找的專業</h2><ul class="chips">${recruiting.map(x => `<li><span>${esc(x)}</span></li>`).join("")}</ul><p style="margin:8px 0 0;font-size:14px">你就是這個專業，或認識適合的人？<a href="../../visitor.html?g=${encodeURIComponent(g.id || "")}#cta">報名參訪例會 →</a></p></section>`
    : "";
  return `${head({ title, desc, url, image: ogImg, imageAlt: gl, ogType: "website", icon: "../../favicon.svg", extra: ld })}
<body>
${topBar("../../")}
<main>
<nav class="crumb" aria-label="路徑"><a href="../../index.html">名錄首頁</a> › <a href="../">全部夥伴</a> › ${esc(gl)}</nav>
<h1>${esc(gl)}</h1>
<p class="about" style="margin-top:4px">${esc(ORG_FULL)}「${esc(gl)}」有 ${n} 筆夥伴介紹${professions.length ? `，專業涵蓋${esc(professions.join("、"))}` : ""}。${n ? "點姓名可看每位夥伴的服務項目與適合引薦對象。" : "歡迎參訪了解本組正在找的專業。"}</p>
${n ? `<section><h2>本組夥伴</h2><ul class="people">${g.members.map(m => personCard(m, "../" + encodeURIComponent(m.id) + ".html", { hasThumb, imgUp: "../../", showServices: true })).join("")}</ul></section>` : ""}
${recruitBlock}
<div class="cta"><a class="btn primary" href="../../visitor.html?g=${encodeURIComponent(g.id || "")}#cta">報名參訪，認識整組夥伴</a><a class="btn" href="../../index.html">回名錄首頁</a></div>
${groupChips(groups, g, "")}
</main>
${foot("../../", "../")}
</body>
</html>
`;
}

function indexPage(groups, ctx){
  const url = SITE_BASE + "m/";
  const total = groups.reduce((n, g) => n + g.members.length, 0);
  const title = `全部夥伴一覽｜${ORG_FULL}會員名錄`;
  const desc = clip(`${ORG_FULL}收錄 ${total} 筆夥伴介紹，依 ${groups.length} 個產業小組排列：${groups.map(g => clean(g.name)).filter(Boolean).join("、")}。查看每位夥伴的公司、專業與服務項目。`);
  const crumbs = breadcrumb(url + "#breadcrumb", [[ORG + "會員名錄", SITE_BASE], ["全部夥伴", url]]);
  const coll = {
    "@type": "CollectionPage", "@id": url, "url": url, "name": title, "description": desc,
    "inLanguage": "zh-Hant-TW", "isPartOf": { "@id": WEBSITE_ID }, "breadcrumb": { "@id": url + "#breadcrumb" },
    "mainEntity": { "@type": "ItemList", "numberOfItems": groups.length,
      "itemListElement": groups.map((g, i) => ({ "@type": "ListItem", "position": i + 1, "url": groupUrl(g), "name": groupLabel(g) })) },
  };
  const ld = ldScript([coll, crumbs, ...siteNodes()]);
  const body = groups.map(g => `<section class="group" id="${esc(clean(g.code) || g.slug)}"><h2><a href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">${esc(groupLabel(g))}</a></h2>${g.members.length ? `<ul class="people">${
    g.members.map(m => personCard(m, encodeURIComponent(m.id) + ".html", ctx)).join("")
  }</ul>` : `<p>招募中：${esc(seats(g).join("、"))}</p>`}</section>`).join("\n");
  return `${head({ title, desc, url, image: SITE_BASE + "og-image.png", imageAlt: ORG + "會員名錄", ogType: "website", icon: "../favicon.svg", extra: ld })}
<body>
${topBar("../")}
<main>
<nav class="crumb" aria-label="路徑"><a href="../index.html">名錄首頁</a> › 全部夥伴</nav>
<h1>全部夥伴一覽</h1>
<p style="color:var(--muted);margin:0">${esc(ORG_FULL)}收錄 ${total} 筆夥伴介紹，依產業小組排列。</p>
<section><h2>產業小組</h2><ul class="chips">${groups.map(g => `<li><a href="${GROUP_DIR}/${encodeURIComponent(g.slug)}.html">${esc(groupLabel(g))}</a></li>`).join("")}</ul></section>
${body}
</main>
${foot("../", "./")}
</body>
</html>
`;
}

function listing(entries){
  return { "@type": "ItemList", numberOfItems: entries.length,
    itemListElement: entries.map((entry, i) => ({ "@type": "ListItem", position: i + 1, ...entry })) };
}

function guidePage(id, { title, desc, entries, body }){
  const url = SITE_BASE + "m/" + id + ".html";
  const page = { "@type": "CollectionPage", "@id": url, url, name: title, description: desc,
    inLanguage: "zh-Hant-TW", isPartOf: { "@id": WEBSITE_ID }, breadcrumb: { "@id": url + "#breadcrumb" } };
  if(entries.length) page.mainEntity = listing(entries);
  const crumbs = breadcrumb(url + "#breadcrumb", [[brand + "會員名錄", SITE_BASE], [GUIDES[id], url]]);
  const extra = ldScript([page, crumbs, ...siteNodes()]);
  return `${head({ title, desc, url, image: SITE_BASE + "og-image.png", imageAlt: brand + "會員名錄", ogType: "website", icon: "../favicon.svg", styles: guideCss, extra })}
<body>
${topBar("../")}
<main class="guide">
<nav class="crumb" aria-label="專題導覽"><a href="../">會員名錄</a> · ${guideLinks("", id)}</nav>
${body}
</main>
${foot("../", "./", id)}
</body>
</html>
`;
}

// 首頁未載入腳本時也能逛名錄。一般瀏覽時 app.js 會接手主內容，頁尾保留專題導覽。
function landingSections(groups){
  const links = guideLinks("m/");
  const entries = groups.map(g => ({ name: groupLabel(g), url: groupUrl(g) }));
  const home = { "@type": "CollectionPage", "@id": SITE_BASE, url: SITE_BASE, name: brand + "會員名錄",
    inLanguage: "zh-Hant-TW", isPartOf: { "@id": WEBSITE_ID }, mainEntity: listing(entries) };
  const url = SITE_BASE + "visitor.html";
  const visitor = { "@type": "WebPage", "@id": url, url, name: brand + "來賓參訪", inLanguage: "zh-Hant-TW",
    description: `${brand}於${SITE.MEETING_TIME}舉行${SITE.MEETING_PLACE}，歡迎報名參訪。`,
    isPartOf: { "@id": WEBSITE_ID }, breadcrumb: { "@id": url + "#breadcrumb" } };
  const crumbs = breadcrumb(url + "#breadcrumb", [[brand + "會員名錄", SITE_BASE], ["來賓參訪", url]]);
  const groupPath = g => "m/g/" + encodeURIComponent(g.slug) + ".html";
  const preview = `<section class="hero">
<h1>${esc(ORG_FULL)}會員名錄</h1>
<p>瀏覽 ${groups.length} 個產業小組、${groups.reduce((n, g) => n + g.members.length, 0)} 筆夥伴介紹，查看專業與引薦需求。</p>
<nav aria-label="分會專題">${links}</nav></section>
${groups.map(g => `<section><h2><a href="${groupPath(g)}">${esc(groupLabel(g))}</a></h2>
<p>${g.members.length ? g.members.map(m => `<a href="m/${encodeURIComponent(m.id)}.html">${esc([oneLine(m.name), oneLine(m.title)].filter(Boolean).join("・"))}</a>`).join("、") : "招募中：" + esc(seats(g).join("、"))}</p></section>`).join("\n")}`;
  const chips = groups.map(g => `<a class="gchip" data-group="${esc(g.id)}" href="${groupPath(g)}"><span class="code">${esc(g.code)}</span><span class="name">${esc(g.name)}</span><span class="cnt">${g.members.length}</span><span class="seats">${esc(seats(g).join("、"))}</span></a>`);
  return {
    "index.html": { meta: ldScript([home, ...siteNodes()]).trim(), home: preview, links },
    "visitor.html": {
      meta: ldScript([visitor, crumbs, ...siteNodes()]).trim(), groups: chips.join("\n"), links,
      count: String(groups.length), time: esc(SITE.MEETING_TIME), place: esc(SITE.MEETING_PLACE),
      form: `<a class="cta-btn" id="cta-btn" href="${esc(SITE.VISITOR_FORM_URL || "#cta")}" target="_blank" rel="noopener"${SITE.VISITOR_FORM_URL ? "" : " hidden"}>我要報名參訪</a>`,
    },
  };
}

// 只替換明確標記的區段。若有漏標或重複，停止同步，不能安靜地留下舊名單。
export function stampSections(html, sections){
  for(const [id, text] of Object.entries(sections)){
    const start = `<!-- directory:${id} -->`, end = `<!-- /directory:${id} -->`;
    const from = html.indexOf(start), to = html.indexOf(end);
    if(from < 0 || to < from || from !== html.lastIndexOf(start) || to !== html.lastIndexOf(end)){
      throw new Error("靜態區塊缺失或重複：" + id);
    }
    html = html.slice(0, from + start.length) + text + html.slice(to);
  }
  return html;
}

/* sitemap 帶 image 擴充:成員照片可進 Google 圖片搜尋(搜姓名時常一起出現)。
   lastmod 只寫真的知道的日期(成員 updatedAt、小組/一覽取其中最新),亂寫 Google 會整份不信。 */
function sitemap(groups){
  const xmlEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const all = groups.flatMap(g => g.members);
  const rows = [
    { loc: SITE_BASE },
    { loc: SITE_BASE + "m/", lastmod: maxDay(all.map(m => day(m.updatedAt))) },
    ...groups.map(g => ({ loc: groupUrl(g), lastmod: maxDay(g.members.map(m => day(m.updatedAt))) })),
    ...all.map(m => ({ loc: memberUrl(m), lastmod: day(m.updatedAt), image: isRemoteImage(m.image) ? imageUrl(m.image) : "" })),
    { loc: SITE_BASE + "visitor.html" },
    ...Object.keys(GUIDES).map(id => ({ loc: SITE_BASE + "m/" + id + ".html" })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${rows.map(r => `  <url><loc>${xmlEsc(r.loc)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ""}${r.image ? `<image:image><image:loc>${xmlEsc(r.image)}</image:loc></image:image>` : ""}</url>`).join("\n")}
</urlset>
`;
}

/* id 直接拿來當檔名,所以只收安全字元:"../index" 這種值會讓 join() 跳出 m/,
   把產生出來的頁面寫進 repo 其他地方(例如蓋掉首頁)。Worker 已擋在入口,這裡再擋一次,
   涵蓋直接改 repo 的情況。"index" 也保留給成員一覽頁。 */
const reserved = new Set(["index", ...Object.keys(GUIDES)]);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function build(GROUPS, { hasThumb = defaultHasThumb, seo = SITE } = {}){
  setSeoConfig(seo);
  const files = new Map();
  const groups = [];
  const slugs = new Set();
  const ids = new Set(reserved);
  for(const g of GROUPS){
    const members = [];
    for(const m of g.members || []){
      if(!m.id){ console.warn("略過沒有 id 的成員"); continue; }
      const id = String(m.id).toLowerCase();
      if(!ID_RE.test(String(m.id)) || ids.has(id)){
        throw new Error(`成員 id 重複、使用保留名稱或含不合法字元，拒絕產生分享頁`);
      }
      ids.add(id);
      members.push(m);
    }
    if(!members.length && !seats(g).length) continue;
    /* 小組頁網址用組的 id(改組名、改代號都不會變,累積的連結與排名不會斷);沒有 id 才退回代號 */
    let slug = [g.id, g.code].map(clean).find(s => ID_RE.test(s)) || "group" + (groups.length + 1);
    while(slugs.has(slug.toLowerCase())) slug += "-2";
    slugs.add(slug.toLowerCase());
    groups.push({ ...g, slug, members });
  }
  const ctx = { hasThumb, groups };
  let count = 0;
  for(const g of groups){
    const leaderName = clean(g.leader);
    const leader = g.members.find(m => clean(m.name) === leaderName) || null;
    for(const m of g.members){ files.set(m.id + ".html", memberPage(m, g, m === leader, ctx)); count++; }
    files.set(`${GROUP_DIR}/${g.slug}.html`, groupPage(g, ctx));
  }
  files.set("index.html", indexPage(groups, ctx));
  const guides = guideContent(groups, (m, href, code, service) => personCard(m, href, { hasThumb, imgUp: "../", code, service }));
  for(const [id, guide] of Object.entries(guides)) files.set(id + ".html", guidePage(id, guide));
  return { files, sitemap: sitemap(groups), count, sections: landingSections(groups) };
}

if(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]){
  const src = readFileSync(join(ROOT, "data.js"), "utf8");
  const GROUPS = new Function(src + ";return GROUPS;")();
  const { files, sitemap: xml, count, sections } = build(GROUPS);
  const pages = Object.entries(sections).map(([file, slots]) => {
    const path = join(ROOT, file);
    const before = readFileSync(path, "utf8");
    return { path, before, after: stampSections(before, slots) };
  });
  for(const { path, before, after } of pages) if(before !== after) writeFileSync(path, after);
  mkdirSync(join(OUT_DIR, GROUP_DIR), { recursive: true });
  for(const [f, html] of files) writeFileSync(join(OUT_DIR, f), html);
  writeFileSync(join(ROOT, "sitemap.xml"), xml);
  // 清掉已不存在的成員頁/小組頁,避免刪人、併組之後留下殭屍連結
  let removed = 0;
  for(const dir of ["", GROUP_DIR]){
    for(const f of readdirSync(join(OUT_DIR, dir))){
      const rel = dir ? `${dir}/${f}` : f;
      if(f.endsWith(".html") && !files.has(rel)){ unlinkSync(join(OUT_DIR, rel)); removed++; }
    }
  }
  console.log(`已產生 ${count} 頁成員介紹頁、${[...files.keys()].filter(f => f.startsWith(GROUP_DIR + "/")).length} 頁產業小組頁、成員一覽、三份專題、首頁與來賓頁靜態區塊及 sitemap.xml，清除 ${removed} 頁失效頁。`);
}
