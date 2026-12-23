// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {PQEpochVerifier} from "../src/PQEpochVerifier.sol";
import {RevenueSplitter} from "../src/RevenueSplitter.sol";
import {ProtocolFixture} from "./ProtocolFixture.sol";

contract JobSettlementTest is ProtocolFixture {
    bytes32[] private jobIds;

    function setUp() public override {
        super.setUp();
        for (uint256 number = 1; number <= 4; number++) {
            jobIds.push(_submit(number));
        }
    }

    // From escrow to claim

    function test_PaysOperatorHoldersAndTreasuryAcrossTwoEpochs() public {
        assertEq(address(market).balance, 4 * PAYMENT);
        _finalizeEpoch(0);
        for (uint256 i = 0; i < 3; i++) {
            assertEq(_settle(0, i), jobIds[i]);
        }
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TooEarly.selector, uint64(block.timestamp) + DISPUTE));
        market.releaseJob(jobIds[0]);

        vm.warp(block.timestamp + DISPUTE);
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(anyone);
            market.releaseJob(jobIds[i]);
        }
        assertEq(market.totalEscrow(), PAYMENT);
        assertEq(splitter.operatorBalance(operator), 2.1 ether);
        assertEq(splitter.holderBalance(poolId), 0.6 ether);
        assertEq(splitter.treasuryBalance(), 0.3 ether);

        (address first, uint256 amount) = _claim(0, 0);
        assertEq(amount, 0.1 ether);
        assertEq(first.balance, 0.1 ether);

        // The second holder skips epoch 0 and still gets everything from the newest proof.
        _finalizeEpoch(1);
        _settle(1, 0);
        vm.warp(block.timestamp + DISPUTE);
        market.releaseJob(jobIds[3]);
        (, amount) = _claim(1, 0);
        assertEq(amount, 0.15 ether);
        (, amount) = _claim(1, 1);
        assertEq(amount, 0.35 ether);
        assertEq(splitter.holderBalance(poolId), 0.2 ether);

        vm.prank(operator);
        splitter.withdrawOperator(payable(operator));
        splitter.withdrawTreasury();
        assertEq(treasury.balance, 0.4 ether);
        assertEq(address(splitter).balance, splitter.holderBalance(poolId));
        assertEq(address(market).balance, 0);
    }

    function test_ClaimCannotBeRepeatedOrMadeByAnotherAccount() public {
        _finalizeEpoch(0);
        _settle(0, 0);
        vm.warp(block.timestamp + DISPUTE);
        market.releaseJob(jobIds[0]);
        _claim(0, 0);

        string memory base = _path(0, "allocations[0].");
        address holder = vm.parseJsonAddress(json, string.concat(base, "holder"));
        bytes32[] memory siblings = vm.parseJsonBytes32Array(json, string.concat(base, "proof.siblings"));
        vm.prank(holder);
        vm.expectRevert(RevenueSplitter.NothingToClaim.selector);
        splitter.claim(0, poolId, 0.1 ether, 0, 2, siblings);
        vm.prank(anyone);
        vm.expectRevert(RevenueSplitter.InvalidProof.selector);
        splitter.claim(0, poolId, 0.1 ether, 0, 2, siblings);

        // Only one job was released, so the pool holds 0.1 ETH and cannot pay a 0.3 ETH allocation.
        base = _path(0, "allocations[1].");
        holder = vm.parseJsonAddress(json, string.concat(base, "holder"));
        siblings = vm.parseJsonBytes32Array(json, string.concat(base, "proof.siblings"));
        vm.prank(holder);
        vm.expectRevert(abi.encodeWithSelector(RevenueSplitter.HolderBalanceExceeded.selector, 0.1 ether));
        splitter.claim(0, poolId, 0.3 ether, 1, 2, siblings);
    }

    function testFuzz_SplitAlwaysAddsUp(uint96 payment, uint16 operatorBps, uint16 holderBps) public {
        operatorBps = uint16(bound(operatorBps, 0, 10_000));
        holderBps = uint16(bound(holderBps, 0, 10_000 - operatorBps));
        vm.prank(timelock);
        splitter.setShares(RevenueSplitter.Shares(operatorBps, holderBps, 10_000 - operatorBps - holderBps));
        vm.deal(address(market), payment);
        vm.prank(address(market));
        splitter.distribute{value: payment}(jobIds[0], poolId, operator);
        assertEq(splitter.operatorBalance(operator) + splitter.holderBalance(poolId) + splitter.treasuryBalance(), payment);
    }

    function test_OnlyJobMarketAddsRevenue() public {
        vm.deal(anyone, 1 ether);
        vm.prank(anyone);
        vm.expectRevert();
        splitter.distribute{value: 1 ether}(jobIds[0], poolId, operator);
    }

    // Settlement

    function test_RejectsChangedReceiptAndOtherJob() public {
        _finalizeEpoch(0);
        (bytes32 jobId, JobMarket.Receipt memory receipt, JobMarket.Proof memory proof) = _receipt(0, 0);
        receipt.gpuSeconds += 1;
        vm.expectRevert(JobMarket.InvalidProof.selector);
        market.settleJob(jobId, receipt, proof);
        receipt.gpuSeconds -= 1;
        vm.expectRevert(JobMarket.InvalidProof.selector);
        market.settleJob(jobIds[1], receipt, proof);

        market.settleJob(jobId, receipt, proof);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.InvalidJobState.selector, jobId, JobMarket.Status.Settled));
        market.settleJob(jobId, receipt, proof);
    }

    function test_SettlementWaitsForFinalEpoch() public {
        _submitEpoch(0);
        (bytes32 jobId, JobMarket.Receipt memory receipt, JobMarket.Proof memory proof) = _receipt(0, 0);
        vm.expectRevert(abi.encodeWithSelector(PQEpochVerifier.EpochNotFinal.selector, uint64(0)));
        market.settleJob(jobId, receipt, proof);
        vm.prank(guardian);
        verifier.cancelEpoch(0);
        vm.warp(block.timestamp + CHALLENGE);
        vm.expectRevert(abi.encodeWithSelector(PQEpochVerifier.EpochNotFinal.selector, uint64(0)));
        market.settleJob(jobId, receipt, proof);
    }

    // Refunds and disputes

    function test_RefundsAfterReviewPeriodWithoutReceipt() public {
        JobMarket.Job memory job = market.getJob(jobIds[0]);
        assertEq(job.refundableAt, submittedAt + EXECUTION + SETTLEMENT);
        vm.warp(job.refundableAt - 1);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TooEarly.selector, job.refundableAt));
        market.refundJob(jobIds[0]);

        vm.warp(job.refundableAt);
        uint256 before = client.balance;
        vm.prank(anyone);
        market.refundJob(jobIds[0]);
        assertEq(client.balance, before + PAYMENT);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.InvalidJobState.selector, jobIds[0], JobMarket.Status.Refunded));
        market.refundJob(jobIds[0]);
    }

    function test_RefundToClientThatRejectsEthBecomesCredit() public {
        vm.etch(client, hex"5f5ffd"); // PUSH0 PUSH0 REVERT
        vm.prank(operator);
        market.declineJob(jobIds[0]);
        assertEq(market.credit(client), PAYMENT);
        assertEq(address(market).balance, market.totalEscrow() + market.totalCredit());
        vm.prank(client);
        market.withdrawCredit(payable(anyone));
        assertEq(anyone.balance, PAYMENT);
        assertEq(market.totalCredit(), 0);
    }

    function test_OnlyOperatorDeclines() public {
        vm.prank(anyone);
        vm.expectRevert(JobMarket.NotOperator.selector);
        market.declineJob(jobIds[0]);
    }

    function test_ArbiterDecidesDispute() public {
        _finalizeEpoch(0);
        _settle(0, 0);
        _settle(0, 1);
        vm.prank(anyone);
        vm.expectRevert(JobMarket.NotClient.selector);
        market.disputeJob(jobIds[0], "evidence");
        vm.startPrank(client);
        market.disputeJob(jobIds[0], "evidence");
        market.disputeJob(jobIds[1], "evidence");
        vm.stopPrank();

        vm.startPrank(arbiter);
        market.resolveDispute(jobIds[0], true);
        market.resolveDispute(jobIds[1], false);
        vm.stopPrank();
        uint256 before = client.balance;
        market.refundJob(jobIds[0]);
        assertEq(client.balance, before + PAYMENT);
        market.releaseJob(jobIds[1]);
        assertEq(address(splitter).balance, PAYMENT);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.InvalidJobState.selector, jobIds[0], JobMarket.Status.Refunded));
        market.releaseJob(jobIds[0]);
    }

    function test_UndecidedDisputeReleasesAfterResolutionPeriod() public {
        _finalizeEpoch(0);
        _settle(0, 0);
        vm.prank(client);
        market.disputeJob(jobIds[0], "evidence");
        uint64 resolveBy = uint64(block.timestamp) + RESOLUTION;
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TooEarly.selector, resolveBy));
        market.releaseJob(jobIds[0]);
        vm.warp(resolveBy);
        vm.prank(arbiter);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TooLate.selector, resolveBy));
        market.resolveDispute(jobIds[0], true);
        market.releaseJob(jobIds[0]);
        assertEq(address(splitter).balance, PAYMENT);
    }

    function test_DisputeEndsWithDisputePeriod() public {
        _finalizeEpoch(0);
        _settle(0, 0);
        vm.warp(block.timestamp + DISPUTE);
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TooLate.selector, uint64(block.timestamp)));
        market.disputeJob(jobIds[0], "evidence");
    }

    // Submission

    function test_SubmitChecksPoolOperatorAndPayment() public {
        vm.startPrank(client);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.PaymentTooLow.selector, 0.01 ether));
        market.submitJob{value: 0.001 ether}(poolId, TEMPLATE, "payload", "uri");
        vm.expectRevert(abi.encodeWithSelector(JobMarket.PoolNotActive.selector, bytes32("other")));
        market.submitJob{value: PAYMENT}("other", TEMPLATE, "payload", "uri");
        vm.expectRevert(abi.encodeWithSelector(JobMarket.TemplateMismatch.selector, TEMPLATE));
        market.submitJob{value: PAYMENT}(poolId, "robot-sim", "payload", "uri");
        vm.stopPrank();

        vm.prank(operator);
        staking.requestWithdrawal(6 ether);
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.OperatorNotEligible.selector, operator));
        market.submitJob{value: PAYMENT}(poolId, TEMPLATE, "payload", "uri");
    }

    function test_NewPeriodsDoNotChangePaidJobs() public {
        vm.prank(timelock);
        market.setParameters(JobMarket.Parameters(1 ether, 1, 1, 1, 1));
        assertEq(market.getJob(jobIds[0]).refundableAt, submittedAt + EXECUTION + SETTLEMENT);
    }

    function test_PauseStopsPayoutsButNotDisputes() public {
        _finalizeEpoch(0);
        _settle(0, 0);
        vm.prank(guardian);
        market.pause();
        vm.prank(client);
        market.disputeJob(jobIds[0], "evidence");
        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        market.releaseJob(jobIds[0]);
    }

    // Epochs

    function test_EpochNeedsBothSignaturesInOrder() public {
        uint64 closedAt = uint64(vm.parseJsonUint(json, _path(0, "closedAt")));
        bytes32 receiptRoot = vm.parseJsonBytes32(json, _path(0, "receiptRoot"));
        bytes32 allocationRoot = vm.parseJsonBytes32(json, _path(0, "allocationRoot"));
        bytes memory mldsa = vm.parseJsonBytes(json, _path(0, "signature.mldsa"));
        bytes memory ecdsa = vm.parseJsonBytes(json, _path(0, "signature.ecdsa"));
        vm.expectRevert(PQEpochVerifier.InvalidClosingTime.selector);
        verifier.submitEpoch(0, closedAt, receiptRoot, allocationRoot, mldsa, ecdsa);
        vm.warp(closedAt);
        vm.expectRevert(abi.encodeWithSelector(PQEpochVerifier.UnexpectedEpoch.selector, uint64(0)));
        verifier.submitEpoch(1, closedAt, receiptRoot, allocationRoot, mldsa, ecdsa);
        vm.expectRevert(PQEpochVerifier.InvalidEcdsaSignature.selector);
        verifier.submitEpoch(0, closedAt, receiptRoot, bytes32(0), mldsa, ecdsa);

        mldsa[100] ^= 0x01;
        vm.expectRevert(PQEpochVerifier.InvalidMldsaSignature.selector);
        verifier.submitEpoch(0, closedAt, receiptRoot, allocationRoot, mldsa, ecdsa);
        mldsa[100] ^= 0x01;
        uint256 gasBefore = gasleft();
        verifier.submitEpoch(0, closedAt, receiptRoot, allocationRoot, mldsa, ecdsa);
        emit log_named_uint("submitEpoch execution gas", gasBefore - gasleft());
        vm.expectRevert(abi.encodeWithSelector(PQEpochVerifier.UnexpectedEpoch.selector, uint64(1)));
        verifier.submitEpoch(0, closedAt, receiptRoot, allocationRoot, mldsa, ecdsa);
    }

    function test_GuardianCannotCancelFinalEpoch() public {
        _finalizeEpoch(0);
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSelector(PQEpochVerifier.EpochNotCancellable.selector, uint64(0)));
        verifier.cancelEpoch(0);
    }
}
