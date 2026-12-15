/* data.js 裡偶爾有從投影片貼過來的 \u000B(垂直定位字元),當換行看;其他控制字元在 HTML/XML 都不合法,一律拿掉 */
export const clean = s => String(s ?? "").replace(/\u000B/g, "\n").replace(/[\u0000-\u0008\u000C\u000E-\u001F\u007F]/g, "").trim();
export const esc = s => clean(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const list = a => (Array.isArray(a) ? a : []).flatMap(x => clean(x).split("\n")).map(x => x.trim()).filter(Boolean);
export const oneLine = s => clean(s).replace(/\s*\n\s*/g, " ");
export const groupLabel = g => [clean(g.code), clean(g.name)].filter(Boolean).join("・");

// 同一組的空白、重複席次與首頁、卡包採相同規則。跨組同名仍分開。
export const seats = g => [...new Set((Array.isArray(g.recruiting) ? g.recruiting : []).map(clean).filter(Boolean))];
