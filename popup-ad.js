/* 開站彈出廣告 — 內容全部讀 site-config.js 的 SITE.POPUP_AD,這支檔案不用動。
   設計原則(效能優先):
   • 以 defer 載入、等頁面 load 完再延遲顯示,不擋名錄的首次繪製。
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
  var qs = location.search;
  if (/[?&]noad\b/.test(qs)) return;
  var force = /[?&]ad\b/.test(qs);

  // 「看過」的紀錄:換 id 就等於換一檔新廣告,所有人會再看到一次
  var key = "popup-ad-seen:" + (cfg.id || "default");
  var freq = cfg.frequency || "daily";   // "daily" 每天一次 / "session" 每次開瀏覽器一次 / "once" 只出現一次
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
      ".pad-x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:999px;" +
      "background:rgba(255,255,255,.92);color:#1B1C22;font-size:22px;line-height:1;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.18)}" +
      ".pad-x:hover{background:#fff}" +
      ".pad-img{display:block;width:100%;height:auto;background:#F3F4F6}" +
      ".pad-body{padding:22px 22px 20px}" +
      ".pad-t{margin:0 40px 8px 0;font-size:20px;font-weight:800;line-height:1.35}" +
      ".pad-img+.pad-body .pad-t{margin-right:0}" +
      ".pad-p{margin:0 0 18px;color:#4A4D57;font-size:15px;line-height:1.65;white-space:pre-line}" +
      ".pad-cta{display:block;text-align:center;padding:12px 16px;border-radius:999px;background:#C8102E;color:#fff;" +
      "font-weight:700;font-size:16px;text-decoration:none}" +
      ".pad-cta:hover{background:#A50D26}" +
      ".pad-skip{display:block;margin:12px auto 0;border:0;background:none;color:#6E727E;font-size:13.5px;cursor:pointer;" +
      "text-decoration:underline;text-underline-offset:3px;font-family:inherit}";
    document.head.appendChild(style);

    var dlg = el("dialog", "pad");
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
    var title = el("h2", "pad-t", cfg.title || "");
    title.id = "pad-title";
    body.appendChild(title);
    if (cfg.text) body.appendChild(el("p", "pad-p", cfg.text));
    if (cfg.link && cfg.linkText) {
      var cta = el("a", "pad-cta", cfg.linkText);
      cta.href = cfg.link;
      if (/^https?:/i.test(cfg.link)) { cta.target = "_blank"; cta.rel = "noopener"; }
      cta.addEventListener("click", function () { dlg.close(); });
      body.appendChild(cta);
    }
    var skip = el("button", "pad-skip", freq === "daily" ? "今天不再顯示" : "關閉");
    skip.type = "button";
    body.appendChild(skip);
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

  var delay = typeof cfg.delayMs === "number" ? cfg.delayMs : 1200;
  function schedule() { setTimeout(show, delay); }
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
})();
