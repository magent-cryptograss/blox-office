import { createPublicClient, createWalletClient, http, isAddress, BaseError, ContractFunctionRevertedError } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { foundry } from 'viem/chains';
import qrcode from 'qrcode-generator';
import artifact from './chartifacts.json';
import jsQR from 'jsqr';
import { newCode, pretty, isCode, accountOf, signClaim, outside, inside, scanned, ending } from './receipt.js';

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
const lookUp = (address) => ask('receipt?address=' + address);
const site = () => location.href.split('#')[0];
const asked = (name) => new URLSearchParams(location.hash.split('?')[1]).get(name) || '';

const title = (c) => `${c.picker}'s mandolin on ${c.song}`;
const price = (c) => (c.gone ? '<span class="gone">gone</span>' : `<span class="price">${c.eth} practice ETH</span>`);

// A practice wallet, kept in this browser. The real page asks the fan's own.
function practiceWallet() {
  let k = localStorage.getItem('practice-wallet');
  if (!k) localStorage.setItem('practice-wallet', (k = generatePrivateKey()));
  return privateKeyToAccount(k);
}

// What the table's phone remembers: which receipts it has bought onto, by the
// address on the outside. No code is ever here, so a lost phone gives nobody a
// chartifact. One is written down before the buying starts, so a dead battery in
// the middle of a sale doesn't leave us guessing.
//   sending: asked for, not yet known to be ours
//   held:    the receipt has the chartifact, and nobody has paid for it
//   paid:    paid for; the paper is being handed over
const drawer = {
  all: () => JSON.parse(localStorage.getItem('table') || '[]'),
  put(slip) { localStorage.setItem('table', JSON.stringify([...this.all().filter((s) => s.receipt !== slip.receipt), slip])); },
  drop(receipt) { localStorage.setItem('table', JSON.stringify(this.all().filter((s) => s.receipt !== receipt))); },
  async check() {
    for (const s of this.all()) {
      const r = await lookUp(s.receipt);
      if (r.token !== null && s.at === 'sending' && !r.claimed) this.put({ ...s, at: 'held' });
      // One still being sent is kept: it may yet land.
      else if (r.claimed || (r.token === null && s.at !== 'sending')) this.drop(s.receipt);
    }
  },
};
localStorage.removeItem('drawer'); // the first version kept codes here

// How loud August is, start to finish, measured from the recording itself. The
// lit part is the third and fourth A parts, as Rabbithole's timeline has them.
const WAVE = [15,25,30,25,52,58,66,72,58,72,78,67,80,84,88,78,75,85,87,99,72,74,59,80,70,60,76,65,73,81,96,89,68,74,79,74,69,76,71,68,64,59,72,79,86,82,82,77,80,62,66,74,76,96,90,87,95,100,100,81,100,77,87,67,91,95,72,77,67,73,61,70,92,87,80,87,97,92,94,87,87,93,100,95,99,87,29,10,1,0];
const LONG = 179.16, FROM = 49.25, TO = 76.55, CLIP = 48.25;
const at = (i) => +((i + 0.5) * LONG / WAVE.length).toFixed(2);

function listen() {
  const clip = $('clip'), play = $('play'), bars = [...document.querySelectorAll('.bars i')];
  const show = () => {
    const on = !clip.paused && !clip.ended, now = CLIP + clip.currentTime;
    play.setAttribute('aria-pressed', on);
    play.querySelector('span').textContent = on ? 'Stop' : 'Hear Harry step out';
    play.querySelector('path').setAttribute('d', on ? 'M6 5h12v14H6z' : 'M7 4l14 8-14 8z');
    for (const b of bars) b.classList.toggle('past', on && b.className.includes('his') && b.dataset.at <= now);
  };
  play.onclick = () => {
    if (!clip.paused) { clip.pause(); clip.currentTime = 0; return; }
    clip.play().catch(() => { play.querySelector('span').textContent = "Couldn't play it. Try again"; });
  };
  for (const e of ['play', 'pause', 'ended', 'timeupdate']) clip.addEventListener(e, show);
}

