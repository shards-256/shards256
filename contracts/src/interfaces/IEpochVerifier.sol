// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @notice Source of epoch roots that passed signature checks and the challenge window.
interface IEpochVerifier {
    /// @dev Reverts unless the epoch is final.
    function finalReceiptRoot(uint64 epoch) external view returns (bytes32);

    /// @dev Reverts unless the epoch is final and carries an allocation root.
    function finalAllocationRoot(uint64 epoch) external view returns (bytes32);
}
