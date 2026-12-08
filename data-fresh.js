/* 發布後立即生效 + 靜態頁快取追上機制。

   1. 即時層（<5 秒上線）：
      向 Cloudflare Worker 的 GET /live?v=<目前版本> 詢問是否有剛發布、Pages 尚未同步的
      最新名單（存放在 R2 live/snapshot.json）。若收到較新版本就直接更新全域 GROUPS、
      註冊 /live-img/ 暫時圖床並派發 "groups-updated" 事件，免重整即可就地換新。
   2. 退路（data-version.txt）：
      若 Worker 尚未支援 /live（回 405）、無網路、本機測試、或靜態站資料已追上，仍走原本
      no-store 讀取 data-version.txt 對比並於必要時換網址重載（保留 dv 兩道防打轉檢查）。 */
(function () {
  var tag = document.querySelector('script[src^="data.js"]');
  var mine = tag ? (tag.getAttribute("src").split("v=")[1] || "") : "";
  var LIVE_CACHE_KEY = "live-groups-v1";
  var LIVE_MAX_AGE_MS = 15 * 60 * 1000;

  window.__LIVE_IMAGES = new Set();
  window.__LIVE_VERSION = mine || "";
  window.__liveImgUrl = function (name) {
    if (!name || /^data:/i.test(name)) return "";
    if (!window.__LIVE_IMAGES || !window.__LIVE_IMAGES.has(name)) return "";
    var relay = (typeof SITE !== "undefined" && SITE && SITE.RELAY_URL) ? String(SITE.RELAY_URL).replace(/\/+$/, "") : "";
    return relay ? relay + "/live-img/" + encodeURIComponent(name) : "";
  };

  function applyLiveGroups(groups, version, liveImages) {
    if (typeof GROUPS !== "undefined" && Array.isArray(GROUPS) && Array.isArray(groups) && groups.length) {
      GROUPS.splice(0, GROUPS.length);
      for (var i = 0; i < groups.length; i++) GROUPS.push(groups[i]);
    }
    if (version) window.__LIVE_VERSION = version;
    window.__LIVE_IMAGES = new Set(Array.isArray(liveImages) ? liveImages : []);
  }

  try {
    var cachedRaw = sessionStorage.getItem(LIVE_CACHE_KEY);
    if (cachedRaw) {
      var cached = JSON.parse(cachedRaw);
      var age = cached ? (Date.now() - Number(cached.at || 0)) : Infinity;
      var sameBase = cached && mine && cached.base === mine;
      var adminFresh = cached && cached.fromAdmin && age < 120000;
      if (cached && age < LIVE_MAX_AGE_MS && Array.isArray(cached.groups) && cached.groups.length &&
          (!mine || cached.version !== mine) && (sameBase || adminFresh || !mine)) {
        applyLiveGroups(cached.groups, cached.version, cached.liveImages);
      } else if (cached && mine && cached.version === mine) {
        sessionStorage.removeItem(LIVE_CACHE_KEY);
      }
    }
  } catch (e) {}

  function checkStaticVersion() {
    if (!mine) return;   // 還沒蓋過版本戳(例如本機直接開檔),沒有可比的基準
    fetch("data-version.txt?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (text) {
        var latest = String(text || "").trim();
        if (!latest) return;
        if (!/^[A-Za-z0-9]{1,32}$/.test(latest)) return;   // 版本檔內容不對勁就不要拿去組網址
        if (latest === mine) {
          /* 版本對上了 → 把重載次數歸零。 */
          try { sessionStorage.removeItem("dv:n"); } catch (e) {}
          return;
        }
        var key = "dv:" + latest;
        try {
          if (sessionStorage.getItem(key)) return;              // ① 這個版本試過了
          var n = Number(sessionStorage.getItem("dv:n") || 0);
          if (n >= 2) return;                                   // ② 這個分頁已經重載夠多次了
          sessionStorage.setItem(key, "1");
          sessionStorage.setItem("dv:n", String(n + 1));
        } catch (e) { return; }   // 沒有 sessionStorage 就不重載,寧可慢一點也不要無限打轉
        /* 只換掉 v,其餘查詢參數原樣保留。 */
        var u = new URL(location.href);
        u.searchParams.set("v", latest);
        location.replace(u.href);
      })
      .catch(function () {});
  }

  var relayUrl = (typeof SITE !== "undefined" && SITE && SITE.RELAY_URL) ? String(SITE.RELAY_URL).replace(/\/+$/, "") : "";
  if (!relayUrl) {
    checkStaticVersion();
    return;
  }

  var qv = (window.__LIVE_VERSION && /^[A-Za-z0-9]{1,32}$/.test(window.__LIVE_VERSION)) ? window.__LIVE_VERSION : mine;
  fetch(relayUrl + "/live" + (qv ? "?v=" + encodeURIComponent(qv) : ""), { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (d && d.ok && d.live) {
        if (Array.isArray(d.liveImages)) window.__LIVE_IMAGES = new Set(d.liveImages);
        if (d.fresh === false && Array.isArray(d.groups) && d.groups.length) {
          applyLiveGroups(d.groups, d.version, d.liveImages);
          try {
            sessionStorage.setItem(LIVE_CACHE_KEY, JSON.stringify({
              version: d.version, base: mine, at: Date.now(),
              groups: d.groups, liveImages: d.liveImages || [],
            }));
          } catch (e) {}
          window.dispatchEvent(new CustomEvent("groups-updated", {
            detail: { version: d.version, liveImages: d.liveImages || [] },
          }));
          return;
        }
        if (d.fresh === true && d.version && mine && d.version === mine) {
          try { sessionStorage.removeItem(LIVE_CACHE_KEY); } catch (e) {}
        }
      }
      checkStaticVersion();
    })
    .catch(function () { checkStaticVersion(); });
})();
