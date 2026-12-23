// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {BondingCurve} from "../src/BondingCurve.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {OperatorStaking} from "../src/OperatorStaking.sol";
import {WrappedRune} from "../src/WrappedRune.sol";
import {PoolFixture} from "./PoolFixture.sol";

/// @notice Random sequences of every action that moves money. The test contract is its own handler: a step that is not
/// possible in the current state returns early, so an unexpected revert fails the run.
contract InvariantsTest is PoolFixture {
    uint256 private constant ACTORS = 3;

    WrappedRune private rune;
    BondingCurve private curve;
    bytes32[] private jobIds;
    uint256 private payloads;
    uint256 private deposits;
    /// Units in Bitcoin custody, as a truthful attestor would see them.
    uint128 private custody = SUPPLY;
    mapping(address holder => uint256) private allocated;

    function setUp() public override {
        super.setUp();
        (rune, curve) = _launch();
        for (uint256 i = 0; i < ACTORS; i++) {
            vm.deal(_actor(i), 1000 ether);
        }

        bytes4[] memory selectors = new bytes4[](17);
        selectors[0] = this.stepSubmitJob.selector;
        selectors[1] = this.stepSettleJob.selector;
        selectors[2] = this.stepDisputeJob.selector;
        selectors[3] = this.stepResolveDispute.selector;
        selectors[4] = this.stepReleaseJob.selector;
        selectors[5] = this.stepRefundJob.selector;
        selectors[6] = this.stepClaim.selector;
        selectors[7] = this.stepWithdrawRevenue.selector;
        selectors[8] = this.stepStake.selector;
        selectors[9] = this.stepUnstake.selector;
        selectors[10] = this.stepWithdrawStake.selector;
        selectors[11] = this.stepSlash.selector;
        selectors[12] = this.stepFinishSlash.selector;
        selectors[13] = this.stepBuy.selector;
        selectors[14] = this.stepSell.selector;
        selectors[15] = this.stepBridge.selector;
        selectors[16] = this.stepWait.selector;
        targetContract(address(this));
        targetSelector(FuzzSelector(address(this), selectors));
    }

    // Invariants

    function invariant_EscrowHoldsEveryOpenPayment() public view {
        uint256 open;
        for (uint256 i = 0; i < jobIds.length; i++) {
            JobMarket.Job memory job = market.getJob(jobIds[i]);
            if (job.status != JobMarket.Status.Released && job.status != JobMarket.Status.Refunded) open += job.payment;
        }
        assertEq(market.totalEscrow(), open);
        assertEq(address(market).balance, open + market.totalCredit());
    }

    function invariant_RevenueIsFullyAccounted() public view {
        assertEq(
            address(splitter).balance,
            splitter.operatorBalance(operator) + splitter.holderBalance(poolId) + splitter.treasuryBalance()
        );
    }

    function invariant_StakeIsFullyBacked() public view {
        (uint128 bonded, uint128 unbonding,,) = staking.stakes(operator);
        assertEq(staking.totalStake(), uint256(bonded) + unbonding);
        assertEq(address(staking).balance, staking.totalStake());
    }

    function invariant_RuneNeverExceedsCustody() public view {
        assertLe(rune.totalSupply(), custody);
        assertLe(rune.totalSupply(), rune.maximumSupply());
    }

    function invariant_CurveCanPayEverySeller() public view {
        assertEq(weth.balanceOf(address(curve)), curve.reserveWeth());
        assertEq(rune.balanceOf(address(curve)), curve.reserveRune());
        // The product of the reserves never falls, because rounding favours the curve.
        assertGe(
            (curve.virtualWeth() + curve.reserveWeth()) * (curve.virtualRune() + curve.reserveRune()),
            curve.virtualWeth() * (curve.virtualRune() + curve.inventory())
        );
    }

    // Jobs

    function stepSubmitJob(uint96 payment) external {
        if (!staking.isEligible(operator)) return;
        payment = uint96(bound(payment, 0.01 ether, 5 ether));
        vm.deal(client, payment);
        bytes32 payloadHash = sha256(abi.encode(++payloads));
        vm.prank(client);
        jobIds.push(market.submitJob{value: payment}(poolId, TEMPLATE, payloadHash, "uri"));
    }

    /// The signature check has its own tests. Here the epoch root is replaced by the root of this one receipt.
    function stepSettleJob(uint256 seed) external {
        (bytes32 id, JobMarket.Job memory job) = _job(seed);
        if (job.status != JobMarket.Status.Open || job.deadline == 0) return;
        JobMarket.Receipt memory receipt =
            JobMarket.Receipt("output", "attestation", 1, job.submittedAt, job.submittedAt + 1);
        bytes32 leaf = sha256(
            abi.encode(
                bytes32("shards256/receipt/v1"),
                block.chainid,
                address(market),
                id,
                job.poolId,
                job.operator,
                job.payloadHash,
                receipt.outputHash,
                receipt.attestationDigest,
                receipt.gpuSeconds,
                receipt.startedAt,
                receipt.finishedAt
            )
        );
        vm.mockCall(
            address(verifier), abi.encodeCall(verifier.finalReceiptRoot, (0)), abi.encode(_singleLeafRoot(leaf))
        );
        market.settleJob(id, receipt, JobMarket.Proof(0, 0, 1, new bytes32[](0)));
    }

    function stepDisputeJob(uint256 seed) external {
        (bytes32 id, JobMarket.Job memory job) = _job(seed);
        if (job.status != JobMarket.Status.Settled || block.timestamp >= job.releasableAt) return;
        vm.prank(client);
        market.disputeJob(id, "evidence");
    }

    function stepResolveDispute(uint256 seed, bool refund) external {
        (bytes32 id, JobMarket.Job memory job) = _job(seed);
        if (job.status != JobMarket.Status.Disputed || block.timestamp >= job.releasableAt) return;
        vm.prank(arbiter);
        market.resolveDispute(id, refund);
    }

    function stepReleaseJob(uint256 seed) external {
        (bytes32 id, JobMarket.Job memory job) = _job(seed);
        if (job.status != JobMarket.Status.Settled && job.status != JobMarket.Status.Disputed) return;
        if (block.timestamp < job.releasableAt) return;
        market.releaseJob(id);
    }

    function stepRefundJob(uint256 seed, bool declined) external {
        (bytes32 id, JobMarket.Job memory job) = _job(seed);
        if (job.status == JobMarket.Status.Open && declined) {
            vm.prank(operator);
            market.declineJob(id);
        } else if (
            job.status == JobMarket.Status.Rejected
                || (job.status == JobMarket.Status.Open && block.timestamp >= job.refundableAt)
        ) {
            if (job.refundableAt != 0) market.refundJob(id);
        }
    }

    // Revenue

    function stepClaim(uint256 seed, uint256 amount) external {
        uint256 available = splitter.holderBalance(poolId);
        if (available == 0) return;
        address holder = _actor(seed);
        allocated[holder] += bound(amount, 1, available);
        vm.mockCall(
            address(verifier),
            abi.encodeCall(verifier.finalAllocationRoot, (0)),
            abi.encode(_singleLeafRoot(splitter.hashAllocation(poolId, holder, allocated[holder])))
        );
        vm.prank(holder);
        splitter.claim(0, poolId, allocated[holder], 0, 1, new bytes32[](0));
    }

    function stepWithdrawRevenue(bool toTreasury) external {
        if (toTreasury) {
            if (splitter.treasuryBalance() != 0) splitter.withdrawTreasury();
        } else if (splitter.operatorBalance(operator) != 0) {
            vm.prank(operator);
            splitter.withdrawOperator(payable(operator));
        }
    }

    // Stake

    function stepStake(uint96 amount) external {
        amount = uint96(bound(amount, 1, 10 ether));
        vm.deal(operator, operator.balance + amount);
        vm.prank(operator);
        staking.deposit{value: amount}();
    }

    function stepUnstake(uint128 amount) external {
        (uint128 bonded,,,) = staking.stakes(operator);
        if (bonded == 0) return;
        vm.prank(operator);
        staking.requestWithdrawal(uint128(bound(amount, 1, bonded)));
    }

    function stepWithdrawStake() external {
        (, uint128 unbonding, uint64 withdrawableAt, uint32 openCases) = staking.stakes(operator);
        if (unbonding == 0 || openCases != 0 || block.timestamp < withdrawableAt) return;
        vm.prank(operator);
        staking.withdraw(payable(operator));
    }

    function stepSlash(uint128 amount) external {
        uint256 total = staking.totalStake();
        if (total == 0) return;
        vm.prank(slasher);
        staking.proposeSlash(
            operator, OperatorStaking.SlashReason.MissedDeadline, uint128(bound(amount, 1, total)), "evidence"
        );
    }

    function stepFinishSlash(uint256 seed, uint8 choice) external {
        uint256 count = staking.slashCaseCount();
        if (count == 0) return;
        uint256 id = bound(seed, 1, count);
        (,, uint64 phaseEndsAt,, OperatorStaking.CaseStatus status,) = staking.slashCases(id);
        bool over = block.timestamp >= phaseEndsAt;
        if (status == OperatorStaking.CaseStatus.Upheld) {
            staking.executeSlash(id);
        } else if (status == OperatorStaking.CaseStatus.Proposed) {
            if (over) {
                staking.executeSlash(id);
            } else if (choice % 2 == 0) {
                vm.prank(operator);
                staking.contestSlash(id, "statement");
            }
        } else if (status == OperatorStaking.CaseStatus.Contested) {
            if (over) {
                staking.dismissSlash(id);
            } else {
                vm.prank(arbiter);
                staking.resolveSlash(id, choice % 2 == 0);
            }
        }
    }

    // Pool

    function stepBuy(uint256 seed, uint96 amount) external {
        // 5 ETH would buy the whole inventory of this curve.
        uint256 room = 4.9 ether - curve.reserveWeth();
        if (room < 0.001 ether) return;
        amount = uint96(bound(amount, 0.0001 ether, room));
        address trader = _actor(seed);
        vm.deal(trader, trader.balance + amount);
        _attest(custody);
        vm.prank(trader);
        router.buy{value: amount}(curve, 0, block.timestamp);
    }

    function stepSell(uint256 seed, uint256 amount) external {
        address trader = _actor(seed);
        uint256 balance = rune.balanceOf(trader);
        if (balance < 1e6) return;
        amount = bound(amount, 1e6, balance);
        _attest(custody);
        vm.startPrank(trader);
        rune.approve(address(router), amount);
        router.sell(curve, amount, 0, block.timestamp);
        vm.stopPrank();
    }

    function stepBridge(uint256 seed, uint128 amount, bool inbound) external {
        address user = _actor(seed);
        if (inbound) {
            uint256 room = rune.maximumSupply() - rune.totalSupply();
            if (room == 0) return;
            amount = uint128(bound(amount, 1, room));
            // Units that left custody come back first; the rest was never paid out.
            uint256 needed = rune.totalSupply() + amount;
            if (needed > custody) custody = uint128(needed);
            _attest(custody);
            vm.prank(bridgeAttestor);
            bridge.mintDeposit(address(rune), user, "txid", uint32(++deposits), amount);
        } else {
            uint256 balance = rune.balanceOf(user);
            (uint64 windowStartedAt, uint128 used) = bridge.usage(address(rune));
            uint256 limit = SUPPLY / 50;
            if (block.timestamp < windowStartedAt + 1 days) limit -= used;
            if (limit > SUPPLY / 100) limit = SUPPLY / 100;
            if (balance < limit) limit = balance;
            if (limit == 0) return;
            amount = uint128(bound(amount, 1, limit));
            vm.startPrank(user);
            rune.approve(address(bridge), amount);
            bridge.requestWithdrawal(address(rune), amount, abi.encodePacked(hex"0014", bytes20("key hash")));
            vm.stopPrank();
            custody -= amount;
        }
    }

    function stepWait(uint32 duration) external {
        vm.warp(block.timestamp + bound(duration, 1, 5 days));
    }

    // Helpers

    function _actor(uint256 seed) private pure returns (address) {
        return address(uint160(uint256(sha256(abi.encode("actor", seed % ACTORS)))));
    }

    function _job(uint256 seed) private view returns (bytes32 id, JobMarket.Job memory job) {
        if (jobIds.length == 0) return (id, job);
        id = jobIds[seed % jobIds.length];
        job = market.getJob(id);
    }

    function _singleLeafRoot(bytes32 leaf) private pure returns (bytes32) {
        return sha256(abi.encodePacked(bytes1(0x02), uint256(1), sha256(abi.encodePacked(bytes1(0x00), leaf))));
    }
}
