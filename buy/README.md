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

A cash sale goes in this order: the table's wallet buys the chartifact onto a
receipt, then the person at the table takes the money, then the fan gets the
code. There is one of each, so the other order can take money for something
that has just been sold.
