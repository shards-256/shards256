// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {BeaconProxy} from "@openzeppelin/contracts/proxy/beacon/BeaconProxy.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {BitcoinBridgeGateway} from "./BitcoinBridgeGateway.sol";
import {BondingCurve} from "./BondingCurve.sol";
import {WrappedRune} from "./WrappedRune.sol";
import {Governed} from "./governance/Governed.sol";
import {IOperatorEligibility} from "./interfaces/IOperatorEligibility.sol";
import {IPoolDirectory} from "./interfaces/IPoolDirectory.sol";
import {IPoolFactory} from "./interfaces/IPoolFactory.sol";
import {IRuneReserveRegistry} from "./interfaces/IRuneReserveRegistry.sol";

/// @title PoolFactory
/// @notice Launches a pool in two steps. `createPool` records the request, and the Bitcoin worker etches the Rune with
/// exactly the recorded terms. `activatePool` then opens the curve, but only while the whole supply is attested in
/// custody. Pool contracts are beacon proxies, so the timelock upgrades all of them at once.
contract PoolFactory is Governed, IPoolDirectory, IPoolFactory {
    using SafeERC20 for IERC20;

    bytes32 public constant ACTIVATOR_ROLE = keccak256("ACTIVATOR_ROLE");

    bytes32 private constant POOL_DOMAIN = "shards256/pool/v1";
    uint256 private constant MAX_NAME_BYTES = 64;
    /// Limits of the Runes protocol.
    uint256 private constant MAX_TICKER_LETTERS = 26;
    uint8 private constant MAX_DIVISIBILITY = 38;
    uint256 private constant BPS = 10_000;

    struct Contracts {
        IOperatorEligibility eligibility;
        IRuneReserveRegistry reserveRegistry;
        BitcoinBridgeGateway bridge;
        IERC20 weth;
        /// Beacons owned by the timelock.
        address runeBeacon;
        address curveBeacon;
    }

    /// Copied into each pool at creation, so the Rune is etched and sold on the terms the operator saw.
    struct Terms {
        /// Whole Rune supply in its smallest unit. All of it goes to the curve.
        uint128 supply;
        uint128 virtualWeth;
        uint128 virtualRune;
        uint128 bridgePerWithdrawal;
        uint128 bridgePerDay;
        uint16 feeBps;
        uint8 divisibility;
    }

    enum Status {
        None,
        Requested,
        Active,
        Cancelled
    }

    struct Pool {
        address operator;
        Status status;
        bytes32 template;
        string name;
        string ticker;
        address rune;
        address curve;
        uint64 runeBlock;
        uint32 runeTransaction;
        Terms terms;
    }

    Contracts public contracts;
    Terms public terms;
    /// Guardian given to the contracts of new pools.
    address public poolGuardian;
    address public timelock;
    address public feeRecipient;
    uint256 public maximumCurveWeth;
    uint256 public poolCount;

    mapping(bytes32 template => bool) public templateEnabled;
    /// One waiting pool per operator, because each etch costs the protocol Bitcoin fees.
    mapping(address operator => bytes32 poolId) public requestedPool;
    mapping(bytes32 tickerHash => bytes32 poolId) public poolByTicker;
    mapping(bytes32 runeKey => bytes32 poolId) public poolByRune;
    mapping(address curve => bool) public isCurve;
    mapping(bytes32 poolId => Pool) private _pools;

    event TermsSet(Terms terms);
    event FeeRecipientSet(address indexed recipient);
    event PoolGuardianSet(address indexed guardian);
    event MaximumCurveWethSet(uint256 maximum);
    event TemplateSet(bytes32 indexed template, bool enabled);
    event PoolRequested(
        bytes32 indexed poolId, address indexed operator, bytes32 template, string name, string ticker, Terms terms
    );
    event PoolActivated(
        bytes32 indexed poolId, address indexed rune, address indexed curve, uint64 runeBlock, uint32 runeTransaction
    );
    event PoolCancelled(bytes32 indexed poolId, bytes32 reasonHash);

    error InvalidParameters();
    error InvalidName();
    error InvalidTicker();
    error TemplateNotEnabled(bytes32 template);
    error OperatorNotEligible(address operator);
    error PoolAlreadyRequested(bytes32 poolId);
    error TickerTaken(bytes32 poolId);
    error RuneTaken(bytes32 poolId);
    error InvalidRuneId();
    error InvalidPoolState(bytes32 poolId, Status status);

    function initialize(
        address timelock_,
        address guardian_,
        address activator,
        address feeRecipient_,
        uint256 maximumCurveWeth_,
        Contracts calldata contracts_,
        Terms calldata terms_,
        bytes32[] calldata templates
    ) external initializer {
        if (
            activator == address(0) || address(contracts_.eligibility) == address(0)
                || address(contracts_.reserveRegistry) == address(0) || address(contracts_.bridge) == address(0)
                || address(contracts_.weth) == address(0) || contracts_.runeBeacon == address(0)
                || contracts_.curveBeacon == address(0)
        ) revert ZeroAddress();
        __Governed_init(timelock_, guardian_);
        _grantRole(ACTIVATOR_ROLE, activator);
        timelock = timelock_;
        poolGuardian = guardian_;
        contracts = contracts_;
        _setFeeRecipient(feeRecipient_);
        _setMaximumCurveWeth(maximumCurveWeth_);
        _setTerms(terms_);
        for (uint256 i = 0; i < templates.length; i++) {
            _setTemplate(templates[i], true);
        }
    }

    // Governance

    /// @notice New terms apply to pools requested afterwards.
    function setTerms(Terms calldata terms_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setTerms(terms_);
    }

    /// @notice Applies to curves opened afterwards. Existing curves have their own setter.
    function setFeeRecipient(address recipient) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setFeeRecipient(recipient);
    }

    /// @notice Applies to pools opened afterwards. Change the role on this contract and on open pools separately.
    function setPoolGuardian(address guardian) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (guardian == address(0)) revert ZeroAddress();
        poolGuardian = guardian;
        emit PoolGuardianSet(guardian);
    }

    /// @notice Applies to all curves at once. Sells always stay possible.
    function setMaximumCurveWeth(uint256 maximum) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setMaximumCurveWeth(maximum);
    }

    function setTemplate(bytes32 template, bool enabled) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setTemplate(template, enabled);
    }

    // Launch

    /// @param ticker Rune name, letters A to Z without spacers.
    function createPool(string calldata name, string calldata ticker, bytes32 template)
        external
        whenNotPaused
        returns (bytes32 poolId)
    {
        if (!contracts.eligibility.isEligible(msg.sender)) revert OperatorNotEligible(msg.sender);
        if (requestedPool[msg.sender] != bytes32(0)) revert PoolAlreadyRequested(requestedPool[msg.sender]);
        if (bytes(name).length == 0 || bytes(name).length > MAX_NAME_BYTES) revert InvalidName();
        if (!_isRuneName(bytes(ticker))) revert InvalidTicker();
        if (!templateEnabled[template]) revert TemplateNotEnabled(template);
        bytes32 tickerHash = sha256(bytes(ticker));
        if (poolByTicker[tickerHash] != bytes32(0)) revert TickerTaken(poolByTicker[tickerHash]);

        poolId = sha256(abi.encode(POOL_DOMAIN, block.chainid, address(this), ++poolCount, msg.sender));
        requestedPool[msg.sender] = poolId;
        poolByTicker[tickerHash] = poolId;
        Pool storage pool = _pools[poolId];
        pool.operator = msg.sender;
        pool.status = Status.Requested;
        pool.template = template;
        pool.name = name;
        pool.ticker = ticker;
        pool.terms = terms;
        emit PoolRequested(poolId, msg.sender, template, name, ticker, pool.terms);
    }

    /// @notice Opens the curve of an etched Rune. Fails until the registry attests the whole supply.
    /// @param runeBlock Block part of the Rune ID, as in `840000:1`.
    /// @param runeTransaction Transaction part of the Rune ID.
    function activatePool(bytes32 poolId, uint64 runeBlock, uint32 runeTransaction)
        external
        onlyRole(ACTIVATOR_ROLE)
        whenNotPaused
        returns (address rune, address curve)
    {
        Pool storage pool = _requireRequested(poolId);
        if (!contracts.eligibility.isEligible(pool.operator)) revert OperatorNotEligible(pool.operator);
        if (runeBlock == 0) revert InvalidRuneId();
        bytes32 runeKey = runeKeyOf(runeBlock, runeTransaction);
        if (poolByRune[runeKey] != bytes32(0)) revert RuneTaken(poolByRune[runeKey]);

        poolByRune[runeKey] = poolId;
        delete requestedPool[pool.operator];
        pool.status = Status.Active;
        pool.runeBlock = runeBlock;
        pool.runeTransaction = runeTransaction;

        rune = _deployRune(pool, runeKey);
        curve = _deployCurve(pool, rune);
        pool.rune = rune;
        pool.curve = curve;
        isCurve[curve] = true;
        emit PoolActivated(poolId, rune, curve, runeBlock, runeTransaction);
        IERC20(rune).safeTransfer(curve, pool.terms.supply);
        contracts.bridge.registerRune(
            rune, BitcoinBridgeGateway.Limits(pool.terms.bridgePerWithdrawal, pool.terms.bridgePerDay)
        );
    }

    /// @notice Drops a request whose etch failed, so the operator can try again. The ticker becomes free.
    function cancelPool(bytes32 poolId, bytes32 reasonHash) external onlyRole(ACTIVATOR_ROLE) {
        Pool storage pool = _requireRequested(poolId);
        pool.status = Status.Cancelled;
        delete requestedPool[pool.operator];
        delete poolByTicker[sha256(bytes(pool.ticker))];
        emit PoolCancelled(poolId, reasonHash);
    }

    // Views

    /// @inheritdoc IPoolDirectory
    function jobPool(bytes32 poolId) external view returns (address operator, bytes32 template, bool active) {
        Pool storage pool = _pools[poolId];
        return (pool.operator, pool.template, pool.status == Status.Active);
    }

    function getPool(bytes32 poolId) external view returns (Pool memory) {
        return _pools[poolId];
    }

    /// @notice Key of a Rune in the reserve registry.
    function runeKeyOf(uint64 runeBlock, uint32 runeTransaction) public pure returns (bytes32) {
        return sha256(abi.encode(runeBlock, runeTransaction));
    }

    // Internal

    function _deployRune(Pool storage pool, bytes32 runeKey) private returns (address) {
        WrappedRune.Configuration memory config = WrappedRune.Configuration({
            timelock: timelock,
            guardian: poolGuardian,
            minter: address(contracts.bridge),
            reserveRegistry: contracts.reserveRegistry,
            name: pool.name,
            ticker: pool.ticker,
            runeKey: runeKey,
            supply: pool.terms.supply,
            divisibility: pool.terms.divisibility
        });
        return address(new BeaconProxy(contracts.runeBeacon, abi.encodeCall(WrappedRune.initialize, (config))));
    }

    function _deployCurve(Pool storage pool, address rune) private returns (address) {
        BondingCurve.Configuration memory config = BondingCurve.Configuration({
            timelock: timelock,
            guardian: poolGuardian,
            rune: WrappedRune(rune),
            weth: contracts.weth,
            feeRecipient: feeRecipient,
            inventory: pool.terms.supply,
            virtualWeth: pool.terms.virtualWeth,
            virtualRune: pool.terms.virtualRune,
            feeBps: pool.terms.feeBps
        });
        return address(new BeaconProxy(contracts.curveBeacon, abi.encodeCall(BondingCurve.initialize, (config))));
    }

    function _isRuneName(bytes calldata ticker) private pure returns (bool) {
        if (ticker.length == 0 || ticker.length > MAX_TICKER_LETTERS) return false;
        for (uint256 i = 0; i < ticker.length; i++) {
            if (ticker[i] < "A" || ticker[i] > "Z") return false;
        }
        return true;
    }

    function _requireRequested(bytes32 poolId) private view returns (Pool storage pool) {
        pool = _pools[poolId];
        if (pool.status != Status.Requested) revert InvalidPoolState(poolId, pool.status);
    }

    function _setTerms(Terms calldata terms_) private {
        if (
            terms_.supply == 0 || terms_.virtualWeth == 0 || terms_.virtualRune == 0 || terms_.feeBps >= BPS
                || terms_.divisibility > MAX_DIVISIBILITY || terms_.bridgePerWithdrawal == 0
                || terms_.bridgePerWithdrawal > terms_.bridgePerDay
        ) revert InvalidParameters();
        terms = terms_;
        emit TermsSet(terms_);
    }

    function _setFeeRecipient(address recipient) private {
        if (recipient == address(0)) revert ZeroAddress();
        feeRecipient = recipient;
        emit FeeRecipientSet(recipient);
    }

    function _setMaximumCurveWeth(uint256 maximum) private {
        if (maximum == 0) revert InvalidParameters();
        maximumCurveWeth = maximum;
        emit MaximumCurveWethSet(maximum);
    }

    function _setTemplate(bytes32 template, bool enabled) private {
        if (template == bytes32(0)) revert InvalidParameters();
        templateEnabled[template] = enabled;
        emit TemplateSet(template, enabled);
    }
}
