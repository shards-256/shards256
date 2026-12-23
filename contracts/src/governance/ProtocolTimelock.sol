// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

/// @title ProtocolTimelock
/// @notice Administers every protocol contract and owns their proxies. The multisig proposes, cancels and
/// executes. There is no bootstrap admin, so roles and the delay change only through a delayed call.
contract ProtocolTimelock is TimelockController {
    error InvalidGovernance();

    constructor(uint256 minDelay, address multisig)
        TimelockController(minDelay, _single(multisig), _single(multisig), address(0))
    {
        if (minDelay == 0 || multisig == address(0)) revert InvalidGovernance();
    }

    function _single(address account) private pure returns (address[] memory accounts) {
        accounts = new address[](1);
        accounts[0] = account;
    }
}
