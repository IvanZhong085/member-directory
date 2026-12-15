/* 專題沿用名錄配色，小圖直接寫在頁面裡，不增加外部請求。 */
const drawings = {
  food: `<path fill="#4c735f" d="M112 108C60 112 13 92 22 37c38 9 67 30 90 71Z"/>
<path d="M43 61l75 53M62 77l-3-21M79 91l-25-2" stroke="#e5edcf"/>
<g transform="rotate(23 170 80)"><path d="M152 60l5-26h19l3 26c13 7 17 16 17 30v58h-60V90q0-20 16-30" fill="#f4ae48"/>
<path d="M155 24h23v12h-23z" fill="#fff"/><path fill="#fff8e8" d="M136 82h60v45h-60z"/>
<path d="M167 93c14 18 5 24 0 24s-14-6 0-24z" fill="#c8102e"/></g>
<path d="M107 86C86 64 86 45 100 20c19 10 34 32 15 66z" fill="#84a27e"/>
<path d="M108 46l4 42" stroke="#fff8e8"/>
<circle cx="87" cy="101" r="31" fill="#d32738"/><circle cx="135" cy="112" r="27" fill="#f4ae48"/>
<path d="m75 86 10-8-2-11 8 10 12 5-14 1-4 9-2-8z" fill="#4c735f"/>
<path d="M37 107h158l-18 62H55z" fill="#fcdfad"/><path d="M33 104h166v15H33zM46 136h140v12H46z" fill="#fff6e1"/>
<path d="M68 161l-2-12m103 12 2-12M65 135l-2-15m109 15 2-15"/>`,
  "bni-yunlin": `<rect x="29" y="42" width="180" height="115" rx="10" fill="#fff"/>
<rect x="39" y="52" width="160" height="94" rx="5" fill="#f8dfd0"/>
<path d="M17 154h204q0 15-16 15H33q-16 0-16-15Z" fill="#fff"/>
<path d="M108 159h23"/><path d="M81 145c0-44 70-44 70 0" fill="#c8102e"/>
<circle cx="117" cy="91" r="20" fill="#fff6e1"/>
<path d="M96 91q-1-27 23-23c19 0 19 17 18 22q-15 0-20-12-6 12-21 13Z" fill="#272831"/>
<path d="M112 99q4 4 9 0M54 68h17m-17 9h9"/>
<path d="M154 24h50q10 0 10 10v24q0 10-10 10h-28l-18 14V68h-4q-10 0-10-10V34q0-10 10-10Z" fill="#c8102e"/>
<path d="M160 42h36m-36 9h24" stroke="white"/>`,
  recruiting: `<g transform="rotate(-10 120 90)"><rect x="40" y="32" width="125" height="117" rx="9" fill="#f5b555"/>
<path d="M60 56h54m-54 13h29"/></g>
<g transform="rotate(7 125 106)"><rect x="53" y="51" width="145" height="112" rx="9" fill="#fff"/>
<path d="M53 84V60q0-9 9-9h127q9 0 9 9v24z" fill="#c8102e"/>
<rect x="113" y="61" width="24" height="9" rx="4" fill="#fff"/>
<circle cx="94" cy="109" r="13" fill="#ffdfbd"/><path d="M70 147q2-38 48 0Z" fill="#e79683"/>
<path d="M130 107h50m-50 12h32m-32 12h26"/></g>
<circle cx="193" cy="140" r="24" fill="#4c735f"/><path d="M193 128v24m-12-12h24" stroke="white" stroke-width="4"/>`,
};
export const illustration = id => `<svg aria-hidden="true" viewBox="0 0 240 200" fill="none" stroke="#252634" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
<circle cx="121" cy="100" r="91" stroke="none" fill="#f8dcd7"/>
<ellipse cx="120" cy="172" rx="88" ry="6" fill="#e9bab5" stroke="none"/>
${drawings[id]}<path stroke="#b40829" d="M33 17v16m-8-8h16m169 60v12m-6-6h12"/></svg>`;

