/* 產業專題、例會指南、招募席次。只列名錄已公開的欄位，名單異動時隨同步流程更新。 */
import SITE from "../site-config.js";
import { esc, list, oneLine, groupLabel, seats } from "./directory-text.mjs";
import { guideCss, illustration } from "./directory-layout.mjs";
export { guideCss };

export const GUIDES = {
  "bni-yunlin": "雲榮分會指南",
  food: "食品餐飲採購",
  recruiting: "招募中席次",
};
export function guideLinks(prefix, current){
  return Object.entries(GUIDES).map(([id, label]) => id === current
    ? `<span aria-current="page">${label}</span>`
    : `<a href="${prefix}${id}.html">${label}</a>`).join(" · ");
}

const groupLink = g => `g/${encodeURIComponent(g.slug)}.html`;
const profile = m => encodeURIComponent(m.id) + ".html";
const visit = (g, seat) => {
  const params = new URLSearchParams();
  if(g?.id) params.set("g", g.id);
  if(seat) params.set("seat", seat);
  return "../visitor.html" + (params.size ? "?" + esc(params.toString()) : "") + "#cta";
};
const groupEntry = g => ({ name: groupLabel(g), url: SITE.SITE_BASE + "m/" + groupLink(g) });
const total = groups => groups.reduce((sum, g) => sum + g.members.length, 0);
const heading = (text, count) => `<h2>${esc(text)}<span>${esc(count)}</span></h2>`;
const jump = (id, label, count) => `<li><a href="#${id}">${esc(label)} <b>${count}</b></a></li>`;
const jumps = items => `<nav aria-label="跳到段落"><ul class="jumps">${items.join("")}</ul></nav>`;
const back = '<a class="back" href="#guide">回到導覽 ↑</a>';
const faq = answers => `<section class="faq"><h2>常見問題</h2>${answers.map(([q, a]) =>
  `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")}</section>`;

function chapter(groups, chapterName, region, meeting){
  const count = total(groups);
  const title = `${chapterName}｜${SITE.ORG_NAME}例會時間、產業小組與來賓參訪`;
  const desc = `${chapterName}的${SITE.ORG_NAME}（雲榮分會）${meeting}。瀏覽 ${groups.length} 個產業小組、${count} 筆夥伴介紹，了解如何報名及準備自我介紹。`;
  const rows = groups.map(g => `<tr><th scope="row"><a href="${groupLink(g)}"><b>${esc(g.code)}</b> ${esc(g.name)}</a></th><td>${g.members.length}</td><td>${seats(g).length}</td></tr>`).join("");
  return {
    title, desc, entries: groups.map(groupEntry),
    label: "來賓指南", h1: SITE.ORG_NAME + "例會指南",
    lead: `${esc(chapterName)}的${esc(SITE.ORG_NAME)}（雲榮分會）有 ${groups.length} 個產業小組。第一次來，可以先從 ${count} 筆夥伴介紹中，挑出想認識的對象。`,
    action: "報名參訪例會", href: visit(),
    body: `<section class="meeting" aria-label="例會資訊"><div>例會時間<strong>${esc(SITE.MEETING_TIME)}</strong></div><div>參加方式<strong>${esc(SITE.MEETING_PLACE)}</strong></div></section>
<section><h2>第一次參訪怎麼準備？</h2>
<ol class="steps"><li><strong>選想認識的對象</strong>從下方小組點進夥伴頁，看看對方提供哪些服務、想認識哪些客戶。</li>
<li><strong>報名並確認場次</strong>從夥伴頁報名，會帶入你想認識的夥伴姓名。請等接待夥伴確認場次和會議連結。</li>
<li><strong>準備 30 秒介紹</strong>說明你服務的客群、能解決的問題與想找的對象。穿著商務服裝，提早 10–15 分鐘進線測試鏡頭。</li></ol></section>
<section id="groups">${heading("想認識哪個產業？", groups.length + " 組")}
<p>找餐廳食材、調理包代工或包材，可以先看<a href="food.html">食品餐飲採購指南</a>。想參加商務交流，請點小組名稱看夥伴介紹。</p>
<table><thead><tr><th scope="col">產業小組</th><th scope="col">夥伴介紹</th><th scope="col">招募席次</th></tr></thead><tbody>${rows}</tbody></table></section>
${faq([
  ["雲榮分會在哪裡開例會？", `雲榮分會屬於<a href="${esc(SITE.REGION_URL)}">${esc(region)}</a>，${esc(meeting)}。實際場次與連結請以接待夥伴的通知為準。`],
  ["還不認識分會夥伴，可以報名嗎？", '可以。<a href="../visitor.html#cta">來賓參訪表單</a>的引薦人姓名是選填欄位。'],
  ["怎麼知道分會還在找哪些專業？", '請看<a href="recruiting.html">招募中席次</a>，找到自己的專業後點選該項目，即可帶著小組和專業名稱前往參訪頁。'],
])}`,
  };
}

