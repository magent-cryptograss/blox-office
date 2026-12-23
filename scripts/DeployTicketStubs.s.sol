// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../contracts/TicketStubs.sol";

// Puts up the ticket stubs contract. BAND is who registers stubs: the DAO's
// multisig. The wallet that pays for this gets no power over it.
//
//   BAND=0x... forge script scripts/DeployTicketStubs.s.sol --contracts contracts \
//     --rpc-url <mainnet> --ledger --broadcast
//
// Registering a show is then a transaction from BAND to the contract. Its data,
// made from the register.json that arthel's print-ticket-stubs writes:
//
//   cast calldata 'register(string,uint256,address[])' \
//     "Dee's Country Cocktail Lounge, 1 February 2027" 160 \
//     "[$(jq -r 'map(.claimAddress) | join(",")' register.json)]"
contract DeployTicketStubsScript is Script {
    function run() external returns (TicketStubs stubs) {
        address band = vm.envAddress("BAND");
        vm.startBroadcast();
        stubs = new TicketStubs(band);
        vm.stopBroadcast();
        console.log("TicketStubs:", address(stubs));
        console.log("Band:", band);
    }
}
