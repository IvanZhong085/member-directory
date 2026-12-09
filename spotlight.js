/* 夥伴聚光燈產生器 — 選夥伴 → 產出貼文文案 + 分享卡
   依賴:data.js、qrcode.js、sharecard.js */
(function(){
  "use strict";

  const $ = id => document.getElementById(id);
  const groupSel = $("sp-group"), memberSel = $("sp-member");
  const textEl = $("sp-text"), canvasHost = $("sp-canvas");
  const mini = $("sp-mini"), live = $("live-region");

  /* 建索引(與 app.js 相同的 _group/_idx 附掛 + Map O(1) 查詢) */
  const groupById = new Map();
  const memberById = new Map();
  const memberIndex = [];
  function rebuildIndexes(){
    groupById.clear(); memberById.clear(); memberIndex.length = 0;
    GROUPS.forEach(g => {
      groupById.set(g.id, g);
      g.members.forEach((m, i) => {
        m._group = g; m._idx = i;
        memberById.set(m.id, m);
        memberIndex.push(m);
      });
    });
  }
  rebuildIndexes();
  if(!memberIndex.length) return;

  let cur = memberIndex[0];
  let style = "warm";
  let fmt = "portrait";
  let renderSeq = 0;
  let drawnKey = "";

  function esc(s){
    return (s||"").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  function imgSrc(image){
    const live = window.__liveImgUrl && window.__liveImgUrl(image);
    return live || (/^data:image\//.test(image) ? image : "images/" + encodeURIComponent(image));
  }
  function thumbSrc(image, size){
    const live = window.__liveImgUrl && window.__liveImgUrl(image);
    if(live) return live;
    if(/^data:image\//.test(image) || !/\.(jpe?g|png|webp)$/i.test(image)) return imgSrc(image);
    return "images/t/" + encodeURIComponent(image.replace(/\.[^.]+$/, "") + "-" + size + ".webp");
  }
  document.addEventListener("error", e => {
    const t = e.target;
    if(t && t.tagName === "IMG" && t.dataset.full && t.getAttribute("src") !== t.dataset.full){
      t.src = t.dataset.full;
    }
  }, true);
  const scheduleIdle = window.requestIdleCallback
    ? fn => window.requestIdleCallback(fn, { timeout: 300 })
    : fn => setTimeout(fn, 60);

  /* ---------- 選單 ---------- */
  function fillGroups(){
    groupSel.innerHTML = GROUPS.map(g =>
      `<option value="${esc(g.id)}">${esc(g.code)}・${esc(g.name)}(${g.members.length})</option>`).join("");
  }
  function fillMembers(g){
    memberSel.innerHTML = g.members.map(m =>
      `<option value="${esc(m.id)}">${esc(m.name)}|${esc(m.title)}</option>`).join("");
  }

  function setCurrent(m, syncSelects){
    cur = m;
    if(syncSelects !== false){
      groupSel.value = m._group.id;
      if(memberSel.options.length === 0 || memberSel.options[0].value.indexOf(m._group.id) !== 0 || !memberSel.querySelector(`option[value="${CSS.escape(m.id)}"]`)){
        fillMembers(m._group);
      }
      memberSel.value = m.id;
    }
    let ph = `<span class="sp-mini-ph">${esc((m.name||"?").charAt(0))}</span>`;
    if(m.image){
      const full = imgSrc(m.image), src = thumbSrc(m.image, "s");
      ph = `<img src="${esc(src)}"${src !== full ? ` data-full="${esc(full)}"` : ""} alt="" decoding="async">`;
    }
    mini.innerHTML = `${ph}<div><div class="sp-mini-name">${esc(m.name)}</div><div class="sp-mini-title">${esc(m.title)}</div></div>
      <a class="sp-mini-link" href="./#/member/${encodeURIComponent(m.id)}" target="_blank" rel="noopener">內頁 ↗</a>`;
    const dlPhoto = $("sp-dl-photo");
    if(dlPhoto){
      dlPhoto.disabled = !m.image;
      dlPhoto.title = m.image ? "下載 " + ShareTools.photoFilename(m, "jpg") : "此夥伴尚無照片";
    }
    textEl.value = ShareTools.postText(m, style);
    drawCard();
    if(live) live.textContent = "已選擇 " + m.name;
    try{
      const u = new URL(location.href);
      u.searchParams.set("m", m.id);
      history.replaceState(null, "", u.pathname + "?" + u.searchParams.toString());
    }catch(_){}
    scheduleIdle(() => {
      const idx = memberIndex.indexOf(cur);
      ShareTools.preloadImage(memberIndex[(idx + 1) % memberIndex.length]);
      ShareTools.preloadImage(memberIndex[(idx - 1 + memberIndex.length) % memberIndex.length]);
    });
  }

  /* ---------- 分享卡預覽 ---------- */
  async function drawCard(){
    const seq = ++renderSeq;
    const key = cur.id + "|" + fmt;
    drawnKey = "";
    const c = await ShareTools.renderCard(cur, fmt);
    if(seq !== renderSeq) return;         // 使用者已切到別人,丟棄舊結果
    canvasHost.width = c.width; canvasHost.height = c.height;
    canvasHost.getContext("2d").drawImage(c, 0, 0);
    drawnKey = key;
  }

  /* ---------- 複製 ---------- */
  function flash(btn, ok){
    const orig = btn.dataset.orig || (btn.dataset.orig = btn.textContent);
    btn.textContent = ok ? "已複製 ✓" : "複製失敗";
    setTimeout(() => { btn.textContent = orig; }, 1400);
  }
  async function copyText(t, btn){
    try{
      await navigator.clipboard.writeText(t);
      flash(btn, true);
    }catch(_){
      const ta = document.createElement("textarea");
      ta.value = t; document.body.appendChild(ta); ta.select();
      let ok = false;
      try{ ok = document.execCommand("copy"); }catch(e){}
      ta.remove();
      flash(btn, ok);
    }
  }

  /* ---------- 事件 ---------- */
  groupSel.addEventListener("change", () => {
    const g = groupById.get(groupSel.value);
    if(!g) return;
    fillMembers(g);
    setCurrent(g.members[0]);
  });
  memberSel.addEventListener("change", () => {
    const m = memberById.get(memberSel.value);
    if(m) setCurrent(m);
  });
  $("sp-prev").addEventListener("click", () => {
    const i = memberIndex.indexOf(cur);
    setCurrent(memberIndex[(i - 1 + memberIndex.length) % memberIndex.length]);
  });
  $("sp-next").addEventListener("click", () => {
    const i = memberIndex.indexOf(cur);
    setCurrent(memberIndex[(i + 1) % memberIndex.length]);
  });
  // aria-pressed 跟著 .active 走:選中狀態只有配色的話,螢幕報讀完全感知不到
  const press = (x, on) => { x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); };
  document.querySelectorAll(".sp-tab[data-style]").forEach(b => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".sp-tab[data-style]").forEach(x => press(x, x === b));
      style = b.dataset.style;
      textEl.value = ShareTools.postText(cur, style);
    });
  });
  document.querySelectorAll(".sp-fmt").forEach(b => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".sp-fmt").forEach(x => press(x, x === b));
      fmt = b.dataset.fmt;
      drawCard();
    });
  });
    $("sp-copy").addEventListener("click", e => copyText(textEl.value, e.currentTarget));
  $("sp-copy-ai").addEventListener("click", e => copyText(ShareTools.aiPrompt(cur), e.currentTarget));
  $("sp-download").addEventListener("click", async () => {
    const key = cur.id + "|" + fmt;
    const filename = "聚光燈_" + (cur.name||"member") + (fmt === "square" ? "_1x1" : "_4x5") + ".png";
    if(drawnKey === key && canvasHost.width){
      ShareTools.downloadCanvas(canvasHost, filename);
      return;
    }
    const c = await ShareTools.renderCard(cur, fmt);   // 用原始尺寸重繪,確保輸出不是縮圖
    ShareTools.downloadCanvas(c, filename);
  });
  const dlPhotoBtn = $("sp-dl-photo");
  if(dlPhotoBtn){
    dlPhotoBtn.addEventListener("click", async () => {
      if(!cur || !cur.image) return;
      const orig = dlPhotoBtn.dataset.orig || (dlPhotoBtn.dataset.orig = dlPhotoBtn.textContent);
      await ShareTools.downloadPhoto(cur);
      dlPhotoBtn.textContent = "已下載 ✓";
      setTimeout(() => { dlPhotoBtn.textContent = orig; }, 1400);
    });
  }

  /* ---------- 啟動(支援 ?m=<id> 直接帶入) ---------- */
  const spFb = $("sp-fb");
  const spFbUrl = typeof SITE !== "undefined" && /^https?:\/\/\S+$/.test(String(SITE.FACEBOOK_URL || "").trim()) ? String(SITE.FACEBOOK_URL).trim() : "";
  if(spFb){
    if(spFbUrl) spFb.href = spFbUrl;
    else spFb.remove();
  }
  fillGroups();
  const qid = new URLSearchParams(location.search).get("m");
  const start = qid ? memberById.get(qid) : null;
  fillMembers((start || memberIndex[0])._group);
  setCurrent(start || memberIndex[0]);

  window.addEventListener("groups-updated", () => {
    const prevId = (cur && cur.id) || (memberSel && memberSel.value) || "";
    const prevGid = (cur && cur._group && cur._group.id) || (groupSel && groupSel.value) || "";
    rebuildIndexes();
    fillGroups();
    if(!memberIndex.length) return;
    const hit = prevId ? memberById.get(prevId) : null;
    if(hit){
      fillMembers(hit._group);
      setCurrent(hit);
    }else{
      const g = (prevGid && groupById.get(prevGid)) || memberIndex[0]._group;
      fillMembers(g);
      setCurrent((g && g.members && g.members[0]) || memberIndex[0]);
    }
  });
})();