// 跨組分類先比對專業別，再看公開服務。每位只出現一次，不讀引薦對象、需求或招募文字。
const related = [
  ["packaging", "包材與標籤", /餐飲包材|食品包裝|食品包材|標籤|條碼貼紙/],
  ["logistics", "冷鏈監控與倉儲規劃", /冷鏈(?:溫度)?(?:即時)?監控|物流倉儲(?:系統|管理|規劃)/],
  ["store", "廚房設備與門市系統", /廚具|餐飲業設備|餐飲設備|點餐系統|點餐管理|餐飲.*POS|POS.*餐飲/i],
  ["ingredients", "食材、營養食品與飲品", /營養(?:輔助)?食品|保健食品|調理食品|加工食品|食品(?:加工|製造|代工|批發|零售|生產|販售)|食米|醬料|麻油|果乾|果凍|乳製品|鮮奶|蛋白飲|咖啡|巧克力|茶葉|調理包|烘焙|果汁|食用油/],
];
function food(groups, chapterName, renderCard){
  const core = groups.filter(g => SITE.FOOD_GROUP_CODES.includes(g.code) && g.members.length);
  const sections = core.map(g => ({
    key: "group-" + g.slug, title: groupLabel(g), group: g,
    people: g.members.map(m => ({ m, g })),
  }));
  const extra = related.map(([key, title, pattern]) => ({ key, title, pattern, people: [] }));
  for(const g of groups){
    if(core.includes(g)) continue;
    for(const m of g.members){
      const title = oneLine(m.title);
      const services = list(m.services);
      const match = extra.find(x => x.pattern.test(title)) ||
        extra.find(x => services.some(s => x.pattern.test(s)));
      if(!match) continue;
      // 專業別看不出採購關聯時，帶出實際符合的那條服務，例如「商品標籤彩色貼紙」。
      const service = match.pattern.test(title) ? "" : services.find(s => match.pattern.test(s));
      match.people.push({ m, g, service });
    }
  }
  const more = extra.filter(x => x.people.length);
  const people = [...sections, ...more].flatMap(s => s.people);
  const n = total(core), others = people.length - n;
  const title = `${SITE.NETWORK_NAME} 食品餐飲產業鏈｜${SITE.AREA}食材採購、加工與包材｜${SITE.ORG_NAME}`;
  const desc = `${chapterName}・${SITE.ORG_NAME}的食品餐飲採購指南。依需求查看 ${core.length} 個食品餐飲小組的 ${n} 位夥伴與 ${others} 位跨組夥伴，從食材、代工、包材到門市設備，直接查專業與引薦方式。`;
  const show = s => `<section id="${s.key}" class="suppliers">
${heading(s.title, s.people.length + " 位")}
<ul class="people">${s.people.map(({m,g,service}) => renderCard(m, profile(m), s.group ? "" : g.code, service)).join("")}</ul>
<div class="more">${s.group ? `<a href="${groupLink(s.group)}">看全組服務與招募席次 →</a>` : ""}${back}</div></section>`;
  return {
    title, desc, entries: people.map(({m}) => ({ name: oneLine(m.name), url: SITE.SITE_BASE + "m/" + profile(m) })),
    label: "採購指南", h1: SITE.NETWORK_NAME + " 食品餐飲產業鏈",
    lead: `${esc(SITE.ORG_NAME)}的 ${core.length} 個食品餐飲小組有 ${n} 位夥伴。另有 ${others} 位跨組夥伴，提供食材、包材或門市服務。點姓名看專業介紹與引薦方式。`,
    action: "依採購需求找夥伴", href: "#guide",
    body: `<section class="finder"><h2>這次想找什麼？</h2>
${sections.length ? jumps(sections.map(s => jump(s.key, s.title, s.people.length))) : ""}
${more.length ? `<h3>跨組合作</h3>${jumps(more.map(s => jump(s.key, s.title, s.people.length)))}` : ""}
${!people.length ? '<p>目前沒有符合的夥伴，請先參考<a href="./">全部夥伴</a>。</p>' : ""}</section>
${sections.map(show).join("")}${more.map(show).join("")}
<section><h2>怎麼讓對方更快回覆？</h2><p>詢問食材時，可以先交代地點、用量和頻率。</p><blockquote>我在斗六經營便當店，想找能每週送貨兩次的肉品供應商，每次約需 20 公斤去骨肉。請問有哪些分切規格、最低訂量和配送時段？</blockquote><p>如果你要找包材，請把品項換成尺寸、材質、是否接觸食品和預計印量。合作條件請直接與夥伴確認。</p></section>
${faq([
  ["食品餐飲名單怎麼選出來？", `${core.length ? esc(core.map(g=>g.code).join("、")) + " 依小組列出全體夥伴。" : ""}跨組夥伴按專業別或服務項目分類。只在引薦需求提到食品業的夥伴不列入跨組名單。`],
  ["如何找冷鏈配送或溫度監控？", '請先核對個人頁的服務內容。溫度監控和運輸配送是兩項服務。<a href="recruiting.html">招募中席次</a>列的是分會想認識的專業。'],
  ["想認識特定廠商，怎麼請人引薦？", '點進夥伴頁，選「LINE 轉傳／請人引薦」再補上需求，或從該頁報名參訪。'],
])}`,
  };
}

