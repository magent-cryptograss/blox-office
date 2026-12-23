// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import "../contracts/TicketStubs.sol";

contract TicketStubsTests is Test {
    TicketStubs stubs;
    address band = makeAddr("band");
    address fan = makeAddr("fan");
    address stranger = makeAddr("stranger");
    string constant DEES = "Dee's Country Cocktail Lounge, 1 February 2027";

    event Registered(string show, uint256 first, uint256 last);
    event CodeReplaced(uint256 indexed stub, address was, address code);
    event Claimed(uint256 indexed stub, address indexed to);

    function setUp() public {
        stubs = new TicketStubs(band);
        vm.prank(band);
        stubs.register(DEES, 160, codes(160, 40));
    }

    // What the paper says, and the key it makes: claimAddress in arthel's
    // src/build_logic/ticket_stubs.js.
    function secretOf(uint256 stub) internal pure returns (string memory) {
        return string.concat("test secret ", vm.toString(stub));
    }

    function keyFrom(string memory secret) internal pure returns (uint256) {
        return uint256(keccak256(bytes(string.concat("cryptograss ticket stub 1:", secret))));
    }

    function keyOf(uint256 stub) internal pure returns (uint256) {
        return keyFrom(secretOf(stub));
    }

    function codes(uint256 first, uint256 count) internal pure returns (address[] memory list) {
        list = new address[](count);
        for (uint256 i = 0; i < count; i++) list[i] = vm.addr(keyOf(first + i));
    }

    function sign(uint256 key, address where, uint256 chain, uint256 stub, address to) internal pure returns (bytes memory) {
        bytes32 said = keccak256(abi.encode(where, chain, stub, to));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, MessageHashUtils.toEthSignedMessageHash(said));
        return abi.encodePacked(r, s, v);
    }

    function signed(uint256 stub, address to) internal view returns (bytes memory) {
        return sign(keyOf(stub), address(stubs), block.chainid, stub, to);
    }

    // -- registering --

    function test_a_registered_stub_knows_its_show_and_code() public view {
        assertEq(stubs.showOf(160), DEES);
        assertEq(stubs.showOf(199), DEES);
        assertEq(stubs.codeOf(173), vm.addr(keyOf(173)));
        assertEq(stubs.codeOf(159), address(0));
        assertEq(stubs.codeOf(200), address(0));
        assertFalse(stubs.isClaimed(160));
        assertEq(stubs.claimed(), 0);
    }

    function test_shows_register_in_any_order() public {
        vm.expectEmit(address(stubs));
        emit Registered("Porcupine 2025", 100, 139);
        vm.prank(band);
        stubs.register("Porcupine 2025", 100, codes(100, 40));
        assertEq(stubs.showOf(139), "Porcupine 2025");
        assertEq(stubs.showOf(160), DEES);
    }

    function test_a_stub_registers_once() public {
        vm.startPrank(band);
        vm.expectRevert("that stub is already registered");
        stubs.register("Overlapping", 150, codes(150, 11)); // its last is 160
        vm.stopPrank();
        assertEq(stubs.codeOf(150), address(0));
    }

    function test_registering_needs_a_show_and_real_codes() public {
        address[] memory withAHole = codes(300, 3);
        withAHole[1] = address(0);
        vm.startPrank(band);
        vm.expectRevert("say which show");
        stubs.register("", 300, codes(300, 1));
        vm.expectRevert("no stubs to register");
        stubs.register("A show", 300, new address[](0));
        vm.expectRevert("a stub needs a code");
        stubs.register("A show", 300, withAHole);
        vm.stopPrank();
    }

    function test_only_the_band() public {
        vm.startPrank(stranger);
        vm.expectRevert("only the band can do this");
        stubs.register("A show", 300, codes(300, 1));
        vm.expectRevert("only the band can do this");
        stubs.replaceCode(160, stranger);
        vm.expectRevert("only the band can do this");
        stubs.setBaseUri("https://example.com/");
        vm.expectRevert("only the band can do this");
        stubs.handOver(stranger);
        vm.stopPrank();
    }

    function test_the_band_can_hand_over() public {
        vm.prank(band);
        vm.expectRevert("the band needs an address");
        stubs.handOver(address(0));
        vm.prank(band);
        stubs.handOver(fan);
        vm.prank(band);
        vm.expectRevert("only the band can do this");
        stubs.setBaseUri("x");
        vm.prank(fan);
        stubs.setBaseUri("x");
        vm.expectRevert("the band needs an address");
        new TicketStubs(address(0));
    }

    // -- claiming --

    function test_a_stranger_can_pay_for_a_claim() public {
        bytes memory signature = signed(173, fan);
        vm.expectEmit(address(stubs));
        emit Claimed(173, fan);
        vm.prank(stranger);
        stubs.claim(173, fan, signature);
        assertEq(stubs.ownerOf(173), fan);
        assertTrue(stubs.isClaimed(173));
        assertEq(stubs.claimed(), 1);
    }

    function test_whoever_sends_it_cannot_change_where_it_goes() public {
        bytes memory signature = signed(173, fan);
        vm.prank(stranger);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(173, stranger, signature);
    }

    function test_a_code_claims_only_its_own_stub() public {
        bytes memory signature = signed(173, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(174, fan, signature);
        bytes memory otherCode = sign(keyOf(173), address(stubs), block.chainid, 174, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(174, fan, otherCode);
    }

    function test_a_signature_is_for_this_contract_on_this_chain() public {
        bytes memory elsewhere = sign(keyOf(173), stranger, block.chainid, 173, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(173, fan, elsewhere);
        bytes memory otherChain = sign(keyOf(173), address(stubs), block.chainid + 1, 173, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(173, fan, otherChain);
    }

    function test_a_stub_is_claimed_once_even_after_it_moves() public {
        stubs.claim(173, fan, signed(173, fan));
        bytes memory again = signed(173, stranger);
        vm.expectRevert("it is already claimed");
        stubs.claim(173, stranger, again);
        vm.prank(fan);
        stubs.transferFrom(fan, band, 173);
        vm.expectRevert("it is already claimed");
        stubs.claim(173, stranger, again);
        assertEq(stubs.ownerOf(173), band);
    }

    function test_an_unregistered_stub_cannot_be_claimed() public {
        bytes memory signature = signed(200, fan);
        vm.expectRevert("no stub by that number");
        stubs.claim(200, fan, signature);
        vm.expectRevert("no stub by that number");
        stubs.showOf(200);
    }

    function test_a_claim_needs_somebody_to_go_to() public {
        bytes memory signature = signed(173, address(0));
        vm.expectRevert();
        stubs.claim(173, address(0), signature);
    }

    function test_a_malformed_signature_is_refused() public {
        vm.expectRevert();
        stubs.claim(173, fan, hex"1234");
        vm.expectRevert();
        stubs.claim(173, fan, new bytes(65));
    }

    function testFuzz_no_other_key_claims(uint256 key, uint256 stub) public {
        stub = bound(stub, 160, 199);
        key = bound(key, 1, 2 ** 255);
        vm.assume(key != keyOf(stub));
        bytes memory signature = sign(key, address(stubs), block.chainid, stub, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(stub, fan, signature);
    }

    // -- a wrong print run --

    function test_replacing_a_code_moves_the_claim_to_the_new_paper() public {
        uint256 newKey = keyFrom("the paper they really sold");
        vm.expectEmit(address(stubs));
        emit CodeReplaced(173, vm.addr(keyOf(173)), vm.addr(newKey));
        vm.prank(band);
        stubs.replaceCode(173, vm.addr(newKey));
        bytes memory old = signed(173, fan);
        vm.expectRevert("that is not this stub's code");
        stubs.claim(173, fan, old);
        stubs.claim(173, fan, sign(newKey, address(stubs), block.chainid, 173, fan));
        assertEq(stubs.ownerOf(173), fan);
        assertEq(stubs.showOf(173), DEES);
    }

    function test_a_claimed_stub_is_past_replacing() public {
        stubs.claim(173, fan, signed(173, fan));
        vm.startPrank(band);
        vm.expectRevert("it is already claimed");
        stubs.replaceCode(173, stranger);
        vm.expectRevert("no stub by that number");
        stubs.replaceCode(200, stranger);
        vm.expectRevert("a stub needs a code");
        stubs.replaceCode(174, address(0));
        vm.stopPrank();
    }

    // -- the paper --

    // From arthel's claimAddress('ab' x 32) in JavaScript. If this fails, the
    // contract and the printed stubs disagree about what a code means.
    function test_the_same_code_as_the_print_command() public pure {
        string memory secret = "abababababababababababababababababababababababababababababababab";
        assertEq(vm.addr(keyFrom(secret)), PRINTED);
    }

    address constant PRINTED = 0x0d619A4Dc7718B13B20c5B74Dac80d8187A36F14;

    function test_where_wallets_look() public {
        vm.prank(band);
        stubs.setBaseUri("https://cryptograss.live/api/ticketstubs/");
        vm.expectRevert();
        stubs.tokenURI(173);
        stubs.claim(173, fan, signed(173, fan));
        assertEq(stubs.tokenURI(173), "https://cryptograss.live/api/ticketstubs/173");
    }
}
