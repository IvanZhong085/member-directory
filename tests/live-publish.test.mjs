/* 領先即時上線（R2 Live Overlay：<5 秒上線）Worker 端測試。
   用真實的 worker/publish-relay.js + tests/github-model.mjs 驗證：
   1. 冷啟動首次發布 → livePending + live/img/<name>，首次 GET /live 重建並回正確版本（與 dataVersion 同）
   2. 熱修補連續發布 → 0 次額外 GitHub 讀取、GET /live?v=舊版走 superseded 推新版、GET /live?v=新版回 fresh:true
   3. /live-img/<name> 權限與快取標頭；非法檔名 400、缺圖 404、GET /ping 405、錯 Origin 403
   4. 外部 PR 直接改寫 GitHub HEAD → GET /live 偵測偏離並從 HEAD 重建
   5. 並行發布 R2 CAS 競爭 → 不會退回較舊的 commit
   6. /claim、/member-update-apply、/recycle-restore 同步更新 live overlay；R2 故障不擋 GitHub 寫入
   7. 15 分鐘視窗到期 → 回 fresh:true 不再推送 groups
   8. /ping caps.live + caps.batchRead 及多路徑 /read

   執行：node tests/live-publish.test.mjs */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { TEST_ACCOUNTS, FakeGitHub, FakeR2, FakeKV, loadWorker } from "./github-model.mjs";
import { serializeDataJs } from "../tools/build-data.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const W = loadWorker(path.join(ROOT, "worker/publish-relay.js"), fs);
const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
const dataVersion = groups => sha256(serializeDataJs(groups)).slice(0, 8);
const enc = s => Buffer.from(s).toString("base64");

let pass = 0, fail = 0;
const chk = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(`  ${ok ? "✅" : "❌"} ${n}${d ? "  —— " + d : ""}`); };
const hr = t => console.log("\n" + "─".repeat(74) + "\n" + t + "\n" + "─".repeat(74));

const SS = "x".repeat(48);
const ORIGIN = "https://ivanzhong085.github.io";
const IDX = [
  { code:"A1", name:"甲組", id:"g3" },
  { code:"B1", name:"乙組", id:"g12" },
];
const M = (id, name, extra = {}) => Object.assign({
  number:"", name, title:"", services:[], targets:[], have:[], want:[], tagline:[],
  image:"", card:"", products:[], company:"", companyPosition:"", business_items:"", website:"",
  id, dataIssue:false, updatedAt:"2026-08-01T00:00:00.000Z",
}, extra);
const grpJson = (leader, members, recruiting = []) =>
  JSON.stringify({ leader, room:"", members, recruiting }, null, 2) + "\n";

function baseFiles(){
  const a1 = [M("g3_m1", "王大銘", { title:"水產" }), M("g3_m2", "林小美", { title:"蔬果" })];
  const b1 = [M("g12_m1", "陳大文", { title:"烘焙" })];
  const groups = [
    { code:"A1", name:"甲組", leader:"組長甲", room:"", members:a1, id:"g3", recruiting:[] },
    { code:"B1", name:"乙組", leader:"組長乙", room:"", members:b1, id:"g12", recruiting:[] },
  ];
  return {
    "data/_index.json": JSON.stringify(IDX, null, 2) + "\n",
    "data/a1.json": grpJson("組長甲", a1),
    "data/b1.json": grpJson("組長乙", b1),
    "data/_pending.json": JSON.stringify([{ pid:"p_claim1", name:"認領新夥伴", title:"裝潢", group:"B1" }], null, 2) + "\n",
    "data.js": serializeDataJs(groups),
  };
}

function world(o = {}){
  const gh = new FakeGitHub(o.files || baseFiles());
  gh.install(o.hooks || {});
  const r2 = new FakeR2();
  const kv = new FakeKV();
  const env = Object.assign({
    GH_OWNER:"O", GH_REPO:"R", GH_BRANCH:"main", GH_TOKEN:"t",
    ALLOWED_ORIGIN: ORIGIN,
    ADMIN_USERS:TEST_ACCOUNTS, SESSION_SECRET: SS, INTAKE_SECRET:"s3cret",
    RATE_LIMIT: kv, PENDING_IMAGES: r2,
  }, o.env || {});
  return { gh, r2, kv, env };
}

