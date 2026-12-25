/* 全部使用假帳戶、假 GitHub 與記憶體 R2。不得發送正式報名或在輸出印出欄位內容。 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import CSV from "../csv-schema.js";
import { serializeDataJs } from "../tools/build-data.mjs";
import { FakeGitHub, FakeR2, FakeKV, loadWorker } from "./github-model.mjs";

const W = loadWorker(fileURLToPath(new URL("../worker/publish-relay.js", import.meta.url)), fs, ["checkDataFileBody","safePendingIndex","canPublishImage","checkNewImages"]);
const pending = "data/_pending.json";
const group = "data/a1.json";
const base = () => ({
  "data/_index.json": JSON.stringify([{ id:"g1", name:"測試組", code:"A1" }]),
  [pending]: "[]\n",
  [group]: JSON.stringify({ leader:"", room:"", recruiting:[], members:[] }),
});
function setup(){
  const gh = new FakeGitHub(base());
  gh.install();
  const accounts = {
    editor:{ password:"only-in-test", role:"leader", group:"A1" },
    observer:{ password:"only-in-test", role:"viewer" },
    manager:{ password:"only-in-test", role:"owner" },
  };
  const env = {
    ADMIN_USERS: JSON.stringify(accounts), SESSION_SECRET: "test-only-".repeat(5),
    GH_OWNER:"test", GH_REPO:"directory", GH_BRANCH:"main", GH_TOKEN:"test",
    ALLOWED_ORIGIN:"https://directory.test", INTAKE_SECRET:"fake-intake", RATE_LIMIT:new FakeKV(),
    PENDING_IMAGES:new FakeR2(), VIEWS:new FakeKV(),
  };
  const fetch = (path, body) => W.__worker.fetch(new Request("https://worker.test/" + path, {
    method:"POST", headers:{"Content-Type":"application/json", "CF-Connecting-IP":"192.0.2.9"},
    body:JSON.stringify(body),
  }), env);
  const post = async (path, body) => (await fetch(path, body)).json();
  const login = async username => {
    const r = await fetch("login", {username, password:accounts[username].password});
    assert.equal(r.status, 200);
    assert.match(r.headers.get("cache-control") || "", /no-store/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    return (await r.json()).session;
  };
  return {gh, env, accounts, post, login, fetch};
}
{
  const worker = fs.readFileSync(new URL("../worker/publish-relay.js", import.meta.url),"utf8");
  const builder = fs.readFileSync(new URL("../tools/build-data.mjs", import.meta.url),"utf8");
  const projection = s => s.replace(/\r/g,"").match(/const PUBLIC_TEXT = [\s\S]*?function publicGroup\(group\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(projection(worker));
  assert.equal(projection(worker),projection(builder));
  const mock = [{id:"g1",members:[{id:"g1_m1",name:"已公開",phone:"私有",claimedFrom:"私有",lastUpdateFrom:"私有",services:["服務",{secret:"私有"}]}],notes:"私有"}];
  assert.doesNotMatch(serializeDataJs(mock),/私有/);
  assert.match(serializeDataJs(mock),/已公開/);
  for(const v of ["=1+2"," +1","\n換行","\t文字","\u200b@SUM","　＝1"]) assert.ok(CSV.escape(v).includes("'"));
  assert.equal(CSV.escape("會員,名錄"),'"會員,名錄"');
  console.log("通過　公開欄位、靜態和即時版一致，名冊匯出保留純文字");
}
{
  const {post,gh,login}=setup(), session=await login("manager");
  const head=gh.head;
  for(const change of [{phone:"私有"},{note:"私有"},{company:{name:"私有"}},{services:[{label:"私有"}]}]){
    const doc={members:[{id:"g1_m1",name:"示範",...change}]};
    const res=await post("publish",{session,files:[dataFile(group,doc)]});
    assert.equal(res.error,"bad_data_file");
  }
  assert.equal(gh.head,head);
  console.log("通過　發布擋下未核准欄位與錯誤型別");
}
{
  const source = f=>fs.readFileSync(new URL("../data/"+f+".json",import.meta.url),"utf8");
  assert.ok(W.safePendingIndex(JSON.parse(source("_pending"))),"待審索引只能保留匿名編號，請私下檢查來源");
  const index=JSON.parse(source("_index"));
  assert.equal(W.checkDataFileBody("data/_index.json",source("_index")),null);
  for(const entry of index){
    assert.ok(W.checkDataFileBody("data/group.json",source(entry.code.toLowerCase()))===null,"組別含未公開欄位或無效型別");
  }
  assert.ok(!W.safePendingIndex([{ticket:"p_"+"a".repeat(32),name:"不可公開"}]));
  console.log("通過　名錄來源只含允許欄位，待審索引沒有申請內容");
}
{
  const jpg = Buffer.from([255,216,255,218,0,2,30,255,217]);
  const name = "g1_m1_x_abcdef1234.jpg";
  assert.ok(W.canPublishImage(name,jpg));
  for(const marker of [225,237,254]){
    const tagged = Buffer.concat([jpg.subarray(0,2),Buffer.from([255,marker,0,5,65,66,67]),jpg.subarray(2)]);
    assert.equal(W.canPublishImage(name,tagged),false);
  }
  assert.equal(W.canPublishImage("a.png",jpg),false);
  assert.equal(W.canPublishImage(name,jpg.subarray(0,-2)),false);
  const img = {path:"images/"+name,contentB64:jpg.toString("base64")};
  assert.equal(W.checkNewImages([img]),"photo_consent_required");
  assert.equal(W.checkNewImages([img],true),"photo_not_linked");
  assert.equal(W.checkNewImages([img,dataFile(group,{members:[{image:name}]})],true),null);
  console.log("通過　照片需有對應會員，攔下明顯格式錯誤和含私有中繼資料的測試檔");
}
const marker = "虛構僅供審核的字串";
const intake = {secret:"fake-intake", applicant:{ name:marker, company:"待審測試公司", title:"審核用專業" }};
const read = session => ({session, paths:[pending], privatePending:true});
const asText = r => r.files[pending].text;
function dataFile(path,obj){ return {path,contentB64:Buffer.from(JSON.stringify(obj)).toString("base64")}; }
{
  const {env, accounts, post, login, fetch} = setup();
  const session = await login("editor");
  assert.ok(session && !(Buffer.from(session.split(".")[0],"base64url").toString().includes("only-in-test")));
  assert.equal((await post("read",read(session))).ok, true);
  for(const change of [{role:"viewer"}, {group:"B1"}, {password:"changed-in-test"}, {role:"unknown"}, null]){
    env.ADMIN_USERS = JSON.stringify({...accounts, editor:change && {...accounts.editor,...change}});
    for(const action of ["read","health","claim","publish","pending-photo","member-updates","recycle-list"]){
      const res = await fetch(action,read(session));
      assert.equal(res.status,401,action + " 必須重新登入");
      assert.match(res.headers.get("cache-control") || "", /no-store/);
    }
  }
  env.ADMIN_USERS = "";
  assert.equal((await fetch("read", read(session))).status,401);
  env.ADMIN_USERS = JSON.stringify(accounts);
  env.SESSION_SECRET = "";
  assert.equal((await fetch("login",{username:"editor",password:accounts.editor.password})).status,503);
  console.log("通過　登入回應禁止快取，帳號移除、改權、換組與改密碼會擋下舊登入");
}
{
  const {env, gh, post, login, fetch} = setup();
  const editor = await login("editor"), viewer = await login("observer"), owner = await login("manager");
  const {caps} = await post("ping",{});
  assert.equal(caps.privatePending,true);
  assert.equal(caps.accountSession,true);
  assert.equal(caps.photoConsent,true);
  const queue = {secret:intake.secret,checkQueueOnly:true};
  assert.deepEqual(await post("intake",queue),{ok:true,queueEmpty:true});
  assert.equal((await post("intake",{checkQueueOnly:true})).ok,false);
  const result = await post("intake",intake);
  assert.deepEqual(await post("intake",queue),{ok:true,queueEmpty:false});
  assert.equal(result.ok,true);
  const index = JSON.parse(gh.files().get(pending));
  assert.equal(index.length,1);
  assert.deepEqual(Object.keys(index[0]),["ticket"]);
  assert.match(index[0].ticket,/^p_[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify([...gh.files()]).includes(marker));
  assert.ok(!JSON.stringify([...gh.commits.values()]).includes(marker));
  const audit = () => post("pending-audit",{session:owner});
  assert.equal((await audit()).extraRecords,0);
  const leftover="applicants/v1/p_"+"f".repeat(32)+".json";
  await env.PENDING_IMAGES.put(leftover,JSON.stringify({name:marker}));
  const report=await audit();
  assert.equal(report.extraRecords,1);
  assert.ok(!JSON.stringify(report).includes(marker));
  assert.ok(await env.PENDING_IMAGES.get(leftover));
  await env.PENDING_IMAGES.delete(leftover);
  const visible = await fetch("read",read(editor));
  assert.match(visible.headers.get("cache-control"),/no-store/);
  assert.ok(asText(await visible.json()).includes(marker));
  assert.ok(asText(await post("read",read(owner))).includes(marker));
  assert.deepEqual(JSON.parse(asText(await post("read",read(viewer)))),[]);
  assert.deepEqual(JSON.parse(asText(await post("read",{session:editor,paths:[pending]}))),[]);
  for(const session of [editor, owner]){
    const republish = await post("publish",{session,files:[dataFile(pending,[{pid:"example",name:marker}])]});
    assert.equal(republish.ok,false);
    assert.equal(republish.error,"private_pending_only");
  }
  const old = env.PENDING_IMAGES;
  env.PENDING_IMAGES = null;
  assert.equal((await post("intake",intake)).ok,false);
  assert.equal((await post("read",read(editor))).ok,false);
  assert.equal((await post("claim",{session:editor,pid:result.pid})).ok,false);
  env.PENDING_IMAGES = old;
  assert.equal((await post("drop-pending",{session:owner,pid:result.pid})).ok,true);
  assert.equal(env.PENDING_IMAGES.keys().length,0);
  assert.deepEqual(await post("intake",queue),{ok:true,queueEmpty:true});
  assert.ok(!JSON.stringify([...gh.commits.values()]).includes(marker));
  assert.ok(!JSON.stringify([...gh.commits.values()]).includes("manager"));
  console.log("通過　未審文字只有審核者能看，不經公開提交、舊版快取或一般發布");
}
{
  const {env,gh,post,fetch,login} = setup();
  const session = await login("manager");
  const first = await post("intake",intake);
  const second = await post("intake",{...intake,applicant:{name:"第二筆測試"}});
  assert(first.ok && second.ok);
  const before = gh.head;
  await env.PENDING_IMAGES.delete("applicants/v1/"+second.pid+".json");
  const missing = await fetch("read",{session,privatePending:true,paths:[group,pending]});
  assert.equal(missing.status,502);
  assert.deepEqual(await missing.json(),{ok:false,error:"pending_record_missing",path:pending});
  assert.deepEqual(await post("pending-audit",{session}),{ok:false,error:"pending_record_missing"});
  assert.equal(gh.head,before);
  assert.ok(await env.PENDING_IMAGES.get("applicants/v1/"+first.pid+".json"));
  console.log("通過　多筆待審有缺件時不回傳局部名單，也不將其他申請誤判為可清理");
}
{
  const {env,gh,post,login} = setup();
  const session = await login("editor");
  const intakeRes = await post("intake",intake);
  const result = await post("claim",{session,pid:intakeRes.pid});
  assert.equal(result.ok,true);
  const member = JSON.parse(gh.files().get(group)).members[0];
  assert.ok(member.name === marker);
  assert.ok(!JSON.stringify(member).includes(intakeRes.pid));
  assert.ok(!JSON.stringify([...gh.commits.values()]).includes(marker));
  assert.ok(!JSON.stringify([...gh.commits.values()]).includes("editor"));
  assert.equal(env.PENDING_IMAGES.keys().some(k=>k.startsWith("applicants/")),false);
  console.log("通過　認領完成才寫入公開欄位，提交說明不帶姓名或帳號");
}
{
  const {env,gh,post} = setup();
  env.PENDING_IMAGES.fail = {op:"put", nth:1};
  assert.equal((await post("intake",intake)).ok,false);
  assert.equal(gh.files().get(pending),"[]\n");
  env.RATE_LIMIT.fail = "get";
  assert.equal((await post("intake",intake)).error,"rate_limit_unavailable");
  assert.equal((await post("visitor",{})).error,"rate_limit_unavailable");
  console.log("通過　私有儲存與表單節流故障不降級公開或放行");
}
{
  const {env,post} = setup();
  await env.VIEWS.put("views:site","42");
  await env.PENDING_IMAGES.put("live/snapshot.json",JSON.stringify({groups:[{members:[{id:"g1_member"}]}]}));
  const site = await post("views",{scope:"site"});
  assert.equal(site.count,43);
  assert.equal((await post("views",{scope:"site"})).count,43);
  assert.equal((await post("views",{scope:"member",id:"g1_member"})).count,1);
  assert.equal((await post("views",{scope:"member",id:"not-in-directory"})).ok,false);
  assert.equal(env.RATE_LIMIT.n.get + env.RATE_LIMIT.n.put,0);
  assert.equal(env.VIEWS.n.put,1);
  console.log("通過　瀏覽計數保留舊數值、限制連續重算，不消耗登入用 KV 寫入量");
}
