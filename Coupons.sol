// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract CouponsTest is Ownable, EIP712 {
    using SafeERC20 for IERC20;

    bytes32 private constant CLAIM_TYPEHASH = keccak256("Claim(address claimer)");

    IERC20 public immutable token;
    mapping(address => uint256) public coupons; // coupon address => amount

    constructor(IERC20 _token) Ownable(msg.sender) EIP712("Coupons", "1") {
        token = _token;
    }

    function register(address coupon, uint256 amount) external onlyOwner {
        require(coupons[coupon] == 0, "exists");
        coupons[coupon] = amount;
    }

    function claim(bytes calldata signature) external {
        bytes32 hash = _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, msg.sender)));
        address coupon = ECDSA.recover(hash, signature);
        uint256 amount = coupons[coupon];
        require(amount > 0, "invalid or used");

        delete coupons[coupon];
        token.safeTransfer(msg.sender, amount);
    }

    function withdraw(uint256 amount) external onlyOwner {
        token.safeTransfer(owner(), amount);
    }
}
