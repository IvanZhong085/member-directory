(function(){
  "use strict";

  const app = document.getElementById("app");
  const searchInput = document.getElementById("search-input");
  const searchClear = document.getElementById("search-clear");
  const liveRegion = document.getElementById("live-region");
  const dirNav = document.getElementById("dir-nav");
  const dirToggle = document.getElementById("dir-toggle");
  const dirCollapse = document.getElementById("dir-collapse");
  const dirClose = document.getElementById("dir-close");
  const dirBackdrop = document.getElementById("dir-backdrop");

  /* 訪客瀏覽計數：透過自家 Cloudflare Worker 的 /views（公開、免密碼）累計。
     網址非機密，與 admin.js 相同。Worker 尚未更新到有 /views 時會靜默失敗、不顯示計數。 */
  const WORKER_URL = "https://member-directory-relay.retetrhjj123.workers.dev";
  let siteViews = "pending";   // "pending" | number | "failed"
  function fmtNum(n){ return Number(n||0).toLocaleString("en-US"); }
  async function bumpView(scope, id){
    if(!WORKER_URL) return null;
    try{
      const res = await fetch(WORKER_URL.replace(/\/+$/,"") + "/views", {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body: JSON.stringify(id ? { scope, id } : { scope }),
      });
      const data = await res.json().catch(() => ({}));
      if(data && data.ok && typeof data.count === "number") return data.count;
    }catch(e){ /* 離線或 Worker 尚未更新：安靜略過 */ }
    return null;
  }
  function updateSiteViewsUI(){
    const homeEl = viewCache.get("home");
    const el = document.getElementById("stat-views") || (homeEl && homeEl.querySelector("#stat-views"));
    if(!el) return;
    if(typeof siteViews === "number"){
      const num = el.querySelector(".stat-num");
      if(num) num.textContent = fmtNum(siteViews);
    } else if(siteViews === "failed"){
      el.remove();   // Worker 沒回應就把這格移掉，不留一個「…」
    }
  }

  /* ---------- data indexes ---------- */
  const byId = new Map();
  const memberById = new Map();
  const memberIndex = [];
  // 用可見組別代碼選夥伴，不依賴小組排序、姓名或介紹裡有哪些關鍵字。
  const foodCodes = new Set(SITE.FOOD_GROUP_CODES);
  const foodGroups = [];
  const viewCache = new Map();
  let TOTAL_MEMBERS = 0;
  /* 招募席次索引:搜尋時連「哪一組正在找這個專業」一起找出來,
     來賓搜自己的行業找不到成員時,至少知道有組在等他。recruitList 在下方 helpers(函式宣告會提升)。 */
  const seatIndex = [];
  function rebuildIndexes(){
    byId.clear();
    memberById.clear();
    memberIndex.length = 0;
    foodGroups.length = 0;
    seatIndex.length = 0;
    viewCache.clear();
    GROUPS.forEach(g => {
      byId.set(g.id, g);
      if(foodCodes.has(g.code) && g.members.length) foodGroups.push(g);
      g._seats = recruitList(g);
      const leaderName = (g.leader || "").trim();
      g._leader = leaderName ? (g.members.find(m => (m.name || "").trim() === leaderName) || null) : null;
      g.members.forEach((m, i) => {
        m._group = g;
        m._idx = i;
        const directFields = [
          ["服務項目", joinLines(m.services).replace(/\s*\n+\s*/g, "、")],
          ["我有", joinLines(m.have).replace(/\s*\n+\s*/g, "、")],
          ["營業項目", String(m.business_items || "").replace(/\s*\n+\s*/g, "、")],
          ["公司", [m.company, m.companyPosition].filter(Boolean).join("・")],
          ["口號", joinLines(m.tagline).replace(/\s*\n+\s*/g, " ")],
          ["專業別", String(m.title || "")],
          ["姓名", String(m.name || "")],
          ["分組", [g.code, g.name].filter(Boolean).join(" ")],
          ["編號", String(m.number || "")],
        ].map(([label, text]) => ({ label, text: String(text || "").trim() })).filter(f => f.text);
        const targetFields = [
          ["適合引薦", joinLines(m.targets).replace(/\s*\n+\s*/g, "、")],
          ["我要", joinLines(m.want).replace(/\s*\n+\s*/g, "、")],
        ].map(([label, text]) => ({ label, text: String(text || "").trim() })).filter(f => f.text);
        m._directFields = directFields;
        m._targetFields = targetFields;
        m._directLow = directFields.map(f => f.text).join(" ").toLowerCase();
        m._targetLow = targetFields.map(f => f.text).join(" ").toLowerCase();
        memberById.set(m.id, m);
        memberIndex.push(m);
      });
      g._seats.forEach(seat => seatIndex.push({ g, seat, key: seat.toLowerCase() }));
    });
    TOTAL_MEMBERS = memberIndex.length;
  }
  rebuildIndexes();

  /* ---------- helpers ---------- */
  function esc(s){
    return (s||"").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  function joinLines(arr){ return (arr||[]).join("\n").replace(/\u000B/g, "\n"); }
  function highlightQuery(text, query){
    const s = String(text || "");
    const low = s.toLowerCase();
    const pos = query ? low.indexOf(query) : -1;
    if(pos < 0) return esc(s.length > 44 ? s.slice(0, 44) + "…" : s);
    let start = Math.max(0, pos - 14);
    let end = Math.min(s.length, pos + query.length + 30);
    const clip = (start > 0 ? "…" : "") + s.slice(start, end) + (end < s.length ? "…" : "");
    const clipLow = clip.toLowerCase();
    let out = "", idx = 0;
    while(idx < clip.length){
      const hit = clipLow.indexOf(query, idx);
      if(hit < 0){ out += esc(clip.slice(idx)); break; }
      out += esc(clip.slice(idx, hit)) + "<mark>" + esc(clip.slice(hit, hit + query.length)) + "</mark>";
      idx = hit + query.length;
    }
    return out;
  }
  function matchReasonHTML(fields, query, isTarget){
    const hit = (fields || []).find(f => f.text.toLowerCase().includes(query));
    if(!hit) return "";
    return `<div class="match-reason${isTarget ? " match-reason-target" : ""}"><span class="match-tag">${esc(hit.label)}</span>${highlightQuery(hit.text, query)}</div>`;
  }
  function safeDecode(s){ try { return decodeURIComponent(s); } catch(_){ return s; } }
  function isSearchHash(h){ return (h||"").startsWith("#/search/"); }
  function normalizeHash(h){
    if(!h) return "#/";
    if(/^#(group|member|search)\//.test(h)) return "#/" + h.slice(1);
    return h;
  }
  function scrollTop(){ window.scrollTo({top:0, left:0, behavior:"instant"}); }
  /* photos may be a filename (images/…) or an inline data: URL from the editor */
  /* 只認 data:image/... —— 內嵌照片是合法用法,但 data:text/html 之類的值會被塞進
     <a href> 變成一頁可導覽的內容,不給這個空間。 */
  function imgSrc(image){
    if(/^data:image\//.test(image)) return image;
    const live = typeof window.__liveImgUrl === "function" && window.__liveImgUrl(image);
    return live || ("images/" + encodeURIComponent(image));
  }
  /* 縮圖(tools/build-thumbs.mjs 產生):s=96px 頭像、m=480px 成員卡、l=800px 內頁大圖。
     原圖動輒 100KB 以上,拿來畫 30px 頭像是首頁慢的主因。內嵌 data: 照片沒有縮圖,用原值;
     縮圖還沒產生(或被刪)時,下面的 error 後備會改載原圖。 */
  function thumbSrc(image, size){
    if(/^data:image\//.test(image) || !/\.(jpe?g|png|webp)$/i.test(image)) return imgSrc(image);
    const live = typeof window.__liveImgUrl === "function" && window.__liveImgUrl(image);
    if(live) return live;
    return "images/t/" + encodeURIComponent(image.replace(/\.[^.]+$/, "") + "-" + size + ".webp");
  }
  function thumbImg(image, size, attrs){
    const full = imgSrc(image), src = thumbSrc(image, size);
    return `<img src="${esc(src)}"${src !== full ? ` data-full="${esc(full)}"` : ""} ${attrs}>`;
  }
  document.addEventListener("error", e => {
    const t = e.target;
    if(t && t.tagName === "IMG" && t.dataset.full && t.getAttribute("src") !== t.dataset.full){
      t.src = t.dataset.full;
    }
  }, true);
  /* 招募席次:後台填表時難免留下空白列或同一席打兩次,顯示前先清一次;
     順序照後台輸入的,組長排的先後就是他們最想先找到的專業。 */
  function recruitList(g){
    if(g._seats) return g._seats;
    const out = [];
    // 後台一律存陣列;萬一有人手改 data.js 成字串,整站不能因此白屏
    (Array.isArray(g.recruiting) ? g.recruiting : []).forEach(x => {
      const s = String(x == null ? "" : x).trim();
      if(s && !out.includes(s)) out.push(s);
    });
    return out;
  }
  /* 組長:資料只存名字(g.leader),沒有存成員 id,顯示時得回頭在該組成員裡比對。
     比對前先 trim,後台填表時名字尾端多個空白很常見,不該因此讓組長標示消失;
     沒填組長就直接回 null,免得空字串跟沒名字的成員對上。 */
  function leaderOf(g){
    if("_leader" in g) return g._leader;
    const name = (g.leader || "").trim();
    if(!name) return null;
    return g.members.find(m => (m.name || "").trim() === name) || null;
  }

  /* ---------- inline SVG icons (Lucide) ---------- */
  const I = {
    chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    arrowL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>',
    arrowR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    briefcase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>',
    tags: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19"/><path d="M9.586 5.586A2 2 0 0 0 8.172 5H3a1 1 0 0 0-1 1v5.172a2 2 0 0 0 .586 1.414L8.29 18.29a2.426 2.426 0 0 0 3.42 0l3.58-3.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="6.5" cy="9.5" r=".5" fill="currentColor"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.735H5.81a1 1 0 0 1-.957-.735L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/></svg>',
    contact: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 21a8 8 0 0 1 13.292-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6"/><path d="M22 19h-6"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
    idcard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 10h2"/><path d="M16 14h2"/><path d="M6.17 15a3 3 0 0 1 5.66 0"/><circle cx="9" cy="11" r="2"/><rect x="2" y="5" width="20" height="14" rx="2"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/></svg>',
    hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/></svg>',
    megaphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 12.06C22 6.504 17.523 2 12 2S2 6.504 2 12.06c0 5.022 3.657 9.184 8.438 9.94v-7.03H7.898v-2.91h2.54V9.845c0-2.522 1.493-3.915 3.777-3.915 1.094 0 2.238.196 2.238.196v2.476h-1.26c-1.243 0-1.63.776-1.63 1.572v1.886h2.773l-.443 2.91h-2.33V22C18.343 21.244 22 17.082 22 12.06Z"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',
  };

  /* 資料最後更新時間：存的是 ISO 字串，前台只顯示到「年/月/日」 */
  function fmtStamp(iso){
    const d = new Date(iso);
    if(isNaN(d.getTime())) return "";
    const pad = n => String(n).padStart(2, "0");
    return d.getFullYear() + "/" + pad(d.getMonth()+1) + "/" + pad(d.getDate());
  }

  function photoCard(m){
    if(m.image){
      return `<div class="member-photo-wrap">
        ${thumbImg(m.image, "m", `class="member-photo" alt="${esc(m.name)} 的照片" loading="lazy" decoding="async"`)}
        <span class="member-num-tag">No.${esc(m.number)}</span>
      </div>`;
    }
    return `<div class="member-photo-wrap">
      <div class="member-photo-none">${I.camera}<span>照片待補</span></div>
      <span class="member-num-tag">No.${esc(m.number)}</span>
    </div>`;
  }

  const preloadedImgs = new Set();
  function preloadImg(src){
    if(!src || /^data:/.test(src) || preloadedImgs.has(src)) return;
    preloadedImgs.add(src);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }
  function preloadMemberLarge(m){ if(m && m.image) preloadImg(thumbSrc(m.image, "l")); }
  function preloadGroupMembers(g){
    if(!g || !g.members) return;
    g.members.slice(0, 6).forEach(m => { if(m.image) preloadImg(thumbSrc(m.image, "m")); });
  }
  const scheduleIdle = window.requestIdleCallback
    ? fn => window.requestIdleCallback(fn, { timeout: 300 })
    : fn => setTimeout(fn, 60);

  let qrPromise = null;
  function ensureQRCode(){
    if(typeof qrcode === "function") return Promise.resolve();
    if(!qrPromise){
      qrPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "qrcode.js";
        s.onload = () => resolve();
        s.onerror = () => { qrPromise = null; reject(new Error("qrcode load failed")); };
        document.head.appendChild(s);
      });
    }
    return qrPromise;
  }

  function memberCardHTML(m, i, showGroup, noAnim, matchHtml){
    const sub = showGroup ? `${esc(m.title)} · ${esc(m._group.code)} ${esc(m._group.name)}` : esc(m.title);
    /* 組長標示:卡片看得到「組長」兩個字,aria-label 就得一起唸,語音控制的人才對得上(WCAG 2.5.3) */
    const isLeader = leaderOf(m._group) === m;
    const label = isLeader ? `${esc(m.name)}，組長，${esc(m.title)}` : `${esc(m.name)}，${esc(m.title)}`;
    return `
      <a class="member-card${noAnim ? "" : " anim"}"${noAnim ? "" : ` style="--i:${Math.min(i,14)}"`} href="#/member/${encodeURIComponent(m.id)}" aria-label="${label}">
        ${photoCard(m)}
        <div class="member-info">
          <div class="member-name">${esc(m.name)}${isLeader ? `<span class="leader-tag">${I.crown}組長</span>` : ""}</div>
          <div class="member-title">${sub}</div>
          ${matchHtml || ""}
        </div>
      </a>`;
  }

  /* ---------- directory sidebar (persistent group nav) ---------- */
  function buildSidebar(){
    if(!dirNav) return;
    let html = `<a class="dir-item dir-item-home" href="#/" data-gid="">
        <span class="dir-code dir-code-home">${I.grid}</span>
        <span class="dir-label"><span class="dir-name">總覽首頁</span></span>
      </a>`;
    GROUPS.forEach(g => {
      html += `<a class="dir-item" href="#/group/${encodeURIComponent(g.id)}" data-gid="${esc(g.id)}" title="${esc(g.code)}・${esc(g.name)}">
        <span class="dir-code">${esc(g.code)}</span>
        <span class="dir-label"><span class="dir-name">${esc(g.name)}</span></span>
        <span class="dir-count">${g.members.length}</span>
      </a>`;
    });
    /* 參訪入口常駐在分組之後:來賓多半是從某位夥伴的連結進來逛名錄,逛完要報名時
       不該還得回首頁找按鈕。沒有 data-gid,setActiveGroup 只掃有 data-gid 的項目,永遠不會被標成目前頁。 */
    html += `<a class="dir-item dir-item-visitor" href="visitor.html" title="來賓參訪">
        <span class="dir-code">${I.ticket}</span>
        <span class="dir-label"><span class="dir-name">來賓參訪</span></span>
      </a>`;
    dirNav.innerHTML = html;
  }
  function setActiveGroup(gid){
    if(!dirNav) return;
    let activeEl = null;
    // 只掃有 data-gid 的項目:來賓參訪入口沒有這個屬性,getAttribute 會回 null,
    // 而搜尋頁／找不到的路由是用 null 呼叫的,null === null 會把它誤標成目前頁
    dirNav.querySelectorAll(".dir-item[data-gid]").forEach(el => {
      const on = el.getAttribute("data-gid") === gid;
      el.classList.toggle("active", on);
      if(on){ el.setAttribute("aria-current", "true"); activeEl = el; }
      else el.removeAttribute("aria-current");
    });
    return activeEl;
  }

  /* ---------- drawer / collapse controls ---------- */
  const COLLAPSE_KEY = "memberdir_dir_collapsed";
  function openDrawer(){
    document.body.classList.add("dir-open");
    if(dirBackdrop) dirBackdrop.hidden = false;
    if(dirToggle) dirToggle.setAttribute("aria-expanded", "true");
  }
  function closeDrawer(){
    if(!document.body.classList.contains("dir-open")) return;
    document.body.classList.remove("dir-open");
    if(dirBackdrop) dirBackdrop.hidden = true;
    if(dirToggle) dirToggle.setAttribute("aria-expanded", "false");
  }

  /* ---------- router ----------
     Search is a real route (#/search/關鍵字) written with history.replaceState,
     so the browser Back button can return to (or leave) search results cleanly. */
  let prevHash = "#/";
  let searchRaf = 0;
  let isComposing = false;

  /* 記住每個頁面離開時的捲動位置：按上一頁/下一頁回來時還原原位，
     點站內連結前進則清掉目的地的紀錄、從頁首開始。 */
  const scrollMem = new Map();
  let curHash = normalizeHash(location.hash);
  window.addEventListener("scroll", () => { scrollMem.set(curHash, window.scrollY); }, {passive:true});
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest('a[href^="#/"]');
    if(a) scrollMem.delete(a.getAttribute("href"));
  });

  function render(){
    const rawHash = location.hash || "#/";
    const hash = normalizeHash(rawHash);
    if(hash !== rawHash){
      try{ history.replaceState(null, "", hash); }catch(_){}
    }
    curHash = hash;
    if(isSearchHash(hash) && safeDecode(hash.slice(9)).trim()){
      const q = safeDecode(hash.slice(9));
      if(searchInput.value.trim() !== q.trim()) searchInput.value = q;
      searchClear.hidden = !q;
      renderSearch(q);
      setActiveGroup(null);
    } else if(hash === "#/food" || hash.startsWith("#/food/")){
      syncSearchCleared();
      const code = safeDecode(hash.slice(7)).toUpperCase();
      const group = foodGroups.find(g => g.code === code);
      if(code && !group) renderNotFound("找不到這個食品餐飲分組");
      else renderFoodPartners(group);
      setActiveGroup(group ? group.id : null);
    } else if(hash.startsWith("#/group/")){
      syncSearchCleared();
      const gid = safeDecode(hash.slice(8));
      renderGroup(gid);
      setActiveGroup(byId.has(gid) ? gid : null);
    } else if(hash.startsWith("#/member/")){
      syncSearchCleared();
      const mid = safeDecode(hash.slice(9));
      renderMember(mid);
      const mm = memberById.get(mid);
      setActiveGroup(mm ? mm._group.id : null);
    } else {
      syncSearchCleared();
      renderHome();
      setActiveGroup("");
    }
    const saved = scrollMem.get(hash);
    if(saved !== undefined) window.scrollTo({top:saved, left:0, behavior:"instant"});
    else scrollTop();
  }

  function syncSearchCleared(){
    if(searchInput.value){ searchInput.value = ""; }
    searchClear.hidden = true;
  }

  /* ---------- views ---------- */
  function renderHome(){
    const cached = viewCache.get("home");
    if(cached){
      app.replaceChildren(cached);
      updateSiteViewsUI();
      return;
    }
    const canDrawPack = typeof SITE !== "undefined" && SITE.POPUP_AD && SITE.POPUP_AD.enabled && SITE.POPUP_AD.mode === "draw";
    const fbUrl = typeof SITE !== "undefined" && /^https?:\/\/\S+$/.test(String(SITE.FACEBOOK_URL || "").trim()) ? String(SITE.FACEBOOK_URL).trim() : "";
    const radarKeywords = ["餐飲", "團購", "企業", "工廠", "食品", "行銷", "裝潢"];
    const radarItems = radarKeywords.map(kw => {
      const { totalMatched, seats } = searchMatches(kw);
      return { kw, cnt: totalMatched + seats.length };
    }).filter(x => x.cnt > 0);
    let html = `
      <section class="hero">
        <svg class="hero-deco" viewBox="0 0 300 300" fill="none" aria-hidden="true">
          <circle cx="190" cy="110" r="100" stroke="var(--red-100)" stroke-width="2"/>
          <circle cx="190" cy="110" r="70" stroke="var(--red-200)" stroke-width="2"/>
          <circle cx="190" cy="110" r="40" stroke="var(--red-100)" stroke-width="2"/>
          <circle cx="260" cy="60" r="8" fill="var(--red)"/>
          <circle cx="120" cy="180" r="5" fill="var(--red-200)"/>
        </svg>
        <!-- 「BNI」「雲榮分會」要是畫面上看得到的字,Google 才會把首頁對上「BNI 雲榮分會」這類搜尋 -->
        <div class="hero-eyebrow anim" style="--i:0">BNI${SITE.AREA ? " " + esc(SITE.AREA) : ""}・雲榮分會</div>
        <h1 class="anim" style="--i:1">${esc(SITE.ORG_NAME)}<span class="accent">會員名錄</span></h1>
        <p class="hero-sub anim" style="--i:2">依專業分組瀏覽每一位成員的照片、專業項目與引薦資訊，點進個人頁面查看完整介紹。</p>
        <!-- 產業小組總圖:一頁式總表(groups.html),來賓最常要的「一眼看完 12 組」;
             做成首頁最大的按鈕,手機上撐滿一行。 -->
        <div class="hero-cta anim" style="--i:3">
          <a class="hero-btn" href="groups.html">
            ${I.grid}
            <span class="hero-btn-text">
              <span class="hero-btn-title">產業小組總圖</span>
              <span class="hero-btn-sub">一頁看完 ${GROUPS.length} 組的成員與招募中席次</span>
            </span>
            ${I.chevR}
          </a>
          <a class="hero-btn" href="groups.html?view=public-single">
            ${I.grid}
            <span class="hero-btn-text">
              <span class="hero-btn-title">對外產業小組圖</span>
              <span class="hero-btn-sub">姓名、公司與公司職位；可儲存 JPG 或列印</span>
            </span>
            ${I.chevR}
          </a>
        </div>
        <div class="hero-sub-actions anim" style="--i:3">
          <a class="hero-pill hero-pill-visitor" href="visitor.html">${I.ticket} 我是來賓・報名參訪</a>
          ${canDrawPack ? `<button class="hero-pill hero-pill-pack" type="button" data-act="open-pack" aria-haspopup="dialog">${I.spark} 抽專業卡包</button>` : ""}
          ${fbUrl ? `<a class="hero-pill hero-pill-fb" href="${esc(fbUrl)}" target="_blank" rel="noopener noreferrer">${I.facebook} Facebook 粉專</a>` : ""}
        </div>
        <div class="hero-stats anim" style="--i:4">
          <div class="stat"><div class="stat-num">${GROUPS.length}</div><div class="stat-label">專業分組</div></div>
          <div class="stat"><div class="stat-num">${TOTAL_MEMBERS}</div><div class="stat-label">夥伴介紹</div></div>
          ${siteViews === "failed" ? "" : `<div class="stat" id="stat-views"><div class="stat-num">${typeof siteViews === "number" ? fmtNum(siteViews) : "…"}</div><div class="stat-label">累計瀏覽</div></div>`}
        </div>
        ${radarItems.length ? `
        <section class="match-radar anim" style="--i:4" aria-label="商務對接">
          <div class="radar-label">${I.target}<span>想找合作夥伴或潛在客戶？點一下看誰能對接：</span></div>
          <div class="radar-chips">
            ${radarItems.map(r => `<a class="radar-chip" href="#/search/${encodeURIComponent(r.kw)}">${esc(r.kw)}<span class="radar-n">${r.cnt}</span></a>`).join("")}
          </div>
        </section>` : ""}
      </section>
      <div class="section-head">
        <h2 class="section-title"><span class="dot" aria-hidden="true"></span>專業分組</h2>
        <span class="section-count">${GROUPS.length} 組</span>
      </div>
      <div class="grid-groups">`;
    GROUPS.forEach((g, i) => {
      const withPhoto = g.members.filter(m => m.image).slice(0,4);
      const rest = g.members.length - withPhoto.length;
      /* 席次數只放純文字:組卡本身是 <a>,裡面不能再包連結;想看是哪些席次點進群組頁 */
      const seats = recruitList(g).length;
      const stack = withPhoto.map(m =>
        thumbImg(m.image, "s", `alt="" loading="lazy" decoding="async" width="30" height="30"`)
      ).join("") + (rest > 0 ? `<span class="avatar-more">+${rest}</span>` : "");
      /* 卡片不另設 aria-label:語音控制的人是對著看得到的字下指令的,自訂念名一旦
         與可見文字對不上(WCAG 2.5.3),唸「點 A1」就點不到。卡片內文本來就完整。 */
      html += `
        <a class="group-card anim" style="--i:${Math.min(i,12)}" href="#/group/${encodeURIComponent(g.id)}">
          <div class="group-card-top">
            <span class="group-code">${esc(g.code)}</span>
            <span class="group-top-right">
              <span class="group-count-face">${g.members.length} 位成員</span>
              <span class="group-arrow">${I.chevR}</span>
            </span>
          </div>
          <div class="group-name">${esc(g.name)}</div>
          <div class="group-meta">
            <span class="group-leader">${I.crown} 組長 ${esc(g.leader||"—")}</span>
            ${seats ? `<span class="group-recruit">招募中 ${seats} 席</span>` : ""}
            <span class="avatar-stack" aria-hidden="true">${stack}</span>
          </div>
        </a>`;
    });
    html += `</div>`;
    const rootEl = document.createElement("div");
    rootEl.className = "view-root";
    rootEl.innerHTML = html;
    viewCache.set("home", rootEl);
    app.replaceChildren(rootEl);
  }

  /* 招募席次橫幅:席次是來賓最關心的「我的產業還有沒有位子」,放在組名正下方、成員格之前。
     超過 6 席先只露 6 顆,其餘用 .more 這個 class 藏起來(index.html 沒有全域 [hidden] 規則,
     而 li 是 inline-flex,用 hidden 屬性藏不住),按「還有 N 席」才全開;按鈕包在 li 裡是為了
     維持 ul 只能裝 li 的合法結構。展開/收合由 #app 上的委派事件處理,重繪後不用重綁。 */
  const RECRUIT_SHOW = 6;
  function recruitBannerHTML(g, seats){
    const chips = seats.map((s, i) =>
      `<li class="recruit-chip${i >= RECRUIT_SHOW ? " more" : ""}">${esc(s)}</li>`
    ).join("");
    const hiddenN = seats.length - RECRUIT_SHOW;
    const moreBtn = hiddenN > 0
      ? `<li class="recruit-chip-more"><button type="button" class="recruit-more" aria-expanded="false">還有 ${hiddenN} 席</button></li>`
      : "";
    return `
        <section class="recruit-banner anim" style="--i:0" aria-labelledby="recruit-title">
          <div class="recruit-head"><h2 id="recruit-title">這組還在找這些專業的夥伴</h2><span class="recruit-count">${seats.length} 席</span></div>
          <ul class="recruit-chips">${chips}${moreBtn}</ul>
          <a class="recruit-cta" href="visitor.html?g=${encodeURIComponent(g.id)}">${I.ticket} 我是其中一種專業,我要參訪</a>
        </section>`;
  }

  function renderGroup(gid){
    const g = byId.get(gid);
    if(!g){ return renderNotFound("找不到這個分組"); }
    const cacheKey = "group:" + gid;
    const cached = viewCache.get(cacheKey);
    if(cached){
      app.replaceChildren(cached);
      return;
    }
    /* 有招募席次的組,參訪按鈕由招募橫幅提供;沒席次的組才補一顆小按鈕,免得一頁兩顆。 */
    const seats = recruitList(g);
    const hasRecruiting = seats.length > 0;
    /* 組長在成員裡找得到就直接連到他的頁:訪客看到組長名字,最常見的下一步就是想認識這個人 */
    const leader = leaderOf(g);
    let html = `
      <div class="page-top">
        <nav class="breadcrumb" aria-label="路徑">
          <a href="#/">總覽</a>
          ${I.chevR}
          <span class="current">${esc(g.code)}・${esc(g.name)}</span>
        </nav>
        <div class="group-hero">
          <div class="group-hero-code" aria-hidden="true">${esc(g.code)}</div>
          <div class="group-hero-info">
            <h1>${esc(g.name)}</h1>
            <div class="group-hero-meta">
              ${leader
                ? `<a class="meta-chip meta-link" href="#/member/${encodeURIComponent(leader.id)}">${I.crown} 組長 ${esc(leader.name)}</a>`
                : `<span class="meta-chip">${I.crown} 組長 ${esc(g.leader||"—")}</span>`}
              <span class="meta-chip">${I.users} ${g.members.length} 位成員</span>
            </div>
          </div>
        </div>
        ${hasRecruiting ? recruitBannerHTML(g, seats) : `<a class="visit-link" href="visitor.html?g=${encodeURIComponent(g.id)}">${I.ticket} 來參訪,認識${esc(g.name)}的夥伴</a>`}
      </div>
      <div class="grid-members">`;
    g.members.forEach((m, i) => { html += memberCardHTML(m, i, false); });
    html += `</div>`;
    const rootEl = document.createElement("div");
    rootEl.className = "view-root";
    rootEl.innerHTML = html;
    viewCache.set(cacheKey, rootEl);
    app.replaceChildren(rootEl);
  }

  function renderMember(mid){
    const m = memberById.get(mid);
    if(!m){ return renderNotFound("找不到這位成員"); }
    const g = m._group;
    const prev = g.members[m._idx - 1] || null;
    const next = g.members[m._idx + 1] || null;

    const previewBg = m.image && !/^data:/.test(m.image)
      ? ` style="background-image:url('${esc(thumbSrc(m.image, "m"))}');background-size:cover;background-position:center"`
      : "";
    const dlHint = typeof ShareTools !== "undefined" && ShareTools.photoFilename ? ShareTools.photoFilename(m, "jpg") : (m.name || "member") + ".jpg";
    const photo = m.image
      ? `<div class="detail-photo-wrap"${previewBg}>${thumbImg(m.image, "l", `class="detail-photo" alt="${esc(m.name)} 的照片" fetchpriority="high" decoding="async"`)}<button class="detail-photo-dl" id="detail-photo-dl" type="button" title="下載高畫質 JPG（${esc(dlHint)}）" aria-label="下載 ${esc(m.name)} 的照片">${I.download}<span>下載 JPG</span></button></div>`
      : `<div class="detail-photo-wrap"><div class="detail-photo-none">${I.camera}<span>照片待補</span></div></div>`;

    /* 「我有…／我要…／所屬公司／主要營業項目」有資料才出卡:一排虛線「待補充」對訪客
       沒有資訊量,對會員本人又像被公開催稿。「服務項目」「適合引薦對象」是名錄的核心
       欄位,固定出現讓每一頁的版面一致,空的就寫「—」。公司卡只有網址、沒有公司名時
       也要出卡,不然那個連結沒地方放。 */
    const hasWebsite = /^https?:\/\//.test(m.website || "");
    /* 本人是組長就多一顆金色徽章:跟卡片上的標示對得上,來賓才知道要找誰接待 */
    const isLeader = leaderOf(g) === m;

    function navCard(target, isNext){
      if(!target) return `<div class="dnav empty" aria-hidden="true"></div>`;
      const ph = target.image
        ? thumbImg(target.image, "s", `class="dnav-photo" alt="" loading="lazy" decoding="async"`)
        : `<span class="dnav-photo"></span>`;
      return `
        <a class="dnav ${isNext ? "next" : ""}" href="#/member/${encodeURIComponent(target.id)}">
          <span class="dnav-arrow">${isNext ? I.arrowR : I.arrowL}</span>
          ${ph}
          <span class="dnav-text">
            <div class="dnav-label">${isNext ? "下一位" : "上一位"}</div>
            <div class="dnav-name">${esc(target.name)}</div>
          </span>
        </a>`;
    }

    const html = `
      <div class="page-top">
        <nav class="breadcrumb" aria-label="路徑">
          <a href="#/">總覽</a>
          ${I.chevR}
          <a href="#/group/${encodeURIComponent(g.id)}">${esc(g.code)}・${esc(g.name)}</a>
          ${I.chevR}
          <span class="current">${esc(m.name)}</span>
        </nav>
      </div>
      <article class="detail-card anim">
        <div class="detail-hero">
          ${photo}
          <div class="detail-main">
            <div class="detail-badges">
              <span class="badge badge-group">${I.users} ${esc(g.code)}・${esc(g.name)}</span>
              ${isLeader ? `<span class="badge badge-leader">${I.crown} 組長</span>` : ""}
              <span class="badge badge-num">編號 ${esc(m.number)}</span>
            </div>
            <h1 class="detail-name">${esc(m.name)}</h1>
            <div class="detail-title">${esc(m.title)}</div>
            ${m.tagline && m.tagline.length ? `<div class="detail-tagline">${I.quote}${esc(joinLines(m.tagline))}</div>` : ""}
          </div>
        </div>
        ${m.dataIssue ? `<div class="issue-banner">${I.alert}<span>這位夥伴的資料正在向本人確認中，以下內容可能有誤或尚未補齊。</span></div>` : ""}
        <div class="detail-body">
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.briefcase}</span><span class="info-label">服務項目</span></div>
            <div class="info-text">${esc(joinLines(m.services)) || "—"}</div>
          </div>
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.target}</span><span class="info-label">適合引薦對象</span></div>
            <div class="info-text">${esc(joinLines(m.targets)) || "—"}</div>
          </div>
          ${(m.have || []).length ? `
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.hand}</span><span class="info-label">我有…</span></div>
            <div class="info-text">${esc(joinLines(m.have))}</div>
          </div>` : ""}
          ${(m.want || []).length ? `
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.megaphone}</span><span class="info-label">我要…</span></div>
            <div class="info-text">${esc(joinLines(m.want))}</div>
          </div>` : ""}
          ${m.company || m.companyPosition || hasWebsite ? `
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.building}</span><span class="info-label">所屬公司</span></div>
            <div class="info-text">${esc(m.company) || "—"}</div>
            ${m.companyPosition ? `<div class="info-text"><span class="info-label">公司內職稱：</span>${esc(m.companyPosition)}</div>` : ""}
            ${hasWebsite ? `<a class="website-link" href="${esc(m.website)}" target="_blank" rel="noopener nofollow">${I.link} 公司網站 ↗</a>` : ""}
          </div>` : ""}
          ${m.business_items ? `
          <div class="info-card">
            <div class="info-head"><span class="info-icon">${I.tags}</span><span class="info-label">主要營業項目</span></div>
            <div class="info-text">${esc(m.business_items)}</div>
          </div>` : ""}
        </div>
        ${m.card || (m.products || []).length ? `
        <div class="detail-extra">
          ${m.card ? `
          <div class="extra-sec">
            <div class="info-head"><span class="info-icon">${I.idcard}</span><span class="info-label">名片</span></div>
            <a class="card-img-link" href="${esc(imgSrc(m.card))}" target="_blank" rel="noopener" title="點擊看原圖">
              ${thumbImg(m.card, "l", `class="card-img" alt="${esc(m.name)} 的名片" loading="lazy" decoding="async"`)}
            </a>
          </div>` : ""}
          ${(m.products || []).length ? `
          <div class="extra-sec">
            <div class="info-head"><span class="info-icon">${I.box}</span><span class="info-label">商品／服務照片</span><span class="section-count" style="margin-left:auto;">${(m.products || []).length} 張</span></div>
            <div class="product-grid">
              ${(m.products || []).map((p, i) => `<a href="${esc(imgSrc(p))}" target="_blank" rel="noopener" title="點擊看原圖">${thumbImg(p, "m", `alt="${esc(m.name)} 的商品照片 ${i + 1}" loading="lazy" decoding="async"`)}</a>`).join("")}
            </div>
          </div>` : ""}
        </div>` : ""}
        <div class="share-bar" id="share-bar">
          <div class="share-bar-head">${I.share}<span>分享這位夥伴</span></div>
          <div class="share-actions">
            <button class="share-btn" id="share-native" type="button" hidden>${I.share} 分享…</button>
            <button class="share-btn" id="share-copy" type="button">${I.link} 複製連結</button>
            <button class="share-btn share-btn-intro" id="share-intro" type="button">${I.hand} 請幫我引薦</button>
            ${m.image ? `<button class="share-btn" id="share-photo" type="button">${I.download} 下載照片</button>` : ""}
            <button class="share-btn" id="share-qr-btn" type="button" aria-expanded="false" aria-controls="share-qr-panel">${I.qr} QR code</button>
            <button class="share-btn" id="share-vcard" type="button">${I.contact} 存入通訊錄</button>
            <a class="share-btn" href="spotlight.html?m=${encodeURIComponent(m.id)}">${I.spark} 貼文／分享卡</a>
          </div>
          <div class="share-qr-panel" id="share-qr-panel" hidden>
            <canvas id="share-qr-canvas" width="300" height="300" aria-label="這位夥伴介紹頁的 QR code"></canvas>
            <div class="share-qr-text">
              <div class="share-qr-tip">掃描或長按 QR code，直接開啟 ${esc(m.name)} 的介紹頁</div>
              <div class="share-qr-url" id="share-qr-url"></div>
            </div>
          </div>
        </div>
        <div class="visit-nudge">${I.ticket}<div class="visit-nudge-text"><b>想認識 ${esc(m.name)}?</b><span>來參訪一次例會,現場就能聊。</span></div><a class="visit-nudge-btn" href="visitor.html?m=${encodeURIComponent(m.id)}">我要報名參訪</a></div>
        ${fmtStamp(m.updatedAt) ? `<div class="detail-updated">${I.clock}<span>資料最後更新 <b>${esc(fmtStamp(m.updatedAt))}</b></span></div>` : ""}
        <div class="detail-views" id="detail-views" hidden>${I.eye}<span>本頁已被瀏覽 <b>—</b> 次</span></div>
      </article>
      <nav class="detail-nav" aria-label="同組成員導覽">
        ${navCard(prev, false)}
        ${navCard(next, true)}
      </nav>`;
    app.innerHTML = html;
    wireShareBar(m);
    scheduleIdle(() => { preloadMemberLarge(prev); preloadMemberLarge(next); });

    // 計入這位成員的瀏覽數；回來後若已離開此頁就不更新（避免把數字寫到別人頁上）
    const targetHash = "#/member/" + encodeURIComponent(m.id);
    bumpView("member", m.id).then(n => {
      if(location.hash !== targetHash) return;
      const vEl = document.getElementById("detail-views");
      if(!vEl) return;
      if(n == null){ vEl.remove(); return; }
      const b = vEl.querySelector("b"); if(b) b.textContent = fmtNum(n);
      vEl.hidden = false;
    });
  }

  /* ---------- 分享列(成員內頁):複製連結、請人引薦、下載照片、QR、vCard、原生分享 ---------- */
  function wireShareBar(m){
    const bar = document.getElementById("share-bar");
    const heroPhotoDl = document.getElementById("detail-photo-dl");
    if(!bar) return;
    if(typeof ShareTools === "undefined"){
      bar.hidden = true;
      if(heroPhotoDl) heroPhotoDl.hidden = true;
      return;
    }   // 分享模組沒載入就整列隱藏
    const url = ShareTools.shareUrl(m);

    function flash(btn, ok, okMsg){
      const orig = btn.dataset.orig || (btn.dataset.orig = btn.innerHTML);
      btn.innerHTML = ok ? (okMsg || "已複製 ✓") : "複製失敗";
      setTimeout(() => { btn.innerHTML = orig; }, 1400);
    }

    async function copyTextToClipboard(text){
      try{ await navigator.clipboard.writeText(text); return true; }
      catch(_){
        const ta = document.createElement("textarea");
        ta.value = text; document.body.appendChild(ta); ta.select();
        let ok = false;
        try{ ok = document.execCommand("copy"); }catch(e){ ok = false; }
        ta.remove();
        return ok;
      }
    }

    const nativeBtn = document.getElementById("share-native");
    if(nativeBtn && navigator.share){
      nativeBtn.hidden = false;
      nativeBtn.addEventListener("click", () => {
        navigator.share({title: m.name + "|" + m.title, text: m.name + "|" + m.title, url})
          .catch(() => {});   // 使用者取消分享面板不算錯誤
      });
    }

    const copyBtn = document.getElementById("share-copy");
    if(copyBtn) copyBtn.addEventListener("click", async () => {
      flash(copyBtn, await copyTextToClipboard(url));
    });

    const introBtn = document.getElementById("share-intro");
    if(introBtn) introBtn.addEventListener("click", async () => {
      const introText = "嗨！我在 " + SITE.ORG_NAME + " 會員名錄看到「" + m.name +
        (m.title ? "｜" + m.title : "") + (m.company ? "（" + m.company + "）" : "") +
        "」，對他的專業很有興趣，方便幫我引薦認識或安排 1-to-1 交流嗎？\n" + url;
      flash(introBtn, await copyTextToClipboard(introText), "已複製引薦訊息 ✓");
    });

    [document.getElementById("share-photo"), heroPhotoDl].forEach(photoBtn => {
      if(!photoBtn) return;
      photoBtn.addEventListener("click", async () => {
        await ShareTools.downloadPhoto(m);
        flash(photoBtn, true, "已下載 ✓");
      });
    });

    const qrBtn = document.getElementById("share-qr-btn");
    const qrPanel = document.getElementById("share-qr-panel");
    let qrDrawn = false;
    if(qrBtn && qrPanel){
      const warmQR = () => { ensureQRCode().catch(() => {}); };
      qrBtn.addEventListener("pointerenter", warmQR, { once: true });
      qrBtn.addEventListener("touchstart", warmQR, { once: true, passive: true });
      qrBtn.addEventListener("click", async () => {
        const show = qrPanel.hidden;
        qrPanel.hidden = !show;
        qrBtn.setAttribute("aria-expanded", show ? "true" : "false");
        if(show && !qrDrawn){
          try{
            await ensureQRCode();
            if(typeof ShareTools === "undefined" || typeof qrcode !== "function") return;
            qrDrawn = true;
            const cv = document.getElementById("share-qr-canvas");
            const src = ShareTools.makeQRCanvas(url, 600);
            cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height);
            const u = document.getElementById("share-qr-url");
            if(u) u.textContent = ShareTools.displayUrl(m);
          }catch(_){
            qrDrawn = false;
          }
        }
      });
    }

    const vcardBtn = document.getElementById("share-vcard");
    if(vcardBtn) vcardBtn.addEventListener("click", () => ShareTools.downloadVCard(m));
  }

  // 保留已分享的 #/food 及各組連結，首頁直接使用「餐飲」和「食品」搜尋。
  function renderFoodPartners(selected){
    if(!foodGroups.length) return renderNotFound("目前沒有食品餐飲夥伴");
    const all = foodGroups.flatMap(g => g.members);
    const members = selected ? selected.members : all;
    const filter = (g) => {
      const label = g ? esc(g.code + " " + g.name) : "全部";
      return `<a class="radar-chip" href="#/food${g ? "/" + g.code : ""}"${g === selected ? ' aria-current="page"' : ""}>${label}<span class="radar-n">${g ? g.members.length : all.length}</span></a>`;
    };
    const title = "食品餐飲夥伴";
    if(liveRegion) liveRegion.textContent = `${title}，${selected ? selected.name : "全部"} ${members.length} 位`;
    app.innerHTML = `
      <div class="result-head">
        <nav class="breadcrumb" aria-label="路徑"><a href="#/">總覽</a>${I.chevR}<span class="current">商務對接</span></nav>
        <h1 class="result-title">${title} <span class="section-count">${members.length} 位</span></h1>
        <nav class="radar-chips food-filters" aria-label="選擇食品餐飲分組">${filter()}${foodGroups.map(filter).join("")}</nav>
      </div>
      <div class="grid-members">${members.map((m, i) =>
        memberCardHTML(m, i, true, true, matchReasonHTML(m._targetFields, "", true))
      ).join("")}</div>`;
  }

  // 首頁數量與搜尋結果共用比對規則。先保留文字命中的理由，再按組別補齊其餘夥伴。
  function searchMatches(q){
    const query = q.trim().toLowerCase();
    const includeFood = query === "餐飲" || query === "食品";
    const direct = [], target = [], related = [];
    for(const m of memberIndex){
      if(m._directLow.includes(query)) direct.push(m);
      else if(m._targetLow.includes(query)) target.push(m);
      else if(includeFood && foodCodes.has(m._group.code)) related.push(m);
    }
    // 席次名稱很短,單一個字(像「師」)會掃到一大片席次,滿兩個字才拿去比對
    const seats = query.length >= 2 ? seatIndex.filter(s => s.key.includes(query)) : [];
    const totalMatched = direct.length + target.length + related.length;
    return { query, direct, target, related, seats, totalMatched };
  }

  function renderSearch(q){
    const { query, direct, target, related, seats, totalMatched } = searchMatches(q);
    const countParts = [];
    if(direct.length) countParts.push(`相關專業／服務 ${direct.length} 位`);
    if(target.length) countParts.push(`正在找這類客戶／合作 ${target.length} 位`);
    if(related.length) countParts.push(`小組其他夥伴 ${related.length} 位`);
    if(seats.length) countParts.push(`招募席次 ${seats.length} 筆`);
    const countText = countParts.join(" · ") || "成員 0 筆";
    if(liveRegion) liveRegion.textContent = `搜尋「${q}」，${countText}`;
    const qParam = encodeURIComponent(q.trim());
    let html = `
      <div class="result-head">
        <h1 class="result-title">「<span class="q">${esc(q)}</span>」的商務對接結果</h1>
        <div class="result-sub">${countText}</div>
      </div>`;
    if(!totalMatched && !seats.length){
      // 找不到人也別讓來賓卡在這頁:給他三條路——看席次、直接報名參訪(帶著關鍵字)、回首頁
      html += `
        <div class="empty-state">
          ${I.search}
          <p>沒有符合的成員</p>
          <div class="hint">試試姓名、行業關鍵字或成員編號</div>
          <div class="empty-actions">
            <a class="back-btn" href="groups.html">${I.megaphone} 看看各組招募中的席次</a>
            <a class="back-btn" href="visitor.html?q=${qParam}">${I.ticket} 報名參訪,現場認識更多夥伴</a>
            <a class="back-btn" href="#/">${I.arrowL} 回到總覽</a>
          </div>
        </div>`;
    } else {
      if(direct.length){
        html += `
          <section class="search-sec">
            <div class="search-sec-head">
              <h2>${I.briefcase} 提供相關專業／服務的夥伴 <span class="section-count">${direct.length} 位</span></h2>
              <p class="search-sec-sub">可直接聯繫合作、詢價或跨分會 1-to-1 對接</p>
            </div>
            <div class="grid-members">`;
        direct.forEach((m, i) => { html += memberCardHTML(m, i, true, true, matchReasonHTML(m._directFields, query, false)); });
        html += `</div></section>`;
      }
      if(target.length){
        html += `
          <section class="search-sec search-sec-target">
            <div class="search-sec-head">
              <h2>${I.target} 正在找「${esc(q)}」相關客戶或合作對象 <span class="section-count">${target.length} 位</span></h2>
              <p class="search-sec-sub">你正好在這個領域或手上有這類客群？這些老闆都在找你合作</p>
            </div>
            <div class="grid-members">`;
        target.forEach((m, i) => { html += memberCardHTML(m, i, true, true, matchReasonHTML(m._targetFields, query, true)); });
        html += `</div></section>`;
      }
      if(related.length){
        html += `
          <section class="search-sec search-sec-related">
            <div class="search-sec-head">
              <h2>${I.users} 食品餐飲小組的其他夥伴 <span class="section-count">${related.length} 位</span></h2>
              <p class="search-sec-sub">來自 A1、A2、B1、B2，點選夥伴查看專業與引薦需求</p>
            </div>
            <div class="grid-members">${related.map((m, i) =>
              memberCardHTML(m, i, true, true, matchReasonHTML(m._targetFields, "", true))
            ).join("")}</div>
          </section>`;
      }
      if(seats.length){
        html += `
          <section class="seat-results" aria-labelledby="seat-results-title">
            <h2 id="seat-results-title">本分會還在招募的專業席次 <span class="section-count">${seats.length} 筆</span></h2>
            <div class="seat-grid">`;
        seats.forEach(s => {
          html += `
              <div class="seat-card">
                <div class="seat-name">${esc(s.seat)}</div>
                <div class="seat-group">${esc(s.g.code)}・${esc(s.g.name)} 正在找這個專業</div>
                <a class="seat-cta" href="visitor.html?g=${encodeURIComponent(s.g.id)}&amp;seat=${encodeURIComponent(s.seat)}#cta">${I.ticket} 我是這個專業,我要參訪</a>
              </div>`;
        });
        html += `
            </div>
          </section>`;
      }
      if(totalMatched > 0){
        html += `<div class="visit-nudge search-nudge">${I.ticket}<div class="visit-nudge-text"><b>想認識上面這 ${totalMatched} 位夥伴？</b><span>來參訪一次例會，一次跟大家面對面對接。</span></div><a class="visit-nudge-btn" href="visitor.html?q=${qParam}">我要報名參訪</a></div>`;
      }
    }
    app.innerHTML = html;
  }

  function renderNotFound(msg){
    app.innerHTML = `
      <div class="empty-state" style="padding-top:90px;">
        ${I.search}
        <p>${esc(msg)}</p>
        <div class="hint"><a class="back-btn" style="margin-top:14px;" href="#/">${I.arrowL} 回到總覽</a></div>
      </div>`;
  }

  /* ---------- search wiring ---------- */
  function commitSearch(){
    const q = searchInput.value;                 // live value, never a stale capture
    if(q.trim()){
      if(!isSearchHash(location.hash)) prevHash = location.hash || "#/";
      history.replaceState(null, "", "#/search/" + encodeURIComponent(q.trim()));
      renderSearch(q.trim());
      scrollTop();
    } else {
      exitSearch(false);
    }
  }
  function exitSearch(refocus){
    cancelAnimationFrame(searchRaf);
    searchInput.value = "";
    searchClear.hidden = true;
    if(isSearchHash(location.hash)) history.replaceState(null, "", prevHash || "#/");
    render();
    if(refocus) searchInput.focus();
  }
  function scheduleSearch(){
    searchClear.hidden = !searchInput.value;
    if(isComposing) return;
    cancelAnimationFrame(searchRaf);
    if(!searchInput.value){
      if(isSearchHash(location.hash)) exitSearch(false);
      return;
    }
    if(!searchInput.value.trim()){
      if(isSearchHash(location.hash)) searchRaf = requestAnimationFrame(commitSearch);
      return;
    }
    searchRaf = requestAnimationFrame(commitSearch);
  }

  searchInput.addEventListener("compositionstart", () => { isComposing = true; });
  searchInput.addEventListener("compositionend", () => { isComposing = false; scheduleSearch(); });
  searchInput.addEventListener("input", scheduleSearch);
  searchClear.addEventListener("click", () => exitSearch(true));
  searchInput.addEventListener("keydown", e => { if(e.key === "Escape") exitSearch(true); });

  /* ---------- intent preloading ---------- */
  function preloadFromTarget(target){
    const a = target && target.closest && target.closest('a[href^="#/"]');
    if(!a) return;
    const href = a.getAttribute("href");
    if(href.startsWith("#/group/")){
      preloadGroupMembers(byId.get(safeDecode(href.slice(8))));
    } else if(href.startsWith("#/member/")){
      preloadMemberLarge(memberById.get(safeDecode(href.slice(9))));
    }
  }
  document.addEventListener("mouseover", e => {
    const a = e.target && e.target.closest && e.target.closest('a[href^="#/"]');
    if(!a || (e.relatedTarget && a.contains(e.relatedTarget))) return;
    preloadFromTarget(a);
  }, { passive: true });
  document.addEventListener("touchstart", e => preloadFromTarget(e.target), { passive: true });
  document.addEventListener("focusin", e => preloadFromTarget(e.target), { passive: true });

  /* ---------- navigation wiring ---------- */
  window.addEventListener("hashchange", () => {
    cancelAnimationFrame(searchRaf);
    const hash = normalizeHash(location.hash);
    if(!isSearchHash(hash)) prevHash = hash;
    closeDrawer();
    render();
    app.focus({preventScroll:true});   // move focus to fresh content for keyboard/SR users
  });

  const skipLink = document.querySelector(".skip-link");
  if(skipLink){
    skipLink.addEventListener("click", e => { e.preventDefault(); app.focus(); });
  }

  /* 招募橫幅「還有 N 席」展開/收合＋首頁重抽從缺專業卡包按鈕 */
  app.addEventListener("click", e => {
    if(e.target.closest && e.target.closest('[data-act="open-pack"]')){
      if(typeof window.openPopupAd === "function") window.openPopupAd();
      return;
    }
    const btn = e.target.closest && e.target.closest(".recruit-more");
    if(!btn) return;
    const banner = btn.closest(".recruit-banner");
    if(!banner) return;
    const open = banner.classList.toggle("recruit-open");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.textContent = open ? "收合" : "還有 " + banner.querySelectorAll(".recruit-chip.more").length + " 席";
  });

  /* ---------- sidebar / drawer wiring ---------- */
  buildSidebar();

  try { if(localStorage.getItem(COLLAPSE_KEY) === "1") document.body.classList.add("dir-collapsed"); } catch(_){}

  if(dirToggle) dirToggle.addEventListener("click", () => {
    document.body.classList.contains("dir-open") ? closeDrawer() : openDrawer();
  });
  if(dirBackdrop) dirBackdrop.addEventListener("click", closeDrawer);
  if(dirClose) dirClose.addEventListener("click", closeDrawer);
  if(dirNav) dirNav.addEventListener("click", e => {
    if(e.target.closest(".dir-item")) closeDrawer();   // picking a group closes the mobile drawer
  });
  if(dirCollapse) dirCollapse.addEventListener("click", () => {
    const c = document.body.classList.toggle("dir-collapsed");
    try { localStorage.setItem(COLLAPSE_KEY, c ? "1" : "0"); } catch(_){}
    dirCollapse.setAttribute("aria-label", c ? "展開分組列" : "縮小分組列");
    dirCollapse.setAttribute("title", c ? "展開分組列" : "縮小分組列");
  });
  document.addEventListener("keydown", e => { if(e.key === "Escape") closeDrawer(); });
  // leaving mobile widths must dismiss the drawer so its backdrop never lingers on desktop
  const mqDesktop = window.matchMedia("(min-width:901px)");
  (mqDesktop.addEventListener ? mqDesktop.addEventListener.bind(mqDesktop, "change")
    : mqDesktop.addListener.bind(mqDesktop))(e => { if(e.matches) closeDrawer(); });

  const footerFbWrap = document.getElementById("footer-fb-wrap");
  const footerFb = document.getElementById("footer-fb");
  const initFbUrl = typeof SITE !== "undefined" && /^https?:\/\/\S+$/.test(String(SITE.FACEBOOK_URL || "").trim()) ? String(SITE.FACEBOOK_URL).trim() : "";
  if(footerFbWrap && footerFb){
    if(initFbUrl) footerFb.href = initFbUrl;
    else footerFbWrap.remove();
  }

  const initHash = normalizeHash(location.hash);
  if(!isSearchHash(initHash)) prevHash = initHash;
  render();

  window.addEventListener("groups-updated", () => {
    rebuildIndexes();
    buildSidebar();
    render();
  });

  // 全站瀏覽量：每次開啟網站累計一次（Worker 尚未支援 /views 時靜默隱藏此格）
  bumpView("site").then(n => { siteViews = (n == null ? "failed" : n); updateSiteViewsUI(); });
})();
