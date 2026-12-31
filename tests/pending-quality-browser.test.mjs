/* 真正的表單轉檔、Worker 與後台。只使用合成圖片、假雲端硬碟與記憶體中的 Git/R2。
   所有瀏覽器請求一律在測試內攔截，不可寫入正式名錄或觸發通知。 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {serializeDataJs} from '../tools/build-data.mjs';
import {FakeGitHub,FakeR2,TEST_ACCOUNTS,loadWorker} from './github-model.mjs';
import site from '../site-config.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
try {
const origin='http://127.0.0.1:36740';
const profile=await web.newContext({serviceWorkers:'block',viewport:{width:1280,height:800}});
const page=await profile.newPage();
const entry={code:'A1',name:'測試組',id:'g3'};
const group={leader:'測試',room:'',members:[{
  id:'g3_m1',name:'原測試成員',company:'示範公司',number:'001',image:'',card:'',products:[],
  tagline:[],have:[],want:[],targets:[],services:[],title:'示範項目'
}],recruiting:[]};
const name="測試新夥伴", pendingPath="data/_pending.json";
const jsonText=value=>JSON.stringify(value,null,2)+"\n";
const gh=new FakeGitHub({"data/_index.json":jsonText([entry]),"data/a1.json":jsonText(group),[pendingPath]:jsonText([])});
const worker=loadWorker("worker/publish-relay.js",fs);
const bucket=new FakeR2();
const env={
  GH_OWNER:"O", GH_REPO:"R",GH_BRANCH:"main",GH_TOKEN:"t",ADMIN_USERS:TEST_ACCOUNTS,
  SESSION_SECRET:"x".repeat(48), INTAKE_SECRET:"fixture", ALLOWED_ORIGIN:origin,
  RATE_LIMIT:{get:async()=>null,put:async()=>{}},PENDING_IMAGES:bucket
};
gh.install();
const send=(key,body)=>worker.__worker.fetch(new Request("https://relay.test/"+key,
  {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),env);

// 用瀏覽器產生能真的解碼的測試 JPEG，再放入一個不影響像素的註解。
const jpeg=Buffer.from(await page.evaluate(()=>{
  const c=document.createElement("canvas"); c.width=320;c.height=400;
  const ctx=c.getContext("2d");
  ctx.fillStyle="#2a5760"; ctx.fillRect(0,0,320,400);
  ctx.fillStyle="#f0cca2"; ctx.beginPath();ctx.arc(160,146,54,0,2*Math.PI);ctx.fill();
  ctx.beginPath();ctx.arc(160,339,112,Math.PI,0);ctx.fill();
  return c.toDataURL("image/jpeg",0.9).split(",")[1];
}),"base64");
const marked=Buffer.concat([jpeg.subarray(0,2),Buffer.from([255,254,0,5,65,66,67]),jpeg.subarray(2)]);
const digest=b=>crypto.createHash("sha256").update(b).digest("hex");
let latest;
async function submit(version,services,asset,card){
  const original=Buffer.alloc(456120,asset);
  const apps={
    Utilities:{base64Encode:bytes=>Buffer.from(bytes).toString("base64")},
    Logger:{log(){}},ScriptApp:{getOAuthToken:()=>"test-only"},
    UrlFetchApp:{fetch(url,opts){
      if(url.startsWith("https://www.googleapis.com/drive/v3/files/")){
        return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({
          thumbnailLink:"https://image.test/upload=s220",size:String(original.length),sha256Checksum:digest(original)
        })};
      }
      if(url.startsWith("https://image.test/upload=w")){
        const b=url.endsWith("900") ? original : marked;
        return {getResponseCode:()=>200,getBlob:()=>({getContentType:()=>"image/jpeg",getBytes:()=>Array.from(b)})};
      }
      assert.equal(url,"https://relay.test/intake");
      assert.equal(opts.followRedirects,false);
      return JSON.parse(opts.payload);
    }}
  };
  vm.runInNewContext(fs.readFileSync("tools/google-form.gs","utf8"),apps);
  const answers={"姓名":name,"行業／職稱":"測試職業","所屬公司":"示範測試公司","服務項目":services,
    "形象照":["file-demo-portrait"],"名片照片":card?["file-demo-card"]:[]};
  const response={getTimestamp:()=>new Date(Date.UTC(2026,0,1,0,0,version)),
    getItemResponses:()=>Object.entries(answers).map(([title,v])=>({
      getItem:()=>({getTitle:()=>title}),getResponse:()=>v
    }))};
  const prep=apps.prepareNewMember_(response);
  const packet=apps.postNewMember_("https://relay.test",env.INTAKE_SECRET,prep.applicant,prep);
  assert.ok(!JSON.stringify(packet).includes("file-demo"));
  const result=await (await send("intake",packet)).json();
  assert.equal(result.ok,true);
  assert.equal(result.pending,1);
  assert.equal(result.replaced,version===1 ? 0 : 1);
  assert.deepEqual(JSON.parse(gh.files().get(pendingPath)),[{ticket:result.pid}]);
  if(latest)assert.ok(!bucket.keys().some(k=>k.includes(latest)));
  latest=result.pid;
}
await submit(1,"甲一",1,false);
await submit(2,"乙二",2,true);
const token=await worker.makeSession(env.SESSION_SECRET,{name:"owner",role:"owner",group:""},"fixture");
let claims=0,publishes=0,errors=[],dialogs=[],ok=false,release;
const gate=new Promise(resolve=>{release=resolve});
await profile.route("**/*",async route=>{
  const r=route.request(), u=new URL(r.url()),f=u.pathname.slice(1);
  const reply=json=>route.fulfill({headers:{"access-control-allow-origin":"*"},json});
  if(u.origin===origin){
    if(f==="data.js") return route.fulfill({contentType:"text/javascript",body:serializeDataJs([{...entry,...group}])});
    if(/^[\w-]+\.(html|js|css)$/.test(f)&&fs.existsSync(f))return route.fulfill({path:path.resolve(f)});
    return route.abort();
  }
  if(u.origin!==new URL(site.RELAY_URL).origin)return route.abort();
  if(r.method()==="OPTIONS")return route.fulfill({status:204,headers:{
    "access-control-allow-origin":"*","access-control-allow-methods":"POST","access-control-allow-headers":"content-type"
  }});
  if(f==="login")return reply({ok:true,session:token,expiresInSeconds:1800,user:"demo",role:"owner",group:""});
  if(f==="ping")return reply({ok:true,caps:{files:true,read:true,privatePending:true,pendingPhoto:true,accountSession:true,claim:true,pendingLatest:true}});
  if(f==="publish")publishes++;
  if(!["read","pending-photo","claim"].includes(f))return reply({ok:true});
  const v=r.postDataJSON();
  if(f==="claim"){
    if(v.pid!==latest || v.group!=="A1" || !v.photoConsentConfirmed || v.allowMissingImages) errors.push("認領資料不符");
    claims++;
    if(claims===1){
      await submit(3,"甲一",1,false);
      gh.pushFiles({"data/_index.json":jsonText([{code:"B1",name:"其他組",id:"g4"},entry]),
        "data/b1.json":jsonText({...group,members:[]})},"新組排到最前面");
    }
    else await gate;
  }
  const res=await send(f,v);
  await route.fulfill({status:res.status,body:Buffer.from(await res.arrayBuffer()),
    headers:{"access-control-allow-origin":"*","content-type":res.headers.get("content-type")}});
});
page.setDefaultTimeout(12000);
page.on('pageerror',e=>errors.push(e.name));
page.on('dialog',async d=>{
  const kind=d.message().includes('捨棄尚未發布的變更')?'discard':d.message().includes('本人同意公開')&&d.message().includes(name)?'consent':'other';
  if(kind==='consent'&&!d.message().includes('A1・測試組'))errors.push("認領前未顯示組別");
  dialogs.push(kind);if((kind==='consent'&&ok))await d.accept();else await d.dismiss();
});
await page.goto(origin+'/admin.html',{waitUntil:'networkidle'});
await page.fill('#lock-user','demo');await page.fill('#lock-pass','test-only');await page.click('#lock-enter');
await page.waitForSelector('#pending-wrap [data-claim]');assert.equal(await page.inputValue('[data-pick]'),'g3');
const key="member-directory-draft-v2:all:demo";
const saved = () => page.evaluate(key=>sessionStorage.getItem(key),key);
const banner = page.locator("#draft-banner");
const ready = async () => {
  await page.locator("#pending-wrap [data-claim]").waitFor();
  await page.waitForFunction(()=>!document.body.classList.contains("adm-syncing"));
};
await page.click('#btn-save');
assert.equal(await banner.isVisible(), false, "沒有修改，暫存不能擋住認領");
assert.equal(await saved(),null);
await page.click('#btn-publish');
await page.waitForFunction(()=>!document.querySelector('#btn-publish').disabled);
assert.match(await page.textContent('#toast'),/沒有偵測到任何變更/);
assert.equal(await banner.isVisible(),false);
assert.equal(publishes,0);
console.log("通過　空草稿不擋認領，沒變更也不送發布");

