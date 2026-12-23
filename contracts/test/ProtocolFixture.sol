// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {IERC7913SignatureVerifier} from "@openzeppelin/contracts/interfaces/IERC7913.sol";
import {ZKNOX_dilithium} from "ethdilithium/ZKNOX_dilithium.sol";
import {Test, Vm} from "forge-std/Test.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {OperatorRegistry} from "../src/OperatorRegistry.sol";
import {OperatorStaking} from "../src/OperatorStaking.sol";
import {PQEpochVerifier} from "../src/PQEpochVerifier.sol";
import {RevenueSplitter} from "../src/RevenueSplitter.sol";
import {IPoolDirectory} from "../src/interfaces/IPoolDirectory.sol";

/// @notice Deploys the job contracts at the addresses in fixtures/epochs.json, whose epochs carry real ML-DSA-44 and
/// ECDSA signatures from packages/crypto. This contract stands in for PoolFactory, which does not exist yet.
abstract contract ProtocolFixture is Test, IPoolDirectory {
    bytes32 internal constant TEMPLATE = "general-inference";
    uint128 internal constant MINIMUM_STAKE = 5 ether;
    uint32 internal constant UNBONDING = 14 days;
    uint32 internal constant CONTEST = 2 days;
    uint32 internal constant RESOLUTION = 3 days;
    uint32 internal constant EXECUTION = 1 days;
    uint32 internal constant SETTLEMENT = 2 days;
    uint32 internal constant DISPUTE = 1 days;
    uint32 internal constant CHALLENGE = 6 hours;
    uint256 internal constant PAYMENT = 1 ether;

    address internal timelock = makeAddr("timelock");
    address internal guardian = makeAddr("guardian");
    address internal approver = makeAddr("approver");
    address internal slasher = makeAddr("slasher");
    address internal arbiter = makeAddr("arbiter");
    address internal treasury = makeAddr("treasury");
    address internal anyone = makeAddr("anyone");

    string internal json;
    uint256 internal submittedAt;
    address internal operator;
    address internal client;
    bytes32 internal poolId;
    bool internal poolActive = true;

    OperatorRegistry internal registry;
    OperatorStaking internal staking;
    PQEpochVerifier internal verifier;
    JobMarket internal market;
    RevenueSplitter internal splitter;

    function setUp() public virtual {
        json = vm.readFile("test/fixtures/epochs.json");
        submittedAt = vm.parseJsonUint(json, ".submittedAt");
        operator = vm.parseJsonAddress(json, ".operator");
        client = vm.parseJsonAddress(json, ".client");
        poolId = vm.parseJsonBytes32(json, ".poolId");
        vm.chainId(vm.parseJsonUint(json, ".chainId"));
        vm.warp(submittedAt);
        vm.deal(client, 100 ether);
        vm.deal(operator, 100 ether);

        market = JobMarket(vm.parseJsonAddress(json, ".jobMarket"));
        verifier = PQEpochVerifier(vm.parseJsonAddress(json, ".epochVerifier"));
        splitter = RevenueSplitter(vm.parseJsonAddress(json, ".revenueSplitter"));

        registry = OperatorRegistry(makeAddr("registry"));
        _deploy(
            address(registry),
            address(new OperatorRegistry()),
            abi.encodeCall(OperatorRegistry.initialize, (timelock, guardian, approver))
        );
        staking = OperatorStaking(makeAddr("staking"));
        _deploy(
            address(staking),
            address(new OperatorStaking()),
            abi.encodeCall(
                OperatorStaking.initialize,
                (
                    timelock,
                    guardian,
                    slasher,
                    arbiter,
                    registry,
                    treasury,
                    OperatorStaking.Parameters(MINIMUM_STAKE, UNBONDING, CONTEST, RESOLUTION)
                )
            )
        );
        _deployVerifier();
        _deploy(
            address(splitter),
            address(new RevenueSplitter()),
            abi.encodeCall(
                RevenueSplitter.initialize,
                (timelock, guardian, address(market), verifier, treasury, RevenueSplitter.Shares(7000, 2000, 1000))
            )
        );
        _deploy(
            address(market),
            address(new JobMarket()),
            abi.encodeCall(
                JobMarket.initialize,
                (
                    timelock,
                    guardian,
                    arbiter,
                    IPoolDirectory(address(this)),
                    staking,
                    verifier,
                    splitter,
                    JobMarket.Parameters(0.01 ether, EXECUTION, SETTLEMENT, DISPUTE, RESOLUTION)
                )
            )
        );
        _registerOperator();
    }

    function jobPool(bytes32 id) external view returns (address, bytes32, bool) {
        return id == poolId ? (operator, TEMPLATE, poolActive) : (address(0), bytes32(0), false);
    }

    /// Runs the proxy constructor at a fixed address.
    function _deploy(address target, address implementation, bytes memory data) private {
        vm.etch(
            target,
            abi.encodePacked(
                type(TransparentUpgradeableProxy).creationCode, abi.encode(implementation, timelock, data)
            )
        );
        (bool deployed, bytes memory runtime) = target.call("");
        require(deployed, "deployment failed");
        vm.etch(target, runtime);
    }

    function _deployVerifier() private {
        ZKNOX_dilithium mldsa = new ZKNOX_dilithium();
        PQEpochVerifier.Signer memory signer = PQEpochVerifier.Signer({
            mldsaVerifier: IERC7913SignatureVerifier(address(mldsa)),
            ecdsaSigner: vm.parseJsonAddress(json, ".ecdsaSigner"),
            mldsaKey: mldsa.setKey(vm.parseJsonBytes(json, ".mldsaVerifierKey"))
        });
        _deploy(
            address(verifier),
            address(new PQEpochVerifier()),
            abi.encodeCall(PQEpochVerifier.initialize, (timelock, guardian, CHALLENGE, signer))
        );
    }

    function _registerOperator() private {
        Vm.Wallet memory node = vm.createWallet("node");
        bytes32 keySet = registry.hashKeySet(node.addr, "mldsa", "mlkem", sha256("report"));
        vm.prank(approver);
        registry.approveKeySet(operator, keySet);
        vm.startPrank(operator);
        registry.registerOperator(
            "1x test GPU",
            "test region",
            abi.encodePacked(bytes1(0x04), node.publicKeyX, node.publicKeyY),
            "mldsa",
            "mlkem",
            "report"
        );
        staking.deposit{value: 10 ether}();
        vm.stopPrank();
    }

    function _path(uint256 epoch, string memory field) internal pure returns (string memory) {
        return string.concat(".epochs[", vm.toString(epoch), "].", field);
    }

    /// Job numbers start at 1, in the order of submission.
    function _submit(uint256 number) internal returns (bytes32) {
        // Hashed first, because the call to the SHA-256 precompile would use up the prank.
        bytes32 payloadHash = sha256(bytes(string.concat("payload ", vm.toString(number))));
        vm.prank(client);
        return market.submitJob{value: PAYMENT}(poolId, TEMPLATE, payloadHash, "https://storage/payload");
    }

    function _submitEpoch(uint256 epoch) internal {
        uint256 closedAt = vm.parseJsonUint(json, _path(epoch, "closedAt"));
        if (block.timestamp < closedAt) vm.warp(closedAt);
        verifier.submitEpoch(
            uint64(epoch),
            uint64(closedAt),
            vm.parseJsonBytes32(json, _path(epoch, "receiptRoot")),
            vm.parseJsonBytes32(json, _path(epoch, "allocationRoot")),
            vm.parseJsonBytes(json, _path(epoch, "signature.mldsa")),
            vm.parseJsonBytes(json, _path(epoch, "signature.ecdsa"))
        );
    }

    function _finalizeEpoch(uint256 epoch) internal {
        _submitEpoch(epoch);
        vm.warp(block.timestamp + CHALLENGE);
    }

    function _receipt(uint256 epoch, uint256 index)
        internal
        view
        returns (bytes32 jobId, JobMarket.Receipt memory receipt, JobMarket.Proof memory proof)
    {
        string memory base = _path(epoch, string.concat("receipts[", vm.toString(index), "]."));
        jobId = vm.parseJsonBytes32(json, string.concat(base, "jobId"));
        receipt.outputHash = vm.parseJsonBytes32(json, string.concat(base, "outputHash"));
        receipt.attestationDigest = vm.parseJsonBytes32(json, string.concat(base, "attestationDigest"));
        receipt.gpuSeconds = uint64(vm.parseJsonUint(json, string.concat(base, "gpuSeconds")));
        receipt.startedAt = uint64(vm.parseJsonUint(json, string.concat(base, "startedAt")));
        receipt.finishedAt = uint64(vm.parseJsonUint(json, string.concat(base, "finishedAt")));
        proof.epoch = uint64(epoch);
        proof.leafIndex = vm.parseJsonUint(json, string.concat(base, "proof.leafIndex"));
        proof.leafCount = vm.parseJsonUint(json, string.concat(base, "proof.leafCount"));
        proof.siblings = vm.parseJsonBytes32Array(json, string.concat(base, "proof.siblings"));
    }

    function _settle(uint256 epoch, uint256 index) internal returns (bytes32 jobId) {
        JobMarket.Receipt memory receipt;
        JobMarket.Proof memory proof;
        (jobId, receipt, proof) = _receipt(epoch, index);
        vm.prank(anyone);
        market.settleJob(jobId, receipt, proof);
    }

    function _claim(uint256 epoch, uint256 index) internal returns (address holder, uint256 amount) {
        string memory base = _path(epoch, string.concat("allocations[", vm.toString(index), "]."));
        holder = vm.parseJsonAddress(json, string.concat(base, "holder"));
        uint256 cumulative = vm.parseJsonUint(json, string.concat(base, "cumulativeWei"));
        uint256 leafIndex = vm.parseJsonUint(json, string.concat(base, "proof.leafIndex"));
        uint256 leafCount = vm.parseJsonUint(json, string.concat(base, "proof.leafCount"));
        bytes32[] memory siblings = vm.parseJsonBytes32Array(json, string.concat(base, "proof.siblings"));
        vm.prank(holder);
        amount = splitter.claim(uint64(epoch), poolId, cumulative, leafIndex, leafCount, siblings);
    }
}
