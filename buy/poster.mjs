// The merch table's poster, 11 by 17 inches, in two designs: paper.html and night.html.
//   npm run poster -- --url https://cryptograss.live/merch/ --out dist/poster
// --mock adds a line saying the code opens a practice page.
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import qrcode from 'qrcode-generator';
import { WAVE, FROM, TO, at } from './src/wave.js';

const { values: { url, out, mock } } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' }, mock: { type: 'boolean' } } });
if (!url || !out || new URL(url).protocol !== 'https:') throw new Error('--url (https) and --out are both needed');

// The same four questions the buy page answers, cut to what reads from a barstool.
const ASKED = [
  ['Do I need a crypto wallet?', "No. Pay cash or card at the merch table and you get a paper receipt. Claim it whenever you like."],
  ['What if I lose the receipt?', "It's like cash. Whoever has the code has the chartifact, so hang on to it."],
  ['Do I own the music?', "No. The music is Creative Commons, free for anyone to share. You own the one chartifact of Harry's part."],
  ["Who's selling this?", 'Justin Holmes, whose tune it is. Justin is playing tonight, so come and ask.'],
];

function code(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

const bars = WAVE.map((h, i) => {
  const his = at(i) >= FROM && at(i) < TO;
  return `<i class="${his ? 'his' : ''}" style="height:${Math.max(3, h)}%"></i>`;
}).join('');
const middle = ((FROM + TO) / 2 / (WAVE.length * (at(1) - at(0)))) * 100;

const css = `
@font-face{font-family:Cabin;font-weight:400;src:url(Cabin-Regular.ttf)}
@font-face{font-family:Cabin;font-weight:700;src:url(Cabin-Bold.ttf)}
@font-face{font-family:aesthetic;src:url(aesthetic.otf)}
@page{size:11in 17in;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{width:11in;height:17in;padding:.7in;display:flex;flex-direction:column;overflow:hidden;background:var(--bg);color:var(--ink);font:400 19pt/1.32 Cabin,sans-serif}
.paper{--bg:#edf1e8;--ink:#1c2a1e;--soft:#4c5d4e;--quiet:#a9b79c;--mark:#8a2f3d;--line:#a9b79c}
.night{--bg:#121a14;--ink:#eaf1e4;--soft:#b5c4b1;--quiet:#4d6050;--mark:#f08c98;--line:#4d6050}
.top{display:flex;justify-content:space-between;color:var(--soft)}.top span{text-align:right}.top b{color:var(--ink)}
h1{font:400 72pt/1.05 aesthetic,serif;margin:.35in 0 .25in;white-space:nowrap}
.lead{font-size:24pt;line-height:1.25}
.wave{margin-top:.45in}
.who{position:relative;height:.45in;color:var(--mark);font-weight:700;font-size:23pt;line-height:1}
.who span{position:absolute;left:${middle.toFixed(1)}%;transform:translateX(-50%);white-space:nowrap}
.bars{display:flex;align-items:center;gap:.025in;height:2.8in}
.bars i{flex:1;background:var(--quiet);border-radius:.03in}.bars .his{background:var(--mark)}
.scan{display:flex;gap:.55in;align-items:center;margin-top:auto}
.qr{flex:none;width:4.3in;height:4.3in;padding:.4in;background:#fff;border-radius:.15in}.qr svg{display:block;width:100%;height:100%}
.say b{display:block;font:400 44pt/1.05 aesthetic,serif;margin-bottom:.15in;white-space:nowrap}.say p{font-size:23pt}
dt{font-weight:700;font-size:20pt}dd{color:var(--soft)}
.paper dl{display:grid;grid-template-columns:1fr 1fr;gap:.32in .55in;margin-top:auto;padding-top:.35in;border-top:.02in solid var(--line)}
.night dl{display:grid;gap:.24in}
.night .say{margin-top:.4in}.night .say b{margin-bottom:.08in}
.mock{position:absolute;left:0;right:0;top:0;padding:.09in;background:var(--mark);color:var(--bg);text-align:center;font-size:13pt}`;

const asked = `<dl>${ASKED.map(([q, a]) => `<div><dt>${q}</dt><dd>${a}</dd></div>`).join('')}</dl>`;
const say = `<div class="say"><b>Scan to hear it.</b><p>Buy it on your phone, or at the merch table tonight.</p></div>`;
const qr = `<div class="qr">${code(url)}</div>`;

const page = (look) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Merch poster, ${look}</title><style>${css}.paper .bars{height:2.5in}</style>
<body class="${look}">${mock ? '<div class="mock">Mock-up. The code opens the practice page, and nothing is for sale.</div>' : ''}
<div class="top"><b>cryptograss</b><span>Justin Holmes' Immutable String Band<br>Dee's, Monday, February 1</span></div>
<h1>One mandolin part.<br>One owner.</h1>
<p class="lead">Harry Clark's mandolin on August is a chartifact. There's only one.</p>
<div class="wave"><div class="who"><span>Harry steps out here</span></div><div class="bars">${bars}</div></div>
${look === 'paper' ? `<div class="scan">${qr}${say}</div>${asked}` : `${say}<div class="scan">${qr}${asked}</div>`}
</body></html>`;

mkdirSync(out, { recursive: true });
for (const f of ['Cabin-Regular.ttf', 'Cabin-Bold.ttf', 'aesthetic.otf']) copyFileSync(join(import.meta.dirname, 'static', f), join(out, f));
for (const look of ['paper', 'night']) writeFileSync(join(out, `${look}.html`), page(look));
console.log(`${out}: paper.html, night.html, opening ${url}`);
