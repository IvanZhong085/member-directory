/* 用相同的預覽、伺服器資料和空待審清單驗證發布確認。
   全部請求由測試攔截，照片由畫布產生，不使用會員資料或真正的帳號。 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { serializeDataJs } from "../tools/build-data.mjs";

const site = createRequire(import.meta.url)("../site-config.js");
const origin = "http://127.0.0.1:36740";
const entry = { code:"A1", name:"測試小組", id:"g1" };
const group = {
  leader:"測試", room:"1", recruiting:[],
  members:[{
    id:"g1_m1", name:"測試人物", number:"001", title:"測試項目", company:"測試公司",
    image:"", card:"", products:[], services:[], have:[], want:[], tagline:[]
  }]
};
const files = {
  "data/_index.json":[entry],
  "data/a1.json":group,
  "data/_pending.json":[]
};
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH || undefined });

async function verify(action, field, width){
  const context = await browser.newContext({ viewport:{width, height:940}, serviceWorkers:"block" });
  const dialogs = [], published = [], errors = [];
  let consent = false, release;
  const gate = new Promise(resolve => { release = resolve; });
  try{
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), file = url.pathname.slice(1);
      if(url.origin === origin){
        if(file === "data.js") return route.fulfill({contentType:"text/javascript", body:serializeDataJs([{...entry,...group}])});
        if(Object.hasOwn(files, file)) return route.fulfill({json:files[file]});
        if(!/^[a-z0-9_-]+\.(js|css|html)$/.test(file)) return route.abort();
        return route.fulfill({path:fileURLToPath(new URL("../"+file, import.meta.url))});
      }
      if(url.origin !== new URL(site.RELAY_URL).origin) return route.abort();
      const reply = json => route.fulfill({headers:{"access-control-allow-origin":"*"}, json});
      if(file === "ping") return reply({ok:true, caps:{files:true,read:true,privatePending:true,accountSession:true}});
      if(file === "login") return reply({ok:true, session:"isolated-test", expiresInSeconds:1800, user:"demo", role:"owner", group:""});
      if(file === "read"){
        const [p] = req.postDataJSON().paths;
        await gate;
        return reply({ok:true,files:{[p]:{exists:true, text:JSON.stringify(files[p],null,2)+"\n",hash:"mock",blobSha:"test"}}});
      }
      if(file === "publish") published.push(req.postDataJSON());
      return reply({ok:true});
    });

    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", async dialog => {
      const notice = dialog.type() === "confirm" && dialog.message().includes("本人同意公開") && dialog.message().includes("照片、名片");
      dialogs.push(notice);
      if(notice && consent) await dialog.accept();
      else await dialog.dismiss();
    });

    await page.goto(origin+"/admin.html", {waitUntil:"networkidle"});
    await page.fill("#lock-user","demo");
    await page.fill("#lock-pass","test-only");
    await page.click("#lock-enter");
    const card = page.locator(".mem-card").first();
    await card.waitFor();
    assert(await card.evaluate(el => el.closest(".adm-wrap").inert), "先確認看到不可編輯的預覽");
    release();
    await page.waitForFunction(() => !document.body.classList.contains("adm-syncing"));

    const picture = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 360; c.height = 260;
      c.getContext("2d").fillRect(20,20,180,90);
      return c.toDataURL("image/jpeg").split(",")[1];
    });
    await card.locator('input[data-act="'+action+'"]').setInputFiles({
      name:"sample.jpg", mimeType:"image/jpeg", buffer:Buffer.from(picture,"base64")
    });
    if(action === "file") await page.click("#crop-ok");
    await card.locator('img[src^="data:image/"]').first().waitFor({state:"attached"});

    await page.click("#btn-publish");
    await page.waitForFunction(() => !document.querySelector("#btn-publish").disabled);
    assert.deepEqual(dialogs,[true],field+" 必須顯示同意確認");
    assert.equal(published.length,0,"取消不能送出任何檔案");
    consent = true;
    const sent = page.waitForResponse(res => new URL(res.url()).pathname === "/publish");
    await page.click("#btn-publish");
    await sent;
    assert.deepEqual(dialogs,[true,true],"取消後再試仍要確認");
    assert.equal(published.length,1);
    assert.equal(published[0].photoConsentConfirmed,true,"發布要附上這次的照片確認");
    const photos = published[0].files.filter(f => f.path.startsWith("images/"));
    const body = published[0].files.find(f => f.path === "data/a1.json");
    assert.equal(photos.length,1);
    const member = JSON.parse(Buffer.from(body.contentB64,"base64").toString("utf8")).members[0];
    assert.equal("images/"+(field === "products" ? member.products[0] : member[field]),photos[0].path);
    assert.deepEqual(errors,[]);
    console.log(field, width, "取消未送出，確認後只送出一份正確的圖片與資料");
  } finally {
    release();
    await context.close();
  }
}

try{
  await verify("file", "image", 1280);
  await verify("cardfile", "card", 390);
  await verify("prodfile", "products", 1280);
}finally{
  await browser.close();
}
