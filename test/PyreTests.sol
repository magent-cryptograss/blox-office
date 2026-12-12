// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../contracts/Pyre.sol";

contract Burner {
    uint256 public got;
    receive() external payable { got += msg.value; }
}

contract RefusingBurner {
    receive() external payable { revert("no"); }
}

contract PyreTests is Test {
    Pyre pyre;
    address keeper = address(0xBEEF);
    address justin = address(0x1111);
    address harry = address(0x2222);
    address shop = address(0x3333);
    uint256 sunsetIn = 5_256_000; // about two years

    function setUp() public {
        vm.roll(1_000);
        pyre = new Pyre("Grass", keeper, block.number + sunsetIn);
        vm.deal(shop, 100 ether);
        vm.deal(justin, 1 ether);
    }

    function _feed(address inNameOf, uint256 amount) internal {
        vm.prank(shop);
        pyre.feed{value: amount}(inNameOf);
    }

    // --- setting up ---

    function test_constructor_refuses_no_keeper() public {
        vm.expectRevert("a pyre needs a keeper");
        new Pyre("Grass", address(0), block.number + 10);
    }

    function test_constructor_refuses_a_past_sunset() public {
        vm.expectRevert("the sunset has to be in the future");
        new Pyre("Grass", keeper, block.number);
    }

    function test_it_says_what_it_is_for() public view {
        assertEq(pyre.label(), "Grass");
        assertEq(pyre.keeper(), keeper);
        assertEq(pyre.sunset(), 1_000 + sunsetIn);
    }

    // --- money in ---

    function test_feed_counts_in_the_name_given() public {
        _feed(justin, 1 ether);
        _feed(justin, 2 ether);
        _feed(harry, 3 ether);
        assertEq(pyre.heldFor(justin), 3 ether);
        assertEq(pyre.heldFor(harry), 3 ether);
        assertEq(address(pyre).balance, 6 ether);
    }

    function test_feed_refuses_nothing() public {
        vm.prank(shop);
        vm.expectRevert("send something");
        pyre.feed{value: 0}(justin);
    }

    function test_feed_refuses_no_name() public {
        vm.prank(shop);
        vm.expectRevert("say whose sale this came from");
        pyre.feed{value: 1 ether}(address(0));
    }

    function test_money_with_no_name_is_refused() public {
        vm.prank(shop);
        (bool ok, ) = address(pyre).call{value: 1 ether}("");
        assertFalse(ok);
        assertEq(address(pyre).balance, 0);
    }

    function test_feed_says_so() public {
        vm.expectEmit(true, true, false, true);
        emit Pyre.Fed(justin, shop, 1 ether);
        _feed(justin, 1 ether);
    }

    // --- nobody takes it while it waits ---

    function test_nobody_takes_it_back_before_the_sunset() public {
        _feed(justin, 1 ether);
        vm.roll(pyre.sunset() - 1);
        assertFalse(pyre.canTakeBack());
        vm.prank(justin);
        vm.expectRevert("money can't be taken back now");
        pyre.takeBack();
    }

    function test_it_cannot_be_lit_with_no_burner() public {
        _feed(justin, 1 ether);
        vm.expectRevert("no burner has been named");
        pyre.light();
    }

    // --- naming the burner ---

    function test_only_the_keeper_names_the_burner() public {
        Burner b = new Burner();
        vm.prank(justin);
        vm.expectRevert("only the keeper names the burner");
        pyre.nameBurner(address(b));
    }

    function test_naming_another_burner_starts_the_notice_again() public {
        Burner b = new Burner();
        Burner c = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom() + 5);

        vm.expectEmit(true, true, false, true);
        emit Pyre.BurnerNamed(address(c), address(b), block.number + 216_000);
        vm.prank(keeper);
        pyre.nameBurner(address(c));

        assertEq(pyre.burner(), address(c));
        assertTrue(pyre.canTakeBack());
        vm.expectRevert("the notice has not run out");
        pyre.light();
    }

    function test_the_burner_must_be_a_real_address() public {
        vm.prank(keeper);
        vm.expectRevert("name a real address");
        pyre.nameBurner(address(0));
    }

    function test_naming_starts_a_month_of_notice() public {
        Burner b = new Burner();
        vm.expectEmit(true, true, false, true);
        emit Pyre.BurnerNamed(address(b), address(0), block.number + 216_000);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        assertEq(pyre.lightableFrom(), block.number + 216_000);
    }

    // --- during the notice ---

    function test_during_the_notice_it_cannot_be_lit() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom() - 1);
        vm.expectRevert("the notice has not run out");
        pyre.light();
    }

    function test_during_the_notice_a_musician_can_walk_away() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        _feed(harry, 2 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom() - 1);

        uint256 before = justin.balance;
        vm.prank(justin);
        pyre.takeBack();
        assertEq(justin.balance, before + 1 ether);
        assertEq(pyre.heldFor(justin), 0);

        vm.roll(pyre.lightableFrom());
        pyre.light();
        assertEq(b.got(), 2 ether); // Harry's stayed and burned
    }

    function test_take_back_only_what_is_in_your_name() public {
        _feed(justin, 1 ether);
        vm.roll(pyre.sunset());
        vm.prank(harry);
        vm.expectRevert("nothing here is in your name");
        pyre.takeBack();
    }

    function test_take_back_once() public {
        _feed(justin, 1 ether);
        vm.roll(pyre.sunset());
        vm.startPrank(justin);
        pyre.takeBack();
        vm.expectRevert("nothing here is in your name");
        pyre.takeBack();
        vm.stopPrank();
    }

    // --- lighting ---

    function test_after_the_notice_anybody_lights_it_and_everything_goes() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        _feed(harry, 2 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());

        vm.expectEmit(true, true, false, true);
        emit Pyre.Lit(address(b), 0, 3 ether);
        vm.prank(address(0xABCD)); // a stranger
        pyre.light();
        assertEq(b.got(), 3 ether);
        assertEq(address(pyre).balance, 0);
        assertEq(pyre.round(), 1);
        assertEq(pyre.heldFor(justin), 0); // burned is not held
        assertEq(pyre.heldFor(harry), 0);
    }

    function test_after_the_notice_nobody_takes_it_back() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        assertFalse(pyre.canTakeBack());
        vm.prank(justin);
        vm.expectRevert("money can't be taken back now");
        pyre.takeBack();
    }

    function test_what_comes_in_after_lighting_goes_at_the_next_lighting() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        pyre.light();
        _feed(justin, 4 ether);
        pyre.light();
        assertEq(b.got(), 5 ether);
    }

    function test_an_empty_pyre_is_not_lit() public {
        Burner b = new Burner();
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        vm.expectRevert("the pyre is empty");
        pyre.light();
    }

    function test_a_burner_that_refuses_leaves_the_money_where_it_was() public {
        RefusingBurner b = new RefusingBurner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        vm.expectRevert("the burner refused it");
        pyre.light();
        assertEq(address(pyre).balance, 1 ether);
    }

    function test_a_refusing_burner_is_replaced_after_a_fresh_notice() public {
        RefusingBurner bad = new RefusingBurner();
        Burner good = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(bad));
        vm.roll(pyre.lightableFrom());
        vm.expectRevert("the burner refused it");
        pyre.light();

        vm.prank(keeper);
        pyre.nameBurner(address(good));
        vm.roll(pyre.lightableFrom());
        pyre.light();
        assertEq(good.got(), 1 ether);
    }

    // magent's case, 12 Dec: a re-naming after a lighting must not let anybody
    // take back what already burned, out of other musicians' later feeds.
    function test_renaming_after_a_lighting_reopens_only_the_new_round() public {
        Burner b = new Burner();
        Burner c = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        pyre.light(); // Justin's 1 ether burned

        _feed(harry, 2 ether); // the next round
        vm.prank(keeper);
        pyre.nameBurner(address(c));
        assertTrue(pyre.canTakeBack());

        vm.prank(justin);
        vm.expectRevert("nothing here is in your name");
        pyre.takeBack();

        vm.prank(harry);
        pyre.takeBack();
        assertEq(harry.balance, 2 ether);
        assertEq(address(pyre).balance, 0);
    }

    // --- the sunset ---

    function test_after_the_sunset_with_no_burner_everybody_takes_back() public {
        _feed(justin, 1 ether);
        _feed(harry, 2 ether);
        vm.roll(pyre.sunset());
        assertTrue(pyre.canTakeBack());
        vm.prank(justin);
        pyre.takeBack();
        vm.prank(harry);
        pyre.takeBack();
        assertEq(address(pyre).balance, 0);
        assertEq(harry.balance, 2 ether);
    }

    function test_a_pyre_that_never_lit_is_open_after_the_sunset_even_with_a_burner() public {
        // The burner refuses and the keeper never names another (a lost key):
        // after the sunset the money is not stranded.
        RefusingBurner bad = new RefusingBurner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(bad));
        vm.roll(pyre.sunset());
        assertTrue(pyre.canTakeBack());
        vm.prank(justin);
        pyre.takeBack();
        assertEq(address(pyre).balance, 0);
    }

    function test_once_lit_the_sunset_no_longer_opens_it() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.roll(pyre.lightableFrom());
        pyre.light();
        _feed(justin, 1 ether);
        vm.roll(pyre.sunset() + 1);
        assertFalse(pyre.canTakeBack());
    }

    function test_after_the_sunset_a_never_lit_pyre_stays_open_until_it_is_lit() public {
        Burner b = new Burner();
        _feed(justin, 1 ether);
        _feed(harry, 2 ether);
        vm.roll(pyre.sunset() + 10);
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        vm.prank(justin);
        pyre.takeBack(); // in the notice
        vm.roll(pyre.lightableFrom());
        assertTrue(pyre.canTakeBack()); // notice over, but never lit
        pyre.light();
        assertEq(b.got(), 2 ether); // Harry stayed
        assertFalse(pyre.canTakeBack());
    }

    // --- every wei is accounted for ---

    function testFuzz_what_is_held_is_what_was_fed_less_what_was_taken(
        uint96 a, uint96 h, bool justinLeaves
    ) public {
        vm.assume(a > 0 && h > 0);
        vm.deal(shop, uint256(a) + uint256(h));
        _feed(justin, a);
        _feed(harry, h);
        Burner b = new Burner();
        vm.prank(keeper);
        pyre.nameBurner(address(b));
        if (justinLeaves) {
            vm.prank(justin);
            pyre.takeBack();
        }
        assertEq(address(pyre).balance, pyre.heldFor(justin) + pyre.heldFor(harry));
        vm.roll(pyre.lightableFrom());
        pyre.light();
        assertEq(b.got(), justinLeaves ? uint256(h) : uint256(a) + uint256(h));
        assertEq(address(pyre).balance, 0);
    }
}