function recruiting(groups, chapterName){
  const available = groups.map(g => ({ g, items: seats(g) })).filter(s => s.items.length);
  const entries = available.flatMap(({g,items}) => items.map(name => ({ name: groupLabel(g) + "・" + name })));
  const title = `${chapterName}招募中專業席次｜${SITE.ORG_NAME}・${entries.length} 席`;
  const desc = `${chapterName}・${SITE.ORG_NAME}有 ${available.length} 個產業小組正在招募，共 ${entries.length} 個專業席次。查詢分會想認識的行業，點選專業名稱即可帶入小組與席次報名參訪。`;
  return {
    title, desc, entries, label: "專業席次", h1: `${chapterName}招募中席次`,
    lead: `${esc(SITE.ORG_NAME)}的 ${available.length} 個產業小組共列出 ${entries.length} 個招募席次。想以自己的專業加入分會，可以先報名參訪。席次狀態以分會確認為準。`,
    action: "查看各組席次", href: "#guide",
    body: `<section class="finder"><h2>哪一組適合我的專業？</h2>
${available.length ? `<p>先選小組，再點專業名稱。參訪頁會顯示你選的項目，填好表單送出後才算報名。</p>
${jumps(available.map(({g, items}) => jump("group-" + g.slug, groupLabel(g), items.length)))}` : "<p>目前名錄未列出招募項目，歡迎先報名參訪。</p>"}</section>
${available.map(({g,items}) => `<section id="group-${g.slug}">${heading(groupLabel(g), items.length + " 席")}
<ul class="openings">${items.map(name=>`<li><a href="${visit(g, name)}">${esc(name)}</a></li>`).join("")}</ul>
<div class="more"><a href="${groupLink(g)}">看看小組夥伴 →</a>${back}</div></section>`).join("")}
${faq([
  ["點選席次就能保留名額嗎？","點選後會開啟參訪頁。是否適合這個專業席次，仍需由分會與你確認。"],
  ["專業名稱和實際業務不完全相同怎麼辦？","先看小組夥伴的服務項目。報名時在職業欄填寫實際業務，接待夥伴就能協助釐清。"],
  ["如果想找現有的合作夥伴呢？",'請到<a href="./">全部夥伴一覽</a>查詢提供服務的會員，或從<a href="food.html">食品餐飲採購指南</a>依需求找人。'],
])}`,
  };
}

export function guideContent(groups, renderCard){
  const chapterName = [SITE.NETWORK_NAME, SITE.AREA].filter(Boolean).join(" ");
  const region = SITE.NETWORK_NAME + " " + SITE.REGION_NAME;
  const meeting = `${SITE.MEETING_TIME} 舉行例會，採用 ${SITE.MEETING_PLACE}`;
  const pages = {
    "bni-yunlin": chapter(groups, chapterName, region, meeting),
    food: food(groups, chapterName, renderCard),
    recruiting: recruiting(groups, chapterName),
  };
  for(const [key, p] of Object.entries(pages)){
    p.body = `<div class="guide-hero"><div>
<div class="eyebrow">${esc(chapterName)}　/　${p.label}</div>
<h1>${esc(p.h1)}</h1><p>${p.lead}</p>
<a class="btn primary" href="${p.href}">${p.action} <span aria-hidden="true">${p.href === "#guide" ? "↓" : "→"}</span></a>
</div>${illustration(key)}</div>
<div id="guide">${p.body}</div>
<div class="cta"><a class="btn primary" href="${visit()}">報名參訪例會</a><a class="btn" href="./">瀏覽全部夥伴</a></div>
<p class="updated">資料來自${esc(SITE.ORG_NAME)}會員名錄，隨分會更新。<a href="${esc(SITE.REGION_URL)}">${esc(region)}</a></p>`;
  }
  return pages;
}
