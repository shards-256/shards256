// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {OperatorRegistry} from "./OperatorRegistry.sol";
import {Governed} from "./governance/Governed.sol";
import {IOperatorEligibility} from "./interfaces/IOperatorEligibility.sol";

/// @title OperatorStaking
/// @notice Holds operator stake in ETH. Withdrawals wait for the unbonding period, and stake that is unbonding can
/// still be slashed. An operator can contest a slash before it is executed. While a case is open, nothing can be withdrawn.
contract OperatorStaking is Governed, ReentrancyGuard, IOperatorEligibility {
    bytes32 public constant SLASHER_ROLE = keccak256("SLASHER_ROLE");
    bytes32 public constant ARBITER_ROLE = keccak256("ARBITER_ROLE");

    struct Parameters {
        uint128 minimumStake;
        /// Must be longer than the time a job can take from submission to the end of its dispute.
        uint32 unbondingPeriod;
        /// Time the operator has to contest a slash.
        uint32 contestPeriod;
        /// Time the arbiter has to decide a contested slash. Without a decision the slash is dismissed.
        uint32 resolutionPeriod;
    }

    struct Stake {
        uint128 bonded;
        uint128 unbonding;
        uint64 withdrawableAt;
        uint32 openCases;
    }

    enum SlashReason {
        MissedDeadline,
        AttestationFailure,
        InvalidReceiptSignature,
        FakeResult
    }

    enum CaseStatus {
        None,
        Proposed,
        Contested,
        Upheld,
        Dismissed,
        Executed
    }

    struct SlashCase {
        address operator;
        uint128 amount;
        /// End of the contest period, or of the resolution period once contested.
        uint64 phaseEndsAt;
        SlashReason reason;
        CaseStatus status;
        bytes32 evidenceHash;
    }

    OperatorRegistry public registry;
    address public slashRecipient;
    Parameters public parameters;
    uint256 public totalStake;
    uint256 public slashCaseCount;

    mapping(address operator => Stake) public stakes;
    mapping(uint256 caseId => SlashCase) public slashCases;

    event ParametersSet(Parameters parameters);
    event SlashRecipientSet(address indexed recipient);
    event Deposited(address indexed operator, uint256 amount);
    event WithdrawalRequested(address indexed operator, uint256 amount, uint64 withdrawableAt);
    event Withdrawn(address indexed operator, address indexed recipient, uint256 amount);
    event SlashProposed(
        uint256 indexed caseId,
        address indexed operator,
        SlashReason reason,
        uint256 amount,
        bytes32 evidenceHash,
        uint64 contestEndsAt
    );
    event SlashContested(uint256 indexed caseId, bytes32 statementHash, uint64 resolveBy);
    event SlashUpheld(uint256 indexed caseId);
    event SlashDismissed(uint256 indexed caseId);
    event Slashed(uint256 indexed caseId, address indexed operator, uint256 amount);

    error InvalidParameters();
    error InvalidAmount();
    error InvalidEvidence();
    error NotRegistered(address operator);
    error NotOperator();
    error CaseOpen();
    error StillUnbonding(uint64 withdrawableAt);
    error InvalidCaseState(uint256 caseId, CaseStatus status);
    error PhaseNotOver(uint64 endsAt);
    error PhaseOver(uint64 endsAt);

    function initialize(
        address timelock,
        address guardian,
        address slasher,
        address arbiter,
        OperatorRegistry registry_,
        address slashRecipient_,
        Parameters calldata parameters_
    ) external initializer {
        if (slasher == address(0) || arbiter == address(0) || address(registry_) == address(0)) revert ZeroAddress();
        // The arbiter reviews what the slasher proposes, so one account must not hold both roles.
        if (slasher == arbiter) revert InvalidParameters();
        __Governed_init(timelock, guardian);
        _grantRole(SLASHER_ROLE, slasher);
        _grantRole(ARBITER_ROLE, arbiter);
        registry = registry_;
        _setSlashRecipient(slashRecipient_);
        _setParameters(parameters_);
    }

    // Governance

    /// @notice New periods apply to new requests and cases only.
    function setParameters(Parameters calldata parameters_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setParameters(parameters_);
    }

    function setSlashRecipient(address recipient) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setSlashRecipient(recipient);
    }

    // Operator

    function deposit() external payable whenNotPaused {
        if (msg.value == 0) revert InvalidAmount();
        if (registry.getOperator(msg.sender).registeredAt == 0) revert NotRegistered(msg.sender);
        stakes[msg.sender].bonded += _toUint128(msg.value);
        totalStake += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    /// @notice Starts the unbonding period. A second request restarts it for the whole unbonding amount.
    function requestWithdrawal(uint128 amount) external {
        Stake storage stake = stakes[msg.sender];
        if (amount == 0 || amount > stake.bonded) revert InvalidAmount();
        stake.bonded -= amount;
        stake.unbonding += amount;
        stake.withdrawableAt = uint64(block.timestamp) + parameters.unbondingPeriod;
        emit WithdrawalRequested(msg.sender, amount, stake.withdrawableAt);
    }

    function withdraw(address payable recipient) external nonReentrant whenNotPaused {
        if (recipient == address(0)) revert ZeroAddress();
        Stake storage stake = stakes[msg.sender];
        uint256 amount = stake.unbonding;
        if (amount == 0) revert InvalidAmount();
        if (stake.openCases != 0) revert CaseOpen();
        if (block.timestamp < stake.withdrawableAt) revert StillUnbonding(stake.withdrawableAt);

        stake.unbonding = 0;
        totalStake -= amount;
        emit Withdrawn(msg.sender, recipient, amount);
        Address.sendValue(recipient, amount);
    }

    /// @notice Stays open during a pause, so a pause cannot take away the right to answer.
    function contestSlash(uint256 caseId, bytes32 statementHash) external {
        SlashCase storage slashCase = slashCases[caseId];
        _requireStatus(caseId, CaseStatus.Proposed);
        if (msg.sender != slashCase.operator) revert NotOperator();
        if (block.timestamp >= slashCase.phaseEndsAt) revert PhaseOver(slashCase.phaseEndsAt);
        slashCase.status = CaseStatus.Contested;
        slashCase.phaseEndsAt = uint64(block.timestamp) + parameters.resolutionPeriod;
        emit SlashContested(caseId, statementHash, slashCase.phaseEndsAt);
    }

    // Slashing

    /// @param evidenceHash SHA-256 of the evidence file the operator can review.
    function proposeSlash(address operator, SlashReason reason, uint128 amount, bytes32 evidenceHash)
        external
        onlyRole(SLASHER_ROLE)
        whenNotPaused
        returns (uint256 caseId)
    {
        Stake storage stake = stakes[operator];
        if (amount == 0 || amount > uint256(stake.bonded) + stake.unbonding) revert InvalidAmount();
        if (evidenceHash == bytes32(0)) revert InvalidEvidence();

        caseId = ++slashCaseCount;
        uint64 contestEndsAt = uint64(block.timestamp) + parameters.contestPeriod;
        slashCases[caseId] = SlashCase({
            operator: operator,
            amount: amount,
            phaseEndsAt: contestEndsAt,
            reason: reason,
            status: CaseStatus.Proposed,
            evidenceHash: evidenceHash
        });
        stake.openCases += 1;
        emit SlashProposed(caseId, operator, reason, amount, evidenceHash, contestEndsAt);
    }

    function resolveSlash(uint256 caseId, bool uphold) external onlyRole(ARBITER_ROLE) {
        SlashCase storage slashCase = slashCases[caseId];
        _requireStatus(caseId, CaseStatus.Contested);
        if (block.timestamp >= slashCase.phaseEndsAt) revert PhaseOver(slashCase.phaseEndsAt);
        if (uphold) {
            slashCase.status = CaseStatus.Upheld;
            emit SlashUpheld(caseId);
        } else {
            _dismiss(caseId);
        }
    }

    /// @notice The slasher can drop a case until it is decided. Anyone can close a contested case the arbiter left undecided.
    function dismissSlash(uint256 caseId) external {
        SlashCase storage slashCase = slashCases[caseId];
        if (slashCase.status != CaseStatus.Proposed) _requireStatus(caseId, CaseStatus.Contested);
        if (!hasRole(SLASHER_ROLE, msg.sender)) {
            _requireStatus(caseId, CaseStatus.Contested);
            if (block.timestamp < slashCase.phaseEndsAt) revert PhaseNotOver(slashCase.phaseEndsAt);
        }
        _dismiss(caseId);
    }

    /// @notice Anyone can execute a slash that was not contested in time or that the arbiter upheld.
    function executeSlash(uint256 caseId) external nonReentrant whenNotPaused {
        SlashCase storage slashCase = slashCases[caseId];
        if (slashCase.status != CaseStatus.Upheld) {
            _requireStatus(caseId, CaseStatus.Proposed);
            if (block.timestamp < slashCase.phaseEndsAt) revert PhaseNotOver(slashCase.phaseEndsAt);
        }
        slashCase.status = CaseStatus.Executed;

        // An earlier case may have taken part of the stake already.
        Stake storage stake = stakes[slashCase.operator];
        stake.openCases -= 1;
        uint128 fromBonded = slashCase.amount < stake.bonded ? slashCase.amount : stake.bonded;
        uint128 rest = slashCase.amount - fromBonded;
        uint128 fromUnbonding = rest < stake.unbonding ? rest : stake.unbonding;
        stake.bonded -= fromBonded;
        stake.unbonding -= fromUnbonding;
        uint256 amount = uint256(fromBonded) + fromUnbonding;
        totalStake -= amount;
        emit Slashed(caseId, slashCase.operator, amount);
        if (amount != 0) Address.sendValue(payable(slashRecipient), amount);
    }

    // Views

    /// @inheritdoc IOperatorEligibility
    function isEligible(address operator) external view returns (bool) {
        return stakes[operator].bonded >= parameters.minimumStake && registry.isActive(operator);
    }

    // Internal

    function _dismiss(uint256 caseId) private {
        slashCases[caseId].status = CaseStatus.Dismissed;
        stakes[slashCases[caseId].operator].openCases -= 1;
        emit SlashDismissed(caseId);
    }

    function _setParameters(Parameters calldata parameters_) private {
        if (
            parameters_.minimumStake == 0 || parameters_.unbondingPeriod == 0 || parameters_.contestPeriod == 0
                || parameters_.resolutionPeriod == 0
        ) revert InvalidParameters();
        parameters = parameters_;
        emit ParametersSet(parameters_);
    }

    function _setSlashRecipient(address recipient) private {
        if (recipient == address(0)) revert ZeroAddress();
        slashRecipient = recipient;
        emit SlashRecipientSet(recipient);
    }

    function _requireStatus(uint256 caseId, CaseStatus expected) private view {
        CaseStatus status = slashCases[caseId].status;
        if (status != expected) revert InvalidCaseState(caseId, status);
    }

    function _toUint128(uint256 value) private pure returns (uint128) {
        if (value > type(uint128).max) revert InvalidAmount();
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint128(value);
    }
}
