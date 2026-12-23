// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

interface IRevenueSplitter {
    /// @notice Splits the payment of one released job.
    function distribute(bytes32 jobId, bytes32 poolId, address operator) external payable;
}