const post = (w, p, body, hdrs = {}) => W.__worker.fetch(
  new Request("https://w.test" + p, {
    method:"POST",
    headers: Object.assign({ "Content-Type":"application/json", "CF-Connecting-IP":"1.2.3.4" }, hdrs),
    body: JSON.stringify(body),
  }),
  w.env,
);
const get = (w, p, hdrs = {}) => W.__worker.fetch(
  new Request("https://w.test" + p, {
    method:"GET",
    headers: Object.assign({ "Origin": ORIGIN, "CF-Connecting-IP":"1.2.3.4" }, hdrs),
  }),
  w.env,
);

const sOwner = await W.makeSession(SS, { name:"owner", role:"owner", group:"" }, "fixture");
const sA1    = await W.makeSession(SS, { name:"a1", role:"leader", group:"A1" }, "fixture");

/* ══ 1 ══ 冷啟動首次發布 → GET /live 重建 & GET /live-img */
hr("① 冷啟動首次發布、/live 重建、/live-img 權限與快取");
let v1 = "", v2 = "";
{
  const wNoR2 = world({ env:{ PENDING_IMAGES: null } });
  const pingNoR2 = await (await post(wNoR2, "/ping", {})).json();
  chk("沒綁 R2 時 caps.live=false、batchRead=true", pingNoR2.caps.live === false && pingNoR2.caps.batchRead === true);
}
const w1 = world();
{
  const ping = await (await post(w1, "/ping", {})).json();
  chk("/ping caps.live=true 與 batchRead=true", ping.ok && ping.caps.live === true && ping.caps.batchRead === true);

  const readRes = await (await post(w1, "/read", {
    session: sOwner,
    paths: ["data/_index.json", "data/a1.json", "data/b1.json"],
  })).json();
  chk("多路徑 /read 一次取回 3 個檔", readRes.ok && readRes.files["data/_index.json"].exists &&
    readRes.files["data/a1.json"].exists && readRes.files["data/b1.json"].exists);

  const a1Next = JSON.parse(readRes.files["data/a1.json"].text);
  a1Next.members[0].name = "王大銘・更新版";
  a1Next.members[0].image = "g3_m1_x_abc1234567.jpg";
  const a1Str = JSON.stringify(a1Next, null, 2) + "\n";
  const imgBytes = Buffer.from([0xff,0xd8,0xff,0xe0,0,6,0x4a,0x46,0x49,0x46,0xff,0xda,0,2,0,0xff,0xd9]);

  const pub1 = await (await post(w1, "/publish", {
    session: sOwner, photoConsentConfirmed:true,
    files: [
      { path:"images/g3_m1_x_abc1234567.jpg", contentB64: imgBytes.toString("base64") },
      { path:"data/a1.json", contentB64: enc(a1Str) },
    ],
    remove: [],
    baseHashes: { "data/a1.json": readRes.files["data/a1.json"].hash },
    baseBlobShas: { "data/a1.json": readRes.files["data/a1.json"].blobSha },
  })).json();
  chk("首次冷發布成功且寫入 pendingRebuild", pub1.ok && pub1.liveUpdated === true && pub1.livePending === true);
  chk("R2 已落地 live/img/g3_m1_x_abc1234567.jpg", !!w1.r2.objects.get("live/img/g3_m1_x_abc1234567.jpg"));

  const live1 = await (await get(w1, "/live?v=old00001")).json();
  v1 = live1.version;
  const expectedVer = dataVersion(live1.groups);
  chk("首次 GET /live 重建 snapshot 且回 fresh:false", live1.ok && live1.live && live1.fresh === false);
  chk("version 與 tools/build-data + sha256 一致", v1 === expectedVer, `live=${v1} calc=${expectedVer}`);
  chk("groups 含新版成員名與圖片", live1.groups[0].members[0].name === "王大銘・更新版" &&
    Array.isArray(live1.liveImages) && live1.liveImages.includes("g3_m1_x_abc1234567.jpg"));

  const imgRes = await get(w1, "/live-img/g3_m1_x_abc1234567.jpg");
  const gotBytes = Buffer.from(await imgRes.arrayBuffer());
  chk("GET /live-img 回傳原圖位元組", imgRes.status === 200 && Buffer.compare(gotBytes, imgBytes) === 0);
  chk("GET /live-img 回正確 MIME/快取/nosniff",
    imgRes.headers.get("Content-Type") === "image/jpeg" &&
    imgRes.headers.get("Cache-Control") === "public, max-age=86400, immutable" &&
    imgRes.headers.get("X-Content-Type-Options") === "nosniff");

  chk("非法檔名（目錄穿越）回 400", (await get(w1, "/live-img/..%2Fsecret.jpg")).status === 400);
  chk("非法副檔名 .txt 回 400", (await get(w1, "/live-img/bad.txt")).status === 400);
  chk("不存在的圖回 404", (await get(w1, "/live-img/missing_999.jpg")).status === 404);
  chk("GET /ping 維持 405 method_not_allowed", (await get(w1, "/ping")).status === 405);
  chk("錯誤 Origin GET /live 回 403", (await get(w1, "/live?v=x", { Origin:"https://evil.example" })).status === 403);
}

