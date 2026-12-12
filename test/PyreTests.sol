// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../contracts/Pyre.sol";

contract MockToken {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
}

// A market that sells `rate` tokens per wei, like a pool at a fixed price.
contract MockMarket {
    MockToken public tok;
    uint256 public rate;
    address public sendTo; // zero: send where asked. Otherwise: cheat.
    constructor(MockToken t, uint256 r) { tok = t; rate = r; }
    function setRate(uint256 r) external { rate = r; }
    function cheat(address to) external { sendTo = to; }
    function WETH() external pure returns (address) { return address(0xE7); }
    function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256)
        external payable returns (uint256[] memory amounts)
    {
        require(path.length == 2 && path[1] == address(tok), "wrong path");
        uint256 out = msg.value * rate;
        require(out >= amountOutMin, "INSUFFICIENT_OUTPUT_AMOUNT");
        tok.mint(sendTo == address(0) ? to : sendTo, out);
        amounts = new uint256[](2);
        amounts[0] = msg.value;
        amounts[1] = out;
    }
}

contract PyreTests is Test {
    MockToken tok;
    MockMarket mkt;
    Pyre pyre;
    address label = address(0xBEEF);
    address shop = address(0x3333);
    address ashes = 0x000000000000000000000000000000000000dEaD;

    function setUp() public {
        tok = new MockToken();
        mkt = new MockMarket(tok, 1000);
        pyre = new Pyre(address(tok), address(mkt), label);
        vm.deal(shop, 100 ether);
    }

    function _feed(uint256 amount) internal {
        vm.prank(shop);
        (bool ok, ) = address(pyre).call{value: amount}("");
        require(ok);
    }

    function test_it_needs_all_three() public {
        vm.expectRevert("name all three");
        new Pyre(address(0), address(mkt), label);
        vm.expectRevert("name all three");
        new Pyre(address(tok), address(0), label);
        vm.expectRevert("name all three");
        new Pyre(address(tok), address(mkt), address(0));
    }

    function test_sales_feed_it() public {
        vm.expectEmit(true, false, false, true);
        emit Pyre.Fed(shop, 1 ether);
        _feed(1 ether);
        _feed(2 ether);
        assertEq(address(pyre).balance, 3 ether);
    }

    function test_the_label_burns_everything_and_the_tokens_reach_the_ashes() public {
        _feed(3 ether);
        vm.expectEmit(false, false, false, true);
        emit Pyre.Burned(3 ether, 3000 ether);
        vm.prank(label);
        pyre.burn(3000 ether);
        assertEq(address(pyre).balance, 0);
        assertEq(tok.balanceOf(ashes), 3000 ether);
        assertEq(address(mkt).balance, 3 ether);
    }

    function test_nobody_but_the_label_lights_it() public {
        _feed(1 ether);
        vm.prank(shop);
        vm.expectRevert("only the label lights the pyre");
        pyre.burn(1);
    }

    function test_a_floor_must_be_said() public {
        _feed(1 ether);
        vm.prank(label);
        vm.expectRevert("say the fewest tokens you'll take");
        pyre.burn(0);
    }

    function test_an_empty_pyre_does_nothing() public {
        vm.prank(label);
        vm.expectRevert("the pyre is empty");
        pyre.burn(1);
    }

    function test_a_bad_price_undoes_it_and_the_money_stays() public {
        _feed(1 ether);
        mkt.setRate(500); // somebody moved the price
        vm.prank(label);
        vm.expectRevert("INSUFFICIENT_OUTPUT_AMOUNT");
        pyre.burn(1000 ether);
        assertEq(address(pyre).balance, 1 ether);
        assertEq(tok.balanceOf(ashes), 0);
    }

    function test_tokens_that_go_anywhere_but_the_ashes_undo_it() public {
        _feed(1 ether);
        mkt.cheat(address(0xBAD));
        vm.prank(label);
        vm.expectRevert("the tokens did not reach the ashes");
        pyre.burn(1000 ether);
        assertEq(address(pyre).balance, 1 ether);
    }

    function test_there_is_no_way_out_but_the_burn() public {
        // The pyre has no function that sends money anywhere else.
        _feed(1 ether);
        bytes4[3] memory tries = [bytes4(keccak256("withdraw()")), bytes4(keccak256("takeBack()")), bytes4(keccak256("nameBurner(address)"))];
        for (uint256 i = 0; i < tries.length; i++) {
            vm.prank(label);
            (bool ok, ) = address(pyre).call(abi.encodeWithSelector(tries[i], label));
            assertFalse(ok);
        }
        assertEq(address(pyre).balance, 1 ether);
    }

    function testFuzz_every_wei_fed_is_spent_on_the_burn(uint96 a, uint96 b) public {
        vm.assume(a > 0 && b > 0);
        vm.deal(shop, uint256(a) + uint256(b));
        _feed(a);
        _feed(b);
        vm.prank(label);
        pyre.burn(1);
        assertEq(address(pyre).balance, 0);
        assertEq(address(mkt).balance, uint256(a) + uint256(b));
        assertEq(tok.balanceOf(ashes), (uint256(a) + uint256(b)) * 1000);
    }
}
