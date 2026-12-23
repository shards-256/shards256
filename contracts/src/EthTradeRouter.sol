// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {BondingCurve} from "./BondingCurve.sol";
import {IPoolFactory} from "./interfaces/IPoolFactory.sol";
import {IWETH} from "./interfaces/IWETH.sol";

/// @title EthTradeRouter
/// @notice Lets users trade on a curve with ETH, while the curve itself uses WETH. It holds nothing between calls and
/// has no owner.
contract EthTradeRouter {
    using SafeERC20 for IERC20;

    IPoolFactory public immutable factory;
    IWETH public immutable weth;

    error UnknownCurve(address curve);
    error OnlyWeth();
    error ZeroAddress();

    constructor(IPoolFactory factory_, IWETH weth_) {
        if (address(factory_) == address(0) || address(weth_) == address(0)) revert ZeroAddress();
        factory = factory_;
        weth = weth_;
    }

    receive() external payable {
        if (msg.sender != address(weth)) revert OnlyWeth();
    }

    function buy(BondingCurve curve, uint256 minimumOutput, uint256 deadline) external payable returns (uint256) {
        _requireCurve(curve);
        weth.deposit{value: msg.value}();
        IERC20(weth).forceApprove(address(curve), msg.value);
        return curve.buy(msg.value, minimumOutput, msg.sender, deadline);
    }

    /// @notice Needs an approval of the Rune for this router.
    function sell(BondingCurve curve, uint256 runeAmount, uint256 minimumOutput, uint256 deadline)
        external
        returns (uint256 output)
    {
        _requireCurve(curve);
        IERC20 rune = IERC20(curve.rune());
        rune.safeTransferFrom(msg.sender, address(this), runeAmount);
        rune.forceApprove(address(curve), runeAmount);
        output = curve.sell(runeAmount, minimumOutput, address(this), deadline);
        weth.withdraw(output);
        Address.sendValue(payable(msg.sender), output);
    }

    function _requireCurve(BondingCurve curve) private view {
        if (!factory.isCurve(address(curve))) revert UnknownCurve(address(curve));
    }
}
