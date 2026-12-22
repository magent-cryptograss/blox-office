// The practice merch table: a private chain of its own with the real
// Chartifacts contract on it, and the page. No real money anywhere: the keys
// below are the ones every copy of anvil ships with.
//
//   PORT=15130 ANVIL=/path/to/anvil node dist/server.mjs
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createTestClient, createWalletClient, http, isAddress, parseEther, formatEther,
  BaseError, ContractFunctionRevertedError, InsufficientFundsError } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { foundry } from 'viem/chains';
import artifact from './chartifacts.json';

const PORT = Number(process.env.PORT || 15130);
const CHAIN_PORT = Number(process.env.CHAIN_PORT || PORT + 1000);
const HERE = fileURLToPath(new URL('.', import.meta.url));
const url = `http://127.0.0.1:${CHAIN_PORT}`;

const chain = spawn(process.env.ANVIL || 'anvil', ['--host', '127.0.0.1', '--port', String(CHAIN_PORT), '--silent'], { stdio: 'inherit' });
chain.on('error', (e) => { console.error('no chain:', e.message); process.exit(1); });
chain.on('exit', (c) => { console.error('the chain stopped', c); process.exit(1); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { chain.kill(); process.exit(0); });

const phrase = 'test test test test test test test test test test test junk';
const key = (i) => mnemonicToAccount(phrase, { addressIndex: i });
const band = key(0);   // lists charts; never at the table
const table = key(1);  // the phone at the merch table, with a small float
const helper = key(2); // sends claims in and pays their gas

const transport = http(url);
const pub = createPublicClient({ chain: foundry, transport, pollingInterval: 100 });
const test = createTestClient({ chain: foundry, transport, mode: 'anvil' });
const wallet = (account) => createWalletClient({ account, chain: foundry, transport });

const FLOAT = parseEther('0.1');
const CUT = 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a';
let contract, clean;

const read = (functionName, args = []) => pub.readContract({ address: contract, abi: artifact.abi, functionName, args });

// Try it first, then send it, then wait until it has happened.
async function send(account, functionName, args, value) {
  const { request } = await pub.simulateContract({ account, address: contract, abi: artifact.abi, functionName, args, value });
  const hash = await wallet(account).writeContract(request);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('it did not go through');
  return receipt;
}

async function setUp() {
  for (let i = 0; ; i++) {
    try { await pub.getChainId(); break; } catch (e) { if (i > 100) throw e; await new Promise((r) => setTimeout(r, 100)); }
  }
  const hash = await wallet(band).deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, args: ['Chartifacts (practice)', 'PRACTICE', 1n, band.address] });
  contract = (await pub.waitForTransactionReceipt({ hash })).contractAddress;
  // The price and the percent are made up. Nobody has decided either.
  await send(band, 'list', ['August', CUT, 'Harry Clark', '', parseEther('0.01'), ['Harry Clark'], [50n]]);
  await test.setBalance({ address: table.address, value: FLOAT });
  clean = await test.snapshot();
}

async function sales() {
  return pub.getContractEvents({ address: contract, abi: artifact.abi, eventName: 'Sold', fromBlock: 0n });
}

async function state() {
  const sold = await sales();
  const charts = [];
  for (let i = 0n; i < await read('count'); i++) {
    const c = await read('chartAt', [i]);
    const sale = sold.find((s) => s.args.chart === i);
    const token = sale && sale.args.token;
    const waiting = [];
    for (const [j, name] of c.names.entries()) waiting.push({ name, percent: Number(c.percents[j]), waiting: formatEther(await read('waitingFor', [name])) });
    charts.push({
      id: Number(i), song: c.song, picker: c.picker, part: c.part, price: c.price.toString(), eth: formatEther(c.price),
      gone: c.sold >= 1n, token: sale ? Number(token) : null,
      holder: sale ? await read('ownerOf', [token]) : null, onReceipt: sale ? await read('onReceipt', [token]) : false,
      waiting,
    });
  }
  return { contract, chainId: foundry.id, charts, band: formatEther(await read('owed', [band.address])),
    float: formatEther(await pub.getBalance({ address: table.address })) };
}

