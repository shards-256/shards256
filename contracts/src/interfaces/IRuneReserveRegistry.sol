// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

interface IRuneReserveRegistry {
    /// @return amount Rune units held in Bitcoin custody.
    /// @return valid False when the last attestation is missing, expired, withdrawn or paused.
    function backingOf(bytes32 runeKey) external view returns (uint256 amount, bool valid);
}
