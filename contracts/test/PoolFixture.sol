// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {UpgradeableBeacon} from "@openzeppelin/contracts/proxy/beacon/UpgradeableBeacon.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {BitcoinBridgeGateway} from "../src/BitcoinBridgeGateway.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {EthTradeRouter} from "../src/EthTradeRouter.sol";
import {PoolFactory} from "../src/PoolFactory.sol";
import {RuneReserveRegistry} from "../src/RuneReserveRegistry.sol";
import {WrappedRune} from "../src/WrappedRune.sol";
import {IWETH} from "../src/interfaces/IWETH.sol";
import {ProtocolFixture} from "./ProtocolFixture.sol";

/// Same behaviour as WETH9, which is already deployed on Robinhood Chain.
contract TestWeth is ERC20("Wrapped Ether", "WETH") {
    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _burn(msg.sender, amount);
        (bool sent,) = msg.sender.call{value: amount}("");
        require(sent);
    }
}

/// @notice Adds the pool contracts and one Rune whose reserve can be attested.
abstract contract PoolFixture is ProtocolFixture {
    uint64 internal constant RUNE_BLOCK = 840_000;
    uint32 internal constant RUNE_TRANSACTION = 7;
    uint128 internal constant SUPPLY = 1_000_000_000e6;
    uint32 internal constant LIFETIME = 1 hours;
    uint32 internal constant BRIDGE_DELAY = 1 days;

    address internal activator = makeAddr("activator");
    address internal reserveAttestor = makeAddr("reserve attestor");
    address internal bridgeAttestor = makeAddr("bridge attestor");
    address internal alice = makeAddr("alice");

    IWETH internal weth;
    RuneReserveRegistry internal reserves;
    BitcoinBridgeGateway internal bridge;
    PoolFactory internal factory;
    EthTradeRouter internal router;
    bytes32 internal runeKey;
    uint64 internal sequence;

    function setUp() public virtual override {
        super.setUp();
        weth = IWETH(address(new TestWeth()));
        reserves = RuneReserveRegistry(
            _proxy(
                address(new RuneReserveRegistry()),
                abi.encodeCall(RuneReserveRegistry.initialize, (timelock, guardian, reserveAttestor, LIFETIME))
            )
        );
        // The timelock grants the registrar role below, because the factory address is not known yet.
        bridge = BitcoinBridgeGateway(
            _proxy(
                address(new BitcoinBridgeGateway()),
                abi.encodeCall(
                    BitcoinBridgeGateway.initialize, (timelock, guardian, bridgeAttestor, timelock, BRIDGE_DELAY)
                )
            )
        );
        factory = PoolFactory(_deployFactory());
        bytes32 registrar = bridge.REGISTRAR_ROLE();
        vm.prank(timelock);
        bridge.grantRole(registrar, address(factory));
        router = new EthTradeRouter(factory, weth);
        runeKey = factory.runeKeyOf(RUNE_BLOCK, RUNE_TRANSACTION);
        vm.deal(alice, 100 ether);
    }

    function _proxy(address implementation, bytes memory data) internal returns (address) {
        return address(new TransparentUpgradeableProxy(implementation, timelock, data));
    }

    function _terms() internal pure returns (PoolFactory.Terms memory) {
        return PoolFactory.Terms({
            supply: SUPPLY,
            virtualWeth: 1.5 ether,
            virtualRune: 300_000_000e6,
            bridgePerWithdrawal: SUPPLY / 100,
            bridgePerDay: SUPPLY / 50,
            feeBps: 100,
            divisibility: 6
        });
    }

    function _deployFactory() internal returns (address) {
        PoolFactory.Contracts memory contracts = PoolFactory.Contracts({
            eligibility: staking,
            reserveRegistry: reserves,
            bridge: bridge,
            weth: weth,
            runeBeacon: address(new UpgradeableBeacon(address(new WrappedRune()), timelock)),
            curveBeacon: address(new UpgradeableBeacon(address(new BondingCurve()), timelock))
        });
        bytes32[] memory templates = new bytes32[](1);
        templates[0] = TEMPLATE;
        return _proxy(
            address(new PoolFactory()),
            abi.encodeCall(
                PoolFactory.initialize,
                (timelock, guardian, activator, treasury, 10 ether, contracts, _terms(), templates)
            )
        );
    }

    function _create() internal returns (bytes32) {
        vm.prank(operator);
        return factory.createPool("Test pool", "SHARDSTESTPOOL", TEMPLATE);
    }

    function _attest(uint128 reserve) internal {
        vm.prank(reserveAttestor);
        reserves.attest(runeKey, ++sequence, reserve, RUNE_BLOCK + 6, "block hash", "proof");
    }

    function _activate(bytes32 id) internal returns (WrappedRune, BondingCurve) {
        vm.prank(activator);
        (address rune, address curve) = factory.activatePool(id, RUNE_BLOCK, RUNE_TRANSACTION);
        return (WrappedRune(rune), BondingCurve(curve));
    }

    function _launch() internal returns (WrappedRune, BondingCurve) {
        bytes32 id = _create();
        _attest(SUPPLY);
        return _activate(id);
    }

    function _assertSolvent(WrappedRune rune, BondingCurve curve) internal view {
        assertGe(weth.balanceOf(address(curve)), curve.reserveWeth());
        assertGe(rune.balanceOf(address(curve)), curve.reserveRune());
    }
}
