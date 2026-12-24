(function(){
  "use strict";
  if(window.top !== window.self){
    var card = document.getElementById("cta");
    var standalone = document.createElement("a");
    standalone.href = "visitor.html#cta";
    standalone.target = "_blank";
    standalone.rel = "noopener noreferrer";
    standalone.textContent = "請在獨立分頁填寫參訪報名";
    card.replaceChildren(standalone);
    return;
  }

  /* ── 頁面設定(網管維護)──
     報名表單網址放在 site-config.js(與後台的兩個 Google 連結同一份);
     例會時間、地點與參訪指南共用。 */
  var VISITOR = {
    formUrl: SITE.VISITOR_FORM_URL || "",
    meetTime: SITE.MEETING_TIME,
    meetPlace: SITE.MEETING_PLACE,
  };
  var fbUrl = /^https?:\/\/\S+$/.test(String(SITE.FACEBOOK_URL || "").trim()) ? String(SITE.FACEBOOK_URL).trim() : "";
  [["v-fb-note-wrap", "v-fb-note"], ["v-fb-foot-wrap", "v-fb-foot"]].forEach(function(ids){
    var w = document.getElementById(ids[0]), a = document.getElementById(ids[1]);
    if(!w || !a) return;
    if(fbUrl) a.href = fbUrl;
    else w.parentNode.removeChild(w);
  });

  function esc(s){ return (s||"").replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }

  if(VISITOR.meetTime) document.getElementById("meet-time").textContent = VISITOR.meetTime;
  if(VISITOR.meetPlace) document.getElementById("meet-place").textContent = VISITOR.meetPlace;

  function groupColor(code){
    var ch = (code || "").trim().charAt(0).toUpperCase();
    if(ch === "A" || ch === "B") return "var(--c-blue)";
    if(ch === "C" || ch === "D") return "var(--c-yellow)";
    if(ch === "E" || ch === "F") return "var(--c-green)";
    return "var(--c-peach)";
  }
  /* 招募席次:跟 app.js 的 recruitList 同一套清理(去空白、去重);這頁不載 app.js,所以各留一份。 */
  function recruitList(g){
    var out = [];
    (g.recruiting || []).forEach(function(x){
      var s = String(x == null ? "" : x).trim();
      if(s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }
  /* 每組最多點名 3 席,再多就「等 N 席」——chip 很小,列完反而沒人看;點進群組頁有完整清單 */
  function seatsText(seats){
    if(!seats.length) return "";
    return esc(seats.slice(0, 3).join("、")) + (seats.length > 3 ? ' <span class="seats-n">等 ' + seats.length + " 席</span>" : "");
  }
  // 即時名單可能比靜態頁早到。新組尚未有對應頁面時，沿用即時名錄連結。
  var publishedGroups = new Map(Array.from(document.querySelectorAll("#groups a[data-group]"), function(a){
    return [a.dataset.group, a.getAttribute("href")];
  }));
  function renderVisitorGroups(){
    var total = GROUPS.reduce(function(n,g){ return n + g.members.length; }, 0);
    document.getElementById("hero-total").textContent = total;
    document.getElementById("stat-members").textContent = total;
    document.getElementById("stat-groups").textContent = GROUPS.length;
    var html = "";
    GROUPS.forEach(function(g){
      var seats = seatsText(recruitList(g));
      var groupHref = publishedGroups.get(g.id) || "./#/group/" + encodeURIComponent(g.id);
      html += '<a class="gchip" style="--gc:' + groupColor(g.code) + '" href="' + esc(groupHref) + '">' +
        '<span class="code">' + esc(g.code || "") + '</span>' +
        '<span class="name">' + esc(g.name || "") + '</span>' +
        '<span class="cnt">' + g.members.length + '</span>' +
        /* seats 放在 cnt 之後:讀屏是照 DOM 順序拼連結名稱,人數緊跟組名才不會像席次的一部分;版面由 grid-row 決定,不受順序影響 */
        (seats ? '<span class="seats">' + seats + '</span>' : '') + '</a>';
    });
    document.getElementById("groups").innerHTML = html;
  }

  /* ── 從名錄帶過來的脈絡 ──
     成員頁帶 ?m=成員id、群組頁帶 ?g=組id、搜尋帶 ?q=關鍵字，招募帶 ?g=組id&seat=席次。
     並於送出內嵌表單時併進 referrer 欄位傳給接待團隊;找不到就當沒這回事,不報錯。 */
  // 舊連結仍可顯示搜尋提示。進頁後從網址移除自由輸入，避免轉貼帶出關鍵字。
  function readSearchHint(){
var searchParams = new URLSearchParams(location.search);
  var hashQuery = location.hash.startsWith("#q=");
  var searchHint = (hashQuery ? new URLSearchParams(location.hash.slice(1)).get("q") : searchParams.get("q")) || "";
  if(hashQuery || searchParams.has("q")){
    searchParams.delete("q");
    var cleanQuery = searchParams.toString();
    history.replaceState(history.state, "", location.pathname + (cleanQuery ? "?" + cleanQuery : "") + (hashQuery ? "#cta" : location.hash));
  }
  return searchHint;
}
var searchHint = readSearchHint();
window.addEventListener("hashchange", function(){
  if(!location.hash.startsWith("#q=")) return;
  searchHint = readSearchHint();
  renderVisitorContext();
});
var visitorInterest = "";
  var includeInterest = document.getElementById("v-include");
  function adjustReferrerLimit(){
    var ref = document.getElementById("v-ref");
    ref.maxLength = visitorInterest && includeInterest.checked ? Math.max(0, 99 - visitorInterest.length) : 100;
  }
  includeInterest.addEventListener("change", adjustReferrerLimit);
  function renderVisitorContext(){
    var old = document.getElementById("cta-context");
    if(old) old.remove();
    var previous = visitorInterest;
    visitorInterest = "";
    var params = new URLSearchParams(location.search);
    var text = "";
    var mid = params.get("m"), gid = params.get("g"), q = searchHint.trim();
    var seat = (params.get("seat") || "").trim();
    // 用 Array.from 切,才不會把 emoji 之類的代理對從中間剪斷
    var qClip = q ? Array.from(q).slice(0, 40).join("") : "";
    var qPart = qClip ? "你在找「<b>" + esc(qClip) + "</b>」" : "";
    if(mid){
      GROUPS.forEach(function(g){
        if(text) return;
        g.members.forEach(function(m){
          if(!text && m.id === mid){
            text = "你想認識的是 <b>" + esc(m.name) + "</b>(" + esc(g.code) + "・" + esc(g.name) + ")—— 報名後接待夥伴會幫你安排。";
            visitorInterest = "想認識 " + m.name + "(" + g.code + ")";
          }
        });
      });
    }
    if(!text && gid && seat){
      // 舊連結可能已經額滿或換組。只帶入目前名單中確實存在的席次。
      var group = GROUPS.find(function(g){ return g.id === gid; });
      if(group && recruitList(group).includes(seat)){
        text = "你對 <b>" + esc(group.code) + "・" + esc(group.name) + "</b> 的「<b>" + esc(seat) + "</b>」招募席次有興趣。報名後，接待夥伴會再與你確認。";
        visitorInterest = "參訪席次：" + group.code + "・" + seat;
      } else {
        text = "這個席次已不在目前的招募名單中，請向接待夥伴確認。";
      }
    }
    if(!text && gid){
      GROUPS.forEach(function(g){
        if(!text && g.id === gid){
          text = "你想認識 <b>" + esc(g.code) + "・" + esc(g.name) + "</b> 的夥伴" + (qPart ? "," + qPart : "") + " —— 報名後接待夥伴會幫你安排。";
          visitorInterest = "想看 " + g.code + "・" + g.name + (q ? "（找：" + Array.from(q).slice(0, 20).join("") + "）" : "");
        }
      });
    }
    if(!text && qPart){
      text = qPart + "—— 勾選下方的選項，接待夥伴就能知道你的需求。";
      visitorInterest = "站內搜尋「" + Array.from(q).slice(0, 30).join("") + "」";
    }
    // 只對已核對的會員、小組及席次預選附註。自由輸入的搜尋詞須由來賓主動勾選。
    var hint = document.getElementById("v-interest-hint");
    if(previous !== visitorInterest) includeInterest.checked = !!visitorInterest && !q;
    hint.hidden = !visitorInterest;
    document.getElementById("v-interest-text").textContent = visitorInterest ? "一併告知接待夥伴「" + visitorInterest + "」" : "";
    adjustReferrerLimit();
    if(!text) return;
    var p = document.createElement("p");
    p.className = "cta-context";
    p.id = "cta-context";
    p.innerHTML = text;
    var h2 = document.querySelector(".cta-box h2");
    h2.parentNode.insertBefore(p, h2.nextSibling);
  }
  renderVisitorGroups();
  renderVisitorContext();
  window.addEventListener("groups-updated", function(){
    renderVisitorGroups();
    renderVisitorContext();
  });

  /* 首屏主按鈕:捲到報名區;內嵌表單已開通時順手把游標放進姓名欄,少一次點擊。
     捲動是否平滑交給 CSS 的 scroll-behavior(它會照顧 prefers-reduced-motion),
     所以 scrollIntoView 不指定 behavior;等捲完再 focus 是為了不讓 focus 把捲動搶走。
     不攔 preventDefault:原生錨點跳轉會把循序焦點起點搬到 #cta,退回「開新分頁到表單」
     模式時鍵盤使用者按完 Enter 再 Tab 才會落到報名按鈕,而不是跳回頁首的分組 chip。 */
  document.querySelector(".hero-cta").addEventListener("click", function(){
    var box = document.getElementById("cta");
    box.scrollIntoView({ block:"start" });
    var form = document.getElementById("cta-form");
    if(form && !form.hidden){
      setTimeout(function(){
        var name = document.getElementById("v-name");
        if(name) name.focus({ preventScroll:true });
      }, 400);
    }
  });

  var cta = document.getElementById("cta-btn");
  cta.hidden = false;
  if(VISITOR.formUrl){
    cta.href = VISITOR.formUrl;
    cta.target = "_blank";
  } else {
    cta.addEventListener("click", function(e){
      e.preventDefault();
      document.getElementById("cta-alt").textContent = "報名表單即將開通——請先聯繫邀請你的分會夥伴,或到會員名錄找到想認識的夥伴。";
    });
  }

  /* ── 下一個週四 ──
     成功頁「加入行事曆」用。例會固定週四 06:30–09:00;這裡的數字要跟 VISITOR.meetTime 的字對得上,
     改例會時間時兩邊一起改。用本地年月日湊日期、不走 toISOString:那會先轉成 UTC,
     台灣早上六點半會被算成前一天。今天就是週四但已過 09:00,例會已經散了,自然指向下週四。
     接受 now 參數而不是自己 new Date(),是為了能塞固定日期進去驗算。 */
  function nextThursday(now){
    var THU = 4;                                          // getDay():0 是週日、4 是週四
    var ahead = (THU - now.getDay() + 7) % 7;
    if(ahead === 0 && now.getHours() >= 9) ahead = 7;     // 週四 09:00 之後:這週的已經散會
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 6, 30, 0, 0);
  }

  /* ── 內嵌報名表單 ──────────────────────────────────────────────
     資料送到自家 Worker,再由它轉給 Google 表單。為什麼不讓瀏覽器直接打 Google:
     跨網域讀不到回應,送失敗時來賓看到的仍是「報名成功」,單子掉了沒人知道。
     Worker 那一手讓我們拿得到真正的成功/失敗,也順便擋機器人。

     Worker 還沒設定好 entry 編號時 caps.visitor 會是 false —— 那就維持原本
     「開新分頁到 Google 表單」的按鈕,不要給來賓一個按了會失敗的表單。 */
  (function(){
    var form = document.getElementById("cta-form");
    var relay = String(SITE.RELAY_URL || "").replace(/\/+$/, "");
    if(!form || !relay) return;

    var FIELDS = ["name", "phone", "line", "job", "referrer"];
    var REQUIRED = ["name", "phone", "line", "job"];
    var el = { name:"v-name", phone:"v-phone", line:"v-line", job:"v-job", referrer:"v-ref", website:"v-hp" };
    var byKey = function(k){ return document.getElementById(el[k]); };
    var msg = document.getElementById("cta-msg");
    var btn = document.getElementById("cta-submit");

    function say(text, kind){
      msg.textContent = text;
      msg.className = "vmsg " + (kind || "");
      msg.hidden = false;
    }
    function clearBad(){
      var bad = form.querySelectorAll(".vfield.bad");
      for(var i = 0; i < bad.length; i++) bad[i].classList.remove("bad");
    }

    /* ── 送出成功後的下一步 ──
       「報名成功」那一行只是狀態,來賓接著最想知道的是「然後呢」:誰會聯絡我、幾點在哪、
       要不要跟引薦人講一聲。放在 #cta-msg 後面而不是裡面:那格是 aria-live,
       整段清單塞進去會被讀屏一口氣唸完。按鈕已 disabled 不可能重送,但 #next-steps 在就先拆掉再插,保險。 */
    var COPY_LABEL = "複製報名訊息,傳給引薦人";
    function showNextSteps(referrer){
      var old = document.getElementById("next-steps");
      if(old) old.parentNode.removeChild(old);

      var start = nextThursday(new Date());
      var end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 9, 0, 0, 0);
      var stamp = function(d){                            // Google 日曆要的 YYYYMMDDTHHMMSS(本地時間,時區另用 ctz 給)
        var p = function(n){ return (n < 10 ? "0" : "") + n; };
        return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "T" + p(d.getHours()) + p(d.getMinutes()) + "00";
      };
      var calUrl = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
        "&text=" + encodeURIComponent(SITE.ORG_NAME + " 例會參訪") +
        "&dates=" + stamp(start) + "/" + stamp(end) +
        "&ctz=Asia/Taipei" +
        "&details=" + encodeURIComponent(VISITOR.meetTime + "," + VISITOR.meetPlace + "。接待夥伴會用 LINE 聯繫你,確認場次與座位。");
      // 這段是要貼進 LINE 的純文字,不是 HTML,所以不過 esc()——過了會把符號變成 &amp; 之類的實體
      var copyText = "我已經報名" + SITE.ORG_NAME + "的例會參訪(" + VISITOR.meetTime + "," + VISITOR.meetPlace + "),到時候見!";

      var box = document.createElement("div");
      box.className = "next-steps";
      box.id = "next-steps";
      box.innerHTML =
        "<h3>接下來會發生什麼</h3>" +
        "<ol>" +
          "<li>接待夥伴會用 LINE 聯繫你,確認場次與座位。</li>" +
          "<li>例會時間:" + esc(VISITOR.meetTime) + "," + esc(VISITOR.meetPlace) + "。</li>" +
          (referrer ? "<li>記得跟 " + esc(referrer) + " 說一聲你報名了。</li>" : "") +
        "</ol>" +
        '<div class="next-actions">' +
          '<button type="button" id="copy-msg">' + COPY_LABEL + "</button>" +
          '<a id="add-cal" href="' + esc(calUrl) + '" target="_blank" rel="noopener">加入行事曆</a>' +
        "</div>";
      msg.parentNode.insertBefore(box, msg.nextSibling);

      // 複製不成(舊瀏覽器、非 https)就退回 prompt 讓人手動選字,跟頁尾 btn-share 同一套
      box.querySelector("#copy-msg").addEventListener("click", function(){
        var b = this;
        (navigator.clipboard ? navigator.clipboard.writeText(copyText) : Promise.reject()).then(function(){
          b.textContent = "已複製 ✓";
          setTimeout(function(){ b.textContent = COPY_LABEL; }, 2500);
        }).catch(function(){ prompt("複製這段訊息:", copyText); });
      });
    }

    // 先問 Worker 支不支援;支援才把表單換上來
    fetch(relay + "/ping", { method:"POST", headers:{ "Content-Type":"application/json" }, body:"{}" })
      .then(function(r){ return r.json(); })
      .then(function(d){
        if(!d || !d.ok || !d.caps || !d.caps.visitor) return;   // 沒設定:維持舊按鈕
        form.hidden = false;
        cta.hidden = true;
        document.getElementById("cta-alt").textContent = "送出後分會夥伴會與你聯繫確認場次與座位。";
      })
      .catch(function(){ /* 連不到就維持舊按鈕,來賓仍然報得了名 */ });

    form.addEventListener("submit", function(e){
      e.preventDefault();
      clearBad();

      var body = {}, missing = null;
      for(var i = 0; i < FIELDS.length; i++){
        var k = FIELDS[i];
        body[k] = String(byKey(k).value || "").trim();
      }
      body.website = String(byKey("website").value || "");   // honeypot,真人一定是空的
      for(var j = 0; j < REQUIRED.length; j++){
        if(!body[REQUIRED[j]]){
          var f = byKey(REQUIRED[j]);
          f.parentNode.classList.add("bad");
          if(!missing) { missing = f; }
        }
      }
      if(missing){
        say("這幾欄要填一下才送得出去。", "err");
        missing.focus();
        return;
      }

      var rawReferrer = body.referrer;
      if(visitorInterest && includeInterest.checked){
        var refInput = byKey("referrer");
        if(rawReferrer.length > refInput.maxLength){
          say("請將引薦人姓名縮短至 " + refInput.maxLength + " 字內，才能一併送出參訪備註。", "err");
          refInput.focus();
          return;
        }
        body.referrer = (rawReferrer ? rawReferrer + "｜" : "") + visitorInterest.slice(0, 100);
      }

      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = "送出中…";
      msg.hidden = true;

      fetch(relay + "/visitor", {
        method:"POST", cache:"no-store", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
        headers:{ "Content-Type":"application/json" }, body: JSON.stringify(body),
      }).then(function(r){
        return r.json().catch(function(){ return {}; });
      }).then(function(d){
        if(d && d.ok){
          form.reset();
          searchHint = "";
          renderVisitorContext();
          say("報名成功 ✔ 我們會盡快與你聯繫，確認場次與座位。", "ok");
          btn.textContent = "已送出";
          showNextSteps(rawReferrer);

          return;   // 成功就不要讓人重複送出
        }
        btn.disabled = false; btn.textContent = label;
        if(d && d.error === "too_many_submissions") say("送出太頻繁了，請過幾分鐘再試一次。", "err");
        else if(d && d.error === "missing_field") say("有必填欄位沒填到，請檢查後再送一次。", "err");
        else say("未能確認報名結果，請先向邀請人確認是否收到，再決定是否重送。", "err");
      }).catch(function(){
        btn.disabled = false; btn.textContent = label;
        say("連線中斷，無法確認是否收到。請先向邀請人確認，避免重複送出。", "err");
      });
    });
  })();

  document.getElementById("btn-share").addEventListener("click", function(){
    var url = SITE.SITE_BASE + "visitor.html";
    var btn = this;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function(){
      btn.textContent = "已複製 ✓ 貼到 LINE 就能邀請";
      setTimeout(function(){ btn.textContent = "🔗 複製本頁連結,邀請朋友"; }, 2500);
    }).catch(function(){ prompt("複製這個網址:", url); });
  });
})();
