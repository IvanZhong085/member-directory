#!/usr/bin/env node
/* 把 data/ 底下的分組檔合併成前台用的 data.js。
   ★ 真實來源是 data/*.json,data.js 只是產出物 ★

   data/_index.json   分會結構:分組順序、代號、組名、內部 id(只有總管理員能改)
   data/<code>.json   該組的組長、招募席位、成員陣列(該組組長與總管理員可改)

   用法:在 repo 根目錄執行  node tools/build-data.mjs
   由 GitHub Action 在 data/ 有變動時自動執行;內容沒變重跑也不會產生差異(冪等)。 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = join(ROOT, "data");
export const INDEX_FILE = join(DATA_DIR, "_index.json");

/* 分組物件的鍵順序:與歷史上的 data.js 一致,換順序會讓整份檔案產生無意義的 diff */
// 公開欄位與型別。單檔 Worker 和離線產生器共用相同規則，測試會比對兩者。
const PUBLIC_TEXT = ["number","name","title","image","card","company","companyPosition","business_items","website","id","updatedAt"];
const PUBLIC_LIST = ["services","targets","have","want","tagline","products"];
function publicMember(member){
  const result = {};
  for(const [k,v] of Object.entries(member || {})){
    if(PUBLIC_TEXT.includes(k) && typeof v === "string") result[k] = v;
    if(PUBLIC_LIST.includes(k) && Array.isArray(v)) result[k] = v.filter(x => typeof x === "string");
    if(k === "dataIssue" && typeof v === "boolean") result[k] = v;
  }
  return result;
}
function publicGroup(group){
  const result = {};
  for(const [k,v] of Object.entries(group || {})){
    if(["code","name","leader","room","id"].includes(k) && typeof v === "string") result[k] = v;
    if(k === "recruiting" && Array.isArray(v)) result[k] = v.filter(x => typeof x === "string");
    if(k === "members" && Array.isArray(v)) result[k] = v.map(publicMember);
  }
  return result;
}

const GROUP_KEY_ORDER = ["code", "name", "leader", "room", "members", "id", "recruiting"];
/* 各鍵的歸屬:index=分會結構(總管理員),group=分組內容(該組組長) */
const INDEX_KEYS = new Set(["code", "name", "id"]);

export const groupFileName = code => String(code).trim().toLowerCase() + ".json";
export const groupFilePath = code => join(DATA_DIR, groupFileName(code));

/* 讀 data/ → 還原成與舊 data.js 完全同構的 GROUPS 陣列 */
export function loadGroups(){
  if(!existsSync(INDEX_FILE)) throw new Error("找不到 data/_index.json");
  const index = JSON.parse(readFileSync(INDEX_FILE, "utf8"));
  if(!Array.isArray(index)) throw new Error("data/_index.json 必須是陣列");

  /* 代號重複的話,兩筆都會讀同一個 <code>.json,合出兩個相同的組:前台重複顯示、
     人數灌兩倍、roster 每人多一列,而且整條鏈路不報錯。寧可讓 Action 在這裡紅一次。
     用正規化後的檔名(小寫)比對,因為 groupFilePath 本來就 case-insensitive。 */
  const seenCode = new Set();
  for(const entry of index){
    const key = groupFileName(entry.code);
    if(seenCode.has(key)) throw new Error(`data/_index.json 有重複的分組代號:${entry.code}`);
    seenCode.add(key);
  }

  return index.map(entry => {
    const path = groupFilePath(entry.code);
    if(!existsSync(path)) throw new Error(`_index.json 列出了 ${entry.code},但找不到 data/${groupFileName(entry.code)}`);
    const body = JSON.parse(readFileSync(path, "utf8"));
    const g = {};
    for(const k of GROUP_KEY_ORDER) g[k] = INDEX_KEYS.has(k) ? (entry[k] ?? "") : (body[k] ?? (k === "members" || k === "recruiting" ? [] : ""));
    return publicGroup(g);
  });
}

export function serializeDataJs(groups){
  return "// 會員名錄資料檔 — 由後台編輯器 admin.html 產生/更新\n" +
         "// 直接用文字編輯器修改也可以；欄位說明見 README.md\n" +
         "const GROUPS = " + JSON.stringify(groups.map(publicGroup), null, 2) + ";\n" +
         "if (typeof module !== 'undefined') { module.exports = GROUPS; }\n";
}

