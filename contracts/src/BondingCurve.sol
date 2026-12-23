// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Governed} from "./governance/Governed.sol";
import {IPoolFactory} from "./interfaces/IPoolFactory.sol";
import {WrappedRune} from "./WrappedRune.sol";

/// @title BondingCurve
/// @notice Constant-product curve with virtual reserves, after RuneCurve. It starts with the whole Rune supply and no
/// WETH. Every trade checks that the Rune is still backed. Rounding always favours the curve, so it can pay every seller.
contract BondingCurve is Governed, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 private constant BPS = 10_000;

    struct Configuration {
        address timelock;
        address guardian;
        WrappedRune rune;
        IERC20 weth;
        address feeRecipient;
        uint128 inventory;
        uint128 virtualWeth;
        uint128 virtualRune;
        uint16 feeBps;
    }

    struct Quote {
        uint256 output;
        uint256 fee;
        /// WETH that enters or leaves the reserve, without the fee.
        uint256 reserveChange;
    }

    IPoolFactory public factory;
    WrappedRune public rune;
    IERC20 public weth;
    address public feeRecipient;
    uint256 public inventory;
    uint256 public virtualWeth;
    uint256 public virtualRune;
    uint16 public feeBps;

    /// Reserves by accounting. Tokens sent here directly are not part of them.
    uint256 public reserveWeth;
    uint256 public reserveRune;

    event FeeRecipientSet(address indexed recipient);
    event Trade(
        address indexed trader,
        address indexed recipient,
        bool indexed isBuy,
        uint256 runeAmount,
        uint256 wethAmount,
        uint256 fee,
        uint256 reserveWeth,
        uint256 reserveRune
    );

    error InvalidAmount();
    error InventoryExceeded(uint256 available);
    error ReserveLimitReached(uint256 maximum);
    error SlippageExceeded(uint256 output);
    error DeadlinePassed();
    error BackingUnavailable();
    error InvalidRecipient();

    /// @dev The factory validates the values and transfers the inventory in the same transaction.
    function initialize(Configuration calldata config) external initializer {
        __Governed_init(config.timelock, config.guardian);
        factory = IPoolFactory(msg.sender);
        rune = config.rune;
        weth = config.weth;
        inventory = config.inventory;
        virtualWeth = config.virtualWeth;
        virtualRune = config.virtualRune;
        feeBps = config.feeBps;
        reserveRune = config.inventory;
        _setFeeRecipient(config.feeRecipient);
    }

    function setFeeRecipient(address recipient) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setFeeRecipient(recipient);
    }

    // Quotes

    /// @param wethAmount What the buyer pays, fee included.
    function quoteBuy(uint256 wethAmount) public view returns (Quote memory quote) {
        quote.fee = Math.mulDiv(wethAmount, feeBps, BPS, Math.Rounding.Ceil);
        quote.reserveChange = wethAmount - quote.fee;
        uint256 maximum = factory.maximumCurveWeth();
        if (reserveWeth + quote.reserveChange > maximum) revert ReserveLimitReached(maximum);
        quote.output = Math.mulDiv(
            virtualRune + reserveRune, quote.reserveChange, virtualWeth + reserveWeth + quote.reserveChange
        );
        if (quote.output == 0) revert InvalidAmount();
        // Reverts instead of capping, so nobody pays full price for less.
        if (quote.output > reserveRune) revert InventoryExceeded(reserveRune);
    }

    /// @return quote The output is what the seller receives, after the fee.
    function quoteSell(uint256 runeAmount) public view returns (Quote memory quote) {
        if (runeAmount == 0 || runeAmount > inventory - reserveRune) revert InvalidAmount();
        quote.reserveChange =
            Math.mulDiv(virtualWeth + reserveWeth, runeAmount, virtualRune + reserveRune + runeAmount);
        if (quote.reserveChange > reserveWeth) revert InvalidAmount();
        quote.fee = Math.mulDiv(quote.reserveChange, feeBps, BPS, Math.Rounding.Ceil);
        quote.output = quote.reserveChange - quote.fee;
        if (quote.output == 0) revert InvalidAmount();
    }

    /// @notice WETH per whole Rune before fees and price impact, in wei.
    function spotPrice() external view returns (uint256) {
        return Math.mulDiv(virtualWeth + reserveWeth, 10 ** rune.decimals(), virtualRune + reserveRune);
    }

    // Trades

    function buy(uint256 wethAmount, uint256 minimumOutput, address recipient, uint256 deadline)
        external
        nonReentrant
        whenNotPaused
        returns (uint256)
    {
        _checkTrade(recipient, deadline);
        Quote memory quote = quoteBuy(wethAmount);
        if (quote.output < minimumOutput) revert SlippageExceeded(quote.output);

        reserveWeth += quote.reserveChange;
        reserveRune -= quote.output;
        emit Trade(msg.sender, recipient, true, quote.output, wethAmount, quote.fee, reserveWeth, reserveRune);
        weth.safeTransferFrom(msg.sender, address(this), wethAmount);
        if (quote.fee != 0) weth.safeTransfer(feeRecipient, quote.fee);
        IERC20(rune).safeTransfer(recipient, quote.output);
        return quote.output;
    }

    function sell(uint256 runeAmount, uint256 minimumOutput, address recipient, uint256 deadline)
        external
        nonReentrant
        whenNotPaused
        returns (uint256)
    {
        _checkTrade(recipient, deadline);
        Quote memory quote = quoteSell(runeAmount);
        if (quote.output < minimumOutput) revert SlippageExceeded(quote.output);

        reserveWeth -= quote.reserveChange;
        reserveRune += runeAmount;
        emit Trade(msg.sender, recipient, false, runeAmount, quote.output, quote.fee, reserveWeth, reserveRune);
        IERC20(rune).safeTransferFrom(msg.sender, address(this), runeAmount);
        if (quote.fee != 0) weth.safeTransfer(feeRecipient, quote.fee);
        weth.safeTransfer(recipient, quote.output);
        return quote.output;
    }

    // Internal

    function _checkTrade(address recipient, uint256 deadline) private view {
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        if (block.timestamp > deadline) revert DeadlinePassed();
        if (!rune.isBacked()) revert BackingUnavailable();
    }

    function _setFeeRecipient(address recipient) private {
        // A fee sent to the curve itself would be stuck outside the reserves.
        if (recipient == address(0) || recipient == address(this)) revert ZeroAddress();
        feeRecipient = recipient;
        emit FeeRecipientSet(recipient);
    }
}
