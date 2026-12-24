/* 流量分析(Google Analytics 4)— 量「多少人來、從哪來、看多久、按了什麼」。
   ⚠ site-config.js 的 GA4_ID 留空時,這支檔案什麼都不做、也不下載任何東西。
   ID 的來源:頁面先載入 site-config.js 時讀 SITE.GA4_ID;m/ 夥伴頁不載入 site-config,
   由產生器把 ID 寫在 <script data-ga4="G-…"> 上。

   送出的事件(到 GA4「報表 › 互動 › 事件」看):
   • page_view          每一頁。首頁的 #/member/<id> 會被換成虛擬路徑 /member-directory/member/<id>,
                        否則 GA 會把所有夥伴內頁都算成同一個「首頁」。
   • engaged_3min       同一個分頁裡,畫面在前景累計滿 3 分鐘(跨頁累加)——每次造訪最多一次。
                        到 GA4 把它標成「關鍵事件」,就能直接看到「看超過 3 分鐘的人數」。
   • view_search_results 只統計搜尋次數，不傳關鍵字
   • website_click      點夥伴的公司網站
   • save_contact       存入通訊錄
   • share              複製連結 / 原生分享 / QR / 貼文卡
   • visitor_intent     點「報名參訪」連結。報名頁和後台不載入分析程式
   • ad_line_share      彈出廣告的「我認識!傳 LINE」

   不想把自己算進去(例如每天開後台檢查的組長):網址加 ?notrack 一次,這台瀏覽器之後都不再送;
   可在隱私與資料使用頁按鈕恢復。 */
