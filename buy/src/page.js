import { createPublicClient, createWalletClient, http, isAddress, BaseError, ContractFunctionRevertedError } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { foundry } from 'viem/chains';
import qrcode from 'qrcode-generator';
import artifact from './chartifacts.json';
import { newCode, pretty, isCode, accountOf, signClaim } from './receipt.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const back = (to, t) => `<a class="back" href="#${to}">&larr; ${t}</a>`;
const LISTEN = 'https://pickipedia.xyz/rabbithole/?track=QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a';

async function ask(what, body) {
  const r = await fetch('api/' + what, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
const state = () => ask('state');
const lookUp = (code) => ask('receipt?address=' + accountOf(code).address);

const title = (c) => `${c.picker}'s mandolin on ${c.song}`;
const price = (c) => (c.gone ? '<span class="gone">gone</span>' : `<span class="price">${c.eth} practice ETH</span>`);

// A practice wallet, kept in this browser. The real page asks the fan's own.
function practiceWallet() {
  let k = localStorage.getItem('practice-wallet');
  if (!k) localStorage.setItem('practice-wallet', (k = generatePrivateKey()));
  return privateKeyToAccount(k);
}

// The table's phone. A code is written down here before anything is bought
// with it, so a dead battery in the middle of a sale never loses one.
//   sending: asked for, not yet known to be ours
//   held:    ours, and nobody has paid for it
//   paid:    paid for; the fan is being shown the code
const drawer = {
  all: () => JSON.parse(localStorage.getItem('drawer') || '[]'),
  put(slip) { localStorage.setItem('drawer', JSON.stringify([...this.all().filter((s) => s.code !== slip.code), slip])); },
  drop(code) { localStorage.setItem('drawer', JSON.stringify(this.all().filter((s) => s.code !== code))); },
  async check() {
    for (const s of this.all()) {
      const r = await lookUp(s.code);
      if (r.token !== null && s.at === 'sending' && !r.claimed) this.put({ ...s, at: 'held' });
      // One still being sent is kept: it may yet land.
      else if (r.claimed || (r.token === null && s.at !== 'sending')) this.drop(s.code);
    }
  },
};

const views = {
  async ''() {
    const { charts: [c] } = await state();
    return { html: `
      <h1>The merch table</h1>
      <p class="soft">Justin Holmes at Dee's Country Cocktail Lounge<br>Monday, February 1, 2027</p>
      <div class="item"><div class="row"><b>T-shirt</b><span class="price">price not set</span></div><p class="small soft">Buy it at the table. Sizes and design to come.</p></div>
      <div class="item"><div class="row"><b>Ticket stub</b><span class="price">price not set</span></div><p class="small soft">A paper stub from tonight. Scan its code any time to claim the matching token.</p></div>
      <div class="item"><div class="row"><b>Set stone</b><span class="price">price not set</span></div><p class="small soft">A stone struck for one set of tonight's show.</p></div>
      <a class="item" href="#chart"><div class="row"><b>Chartifact</b>${price(c)}</div><p class="small soft">What one picker played on one recording. There is only one of each.</p><p class="small"><u>See ${esc(title(c))}</u></p></a>
      <p class="small soft">Already have a receipt? <a href="#claim">Claim it here</a>.</p>
      <p class="small soft">Running the table? <a href="#till">Open the table's screen</a>.</p>` };
  },

  async chart() {
    const { charts: [c] } = await state();
    const given = c.waiting.reduce((n, w) => n + w.percent, 0);
    return { html: `
      ${back('', 'Merch table')}
      <h1>${esc(title(c))}</h1>
      <p class="soft">From the record 4masks, cut at Tunesmith Studios in Nashville on April 3, 2024.</p>
      <p>This is Harry's whole part on the recording. Listen for Harry out front on the <b>third and fourth A parts</b>.</p>
      <a class="btn alt" href="${LISTEN}" target="_blank" rel="noopener">Listen in Rabbithole</a>
      <h2>What you get</h2>
      <ul>
        <li><b>The only one.</b> There's one of these, ever.</li>
        <li><b>Your place on the bacon graph,</b> beside Harry and the song.</li>
        <li><b>It's yours.</b> Keep it, sell it, give it away, or bind it to yourself for good.</li>
      </ul>
      <p class="small soft">You're not buying rights over the music. Justin's music is Creative Commons, so anyone can listen and share.</p>
      <h2>Where the money goes</h2>
      <ul class="split">
        ${c.waiting.map((w) => `<li><span>${esc(w.name)}</span><span class="soft">${w.percent}%, made up</span></li>`).join('')}
        <li><span>The band</span><span class="soft">${100 - given}%, made up</span></li>
        <li><span>The label's pyre</span><span class="soft">0% for now</span></li>
      </ul>
      <p class="small soft">The contract splits every sale on the spot. If a picker has no wallet yet, their part waits for them.</p>
      <div class="row" style="margin-top:22px"><h3>One of one</h3>${price(c)}</div>
      ${c.gone ? `<p>Somebody has this one${c.onReceipt ? ', on a receipt they haven\'t claimed yet' : ''}. There won't be another.</p>` : '<a class="btn" href="#pay">Buy it</a>'}` };
  },

  async pay() {
    const { charts: [c] } = await state();
    if (c.gone) return views.chart();
    return { html: `
      ${back('chart', esc(title(c)))}
      <h1>How do you want to pay?</h1>
      <div class="box"><h3>Cash or card, at the table</h3><p class="small soft">You don't need a wallet. You get a receipt with a code, and you can claim your chartifact whenever you like.</p><a class="btn" href="#table">Pay at the table</a></div>
      <div class="box"><h3>From my own wallet</h3><p class="small soft">Pay in ETH. It lands in your wallet right away.</p><a class="btn alt" href="#wallet">Use a wallet</a></div>` };
  },

  async table() {
    const { charts: [c] } = await state();
    if (c.gone) return views.chart();
    return { html: `
      ${back('pay', 'How to pay')}
      <h1>Show this to whoever's running the table</h1>
      <div class="box"><h3>${esc(title(c))}</h3><p>Chartifact, one of one</p>${price(c)}</div>
      <p class="soft">They'll hold it for you first, then take your cash or card, then give you a receipt.</p>
      <a class="btn alt" href="#till">Practice: now be the table</a>` };
  },

  // The table's own phone.
  async till() {
    await drawer.check();
    const { charts: [c], float } = await state();
    const slip = drawer.all().find((s) => s.at !== 'sending');
    const top = `${back('', 'Merch table')}<h1>The table's screen</h1>`;
    if (slip && slip.at === 'paid') return receiptFor(top, c, slip);
    if (slip) return { html: `${top}
      <div class="go"><h2>It's held. Take their money now.</h2><p>${esc(title(c))}<br>${c.eth} practice ETH, or the same in cash</p></div>
      <button class="btn" id="paid">They paid</button>
      <button class="btn alt" id="nope">They changed their mind</button>
      ${slip.passed ? '<p class="soft">Nobody has paid for this one. It stays held on this phone, ready for the next person who wants it.</p>' : ''}`,
      ready() {
        $('paid').onclick = () => { drawer.put({ ...slip, at: 'paid' }); draw(); };
        $('nope').onclick = () => { drawer.put({ ...slip, passed: true }); draw(); };
      } };
    if (c.gone) return { html: `${top}${sorry(c)}` };
    return { html: `${top}
      <div class="box"><div class="row"><h3>${esc(title(c))}</h3>${price(c)}</div><p>One of one</p></div>
      <p><b>Hold it before you take any money.</b> Somebody else could be buying it on their phone right now.</p>
      <button class="btn" id="hold">Hold it for them</button>
      <div id="said" role="alert"></div>
      <p class="small soft">This phone's wallet has ${esc(float)} practice ETH left for tonight.</p>`,
      ready() {
        $('hold').onclick = async () => {
          busy($('hold'), 'Holding it...');
          const s = { code: newCode(), chart: c.id, at: 'sending' };
          drawer.put(s);
          try {
            await ask('hold', { chart: c.id, receipt: accountOf(s.code).address });
            drawer.put({ ...s, at: 'held' });
            draw();
          } catch (e) {
            // Refused by the contract, or lost on the way: the chain says which.
            try { await drawer.check(); } catch { /* still written down; looked up next time */ }
            if (drawer.all().some((x) => x.code === s.code && x.at === 'held')) return draw();
            $('said').innerHTML = e.message === 'sold out' ? sorry(c)
              : `<div class="stop"><h2>Don't take any money.</h2><p>It isn't held: ${esc(e.message)}.</p></div>`;
            if (e.message === 'sold out') { drawer.drop(s.code); $('hold').remove(); } else free($('hold'), 'Try again');
          }
        };
      } };
  },

  async claim() {
    const given = new URLSearchParams(location.hash.split('?')[1]).get('code') || '';
    return { html: `
      ${back('', 'Merch table')}
      <h1>Claim with your receipt</h1>
      <form id="claimform" novalidate>
        <label for="code">The code on your receipt</label><input id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(given)}">
        <label for="to">Where should it go?</label><input id="to" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="0x...">
        <button type="button" class="link" id="mine">Practice: use a pretend wallet</button>
        <p class="err" id="err" role="alert"></p>
        <button class="btn" id="go">Claim it</button>
      </form>
      <p class="small soft">No wallet yet? Your receipt keeps. Make one when you're ready, and come back.</p>`,
      ready() {
        const err = (t) => { $('err').textContent = t; };
        $('mine').onclick = () => { $('to').value = practiceWallet().address; };
        $('claimform').onsubmit = async (e) => {
          e.preventDefault(); err('');
          const code = $('code').value, to = $('to').value.trim();
          if (!isCode(code)) return err('A code is 26 letters and numbers. Check it against your receipt.');
          if (!isAddress(to)) return err('That needs to be an address, starting 0x.');
          busy($('go'), 'Claiming...');
          try {
            const [s, r] = await Promise.all([state(), lookUp(code)]);
            if (r.token === null) throw new Error("That code isn't on any receipt from this table. Check each letter.");
            if (r.claimed) throw new Error('That receipt has already been claimed.');
            const signature = await signClaim(accountOf(code), { contract: s.contract, chainId: s.chainId, token: r.token, to });
            await ask('claim', { token: r.token, to, signature });
            location.hash = 'done';
          } catch (x) { err(x.message); free($('go'), 'Claim it'); }
        };
      } };
  },

  async wallet() {
    const { charts: [c], contract } = await state();
    if (c.gone) return views.chart();
    const me = practiceWallet();
    return { html: `
      ${back('pay', 'How to pay')}
      <h1>Check it over</h1>
      <div class="box"><h3>${esc(title(c))}</h3><p>Chartifact, one of one</p>${price(c)}<p class="small soft">Plus the network's fee.</p></div>
      <p class="small soft">Your pretend wallet, made in this browser:<br><span class="addr">${me.address}</span></p>
      <div id="said" role="alert"></div>
      <button class="btn" id="buy">Buy it</button>`,
      ready() {
        $('buy').onclick = async () => {
          busy($('buy'), 'Buying...');
          try {
            await ask('faucet', { address: me.address });
            const transport = http(new URL('rpc', location.href.split('#')[0]).href);
            const pub = createPublicClient({ chain: foundry, transport, pollingInterval: 300 });
            const { request } = await pub.simulateContract({ account: me, address: contract, abi: artifact.abi, functionName: 'buy', args: [BigInt(c.id), me.address], value: BigInt(c.price) });
            const hash = await createWalletClient({ account: me, chain: foundry, transport }).writeContract(request);
            const r = await pub.waitForTransactionReceipt({ hash });
            if (r.status !== 'success') throw new Error('sold out');
            location.hash = 'done';
          } catch (e) {
            const no = e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError);
            const text = (no && no.reason) || e.shortMessage || e.message;
            $('said').innerHTML = text === 'sold out'
              ? '<div class="stop"><h2>Somebody just got it.</h2><p>There was only one. You haven\'t paid anything.</p></div>'
              : `<div class="stop"><h2>It didn't go through.</h2><p>${esc(text)}</p></div>`;
            if (text === 'sold out') $('buy').remove(); else free($('buy'), 'Try again');
          }
        };
      } };
  },

  async done() {
    const { charts: [c], band } = await state();
    if (!c.gone || c.onReceipt) return views.chart();
    return { html: `
      <h1>${esc(title(c))}</h1>
      <p>Its holder, read from the chain just now:<br><span class="addr">${esc(c.holder)}</span></p>
      <p>There isn't another one, and there won't be.</p>
      <h2>Where the money went</h2>
      <ul class="split">
        ${c.waiting.map((w) => `<li><span>${esc(w.name)}, waiting under their name</span><span>${esc(w.waiting)}</span></li>`).join('')}
        <li><span>The band</span><span>${esc(band)}</span></li>
      </ul>
      <a class="btn" href="https://pickipedia.xyz/wiki/Song:August" target="_blank" rel="noopener">See August on PickiPedia</a>
      <a class="btn alt" href="#">Back to the merch table</a>` };
  },
};

const sorry = (c) => `<div class="stop"><h2>It's gone. Don't take any money.</h2><p>Somebody already has ${esc(title(c))}, and there's only one.</p></div>`;

function receiptFor(top, c, slip) {
  // The code rides after the #, which a browser never sends to any server.
  const link = `${location.href.split('#')[0]}#claim?code=${slip.code}`;
  const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  return { html: `${top}
    <div class="receipt"><b>${esc(title(c))}</b><br><span class="qr" role="img" aria-label="QR code with the claim link">${qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</span>
      <span class="code">${pretty(slip.code)}</span><span class="small">Whoever has this code can claim it. Don't post a picture of it.</span></div>
    <p>Have them scan it, or take a picture. There's no deadline to claim.</p>
    <a class="btn alt" href="#claim?code=${slip.code}">Practice: claim it as the fan</a>
    <button class="btn" id="theirs">They've got it. Forget it here.</button>`,
    ready() { $('theirs').onclick = () => { drawer.drop(slip.code); location.hash = ''; }; } };
}

function busy(b, t) { b.disabled = true; b.textContent = t; }
function free(b, t) { b.disabled = false; b.textContent = t; }

let turn = 0;
async function draw(first) {
  const mine = ++turn, k = location.hash.slice(1).split('?')[0];
  let v;
  try { v = await (views[k] || views[''])(); }
  catch { v = { html: '<h1>Can\'t reach the table</h1><p>Check your signal and try again. <b>Don\'t take or pay any money yet.</b></p><button class="btn" id="again">Try again</button>', ready() { $('again').onclick = () => draw(); } }; }
  if (mine !== turn) return;
  $('view').innerHTML = v.html;
  if (v.ready) v.ready();
  if (first !== true) { scrollTo(0, 0); $('view').focus({ preventScroll: true }); }
}
$('reset').onclick = async () => { await ask('reset', {}); localStorage.removeItem('drawer'); if (location.hash) location.hash = ''; else draw(); };
addEventListener('hashchange', () => draw());
draw(true);
