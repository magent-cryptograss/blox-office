// node --test test/print.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, mkdirSync, symlinkSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeReceipts, siteOf, countOf, typed } from '../print.mjs';
import { accountOf, isCode, ending } from '../src/receipt.js';

const site = 'https://example.test/';
const fresh = () => mkdtempSync(join(tmpdir(), 'receipts-'));
const codesIn = (html) => [...html.matchAll(/<p class="code">(.+?)<\/p>/g)].map((m) => m[1].replace('<br>', ''));

test('every code on the paper opens the address listed for the table, in order', () => {
  const out = writeReceipts({ site, count: '9', out: join(fresh(), 'run') });
  const html = readFileSync(join(out, 'receipts.html'), 'utf8');
  const addresses = JSON.parse(readFileSync(join(out, 'addresses.json'), 'utf8'));
  const codes = codesIn(html);
  assert.equal(codes.length, 9);
  assert.ok(codes.every(isCode));
  assert.deepEqual(codes.map((c) => accountOf(c).address), addresses);
  assert.equal(new Set(addresses.map(ending)).size, 9);
  assert.equal(html.match(/class="page"/g).length, 3);
});

test('no code leaves the secret file, and only its owner can read that', () => {
  const out = join(fresh(), 'run');
  const said = execFileSync(process.execPath, ['print.mjs', '--site', site, '--count', '3', '--out', out], { encoding: 'utf8' });
  const list = readFileSync(join(out, 'addresses.json'), 'utf8');
  for (const code of codesIn(readFileSync(join(out, 'receipts.html'), 'utf8')))
    assert.ok(!said.includes(code) && !list.includes(code));
  assert.equal(statSync(join(out, 'receipts.html')).mode & 0o077, 0);
});

test('the page asks the network for nothing', () => {
  const out = writeReceipts({ site, count: '1', out: join(fresh(), 'run') });
  assert.doesNotMatch(readFileSync(join(out, 'receipts.html'), 'utf8'), /<script|<link|<img|\bsrc=|url\(/);
});

test('it never writes over an earlier run, or into a repository, even through a link', () => {
  const dir = fresh(), out = join(dir, 'run');
  writeReceipts({ site, count: '1', out });
  assert.throws(() => writeReceipts({ site, count: '1', out }), /already there/);
  mkdirSync(join(dir, 'repo', '.git'), { recursive: true });
  mkdirSync(join(dir, 'repo', 'sub'));
  symlinkSync(join(dir, 'repo', 'sub'), join(dir, 'link'));
  assert.throws(() => writeReceipts({ site, count: '1', out: join(dir, 'repo', 'a', 'b') }), /git repository/);
  assert.throws(() => writeReceipts({ site, count: '1', out: join(dir, 'link', 'run') }), /git repository/);
});

test('a site or a count that would spoil the paper is refused', () => {
  for (const bad of [undefined, 'cryptograss.live', 'http://cryptograss.live/', 'https://a.test/page', 'https://a.test/#x', 'https://a.test/?x=1']) assert.throws(() => siteOf(bad));
  for (const bad of [undefined, '0', '-1', '1.5', 'ten', '1001', '1e2']) assert.throws(() => countOf(bad));
  assert.equal(spawnSync(process.execPath, ['print.mjs', '--count', '3']).status, 1);
});

test('a fan who types the code is sent to the claim page, not the front page', () => {
  assert.equal(typed('https://cryptograss.live/merch/'), 'cryptograss.live/merch');
  assert.equal(typed('https://cryptograss.live/'), 'cryptograss.live');
  const out = writeReceipts({ site: 'https://cryptograss.live/merch/', count: '1', out: join(fresh(), 'run') });
  assert.match(readFileSync(join(out, 'receipts.html'), 'utf8'), /type it at cryptograss\.live\/merch\./);
});