(function(){
  "use strict";
  var me = document.currentScript;
  /* site-config.js 用 const SITE 宣告:是全域名稱但不在 window 上,所以用 typeof 檢查 */
  var id = (me && me.getAttribute("data-ga4")) || (typeof SITE !== "undefined" && SITE && SITE.GA4_ID) || "";
  if(!/^G-[A-Z0-9]{4,20}$/.test(id)) return;

  if(/\/(?:visitor|admin|privacy)\.html$/i.test(location.pathname)) return;
  if(navigator.globalPrivacyControl === true || navigator.doNotTrack === "1") return;
  var NOTRACK = "md_notrack";
  try{
    var q = location.search;
    if(/[?&]notrack(=|&|$)/.test(q)){ localStorage.setItem(NOTRACK, "1"); return; }
    if(localStorage.getItem(NOTRACK) === "1") return;
  }catch(e){ return; }

  // 任意連結不能重新開啟已關閉的追蹤。另一分頁選擇停用時，本頁也立即停止。
  window.addEventListener("storage",function(e){
    if(e.key === NOTRACK && e.newValue === "1") window["ga-disable-" + id] = true;
  });
  window.dataLayer = window.dataLayer || [];
  function gtag(){ window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());
  /* 自己送 page_view(見下方),才能把 #/member/<id> 換成看得懂的路徑 */
  // 每一個事件都沿用去除查詢參數、片段及姓名的頁面資訊。
  var plainPath = location.origin + location.pathname;
  var source = "";
  try{ if(document.referrer) source = new URL(document.referrer).origin + "/"; }catch(e){}
  gtag("config", id, {
    send_page_view:false, page_location:plainPath, page_referrer:source, page_title:"雲榮會員名錄",
    allow_google_signals:false, allow_ad_personalization_signals:false,
  });
  var s = document.createElement("script");
  s.async = true;
  s.referrerPolicy = "no-referrer";
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
  document.head.appendChild(s);

  /* 給其他頁面程式用的單一入口(沒裝 GA 時不存在,呼叫端要先檢查) */
  function track(name, params){
    if(window["ga-disable-" + id]) return;
    var fields = Object.assign({page_location:lastLoc || plainPath, page_title:"雲榮會員名錄", page_referrer:source}, params);
    try{ gtag("event", name, fields); }catch(e){}
  }

  /* ── 頁面瀏覽 ─────────────────────────────────────────── */
  function knownRoute(){
    var h = location.hash.match(/^#\/(member|group|food)(?:\/([A-Za-z0-9_-]{1,64}))?$/);
    if(!h || typeof GROUPS === "undefined" || !Array.isArray(GROUPS)) return "";
    if(h[1] === "food" && !h[2]) return "food";
    if(!h[2]) return "";
    var known = GROUPS.some(function(g){
      return h[1] === "member" ? g.members.some(function(m){ return m.id === h[2]; }) : g.id === h[2];
    });
    return known ? h[1] + "/" + h[2] : "";
  }
  function currentMember(){
    var route = knownRoute();
    if(route.startsWith("member/")) return route.slice(7);
    return (me && me.getAttribute("data-member")) || "";
  }
  function isSearch(){ return location.hash.indexOf("#/search/") === 0; }
  var lastLoc = "";
  function sendPageView(){
    var loc = location.origin + location.pathname;
    // 只把名錄路由當換頁，專題的段落連結與報名區錨點仍是同一頁。
    var route = knownRoute();
    if(route){
      loc = location.origin + location.pathname.replace(/index\.html$/, "") + route.replace(/[?#].*$/, "");
    }
    if(loc === lastLoc) return;
    lastLoc = loc;
    var params = { page_location: loc, page_title: currentMember() ? "雲榮夥伴介紹" : "雲榮會員名錄" };
    var mid = currentMember();
    if(mid) params.member_id = mid;
    track("page_view", params);
  }
  var searchTimer = null;
  function onRoute(){
    clearTimeout(searchTimer);
    if(isSearch()){
      searchTimer = setTimeout(function(){
        if(isSearch() && location.hash.length > "#/search/".length) track("view_search_results");
      }, 1500);
      return;
    }
    /* app.js 換頁後才改 document.title,等它一拍 */
    setTimeout(function(){ if(!isSearch()) sendPageView(); }, 50);
  }
  window.addEventListener("hashchange", onRoute);
  onRoute();

  /* ── 看滿 3 分鐘 ───────────────────────────────────────
     只算畫面在前景的時間(切到別的 App、鎖螢幕不算),同一分頁跨頁累加。 */
  var KEY_MS = "md_eng_ms", KEY_SENT = "md_eng_3min";
  var GOAL_MS = 180000, TICK = 5000;
  var mem = { ms: 0, sent: false };
  function load(){ try{ mem.ms = +sessionStorage.getItem(KEY_MS) || 0; mem.sent = sessionStorage.getItem(KEY_SENT) === "1"; }catch(e){} }
  function save(){ try{ sessionStorage.setItem(KEY_MS, String(mem.ms)); if(mem.sent) sessionStorage.setItem(KEY_SENT, "1"); }catch(e){} }
  load();
  if(!mem.sent){
    var timer = setInterval(function(){
      if(document.visibilityState !== "visible") return;
      load();                       // 同時開兩個本站分頁也不會重複算太多
      mem.ms += TICK;
      if(mem.ms >= GOAL_MS && !mem.sent){
        mem.sent = true;
        track("engaged_3min", { member_id: currentMember() || undefined });
        clearInterval(timer);
      }
      save();
    }, TICK);
  }

  /* ── 點擊 ─────────────────────────────────────────────── */
  var SHARE_IDS = { "share-copy": "copy_link", "share-native": "native", "share-qr-btn": "qr" };
  document.addEventListener("click", function(e){
    var el = e.target && e.target.closest ? e.target.closest("a,button") : null;
    if(!el) return;
    var mid = currentMember() || undefined;
    if(el.id === "share-vcard"){ track("save_contact", { member_id: mid }); return; }
    if(SHARE_IDS[el.id]){ track("share", { method: SHARE_IDS[el.id], member_id: mid }); return; }
    var href = el.tagName === "A" ? (el.getAttribute("href") || "") : "";
    if(!href) return;
    if(/^spotlight\.html/.test(href)){ track("share", { method: "post_card", member_id: mid }); return; }
    if(/line\.me\/R\/share/.test(href)){ track("ad_line_share", {}); return; }
    if(/visitor\.html/.test(href)){ track("visitor_intent", { member_id: mid }); return; }
    var url;
    try{ url = new URL(href, location.href); }catch(err){ return; }
    if(/^https?:$/.test(url.protocol) && url.host !== location.host){
      track("website_click", { member_id: mid, link_domain: url.host });
    }
  }, true);
})();
