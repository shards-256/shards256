// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC7913SignatureVerifier} from "@openzeppelin/contracts/interfaces/IERC7913.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Governed} from "./governance/Governed.sol";
import {IEpochVerifier} from "./interfaces/IEpochVerifier.sol";

/// @title PQEpochVerifier
/// @notice Accepts one signed epoch at a time. Every epoch needs a valid ML-DSA-44 signature and a valid ECDSA
/// signature over the same digest, so breaking one scheme is not enough. An epoch becomes final after the challenge
/// window, and the guardian can cancel it before that.
contract PQEpochVerifier is Governed, IEpochVerifier {
    /// Same value as EPOCH_DOMAIN in packages/crypto/src/epoch.ts.
    bytes32 private constant EPOCH_DOMAIN = "shards256/epoch/v1";

    struct Signer {
        /// Any ERC-7913 verifier for ML-DSA-44, so a cheaper one or a precompile wrapper can replace it.
        IERC7913SignatureVerifier mldsaVerifier;
        address ecdsaSigner;
        /// Key in the format of the verifier.
        bytes mldsaKey;
    }

    struct Epoch {
        bytes32 receiptRoot;
        bytes32 allocationRoot;
        uint64 closedAt;
        uint64 finalAt;
        bool cancelled;
    }

    uint32 public challengePeriod;
    uint64 public nextEpoch;
    Signer private _signer;
    mapping(uint64 epoch => Epoch) private _epochs;

    event SignerSet(address indexed mldsaVerifier, address indexed ecdsaSigner, bytes mldsaKey);
    event ChallengePeriodSet(uint32 challengePeriod);
    event EpochAccepted(
        uint64 indexed epoch, bytes32 receiptRoot, bytes32 allocationRoot, uint64 closedAt, uint64 finalAt
    );
    event EpochCancelled(uint64 indexed epoch);

    error InvalidParameters();
    error UnexpectedEpoch(uint64 expected);
    error InvalidClosingTime();
    error InvalidRoot();
    error InvalidMldsaSignature();
    error InvalidEcdsaSignature();
    error EpochNotFinal(uint64 epoch);
    error EpochNotCancellable(uint64 epoch);

    function initialize(address timelock, address guardian, uint32 challengePeriod_, Signer calldata signer_)
        external
        initializer
    {
        __Governed_init(timelock, guardian);
        _setChallengePeriod(challengePeriod_);
        _setSigner(signer_);
    }

    // Governance

    /// @notice Replaces the signing keys, the ML-DSA verifier, or both. Accepted epochs are not affected.
    function setSigner(Signer calldata signer_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setSigner(signer_);
    }

    function setChallengePeriod(uint32 challengePeriod_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setChallengePeriod(challengePeriod_);
    }

    /// @notice Stops a wrong epoch before it is final. Its number is not used again.
    function cancelEpoch(uint64 epoch) external onlyRole(GUARDIAN_ROLE) {
        Epoch storage record = _epochs[epoch];
        if (record.finalAt == 0 || record.cancelled || block.timestamp >= record.finalAt) {
            revert EpochNotCancellable(epoch);
        }
        record.cancelled = true;
        emit EpochCancelled(epoch);
    }

    // Submission

    /// @notice Anyone may submit, because the signatures carry the authority.
    /// @param allocationRoot Root of the holder allocations, or zero when the epoch has none.
    function submitEpoch(
        uint64 epoch,
        uint64 closedAt,
        bytes32 receiptRoot,
        bytes32 allocationRoot,
        bytes calldata mldsaSignature,
        bytes calldata ecdsaSignature
    ) external whenNotPaused {
        if (epoch != nextEpoch) revert UnexpectedEpoch(nextEpoch);
        if (closedAt > block.timestamp || (epoch != 0 && closedAt <= _epochs[epoch - 1].closedAt)) {
            revert InvalidClosingTime();
        }
        if (receiptRoot == bytes32(0)) revert InvalidRoot();

        bytes32 digest = hashEpoch(epoch, closedAt, receiptRoot, allocationRoot);
        // tryRecover rejects a high s value and never reverts.
        (address recovered, ECDSA.RecoverError failure,) = ECDSA.tryRecover(digest, ecdsaSignature);
        if (failure != ECDSA.RecoverError.NoError || recovered != _signer.ecdsaSigner) revert InvalidEcdsaSignature();
        if (
            _signer.mldsaVerifier.verify(_signer.mldsaKey, digest, mldsaSignature)
                != IERC7913SignatureVerifier.verify.selector
        ) revert InvalidMldsaSignature();

        nextEpoch = epoch + 1;
        uint64 finalAt = uint64(block.timestamp) + challengePeriod;
        _epochs[epoch] = Epoch(receiptRoot, allocationRoot, closedAt, finalAt, false);
        emit EpochAccepted(epoch, receiptRoot, allocationRoot, closedAt, finalAt);
    }

    // Views

    /// @notice Digest both keys sign. It is bound to this chain and this contract.
    function hashEpoch(uint64 epoch, uint64 closedAt, bytes32 receiptRoot, bytes32 allocationRoot)
        public
        view
        returns (bytes32)
    {
        return sha256(
            abi.encode(EPOCH_DOMAIN, block.chainid, address(this), epoch, closedAt, receiptRoot, allocationRoot)
        );
    }

    function finalReceiptRoot(uint64 epoch) external view returns (bytes32) {
        return _finalEpoch(epoch).receiptRoot;
    }

    function finalAllocationRoot(uint64 epoch) external view returns (bytes32 root) {
        root = _finalEpoch(epoch).allocationRoot;
        if (root == bytes32(0)) revert InvalidRoot();
    }

    function getEpoch(uint64 epoch) external view returns (Epoch memory) {
        return _epochs[epoch];
    }

    function signer() external view returns (Signer memory) {
        return _signer;
    }

    // Internal

    /// @dev A pause also stops contracts that rely on this one from using any root.
    function _finalEpoch(uint64 epoch) private view whenNotPaused returns (Epoch storage record) {
        record = _epochs[epoch];
        if (record.finalAt == 0 || record.cancelled || block.timestamp < record.finalAt) revert EpochNotFinal(epoch);
    }

    function _setSigner(Signer calldata signer_) private {
        if (address(signer_.mldsaVerifier).code.length == 0 || signer_.ecdsaSigner == address(0)) revert ZeroAddress();
        if (signer_.mldsaKey.length == 0) revert InvalidParameters();
        _signer = signer_;
        emit SignerSet(address(signer_.mldsaVerifier), signer_.ecdsaSigner, signer_.mldsaKey);
    }

    function _setChallengePeriod(uint32 challengePeriod_) private {
        if (challengePeriod_ == 0) revert InvalidParameters();
        challengePeriod = challengePeriod_;
        emit ChallengePeriodSet(challengePeriod_);
    }
}