/* Compatibility export for chart tools. The master member fields are the only source.
   Only the three approved public fields are emitted; audit evidence stays outside the repository. */
export function serializePublicProfiles(groups){
  const profiles = {};
  for(const g of groups) for(const m of g.members){
    if(!m.id || Object.prototype.hasOwnProperty.call(profiles, m.id)) throw new Error("Missing or duplicate member ID");
    profiles[m.id] = { name:m.name || "", company:m.company || "", position:m.companyPosition || "" };
  }
  return JSON.stringify(profiles, null, 2) + "\n";
}

/* 防呆:名單突然變空或大量減少時拒絕重建。
   為什麼:data.js、m/ 個人頁、sitemap、roster.csv(連動 Google 試算表)全都由這裡往下產生並自動上線,
   一次空資料或舊草稿覆蓋(10/1 發生過)就會把整個前台清空。正常的刪人一次只少幾位;
   真的要大量刪除時,手動執行「同步網站資料」並勾選 allow_shrink(或本機設 ALLOW_SHRINK=1)。 */
const SHRINK_LIMIT = { members: 10, ratio: 0.2, groups: 2 };
export function checkShrink(prev, next, allow = false){
  const count = gs => ({ groups: gs.length, members: gs.reduce((n, g) => n + ((g && g.members) || []).length, 0) });
  const a = count(prev || []), b = count(next);
  if(b.groups === 0 || b.members === 0) throw new Error(`名單是空的(${b.groups} 組、${b.members} 位),拒絕重建 data.js。`);
  if(allow || a.members === 0) return;
  const lostM = a.members - b.members, lostG = a.groups - b.groups;
  if(lostM > SHRINK_LIMIT.members || lostM > a.members * SHRINK_LIMIT.ratio || lostG > SHRINK_LIMIT.groups){
    throw new Error(`名單驟減:由 ${a.groups} 組 ${a.members} 位 → ${b.groups} 組 ${b.members} 位,拒絕重建 data.js。` +
      `若確定要大量刪除,請手動執行「同步網站資料」並勾選 allow_shrink(本機:ALLOW_SHRINK=1)。`);
  }
}
/* 讀目前 repo 裡的 data.js(上一次發布的結果);讀不到就當作沒有前例 */
export function loadPrevGroups(file){
  if(!existsSync(file)) return [];
  try{ return createRequire(import.meta.url)(file); }catch(e){ return []; }
}

/* 直接執行時才寫檔;被 import 當函式庫時不動任何東西
   (extract-inline-photos.mjs 會 import 這支拿 INDEX_FILE / groupFilePath,不能拿掉這道)。

   用 pathToFileURL 而不是自己拼 `file://` + 路徑:兩者在很多情況下對不起來,
   而且對不起來時是**靜默的** —— 整段不執行、exit 0、一行輸出都沒有,
   跑的人只會看到指令秒退,合理地以為成功了。
   會對不起來的情況:路徑含空白或非 ASCII 字元(這是個全中文專案,clone 到
   ~/文件/ 底下就中)、以及 Windows 的磁碟機代號與反斜線。 */
if(import.meta.url === pathToFileURL(process.argv[1]).href){
  const groups = loadGroups();
  const out = join(ROOT, "data.js");
  checkShrink(loadPrevGroups(out), groups, process.env.ALLOW_SHRINK === "1");
  const next = serializeDataJs(groups);
  const profilePath = join(DATA_DIR, "_public-profiles.json");
  const profileText = serializePublicProfiles(groups);
  if(!existsSync(profilePath) || readFileSync(profilePath, "utf8") !== profileText) writeFileSync(profilePath, profileText);
  const prev = existsSync(out) ? readFileSync(out, "utf8") : "";
  if(next === prev){
    console.log("data.js 內容未變,不重寫。");
  } else {
    writeFileSync(out, next);
    const total = groups.reduce((n, g) => n + g.members.length, 0);
    console.log(`data.js 已重建:${groups.length} 組、${total} 位成員。`);
  }
}
