#!/usr/bin/env node
/* 產生照片縮圖(images/t/<檔名>-{s,m,l}.webp)。

   為什麼需要:名錄首頁每個分組卡疊 4 顆 30px 的小頭像,成員卡約 200~300px 寬,
   但過去一律直接載入原始照片(900~1200px、40~140KB 的 JPG)。桌機開首頁要下載
   約 3.4MB 照片,其中絕大部分像素被瀏覽器縮小後丟掉 —— 這是載入慢的最大單一原因。

   三種尺寸(寬度,保持原比例,WebP):
     s = 96px   分組卡頭像、上一位/下一位(顯示 30~48px,3 倍螢幕也夠)
     m = 480px  成員卡(顯示約 200~300px)
     l = 800px  成員內頁大照片
   原圖保留不動:分享卡、LINE 預覽(og:image)、後台都還是用原圖。

   前台找不到縮圖時會自動改載原圖(app.js 的 error 事件後備),所以縮圖慢一步產生不會開天窗。

   用法:在 repo 根目錄執行  node tools/build-thumbs.mjs
   需要 sharp。GitHub Action 會裝在暫存目錄並用 SHARP_DIR 指過來;本機可自行
   `npm i --no-save sharp` 或同樣設定 SHARP_DIR。
   冪等:同一張原圖重跑產出相同位元組,不會產生多餘的提交;原圖刪掉的縮圖會被清掉。 */
import { readdirSync, mkdirSync, existsSync, unlinkSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "images");
const OUT = join(SRC, "t");
export const SIZES = { s: 96, m: 480, l: 800 };

const require = createRequire(process.env.SHARP_DIR ? join(process.env.SHARP_DIR, "_.js") : import.meta.url);
const sharp = require("sharp");
sharp.cache(false);

mkdirSync(OUT, { recursive: true });
const wanted = new Set();
const todo = [];
let made = 0, kept = 0;
const force = process.env.FORCE_THUMBS === "1";
const HASHED_NAME_RE = /_[0-9a-f]{10}\.(jpe?g|png|webp)$/i;
for(const f of readdirSync(SRC)){
  if(!/\.(jpe?g|png|webp)$/i.test(f)) continue;
  const base = f.replace(/\.[^.]+$/, "");
  const names = Object.keys(SIZES).map(key => `${base}-${key}.webp`);
  names.forEach(n => wanted.add(n));
  if(!force && HASHED_NAME_RE.test(f) && names.every(n => existsSync(join(OUT, n)))){
    kept += names.length;
    continue;
  }
  todo.push({ f, base });
}

async function processOne({ f, base }){
  const input = readFileSync(join(SRC, f));
  await Promise.all(Object.entries(SIZES).map(async ([key, w]) => {
    const name = `${base}-${key}.webp`;
    const buf = await sharp(input).rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: key === "s" ? 70 : 72, effort: 6 })
      .toBuffer();
    const out = join(OUT, name);
    if(existsSync(out) && readFileSync(out).equals(buf)){ kept++; return; }
    writeFileSync(out, buf); made++;
  }));
}

const CONC = 4;
for(let i = 0; i < todo.length; i += CONC){
  await Promise.all(todo.slice(i, i + CONC).map(processOne));
}
let removed = 0;
for(const f of readdirSync(OUT)){
  if(!wanted.has(f)){ unlinkSync(join(OUT, f)); removed++; }
}
console.log(`縮圖:新增/更新 ${made} 張,未變 ${kept} 張,清除 ${removed} 張。`);
