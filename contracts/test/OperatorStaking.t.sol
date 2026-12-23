// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {OperatorStaking} from "../src/OperatorStaking.sol";
import {ProtocolFixture} from "./ProtocolFixture.sol";

/// The fixture registers one operator with 10 ETH bonded.
contract OperatorStakingTest is ProtocolFixture {
    function _propose(uint128 amount) private returns (uint256) {
        vm.prank(slasher);
        return staking.proposeSlash(operator, OperatorStaking.SlashReason.FakeResult, amount, "evidence");
    }

    function _assertBacked() private view {
        (uint128 bonded, uint128 unbonding,,) = staking.stakes(operator);
        assertEq(address(staking).balance, staking.totalStake());
        assertEq(staking.totalStake(), uint256(bonded) + unbonding);
    }

    function test_WithdrawalWaitsForUnbonding() public {
        vm.startPrank(operator);
        staking.requestWithdrawal(4 ether);
        assertTrue(staking.isEligible(operator));
        staking.requestWithdrawal(2 ether);
        assertFalse(staking.isEligible(operator));

        uint64 readyAt = uint64(block.timestamp) + UNBONDING;
        vm.warp(readyAt - 1);
        vm.expectRevert(abi.encodeWithSelector(OperatorStaking.StillUnbonding.selector, readyAt));
        staking.withdraw(payable(anyone));
        vm.warp(readyAt);
        staking.withdraw(payable(anyone));
        vm.stopPrank();
        assertEq(anyone.balance, 6 ether);
        _assertBacked();
    }

    function test_OnlyRegisteredOperatorsDeposit() public {
        vm.deal(anyone, 1 ether);
        vm.prank(anyone);
        vm.expectRevert(abi.encodeWithSelector(OperatorStaking.NotRegistered.selector, anyone));
        staking.deposit{value: 1 ether}();
    }

    function test_SuspendedOperatorIsNotEligible() public {
        vm.prank(guardian);
        registry.suspend(operator);
        assertFalse(staking.isEligible(operator));
    }

    function test_UncontestedSlashTakesUnbondingStakeToo() public {
        vm.prank(operator);
        staking.requestWithdrawal(9 ether);
        uint256 caseId = _propose(3 ether);
        vm.expectRevert(
            abi.encodeWithSelector(OperatorStaking.PhaseNotOver.selector, uint64(block.timestamp) + CONTEST)
        );
        staking.executeSlash(caseId);

        // An open case blocks the withdrawal even after the unbonding period.
        vm.warp(block.timestamp + UNBONDING);
        vm.prank(operator);
        vm.expectRevert(OperatorStaking.CaseOpen.selector);
        staking.withdraw(payable(operator));

        vm.prank(anyone);
        staking.executeSlash(caseId);
        assertEq(treasury.balance, 3 ether);
        (uint128 bonded, uint128 unbonding,, uint32 openCases) = staking.stakes(operator);
        assertEq(bonded, 0);
        assertEq(unbonding, 7 ether);
        assertEq(openCases, 0);
        _assertBacked();
        vm.expectRevert(
            abi.encodeWithSelector(
                OperatorStaking.InvalidCaseState.selector, caseId, OperatorStaking.CaseStatus.Executed
            )
        );
        staking.executeSlash(caseId);
    }

    function test_ArbiterDecidesContestedSlash() public {
        uint256 upheld = _propose(1 ether);
        uint256 dismissed = _propose(2 ether);
        vm.startPrank(operator);
        staking.contestSlash(upheld, "statement");
        staking.contestSlash(dismissed, "statement");
        vm.stopPrank();
        vm.warp(block.timestamp + CONTEST);
        vm.expectRevert();
        staking.executeSlash(upheld);

        vm.startPrank(arbiter);
        staking.resolveSlash(upheld, true);
        staking.resolveSlash(dismissed, false);
        vm.stopPrank();
        staking.executeSlash(upheld);
        vm.expectRevert();
        staking.executeSlash(dismissed);
        assertEq(treasury.balance, 1 ether);
        _assertBacked();
    }

    function test_UndecidedContestIsDismissed() public {
        uint256 caseId = _propose(1 ether);
        vm.prank(operator);
        staking.contestSlash(caseId, "statement");
        vm.prank(anyone);
        vm.expectRevert();
        staking.dismissSlash(caseId);
        vm.warp(block.timestamp + RESOLUTION);
        vm.prank(arbiter);
        vm.expectRevert();
        staking.resolveSlash(caseId, true);
        vm.prank(anyone);
        staking.dismissSlash(caseId);
        (,,, uint32 openCases) = staking.stakes(operator);
        assertEq(openCases, 0);
    }

    function test_ContestEndsWithPeriodAndBelongsToOperator() public {
        uint256 caseId = _propose(1 ether);
        vm.prank(anyone);
        vm.expectRevert(OperatorStaking.NotOperator.selector);
        staking.contestSlash(caseId, "statement");
        vm.warp(block.timestamp + CONTEST);
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(OperatorStaking.PhaseOver.selector, uint64(block.timestamp)));
        staking.contestSlash(caseId, "statement");
    }

    function test_TwoCasesNeverTakeMoreThanTheStake() public {
        uint256 first = _propose(8 ether);
        uint256 second = _propose(8 ether);
        vm.warp(block.timestamp + CONTEST);
        staking.executeSlash(first);
        staking.executeSlash(second);
        assertEq(treasury.balance, 10 ether);
        _assertBacked();
    }

    function test_OnlySlasherProposes() public {
        bytes32 role = staking.SLASHER_ROLE();
        vm.prank(anyone);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, anyone, role)
        );
        staking.proposeSlash(operator, OperatorStaking.SlashReason.FakeResult, 1 ether, "evidence");
    }
}