export const guideCss = `
.top:has(+ .guide){padding-inline:max(16px,calc((100% - 932px)/2))}
.guide{max-width:980px;padding:22px 24px 42px;overflow-wrap:anywhere}
.guide .crumb{display:flex;flex-wrap:wrap;gap:5px 10px;align-items:center;font-size:14px;color:#585b64}
.guide .crumb a,.more a,.guide table a{text-decoration:none}
.guide .crumb a{color:#42454f}
.guide .crumb span{font-weight:700;color:var(--red-dark)}
.guide-hero{padding:36px 40px;border-radius:22px;background:#fdf1ef;display:grid;grid-template-columns:1fr 28%;align-items:center;gap:24px}
.guide-hero svg{width:100%}
.guide .eyebrow{color:var(--red-dark);font-size:14px;letter-spacing:.08em;font-weight:700}
.guide h1{font-size:clamp(26px,4.3vw,40px);margin:8px 0 14px;line-height:1.32;text-wrap:balance}
.guide p{color:#444752;margin:10px 0 18px;line-height:1.8}
.guide h2{font-size:22px;line-height:1.45;margin:0 0 14px;border:none;padding:0;display:flex;align-items:center;gap:10px}
.guide h2 span{font-size:14px;color:var(--red-dark);background:var(--red-50);border-radius:6px;padding:3px 9px;white-space:nowrap}
.guide h3{font-size:16px;margin:16px 0 9px}
.guide section{margin-top:36px;scroll-margin-top:12px}
#guide{scroll-margin-top:20px}
.guide ul{padding:0;list-style:none}
.jumps,.openings,.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.jumps:has(>li:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}
.jumps a,.openings a{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:50px;height:100%;padding:10px 14px;border:1px solid #dddfe4;border-radius:10px;text-decoration:none;color:#282935;font-weight:600}
.jumps b{margin-left:auto;color:#595d69;font-weight:500;font-size:14px;font-variant-numeric:tabular-nums}
.jumps a:after,.openings a:after{content:"↓";color:var(--red);font-size:18px}
.openings a{font-weight:500}
.openings a:after{content:"→"}
.guide .people{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.guide .people a{padding:13px}
.guide .people div{min-width:0}
.guide .people span{font-size:14px;color:#42454f}
.guide .people small{color:#60636c}
.guide .people img{border-radius:8px}
.guide :is(.people,.jumps,.openings) a:hover{border-color:#c8102e;background:#fffbfb}
.guide a:focus-visible,.guide summary:focus-visible{outline:3px solid #195eb6;outline-offset:2px}
.more{display:flex;justify-content:space-between;gap:8px;margin-top:12px;font-size:14px}
.more a{padding:4px 0}
.more .back{margin-left:auto;color:#585b64}
.guide .meeting{display:flex;gap:14px;margin-top:18px}
.meeting div{flex:1;border-radius:12px;background:#f6f6f8;padding:16px 22px;color:#595d69;font-size:14px}
.meeting strong,.steps strong{display:block;color:var(--ink);font-size:18px}
.steps{list-style:none;padding:0;counter-reset:step}
.steps li{padding:0 12px 0 0;color:#474954}
.steps li:before{display:block;counter-increment:step;content:counter(step,decimal-leading-zero);font-size:22px;font-weight:800;color:var(--red)}
.steps strong{margin-bottom:6px}
.guide table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.guide th,.guide td{border-bottom:1px solid var(--border);padding:10px 12px;text-align:right}
.guide th:first-child{text-align:left}
.guide thead{font-size:14px;background:#f6f6f8;white-space:nowrap}
.guide th b{display:inline-block;width:34px;color:#262734}
.guide blockquote{margin:0;border-left:4px solid var(--red);background:var(--red-50);padding:16px 20px}
.faq details{border-top:1px solid var(--border)}
.faq summary{cursor:pointer;font-weight:700;padding:13px 0}
.faq summary::marker{color:var(--red)}
.faq details p{margin:0 0 14px}
.guide p.updated{margin-top:22px;color:#595d69;font-size:14px}
@media (max-width:820px){
 .guide .people,.jumps,.openings{grid-template-columns:repeat(2,minmax(0,1fr))}
 .guide-hero{padding:26px;gap:14px}
}
@media (max-width:620px){
 .guide{padding:14px 16px 28px}
 .guide .crumb{gap:3px 5px;font-size:13px}
 .guide-hero{display:block;position:relative;padding:24px 18px}
 .guide-hero svg{position:absolute;right:12px;top:9px;width:58px}
 .guide h1{margin-top:16px}
 .guide .eyebrow{padding-right:45px;font-size:13px;letter-spacing:.02em}
 .guide h2{font-size:19px}
 .guide section{margin-top:28px}
 .guide .people,.steps,.jumps,.jumps:has(>li:nth-child(4):last-child){grid-template-columns:1fr}
 .guide .meeting{display:grid;gap:8px}
 .meeting div{padding:10px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap}
 .meeting strong{font-size:16px}
 .guide .people a{padding:10px 12px}
 .guide th,.guide td{font-size:14px;padding:9px 5px}
 .guide th b{width:24px}
 .openings a{padding:8px 10px;font-size:15px}
}
@media(max-width:360px){.guide .crumb{font-size:12px}.openings{grid-template-columns:1fr}.guide h1{font-size:23px}}
`.trim().replace(/\n/g, "");
