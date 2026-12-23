// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Governed} from "./governance/Governed.sol";
import {IRuneReserveRegistry} from "./interfaces/IRuneReserveRegistry.sol";

/// @title RuneReserveRegistry
/// @notice Records how many units of each Rune are in Bitcoin custody. The attestor is trusted: this contract does not
/// verify Bitcoin. An attestation expires, so a silent attestor stops minting and trading instead of leaving old data in force.
contract RuneReserveRegistry is Governed, IRuneReserveRegistry {
    bytes32 public constant ATTESTOR_ROLE = keccak256("ATTESTOR_ROLE");

    struct Checkpoint {
        uint128 reserve;
        uint64 bitcoinHeight;
        uint64 expiresAt;
        bytes32 bitcoinBlockHash;
        bytes32 proofHash;
        uint64 sequence;
        bool invalidated;
    }

    uint32 public checkpointLifetime;
    mapping(bytes32 runeKey => Checkpoint) public checkpoints;

    event CheckpointLifetimeSet(uint32 checkpointLifetime);
    event ReserveAttested(
        bytes32 indexed runeKey,
        uint64 indexed sequence,
        uint128 reserve,
        uint64 bitcoinHeight,
        bytes32 bitcoinBlockHash,
        bytes32 proofHash,
        uint64 expiresAt
    );
    event ReserveInvalidated(bytes32 indexed runeKey, uint64 indexed sequence, bytes32 reasonHash);

    error InvalidParameters();
    error InvalidCheckpoint();
    error UnexpectedSequence(uint64 expected);

    function initialize(address timelock, address guardian, address attestor, uint32 checkpointLifetime_)
        external
        initializer
    {
        if (attestor == address(0)) revert ZeroAddress();
        __Governed_init(timelock, guardian);
        _grantRole(ATTESTOR_ROLE, attestor);
        _setCheckpointLifetime(checkpointLifetime_);
    }

    function setCheckpointLifetime(uint32 checkpointLifetime_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setCheckpointLifetime(checkpointLifetime_);
    }

    /// @notice Replaces the reserve of a Rune. A lower reserve is accepted, because hiding it would be worse.
    /// @param sequence One more than the last recorded one, so an old attestation cannot be sent again.
    /// @param proofHash SHA-256 of the custody report behind this figure.
    function attest(
        bytes32 runeKey,
        uint64 sequence,
        uint128 reserve,
        uint64 bitcoinHeight,
        bytes32 bitcoinBlockHash,
        bytes32 proofHash
    ) external onlyRole(ATTESTOR_ROLE) whenNotPaused {
        Checkpoint storage checkpoint = checkpoints[runeKey];
        if (sequence != checkpoint.sequence + 1) revert UnexpectedSequence(checkpoint.sequence + 1);
        // The height may go down: after a Bitcoin reorg the attestor must be able to correct itself.
        if (
            runeKey == bytes32(0) || bitcoinHeight == 0 || bitcoinBlockHash == bytes32(0) || proofHash == bytes32(0)
        ) revert InvalidCheckpoint();

        uint64 expiresAt = uint64(block.timestamp) + checkpointLifetime;
        checkpoints[runeKey] =
            Checkpoint(reserve, bitcoinHeight, expiresAt, bitcoinBlockHash, proofHash, sequence, false);
        emit ReserveAttested(runeKey, sequence, reserve, bitcoinHeight, bitcoinBlockHash, proofHash, expiresAt);
    }

    /// @notice Stops minting and trading of one Rune until the next attestation.
    function invalidate(bytes32 runeKey, bytes32 reasonHash) external onlyRole(GUARDIAN_ROLE) {
        Checkpoint storage checkpoint = checkpoints[runeKey];
        checkpoint.invalidated = true;
        emit ReserveInvalidated(runeKey, checkpoint.sequence, reasonHash);
    }

    /// @inheritdoc IRuneReserveRegistry
    function backingOf(bytes32 runeKey) external view returns (uint256 amount, bool valid) {
        Checkpoint storage checkpoint = checkpoints[runeKey];
        amount = checkpoint.reserve;
        valid = !paused() && checkpoint.sequence != 0 && !checkpoint.invalidated
            && block.timestamp < checkpoint.expiresAt;
    }

    function _setCheckpointLifetime(uint32 checkpointLifetime_) private {
        if (checkpointLifetime_ == 0) revert InvalidParameters();
        checkpointLifetime = checkpointLifetime_;
        emit CheckpointLifetimeSet(checkpointLifetime_);
    }
}
