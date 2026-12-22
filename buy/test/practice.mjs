// The whole table, start to finish, in a browser on a phone-sized screen.
//   URL=http://localhost:15230/ PLAYWRIGHT=/path/to/playwright-core SHOTS=/tmp/shots node test/practice.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import qrcode from 'qrcode-generator';
import { newCode, plain, accountOf, signClaim, outside, inside, scanned, ending } from '../src/receipt.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const URL_ = process.env.URL || 'http://localhost:15230/';
const shots = process.env.SHOTS;
const how = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const browser = await chromium.launch(how);
const errors = [];
const phone = async () => {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  return p;
};
const api = async (what, body) => {
  const r = await fetch(URL_ + 'api/' + what, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  return { ok: r.ok, ...(await r.json()) };
};
const see = (p, text) => p.getByText(text).first().waitFor({ timeout: 8000 });
const go = async (p, hash) => { await p.goto('about:blank'); await p.goto(URL_ + '#' + hash); };
const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
let n = 0;

// A receipt as the print build makes one: the code stays here, on the paper.
const paper = async (ours = true) => {
  const code = newCode(), address = accountOf(code).address;
  if (ours) await api('print', { address });
  return { code, address };
};
const hold = async (table, r) => { await go(table, 'till?receipt=' + r.address); await table.click('#hold'); };

// A phone whose camera is looking at a QR code.
const looking = async (text) => {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const w = 640, h = 480, cell = 8, m = q.getModuleCount(), x0 = (w - m * cell) >> 1, y0 = (h - m * cell) >> 1;
  const y = Buffer.alloc(w * h, 235);
  for (let j = 0; j < m * cell; j++) for (let i = 0; i < m * cell; i++)
    if (q.isDark(Math.floor(j / cell), Math.floor(i / cell))) y[(y0 + j) * w + x0 + i] = 16;
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc(w * h / 2, 128)]);
  const file = mkdtempSync(tmpdir() + '/eye-') + '/eye.y4m';
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
  const b = await chromium.launch({ ...how, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + file] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] })).newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  return p;
};
// PART=2/3 runs every third test, from the second. Each part needs a server of
// its own, because every test starts by putting the whole table back.
const [part, parts] = (process.env.PART || '1/1').split('/').map(Number);
let turn = 0;
const test = async (name, f) => {
  if (turn++ % parts !== part - 1) return; await api('reset', {}); await f(await phone(), await phone()); n++; console.log('ok  ' + name); };

await test('sold to a wallet first: the table is told before any money moves', async (fan, table) => {
  await go(fan, 'wallet'); await fan.click('#buy'); await see(fan, 'Its holder, read from the chain');
  await shot(fan, 'done');
  await go(table, 'till'); await see(table, "It's gone. Don't take any money.");
  assert.equal(await table.locator('a[href="#scan"]', { hasText: 'blank' }).count(), 0);
  assert.equal((await api('state')).float, '0.1');
});

await test('sold to a wallet while the table has it on screen', async (fan, table) => {
  const r = await paper();
  await go(table, 'till'); await see(table, 'Scan a blank receipt'); await shot(table, 'till');
  await go(table, 'till?receipt=' + r.address); await table.waitForSelector('#hold');
  await go(fan, 'wallet'); await fan.click('#buy'); await see(fan, 'Its holder, read from the chain');
  await table.click('#hold'); await see(table, "It's gone. Don't take any money.");
  assert.equal(await table.locator('#paid').count(), 0);
  assert.equal((await api('state')).float, '0.1');
  await shot(table, 'gone');
});

await test('held at the table while a fan has the buy page open', async (fan, table) => {
  await go(fan, 'wallet'); await fan.waitForSelector('#buy');
  await hold(table, await paper()); await see(table, 'Take their money now');
  await fan.click('#buy'); await see(fan, 'Somebody just got it.');
});

await test('cash: hold, pay, receipt, claim, and never twice', async (fan, table) => {
  const r = await paper(), { code } = r;
  const seen = [], text = [];
  table.on('request', (q) => seen.push(q.url() + (q.postData() || '')));
  await hold(table, r); await see(table, 'Take their money now'); text.push(await table.content());
  await shot(table, 'held');
  await table.click('#paid'); await see(table, 'Give them receipt ' + ending(r.address)); text.push(await table.content());
  await shot(table, 'hand-over');
  text.push(await table.evaluate(() => JSON.stringify(localStorage)));
  assert.ok(![...seen, ...text].some((x) => plain(x).includes(plain(code))), 'the table never sees the code');
  await table.click('#theirs');
  await go(fan, 'receipt?for=' + r.address); await see(fan, 'is on this receipt'); await shot(fan, 'check');
  const sent = [];
  fan.on('request', (r) => sent.push(r.url() + (r.postData() || '')));
  await go(fan, 'claim?code=' + code);
  await fan.click('#mine'); const to = await fan.inputValue('#to');
  await shot(fan, 'claim');
  await fan.click('#go'); await see(fan, 'Its holder, read from the chain'); await see(fan, to);
  const s = await api('state');
  assert.equal(s.charts[0].holder, to);
  assert.equal(s.charts[0].waiting[0].waiting, '0.005');
  assert.equal(s.band, '0.005');
  assert.ok(sent.length > 3 && !sent.some((x) => plain(x).includes(plain(code))), 'the code never leaves the phone');
  await go(fan, 'claim?code=' + code); await fan.click('#mine'); await fan.click('#go');
  await see(fan, 'That receipt has already been claimed.');
});

