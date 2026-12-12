// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// PYRE
//
// A pyre holds the part of each merch sale that a musician chose to send to
// a label (or to any token they like), until that money can be used to buy
// the label's token and burn it.
//
// How it works, start to finish:
//
//   1. A musician, selling merch, sends a part of each sale here, in the name
//      of whoever's sales it came from. The pyre remembers how much came in
//      each name.
//   2. The money waits. Nobody can take it: not the label, not the band.
//   3. When there is a way to burn (a market for the token), the label names
//      the one contract that will do the buying and burning: the BURNER.
//      It can be named only once.
//   4. Then a month's notice runs (NOTICE blocks). During it, anybody whose
//      sales fed the pyre can take their money back, if they don't like the
//      burner.
//   5. After the notice, anybody can light the pyre: everything in it goes to
//      the burner.
//   6. If no burner has been named by SUNSET, everybody can take their money
//      back, and still can until a burner's notice runs out.
//
// So the label decides where the money goes, but only in the open, once, and
// with time for the musicians to walk away.

contract Pyre {
    // About 30 days of Ethereum blocks (12 seconds each).
    uint256 public constant NOTICE = 216_000;

    // Who this pyre is for, in words: "Grass", say.
    string public label;

    // The only address that can name the burner.
    address public immutable keeper;

    // From this block on, money can be taken back if no burner is named.
    uint256 public immutable sunset;

    // The contract that buys and burns; nobody until the keeper names it.
    address public burner;

    // The block from which the pyre can be lit.
    uint256 public lightableFrom;

    // How much has come in each name, less what was taken back.
    mapping(address => uint256) public fedBy;

    event Fed(address indexed inNameOf, address indexed from, uint256 amount);
    event BurnerNamed(address indexed burner, uint256 lightableFrom);
    event Lit(address indexed burner, uint256 amount);
    event TakenBack(address indexed who, uint256 amount);

    constructor(string memory _label, address _keeper, uint256 _sunset) {
        require(_keeper != address(0), "a pyre needs a keeper");
        require(_sunset > block.number, "the sunset has to be in the future");
        label = _label;
        keeper = _keeper;
        sunset = _sunset;
    }

    // ---------------------------------------------------------------
    // Money in
    // ---------------------------------------------------------------

    // Put money on the pyre in someone's name: the musician whose sale it
    // came from. Only they can ever take it back.
    function feed(address inNameOf) external payable {
        require(msg.value > 0, "send something");
        require(inNameOf != address(0), "say whose sale this came from");
        fedBy[inNameOf] += msg.value;
        emit Fed(inNameOf, msg.sender, msg.value);
    }

    // There is no receive(): money sent with no name is refused, so every
    // wei here belongs to somebody's sales.

    // ---------------------------------------------------------------
    // Money out, to the burner
    // ---------------------------------------------------------------

    function nameBurner(address _burner) external {
        require(msg.sender == keeper, "only the keeper names the burner");
        require(burner == address(0), "the burner is already named");
        require(_burner != address(0), "name a real address");
        burner = _burner;
        lightableFrom = block.number + NOTICE;
        emit BurnerNamed(_burner, lightableFrom);
    }

    // Anybody can light it, once the notice has run. Everything goes.
    function light() external {
        require(burner != address(0), "no burner has been named");
        require(block.number >= lightableFrom, "the notice has not run out");
        uint256 amount = address(this).balance;
        require(amount > 0, "the pyre is empty");
        emit Lit(burner, amount);
        (bool ok, ) = burner.call{value: amount}("");
        require(ok, "the burner refused it");
    }

    // ---------------------------------------------------------------
    // Money out, back to the musician
    // ---------------------------------------------------------------

    // True while money can be taken back: during a burner's notice, or after
    // the sunset until a burner's notice has run out.
    function canTakeBack() public view returns (bool) {
        if (burner != address(0)) {
            return block.number < lightableFrom;
        }
        return block.number >= sunset;
    }

    function takeBack() external {
        require(canTakeBack(), "money can't be taken back now");
        uint256 amount = fedBy[msg.sender];
        require(amount > 0, "nothing here is in your name");
        fedBy[msg.sender] = 0;
        emit TakenBack(msg.sender, amount);
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "sending it back failed");
    }
}
