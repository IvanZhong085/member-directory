/* 名單防呆:空資料或驟減時,build-data 要拒絕重建 data.js(否則整個前台、個人頁、sitemap、
   roster.csv 會跟著被清空並自動上線)。正常刪一兩位、換組、加人都不能被擋。 */
import assert from "node:assert/strict";
import { checkShrink, loadPrevGroups } from "../tools/build-data.mjs";
import { fileURLToPath } from "node:url";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log("✓", name); };
const mk = (groups, per) => Array.from({ length: groups }, (_, i) => ({ code: "G" + i, members: Array.from({ length: per }, (_, j) => ({ id: `g${i}_m${j}` })) }));
const prev = mk(12, 8); // 96 位

test("空名單一律拒絕(就算允許大量刪除)", () => {
  assert.throws(() => checkShrink(prev, []), /空的/);
  assert.throws(() => checkShrink(prev, mk(12, 0)), /空的/);
  assert.throws(() => checkShrink(prev, [], true), /空的/);
});
test("驟減拒絕:少超過 10 位、超過兩成、或少超過 2 組", () => {
  assert.throws(() => checkShrink(prev, mk(12, 7)), /驟減/);    // 少 12 位
  assert.throws(() => checkShrink(prev, mk(9, 8)), /驟減/);     // 少 3 組
  assert.throws(() => checkShrink(mk(2, 10), mk(2, 7)), /驟減/); // 20 → 14,少三成
});
test("正常變動放行:刪幾位、加人、換組、第一次建立", () => {
  const minus3 = structuredClone(prev); minus3[0].members.splice(0, 3);
  checkShrink(prev, minus3);
  checkShrink(prev, mk(12, 10));
  const moved = structuredClone(prev); moved[1].members.push(moved[0].members.pop());
  checkShrink(prev, moved);
  checkShrink([], prev);
});
test("ALLOW_SHRINK 可放行大量刪除(但不能放行空名單)", () => {
  checkShrink(prev, mk(6, 8), true);
});
test("讀得到 repo 目前的 data.js 當作比較基準", () => {
  const groups = loadPrevGroups(fileURLToPath(new URL("../data.js", import.meta.url)));
  assert.ok(groups.length > 0 && groups.every(g => Array.isArray(g.members)));
  assert.deepEqual(loadPrevGroups("/nonexistent/data.js"), []);
});
console.log(`\n${n} 項全部通過`);