/* ══ 2 ══ 熱修補第二次發布：0 GitHub 讀取、superseded 歷史與版本一致跳過 */
hr("② 熱修補第二次發布、superseded 歷史與同版 fresh:true");
{
  const rB1 = await (await post(w1, "/read", { session:sOwner, paths:["data/b1.json"] })).json();
  const b1Next = JSON.parse(rB1.files["data/b1.json"].text);
  b1Next.members[0].company = "滿分烘焙有限公司";
  const b1Str = JSON.stringify(b1Next, null, 2) + "\n";

  const apiBefore = w1.gh.apiCalls;
  const pub2 = await (await post(w1, "/publish", {
    session: sOwner,
    files: [{ path:"data/b1.json", contentB64: enc(b1Str) }],
    remove: [],
    baseHashes: { "data/b1.json": rB1.files["data/b1.json"].hash },
    baseBlobShas: { "data/b1.json": rB1.files["data/b1.json"].blobSha },
  })).json();
  v2 = pub2.liveVersion;
  chk("熱發布成功且免 livePending、直帶新版 liveVersion", pub2.ok && pub2.liveUpdated === true && !pub2.livePending && !!v2 && v2 !== v1);
  // commitWithVersionCheck + updateLiveSnapshot 熱路徑不會去讀全部分組檔(≤ 8 次 API 呼叫)
  chk("熱修補未額外抓全部資料檔", (w1.gh.apiCalls - apiBefore) <= 8, `apiCalls=${w1.gh.apiCalls - apiBefore}`);

  const apiLiveBefore = w1.gh.apiCalls;
  const liveOld = await (await get(w1, "/live?v=" + v1)).json();
  chk("舊版 ?v=v1 透過 superseded 推新版且 0 次 GitHub 呼叫",
    liveOld.fresh === false && liveOld.version === v2 &&
    liveOld.groups[1].members[0].company === "滿分烘焙有限公司" &&
    w1.gh.apiCalls === apiLiveBefore);

  const liveCur = await (await get(w1, "/live?v=" + v2)).json();
  chk("同版 ?v=v2 回 fresh:true 且不重送 groups", liveCur.ok && liveCur.live && liveCur.fresh === true && liveCur.groups === undefined);
}

