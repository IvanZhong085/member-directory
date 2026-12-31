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
  for(const bad of [photo(jpg,"png"),photo(tagged.subarray(0,-1)),photo(Buffer.from([255,216,255,225,223,222,255,217]))]){
    const out = await submit({image:bad});
    assert.equal(out.error,"invalid_pending_image");
    assert.equal(out.field,"image");
    assert.equal(rows().length,0);
    assert.equal(r2.objects.size,0);
  }
  console.log("通過　檔案錯標、截斷或區段長度異常均在收件時攔下");
}