await page.fill("#g-leader","改過的組長");
await page.click("#btn-save");
assert.equal(await banner.isVisible(),true);
const draft=JSON.parse(await saved());
assert.equal(draft.data[0].leader,"改過的組長");
assert.ok(!JSON.stringify(draft).includes(name));
await page.click("[data-claim]");
assert.match(await page.textContent("#toast"),/尚未發布的修改/);
assert.deepEqual(dialogs,[]);
assert.equal(claims,0);
await page.reload(); await ready();
assert.equal(await page.inputValue("#g-leader"),"改過的組長");
assert.equal(await banner.isVisible(),true);
await page.fill("#g-leader","測試");
await page.click("#btn-save");
assert.equal(await banner.isVisible(),false);
assert.equal(await saved(),null);
console.log("通過　確實改過的草稿可以接續編輯，改回原值後解除提醒");

draft.data[0].leader="測試";
const inject = async obj => {
  await page.evaluate(([k,v])=>sessionStorage.setItem(k,JSON.stringify(v)),[key,obj]);
  await page.reload();
  await ready();
};
await inject({...draft,sentBody:{"data/a1.json":"上次未確認的送出內容"}});
assert.equal(await banner.isVisible(),true);
assert.ok(await saved());
await inject({...draft,moved:{"g3_m2":"g4_m1"}});
assert.equal(await banner.isVisible(),true);
await inject({...draft,unmergeable:["data/a1.json"]});
assert.equal(await banner.isVisible(),true);
await inject(draft);
assert.equal(await banner.isVisible(),false);
assert.equal(await saved(),null);
console.log("通過　原版空草稿載入即清除，衝突、換組、發布待確認的草稿都保留");

