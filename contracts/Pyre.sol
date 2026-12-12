// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// PYRE
//
// A pyre takes a slice of merch sales and turns it into a burn of one token.
//
//   1. Money comes in from sales. It never goes out any other way.
//   2. When the label decides the time is right, it lights the pyre: in one
//      transaction, all the money buys the token on the open market, and the
//      tokens go straight to the ashes, an address nobody can spend from.
//   3. If fewer tokens come back than the label said it would accept, the
//      whole thing is undone and the money stays put.
//
// The token and the market are fixed when the pyre is made. A label that
// changes its token makes a new pyre.

interface IUniswapV2Router {
    function WETH() external view returns (address);
    function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts);
}

interface IERC20 {
    function balanceOf(address who) external view returns (uint256);
}

contract Pyre {
    address public constant ASHES = 0x000000000000000000000000000000000000dEaD;

    IERC20 public immutable token;
    IUniswapV2Router public immutable market;
    address public immutable label;

    event Fed(address indexed from, uint256 amount);
    event Burned(uint256 spent, uint256 tokensBurned);

    constructor(address _token, address _market, address _label) {
        require(_token != address(0) && _market != address(0) && _label != address(0), "name all three");
        token = IERC20(_token);
        market = IUniswapV2Router(_market);
        label = _label;
    }

    receive() external payable {
        emit Fed(msg.sender, msg.value);
    }

    // The label lights it, saying the fewest tokens it will accept for
    // everything on the pyre. That floor is what stops a trader from moving
    // the price just before the buy.
    function burn(uint256 atLeast) external {
        require(msg.sender == label, "only the label lights the pyre");
        require(atLeast > 0, "say the fewest tokens you'll take");
        uint256 spend = address(this).balance;
        require(spend > 0, "the pyre is empty");

        address[] memory path = new address[](2);
        path[0] = market.WETH();
        path[1] = address(token);

        uint256 before = token.balanceOf(ASHES);
        market.swapExactETHForTokens{value: spend}(atLeast, path, ASHES, block.timestamp);
        uint256 burned = token.balanceOf(ASHES) - before;
        require(burned >= atLeast, "the tokens did not reach the ashes");

        emit Burned(spend, burned);
    }
}
