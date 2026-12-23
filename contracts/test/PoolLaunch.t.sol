// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {BitcoinBridgeGateway} from "../src/BitcoinBridgeGateway.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {EthTradeRouter} from "../src/EthTradeRouter.sol";
import {PoolFactory} from "../src/PoolFactory.sol";
import {RuneReserveRegistry} from "../src/RuneReserveRegistry.sol";
import {WrappedRune} from "../src/WrappedRune.sol";
import {PoolFixture} from "./PoolFixture.sol";

contract PoolLaunchTest is PoolFixture {
    // Launch

    function test_TwoStepLaunchNeedsFullBacking() public {
        bytes32 id = _create();
        (address poolOperator, bytes32 template, bool active) = factory.jobPool(id);
        assertEq(poolOperator, operator);
        assertEq(template, TEMPLATE);
        assertFalse(active);

        vm.startPrank(activator);
        vm.expectRevert(WrappedRune.BackingUnavailable.selector);
        factory.activatePool(id, RUNE_BLOCK, RUNE_TRANSACTION);
        vm.stopPrank();
        _attest(SUPPLY - 1);
        vm.prank(activator);
        vm.expectRevert(WrappedRune.BackingUnavailable.selector);
        factory.activatePool(id, RUNE_BLOCK, RUNE_TRANSACTION);

        _attest(SUPPLY);
        (WrappedRune rune, BondingCurve curve) = _activate(id);
        (,, active) = factory.jobPool(id);
        assertTrue(active);
        assertEq(rune.balanceOf(address(curve)), SUPPLY);
        assertEq(rune.totalSupply(), SUPPLY);
        assertEq(rune.symbol(), "SHARDSTESTPOOL");
        assertEq(rune.decimals(), 6);
    }

    function test_RuneAndTickerAreUsedOnce() public {
        _launch();
        vm.prank(operator);
        vm.expectRevert();
        factory.createPool("Other", "SHARDSTESTPOOL", TEMPLATE);
        vm.prank(operator);
        bytes32 second = factory.createPool("Other", "OTHERPOOL", TEMPLATE);
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(PoolFactory.PoolAlreadyRequested.selector, second));
        factory.createPool("Third", "THIRDPOOL", TEMPLATE);
        vm.prank(activator);
        vm.expectRevert();
        factory.activatePool(second, RUNE_BLOCK, RUNE_TRANSACTION);
    }

    function test_CancelledRequestFreesOperatorAndTicker() public {
        bytes32 id = _create();
        vm.prank(activator);
        factory.cancelPool(id, "etch failed");
        assertTrue(_create() != id);
        vm.prank(activator);
        vm.expectRevert(
            abi.encodeWithSelector(PoolFactory.InvalidPoolState.selector, id, PoolFactory.Status.Cancelled)
        );
        factory.activatePool(id, RUNE_BLOCK, RUNE_TRANSACTION);
    }

    function test_CreateRejectsBadInput() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(PoolFactory.OperatorNotEligible.selector, alice));
        factory.createPool("Pool", "POOL", TEMPLATE);
        vm.startPrank(operator);
        vm.expectRevert(PoolFactory.InvalidTicker.selector);
        factory.createPool("Pool", "Pool1", TEMPLATE);
        vm.expectRevert(PoolFactory.InvalidName.selector);
        factory.createPool("", "POOL", TEMPLATE);
        vm.expectRevert(abi.encodeWithSelector(PoolFactory.TemplateNotEnabled.selector, bytes32("other")));
        factory.createPool("Pool", "POOL", "other");
        vm.stopPrank();
    }

    function test_NewTermsDoNotChangeRequestedPool() public {
        bytes32 id = _create();
        PoolFactory.Terms memory changed = _terms();
        changed.supply = 1e6;
        vm.prank(timelock);
        factory.setTerms(changed);
        assertEq(factory.getPool(id).terms.supply, SUPPLY);
    }

    // Trading

    function test_RouterBuysAndSellsWithEth() public {
        (WrappedRune rune, BondingCurve curve) = _launch();
        uint256 quoted = curve.quoteBuy(1 ether).output;
        vm.startPrank(alice);
        assertEq(router.buy{value: 1 ether}(curve, quoted, block.timestamp), quoted);
        assertEq(rune.balanceOf(alice), quoted);
        assertEq(weth.balanceOf(treasury), 0.01 ether);
        _assertSolvent(rune, curve);

        uint256 before = alice.balance;
        uint256 expected = curve.quoteSell(quoted).output;
        rune.approve(address(router), quoted);
        router.sell(curve, quoted, expected, block.timestamp);
        vm.stopPrank();
        assertEq(alice.balance, before + expected);
        assertEq(rune.balanceOf(address(curve)), SUPPLY);
        assertEq(weth.balanceOf(address(router)) + rune.balanceOf(address(router)) + address(router).balance, 0);
        _assertSolvent(rune, curve);
    }

    /// Buying and selling back never earns anything, and the curve can pay everybody.
    function testFuzz_RoundTripNeverProfits(uint96 first, uint96 second) public {
        // Together below the 5 ETH that would buy the whole inventory.
        first = uint96(bound(first, 0.0001 ether, 2.4 ether));
        second = uint96(bound(second, 0.0001 ether, 2.4 ether));
        (WrappedRune rune, BondingCurve curve) = _launch();
        vm.deal(anyone, 10 ether);
        vm.prank(alice);
        uint256 aliceRune = router.buy{value: first}(curve, 0, block.timestamp);
        vm.prank(anyone);
        uint256 otherRune = router.buy{value: second}(curve, 0, block.timestamp);
        vm.startPrank(anyone);
        rune.approve(address(router), otherRune);
        router.sell(curve, otherRune, 0, block.timestamp);
        vm.stopPrank();
        vm.startPrank(alice);
        rune.approve(address(router), aliceRune);
        router.sell(curve, aliceRune, 0, block.timestamp);
        vm.stopPrank();
        assertLe(alice.balance, 100 ether);
        assertLe(anyone.balance, 10 ether);
        assertEq(curve.reserveRune(), SUPPLY);
        _assertSolvent(rune, curve);
    }

    function test_TradeChecks() public {
        (, BondingCurve curve) = _launch();
        vm.startPrank(alice);
        vm.expectRevert(BondingCurve.DeadlinePassed.selector);
        router.buy{value: 1 ether}(curve, 0, block.timestamp - 1);
        uint256 output = curve.quoteBuy(1 ether).output;
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.SlippageExceeded.selector, output));
        router.buy{value: 1 ether}(curve, output + 1, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(BondingCurve.ReserveLimitReached.selector, 10 ether));
        router.buy{value: 11 ether}(curve, 0, block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(EthTradeRouter.UnknownCurve.selector, alice));
        router.buy{value: 1 ether}(BondingCurve(alice), 0, block.timestamp);
        vm.stopPrank();
    }

    function test_StaleOrLowReserveStopsTrading() public {
        (, BondingCurve curve) = _launch();
        vm.warp(block.timestamp + LIFETIME);
        vm.startPrank(alice);
        vm.expectRevert(BondingCurve.BackingUnavailable.selector);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);
        vm.stopPrank();
        _attest(SUPPLY);
        vm.prank(alice);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);

        vm.prank(guardian);
        reserves.invalidate(runeKey, "reason");
        vm.prank(alice);
        vm.expectRevert(BondingCurve.BackingUnavailable.selector);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);
        _attest(SUPPLY - 1);
        vm.prank(alice);
        vm.expectRevert(BondingCurve.BackingUnavailable.selector);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);
    }

    function test_AttestationCannotBeReplayed() public {
        _attest(SUPPLY);
        vm.prank(reserveAttestor);
        vm.expectRevert(abi.encodeWithSelector(RuneReserveRegistry.UnexpectedSequence.selector, uint64(2)));
        reserves.attest(runeKey, 1, SUPPLY, RUNE_BLOCK, "block hash", "proof");
    }

    // Bridge

    function test_BridgeOutAndBackIn() public {
        (WrappedRune rune, BondingCurve curve) = _launch();
        vm.startPrank(alice);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);
        uint128 amount = SUPPLY / 100;
        bytes memory script = abi.encodePacked(hex"5120", bytes32("taproot key"));
        rune.approve(address(bridge), type(uint256).max);
        vm.expectRevert(BitcoinBridgeGateway.InvalidBitcoinScript.selector);
        bridge.requestWithdrawal(address(rune), amount, hex"76a914");
        vm.expectRevert(abi.encodeWithSelector(BitcoinBridgeGateway.LimitExceeded.selector, uint256(amount)));
        bridge.requestWithdrawal(address(rune), amount + 1, script);
        bridge.requestWithdrawal(address(rune), amount, script);
        bridge.requestWithdrawal(address(rune), amount, script);
        vm.expectRevert(abi.encodeWithSelector(BitcoinBridgeGateway.LimitExceeded.selector, 0));
        bridge.requestWithdrawal(address(rune), 1, script);
        vm.stopPrank();
        assertEq(rune.totalSupply(), SUPPLY - 2 * amount);

        // Custody paid out, so the reserve is lower. A deposit can be minted only after the reserve grows again.
        _attest(SUPPLY - 2 * amount);
        vm.startPrank(bridgeAttestor);
        vm.expectRevert(WrappedRune.BackingUnavailable.selector);
        bridge.mintDeposit(address(rune), alice, "txid", 0, amount);
        vm.stopPrank();
        _attest(SUPPLY - amount);
        vm.startPrank(bridgeAttestor);
        bytes32 depositId = bridge.mintDeposit(address(rune), alice, "txid", 0, amount);
        vm.expectRevert(abi.encodeWithSelector(BitcoinBridgeGateway.DepositAlreadyUsed.selector, depositId));
        bridge.mintDeposit(address(rune), anyone, "txid", 0, amount);
        vm.stopPrank();
        assertEq(rune.totalSupply(), SUPPLY - amount);
    }

    // Governance

    function test_PausedRuneCannotMove() public {
        (WrappedRune rune, BondingCurve curve) = _launch();
        vm.prank(guardian);
        rune.pause();
        vm.prank(alice);
        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        router.buy{value: 1 ether}(curve, 0, block.timestamp);
    }

    function test_OnlyRolesActivateAndMint() public {
        bytes32 id = _create();
        _attest(SUPPLY);
        vm.prank(operator);
        vm.expectRevert();
        factory.activatePool(id, RUNE_BLOCK, RUNE_TRANSACTION);
        (WrappedRune rune,) = _activate(id);
        vm.prank(address(factory));
        vm.expectRevert();
        rune.mint(alice, 1);
        vm.expectRevert();
        rune.initialize(
            WrappedRune.Configuration(anyone, anyone, anyone, reserves, "", "", bytes32(0), 1, 0)
        );
    }
}
