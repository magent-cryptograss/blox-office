# The practice merch table

The buy page for a chartifact, the merch table's own screen, and the page where
a receipt is claimed, wired to `contracts/Chartifacts.sol` on a private chain.
No real money. The prices and percents are made up.

- `src/page.js`: every screen. `#till` is the table's.
- `src/receipt.js`: the code on a receipt, and the key a browser makes of it.
- `src/server.js`: starts anvil, puts the contract up, serves the page. It
  stands in for the table's wallet, and for whoever sends a claim in.
- `src/chartifacts.json`: the contract compiled, optimizer on, 200 runs.
  Compile it again when the contract changes.

    npm install && npm run build
    PORT=15230 ANVIL=anvil node dist/server.mjs
    URL=http://localhost:15230/ node test/practice.mjs

A cash sale goes in this order: scan the outside of a blank paper receipt, the
table's wallet buys the chartifact onto it, the person at the table takes the
money, and the fan gets the paper with its sticker still on. There is one of
each, so any other order can take money for something that has just been sold.

## Paper receipts

Printed before the show. `src/receipt.js` is what a print build needs:

- **Inside, under a sticker:** `newCode()`, printed as text, and `inside(site, code)` as a QR code.
- **Outside:** `outside(site, accountOf(code).address)` as a QR code, and `ending(address)` as text,
  so a person can tell one receipt from another.
- **For the table's page:** the list of addresses, which is no secret. The table
  sells onto nothing that isn't on it, so a planted receipt is refused. The
  codes go on the paper and nowhere else.

To print them, on your own computer (never on a server, and never by an emergent):

    npm ci
    npm run print -- --site https://cryptograss.live/merch/ --count 40 --out ~/receipts

Open `receipts.html`, print it on heavy letter paper, one side, at 100%, and
delete it. `addresses.json` is the list for the table's page. Print nothing
until the site's name is settled: both QR codes carry it.
`npm run test:print` checks the print build.

In practice, `#paper` prints one on the screen.

## The poster

`npm run poster -- --url https://merch1.hunter.pickipedia.xyz/ --mock --out dist/poster` writes two
designs, `paper.html` and `night.html`, 11 by 17 inches. Their QR code opens `--url`. `--mock`
prints a line saying so; leave it off, and give `https://cryptograss.live/merch/`, for the real run.
