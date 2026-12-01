/* 開站彈出廣告 — 內容全部讀 site-config.js 的 SITE.POPUP_AD,這支檔案不用動。
   設計原則(效能優先):
   • 以 defer 載入,HTML 解析完就立刻顯示——不等成員照片下載完(window load),
     照片多、手機網路慢時 load 會拖好幾秒,廣告就跟著晚出現。
   • 沒啟用、不在檔期、今天已看過 → 什麼都不建,零 DOM、零圖片下載。
   • 圖片只在真的要彈出時才下載。
   • 用原生 <dialog>:Esc 關閉、焦點鎖定、螢幕閱讀器朗讀都由瀏覽器處理。 */
(function () {
  "use strict";
  var cfg = (typeof SITE !== "undefined" && SITE.POPUP_AD) || null;
  if (!cfg || !cfg.enabled) return;

  // 今天的日期(本地時區),格式 YYYY-MM-DD,用來比對檔期與「每天一次」
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  var day = today();
  if (cfg.startDate && day < cfg.startDate) return;
  if (cfg.endDate && day > cfg.endDate) return;

  // 網址帶 ?noad 可暫時關掉(例如會議投影時);?ad 可強制顯示(檢查內容用)
  // 參數要整個字比對(?ad、?ad=1、&ad&),避免 ?ad-campaign=… 之類的網址也被當成強制顯示
  var qs = location.search;
  if (/[?&]noad(=|&|$)/.test(qs)) return;
  var force = /[?&]ad(=|&|$)/.test(qs);

  // 只在名錄首頁出現。別人分享的個人連結(#/member/…)、從 Google 個人頁按「在名錄中查看」、
  // 從參訪頁點進某一組(#/group/…)的人,是來找特定的人或組,廣告擋在前面只會礙事。
  if (!/^#?\/?$/.test(location.hash)) return;

  // 「看過」的紀錄:換 id 就等於換一檔新廣告,所有人會再看到一次
  var key = "popup-ad-seen:" + (cfg.id || "default");
  var freq = cfg.frequency || "once";   // "once" 同一則只看一次 / "daily" 每天一次 / "session" 每次開瀏覽器一次
  var store = null;
  try { store = freq === "session" ? sessionStorage : localStorage; } catch (e) {}
  function seen() {
    try {
      var v = store && store.getItem(key);
      if (!v) return false;
      return freq === "daily" ? v === day : true;
    } catch (e) { return false; }
  }
  function markSeen() { try { store && store.setItem(key, day); } catch (e) {} }
  if (!force && seen()) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  /* 專業別清單的來源:
     • categories: "groups" → 直接讀名錄 data.js 各組的「招募項目」(產業小組圖用的同一份),
       後台改了招募項目、自動同步後,廣告就跟著變,不用再手動對一次。
     • categories: [ {title, items}, ... ] → 手寫清單(特殊檔期用)。 */
  function clean(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var t = String(x == null ? "" : x).trim();
      if (t && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  }
  function categories() {
    var src = cfg.categories;
    if (src === "groups") {
      if (typeof GROUPS === "undefined" || !Array.isArray(GROUPS)) return [];
      src = GROUPS.map(function (g) {
        return { title: [g.code, g.name].filter(Boolean).join(" "), items: g.recruiting };
      });
    }
    if (!Array.isArray(src)) return [];
    return src.map(function (c) { return { title: c && c.title, items: clean(c && c.items) }; })
      .filter(function (c) { return c.items.length; });
  }

  function build() {
    if (typeof HTMLDialogElement === "undefined") return null;   // 極舊瀏覽器:不顯示就好

    var style = el("style");
    style.textContent =
      ".pad{border:0;padding:0;border-radius:20px;width:min(420px,calc(100vw - 32px));max-height:calc(100dvh - 32px);" +
      "overflow:auto;box-shadow:0 24px 60px -12px rgba(27,28,34,.35);background:#fff;color:#1B1C22}" +
      ".pad::backdrop{background:rgba(27,28,34,.55)}" +
      ".pad[open]{animation:pad-in .22s cubic-bezier(.2,.7,.3,1)}" +
      "@keyframes pad-in{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}" +
      "@media (prefers-reduced-motion:reduce){.pad[open]{animation:none}}" +
      ".pad-x{position:sticky;top:10px;z-index:2;display:block;margin:10px 10px -46px auto;width:36px;height:36px;border:0;border-radius:999px;" +
      "background:rgba(255,255,255,.92);color:#1B1C22;font-size:22px;line-height:1;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.18)}" +
      ".pad-x:hover{background:#fff}" +
      ".pad-img{display:block;width:100%;height:auto;background:#F3F4F6}" +
      ".pad-body{padding:22px 22px 4px}" +
      ".pad-t{margin:0 40px 8px 0;font-size:20px;font-weight:800;line-height:1.35}" +
      ".pad-img+.pad-body .pad-t{margin-right:0}" +
      ".pad-p{margin:0;color:#4A4D57;font-size:15px;line-height:1.65;white-space:pre-line}" +
      ".pad-cta{display:block;text-align:center;padding:12px 16px;border-radius:999px;background:#C8102E;color:#fff;" +
      "font-weight:700;font-size:16px;text-decoration:none}" +
      ".pad-cta:hover{background:#A50D26}" +
      ".pad-skip{display:block;margin:12px auto 0;border:0;background:none;color:#6E727E;font-size:13.5px;cursor:pointer;" +
      "text-decoration:underline;text-underline-offset:3px;font-family:inherit}" +
      /* 專業別清單版:電腦版加寬成多欄,手機版單欄捲動;按鈕固定在底部,捲到哪都按得到 */
      ".pad-wide{width:min(920px,calc(100vw - 32px))}" +
      ".pad-wide .pad-body{padding:26px 28px 0}" +
      ".pad-wide .pad-t{font-size:clamp(20px,2.6vw,26px);text-align:center;margin:0 36px 6px}" +
      ".pad-wide .pad-p{text-align:center;margin-bottom:18px}" +
      ".pad-kick{display:block;width:max-content;margin:0 auto 10px;padding:4px 12px;border-radius:999px;background:#FDF3F5;color:#C8102E;" +
      "font-size:12.5px;font-weight:800;letter-spacing:.08em}" +
      ".pad-cats{columns:3 250px;column-gap:16px}" +
      ".pad-cat{break-inside:avoid;margin:0 0 14px;padding:12px 14px 10px;border:1px solid #EAEBEF;border-radius:14px;background:#F8F8F9}" +
      ".pad-cat h3{margin:0 0 8px;font-size:15px;font-weight:800;color:#A50D26}" +
      ".pad-cat ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}" +
      ".pad-cat li{padding:4px 10px;border-radius:999px;background:#fff;border:1px solid #F3C4CD;font-size:14px;line-height:1.45}" +
      ".pad-foot{position:sticky;bottom:0;background:linear-gradient(rgba(255,255,255,0),#fff 14px);padding:18px 0 16px}" +
      ".pad-wide .pad-cta{max-width:360px;margin:0 auto}" +
      "@media (max-width:560px){.pad-wide .pad-body{padding:22px 16px 0}.pad-wide .pad-t{margin:0 40px 6px 0;text-align:left}" +
      ".pad-wide .pad-p{text-align:left}.pad-kick{margin-left:0}.pad-cat{padding:10px 12px 9px;margin-bottom:10px}.pad-cat ul{gap:5px}.pad-cat li{font-size:13.5px;padding:3px 9px}}";
    document.head.appendChild(style);

    var cats = categories();
    var dlg = el("dialog", cats.length ? "pad pad-wide" : "pad");
    dlg.setAttribute("aria-labelledby", "pad-title");

    var close = el("button", "pad-x", "×");
    close.type = "button";
    close.setAttribute("aria-label", "關閉廣告");

    dlg.appendChild(close);   // 放最前面:打開時焦點落在「關閉」,不會誤觸廣告連結

    if (cfg.image) {
      var img = el("img", "pad-img");
      img.src = cfg.image;
      img.alt = cfg.imageAlt || "";
      img.decoding = "async";
      // 圖片本身可點(有連結時)
      if (cfg.link) {
        var a = el("a");
        a.href = cfg.link;
        if (/^https?:/i.test(cfg.link)) { a.target = "_blank"; a.rel = "noopener"; }
        a.appendChild(img);
        a.addEventListener("click", function () { dlg.close(); });
        dlg.appendChild(a);
      } else {
        dlg.appendChild(img);
      }
    }

    var body = el("div", "pad-body");
    if (cfg.kicker) body.appendChild(el("span", "pad-kick", cfg.kicker));
    var title = el("h2", "pad-t", cfg.title || "");
    title.id = "pad-title";
    body.appendChild(title);
    var total = cats.reduce(function (n, c) { return n + c.items.length; }, 0);
    if (cfg.text) body.appendChild(el("p", "pad-p", String(cfg.text).replace(/\{count\}/g, total)));
    if (cats.length) {
      var grid = el("div", "pad-cats");
      cats.forEach(function (c) {
        var box = el("section", "pad-cat");
        if (c.title) box.appendChild(el("h3", "", c.title));
        var ul = el("ul");
        c.items.forEach(function (it) { ul.appendChild(el("li", "", it)); });
        box.appendChild(ul);
        grid.appendChild(box);
      });
      body.appendChild(grid);
    }
    var foot = el("div", "pad-foot");
    body.appendChild(foot);
    if (cfg.link && cfg.linkText) {
      var cta = el("a", "pad-cta", cfg.linkText);
      cta.href = cfg.link;
      if (/^https?:/i.test(cfg.link)) { cta.target = "_blank"; cta.rel = "noopener"; }
      cta.addEventListener("click", function () { dlg.close(); });
      foot.appendChild(cta);
    }
    var skip = el("button", "pad-skip", freq === "daily" ? "今天不再顯示" : "不再顯示");
    skip.type = "button";
    foot.appendChild(skip);
    dlg.appendChild(body);

    close.addEventListener("click", function () { dlg.close(); });
    skip.addEventListener("click", function () { dlg.close(); });
    // 點遮罩(對話框外)也關閉
    dlg.addEventListener("click", function (e) {
      if (e.target !== dlg) return;
      var r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    });
    dlg.addEventListener("close", function () {
      markSeen();
      setTimeout(function () { dlg.remove(); style.remove(); }, 0);
    });

    document.body.appendChild(dlg);
    return dlg;
  }

  function show() {
    // 另一個對話框(例如 QR)已開著就別疊上去
    if (document.querySelector("dialog[open]")) return;
    var dlg = build();
    if (!dlg) return;
    dlg.showModal();
    // 一出現就算看過:就算使用者直接關分頁,今天也不會再被打擾
    markSeen();
  }

  // defer 腳本執行時 HTML 已解析完、名錄也已畫出,直接顯示;delayMs 只在想刻意晚一點時才設
  var delay = typeof cfg.delayMs === "number" ? cfg.delayMs : 0;
  if (delay > 0) setTimeout(show, delay); else show();
})();
