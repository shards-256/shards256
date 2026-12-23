// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Governed} from "./governance/Governed.sol";
import {WrappedRune} from "./WrappedRune.sol";

/// @title BitcoinBridgeGateway
/// @notice Moves Runes between Robinhood Chain and Bitcoin, after RuneCurve. This is a custodial bridge: the attestor
/// confirms deposits, and custody signers release withdrawals on Bitcoin after the delay.
contract BitcoinBridgeGateway is Governed, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant ATTESTOR_ROLE = keccak256("ATTESTOR_ROLE");
    bytes32 public constant REGISTRAR_ROLE = keccak256("REGISTRAR_ROLE");
    uint256 private constant WINDOW = 1 days;

    struct Limits {
        uint128 perWithdrawal;
        uint128 perDay;
    }

    struct Usage {
        uint64 windowStartedAt;
        uint128 used;
    }

    uint32 public withdrawalDelay;
    uint256 public withdrawalCount;
    mapping(address rune => Limits) public limits;
    mapping(address rune => Usage) public usage;
    mapping(bytes32 depositId => bool) public consumedDeposits;

    event WithdrawalDelaySet(uint32 withdrawalDelay);
    event RuneRegistered(address indexed rune);
    event LimitsSet(address indexed rune, uint128 perWithdrawal, uint128 perDay);
    event DepositMinted(
        bytes32 indexed depositId,
        address indexed rune,
        address indexed recipient,
        bytes32 bitcoinTxid,
        uint32 vout,
        uint128 amount
    );
    event WithdrawalRequested(
        uint256 indexed withdrawalId,
        address indexed rune,
        address indexed sender,
        uint128 amount,
        bytes bitcoinScript,
        uint64 releaseAfter
    );

    error InvalidParameters();
    error AlreadyRegistered(address rune);
    error UnknownRune(address rune);
    error InvalidDeposit();
    error DepositAlreadyUsed(bytes32 depositId);
    error InvalidAmount();
    error InvalidBitcoinScript();
    error LimitExceeded(uint256 available);

    /// @param registrar The pool factory, which registers each Rune when its pool opens.
    function initialize(
        address timelock,
        address guardian,
        address attestor,
        address registrar,
        uint32 withdrawalDelay_
    ) external initializer {
        if (attestor == address(0) || registrar == address(0)) revert ZeroAddress();
        __Governed_init(timelock, guardian);
        _grantRole(ATTESTOR_ROLE, attestor);
        _grantRole(REGISTRAR_ROLE, registrar);
        _setWithdrawalDelay(withdrawalDelay_);
    }

    // Governance

    function setWithdrawalDelay(uint32 withdrawalDelay_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setWithdrawalDelay(withdrawalDelay_);
    }

    function setLimits(address rune, Limits calldata limits_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _requireRegistered(rune);
        _setLimits(rune, limits_);
    }

    function registerRune(address rune, Limits calldata limits_) external onlyRole(REGISTRAR_ROLE) {
        if (limits[rune].perDay != 0) revert AlreadyRegistered(rune);
        _setLimits(rune, limits_);
        emit RuneRegistered(rune);
    }

    // Bitcoin to Robinhood Chain

    /// @notice Mints for one Bitcoin output that reached custody. The Rune contract also checks the attested reserve.
    function mintDeposit(address rune, address recipient, bytes32 bitcoinTxid, uint32 vout, uint128 amount)
        external
        onlyRole(ATTESTOR_ROLE)
        whenNotPaused
        returns (bytes32 depositId)
    {
        _requireRegistered(rune);
        if (bitcoinTxid == bytes32(0) || amount == 0) revert InvalidDeposit();
        // Keyed by Rune and output only, so one deposit cannot be minted again for another recipient.
        depositId = sha256(abi.encode(WrappedRune(rune).runeKey(), bitcoinTxid, vout));
        if (consumedDeposits[depositId]) revert DepositAlreadyUsed(depositId);
        consumedDeposits[depositId] = true;
        emit DepositMinted(depositId, rune, recipient, bitcoinTxid, vout, amount);
        WrappedRune(rune).mint(recipient, amount);
    }

    // Robinhood Chain to Bitcoin

    /// @notice Burns the units here. Custody pays them out on Bitcoin after the delay.
    /// @param bitcoinScript Output script of the receiver: P2WPKH, P2WSH or P2TR.
    function requestWithdrawal(address rune, uint128 amount, bytes calldata bitcoinScript)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 withdrawalId)
    {
        _requireRegistered(rune);
        if (amount == 0) revert InvalidAmount();
        if (!_isWitnessScript(bitcoinScript)) revert InvalidBitcoinScript();
        _useLimit(rune, amount);

        withdrawalId = ++withdrawalCount;
        emit WithdrawalRequested(
            withdrawalId, rune, msg.sender, amount, bitcoinScript, uint64(block.timestamp) + withdrawalDelay
        );
        IERC20(rune).safeTransferFrom(msg.sender, address(this), amount);
        WrappedRune(rune).burn(amount);
    }

    // Internal

    function _isWitnessScript(bytes calldata script) private pure returns (bool) {
        if (script.length == 22) return script[0] == 0x00 && script[1] == 0x14;
        if (script.length == 34) return (script[0] == 0x00 || script[0] == 0x51) && script[1] == 0x20;
        return false;
    }

    function _useLimit(address rune, uint128 amount) private {
        Limits memory limit = limits[rune];
        Usage storage current = usage[rune];
        if (block.timestamp >= current.windowStartedAt + WINDOW) {
            current.windowStartedAt = uint64(block.timestamp);
            current.used = 0;
        }
        uint256 available = limit.perDay > current.used ? limit.perDay - current.used : 0;
        if (available > limit.perWithdrawal) available = limit.perWithdrawal;
        if (amount > available) revert LimitExceeded(available);
        current.used += amount;
    }

    function _setLimits(address rune, Limits calldata limits_) private {
        if (limits_.perWithdrawal == 0 || limits_.perWithdrawal > limits_.perDay) revert InvalidParameters();
        limits[rune] = limits_;
        emit LimitsSet(rune, limits_.perWithdrawal, limits_.perDay);
    }

    function _setWithdrawalDelay(uint32 withdrawalDelay_) private {
        if (withdrawalDelay_ == 0) revert InvalidParameters();
        withdrawalDelay = withdrawalDelay_;
        emit WithdrawalDelaySet(withdrawalDelay_);
    }

    function _requireRegistered(address rune) private view {
        if (limits[rune].perDay == 0) revert UnknownRune(rune);
    }
}
