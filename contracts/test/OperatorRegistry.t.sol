// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {
    ITransparentUpgradeableProxy,
    TransparentUpgradeableProxy
} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {Test, Vm} from "forge-std/Test.sol";
import {OperatorRegistry} from "../src/OperatorRegistry.sol";
import {ProtocolTimelock} from "../src/governance/ProtocolTimelock.sol";

contract OperatorRegistryTest is Test {
    uint256 private constant DELAY = 2 days;
    bytes private constant REPORT = "attestation report";

    address private multisig = makeAddr("multisig");
    address private guardian = makeAddr("guardian");
    address private approver = makeAddr("approver");
    address private alice = makeAddr("alice");
    address private bob = makeAddr("bob");

    ProtocolTimelock private timelock;
    OperatorRegistry private registry;

    struct KeySet {
        bytes ecdsaPubKey;
        address ecdsaAddress;
        bytes32 mldsaHash;
        bytes32 mlkemHash;
    }

    function setUp() public {
        vm.warp(1_798_000_000);
        timelock = new ProtocolTimelock(DELAY, multisig);
        registry = OperatorRegistry(
            address(
                new TransparentUpgradeableProxy(
                    address(new OperatorRegistry()),
                    address(timelock),
                    abi.encodeCall(OperatorRegistry.initialize, (address(timelock), guardian, approver))
                )
            )
        );
    }

    function _keySet(string memory name) private returns (KeySet memory keys) {
        Vm.Wallet memory wallet = vm.createWallet(name);
        keys.ecdsaPubKey = abi.encodePacked(bytes1(0x04), wallet.publicKeyX, wallet.publicKeyY);
        keys.ecdsaAddress = wallet.addr;
        keys.mldsaHash = sha256(abi.encode(name, "ml-dsa"));
        keys.mlkemHash = sha256(abi.encode(name, "ml-kem"));
    }

    function _hash(KeySet memory keys) private view returns (bytes32) {
        return registry.hashKeySet(keys.ecdsaAddress, keys.mldsaHash, keys.mlkemHash, sha256(REPORT));
    }

    function _approve(address operator, KeySet memory keys) private {
        bytes32 keySetHash = _hash(keys);
        vm.prank(approver);
        registry.approveKeySet(operator, keySetHash);
    }

    function _register(address operator, KeySet memory keys) private {
        vm.prank(operator);
        registry.registerOperator("8x H100 80GB", "eu-west", keys.ecdsaPubKey, keys.mldsaHash, keys.mlkemHash, REPORT);
    }

    function _rotate(address operator, KeySet memory keys) private {
        vm.prank(operator);
        registry.rotateKeys(keys.ecdsaPubKey, keys.mldsaHash, keys.mlkemHash, REPORT);
    }

    function test_registersApprovedKeys() public {
        KeySet memory keys = _keySet("a1");
        _approve(alice, keys);
        _register(alice, keys);

        assertTrue(registry.isActive(alice));
        assertEq(registry.getOperator(alice).gpuSpecs, "8x H100 80GB");
        OperatorRegistry.NodeKeys memory stored = registry.currentKeys(alice);
        assertEq(stored.ecdsaAddress, keys.ecdsaAddress);
        assertEq(stored.mldsaKeyHash, keys.mldsaHash);
        assertEq(stored.attestationHash, sha256(REPORT));
        assertEq(registry.approvedKeySet(alice), bytes32(0));
    }

    function test_rejectsKeysNobodyApproved() public {
        KeySet memory approved = _keySet("a1");
        KeySet memory other = _keySet("a2");

        vm.expectRevert(abi.encodeWithSelector(OperatorRegistry.KeySetNotApproved.selector, _hash(approved)));
        _register(alice, approved);

        _approve(alice, approved);
        vm.expectRevert(abi.encodeWithSelector(OperatorRegistry.KeySetNotApproved.selector, _hash(other)));
        _register(alice, other);
        // The approval names one operator.
        vm.expectRevert(abi.encodeWithSelector(OperatorRegistry.KeySetNotApproved.selector, _hash(approved)));
        _register(bob, approved);
    }

    function test_rotationKeepsHistory() public {
        KeySet[3] memory sets = [_keySet("a1"), _keySet("a2"), _keySet("a3")];
        uint256 start = block.timestamp;
        _approve(alice, sets[0]);
        _register(alice, sets[0]);
        for (uint256 i = 1; i < 3; i++) {
            vm.warp(start + i * 100);
            _approve(alice, sets[i]);
            _rotate(alice, sets[i]);
        }

        assertEq(registry.keyCount(alice), 3);
        assertEq(registry.keysAt(alice, start).ecdsaAddress, sets[0].ecdsaAddress);
        assertEq(registry.keysAt(alice, start + 99).ecdsaAddress, sets[0].ecdsaAddress);
        assertEq(registry.keysAt(alice, start + 100).ecdsaAddress, sets[1].ecdsaAddress);
        assertEq(registry.keysAt(alice, start + 5000).ecdsaAddress, sets[2].ecdsaAddress);
        vm.expectRevert(abi.encodeWithSelector(OperatorRegistry.NoKeysAt.selector, alice, start - 1));
        registry.keysAt(alice, start - 1);
    }

    function test_keyCannotBeReused() public {
        KeySet memory keys = _keySet("a1");
        _approve(alice, keys);
        _register(alice, keys);

        _approve(bob, keys);
        vm.expectRevert(OperatorRegistry.KeyAlreadyUsed.selector);
        _register(bob, keys);

        // Not even one old hash among otherwise new keys.
        KeySet memory mixed = _keySet("b1");
        mixed.mlkemHash = keys.mlkemHash;
        _approve(bob, mixed);
        vm.expectRevert(OperatorRegistry.KeyAlreadyUsed.selector);
        _register(bob, mixed);
    }

    function test_rejectsMalformedInput() public {
        KeySet memory keys = _keySet("a1");
        bytes memory compressed = keys.ecdsaPubKey;
        compressed[0] = 0x02;
        vm.startPrank(alice);
        vm.expectRevert(OperatorRegistry.InvalidEcdsaKey.selector);
        registry.registerOperator("gpu", "eu", compressed, keys.mldsaHash, keys.mlkemHash, REPORT);
        compressed[0] = 0x04;
        vm.expectRevert(OperatorRegistry.InvalidKeyHash.selector);
        registry.registerOperator("gpu", "eu", compressed, 0, keys.mlkemHash, REPORT);
        vm.expectRevert(OperatorRegistry.InvalidProfile.selector);
        registry.registerOperator("", "eu", compressed, keys.mldsaHash, keys.mlkemHash, REPORT);
        vm.stopPrank();
    }

    function test_suspension() public {
        KeySet memory keys = _keySet("a1");
        _approve(alice, keys);
        _register(alice, keys);

        vm.expectRevert(OperatorRegistry.NotAuthorized.selector);
        vm.prank(bob);
        registry.suspend(alice);

        vm.prank(guardian);
        registry.suspend(alice);
        assertFalse(registry.isActive(alice));
        assertEq(registry.keysAt(alice, block.timestamp).ecdsaAddress, keys.ecdsaAddress);

        vm.expectRevert();
        vm.prank(guardian);
        registry.reinstate(alice);
        vm.prank(approver);
        registry.reinstate(alice);
        assertTrue(registry.isActive(alice));
    }

    function test_guardianPausesAndOnlyTimelockUnpauses() public {
        KeySet memory keys = _keySet("a1");
        _approve(alice, keys);
        vm.prank(guardian);
        registry.pause();
        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        _register(alice, keys);

        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, guardian, bytes32(0))
        );
        vm.prank(guardian);
        registry.unpause();

        _execute(address(registry), abi.encodeCall(registry.unpause, ()));
        _register(alice, keys);
        assertTrue(registry.isActive(alice));
    }

    function test_upgradeNeedsTheTimelock() public {
        ProxyAdmin admin = ProxyAdmin(address(uint160(uint256(vm.load(address(registry), ERC1967Utils.ADMIN_SLOT)))));
        assertEq(admin.owner(), address(timelock));
        ITransparentUpgradeableProxy proxy = ITransparentUpgradeableProxy(address(registry));
        address implementation = address(new OperatorRegistry());

        vm.expectRevert();
        vm.prank(multisig);
        admin.upgradeAndCall(proxy, implementation, "");

        _execute(address(admin), abi.encodeCall(admin.upgradeAndCall, (proxy, implementation, "")));
        assertEq(address(uint160(uint256(vm.load(address(registry), ERC1967Utils.IMPLEMENTATION_SLOT)))), implementation);
    }

    function test_cannotInitializeTwice() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        registry.initialize(bob, bob, bob);
        OperatorRegistry implementation = new OperatorRegistry();
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(bob, bob, bob);
    }

    function test_timelockHasNoAdminShortcut() public {
        assertFalse(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), multisig));
        assertFalse(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), address(this)));
        vm.expectRevert(ProtocolTimelock.InvalidGovernance.selector);
        new ProtocolTimelock(0, multisig);
    }

    /// @dev Runs one call through the full delay, and checks that it cannot run early.
    function _execute(address target, bytes memory data) private {
        vm.startPrank(multisig);
        timelock.schedule(target, 0, data, bytes32(0), bytes32(0), DELAY);
        vm.expectRevert();
        timelock.execute(target, 0, data, bytes32(0), bytes32(0));
        vm.warp(block.timestamp + DELAY);
        timelock.execute(target, 0, data, bytes32(0), bytes32(0));
        vm.stopPrank();
    }
}
