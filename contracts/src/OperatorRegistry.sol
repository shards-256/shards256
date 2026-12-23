// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Governed} from "./governance/Governed.sol";

/// @title OperatorRegistry
/// @notice Whitelisted GPU operators and the history of their node keys. Full post-quantum public keys are too
/// large for storage, so only their SHA-256 hashes are kept.
/// @dev An approval names the exact keys and attestation report that were reviewed offchain. Registration and
/// every rotation consume one, so an operator cannot swap in keys whose attestation nobody checked.
contract OperatorRegistry is Governed {
    struct NodeKeys {
        address ecdsaAddress;
        uint64 validFrom;
        bytes32 mldsaKeyHash;
        bytes32 mlkemKeyHash;
        bytes32 attestationHash;
    }

    struct Operator {
        uint64 registeredAt;
        bool suspended;
        string gpuSpecs;
        string region;
    }

    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");

    uint256 public constant MAX_GPU_SPECS_BYTES = 128;
    uint256 public constant MAX_REGION_BYTES = 64;

    /// @dev Uncompressed secp256k1 point: 0x04, x, y.
    uint256 private constant ECDSA_KEY_BYTES = 65;

    /// @notice Hash of the key set an operator may register next. Zero when nothing is approved.
    mapping(address operator => bytes32 keySetHash) public approvedKeySet;

    mapping(address operator => Operator) private _operators;
    mapping(address operator => NodeKeys[]) private _keys;
    /// @dev A key belongs to one operator forever, so a signature always points to a single operator.
    mapping(bytes32 keyId => bool) private _usedKeys;

    event KeySetApproved(address indexed operator, bytes32 keySetHash);
    event OperatorRegistered(address indexed operator, string gpuSpecs, string region);
    event NodeKeysSet(
        address indexed operator,
        uint256 indexed keyIndex,
        address ecdsaAddress,
        bytes32 mldsaKeyHash,
        bytes32 mlkemKeyHash,
        bytes32 attestationHash
    );
    event OperatorSuspended(address indexed operator);
    event OperatorReinstated(address indexed operator);

    error AlreadyRegistered(address operator);
    error NotRegistered(address operator);
    error KeySetNotApproved(bytes32 keySetHash);
    error KeyAlreadyUsed();
    error InvalidEcdsaKey();
    error InvalidKeyHash();
    error InvalidProfile();
    error NoKeysAt(address operator, uint256 timestamp);
    error NotAuthorized();

    function initialize(address timelock, address guardian, address approver) external initializer {
        if (approver == address(0)) revert ZeroAddress();
        __Governed_init(timelock, guardian);
        _grantRole(APPROVER_ROLE, approver);
    }

    // Whitelist

    /// @notice Approves one reviewed key set for an operator, replacing any earlier approval. Zero withdraws it.
    function approveKeySet(address operator, bytes32 keySetHash) external onlyRole(APPROVER_ROLE) {
        if (operator == address(0)) revert ZeroAddress();
        approvedKeySet[operator] = keySetHash;
        emit KeySetApproved(operator, keySetHash);
    }

    /// @notice Stops an operator from taking new work. Its key history stays readable.
    function suspend(address operator) external {
        if (!hasRole(APPROVER_ROLE, msg.sender) && !hasRole(GUARDIAN_ROLE, msg.sender)) revert NotAuthorized();
        _requireRegistered(operator);
        _operators[operator].suspended = true;
        emit OperatorSuspended(operator);
    }

    function reinstate(address operator) external onlyRole(APPROVER_ROLE) {
        _requireRegistered(operator);
        _operators[operator].suspended = false;
        emit OperatorReinstated(operator);
    }

    // Operator

    /// @param ecdsaPubKey Uncompressed 65-byte secp256k1 public key.
    /// @param mldsaPubKeyHash SHA-256 of the ML-DSA-44 public key.
    /// @param mlkemPubKeyHash SHA-256 of the hybrid ML-KEM-768 + X25519 public key.
    /// @param attestationReport TEE report. Only its SHA-256 hash is stored; the bytes stay in calldata.
    function registerOperator(
        string calldata gpuSpecs,
        string calldata region,
        bytes calldata ecdsaPubKey,
        bytes32 mldsaPubKeyHash,
        bytes32 mlkemPubKeyHash,
        bytes calldata attestationReport
    ) external whenNotPaused {
        Operator storage operator = _operators[msg.sender];
        if (operator.registeredAt != 0) revert AlreadyRegistered(msg.sender);
        if (
            bytes(gpuSpecs).length == 0 || bytes(gpuSpecs).length > MAX_GPU_SPECS_BYTES || bytes(region).length == 0
                || bytes(region).length > MAX_REGION_BYTES
        ) revert InvalidProfile();

        operator.registeredAt = uint64(block.timestamp);
        operator.gpuSpecs = gpuSpecs;
        operator.region = region;
        emit OperatorRegistered(msg.sender, gpuSpecs, region);

        _setKeys(ecdsaPubKey, mldsaPubKeyHash, mlkemPubKeyHash, attestationReport);
    }

    /// @notice Replaces the node keys. Receipts signed before this moment stay valid under the old keys.
    function rotateKeys(
        bytes calldata ecdsaPubKey,
        bytes32 mldsaPubKeyHash,
        bytes32 mlkemPubKeyHash,
        bytes calldata attestationReport
    ) external whenNotPaused {
        _requireRegistered(msg.sender);
        _setKeys(ecdsaPubKey, mldsaPubKeyHash, mlkemPubKeyHash, attestationReport);
    }

    // Views

    /// @notice True when the operator may create pools and take jobs.
    function isActive(address operator) external view returns (bool) {
        Operator storage record = _operators[operator];
        return record.registeredAt != 0 && !record.suspended;
    }

    function getOperator(address operator) external view returns (Operator memory) {
        _requireRegistered(operator);
        return _operators[operator];
    }

    function currentKeys(address operator) external view returns (NodeKeys memory) {
        _requireRegistered(operator);
        NodeKeys[] storage history = _keys[operator];
        return history[history.length - 1];
    }

    /// @notice Keys that were registered at a past time, for checking old receipts.
    function keysAt(address operator, uint256 timestamp) external view returns (NodeKeys memory) {
        NodeKeys[] storage history = _keys[operator];
        uint256 low = 0;
        uint256 high = history.length;
        // Finds the first entry that starts after `timestamp`; the one before it was in force.
        while (low < high) {
            uint256 middle = (low + high) / 2;
            if (history[middle].validFrom > timestamp) high = middle;
            else low = middle + 1;
        }
        if (low == 0) revert NoKeysAt(operator, timestamp);
        return history[low - 1];
    }

    function keyCount(address operator) external view returns (uint256) {
        return _keys[operator].length;
    }

    /// @notice Hash to approve for a key set. The operator address is bound at approval.
    function hashKeySet(address ecdsaAddress, bytes32 mldsaKeyHash, bytes32 mlkemKeyHash, bytes32 attestationHash)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(ecdsaAddress, mldsaKeyHash, mlkemKeyHash, attestationHash));
    }

    // Internal

    function _setKeys(
        bytes calldata ecdsaPubKey,
        bytes32 mldsaKeyHash,
        bytes32 mlkemKeyHash,
        bytes calldata attestationReport
    ) private {
        if (ecdsaPubKey.length != ECDSA_KEY_BYTES || ecdsaPubKey[0] != 0x04) revert InvalidEcdsaKey();
        if (mldsaKeyHash == 0 || mlkemKeyHash == 0) revert InvalidKeyHash();

        address ecdsaAddress = address(uint160(uint256(keccak256(ecdsaPubKey[1:]))));
        bytes32 attestationHash = sha256(attestationReport);

        bytes32 keySetHash = hashKeySet(ecdsaAddress, mldsaKeyHash, mlkemKeyHash, attestationHash);
        if (approvedKeySet[msg.sender] != keySetHash) revert KeySetNotApproved(keySetHash);
        delete approvedKeySet[msg.sender];

        _markUsed(bytes32(uint256(uint160(ecdsaAddress))));
        _markUsed(mldsaKeyHash);
        _markUsed(mlkemKeyHash);

        NodeKeys[] storage history = _keys[msg.sender];
        history.push(
            NodeKeys({
                ecdsaAddress: ecdsaAddress,
                validFrom: uint64(block.timestamp),
                mldsaKeyHash: mldsaKeyHash,
                mlkemKeyHash: mlkemKeyHash,
                attestationHash: attestationHash
            })
        );
        emit NodeKeysSet(
            msg.sender, history.length - 1, ecdsaAddress, mldsaKeyHash, mlkemKeyHash, attestationHash
        );
    }

    function _markUsed(bytes32 keyId) private {
        if (_usedKeys[keyId]) revert KeyAlreadyUsed();
        _usedKeys[keyId] = true;
    }

    function _requireRegistered(address operator) private view {
        if (_operators[operator].registeredAt == 0) revert NotRegistered(operator);
    }
}
