/* 首頁彈出式廣告。內容與開關在 site-config.js 的 SITE.POPUP_AD。

   設計取捨:
   - 頁面畫完、再等 delayMs 才跳:不跟名錄內容搶頻寬,不拖慢首屏。
   - 用原生 <dialog>.showModal():焦點鎖定、Esc 關閉、螢幕閱讀器朗讀都由瀏覽器負責。
   - 關掉後 showAgainHours 小時內不再出現(存在 localStorage;無痕模式存不了就每次都出現,
     但仍然一次開啟只跳一次)。網址帶 ?noad 可以跳過(截圖、測試用)。 */
(function () {
  var cfg = (typeof SITE !== "undefined" && SITE.POPUP_AD) || null;
  if (!cfg || !cfg.enabled || !(cfg.title || cfg.text || cfg.image)) return;
  if (/[?&]noad\b/.test(location.search)) return;
  if (typeof HTMLDialogElement === "undefined") return;   // 太舊的瀏覽器就不打擾

  var KEY = "popup-ad-closed-at";
  var hours = Number(cfg.showAgainHours) || 0;
  try {
    var last = Number(localStorage.getItem(KEY) || 0);
    if (hours > 0 && last && Date.now() - last < hours * 3600e3) return;
  } catch (e) {}

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) {
    u = String(u || "").trim();
    if (/^https:\/\//i.test(u)) return u;
    if (/^[A-Za-z0-9_.\/-][^:]*$/.test(u)) return u;   // 站內相對路徑(不得含協定)
    return "";
  }
  function imageUrl(u) {
    u = String(u || "").trim();
    if (!u) return "";
    if (/^https:\/\//i.test(u)) return u;
    return /^[A-Za-z0-9_.-]+$/.test(u) ? "images/" + u : "";
  }

  function show() {
    var href = safeUrl(cfg.ctaUrl);
    var img = imageUrl(cfg.image);
    var d = document.createElement("dialog");
    d.className = "popup-ad";
    d.setAttribute("aria-labelledby", "popup-ad-title");
    d.innerHTML =
      '<button class="popup-ad-close" type="button" aria-label="關閉廣告">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>' +
      "</button>" +
      (img ? '<img class="popup-ad-img" src="' + esc(img) + '" alt="">' : "") +
      '<div class="popup-ad-body">' +
        '<h2 class="popup-ad-title" id="popup-ad-title">' + esc(cfg.title) + "</h2>" +
        (cfg.text ? '<p class="popup-ad-text">' + esc(cfg.text) + "</p>" : "") +
        (href && cfg.ctaText ? '<a class="popup-ad-cta" href="' + esc(href) + '"' + (/^https:/i.test(href) ? ' target="_blank" rel="noopener"' : "") + ">" + esc(cfg.ctaText) + "</a>" : "") +
        '<button class="popup-ad-later" type="button">先看看名錄</button>' +
      "</div>";
    function close() { if (d.open) d.close(); }
    d.addEventListener("close", function () {
      try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
      d.remove();
    });
    d.addEventListener("click", function (e) {
      if (e.target === d) close();   // 點遮罩(dialog 本體外框)關閉
      else if (e.target.closest(".popup-ad-close, .popup-ad-later, .popup-ad-cta")) close();
    });
    document.body.appendChild(d);
    d.showModal();
  }

  function schedule() { setTimeout(show, Math.max(0, Number(cfg.delayMs) || 0)); }
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
})();