const views = {
  // The poster's QR code lands here, so what the poster sells comes first.
  async ''() {
    const { charts: [c] } = await state();
    const given = c.waiting.reduce((n, w) => n + w.percent, 0);
    const shares = [...c.waiting.map((w) => [w.name, w.percent]), ['The band', 100 - given]];
    return { html: `
      <p class="over">4masks &middot; Tunesmith Studios, Nashville &middot; April 3, 2024</p>
      <h1>${esc(title(c))}</h1>
      <p class="lead">Harry's whole part on this recording. There's one, and one person owns it.</p>
      <figure class="wave">
        <div class="bars" aria-hidden="true">${WAVE.map((h, i) => `<i class="${at(i) >= FROM && at(i) < TO ? 'his' : ''}" data-at="${at(i)}" style="height:${Math.max(3, h)}%"></i>`).join('')}</div>
        <figcaption><button id="play" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l14 8-14 8z"/></svg><span>Hear Harry step out</span></button><span class="soft small">0:49 to 1:17</span></figcaption>
        <audio id="clip" src="harry-august.mp3" preload="none"></audio>
      </figure>
      <div class="buy">
        <div><span class="price">${c.gone ? 'Sold' : 'Price to come'}</span><span class="soft small">${c.gone ? (c.onReceipt ? "Its owner hasn't claimed it yet" : 'Somebody owns this one') : 'One of one'}</span></div>
        ${c.gone ? '<a class="btn alt" href="#done">See its owner</a>' : '<a class="btn" href="#pay">Buy it</a>'}
      </div>
      <h2>What you get</h2>
      <ul class="plain">
        <li><b>The only one.</b> The contract can't make another.</li>
        <li><b>Your place on the bacon graph,</b> beside Harry and the song.</li>
        <li><b>It's yours.</b> Keep it, sell it, or give it away.</li>
      </ul>
      <h2>Where your money goes</h2>
      <div class="split" aria-hidden="true">${shares.map(([, n]) => `<i style="flex:${n}"></i>`).join('')}</div>
      <ul class="shares">${shares.map(([who, n]) => `<li><span>${esc(who)}</span><b>${n}%</b></li>`).join('')}</ul>
      <p class="soft small">Split the moment you buy. These percents are made up for practice.</p>
      <h2>Good to know</h2>
      <details><summary>Do I need a crypto wallet?</summary><p>No. Pay cash or card at the table and you get a paper receipt. Claim it whenever you like. There's no deadline.</p></details>
      <details><summary>What if I lose the receipt?</summary><p>It's like cash: whoever has the code has the chartifact, and we can't make you another.</p></details>
      <details><summary>Do I own the music?</summary><p>No. Justin's music is Creative Commons, so anyone can listen and share. You own the one chartifact of Harry's part.</p></details>
      <details><summary>Who's selling this?</summary><p>Justin Holmes, whose tune it is. Justin's playing tonight, so come and ask.</p></details>
      <p class="foot soft small">T-shirts and ticket stubs are at the table. <a href="#claim">Claim a receipt</a> &middot; <a href="#till">Table's screen</a></p>`,
      ready() { listen(); } };
  },
  chart: () => views[''](),

  async pay() {
    const { charts: [c] } = await state();
    if (c.gone) return views.chart();
    return { html: `
      ${back('', esc(title(c)))}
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
      <p class="soft">They'll hold it for you first, then take your cash or card, then give you a paper receipt.</p>
      <a class="btn alt" href="#till">Practice: now be the table</a>` };
  },

  // The table's own phone.
  async till() {
    await drawer.check();
    const { charts: [c], float } = await state();
    const slip = drawer.all().find((s) => s.at !== 'sending');
    const top = `${back('', 'Back')}<h1>The table's screen</h1>`;
    if (slip && slip.at === 'paid') return { html: `${top}
      <div class="go"><h2>Give them receipt ${ending(slip.receipt)}.</h2><p>${esc(title(c))} is on it.</p></div>
      <p>Tell them: the code is under the sticker. Whoever has it can claim the chartifact, so <b>keep it like cash</b>. If it's lost, it's gone.</p>
      <button class="btn" id="theirs">They've got it</button>`,
      ready() { $('theirs').onclick = () => { drawer.drop(slip.receipt); location.hash = ''; }; } };
    if (slip) return { html: `${top}
      <div class="go"><h2>It's held. Take their money now.</h2><p>${esc(title(c))}<br>${c.eth} practice ETH, or the same in cash</p></div>
      <p>It's on receipt <b>${ending(slip.receipt)}</b>. Keep hold of the paper until they've paid.</p>
      <button class="btn" id="paid">They paid</button>
      <button class="btn alt" id="nope">They changed their mind</button>
      ${slip.passed ? `<p class="soft">Nobody has paid for this one. Put receipt ${ending(slip.receipt)} back in the box, sticker still on, for the next person who wants it.</p>` : ''}`,
      ready() {
        $('paid').onclick = () => { drawer.put({ ...slip, at: 'paid' }); draw(); };
        $('nope').onclick = () => { drawer.put({ ...slip, passed: true }); draw(); };
      } };
    if (c.gone) return { html: `${top}${sorry(c)}<a class="btn alt" href="#scan">Check a receipt from the box</a>` };

    const box = `<div class="box"><div class="row"><h3>${esc(title(c))}</h3>${price(c)}</div><p>One of one</p></div>`;
    const wallet = `<p class="small soft">This phone's wallet has ${esc(float)} practice ETH left for tonight.</p>`;
    const paper = scanned(asked('receipt'));
    if (!paper) return { html: `${top}${box}
      <p><b>Hold it before you take any money.</b> Somebody else could be buying it on their phone right now.</p>
      <a class="btn" href="#scan">Scan a blank receipt</a>
      <p class="small soft"><a href="#paper">Practice: print a receipt first</a></p>${wallet}` };
    const r = await lookUp(paper);
    if (!r.ours || r.token !== null) return { html: `${top}${notThisOne(r)}<a class="btn" href="#scan">Scan another</a>` };
    return { html: `${top}${box}
      <p>Receipt <b>${ending(paper)}</b> is blank.</p>
      <button class="btn" id="hold">Hold it on this receipt</button>
      <div id="said" role="alert"></div>${wallet}`,
      ready() {
        $('hold').onclick = async () => {
          busy($('hold'), 'Holding it...');
          const s = { receipt: paper, chart: c.id, at: 'sending' };
          drawer.put(s);
          try {
            await ask('hold', { chart: c.id, receipt: paper });
            drawer.put({ ...s, at: 'held' });
            draw();
          } catch (e) {
            // Refused by the contract, or lost on the way: the chain says which.
            try { await drawer.check(); } catch { /* still written down; looked up next time */ }
            if (drawer.all().some((x) => x.receipt === paper && x.at === 'held')) return draw();
            $('said').innerHTML = e.message === 'sold out' ? sorry(c)
              : `<div class="stop"><h2>Don't take any money.</h2><p>It isn't held: ${esc(e.message)}.</p></div>`;
            if (e.message === 'sold out') { drawer.drop(paper); $('hold').remove(); } else free($('hold'), 'Try again');
          }
        };
      } };
  },

  // The camera, or a photo where the camera is refused.
  async scan() {
    return { html: `
      ${back('till', "The table's screen")}
      <h1>Scan the outside of the receipt</h1>
      <video id="eye" playsinline muted></video>
      <p class="err" id="err" role="alert"></p>
      <label class="btn alt" for="photo">Take a photo instead</label><input id="photo" class="away" type="file" accept="image/*" capture="environment">`,
      ready() { look(); } };
  },

  // Just scanned at the table: a blank one is for selling onto, and any other
  // says what it holds.
  async found() {
    const a = scanned(asked('for'));
    const r = a && await lookUp(a);
    location.replace(`#${r && r.ours && r.token === null ? 'till?receipt=' : 'receipt?for='}${a || ''}`);
    return { html: '' };
  },

  // Where a receipt's outside leads. A fan can check theirs without opening it.
  async receipt() {
    const a = scanned(asked('for'));
    if (!a) return { html: `${back('', 'Back')}<h1>That isn't a receipt</h1><p>Check the link, or scan it again.</p>` };
    const [{ charts }, r] = await Promise.all([state(), lookUp(a)]);
    const what = !r.ours ? '<div class="stop"><h2>This isn\'t one of our receipts.</h2></div>'
      : r.token === null ? '<p>It\'s blank. There\'s nothing on it.</p>'
      : r.claimed ? `<p>${esc(title(charts[r.chart]))} was on this one, and it has been claimed.</p>`
      : `<div class="go"><h2>${esc(title(charts[r.chart]))} is on this receipt.</h2><p>Nobody has claimed it yet. The code is under the sticker.</p></div><a class="btn" href="#claim">Claim it</a>`;
    return { html: `${back('', 'Back')}<h1>Receipt ${ending(a)}</h1>${what}
      ${r.ours && r.token === null ? `<a class="btn alt" href="#till?receipt=${a}">I'm running the table: sell onto this one</a>` : ''}` };
  },

  // Practice only: stands in for the print build.
  async paper() {
    let code = sessionStorage.getItem('practice-paper');
    if (!code) sessionStorage.setItem('practice-paper', (code = newCode()));
    const a = accountOf(code).address;
    await ask('print', { address: a });
    return { html: `
      ${back('till', "The table's screen")}
      <h1>A practice receipt</h1>
      <p class="soft">On the night these are paper, printed beforehand. The table never opens one.</p>
      <div class="receipt"><b>Outside</b><br>${qr(outside(site(), a), 'the outside of the receipt')}
        <span class="code">${ending(a)}</span><span class="small">The code inside is worth what's on this receipt. Keep it like cash: if it's lost, it's gone.</span></div>
      <a class="btn" href="#till?receipt=${a}">Only one phone? Use it at the table</a>
      <details class="receipt"><summary>Inside: peel the sticker</summary>${qr(inside(site(), code), 'the claim link')}
        <span class="code">${pretty(code)}</span><a href="#claim?code=${pretty(code)}">Claim it as the fan</a></details>
      <button class="btn alt" id="fresh">Print another</button>`,
      ready() { $('fresh').onclick = () => { sessionStorage.removeItem('practice-paper'); draw(); }; } };
  },

  async claim() {
    const given = asked('code');
    return { html: `
      ${back('', 'Back')}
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
            const [s, r] = await Promise.all([state(), lookUp(accountOf(code).address)]);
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

const notThisOne = (r) => `<div class="stop"><h2>Not that receipt.</h2><p>${!r.ours ? "It isn't one of ours. Take it out of the box, and don't sell onto it."
  : r.claimed ? 'What was on it has been claimed. Throw it away.' : 'Something is already on it. If it came from the box, somebody backed out: sell that one, on this same receipt.'}</p></div>`;

function qr(text, says) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return `<span class="qr" role="img" aria-label="QR code: ${says}">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</span>`;
}

// Read QR codes until one is a receipt's outside, or the screen changes.
async function look() {
  const eye = $('eye'), err = $('err'), canvas = document.createElement('canvas');
  const here = () => $('eye') === eye;
  const read = (source, w, h) => {
    const k = Math.min(1, 900 / Math.max(w, h));
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0, canvas.width, canvas.height);
    const got = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!got || !got.data) return false;
    const a = scanned(got.data);
    if (a) location.hash = 'found?for=' + a;
    else err.textContent = /#claim\?/.test(got.data) ? "That's the inside of a receipt. Only the fan opens that. Scan the outside." : "That isn't a receipt's code.";
    return !!a;
  };
  $('photo').onchange = async (e) => {
    try {
      const b = await createImageBitmap(e.target.files[0]);
      err.textContent = '';
      if (!read(b, b.width, b.height) && !err.textContent) err.textContent = "Couldn't find a code in that photo. Get closer, and keep it flat.";
    } catch { err.textContent = "Couldn't read that photo."; }
  };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { if (here()) { eye.remove(); err.textContent = "This phone won't let the page use its camera. Take a photo instead."; } return; }
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  if (!here()) return stop();
  eye.srcObject = stream;
  try { await eye.play(); } catch { /* it plays when it can */ }
  const again = () => {
    if (!here() || (eye.videoWidth && read(eye, eye.videoWidth, eye.videoHeight))) return stop();
    setTimeout(again, 150);
  };
  again();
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
$('reset').onclick = async () => { await ask('reset', {}); localStorage.removeItem('table'); if (location.hash) location.hash = ''; else draw(); };
addEventListener('hashchange', () => draw());
draw(true);
