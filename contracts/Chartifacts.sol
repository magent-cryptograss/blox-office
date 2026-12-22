// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

// CHARTIFACTS and PARTIFACTS
//
// A chartifact is one picker's whole chart for one recording: what Harry Clark
// played on "August". There is one of each, ever.
//
// A partifact is one part of a chart: Harry's third A on "August". Any number
// of people can have one.
//
// This contract is put up twice, once for each. The only difference is COPIES:
// 1 for chartifacts, and 0, meaning no limit, for partifacts.
//
//   1. The band lists a chart: its price, and who gets what part of the money.
//   2. Anybody buys one, for themselves or for somebody else.
//   3. The money is split on the spot. A picker with no wallet yet loses
//      nothing: their part waits under their name until they have one.
//   4. It's yours. Keep it, sell it, give it away, or bind it to yourself for
//      good.

// To put it up, compile with the optimizer on (--optimize --optimizer-runs 200):
// without it the contract is over the size Ethereum allows.

contract Chartifacts is ERC721 {
    // How many of each chart there can ever be. 0 means no limit.
    uint256 public immutable copies;

    // The recording artist, or whoever acts for them.
    address public band;

    struct Chart {
        string song;    // "August"
        string cut;     // which recording: its Release id on PickiPedia
        string picker;  // "Harry Clark", as their page on PickiPedia is titled
        string part;    // empty for the whole chart, or "third A part"
        uint256 price;  // in wei
        uint256 sold;
        string[] names;      // who is paid from each sale, besides the band
        uint256[] percents;  // and what percent of the price each of them gets
        address pyre;        // the label's pyre, or nobody
        uint256 slider;      // the percent of the price that goes on it
    }
    Chart[] private charts;
    mapping(bytes32 => bool) private alreadyListed;

    // Which chart each token is a copy of.
    mapping(uint256 => uint256) public chartOf;
    uint256 public totalSold;

    // Money waiting for people with a wallet on file, and for people without.
    mapping(string => address) public walletOf;
    mapping(address => uint256) public owed;
    mapping(string => uint256) public waitingFor;

    // Tokens that belong to a code on a receipt, until somebody claims them.
    mapping(uint256 => bool) public onReceipt;

    // Tokens that never change hands again.
    mapping(uint256 => bool) private bound;

    event Listed(uint256 indexed chart, string song, string cut, string picker, string part, uint256 price);
    event PriceSet(uint256 indexed chart, uint256 price);
    event LabelSet(uint256 indexed chart, address indexed pyre, uint256 slider);
    event WalletSet(string name, address indexed was, address indexed wallet);
    event Sold(uint256 indexed chart, uint256 indexed token, address indexed to, uint256 price);
    event Locked(uint256 tokenId); // the name ERC-5192 gives a binding

    modifier onlyBand() {
        require(msg.sender == band, "only the band can do this");
        _;
    }

    modifier listed(uint256 chart) {
        require(chart < charts.length, "no chart by that number");
        _;
    }

    constructor(string memory name, string memory symbol, uint256 _copies, address _band) ERC721(name, symbol) {
        require(_band != address(0), "the band needs an address");
        copies = _copies;
        band = _band;
    }

    // ---------------------------------------------------------------
    // The band lists a chart
    // ---------------------------------------------------------------

    // Whatever percent is not given to somebody here is the band's.
    function list(
        string memory song,
        string memory cut,
        string memory picker,
        string memory part,
        uint256 price,
        string[] memory names,
        uint256[] memory percents
    ) external onlyBand returns (uint256 chart) {
        bytes32 key = keccak256(abi.encode(cut, picker, part));
        require(!alreadyListed[key], "this chart is already listed");
        alreadyListed[key] = true;
        require(price > 0, "it needs a price");
        require(names.length == percents.length, "a percent for each name");

        chart = charts.length;
        Chart storage c = charts.push();
        c.song = song;
        c.cut = cut;
        c.picker = picker;
        c.part = part;
        c.price = price;
        c.names = names;
        c.percents = percents;
        require(_given(c) <= 100, "that is more than all of it");
        emit Listed(chart, song, cut, picker, part, price);
    }

    function setPrice(uint256 chart, uint256 price) external onlyBand listed(chart) {
        require(price > 0, "it needs a price");
        charts[chart].price = price;
        emit PriceSet(chart, price);
    }

    // Which label's pyre this chart feeds, and how much of each sale goes on
    // it. The slider comes out of the band's part, never out of a picker's.
    function setLabel(uint256 chart, address pyre, uint256 slider) external onlyBand listed(chart) {
        require((pyre == address(0)) == (slider == 0), "a pyre and a slider, or neither");
        charts[chart].pyre = pyre;
        charts[chart].slider = slider;
        require(_given(charts[chart]) <= 100, "that is more than all of it");
        emit LabelSet(chart, pyre, slider);
    }

    // The band says which wallet is whose. What was waiting under the name is
    // theirs from now on. A change never touches what the old wallet earned.
    function setWallet(string calldata name, address wallet) external onlyBand {
        require(wallet != address(0), "name a real wallet");
        emit WalletSet(name, walletOf[name], wallet);
        walletOf[name] = wallet;
        owed[wallet] += waitingFor[name];
        waitingFor[name] = 0;
    }

    function handOver(address newBand) external onlyBand {
        require(newBand != address(0), "the band needs an address");
        band = newBand;
    }

    // ---------------------------------------------------------------
    // Buying
    // ---------------------------------------------------------------

    // Send exactly the price. It can be for anybody: the band buys this way
    // for a person who paid in dollars, and the pickers are paid just the same.
    function buy(uint256 chart, address to) external payable returns (uint256 token) {
        return _sell(chart, to);
    }

    // For somebody with no wallet yet. Their receipt has a code on it, and a
    // browser can turn that code into a key. The token belongs to that key's
    // address until they claim it.
    function buyForReceipt(uint256 chart, address receipt) external payable returns (uint256 token) {
        token = _sell(chart, receipt);
        onReceipt[token] = true;
    }

    // The receipt's key signs where the token goes. Anybody can send this in
    // and pay the gas, and nobody can change where it goes.
    function claim(uint256 token, address to, bytes calldata signature) external {
        require(onReceipt[token], "this one is not on a receipt");
        bytes32 said = keccak256(abi.encode(address(this), block.chainid, token, to));
        address signer = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(said), signature);
        require(signer == ownerOf(token), "that is not this receipt's code");
        _transfer(signer, to, token);
    }

    function _sell(uint256 chart, address to) private listed(chart) returns (uint256 token) {
        Chart storage c = charts[chart];
        require(copies == 0 || c.sold < copies, "sold out");
        require(msg.value == c.price, "send exactly the price");
        c.sold += 1;
        token = ++totalSold;
        chartOf[token] = chart;

        uint256 left = msg.value;
        for (uint256 i = 0; i < c.names.length; i++) {
            uint256 cutOfIt = (msg.value * c.percents[i]) / 100;
            left -= cutOfIt;
            address wallet = walletOf[c.names[i]];
            if (wallet == address(0)) waitingFor[c.names[i]] += cutOfIt;
            else owed[wallet] += cutOfIt;
        }
        uint256 slice = (msg.value * c.slider) / 100;
        owed[band] += left - slice;

        _mint(to, token);
        emit Sold(chart, token, to, msg.value);

        if (slice > 0) {
            (bool fed, ) = c.pyre.call{value: slice}("");
            require(fed, "the pyre refused it");
        }
    }

    // Pickers and the band take what sales have earned them.
    function collect() external {
        uint256 amount = owed[msg.sender];
        require(amount > 0, "nothing is owed to you");
        owed[msg.sender] = 0;
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "the payment did not go through");
    }

    // ---------------------------------------------------------------
    // Binding
    // ---------------------------------------------------------------

    // Yours for good: a bound token never changes hands again. No undoing it.
    function bind(uint256 token) external {
        require(msg.sender == ownerOf(token), "it is not yours to bind");
        require(!bound[token], "it is already bound");
        bound[token] = true;
        emit Locked(token);
    }

    function locked(uint256 token) external view returns (bool) {
        _requireOwned(token);
        return bound[token];
    }

    // Every change of hands goes through here.
    function _update(address to, uint256 token, address auth) internal override returns (address) {
        require(!bound[token], "it is bound to its holder");
        onReceipt[token] = false;
        return super._update(to, token, auth);
    }

    // ---------------------------------------------------------------
    // Looking things up
    // ---------------------------------------------------------------

    function count() external view returns (uint256) {
        return charts.length;
    }

    function chartAt(uint256 chart) external view listed(chart) returns (Chart memory) {
        return charts[chart];
    }

    // Where wallets look up a token's picture and words.
    string public baseUri;

    function setBaseUri(string calldata uri) external onlyBand {
        baseUri = uri;
    }

    function _baseURI() internal view override returns (string memory) {
        return baseUri;
    }

    function supportsInterface(bytes4 id) public view override returns (bool) {
        return id == 0xb45a3c0e || super.supportsInterface(id); // ERC-5192, binding
    }

    function _given(Chart storage c) private view returns (uint256 percent) {
        percent = c.slider;
        for (uint256 i = 0; i < c.percents.length; i++) percent += c.percents[i];
    }
}
