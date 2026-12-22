// A receipt's code, and what a browser makes of it. The code is 128 random
// bits, written in letters and numbers nobody mixes up (no I, L, O or U). It
// never leaves the phone it is on: the browser turns it into a key, and only
// that key's address, or a signature by it, is ever sent.
import { keccak256, toBytes, encodeAbiParameters } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newCode() {
  let n = 0n;
  for (const b of crypto.getRandomValues(new Uint8Array(16))) n = (n << 8n) | BigInt(b);
  let s = '';
  for (let i = 0; i < 26; i++) { s = LETTERS[Number(n & 31n)] + s; n >>= 5n; }
  return pretty(s);
}

// As somebody might type it: any case, spaces or dashes, O for 0, I or L for 1.
export function plain(code) {
  return code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function pretty(code) {
  return plain(code).match(/.{1,4}/g).join('-');
}

export function isCode(code) {
  const c = plain(code);
  return c.length === 26 && [...c].every((x) => LETTERS.includes(x));
}

export function accountOf(code) {
  return privateKeyToAccount(keccak256(toBytes('cryptograss receipt 1:' + plain(code))));
}

// What Chartifacts.claim checks: this contract, this chain, this token, this
// receiver. Anybody can send it in, and nobody can point it anywhere else.
export function signClaim(account, { contract, chainId, token, to }) {
  const said = keccak256(encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'address' }],
    [contract, BigInt(chainId), BigInt(token), to]));
  return account.signMessage({ message: { raw: said } });
}
