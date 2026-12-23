// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Governed} from "./governance/Governed.sol";
import {IEpochVerifier} from "./interfaces/IEpochVerifier.sol";
import {IRevenueSplitter} from "./interfaces/IRevenueSplitter.sol";
import {Sha256Merkle} from "./libraries/Sha256Merkle.sol";

/// @title RevenueSplitter
/// @notice Splits released job payments between the operator, the pool's Rune holders and the treasury.
/// @dev Holder allocations are cumulative: a leaf states everything a holder ever earned in a pool. One claim with the
/// newest proof therefore pays all earlier epochs, and an old proof cannot pay twice. The orchestrator computes the
/// weights and leaves out the curve and protocol addresses. A pool can never pay out more than its own holder share.
contract RevenueSplitter is Governed, ReentrancyGuard, IRevenueSplitter {
    bytes32 public constant JOB_MARKET_ROLE = keccak256("JOB_MARKET_ROLE");

    /// Same value as ALLOCATION_DOMAIN in packages/crypto/src/epoch.ts.
    bytes32 private constant ALLOCATION_DOMAIN = "shards256/allocation/v1";
    uint256 private constant BPS = 10_000;

    struct Shares {
        uint16 operatorBps;
        uint16 holderBps;
        uint16 treasuryBps;
    }

    IEpochVerifier public epochVerifier;
    address public treasury;
    Shares public shares;

    uint256 public treasuryBalance;
    mapping(address operator => uint256) public operatorBalance;
    /// Holder revenue of a pool that is not claimed yet.
    mapping(bytes32 poolId => uint256) public holderBalance;
    mapping(bytes32 poolId => mapping(address holder => uint256)) public claimed;

    event SharesSet(Shares shares);
    event TreasurySet(address indexed treasury);
    event RevenueDistributed(
        bytes32 indexed jobId,
        bytes32 indexed poolId,
        address indexed operator,
        uint256 operatorAmount,
        uint256 holderAmount,
        uint256 treasuryAmount
    );
    event RevenueClaimed(bytes32 indexed poolId, address indexed holder, uint256 amount);
    event OperatorWithdrawn(address indexed operator, address indexed recipient, uint256 amount);
    event TreasuryWithdrawn(address indexed treasury, uint256 amount);

    error InvalidShares();
    error InvalidProof();
    error NothingToClaim();
    error HolderBalanceExceeded(uint256 available);

    /// @param jobMarket The only contract that may add revenue.
    function initialize(
        address timelock,
        address guardian,
        address jobMarket,
        IEpochVerifier epochVerifier_,
        address treasury_,
        Shares calldata shares_
    ) external initializer {
        if (jobMarket == address(0) || address(epochVerifier_) == address(0)) revert ZeroAddress();
        __Governed_init(timelock, guardian);
        _grantRole(JOB_MARKET_ROLE, jobMarket);
        epochVerifier = epochVerifier_;
        _setTreasury(treasury_);
        _setShares(shares_);
    }

    // Governance

    /// @notice New shares apply to jobs released afterwards.
    function setShares(Shares calldata shares_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setShares(shares_);
    }

    function setTreasury(address treasury_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setTreasury(treasury_);
    }

    // Revenue

    /// @inheritdoc IRevenueSplitter
    function distribute(bytes32 jobId, bytes32 poolId, address operator)
        external
        payable
        onlyRole(JOB_MARKET_ROLE)
        whenNotPaused
    {
        uint256 operatorAmount = msg.value * shares.operatorBps / BPS;
        uint256 holderAmount = msg.value * shares.holderBps / BPS;
        // The treasury takes the rounding remainder, so the parts always add up to the payment.
        uint256 treasuryAmount = msg.value - operatorAmount - holderAmount;
        operatorBalance[operator] += operatorAmount;
        holderBalance[poolId] += holderAmount;
        treasuryBalance += treasuryAmount;
        emit RevenueDistributed(jobId, poolId, operator, operatorAmount, holderAmount, treasuryAmount);
    }

    // Payouts

    /// @notice Pays the caller everything earned in a pool up to a final epoch, minus earlier claims.
    /// @param cumulativeAmount Total earned by the caller in this pool, as stated in the allocation leaf.
    function claim(
        uint64 epoch,
        bytes32 poolId,
        uint256 cumulativeAmount,
        uint256 leafIndex,
        uint256 leafCount,
        bytes32[] calldata siblings
    ) external nonReentrant whenNotPaused returns (uint256 amount) {
        bytes32 leaf = hashAllocation(poolId, msg.sender, cumulativeAmount);
        if (!Sha256Merkle.verify(epochVerifier.finalAllocationRoot(epoch), leaf, leafIndex, leafCount, siblings)) {
            revert InvalidProof();
        }
        uint256 alreadyClaimed = claimed[poolId][msg.sender];
        if (cumulativeAmount <= alreadyClaimed) revert NothingToClaim();
        amount = cumulativeAmount - alreadyClaimed;
        uint256 available = holderBalance[poolId];
        if (amount > available) revert HolderBalanceExceeded(available);

        claimed[poolId][msg.sender] = cumulativeAmount;
        holderBalance[poolId] = available - amount;
        emit RevenueClaimed(poolId, msg.sender, amount);
        Address.sendValue(payable(msg.sender), amount);
    }

    function withdrawOperator(address payable recipient) external nonReentrant whenNotPaused {
        if (recipient == address(0)) revert ZeroAddress();
        uint256 amount = operatorBalance[msg.sender];
        if (amount == 0) revert NothingToClaim();
        operatorBalance[msg.sender] = 0;
        emit OperatorWithdrawn(msg.sender, recipient, amount);
        Address.sendValue(recipient, amount);
    }

    /// @notice Anyone may trigger it; the funds only go to the treasury.
    function withdrawTreasury() external nonReentrant whenNotPaused {
        uint256 amount = treasuryBalance;
        if (amount == 0) revert NothingToClaim();
        treasuryBalance = 0;
        emit TreasuryWithdrawn(treasury, amount);
        Address.sendValue(payable(treasury), amount);
    }

    // Views

    /// @notice Merkle leaf value, equal to hashAllocation in packages/crypto/src/epoch.ts.
    function hashAllocation(bytes32 poolId, address holder, uint256 cumulativeAmount) public view returns (bytes32) {
        return sha256(abi.encode(ALLOCATION_DOMAIN, block.chainid, address(this), poolId, holder, cumulativeAmount));
    }

    // Internal

    function _setShares(Shares calldata shares_) private {
        if (uint256(shares_.operatorBps) + shares_.holderBps + shares_.treasuryBps != BPS) revert InvalidShares();
        shares = shares_;
        emit SharesSet(shares_);
    }

    function _setTreasury(address treasury_) private {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }
}
