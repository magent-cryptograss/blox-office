// The whole table, start to finish, in a browser on a phone-sized screen.
//   URL=http://localhost:15230/ PLAYWRIGHT=/path/to/playwright-core SHOTS=/tmp/shots node test/practice.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { newCode, plain, isCode, accountOf, signClaim } from '../src/receipt.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const URL_ = process.env.URL || 'http://localhost:15230/';
const shots = process.env.SHOTS;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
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
const test = async (name, f) => { await api('reset', {}); await f(await phone(), await phone()); n++; console.log('ok  ' + name); };

await test('sold to a wallet first: the table is told before any money moves', async (fan, table) => {
  await go(fan, 'wallet'); await fan.click('#buy'); await see(fan, 'Its holder, read from the chain');
  await shot(fan, 'done');
  await go(table, 'till'); await see(table, "It's gone. Don't take any money.");
  assert.equal(await table.locator('#hold').count(), 0);
  assert.equal((await api('state')).float, '0.1');
});

await test('sold to a wallet while the table has it on screen', async (fan, table) => {
  await go(table, 'till'); await table.waitForSelector('#hold');
  await shot(table, 'till');
  await go(fan, 'wallet'); await fan.click('#buy'); await see(fan, 'Its holder, read from the chain');
  await table.click('#hold'); await see(table, "It's gone. Don't take any money.");
  assert.equal(await table.locator('#paid').count(), 0);
  assert.equal((await api('state')).float, '0.1');
  await shot(table, 'gone');
});

await test('held at the table while a fan has the buy page open', async (fan, table) => {
  await go(fan, 'wallet'); await fan.waitForSelector('#buy');
  await go(table, 'till'); await table.click('#hold'); await see(table, 'Take their money now');
  await fan.click('#buy'); await see(fan, 'Somebody just got it.');
});

await test('cash: hold, pay, receipt, claim, and never twice', async (fan, table) => {
  await go(table, 'till'); await table.click('#hold'); await see(table, 'Take their money now');
  await shot(table, 'held');
  assert.equal(await table.locator('.code').count(), 0, 'no code before they pay');
  await table.click('#paid'); await table.waitForSelector('.qr svg');
  await shot(table, 'receipt');
  const code = await table.locator('.code').innerText();
  assert.ok(isCode(code));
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
  await go(table, 'till'); await table.click('#hold'); await see(table, 'Take their money now');
  await table.click('#nope'); await see(table, 'Nobody has paid for this one');
  await table.reload(); await see(table, 'Take their money now');
  await table.click('#paid'); await table.waitForSelector('.qr svg');
});

await test('the signal drops after the hold went through: nothing is lost', async (_, table) => {
  await go(table, 'till');
  await table.route('**/api/hold', async (r) => { await r.fetch(); await r.abort(); });
  await table.click('#hold'); await see(table, 'Take their money now');
});

await test('the signal is out: the table is told not to take money', async (_, table) => {
  await go(table, 'till'); await table.waitForSelector('#hold');
  await table.route('**/api/**', (r) => r.abort());
  await table.click('#hold'); await see(table, "Don't take any money.");
  assert.equal(await table.locator('#paid').count(), 0);
});

await test('a wrong code, a bent signature and a cheating wallet are refused', async (fan) => {
  await go(fan, 'claim'); await fan.fill('#code', newCode()); await fan.click('#mine'); await fan.click('#go');
  await see(fan, "That code isn't on any receipt");
  const code = newCode(), me = accountOf(code);
  const { token } = await api('hold', { chart: 0, receipt: me.address });
  const s = await api('state');
  const a = privateKeyToAccount(generatePrivateKey()).address, b = privateKeyToAccount(generatePrivateKey()).address;
  const signature = await signClaim(me, { contract: s.contract, chainId: s.chainId, token, to: a });
  assert.deepEqual(await api('claim', { token, to: b, signature }), { ok: false, error: "that is not this receipt's code" });
  assert.equal((await api('claim', { token, to: a, signature })).holder, a);
  const r = await fetch(URL_ + 'rpc', { method: 'POST', body: JSON.stringify({ id: 1, method: 'anvil_setBalance', params: [a, '0x1'] }) });
  assert.equal(r.status, 403);
});

const p = await phone(); await api('reset', {});
await go(p, ''); await see(p, 'Chartifact'); await shot(p, 'home');
assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
assert.deepEqual(errors, []);
await browser.close();
console.log(n + ' of ' + n);
