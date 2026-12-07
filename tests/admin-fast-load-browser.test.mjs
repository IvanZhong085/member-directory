/* 後台秒開(2026-12)瀏覽器測試。
   守住三件事:
   1. 讀資料是「一個檔一個請求、同時送出」,不是一包讓 Worker 逐檔讀(那是原本 3~4 秒的主因)。
   2. 登入成功/重新整理時,先用公開網站預抓或上次的快取把畫面畫出來,伺服器回來前編輯區是 inert
      (點不了、打不了字),回來後才能編輯 —— 版本基準只來自伺服器。
   3. 登出清掉快取;伺服器讀取失敗時不會卡在 inert。
   所有 Worker 請求都在本機攔截,不會送出任何真的登入或讀取。 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const server = createServer(async (req, res) => { try{
  const path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if(!path.startsWith(resolve(root) + sep)){ res.writeHead(403).end(); return; }
  const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}[extname(path)];
  res.setHeader('Content-Type', (mime || 'application/octet-stream') + '; charset=utf-8'); res.end(await readFile(path));
}catch{ res.writeHead(404).end(); } });
await new Promise(r => server.listen(30000 + Math.floor(Math.random()*10000), '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const index = JSON.parse(await readFile(resolve(root, 'data/_index.json'), 'utf8'));
const expectedReads = index.length + 2;   // 結構檔 + 待認領區 + 每組一個檔
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
try{
  const context = await browser.newContext({ viewport:{ width:1280, height:900 } });
  let gate = null, readMode = 'ok';
  const reads = [];
  const hold = () => { let release; const p = new Promise(r => { release = r; }); gate = { p, release }; };
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if(u.hostname === '127.0.0.1') return route.continue();
    if(u.hostname !== 'member-directory-relay.retetrhjj123.workers.dev') return route.abort();
    const json = b => route.fulfill({ contentType:'application/json', body: JSON.stringify(b) });
    if(u.pathname === '/ping') return json({ ok:true, caps:{ files:true, read:true } });
    if(u.pathname === '/login') return json({ ok:true, session:'test-session', expiresInSeconds:1800, user:'ivan', role:'owner', group:'' });
    if(u.pathname === '/read'){
      const { paths } = route.request().postDataJSON();
      reads.push(paths);
      if(gate) await gate.p;
      if(readMode === 'fail') return route.fulfill({ status:502, contentType:'application/json', body: JSON.stringify({ ok:false, error:'github_timeout' }) });
      const files = {};
      for(const p of paths){
        try{ const text = await readFile(resolve(root, p), 'utf8'); files[p] = { exists:true, text, hash:'h-' + p, blobSha:'b-' + p }; }
        catch{ files[p] = { exists:false }; }
      }
      return json({ ok:true, files });
    }
    return json({ ok:true });
  });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const state = () => page.evaluate(() => ({
    syncing: document.body.classList.contains('adm-syncing'),
    inert: document.querySelector('.adm-wrap').inert,
    cards: document.querySelectorAll('.mem-card').length,
    cache: !!localStorage.getItem('member-directory-admin-cache-v1:all'),
    error: /載入資料失敗/.test(document.getElementById('adm-main').textContent),
  }));

  // ── 第一次登入(這台裝置沒有快取):打密碼時就從公開網站預抓,登入成功立刻有畫面 ──
  await page.goto(base + '/admin.html');
  await page.waitForLoadState('networkidle');
  hold();
  await page.fill('#lock-user', 'ivan'); await page.fill('#lock-pass', 'pw');
  await page.click('#lock-enter');
  await page.locator('.mem-card').first().waitFor();
  await page.waitForTimeout(300);
  let s = await state();
  ok(s.syncing && s.inert, '伺服器還沒回來前,編輯區應該是 inert');
  ok(s.cards > 0, '第一次登入應該先用公開網站的資料畫出成員卡');
  ok(reads.length === expectedReads, `應該一次同時送出 ${expectedReads} 個讀取請求(實際 ${reads.length})`);
  ok(reads.every(p => p.length === 1), '每個讀取請求只帶一個檔');
  gate.release(); gate = null;
  await page.waitForFunction(() => !document.body.classList.contains('adm-syncing'));
  s = await state();
  ok(!s.inert && s.cards > 0, '同步完成後可以編輯');
  ok(s.cache, '成功載入後應留下快取');
  ok(reads.length === expectedReads, '猜對所有分組檔時不應該再補讀');

  // ── 重新整理(session 還在):用快取秒開 ──
  reads.length = 0; hold();
  await page.reload();
  await page.locator('.mem-card').first().waitFor();
  s = await state();
  ok(s.syncing && s.inert && s.cards > 0, '重新整理時先用快取畫面、編輯區 inert');
  gate.release(); gate = null;
  await page.waitForFunction(() => !document.body.classList.contains('adm-syncing'));
  ok(!(await state()).inert, '重新整理同步完成後可以編輯');

  // ── 伺服器讀取失敗:不能卡在 inert ──
  readMode = 'fail';
  await page.reload();
  await page.waitForFunction(() => /載入資料失敗/.test(document.getElementById('adm-main').textContent));
  s = await state();
  ok(!s.syncing && !s.inert && s.error, '讀取失敗時應顯示錯誤並解除 inert');
  readMode = 'ok';

  // ── 登出清掉快取 ──
  await page.reload();
  await page.waitForFunction(() => !document.body.classList.contains('adm-syncing') && document.querySelector('.mem-card'));
  await page.click('#btn-logout');
  ok(!(await state()).cache, '登出後快取應被清掉');
  ok(errors.length === 0, '不應有頁面錯誤:' + errors.join(' | '));
  console.log(`admin-fast-load-browser: PASS (${passed} 項)`);
}finally{
  await browser.close(); server.close();
}
