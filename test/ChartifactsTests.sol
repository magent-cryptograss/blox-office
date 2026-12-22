// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../contracts/Chartifacts.sol";

contract FakePyre {
    uint256 public fed;
    bool public refuses;
    function refuse() external { refuses = true; }
    receive() external payable { require(!refuses, "no"); fed += msg.value; }
}

contract ChartifactsTests is Test {
    Chartifacts whole;  // chartifacts: one of each
    Chartifacts parts;  // partifacts: no limit
    FakePyre pyre;

    address band = address(0xBA0D);
    address harry = address(0x4A44);
    address fan = address(0xFA01);
    address fan2 = address(0xFA02);
    uint256 receiptKey = uint256(keccak256("chartifacts claim, some long random code"));
    address receipt;

    string constant CUT = "QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a";

    function setUp() public {
        whole = new Chartifacts("Chartifacts", "CHART", 1, band);
        parts = new Chartifacts("Partifacts", "PART", 0, band);
        pyre = new FakePyre();
        receipt = vm.addr(receiptKey);
        vm.deal(fan, 1000 ether);
        vm.deal(fan2, 1000 ether);
        vm.deal(band, 1000 ether);
    }

    // Harry gets 50, Skyler (who takes no solo on it) 5, the band the rest.
    function _list(Chartifacts c, string memory part, uint256 price) internal returns (uint256) {
        string[] memory names = new string[](2);
        uint256[] memory percents = new uint256[](2);
        names[0] = "Harry Clark"; percents[0] = 50;
        names[1] = "Skyler Golden"; percents[1] = 5;
        vm.prank(band);
        return c.list("August", CUT, "Harry Clark", part, price, names, percents);
    }

    function _buy(Chartifacts c, uint256 chart, address who, uint256 price) internal returns (uint256) {
        vm.prank(who);
        return c.buy{value: price}(chart, who);
    }

    function _sign(Chartifacts c, uint256 key, uint256 token, address to) internal view returns (bytes memory) {
        bytes32 said = keccak256(abi.encode(address(c), block.chainid, token, to));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, MessageHashUtils.toEthSignedMessageHash(said));
        return abi.encodePacked(r, s, v);
    }

    // --- one of one, and any number ---

    function test_there_is_one_chartifact() public {
        uint256 c = _list(whole, "", 5 ether);
        uint256 t = _buy(whole, c, fan, 5 ether);
        assertEq(whole.ownerOf(t), fan);
        vm.prank(fan2);
        vm.expectRevert("sold out");
        whole.buy{value: 5 ether}(c, fan2);
    }

    function test_any_number_of_people_have_the_same_partifact() public {
        uint256 c = _list(parts, "third A part", 0.01 ether);
        for (uint160 i = 1; i <= 50; i++) {
            uint256 t = _buy(parts, c, fan, 0.01 ether);
            assertEq(parts.chartOf(t), c);
        }
        assertEq(parts.balanceOf(fan), 50);
        assertEq(parts.chartAt(c).sold, 50);
    }

    function test_partifacts_never_stand_in_the_way_of_the_chartifact() public {
        uint256 p = _list(parts, "third A part", 0.01 ether);
        _buy(parts, p, fan2, 0.01 ether);
        uint256 c = _list(whole, "", 5 ether);
        uint256 t = _buy(whole, c, fan, 5 ether);
        assertEq(whole.ownerOf(t), fan);
    }

    function test_a_cap_of_a_hundred_works_too() public { // if a "part" is ever a slice
        Chartifacts slices = new Chartifacts("Partifacts", "PART", 100, band);
        uint256 c = _list(slices, "", 0.01 ether);
        for (uint256 i = 0; i < 100; i++) _buy(slices, c, fan, 0.01 ether);
        vm.prank(fan);
        vm.expectRevert("sold out");
        slices.buy{value: 0.01 ether}(c, fan);
    }

    function test_two_charts_do_not_share_a_count() public {
        uint256 a = _list(whole, "", 1 ether);
        vm.prank(band);
        uint256 b = whole.list("August", CUT, "Kyle Tuttle", "", 1 ether, new string[](0), new uint256[](0));
        uint256 t1 = _buy(whole, a, fan, 1 ether);
        uint256 t2 = _buy(whole, b, fan, 1 ether);
        assertEq(whole.chartOf(t1), a);
        assertEq(whole.chartOf(t2), b);
    }

    // --- listing ---

    function test_only_the_band_runs_it() public {
        uint256 c = _list(whole, "", 1 ether);
        vm.startPrank(fan);
        vm.expectRevert("only the band can do this");
        whole.list("August", CUT, "x", "", 1, new string[](0), new uint256[](0));
        vm.expectRevert("only the band can do this");
        whole.setPrice(c, 1);
        vm.expectRevert("only the band can do this");
        whole.setLabel(c, address(pyre), 1);
        vm.expectRevert("only the band can do this");
        whole.setWallet("Harry Clark", fan);
        vm.expectRevert("only the band can do this");
        whole.handOver(fan);
        vm.expectRevert("only the band can do this");
        whole.setBaseUri("x");
        vm.stopPrank();
    }

    function test_the_same_chart_is_listed_once() public {
        _list(whole, "", 1 ether);
        vm.prank(band);
        vm.expectRevert("this chart is already listed");
        whole.list("August", CUT, "Harry Clark", "", 1, new string[](0), new uint256[](0));
    }

    function test_nobody_gives_out_more_than_all_of_it() public {
        string[] memory n = new string[](1);
        uint256[] memory p = new uint256[](1);
        n[0] = "Harry Clark"; p[0] = 101;
        vm.prank(band);
        vm.expectRevert("that is more than all of it");
        whole.list("August", CUT, "Harry Clark", "", 1 ether, n, p);

        uint256 c = _list(whole, "", 1 ether); // 55 given
        vm.startPrank(band);
        vm.expectRevert("that is more than all of it");
        whole.setLabel(c, address(pyre), 46);
        whole.setLabel(c, address(pyre), 45);
        vm.stopPrank();
    }

    function test_the_list_refuses_nonsense() public {
        vm.startPrank(band);
        vm.expectRevert("it needs a price");
        whole.list("August", CUT, "a", "", 0, new string[](0), new uint256[](0));
        vm.expectRevert("a percent for each name");
        whole.list("August", CUT, "b", "", 1, new string[](1), new uint256[](0));
        vm.expectRevert("no chart by that number");
        whole.setPrice(7, 1);
        vm.stopPrank();
        uint256 c = _list(whole, "", 1 ether);
        vm.startPrank(band);
        vm.expectRevert("it needs a price");
        whole.setPrice(c, 0);
        vm.expectRevert("a pyre and a slider, or neither");
        whole.setLabel(c, address(pyre), 0);
        vm.expectRevert("a pyre and a slider, or neither");
        whole.setLabel(c, address(0), 5);
        vm.stopPrank();
        vm.prank(fan);
        vm.expectRevert("no chart by that number");
        whole.buy{value: 1}(9, fan);
    }

    // --- the money ---

    function test_send_exactly_the_price() public {
        uint256 c = _list(whole, "", 1 ether);
        vm.startPrank(fan);
        vm.expectRevert("send exactly the price");
        whole.buy{value: 1 ether - 1}(c, fan);
        vm.expectRevert("send exactly the price");
        whole.buy{value: 1 ether + 1}(c, fan);
        vm.stopPrank();
    }

    function test_a_pickers_part_waits_until_there_is_a_wallet() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        _buy(parts, c, fan, 1 ether);
        assertEq(parts.waitingFor("Harry Clark"), 0.5 ether);
        assertEq(parts.waitingFor("Skyler Golden"), 0.05 ether);
        assertEq(parts.owed(band), 0.45 ether);

        vm.expectEmit(true, true, false, true);
        emit Chartifacts.WalletSet("Harry Clark", address(0), harry);
        vm.prank(band);
        parts.setWallet("Harry Clark", harry);
        assertEq(parts.waitingFor("Harry Clark"), 0);

        _buy(parts, c, fan, 1 ether); // and from now on it goes straight there
        vm.prank(harry);
        parts.collect();
        assertEq(harry.balance, 1 ether);
        vm.prank(harry);
        vm.expectRevert("nothing is owed to you");
        parts.collect();
    }

    function test_one_wallet_covers_every_chart_of_that_picker() public {
        uint256 a = _list(parts, "third A part", 1 ether);
        uint256 b = _list(parts, "fourth A part", 1 ether);
        _buy(parts, a, fan, 1 ether);
        _buy(parts, b, fan, 1 ether);
        vm.prank(band);
        parts.setWallet("Harry Clark", harry);
        assertEq(parts.owed(harry), 1 ether);
    }

    function test_changing_a_wallet_is_loud_and_leaves_what_was_earned() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        vm.prank(band);
        parts.setWallet("Harry Clark", harry);
        _buy(parts, c, fan, 1 ether);
        vm.expectEmit(true, true, false, true);
        emit Chartifacts.WalletSet("Harry Clark", harry, fan2);
        vm.prank(band);
        parts.setWallet("Harry Clark", fan2);
        assertEq(parts.owed(harry), 0.5 ether);
        assertEq(parts.owed(fan2), 0);
        vm.prank(band);
        vm.expectRevert("name a real wallet");
        parts.setWallet("Harry Clark", address(0));
    }

    function test_the_slider_comes_out_of_the_bands_part() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        vm.prank(band);
        parts.setLabel(c, address(pyre), 20);
        _buy(parts, c, fan, 1 ether);
        assertEq(pyre.fed(), 0.2 ether);
        assertEq(parts.waitingFor("Harry Clark"), 0.5 ether);
        assertEq(parts.owed(band), 0.25 ether);

        vm.prank(band); // banged to zero
        parts.setLabel(c, address(0), 0);
        _buy(parts, c, fan, 1 ether);
        assertEq(pyre.fed(), 0.2 ether);
        assertEq(parts.owed(band), 0.7 ether);
    }

    function test_a_pyre_that_refuses_undoes_the_sale() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        vm.prank(band);
        parts.setLabel(c, address(pyre), 20);
        pyre.refuse();
        vm.prank(fan);
        vm.expectRevert("the pyre refused it");
        parts.buy{value: 1 ether}(c, fan);
        assertEq(parts.balanceOf(fan), 0);
        assertEq(address(parts).balance, 0);
    }

    function test_the_band_buying_for_a_dollar_buyer_pays_the_pickers_too() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        vm.prank(band);
        uint256 t = parts.buy{value: 1 ether}(c, fan);
        assertEq(parts.ownerOf(t), fan);
        assertEq(parts.waitingFor("Harry Clark"), 0.5 ether);
    }

    function test_the_old_band_keeps_what_it_was_owed() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        _buy(parts, c, fan, 1 ether);
        vm.startPrank(band);
        vm.expectRevert("the band needs an address");
        parts.handOver(address(0));
        parts.handOver(fan2);
        vm.stopPrank();
        assertEq(parts.owed(band), 0.45 ether);
        _buy(parts, c, fan, 1 ether);
        assertEq(parts.owed(fan2), 0.45 ether);
    }

    function testFuzz_every_wei_is_somebodys(uint96 price, uint8 h, uint8 s, uint8 slider) public {
        vm.assume(price > 0);
        h = uint8(bound(h, 0, 100));
        s = uint8(bound(s, 0, 100 - h));
        slider = uint8(bound(slider, 0, 100 - h - s));
        string[] memory n = new string[](2);
        uint256[] memory p = new uint256[](2);
        n[0] = "Harry Clark"; p[0] = h;
        n[1] = "Skyler Golden"; p[1] = s;
        vm.startPrank(band);
        uint256 c = parts.list("August", CUT, "Harry Clark", "third A part", price, n, p);
        if (slider > 0) parts.setLabel(c, address(pyre), slider);
        vm.stopPrank();
        vm.deal(fan, price);
        _buy(parts, c, fan, price);
        uint256 all = parts.waitingFor("Harry Clark") + parts.waitingFor("Skyler Golden") + parts.owed(band);
        assertEq(address(parts).balance, all);
        assertEq(all + pyre.fed(), price);
    }

    // --- receipts ---

    function _onReceipt() internal returns (uint256 c, uint256 t) {
        c = _list(parts, "third A part", 1 ether);
        vm.prank(band);
        t = parts.buyForReceipt{value: 1 ether}(c, receipt);
    }

    function test_a_stranger_can_carry_a_claim_but_not_steer_it() public {
        (, uint256 t) = _onReceipt();
        bytes memory sig = _sign(parts, receiptKey, t, fan);
        vm.startPrank(address(0xBAD));
        vm.expectRevert("that is not this receipt's code");
        parts.claim(t, address(0xBAD), sig);
        parts.claim(t, fan, sig);
        vm.stopPrank();
        assertEq(parts.ownerOf(t), fan);
    }

    function test_the_wrong_code_gets_nothing() public {
        (, uint256 t) = _onReceipt();
        bytes memory sig = _sign(parts, 12345, t, fan);
        vm.expectRevert("that is not this receipt's code");
        parts.claim(t, fan, sig);
        vm.expectRevert();
        parts.claim(t, fan, new bytes(65)); // ecrecover's zero address
    }

    function test_a_claim_is_for_one_contract_and_one_chain() public {
        (, uint256 t) = _onReceipt();
        bytes memory other = _sign(whole, receiptKey, t, fan);
        vm.expectRevert("that is not this receipt's code");
        parts.claim(t, fan, other);
        bytes memory sig = _sign(parts, receiptKey, t, fan);
        vm.chainId(10);
        vm.expectRevert("that is not this receipt's code");
        parts.claim(t, fan, sig);
    }

    function test_an_old_claim_is_no_good_again() public {
        (uint256 c, uint256 t) = _onReceipt();
        bytes memory sig = _sign(parts, receiptKey, t, fan);
        parts.claim(t, fan, sig);
        vm.expectRevert("this one is not on a receipt");
        parts.claim(t, fan, sig);

        // the same code used for a second sale: the old signature can't take it
        vm.prank(band);
        uint256 t2 = parts.buyForReceipt{value: 1 ether}(c, receipt);
        vm.expectRevert("that is not this receipt's code");
        parts.claim(t2, fan, sig);

        // and the first token sent back to the receipt's address can't be pulled
        vm.prank(fan);
        parts.transferFrom(fan, receipt, t);
        vm.expectRevert("this one is not on a receipt");
        parts.claim(t, fan, sig);
    }

    function test_a_signature_never_moves_a_token_bought_the_plain_way() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        uint256 t = _buy(parts, c, fan, 1 ether);
        vm.expectRevert("this one is not on a receipt");
        parts.claim(t, fan2, new bytes(65));
    }

    // --- binding ---

    function test_a_bound_token_never_moves() public {
        uint256 c = _list(parts, "third A part", 1 ether);
        uint256 t = _buy(parts, c, fan, 1 ether);
        assertFalse(parts.locked(t));
        vm.prank(fan2);
        vm.expectRevert("it is not yours to bind");
        parts.bind(t);
        vm.prank(fan);
        parts.approve(fan2, t);
        vm.expectEmit(false, false, false, true);
        emit Chartifacts.Locked(t);
        vm.prank(fan);
        parts.bind(t);
        assertTrue(parts.locked(t));
        vm.prank(fan);
        vm.expectRevert("it is bound to its holder");
        parts.transferFrom(fan, fan2, t);
        vm.prank(fan2);
        vm.expectRevert("it is bound to its holder");
        parts.transferFrom(fan, fan2, t);
        vm.prank(fan);
        vm.expectRevert("it is already bound");
        parts.bind(t);
        assertTrue(parts.supportsInterface(0xb45a3c0e));
        assertTrue(parts.supportsInterface(0x80ac58cd));
        vm.expectRevert();
        parts.locked(999);
    }

    function test_an_unbound_token_moves_freely() public {
        uint256 c = _list(whole, "", 1 ether);
        uint256 t = _buy(whole, c, fan, 1 ether);
        vm.prank(fan);
        whole.transferFrom(fan, fan2, t);
        assertEq(whole.ownerOf(t), fan2);
    }

    function test_words_and_pictures() public {
        uint256 c = _list(whole, "", 1 ether);
        uint256 t = _buy(whole, c, fan, 1 ether);
        vm.prank(band);
        whole.setBaseUri("https://example.org/chartifacts/");
        assertEq(whole.tokenURI(t), "https://example.org/chartifacts/1");
        assertEq(whole.chartAt(c).picker, "Harry Clark");
        assertEq(whole.count(), 1);
    }

    function test_it_needs_a_band() public {
        vm.expectRevert("the band needs an address");
        new Chartifacts("Chartifacts", "CHART", 1, address(0));
    }
}
