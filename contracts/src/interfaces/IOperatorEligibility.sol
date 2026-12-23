// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

interface IOperatorEligibility {
    /// @notice True when the operator is registered, not suspended and holds the minimum stake.
    function isEligible(address operator) external view returns (bool);
}
