// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @notice What JobMarket needs to know about a pool. PoolFactory implements it.
interface IPoolDirectory {
    /// @return operator Zero when the pool does not exist.
    /// @return template The only job template the pool accepts.
    /// @return active True once the pool is open for jobs.
    function jobPool(bytes32 poolId) external view returns (address operator, bytes32 template, bool active);
}