/* ══ 3 ══ 外部 PR 直接推進 GitHub HEAD → GET /live 偵測並重建 */
hr("③ 外部 PR 直接改動 HEAD → GET /live 偵測偏離並重建");
{
  const a1 = JSON.parse(w1.gh.files().get("data/a1.json"));
  a1.members[1].name = "林小美・PR合併";
  w1.gh.pushFiles({ "data/a1.json": JSON.stringify(a1, null, 2) + "\n" }, "Merge PR");
  w1.env._noLiveMemo = true;
  const livePr = await (await get(w1, "/live?v=someother")).json();
  delete w1.env._noLiveMemo;
  chk("GET /live 偵測到 GitHub HEAD 偏離並重建", livePr.fresh === false && livePr.groups[0].members[1].name === "林小美・PR合併");
}

/* ══ 4 ══ 並行發布 CAS 競爭不回退到較舊 commit */
hr("④ 並行發布 R2 CAS 競爭：較舊 commit 不覆蓋較新 snapshot");
{
  const wRace = world();
  const r0 = await (await post(wRace, "/read", { session:sOwner, paths:["data/a1.json", "data/b1.json"] })).json();
  const a1 = JSON.parse(r0.files["data/a1.json"].text);
  a1.members[0].name = "熱底版本";
  await post(wRace, "/publish", {
    session:sOwner,
    files:[{ path:"data/a1.json", contentB64:enc(JSON.stringify(a1, null, 2) + "\n") }],
    remove:[],
    baseHashes:{ "data/a1.json": r0.files["data/a1.json"].hash },
    baseBlobShas:{ "data/a1.json": r0.files["data/a1.json"].blobSha },
  });
  await get(wRace, "/live?v=warm");   // 建好熱 snapshot

  // 第二發在 put snapshot 時注入另一個已經落地且指向 commit 的較新 snapshot，驗證 CAS 失敗不覆蓋新 commit
  const origPut = wRace.r2.put.bind(wRace.r2);
  let raced = false;
  wRace.r2.put = async (key, bytes, opts) => {
    if(key === "live/snapshot.json" && opts && opts.onlyIf && !raced){
      raced = true;
      const cur = wRace.r2.peekJson(key);
      const txt = typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes);
      const newer = Object.assign({}, cur, { commit:"commit_newer", parent: JSON.parse(txt).commit, version:"newver99" });
      await origPut(key, JSON.stringify(newer), { httpMetadata:{ contentType:"application/json" } });
    }
    return origPut(key, bytes, opts);
  };
  const b1 = JSON.parse(r0.files["data/b1.json"].text);
  b1.members[0].name = "競爭中的舊提交";
  const racePub = await (await post(wRace, "/publish", {
    session:sOwner,
    files:[{ path:"data/b1.json", contentB64:enc(JSON.stringify(b1, null, 2) + "\n") }],
    remove:[],
    baseHashes:{ "data/b1.json": r0.files["data/b1.json"].hash },
    baseBlobShas:{ "data/b1.json": r0.files["data/b1.json"].blobSha },
  })).json();
  const after = wRace.r2.peekJson("live/snapshot.json");
  chk("CAS 輸家未用舊版覆蓋較新的 snapshot", racePub.liveVersion === "newver99" && after.version === "newver99" && after.commit === "commit_newer");
}

