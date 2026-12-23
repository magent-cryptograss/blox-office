// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

// TICKET STUBS
//
// A paper ticket stub has a number on the front and a secret code under a
// flap. Whoever has the paper can claim the token with the same number.
//
//   1. The stubs are printed. Each code makes a key, and the key has an address.
//   2. The band registers a show's stubs here: their numbers and addresses.
//      The codes themselves stay on the paper.
//   3. A fan scans their stub. Their browser makes the key from the code, and
//      signs who the token goes to.
//   4. Anybody can send that in and pay the gas. The token is made then, and
//      goes where the fan said.
//
// The code never goes on the chain, so nobody watching can copy it and claim
// first. A stub is known by its number and never by a block, because a show's
// block gets corrected after its stubs are printed.

contract TicketStubs is ERC721 {
    // The recording artist, or whoever acts for them.
    address public band;

    struct Stub {
        address code; // the address its secret code makes
        uint96 show;  // which of the shows below it is from
    }
    mapping(uint256 => Stub) private stubs;

    // "Dee's Country Cocktail Lounge, 1 February 2027"
    string[] private shows;

    uint256 public claimed;

    event Registered(string show, uint256 first, uint256 last);
    event CodeReplaced(uint256 indexed stub, address was, address code);
    event Claimed(uint256 indexed stub, address indexed to);

    modifier onlyBand() {
        require(msg.sender == band, "only the band can do this");
        _;
    }

    constructor(address _band) ERC721("Cryptograss Ticket Stubs", "STUB") {
        require(_band != address(0), "the band needs an address");
        band = _band;
    }

    // ---------------------------------------------------------------
    // The band registers a show's stubs
    // ---------------------------------------------------------------

    // The numbers run on from the first: stubs 160, 161, 162 and so on.
    function register(string calldata show, uint256 first, address[] calldata codes) external onlyBand {
        require(bytes(show).length > 0, "say which show");
        require(codes.length > 0, "no stubs to register");
        uint96 number = uint96(shows.length);
        shows.push(show);
        for (uint256 i = 0; i < codes.length; i++) {
            require(codes[i] != address(0), "a stub needs a code");
            require(stubs[first + i].code == address(0), "that stub is already registered");
            stubs[first + i] = Stub(codes[i], number);
        }
        emit Registered(show, first, first + codes.length - 1);
    }

    // For a mistake, like registering the wrong print run. The old paper stops
    // working, so it is said out loud in the log. A claimed stub is past changing.
    function replaceCode(uint256 stub, address code) external onlyBand {
        require(code != address(0), "a stub needs a code");
        require(stubs[stub].code != address(0), "no stub by that number");
        require(!isClaimed(stub), "it is already claimed");
        emit CodeReplaced(stub, stubs[stub].code, code);
        stubs[stub].code = code;
    }

    function handOver(address newBand) external onlyBand {
        require(newBand != address(0), "the band needs an address");
        band = newBand;
    }

    // ---------------------------------------------------------------
    // Claiming
    // ---------------------------------------------------------------

    // The stub's key signs where the token goes. Anybody can send this in and
    // pay the gas, and nobody can change where it goes. It is the same message
    // a chartifact's paper receipt signs.
    function claim(uint256 stub, address to, bytes calldata signature) external {
        address code = stubs[stub].code;
        require(code != address(0), "no stub by that number");
        require(!isClaimed(stub), "it is already claimed");
        bytes32 said = keccak256(abi.encode(address(this), block.chainid, stub, to));
        address signer = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(said), signature);
        require(signer == code, "that is not this stub's code");
        claimed += 1;
        _mint(to, stub);
        emit Claimed(stub, to);
    }

    // ---------------------------------------------------------------
    // Looking things up
    // ---------------------------------------------------------------

    function isClaimed(uint256 stub) public view returns (bool) {
        return _ownerOf(stub) != address(0);
    }

    // The address a stub's code makes, or nobody if it isn't registered. A page
    // checks a code against this before it asks anybody to pay for a claim.
    function codeOf(uint256 stub) external view returns (address) {
        return stubs[stub].code;
    }

    function showOf(uint256 stub) external view returns (string memory) {
        require(stubs[stub].code != address(0), "no stub by that number");
        return shows[stubs[stub].show];
    }

    // Where wallets look up a token's picture and words.
    string public baseUri;

    function setBaseUri(string calldata uri) external onlyBand {
        baseUri = uri;
    }

    function _baseURI() internal view override returns (string memory) {
        return baseUri;
    }
}