// Which token a receipt's address was sold, and whether it has been claimed.
async function receipt(address) {
  const s = (await sales()).find((x) => x.args.to.toLowerCase() === address.toLowerCase());
  if (!s) return { token: null };
  return { token: Number(s.args.token), chart: Number(s.args.chart), claimed: !(await read('onReceipt', [s.args.token])) };
}

const address = (a) => { if (!isAddress(a || '')) throw new Refused('that is not an address'); return a; };
const chartNo = (n) => { if (!Number.isSafeInteger(n) || n < 0) throw new Refused('no chart by that number'); return BigInt(n); };
class Refused extends Error {}

const api = {
  'GET state': state,
  'GET receipt': (_, q) => receipt(address(q.get('address'))),

  // The table's own wallet buys it, onto a receipt whose code only the
  // table's phone knows.
  'POST hold': async ({ chart, receipt: to }) => {
    const c = await read('chartAt', [chartNo(chart)]);
    await send(table, 'buyForReceipt', [BigInt(chart), address(to)], c.price);
    return receipt(to);
  },
  'POST claim': async ({ token, to, signature }) => {
    if (!/^0x[0-9a-f]{130}$/i.test(signature || '')) throw new Refused('that is not a signature');
    await send(helper, 'claim', [chartNo(token), address(to), signature]);
    return { holder: await read('ownerOf', [BigInt(token)]) };
  },
  // Practice only.
  'POST faucet': async ({ address: a }) => { await test.setBalance({ address: address(a), value: parseEther('1') }); return { ok: true }; },
  'POST reset': async () => { await test.revert({ id: clean }); clean = await test.snapshot(); return state(); },
};

// What a fan's wallet needs of a chain, and nothing that could bend it.
const MAY = new Set(['eth_chainId', 'eth_blockNumber', 'eth_getBalance', 'eth_getTransactionCount', 'eth_estimateGas', 'eth_gasPrice',
  'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBlockByNumber', 'eth_call', 'eth_sendRawTransaction', 'eth_getTransactionReceipt', 'eth_getTransactionByHash']);

function why(e) {
  if (e instanceof Refused) return e.message;
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r && r.reason) return r.reason;
    if (e.walk((x) => x instanceof InsufficientFundsError)) return 'the table wallet has run out';
  }
  console.error(e);
  return 'something went wrong';
}

async function body(req) {
  let s = '';
  for await (const x of req) { s += x; if (s.length > 20000) throw new Refused('too long'); }
  try { return JSON.parse(s || '{}') || {}; } catch { throw new Refused('not JSON'); }
}

// One at a time, so a reset never lands in the middle of a sale.
let line = Promise.resolve();
const inTurn = (f) => { const p = line.then(f); line = p.catch(() => {}); return p; };

const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/page.js': ['page.js', 'text/javascript; charset=utf-8'] };

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (req.method === 'GET' && FILES[u.pathname]) {
      const [name, type] = FILES[u.pathname];
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
      return res.end(await readFile(HERE + name));
    }
    if (req.method === 'POST' && u.pathname === '/rpc') {
      const b = await body(req);
      if (Array.isArray(b) || !MAY.has(b.method)) return json(403, { jsonrpc: '2.0', id: b.id ?? null, error: { code: -32601, message: 'not here' } });
      const r = await inTurn(() => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((x) => x.json()));
      return json(200, r);
    }
    const act = u.pathname.startsWith('/api/') && Object.hasOwn(api, `${req.method} ${u.pathname.slice(5)}`) && api[`${req.method} ${u.pathname.slice(5)}`];
    if (!act) return json(404, { error: 'nothing here' });
    const b = req.method === 'POST' ? await body(req) : null;
    json(200, await inTurn(() => act(b, u.searchParams)));
  } catch (e) { json(400, { error: why(e) }); }
});

await setUp();
server.listen(PORT, '0.0.0.0', () => console.log(`practice table on ${PORT}, contract ${contract}`));
