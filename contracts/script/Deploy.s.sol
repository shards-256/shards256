// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC7913SignatureVerifier} from "@openzeppelin/contracts/interfaces/IERC7913.sol";
import {UpgradeableBeacon} from "@openzeppelin/contracts/proxy/beacon/UpgradeableBeacon.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {ZKNOX_dilithium} from "ethdilithium/ZKNOX_dilithium.sol";
import {Script, VmSafe} from "forge-std/Script.sol";
import {BitcoinBridgeGateway} from "../src/BitcoinBridgeGateway.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {EthTradeRouter} from "../src/EthTradeRouter.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {OperatorRegistry} from "../src/OperatorRegistry.sol";
import {OperatorStaking} from "../src/OperatorStaking.sol";
import {PoolFactory} from "../src/PoolFactory.sol";
import {PQEpochVerifier} from "../src/PQEpochVerifier.sol";
import {RevenueSplitter} from "../src/RevenueSplitter.sol";
import {RuneReserveRegistry} from "../src/RuneReserveRegistry.sol";
import {WrappedRune} from "../src/WrappedRune.sol";
import {ProtocolTimelock} from "../src/governance/ProtocolTimelock.sol";
import {IWETH} from "../src/interfaces/IWETH.sol";

/// @notice Deploys the whole protocol. Run it through script/deploy.ts, which validates the environment first. Every
/// value comes from the environment, and a missing one stops the script. The deployer keeps no role.
contract Deploy is Script {
    address private deployer;
    address private guardian;
    address private treasury;

    ProtocolTimelock private timelock;
    OperatorRegistry private registry;
    OperatorStaking private staking;
    PQEpochVerifier private verifier;
    RuneReserveRegistry private reserves;
    BitcoinBridgeGateway private bridge;
    PoolFactory private factory;
    RevenueSplitter private splitter;
    JobMarket private market;
    EthTradeRouter private router;

    error UnexpectedChain(uint256 actual);
    error UnexpectedAddress(address expected, address actual);
    error NotWeth(address token);

    function run() external {
        if (block.chainid != vm.envUint("CHAIN_ID")) revert UnexpectedChain(block.chainid);
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        deployer = vm.addr(deployerKey);
        guardian = vm.envAddress("GUARDIAN_ADDRESS");
        treasury = vm.envAddress("TREASURY_ADDRESS");
        address weth = vm.envAddress("WETH_ADDRESS");
        if (keccak256(bytes(IERC20Metadata(weth).symbol())) != keccak256("WETH")) revert NotWeth(weth);

        vm.startBroadcast(deployerKey);
        timelock =
            new ProtocolTimelock(vm.envUint("TIMELOCK_DELAY_SECONDS"), vm.envAddress("GOVERNANCE_MULTISIG_ADDRESS"));
        _deployOperators();
        _deployVerifier();
        _deployPools(weth);
        _deployJobs();
        router = new EthTradeRouter(factory, IWETH(weth));
        vm.stopBroadcast();

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) _writeAddresses();
    }

    function _deployOperators() private {
        registry = OperatorRegistry(
            _proxy(
                address(new OperatorRegistry()),
                abi.encodeCall(
                    OperatorRegistry.initialize,
                    (address(timelock), guardian, vm.envAddress("OPERATOR_APPROVER_ADDRESS"))
                )
            )
        );
        OperatorStaking.Parameters memory parameters = OperatorStaking.Parameters({
            minimumStake: _uint128("STAKING_MINIMUM_WEI"),
            unbondingPeriod: _uint32("STAKING_UNBONDING_SECONDS"),
            contestPeriod: _uint32("STAKING_CONTEST_SECONDS"),
            resolutionPeriod: _uint32("STAKING_RESOLUTION_SECONDS")
        });
        staking = OperatorStaking(
            _proxy(
                address(new OperatorStaking()),
                abi.encodeCall(
                    OperatorStaking.initialize,
                    (
                        address(timelock),
                        guardian,
                        vm.envAddress("SLASHER_ADDRESS"),
                        vm.envAddress("ARBITER_ADDRESS"),
                        registry,
                        treasury,
                        parameters
                    )
                )
            )
        );
    }

    function _deployVerifier() private {
        ZKNOX_dilithium mldsa = new ZKNOX_dilithium();
        // The key is stored in its own contract. A transaction cannot return a value, so read the address first.
        address keyStore = vm.computeCreateAddress(address(mldsa), 1);
        mldsa.setKey(vm.envBytes("EPOCH_MLDSA_VERIFIER_KEY"));
        PQEpochVerifier.Signer memory signer = PQEpochVerifier.Signer({
            mldsaVerifier: IERC7913SignatureVerifier(address(mldsa)),
            ecdsaSigner: vm.envAddress("EPOCH_ECDSA_SIGNER_ADDRESS"),
            mldsaKey: abi.encodePacked(keyStore)
        });
        verifier = PQEpochVerifier(
            _proxy(
                address(new PQEpochVerifier()),
                abi.encodeCall(
                    PQEpochVerifier.initialize,
                    (address(timelock), guardian, _uint32("EPOCH_CHALLENGE_SECONDS"), signer)
                )
            )
        );
    }

    function _deployPools(address weth) private {
        reserves = RuneReserveRegistry(
            _proxy(
                address(new RuneReserveRegistry()),
                abi.encodeCall(
                    RuneReserveRegistry.initialize,
                    (
                        address(timelock),
                        guardian,
                        vm.envAddress("RESERVE_ATTESTOR_ADDRESS"),
                        _uint32("RESERVE_CHECKPOINT_LIFETIME_SECONDS")
                    )
                )
            )
        );
        address runeBeacon = address(new UpgradeableBeacon(address(new WrappedRune()), address(timelock)));
        address curveBeacon = address(new UpgradeableBeacon(address(new BondingCurve()), address(timelock)));
        address bridgeCode = address(new BitcoinBridgeGateway());
        address factoryCode = address(new PoolFactory());

        // The bridge must know the factory, which is deployed right after it.
        address factoryAddress = vm.computeCreateAddress(deployer, vm.getNonce(deployer) + 1);
        bridge = BitcoinBridgeGateway(
            _proxy(
                bridgeCode,
                abi.encodeCall(
                    BitcoinBridgeGateway.initialize,
                    (
                        address(timelock),
                        guardian,
                        vm.envAddress("BRIDGE_ATTESTOR_ADDRESS"),
                        factoryAddress,
                        _uint32("BRIDGE_WITHDRAWAL_DELAY_SECONDS")
                    )
                )
            )
        );
        PoolFactory.Contracts memory contracts = PoolFactory.Contracts({
            eligibility: staking,
            reserveRegistry: reserves,
            bridge: bridge,
            weth: IERC20(weth),
            runeBeacon: runeBeacon,
            curveBeacon: curveBeacon
        });
        factory = PoolFactory(_proxy(factoryCode, _factoryData(contracts)));
        if (address(factory) != factoryAddress) revert UnexpectedAddress(factoryAddress, address(factory));
    }

    function _factoryData(PoolFactory.Contracts memory contracts) private view returns (bytes memory) {
        PoolFactory.Terms memory terms = PoolFactory.Terms({
            supply: _uint128("POOL_RUNE_SUPPLY_UNITS"),
            virtualWeth: _uint128("POOL_VIRTUAL_WETH_WEI"),
            virtualRune: _uint128("POOL_VIRTUAL_RUNE_UNITS"),
            bridgePerWithdrawal: _uint128("POOL_BRIDGE_WITHDRAWAL_LIMIT_UNITS"),
            bridgePerDay: _uint128("POOL_BRIDGE_DAILY_LIMIT_UNITS"),
            feeBps: _uint16("POOL_FEE_BPS"),
            divisibility: _uint8("POOL_RUNE_DIVISIBILITY")
        });
        return abi.encodeCall(
            PoolFactory.initialize,
            (
                address(timelock),
                guardian,
                vm.envAddress("POOL_ACTIVATOR_ADDRESS"),
                treasury,
                vm.envUint("POOL_MAXIMUM_CURVE_WETH_WEI"),
                contracts,
                terms,
                _templates()
            )
        );
    }

    function _deployJobs() private {
        address splitterCode = address(new RevenueSplitter());
        address marketCode = address(new JobMarket());

        // The splitter must know the market, which is deployed right after it.
        address marketAddress = vm.computeCreateAddress(deployer, vm.getNonce(deployer) + 1);
        RevenueSplitter.Shares memory shares = RevenueSplitter.Shares({
            operatorBps: _uint16("REVENUE_OPERATOR_BPS"),
            holderBps: _uint16("REVENUE_HOLDER_BPS"),
            treasuryBps: _uint16("REVENUE_TREASURY_BPS")
        });
        splitter = RevenueSplitter(
            _proxy(
                splitterCode,
                abi.encodeCall(
                    RevenueSplitter.initialize,
                    (address(timelock), guardian, marketAddress, verifier, treasury, shares)
                )
            )
        );
        JobMarket.Parameters memory parameters = JobMarket.Parameters({
            minimumPayment: _uint128("JOB_MINIMUM_PAYMENT_WEI"),
            executionPeriod: _uint32("JOB_EXECUTION_SECONDS"),
            settlementPeriod: _uint32("JOB_SETTLEMENT_SECONDS"),
            disputePeriod: _uint32("JOB_DISPUTE_SECONDS"),
            resolutionPeriod: _uint32("JOB_RESOLUTION_SECONDS")
        });
        market = JobMarket(
            _proxy(
                marketCode,
                abi.encodeCall(
                    JobMarket.initialize,
                    (
                        address(timelock),
                        guardian,
                        vm.envAddress("ARBITER_ADDRESS"),
                        factory,
                        staking,
                        verifier,
                        splitter,
                        parameters
                    )
                )
            )
        );
        if (address(market) != marketAddress) revert UnexpectedAddress(marketAddress, address(market));
    }

    function _proxy(address implementation, bytes memory data) private returns (address) {
        return address(new TransparentUpgradeableProxy(implementation, address(timelock), data));
    }

    function _templates() private view returns (bytes32[] memory templates) {
        string[] memory names = vm.envString("POOL_TEMPLATES", ",");
        templates = new bytes32[](names.length);
        for (uint256 i = 0; i < names.length; i++) {
            // Right-padded like stringToHex(template, { size: 32 }). deploy.ts allows known, short names only.
            templates[i] = bytes32(bytes(names[i]));
        }
    }

    function _writeAddresses() private {
        string memory root = "deployment";
        // block.number is an L1 estimate on this chain, so deploy.ts reads the real one.
        vm.serializeUint(root, "startBlock", vm.envUint("DEPLOY_START_BLOCK"));
        vm.serializeAddress(root, "timelock", address(timelock));
        vm.serializeAddress(root, "operatorRegistry", address(registry));
        vm.serializeAddress(root, "operatorStaking", address(staking));
        vm.serializeAddress(root, "epochVerifier", address(verifier));
        vm.serializeAddress(root, "runeReserveRegistry", address(reserves));
        vm.serializeAddress(root, "bitcoinBridgeGateway", address(bridge));
        vm.serializeAddress(root, "poolFactory", address(factory));
        vm.serializeAddress(root, "revenueSplitter", address(splitter));
        vm.serializeAddress(root, "ethTradeRouter", address(router));
        string memory json = vm.serializeAddress(root, "jobMarket", address(market));
        vm.writeJson(json, string.concat("deployments/", vm.toString(block.chainid), ".json"));
    }

    // Reads a number and rejects one that does not fit, instead of cutting it off.

    function _bounded(string memory key, uint256 maximum) private view returns (uint256 value) {
        value = vm.envUint(key);
        require(value <= maximum, string.concat(key, " is too large"));
    }

    function _uint128(string memory key) private view returns (uint128) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint128(_bounded(key, type(uint128).max));
    }

    function _uint32(string memory key) private view returns (uint32) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint32(_bounded(key, type(uint32).max));
    }

    function _uint16(string memory key) private view returns (uint16) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint16(_bounded(key, type(uint16).max));
    }

    function _uint8(string memory key) private view returns (uint8) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint8(_bounded(key, type(uint8).max));
    }
}
