/* 用測試票、合成圖和記憶體中的 Git/R2 走真正的收件與認領路徑。 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { FakeGitHub, FakeR2, TEST_ACCOUNTS, jpegFixture, pngFixture, privateRows, loadWorker } from "./github-model.mjs";

const w = loadWorker(fileURLToPath(new URL("../worker/publish-relay.js", import.meta.url)), fs, ["canPublishImage"]);
const session = await w.makeSession("x".repeat(48), {name:"a1",role:"leader",group:"A1"}, "fixture");
const body = data => JSON.stringify(data, null, 2) + "\n";
const keyOf = pid => "applicants/v1/" + pid + ".json";
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const photo = (b, kind="jpeg") => "data:image/" + kind + ";base64," + b.toString("base64");
const jpg = jpegFixture(Buffer.alloc(168, 48));
const person = {name:"測試夥伴",company:"試驗有限公司",title:"測試設備"};
function setup(){
  const gh = new FakeGitHub({
    "data/_index.json":body([{code:"A1",name:"甲組",id:"g1"}]),
    "data/a1.json":body({leader:"甲",room:"",members:[],recruiting:[]}),
    "data/_pending.json":body([]),
  });
  gh.install();
  const r2 = new FakeR2();
  const env = {
    GH_OWNER:"O",GH_REPO:"R",GH_BRANCH:"main",GH_TOKEN:"t",
    ALLOWED_ORIGIN:"https://ivanzhong085.github.io",ADMIN_USERS:TEST_ACCOUNTS,
    SESSION_SECRET:"x".repeat(48), INTAKE_SECRET:"fixture",
    RATE_LIMIT:{get:async()=>null,put:async()=>{}},PENDING_IMAGES:r2,
  };
  const post = async (path, data) => (await w.__worker.fetch(new Request("https://w.test/"+path,{
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)
  }), env)).json();
  const submit = (fields={},extra={}) => post("intake",{secret:env.INTAKE_SECRET,applicant:{...person,...fields},...extra});
  const claim = (pid, consent=true) => post("claim",{pid,session,photoConsentConfirmed:consent});
  const members = () => JSON.parse(gh.files().get("data/a1.json")).members;
  const rows = () => privateRows(gh,r2);
  return {gh,r2,submit,claim,members,rows,post};
}

const addJpeg = (b, marker) => Buffer.concat([b.subarray(0,2),Buffer.from([255,marker,0,6,65,66,67,68]),b.subarray(2)]);
const tagged = [225,237,254].reduce(addJpeg,jpg);
{
  // 現有 R2 可能存有早期未移除中繼資料的縮圖。先依原始位元組驗證，再產生安全副本。
  const {gh,r2,submit,claim,members,rows} = setup();
  const {pid} = await submit({image:photo(jpg)});
  const [entry] = rows();
  const ref = entry.photoRefs.image;
  await r2.put(ref.key, tagged);
  Object.assign(ref,{bytes:tagged.length,sha256:sha(tagged)});
  await r2.put(keyOf(pid), JSON.stringify(entry));
  assert.equal(w.canPublishImage("a.jpg",tagged),false);
  assert.equal((await claim(pid,false)).error,"photo_consent_required");
  assert.deepEqual(Buffer.from(r2.objects.get(ref.key)),tagged);
  assert.equal(members().length,0);
  const out = await claim(pid);
  assert.equal(out.ok,true,"現有申請應保留照片並通過認領，實際結果 " + out.error);
  const [member] = members();
  assert.ok(member.image.endsWith("_"+sha(jpg).slice(0,10)+".jpg"));
  assert.deepEqual(gh.files().get("images/"+member.image),jpg);
  assert.deepEqual(r2.keys().filter(k=>!k.startsWith("live/")),[]);
  console.log("通過　舊申請先驗原件，確認同意後才公開清理過的照片，影像內容不變");
}

function riff(parts){
  const b = Buffer.concat([Buffer.from("RIFF____WEBP"), ...parts]);
  b.writeUInt32LE(b.length-8,4);
  return b;
}
function chunk(tag, data){
  const b = Buffer.alloc(8+data.length+(data.length%2));
  b.write(tag,0); b.writeUInt32LE(data.length,4); b.set(data,8);
  return b;
}
{
  const {gh,r2,submit,claim,members,rows} = setup();
  const png = pngFixture(Buffer.alloc(85));
  const note = Buffer.alloc(17);
  note.writeUInt32BE(5,0); note.write("tEXt",4); note.write("a\0bcd",8);
  const flagged = Buffer.concat([png.subarray(0,33),note,png.subarray(33)]);
  const pixels = chunk("VP8L",Buffer.from([47,0,0,0,0,5,6]));
  const extra = chunk("VP8X",Buffer.alloc(10)); extra[8] = 0x1c;
  const webp = riff([extra,pixels,chunk("EXIF",Buffer.alloc(3)),chunk("XMP ", Buffer.alloc(8))]);
  extra[8] = 0x10;
  const clean = riff([extra,pixels]);
  const out = await submit({image:photo(tagged),card:photo(flagged,"png"),products:[photo(webp,"webp")]});
  assert.equal(out.ok,true);
  const refs = rows()[0].photoRefs;
  for(const [ref,dest] of [[refs.image,jpg],[refs.card,png],[refs.products[0],clean]]){
    assert.deepEqual(Buffer.from(r2.objects.get(ref.key)),dest);
    assert.equal(ref.sha256,sha(dest));
    assert.equal(ref.bytes,dest.length);
  }
  assert.equal((await claim(out.pid)).ok,true);
  const [m] = members();
  assert.deepEqual(gh.files().get("images/"+m.card),png);
  assert.deepEqual(gh.files().get("images/"+m.products[0]),clean);
  console.log("通過　形象照、名片、商品照三種格式在收件時即清除附加資訊");
}

{
  const {r2,submit,rows} = setup();
  const badFirst = await submit({image:"bad"},{allowMissingPhotos:true});
  assert.equal(badFirst.error,"invalid_pending_image","舊客戶端也不能用缺圖選項略過收件檢查");
  for(const bad of [photo(jpg,"png"),photo(tagged.subarray(0,-1)),photo(Buffer.from([255,216,255,225,223,222,255,217]))]){
    const out = await submit({image:bad});
    assert.equal(out.error,"invalid_pending_image");
    assert.equal(out.field,"image");
    assert.equal(rows().length,0);
    assert.equal(r2.objects.size,0);
  }
  console.log("通過　檔案錯標、截斷或區段長度異常均在收件時攔下");
}

const when = n => ({submittedAt:Date.UTC(2026,0,1,0,0,n)});
const inspect = async post => {
  const path = "data/_pending.json";
  const res = await post("read",{session,privatePending:true,paths:[path]});
  assert.equal(res.ok,true);
  return JSON.parse(res.files[path].text);
};
const field = (entry,key) => entry.quality.fields.find(v=>v.field===key);
{
  const {gh,r2,submit,rows,post,claim,members} = setup();
  const bytes = Buffer.from(jpg); bytes[66]++;
  const first = await submit({services:["甲一"],image:photo(jpg),products:[photo(jpg)]},when(1));
  const oldKeys = r2.keys();
  const second = await submit({services:["乙二"],image:photo(bytes),card:photo(jpg)},when(2));
  assert.equal(second.ok,true);
  assert.equal(second.replaced,1,"相同姓名、公司及專業別，只應保留最新的私有申請");
  assert.deepEqual(second.comparison,{same:false,changed:4},"應在刪舊前完成原文、圖片、新增與移除的比對");
  assert.equal(rows().length,1);
  assert.ok(oldKeys.every(k=>!r2.objects.has(k)));
  assert.notEqual(first.pid,second.pid);
  const [latest] = await inspect(post);
  assert.equal(latest.pid,second.pid);
  assert.equal(latest.quality.versions,2);
  assert.equal(latest.quality.same,false);
  assert.equal(field(latest,"services").same,false);
  assert.equal(field(latest,"services").beforeChars,2);
  assert.equal(field(latest,"services").chars,2);
  assert.equal(field(latest,"services").bytes,6);
  assert.equal(field(latest,"services").beforeBytes,6);
  assert.equal(field(latest,"image").beforeBytes,field(latest,"image").bytes);
  assert.equal(field(latest,"image").same,false);
  assert.equal(field(latest,"card").beforeBytes,0);
  assert.equal(field(latest,"product[0]").bytes,0);
  assert.equal(field(latest,"company").same,true);
  assert.ok(!/甲一|[0-9a-f]{64}|pending\/|applicants\/v1/.test(JSON.stringify(latest)));
  assert.ok(!JSON.stringify(rows()).includes("甲一"));
  assert.deepEqual(JSON.parse(gh.files().get("data/_pending.json")),[{ticket:second.pid}]);
  assert.equal((await claim(first.pid)).ok,false);
  assert.equal(members().length,0);
  const third = await submit({services:["甲一"],image:photo(jpg),products:[photo(jpg)]},when(3));
  const [sameFirst] = await inspect(post);
  assert.equal(sameFirst.quality.versions,3);
  assert.equal(sameFirst.quality.same,true,"第三份應與第一份比");
  assert.equal(r2.objects.has(keyOf(second.pid)),false);
  const fourth = await submit({services:["甲一"],image:photo(jpg),products:[photo(jpg)]},when(4));
  assert.equal(fourth.replaced,1);
  assert.deepEqual(fourth.comparison,{same:true,changed:0});
  assert.equal(r2.objects.has(keyOf(third.pid)),false);
  assert.equal((await inspect(post))[0].quality.same,true);
  assert.equal((await claim(fourth.pid)).ok,true);
  assert.equal(members().length,1);
  assert.equal(members()[0].products.length,1);
  assert.ok(!/quality|measure|baseline|firstAt|sourceHash|乙二/.test(JSON.stringify([...gh.files()])));
  assert.equal(rows().length,0);
  console.log("通過　等長異文、等大異圖、新增與移除照片、第三份對第一份、內容相同仍替換，僅能認領最新版本");
}
{
  const {submit,rows,post} = setup();
  for(const entry of [{},{name:"另一位"},{company:"其他公司"},{title:"測試工具"},{title:""},{title:" "},{company:""},{company:""}]){
    assert.equal((await submit(entry)).ok,true);
  }
  assert.equal(rows().length,8);
  assert.equal((await inspect(post)).length,8);
  const result = await submit({company:" 試驗有限公司 "});
  assert.equal(result.replaced,1);
  assert.equal(rows().length,8);
  assert.equal((await submit({name:"字".repeat(81)})).error,"bad_applicant");
  assert.equal(rows().length,8);
  console.log("通過　三項都要完整且相同，其他同名者不合併，也不拿截短的姓名比對");
}
{
  const {submit,post,r2,rows} = setup();
  const latest = await submit({services:"最新介紹",image:photo(jpg)},when(5));
  const late = await submit({services:"最早表單內容"},when(1));
  assert.equal(late.ignoredOlder,true);
  assert.equal(late.comparison.same,false);
  const middle = await submit({services:"第二份補送"},when(3));
  assert.equal(middle.ignoredOlder,true);
  assert.deepEqual(middle.comparison,late.comparison);
  assert.equal(rows().length,1);
  assert.equal(rows()[0].pid,latest.pid);
  assert.ok(!JSON.stringify(rows()).includes("最早表單內容"));
  assert.equal(r2.keys().length,2);
  const [now] = await inspect(post);
  assert.equal(now.quality.versions,3);
  assert.equal(field(now,"services").beforeChars,6);
  assert.equal(field(now,"services").chars,4);
  assert.equal(now.quality.same,false);
  assert.equal((await submit({submittedAt:"x"}, {submittedAt:Date.now()+24*3600000})).error,"bad_submission_time");
  assert.equal(rows()[0].pid,latest.pid);
  console.log("通過　舊稿晚到仍保留最新送出者，第一份只保留欄位統計及比對用摘要");
}
{
  const {submit,r2,rows,gh,post} = setup();
  const good = await submit({services:["有效內容"],image:photo(jpg)},when(1));
  const original = r2.keys();
  const before = gh.head;
  for(const bad of [{image:photo(jpg.subarray(0,-1))},{image:photo(Buffer.alloc(210000))},
    {products:[photo(jpg),""]},{products:Array(6).fill(photo(jpg))}]){
    assert.equal((await submit(bad,when(2))).ok,false);
  }
  assert.equal((await submit({image:"bad"},{allowMissingPhotos:true,...when(2)})).ok,false);
  r2.fail={op:"put",once:true};
  assert.equal((await submit({image:photo(jpg)},when(3))).ok,false);
  r2.fail={op:"get",key:keyOf(good.pid)};
  assert.equal((await submit({image:photo(jpg)},when(4))).ok,false);
  r2.fail=null;
  assert.deepEqual(r2.keys(),original);
  assert.equal(gh.head,before);
  assert.equal(rows()[0].pid,good.pid);
  assert.equal((await inspect(post))[0].services[0],"有效內容");
  console.log("通過　缺圖、壞圖、超量、暫時讀寫故障時保留完整有效稿，沒有存入半份新版");
}
{
  const {submit,post,r2,rows} = setup();
  const original = bytes=>({image:{bytes:640002,sha256:sha(bytes)}});
  const first=await submit({image:photo(jpg)}, {...when(1),sourcePhotos:original("合成圖原檔甲")});
  r2.fail={op:"delete",key:keyOf(first.pid),once:true};
  const second=await submit({image:photo(jpg)}, {...when(2),sourcePhotos:original("合成圖原檔乙")});
  assert.equal(second.ok,true);
  const [current]=await inspect(post);
  const image=field(current,"image");
  assert.equal(image.originalBytes,640002);
  assert.equal(image.originalSame,false);
  assert.equal(image.same,false);
  assert.equal(image.fileSame,true);
  assert.equal(r2.keys().length,2);
  assert.equal(rows().length,1);
  console.log("通過　縮圖相同仍能分辨原檔，舊檔暫時刪除失敗會重試");
}
{
  const {gh,submit,r2,post,rows,claim,members}=setup();
  const seed=await submit({image:photo(jpg),services:"舊內容"},when(1));
  const second=await submit({name:"另一位測試夥伴",image:photo(jpg),services:"新內容"},when(2));
  const entry=rows()[1];
  entry.name=person.name;
  delete entry.measure;
  await r2.put(keyOf(second.pid),body(entry));
  const shown=await inspect(post);
  assert.equal(shown.length,1);
  assert.equal(shown[0].pid,second.pid);
  assert.deepEqual(shown[0].services,["新內容"]);
  assert.equal(shown[0].quality.versions,2);
  assert.equal(rows().length,2,"唯讀載入不改動私有申請");
  assert.equal((await claim(seed.pid)).error,"pending_replaced");
  assert.equal((await claim(second.pid)).ok,true);
  assert.equal(rows().length,0);
  assert.equal(members().length,1);
  assert.deepEqual(members()[0].services,["新內容"]);
  assert.ok(r2.keys().every(k=>k.startsWith('live/')));
  assert.deepEqual(JSON.parse(gh.files().get("data/_pending.json")),[]);
  console.log("通過　升級前的重複申請只顯示最新一筆，認領時一次清理舊稿、保留公開照片");
}

{
  const {gh,r2,submit,rows} = setup();
  const prior = await submit({image:photo(jpg)},when(1));
  const old = r2.keys(), head = gh.head;
  const write = r2.put.bind(r2);
  for(const kind of ["applicants/","pending/"]){
    r2.put = async (key,data,opts)=>{
      const out=await write(key,data,opts);
      if(key.startsWith(kind))r2.corrupt(key,Buffer.alloc(32,5));
      return out;
    };
    const broken = await submit({services:"不完整的新版",image:photo(jpg)},when(2));
    assert.equal(broken.ok,false);
    assert.deepEqual(r2.keys(),old);
    assert.equal(rows()[0].pid,prior.pid);
    assert.equal(gh.head,head);
  }
  r2.put = write;
  const fetchBefore=globalThis.fetch;
  globalThis.fetch=async (url,opts)=>{
    const reply=await fetchBefore(url,opts);
    if(opts?.method==="PUT") throw Object.assign(Error("模擬伺服器已儲存但回覆逾時"),{name:"AbortError"});
    return reply;
  };
  const good = await submit({image:photo(jpg),services:"完整的新版"},when(3));
  globalThis.fetch=fetchBefore;
  assert.equal(good.ok,true);
  assert.equal(rows().length,1);
  assert.equal(rows()[0].pid,good.pid);
  assert.deepEqual(rows()[0].services,["完整的新版"]);
  assert.ok(old.every(k=>!r2.objects.has(k)));
  console.log("通過　新照片或新紀錄回讀不符時保留舊稿，索引已提交但逾時會重新查證");
}
{
  const {gh,r2,submit,rows} = setup();
  const old = await submit({image:photo(jpg)},when(1));
  const fetchBefore=globalThis.fetch;
  let interrupted = false;
  globalThis.fetch=async (url,opts)=>{
    if(opts?.method==="PUT")interrupted=true;
    if(interrupted)throw Object.assign(Error("模擬無法查證寫入狀態"),{name:"AbortError"});
    return fetchBefore(url,opts);
  };
  const uncertain = await submit({image:photo(jpg)},when(2));
  globalThis.fetch=fetchBefore;
  assert.equal(uncertain.error,"pending_write_uncertain");
  assert.equal(rows()[0].pid,old.pid);
  assert.equal(r2.keys().length,4);
  assert.ok(!gh.files().get("data/_pending.json").includes(person.name));
  console.log("通過　無法核對伺服器寫入時不誤刪任何一版");


}
