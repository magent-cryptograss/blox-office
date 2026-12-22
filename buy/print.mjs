// Prints blank paper receipts: run it on your own computer, never on a server
// and never by an emergent. It writes two files into a new folder:
//   receipts.html    THE SECRETS. Open it, print it, then delete it.
//   addresses.json   for the table's page. No secret.
//
//   npm ci
//   npm run print -- --site https://cryptograss.live/merch/ --count 40 --out ~/receipts
import { mkdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import qrcode from 'qrcode-generator';
import { newCode, accountOf, outside, inside, ending } from './src/receipt.js';

const PER_PAGE = 4;

// Both QR codes carry the site's address, and paper can't be changed later.
export function siteOf(text) {
  let u;
  try { u = new URL(text); } catch { throw new Error('--site needs the whole address, like https://cryptograss.live/'); }
  if (u.protocol !== 'https:') throw new Error('--site has to begin with https://');
  if (u.hash || u.search || u.username || !u.pathname.endsWith('/')) throw new Error('--site is the page the receipts open, ending in / and nothing after it');
  return u.href;
}

export function countOf(text) {
  const n = Number(text);
  if (!/^\d+$/.test(text ?? '') || n < 1 || n > 1000) throw new Error('--count is how many receipts, from 1 to 1000');
  return n;
}

// The table goes by the six characters outside, so no two receipts in a run share them.
export function newReceipts(count) {
  const byEnding = new Map();
  while (byEnding.size < count) {
    const code = newCode(), address = accountOf(code).address;
    if (!byEnding.has(ending(address))) byEnding.set(ending(address), { code, address });
  }
  return [...byEnding.values()];
}

// The page a fan types the code into: its whole address, since the site's front
// page may be something else.
export function typed(site) {
  const u = new URL(site);
  return u.host + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''));
}

function qr(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// Three panels, printed on one side. The right one folds over the middle one and
// is stickered down, so the code is covered and the outside still faces up. The
// flap's printed side ends up against the code: a pattern, so light can't show it.
function receiptHtml(site, { code, address }) {
  return `<section class="receipt">
  <div class="outside"><h2>Receipt ${ending(address)}</h2><div class="qr">${qr(outside(site, address))}</div>
    <p>Scan to see what it holds. If the sticker's been opened, give it back.</p><p><b>Keep it like cash.</b></p></div>
  <div class="inside"><h2>Your code</h2><div class="qr">${qr(inside(site, code))}</div>
    <p class="code">${code.slice(0, 20)}<br>${code.slice(20)}</p><p>Scan it, or type it at ${typed(site)}. Show nobody.</p></div>
  <div class="flap"></div>
</section>`;
}

export function sheet(site, receipts) {
  const pages = [];
  for (let i = 0; i < receipts.length; i += PER_PAGE) pages.push(receipts.slice(i, i + PER_PAGE));
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Paper receipts: secret</title>
<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
@page{size:letter portrait;margin:.5in}
*{box-sizing:border-box}
body{margin:0;font:9pt/1.3 system-ui,sans-serif;color:#000}
.how{max-width:7.5in;margin:1em auto;padding:1em;border:2px solid #c00}
.page{width:7.5in;margin:0 auto;break-after:page}
.page:last-child{break-after:auto}
.receipt{display:flex;height:2.45in;border:1px dashed #999;break-inside:avoid}
.receipt>div{width:2.5in;padding:.1in;text-align:center;overflow:hidden}
.inside,.flap{border-left:1px dotted #999}
h2{margin:0 0 .05in;font-size:11pt}
p{margin:.04in 0}
.qr svg{display:block;width:1.15in;height:1.15in;margin:0 auto .08in}
.code{font:bold 9pt/1.2 ui-monospace,monospace;white-space:nowrap}
.flap{background:repeating-conic-gradient(#000 0 25%,#fff 0 50%) 0 0/.07in .07in;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{.how{display:none}}
</style>
<div class="how"><h1>These are secrets</h1><p>Whoever sees a code can take what its receipt holds. Print on heavy paper, letter size, one side, at 100%.
Cut on the dashed lines. Fold the checkered flap over the code and put a sticker on it. Scan two or three first, then delete this file, and clear it from the printer if it keeps jobs.</p></div>
${pages.map((p) => `<div class="page">${p.map((r) => receiptHtml(site, r)).join('\n')}</div>`).join('\n')}
</html>`;
}

function insideARepository(folder) {
  for (let d = folder; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return true;
    if (d === dirname(d)) return false;
  }
}

// The nearest folder that exists, links followed, with the rest put back on.
function reallyAt(folder) {
  return existsSync(folder) ? realpathSync(folder) : join(reallyAt(dirname(folder)), folder.slice(dirname(folder).length));
}

export function writeReceipts({ site, count, out }) {
  const where = siteOf(site), many = countOf(count);
  if (!out) throw new Error('--out needs a new folder to write into, like ~/receipts');
  const folder = reallyAt(resolve(out.replace(/^~(?=\/|$)/, homedir())));
  if (existsSync(folder)) throw new Error(`${folder} is already there, and may hold receipts: name a new folder`);
  if (insideARepository(folder)) throw new Error(`${folder} is inside a git repository, where the codes could be committed: name a folder outside it`);
  const receipts = newReceipts(many);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(join(folder, 'receipts.html'), sheet(where, receipts), { mode: 0o600, flag: 'wx' });
  writeFileSync(join(folder, 'addresses.json'), JSON.stringify(receipts.map((r) => r.address), null, 2) + '\n', { flag: 'wx' });
  return folder;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const given = {};
  for (let i = 2; i < process.argv.length; i += 2) given[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  try {
    const folder = writeReceipts(given);
    console.log(`${given.count} receipts for ${given.site}\n  ${folder}/receipts.html    SECRET: print it, then delete it\n  ${folder}/addresses.json   for the table's page`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