/* ══ 5 ══ /claim、/recycle-restore、/member-update-apply 皆同步即時層 & R2 容錯 */
hr("⑤ 認領 / 回收救回 / 更新套用即時生效，R2 故障不拖垮 GitHub 提交");
{
  const wOps = world();
  await post(wOps, "/publish", {
    session:sOwner,
    files:[{ path:"data/a1.json", contentB64:enc(wOps.gh.files().get("data/a1.json")) }],
    remove:[],
    baseHashes:{ "data/a1.json": sha256(wOps.gh.files().get("data/a1.json")) },
  });
  await get(wOps, "/live?v=init");

  // /claim
  const cRes = await (await post(wOps, "/claim", { session:sOwner, pid:"p_claim1", group:"B1" })).json();
  const liveAfterClaim = await (await get(wOps, "/live?v=init")).json();
  chk("/claim 更新 live snapshot 並立刻反映新成員", cRes.ok && cRes.liveUpdated &&
    liveAfterClaim.groups[1].members.some(m => m.name === "認領新夥伴"));

  // /recycle-put + /recycle-restore
  const putRcy = await (await post(wOps, "/recycle-put", {
    session:sOwner,
    items:[{ gid:"g3", code:"A1", index:1, member: M("g3_m99", "被救回夥伴", { title:"設計" }) }],
  })).json();
  chk("recycle-put 準備就緒", putRcy.ok && putRcy.stored === 1);
  const rcyList = await (await post(wOps, "/recycle-list", { session:sOwner })).json();
  const rid = rcyList.items[0].rid;
  const restRes = await (await post(wOps, "/recycle-restore", { session:sOwner, rid })).json();
  const liveAfterRest = await (await get(wOps, "/live?v=init")).json();
  chk("/recycle-restore 更新 live snapshot 並立刻反映救回成員", restRes.ok && restRes.liveUpdated &&
    liveAfterRest.groups[0].members.some(m => m.id === "g3_m99"));

  // /member-update + /member-update-apply (先同步公開 data.js 以通過收件檢查)
  wOps.gh.pushFiles({ "data.js": serializeDataJs(liveAfterRest.groups) }, "sync data.js for test");
  const sub = await (await post(wOps, "/member-update", {
    secret:"s3cret",
    update:{ label:"A1・王大銘", name:"王大銘", group:"A1", changes:{ company:"即時水產有限公司" },
             note:"", responseId:"rid-live-1", submittedAt:new Date().toISOString(), linkToken:"", pickedLabel:"" },
  })).json();
  chk("member-update 收件就緒", sub.ok && sub.uid);
  const appRes = await (await post(wOps, "/member-update-apply", {
    session:sOwner, uid:sub.uid, choices:{ company:"replace" }, expect:{ company:"" }, clearDataIssue:false,
  })).json();
  const liveAfterApply = await (await get(wOps, "/live?v=init")).json();
  chk("/member-update-apply 更新 live snapshot 並立刻反映新公司名", appRes.ok && appRes.liveUpdated &&
    liveAfterApply.groups[0].members.find(m => m.id === "g3_m1").company === "即時水產有限公司");

  // R2 故障不影響 GitHub 發布寫入
  wOps.r2.fail = { op:"get", key:"live/snapshot.json" };
  const curA1 = wOps.gh.files().get("data/a1.json");
  const a1Edit = JSON.parse(curA1);
  a1Edit.members[0].title = "即使R2壞掉也能發布";
  const a1EditStr = JSON.stringify(a1Edit, null, 2) + "\n";
  const rFail = await (await post(wOps, "/publish", {
    session:sA1,
    files:[{ path:"data/a1.json", contentB64:enc(a1EditStr) }],
    remove:[],
    baseHashes:{ "data/a1.json": sha256(curA1) },
  })).json();
  wOps.r2.fail = null;
  chk("R2 失敗時發布仍成功寫入 GitHub，僅 liveUpdated:false", rFail.ok === true && rFail.liveUpdated === false &&
    JSON.parse(wOps.gh.files().get("data/a1.json")).members[0].title === "即使R2壞掉也能發布");
}

/* ══ 6 ══ 15 分鐘視窗到期退回 static 版本 */
hr("⑥ 15 分鐘視窗過期後 /live 回 fresh:true（不再蓋過靜態站）");
{
  w1.gh.install();
  const snap = w1.r2.peekJson("live/snapshot.json");
  snap.at = Date.now() - 16 * 60 * 1000;
  await w1.r2.put("live/snapshot.json", JSON.stringify(snap), { httpMetadata:{ contentType:"application/json" } });
  const expiredRes = await (await get(w1, "/live?v=staleold")).json();
  chk("過期 snapshot 回 fresh:true 且不含 groups", expiredRes.ok && expiredRes.live && expiredRes.fresh === true &&
    expiredRes.groups === undefined);
}

console.log(`\n══════════════════════════════════════════════════════════════════════════\n結果：${pass} 通過 / ${fail} 失敗`);
if(fail > 0) process.exit(1);
