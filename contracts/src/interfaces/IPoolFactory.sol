// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @notice What curves and the trade router read from the factory.
interface IPoolFactory {
    function isCurve(address curve) external view returns (bool);

    /// @notice Most WETH one curve may hold. The timelock can raise it over time.
    function maximumCurveWeth() external view returns (uint256);
}