const detail=page.locator(".pend-quality details");
await detail.locator("summary").click();
const preview=await detail.textContent();
assert.match(preview,/第一版/);
assert.match(preview,/服務.*2 字.*2 字.*不同/);
const fileSize=jpeg.length.toLocaleString("zh-TW");
assert.match(preview,new RegExp("形象照.*"+fileSize+".*"+fileSize));
assert.match(preview,/乙二|服務項目/);
assert.ok(!(await page.textContent('#pending-list')).includes('甲一'));
assert.match(preview,/原檔.*456,120.*456,120.*不同/);
assert.match(preview,/名片.*新增/);
assert.match(preview,/公司.*相同/);
await page.setViewportSize({width:390,height:850});
assert.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
await page.setViewportSize({width:1280,height:800});
assert.equal(await page.evaluate(v=>JSON.stringify([sessionStorage,localStorage]).includes(v),name),false);
console.log("通過　桌機和手機可展開同字數、同檔案大小的實際差異，待審資料不進草稿與快取");

await page.click('[data-claim]');
assert.deepEqual(dialogs,['consent']);assert.equal(claims,0);
ok=true;
await page.click('[data-claim]');
await page.waitForFunction(()=>document.querySelector(".pend-quality summary")?.textContent.includes("共 3 份"));
assert.equal(await page.locator('[data-claim]').getAttribute("data-claim"),latest);
assert.equal(await page.inputValue('[data-pick]'),'g3',"小組排序已改，仍保留正確的 A1 選項");
assert.match(await page.textContent('#toast'),/最新版/);
assert.equal(claims,1);
assert.equal(await page.locator(".mem-card").count(),1);
assert.match(await page.locator(".pend-quality").innerText(),/相同/);
await page.click('[data-claim]');
await page.waitForFunction(()=>document.querySelector('[data-claim]').disabled);
assert.equal(claims,2);
await page.locator('[data-claim]').evaluate(b=>b.click());
assert.equal(claims,2);
release();
await page.locator('#pending-wrap').waitFor({state:'hidden'});
assert.equal(await page.locator('.mem-card').count(),2);
assert.equal(claims,2);
assert.equal(publishes,0);
assert.deepEqual(dialogs,["consent","consent","consent"]);
assert.deepEqual(errors,[]);
const official=JSON.parse(gh.files().get("data/a1.json")).members;
assert.equal(JSON.parse(gh.files().get("data/b1.json")).members.length,0);
assert.equal(official.length,2);
assert.equal(official[1].name,name);
assert.deepEqual(official[1].services,["甲一"]);
assert.deepEqual(gh.files().get("images/"+official[1].image),jpeg);
assert.equal(official[1].card,"");
assert.deepEqual(JSON.parse(gh.files().get(pendingPath)),[]);
assert.ok(bucket.keys().every(k=>k.startsWith("live/")));
assert.ok(!/乙二|originalHash|p_[a-f0-9]{32}|file-demo/.test(JSON.stringify([...gh.files()])));
console.log("通過　取消保留原申請，過期票號重讀新版並重新確認，連點只送一次，最後只新增一人");
}finally{await web.close()}
