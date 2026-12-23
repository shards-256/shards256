// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Governed} from "./governance/Governed.sol";
import {IEpochVerifier} from "./interfaces/IEpochVerifier.sol";
import {IOperatorEligibility} from "./interfaces/IOperatorEligibility.sol";
import {IPoolDirectory} from "./interfaces/IPoolDirectory.sol";
import {IRevenueSplitter} from "./interfaces/IRevenueSplitter.sol";
import {Sha256Merkle} from "./libraries/Sha256Merkle.sol";

/// @title JobMarket
/// @notice Holds each job payment in ETH until a receipt for it is proven against a final epoch and the dispute
/// period has passed. Without a receipt the client gets the payment back. Every payout can be triggered by anyone, so
/// a client never depends on the operator to get a refund.
contract JobMarket is Governed, ReentrancyGuard {
    bytes32 public constant ARBITER_ROLE = keccak256("ARBITER_ROLE");

    bytes32 private constant JOB_DOMAIN = "shards256/job/v1";
    /// Same value as RECEIPT_DOMAIN in packages/crypto/src/receipt.ts.
    bytes32 private constant RECEIPT_DOMAIN = "shards256/receipt/v1";
    uint256 private constant MAX_URI_BYTES = 512;

    struct Parameters {
        uint128 minimumPayment;
        /// From submission to the latest accepted finish time of a job.
        uint32 executionPeriod;
        /// From the job deadline to the refund. Must cover the rest of the epoch and its challenge window.
        uint32 settlementPeriod;
        /// From settlement to the release of the payment.
        uint32 disputePeriod;
        /// Time the arbiter has to decide a dispute. Without a decision the proven receipt stands.
        uint32 resolutionPeriod;
    }

    enum Status {
        None,
        Open,
        Settled,
        Disputed,
        Rejected,
        Released,
        Refunded
    }

    /// The periods are copied into the job, so a later change never affects a paid job.
    struct Job {
        address client;
        uint64 submittedAt;
        uint32 disputePeriod;
        address operator;
        uint64 deadline;
        uint32 resolutionPeriod;
        uint128 payment;
        uint64 refundableAt;
        /// Release time once settled, or the end of the resolution period once disputed.
        uint64 releasableAt;
        bytes32 poolId;
        bytes32 payloadHash;
        Status status;
    }

    /// The receipt fields the contract does not know from the job itself.
    struct Receipt {
        bytes32 outputHash;
        bytes32 attestationDigest;
        uint64 gpuSeconds;
        uint64 startedAt;
        uint64 finishedAt;
    }

    struct Proof {
        uint64 epoch;
        uint256 leafIndex;
        uint256 leafCount;
        bytes32[] siblings;
    }

    IPoolDirectory public poolDirectory;
    IOperatorEligibility public eligibility;
    IEpochVerifier public epochVerifier;
    IRevenueSplitter public revenueSplitter;
    Parameters public parameters;

    uint256 public jobCount;
    /// Payments of all jobs that are not released or refunded yet.
    uint256 public totalEscrow;
    /// Refunds a client's address did not accept, waiting for `withdrawCredit`.
    uint256 public totalCredit;

    mapping(bytes32 jobId => Job) private _jobs;
    mapping(address client => uint256) public credit;

    event ParametersSet(Parameters parameters);
    event JobSubmitted(
        bytes32 indexed jobId,
        bytes32 indexed poolId,
        address indexed client,
        address operator,
        bytes32 template,
        bytes32 payloadHash,
        string payloadUri,
        uint256 payment,
        uint64 deadline,
        uint64 refundableAt
    );
    event JobDeclined(bytes32 indexed jobId);
    event JobSettled(bytes32 indexed jobId, uint64 indexed epoch, bytes32 receiptHash, uint64 releasableAt);
    event JobDisputed(bytes32 indexed jobId, bytes32 evidenceHash, uint64 resolveBy);
    event DisputeResolved(bytes32 indexed jobId, bool refunded);
    event JobReleased(bytes32 indexed jobId, uint256 payment);
    event JobRefunded(bytes32 indexed jobId, address indexed client, uint256 payment);
    event CreditAdded(address indexed client, uint256 amount);
    event CreditWithdrawn(address indexed client, address indexed recipient, uint256 amount);

    error InvalidParameters();
    error InvalidPayload();
    error InvalidEvidence();
    error PaymentTooLow(uint256 minimum);
    error PoolNotActive(bytes32 poolId);
    error TemplateMismatch(bytes32 expected);
    error OperatorNotEligible(address operator);
    error InvalidJobState(bytes32 jobId, Status status);
    error InvalidReceipt();
    error InvalidProof();
    error NotClient();
    error NotOperator();
    error NothingToWithdraw();
    error TooEarly(uint64 allowedAt);
    error TooLate(uint64 endedAt);

    function initialize(
        address timelock,
        address guardian,
        address arbiter,
        IPoolDirectory poolDirectory_,
        IOperatorEligibility eligibility_,
        IEpochVerifier epochVerifier_,
        IRevenueSplitter revenueSplitter_,
        Parameters calldata parameters_
    ) external initializer {
        if (
            arbiter == address(0) || address(poolDirectory_) == address(0) || address(eligibility_) == address(0)
                || address(epochVerifier_) == address(0) || address(revenueSplitter_) == address(0)
        ) revert ZeroAddress();
        __Governed_init(timelock, guardian);
        _grantRole(ARBITER_ROLE, arbiter);
        poolDirectory = poolDirectory_;
        eligibility = eligibility_;
        epochVerifier = epochVerifier_;
        revenueSplitter = revenueSplitter_;
        _setParameters(parameters_);
    }

    /// @notice New values apply to new jobs only.
    function setParameters(Parameters calldata parameters_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setParameters(parameters_);
    }

    // Client

    /// @param payloadHash Manifest hash from packages/crypto/src/manifest.ts. It also commits to the client's result key.
    /// @param payloadUri Where the encrypted payload is stored.
    function submitJob(bytes32 poolId, bytes32 template, bytes32 payloadHash, string calldata payloadUri)
        external
        payable
        whenNotPaused
        returns (bytes32 jobId)
    {
        if (msg.value < parameters.minimumPayment) revert PaymentTooLow(parameters.minimumPayment);
        if (
            payloadHash == bytes32(0) || bytes(payloadUri).length == 0 || bytes(payloadUri).length > MAX_URI_BYTES
                || msg.value > type(uint128).max
        ) revert InvalidPayload();
        (address operator, bytes32 poolTemplate, bool active) = poolDirectory.jobPool(poolId);
        if (operator == address(0) || !active) revert PoolNotActive(poolId);
        if (template != poolTemplate) revert TemplateMismatch(poolTemplate);
        if (!eligibility.isEligible(operator)) revert OperatorNotEligible(operator);

        jobId = sha256(
            abi.encode(JOB_DOMAIN, block.chainid, address(this), ++jobCount, msg.sender, poolId, payloadHash)
        );
        Job storage job = _jobs[jobId];
        job.client = msg.sender;
        job.operator = operator;
        job.poolId = poolId;
        job.payloadHash = payloadHash;
        // Bounded by the check above.
        // forge-lint: disable-next-line(unsafe-typecast)
        job.payment = uint128(msg.value);
        job.submittedAt = uint64(block.timestamp);
        job.deadline = job.submittedAt + parameters.executionPeriod;
        job.refundableAt = job.deadline + parameters.settlementPeriod;
        job.disputePeriod = parameters.disputePeriod;
        job.resolutionPeriod = parameters.resolutionPeriod;
        job.status = Status.Open;
        totalEscrow += msg.value;

        emit JobSubmitted(
            jobId,
            poolId,
            msg.sender,
            operator,
            template,
            payloadHash,
            payloadUri,
            msg.value,
            job.deadline,
            job.refundableAt
        );
    }

    /// @notice Stays open during a pause, so a pause cannot take away the right to dispute.
    /// @param evidenceHash SHA-256 of the evidence given to the arbiter.
    function disputeJob(bytes32 jobId, bytes32 evidenceHash) external {
        Job storage job = _requireStatus(jobId, Status.Settled);
        if (msg.sender != job.client) revert NotClient();
        if (evidenceHash == bytes32(0)) revert InvalidEvidence();
        if (block.timestamp >= job.releasableAt) revert TooLate(job.releasableAt);
        job.status = Status.Disputed;
        job.releasableAt = uint64(block.timestamp) + job.resolutionPeriod;
        emit JobDisputed(jobId, evidenceHash, job.releasableAt);
    }

    function withdrawCredit(address payable recipient) external nonReentrant whenNotPaused {
        if (recipient == address(0)) revert ZeroAddress();
        uint256 amount = credit[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        credit[msg.sender] = 0;
        totalCredit -= amount;
        emit CreditWithdrawn(msg.sender, recipient, amount);
        Address.sendValue(recipient, amount);
    }

    // Operator

    /// @notice Lets the operator turn down a job it will not run. The client is refunded at once.
    function declineJob(bytes32 jobId) external nonReentrant whenNotPaused {
        Job storage job = _requireStatus(jobId, Status.Open);
        if (msg.sender != job.operator) revert NotOperator();
        emit JobDeclined(jobId);
        _refund(jobId, job);
    }

    // Settlement, open to anyone

    /// @notice Proves the receipt of a job. It stays possible until the refund is paid, so a late epoch or a pause
    /// does not cost an operator the payment for finished work.
    function settleJob(bytes32 jobId, Receipt calldata receipt, Proof calldata proof) external whenNotPaused {
        Job storage job = _requireStatus(jobId, Status.Open);
        if (
            receipt.startedAt < job.submittedAt || receipt.finishedAt < receipt.startedAt
                || receipt.finishedAt > job.deadline || receipt.outputHash == bytes32(0)
        ) revert InvalidReceipt();

        bytes32 receiptHash = _hashReceipt(jobId, job, receipt);
        bytes32 root = epochVerifier.finalReceiptRoot(proof.epoch);
        if (!Sha256Merkle.verify(root, receiptHash, proof.leafIndex, proof.leafCount, proof.siblings)) {
            revert InvalidProof();
        }

        job.status = Status.Settled;
        job.releasableAt = uint64(block.timestamp) + job.disputePeriod;
        emit JobSettled(jobId, proof.epoch, receiptHash, job.releasableAt);
    }

    /// @notice Sends the payment to the revenue split after the dispute period, or after the arbiter's time ran out.
    function releaseJob(bytes32 jobId) external nonReentrant whenNotPaused {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Disputed) _requireStatus(jobId, Status.Settled);
        if (block.timestamp < job.releasableAt) revert TooEarly(job.releasableAt);

        uint256 payment = job.payment;
        job.status = Status.Released;
        totalEscrow -= payment;
        emit JobReleased(jobId, payment);
        revenueSplitter.distribute{value: payment}(jobId, job.poolId, job.operator);
    }

    /// @notice Pays the client back when no receipt was proven in time or the arbiter rejected the receipt.
    function refundJob(bytes32 jobId) external nonReentrant whenNotPaused {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Rejected) {
            _requireStatus(jobId, Status.Open);
            if (block.timestamp < job.refundableAt) revert TooEarly(job.refundableAt);
        }
        _refund(jobId, job);
    }

    // Arbiter

    /// @notice Records the decision only. `refundJob` or `releaseJob` then moves the payment.
    function resolveDispute(bytes32 jobId, bool refund) external onlyRole(ARBITER_ROLE) {
        Job storage job = _requireStatus(jobId, Status.Disputed);
        if (block.timestamp >= job.releasableAt) revert TooLate(job.releasableAt);
        if (refund) {
            job.status = Status.Rejected;
        } else {
            job.releasableAt = uint64(block.timestamp);
        }
        emit DisputeResolved(jobId, refund);
    }

    // Views

    function getJob(bytes32 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    // Internal

    function _refund(bytes32 jobId, Job storage job) private {
        uint256 payment = job.payment;
        address client = job.client;
        job.status = Status.Refunded;
        totalEscrow -= payment;
        emit JobRefunded(jobId, client, payment);

        // A client that cannot receive ETH must not block the refund.
        (bool sent,) = client.call{value: payment}("");
        if (!sent) {
            credit[client] += payment;
            totalCredit += payment;
            emit CreditAdded(client, payment);
        }
    }

    /// @dev Must stay equal to hashReceipt in packages/crypto/src/receipt.ts.
    function _hashReceipt(bytes32 jobId, Job storage job, Receipt calldata receipt) private view returns (bytes32) {
        return sha256(
            abi.encode(
                RECEIPT_DOMAIN,
                block.chainid,
                address(this),
                jobId,
                job.poolId,
                job.operator,
                job.payloadHash,
                receipt.outputHash,
                receipt.attestationDigest,
                receipt.gpuSeconds,
                receipt.startedAt,
                receipt.finishedAt
            )
        );
    }

    function _setParameters(Parameters calldata parameters_) private {
        if (
            parameters_.minimumPayment == 0 || parameters_.executionPeriod == 0 || parameters_.settlementPeriod == 0
                || parameters_.disputePeriod == 0 || parameters_.resolutionPeriod == 0
        ) revert InvalidParameters();
        parameters = parameters_;
        emit ParametersSet(parameters_);
    }

    function _requireStatus(bytes32 jobId, Status expected) private view returns (Job storage job) {
        job = _jobs[jobId];
        if (job.status != expected) revert InvalidJobState(jobId, job.status);
    }
}