await test('they change their mind: it stays held, through a reload', async (_, table) => {
  const r = await paper();
  await hold(table, r); await see(table, 'Take their money now');
  await table.click('#nope'); await see(table, 'back in the box');
  await go(table, 'till'); await see(table, 'Take their money now');
  await table.click('#paid'); await see(table, 'Give them receipt ' + ending(r.address));
});

await test('the signal drops after the hold went through: nothing is lost', async (_, table) => {
  const r = await paper();
  await table.route('**/api/hold', async (r) => { await r.fetch(); await r.abort(); });
  await hold(table, r); await see(table, 'Take their money now');
});

await test('the signal is out: the table is told not to take money', async (_, table) => {
  await go(table, 'till?receipt=' + (await paper()).address); await table.waitForSelector('#hold');
  await table.route('**/api/**', (r) => r.abort());
  await table.click('#hold'); await see(table, "Don't take any money.");
  assert.equal(await table.locator('#paid').count(), 0);
});

await test('the camera reads the outside of a receipt, and refuses the inside', async () => {
  const r = await paper();
  const table = await looking(outside('https://anywhere.example/', r.address));
  await go(table, 'till'); await table.click('text=Scan a blank receipt');
  await see(table, `Receipt ${ending(r.address)} is blank.`);
  await table.click('#hold'); await see(table, 'Take their money now');
  await table.context().browser().close();
  const nosy = await looking(inside('https://anywhere.example/', r.code));
  await go(nosy, 'scan'); await see(nosy, "That's the inside of a receipt."); await shot(nosy, 'scan');
  await nosy.context().browser().close();
});

await test('no camera: a photo of the receipt does', async (fan, table) => {
  await go(fan, 'paper'); const file = await fan.locator('.qr').first().screenshot(); await shot(fan, 'paper');
  await table.addInitScript(() => { if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no')); });
  await go(table, 'scan'); await see(table, "won't let the page use its camera");
  await table.setInputFiles('#photo', { name: 'r.png', mimeType: 'image/png', buffer: file });
  await see(table, 'is blank.');
});

await test('a receipt that is not ours, or already used, cannot be sold onto', async (_, table) => {
  const theirs = await paper(false), used = await paper();
  await go(table, 'till?receipt=' + theirs.address); await see(table, "It isn't one of ours.");
  assert.equal(await table.locator('#hold').count(), 0);
  assert.equal((await api('hold', { chart: 0, receipt: theirs.address })).error, 'that is not one of our receipts');
  assert.ok((await api('hold', { chart: 0, receipt: used.address })).ok);
  assert.equal((await api('hold', { chart: 0, receipt: used.address })).error, 'that receipt is already used');
  assert.equal(scanned('ethereum:' + used.address), null);
  assert.equal(scanned(used.address.slice(0, -1) + (used.address.endsWith('1') ? '2' : '1')), null, 'one wrong letter');
});

await test('a wrong code, a bent signature and a cheating wallet are refused', async (fan) => {
  await go(fan, 'claim'); await fan.fill('#code', newCode()); await fan.click('#mine'); await fan.click('#go');
  await see(fan, "That code isn't on any receipt");
  const { code, address } = await paper(), me = accountOf(code);
  const { token } = await api('hold', { chart: 0, receipt: address });
  const s = await api('state');
  const a = privateKeyToAccount(generatePrivateKey()).address, b = privateKeyToAccount(generatePrivateKey()).address;
  const signature = await signClaim(me, { contract: s.contract, chainId: s.chainId, token, to: a });
  assert.deepEqual(await api('claim', { token, to: b, signature }), { ok: false, error: "that is not this receipt's code" });
  assert.equal((await api('claim', { token, to: a, signature })).holder, a);
  const r = await fetch(URL_ + 'rpc', { method: 'POST', body: JSON.stringify({ id: 1, method: 'anvil_setBalance', params: [a, '0x1'] }) });
  assert.equal(r.status, 403);
});

const p = await phone(); await api('reset', {});
await go(p, ''); await see(p, 'Hear Harry step out'); await shot(p, 'home');
assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
assert.deepEqual(errors, []);
await browser.close();
console.log(n + ' of ' + n);
