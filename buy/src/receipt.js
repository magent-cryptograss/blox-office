// A paper receipt, printed before the show. Inside, folded under a sticker, is
// its code: 128 random bits, in letters and numbers nobody mixes up (no I, L, O
// or U). Outside is the address of the key a browser makes from that code. The
// table scans the outside and buys to it. Only the fan ever opens the inside,
// and the code never leaves their phone: only a signature by its key does.
import { keccak256, toBytes, encodeAbiParameters, getAddress, isAddress } from 'viem';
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

// What the two QR codes say. The outside one is a link, so a fan who scans it
// is shown what the receipt holds, and no wallet offers to send money there.
export const outside = (site, address) => `${site}#receipt?for=${getAddress(address)}`;
export const inside = (site, code) => `${site}#claim?code=${pretty(code)}`;

// The address in a scanned outside, whatever site it was printed for, or null.
export function scanned(text) {
  const m = /(?:^|#receipt\?for=)(0x[0-9a-fA-F]{40})$/.exec(text.trim());
  return m && isAddress(m[1]) ? getAddress(m[1]) : null;
}

// How a person tells one receipt from another: print this on the outside too.
export const ending = (address) => getAddress(address).slice(-6).toUpperCase();
