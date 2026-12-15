/* 開站彈出廣告 — 內容全部讀 site-config.js 的 SITE.POPUP_AD,這支檔案不用動。
   設計原則(效能優先):
   • 以 defer 載入，手動抽卡與自動顯示時都能立即開啟——不等成員照片下載完(window load),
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

  // 「看過」的紀錄:換 id 就等於換一檔新廣告,所有人會再看到一次
  var key = "popup-ad-seen:" + (cfg.id || "default");
  var freq = cfg.frequency || "once";   // "once" 同一則只看一次 / "daily" 每天一次 / "session" 每次開瀏覽器一次 / "always" 每次進首頁都出現
  var store = null;
  try { store = freq === "session" ? sessionStorage : localStorage; } catch (e) {}
  function seen() {
    try {
      if (freq === "always") return false;
      var v = store && store.getItem(key);
      if (!v) return false;
      return freq === "daily" ? v === day : true;
    } catch (e) { return false; }
  }
  function markSeen() { try { store && store.setItem(key, day); } catch (e) {} }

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

  /* 抽卡:把所有從缺專業別洗成一副牌,每次發 n 張;「換一批」從剩下的牌繼續發,
     發完再重洗(避開眼前這幾張),讓人一直按也不會馬上看到重複的。 */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function buildDraw(body, pool, dlg) {
    var d = cfg.draw || {};
    var n = Math.max(1, Math.min(d.count || 3, pool.length));
    var deck = [], current = [];
    function next() {
      if (deck.length < n) {
        deck = shuffle(pool.filter(function (p) { return current.indexOf(p) < 0; }));
        if (deck.length < n) deck = shuffle(pool.slice());
      }
      current = deck.splice(0, n);
      return current;
    }
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

    var stage = el("div", "pad-stage");
    var grid = el("div", "pad-deck");
    grid.style.setProperty("--n", n);
    grid.style.setProperty("--c", (n - 1) / 2);
    grid.setAttribute("role", "list");
    var cards = [];
    for (var i = 0; i < n; i++) {
      var card = el("div", "pad-card");
      card.setAttribute("role", "listitem");
      card.style.setProperty("--i", i);
      var inner = el("div", "pad-card-in");
      var back = el("div", "pad-back");
      back.setAttribute("aria-hidden", "true");
      back.appendChild(el("b", "", "?"));
      back.appendChild(el("small", "", "從缺專業"));
      var front = el("div", "pad-front");
      var h = el("h3"), g = el("small");
      front.appendChild(el("span", "pad-tag", d.rareText || "✨ 稀有彩卡"));
      front.appendChild(h); front.appendChild(g);
      inner.appendChild(back); inner.appendChild(front);
      card.appendChild(inner);
      grid.appendChild(card);
      cards.push({ h: h, g: g, front: front });
    }
    // 卡包(純裝飾,螢幕閱讀器略過)
    var pack = el("div", "pad-pack");
    pack.setAttribute("aria-hidden", "true");
    var packBody = el("div", "pad-pack-body");
    packBody.appendChild(el("span", "", (typeof SITE !== "undefined" && SITE.ORG_NAME) || ""));
    packBody.appendChild(el("b", "", d.packTitle || "專業卡包"));
    packBody.appendChild(el("i", "", "從缺專業 ×" + n));
    pack.appendChild(el("div", "pad-pack-top"));
    pack.appendChild(packBody);
    pack.appendChild(el("div", "pad-burst"));
    stage.appendChild(grid);
    stage.appendChild(pack);
    body.appendChild(stage);
    // 彩蛋說明:先告訴大家有稀有卡,才會想多抽幾次
    var chanceCfg = typeof d.rareChance === "number" ? d.rareChance : 0.03;
    if (chanceCfg > 0) {
      var pct = Math.round(chanceCfg * 1000) / 10;
      body.appendChild(el("p", "pad-hint",
        String(d.hintText || "✨ 每張 {pct}% 機會抽到稀有彩卡,多抽幾次吧!").replace(/\{pct\}/g, pct)));
    }
    var luck = el("p", "pad-luck");
    body.appendChild(luck);
    var live = el("p", "sr-only");
    live.setAttribute("aria-live", "polite");
    live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)";
    body.appendChild(live);

    var acts = el("div", "pad-acts");
    var know = el("a", "pad-cta", d.knowText || "我認識!");
    know.target = "_blank"; know.rel = "noopener";
    var again = el("button", "pad-again", d.againText || "換一批");
    again.type = "button";
    acts.appendChild(know); acts.appendChild(again);

    var base = (typeof SITE !== "undefined" && SITE.SITE_BASE) || location.href.replace(/[^/]*$/, "");
    // 彩蛋:每張卡各自有 rareChance 的機率變成整張彩色的稀有卡(專業別不變,只是卡面特別)
    var chance = typeof d.rareChance === "number" ? d.rareChance : 0.03;
    var forceRare = /[?&]ad=rare(&|$)/.test(location.search);   // 網址 ?ad=rare:全部變彩卡,檢查樣式用
    var rareCount = 0;
    function fill(list) {
      rareCount = 0;
      list.forEach(function (p, i) {
        var rare = forceRare || Math.random() < chance;
        if (rare) rareCount++;
        cards[i].front.classList.toggle("pad-rare", rare);
        cards[i].h.textContent = p.name;
        cards[i].g.textContent = p.group;
      });
      var names = list.map(function (p) { return p.name; }).join("、");
      live.textContent = "抽到:" + names + (rareCount ? "。抽到稀有彩卡!" : "");
      var msg = String(d.shareText || "嗨!雲榮鑽石分會正在找「{items}」的專業夥伴,我第一個就想到你!每週例會歡迎來參訪:{url}")
        .replace(/\{items\}/g, names).replace(/\{url\}/g, base + (d.shareLink || "visitor.html"));
      know.href = "https://line.me/R/share?text=" + encodeURIComponent(msg);
    }
    var timers = [];
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    var FLIP = 620 + n * 150;   // 全部翻完需要的時間
    function setStage(cls) {
      stage.className = "pad-stage";
      void stage.offsetWidth;   // 強制重排,同一個 class 再加一次動畫才會重播
      if (cls) stage.className = "pad-stage " + cls;
    }
    function showLuck() {
      luck.textContent = rareCount ? (d.rareLuckText || "✨ 手氣太好,抽到稀有彩卡!") : "";
      luck.classList.toggle("on", !!rareCount);
    }
    // 整套開箱:卡包掉下 → 抖動 → 撕開 → 卡片飛出 → 依序翻面;done 在全部翻完後呼叫
    function openPack(done) {
      if (reduce) { setStage("st-deal"); grid.classList.add("pad-flip"); showLuck(); if (done) done(); return; }
      setStage("st-pack");
      later(function () { setStage("st-open"); }, 1050);
      later(function () { stage.className = "pad-stage st-open st-deal"; }, 1250);
      later(function () { grid.classList.add("pad-flip"); }, 1250 + 600 + n * 90);
      later(function () { showLuck(); if (done) done(); }, 1250 + 600 + n * 90 + FLIP);
    }
    fill(next());
    openPack();

    var busy = false;
    again.addEventListener("click", function () {
      if (busy) return;
      if (reduce) { fill(next()); showLuck(); return; }
      busy = true; again.disabled = true;
      luck.classList.remove("on");
      grid.classList.remove("pad-flip");          // 先依序翻回背面
      later(function () {
        setStage("");                              // 卡片收起來
        later(function () {
          fill(next());
          openPack(function () { busy = false; again.disabled = false; });   // 再開一包
        }, 260);
      }, FLIP);
    });
    dlg.addEventListener("close", function () { timers.forEach(clearTimeout); });
    know.addEventListener("click", function () { setTimeout(function () { dlg.close(); }, 0); });
    return { acts: acts, current: function () { return current; } };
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

    /* 抽卡版(mode:"draw"):三張卡先發牌、再依序翻面;「換一批」翻回背面換內容再翻開 */
    style.textContent +=
      ".pad-draw{width:min(600px,calc(100vw - 32px))}" +
      ".pad-draw .pad-body{padding:24px 24px 0;text-align:center}" +
      ".pad-draw .pad-t{margin:0 30px 6px;font-size:clamp(21px,3.2vw,26px)}" +
      ".pad-draw .pad-p{margin:0 0 18px}" +
      ".pad-deck{display:grid;grid-template-columns:repeat(var(--n,3),1fr);gap:clamp(8px,2vw,16px);margin:0 auto;max-width:520px}" +
      /* 卡包開箱:卡包掉下來 → 抖動 → 撕開封口、閃光 → 卡片從卡包中央飛到定位 → 依序翻面 */
      ".pad-stage{position:relative;max-width:520px;margin:0 auto}" +
      ".pad-card{perspective:900px;aspect-ratio:3/4;opacity:0;transform:scale(.5);transition:opacity .25s,transform .25s}" +
      ".st-deal .pad-card{opacity:1;transform:none;animation:pad-fly .6s cubic-bezier(.2,.9,.25,1.25) both;animation-delay:calc(var(--i)*90ms)}" +
      "@keyframes pad-fly{0%{opacity:0;transform:translate(calc((var(--c) - var(--i))*108%),18%) scale(.45) rotate(calc((var(--i) - var(--c))*-20deg))}" +
      "35%{opacity:1}100%{opacity:1;transform:none}}" +
      ".pad-pack{position:absolute;z-index:3;top:-4%;bottom:-4%;left:50%;width:min(46%,190px);margin-left:calc(min(46%,190px)/-2);pointer-events:none;opacity:0}" +
      ".st-pack .pad-pack{opacity:1;animation:pad-pack-in .5s cubic-bezier(.2,.9,.3,1.3) both,pad-shake .5s ease-in-out .55s both}" +
      "@keyframes pad-pack-in{from{opacity:0;transform:translateY(-70%) scale(.5) rotate(-12deg)}to{opacity:1;transform:none}}" +
      "@keyframes pad-shake{0%,100%{transform:none}20%{transform:rotate(-5deg) scale(1.03)}40%{transform:rotate(5deg) scale(1.05)}" +
      "60%{transform:rotate(-4deg) scale(1.06)}80%{transform:rotate(3deg) scale(1.08)}}" +
      ".pad-pack-top,.pad-pack-body{position:absolute;left:0;right:0;overflow:hidden;" +
      "background:linear-gradient(135deg,#7C0A1D,#C8102E 38%,#F04A63 50%,#C8102E 62%,#7C0A1D);box-shadow:0 14px 30px -10px rgba(124,10,29,.7)}" +
      ".pad-pack-top{top:0;height:16%;border-radius:12px 12px 0 0;border-bottom:2px dashed rgba(255,255,255,.7)}" +
      ".pad-pack-top::before,.pad-pack-body::after{content:'';position:absolute;left:0;right:0;height:7px;" +
      "background:repeating-linear-gradient(90deg,rgba(0,0,0,.22) 0 3px,transparent 3px 6px)}" +
      ".pad-pack-top::before{top:0}.pad-pack-body::after{bottom:0}" +
      ".pad-pack-body{top:16%;bottom:0;border-radius:0 0 12px 12px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-align:center;gap:4px}" +
      ".pad-pack-body::before{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.55) 50%,transparent 65%);" +
      "background-size:250% 100%;animation:pad-foil 1.6s linear infinite}" +
      "@keyframes pad-foil{from{background-position:150% 0}to{background-position:-100% 0}}" +
      ".pad-pack-body span{font-size:11px;letter-spacing:.2em;opacity:.9}" +
      ".pad-pack-body b{font-size:clamp(18px,4.6vw,24px);line-height:1.15;text-shadow:0 2px 8px rgba(0,0,0,.35)}" +
      ".pad-pack-body i{font-style:normal;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.2)}" +
      ".pad-burst{position:absolute;left:50%;top:16%;width:220%;aspect-ratio:1;margin-left:-110%;margin-top:-110%;border-radius:50%;opacity:0;" +
      "background:radial-gradient(circle,rgba(255,255,255,1) 0,rgba(255,236,170,.85) 18%,rgba(255,120,140,.35) 42%,transparent 66%)}" +
      ".st-open .pad-pack{animation:none;opacity:1}" +
      ".pad-deck{position:relative;z-index:1}.st-deal .pad-deck{z-index:4}" +
      ".st-open .pad-pack-top{animation:pad-tear .5s cubic-bezier(.3,.6,.4,1) both}" +
      "@keyframes pad-tear{to{transform:translate(-40%,-140%) rotate(-28deg);opacity:0}}" +
      ".st-open .pad-burst{animation:pad-burst .7s ease-out both}" +
      "@keyframes pad-burst{0%{opacity:0;transform:scale(.1)}30%{opacity:1}100%{opacity:0;transform:scale(1.3)}}" +
      ".st-open .pad-pack-body{animation:pad-sink .55s ease-in .18s both}" +
      "@keyframes pad-sink{to{transform:translateY(55%) scale(.9);opacity:0}}" +
      /* 稀有彩卡:整張彩虹全像,會流動、發光,還有角標 */
      ".pad-tag{display:none}" +
      ".pad-front.pad-rare{padding:24px 6px 20px;border:2px solid #fff;color:#fff;background:linear-gradient(115deg,#ff5f6d,#ffc371,#5ee7a0,#4facfe,#a66cff,#ff6fd8,#ff5f6d);" +
      "background-size:300% 300%;animation:pad-holo 3s linear infinite;box-shadow:0 0 0 2px #FFD76A,0 0 26px 4px rgba(255,200,90,.75)}" +
      "@keyframes pad-holo{from{background-position:0% 50%}to{background-position:300% 50%}}" +
      ".pad-front.pad-rare h3{color:#fff;text-shadow:0 2px 6px rgba(80,0,60,.55)}" +
      ".pad-front.pad-rare small{background:rgba(255,255,255,.92);color:#7C0A1D}" +
      ".pad-front.pad-rare .pad-tag{display:block;position:absolute;top:6px;left:50%;transform:translateX(-50%);white-space:nowrap;" +
      "padding:2px 8px;border-radius:999px;background:#1B1C22;color:#FFD76A;font-size:clamp(9.5px,2.3vw,11px);font-weight:800;letter-spacing:.04em}" +
      ".pad-flip .pad-front.pad-rare::after{content:'✦  ✧  ✦';position:absolute;inset:auto 0 3%;text-align:center;color:#fff;font-size:12px;" +
      "letter-spacing:.3em;animation:pad-twinkle 1.2s ease-in-out infinite alternate}" +
      "@keyframes pad-twinkle{from{opacity:.35;transform:scale(.9)}to{opacity:1;transform:scale(1.1)}}" +
      ".pad-hint{display:table;margin:12px auto 0;padding:5px 12px;border-radius:14px;background:#FFF8EB;border:1px solid #F0D9A8;" +
      "color:#8A6116;font-size:13.5px;font-weight:700;line-height:1.4}" +
      ".pad-luck:empty{display:none}.pad-luck{margin:12px 0 0;font-weight:800;color:#A50D26;opacity:0;transition:opacity .3s}" +
      ".pad-luck.on{opacity:1}" +
      ".pad-card-in{position:relative;width:100%;height:100%;transform-style:preserve-3d;" +
      "transition:transform .62s cubic-bezier(.3,.7,.2,1.15);transition-delay:calc(var(--i)*150ms)}" +
      ".pad-flip .pad-card-in{transform:rotateY(180deg)}" +
      ".pad-back,.pad-front{position:absolute;inset:0;border-radius:14px;backface-visibility:hidden;-webkit-backface-visibility:hidden;" +
      "display:flex;flex-direction:column;align-items:center;justify-content:center;padding:10px 8px}" +
      ".pad-back{background:radial-gradient(circle at 30% 20%,#E8324F,#C8102E 45%,#7C0A1D);color:#fff;" +
      "box-shadow:0 8px 20px -8px rgba(124,10,29,.6),inset 0 0 0 3px rgba(255,255,255,.25),inset 0 0 0 7px #C8102E,inset 0 0 0 8px rgba(255,255,255,.35)}" +
      ".pad-back b{font-size:clamp(30px,7vw,44px);line-height:1;text-shadow:0 2px 6px rgba(0,0,0,.3)}" +
      ".pad-back small{margin-top:8px;font-size:11px;letter-spacing:.18em;opacity:.85}" +
      ".pad-front{transform:rotateY(180deg);background:linear-gradient(170deg,#fff,#FDF3F5);border:2px solid #F3C4CD;" +
      "box-shadow:0 10px 24px -10px rgba(200,16,46,.45)}" +
      ".pad-front h3{margin:0;font-size:clamp(15px,3.6vw,19px);font-weight:800;line-height:1.35;color:#1B1C22;word-break:break-word}" +
      ".pad-front small{margin-top:8px;padding:2px 8px;border-radius:999px;background:#C8102E;color:#fff;font-size:clamp(10.5px,2.4vw,12px);font-weight:700}" +
      ".pad-front::before{content:'';position:absolute;inset:0;border-radius:12px;pointer-events:none;" +
      "background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.85) 48%,transparent 66%);background-size:250% 100%;background-position:150% 0;opacity:0}" +
      ".pad-flip .pad-front::before{animation:pad-shine .9s ease-out both;animation-delay:calc(var(--i)*150ms + .45s)}" +
      "@keyframes pad-shine{0%{opacity:1;background-position:150% 0}100%{opacity:0;background-position:-60% 0}}" +
      ".pad-acts{display:flex;gap:10px;justify-content:center;max-width:420px;margin:0 auto}" +
      ".pad-acts .pad-cta{flex:1.4;margin:0;background:#06C755}" +
      ".pad-acts .pad-cta:hover{background:#05A847}" +
      ".pad-again{flex:1;border:2px solid #C8102E;border-radius:999px;background:#fff;color:#C8102E;font-weight:700;font-size:16px;line-height:1;font-family:inherit;cursor:pointer;padding:10px 12px}" +
      ".pad-again:hover{background:#FDF3F5}.pad-again:disabled{opacity:.5;cursor:default}" +
      ".pad-draw .pad-foot{position:static;background:none;padding:18px 0 20px}" +
      ".pad-self{display:inline-block;margin-top:14px;color:#C8102E;font-size:14px;font-weight:700;text-decoration:none}" +
      "@media (max-width:420px){.pad-draw .pad-body{padding:20px 14px 0}.pad-acts .pad-cta,.pad-again{font-size:15px}}" +
      "@media (prefers-reduced-motion:reduce){.pad-card,.st-deal .pad-card,.pad-flip .pad-front::before,.pad-front.pad-rare,.pad-flip .pad-front.pad-rare::after{animation:none}.pad-card,.pad-card-in{transition:none}.pad-pack{display:none}}";
    document.head.appendChild(style);

    var cats = categories();
    var pool = [];
    cats.forEach(function (c) { c.items.forEach(function (it) { pool.push({ name: it, group: c.title || "" }); }); });
    var drawMode = cfg.mode === "draw" && pool.length > 0;
    var dlg = el("dialog", drawMode ? "pad pad-draw" : cats.length ? "pad pad-wide" : "pad");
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
    if (drawMode) {
      var drawUI = buildDraw(body, pool, dlg);
    } else if (cats.length) {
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
    if (drawMode) {
      foot.appendChild(drawUI.acts);
      if (cfg.link && cfg.linkText) {
        var self = el("a", "pad-self", cfg.linkText);
        self.href = cfg.link;
        self.addEventListener("click", function () { dlg.close(); });
        foot.appendChild(self);
      }
    } else if (cfg.link && cfg.linkText) {
      var cta = el("a", "pad-cta", cfg.linkText);
      cta.href = cfg.link;
      if (/^https?:/i.test(cfg.link)) { cta.target = "_blank"; cta.rel = "noopener"; }
      cta.addEventListener("click", function () { dlg.close(); });
      foot.appendChild(cta);
    }
    dlg.appendChild(body);

    close.addEventListener("click", function () { dlg.close(); });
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
  window.openPopupAd = show;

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
  if (!force && (cfg.autoOpen === false || seen())) return;

  // defer 腳本執行時 HTML 已解析完、名錄也已畫出,直接顯示;delayMs 只在想刻意晚一點時才設
  var delay = typeof cfg.delayMs === "number" ? cfg.delayMs : 0;
  if (delay > 0) setTimeout(function () {
    if (/^#?\/?$/.test(location.hash)) show();
  }, delay);
  else show();
})();
