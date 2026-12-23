// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {ERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";
import {Governed} from "./governance/Governed.sol";
import {IRuneReserveRegistry} from "./interfaces/IRuneReserveRegistry.sol";

/// @title WrappedRune
/// @notice A pool's Rune on Robinhood Chain. Units can only exist while the same amount is attested in Bitcoin custody.
contract WrappedRune is ERC20Upgradeable, Governed {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    struct Configuration {
        address timelock;
        address guardian;
        /// The bridge, which mints for new Bitcoin deposits.
        address minter;
        IRuneReserveRegistry reserveRegistry;
        string name;
        string ticker;
        bytes32 runeKey;
        /// Whole supply of the Rune on Bitcoin.
        uint128 supply;
        uint8 divisibility;
    }

    IRuneReserveRegistry public reserveRegistry;
    bytes32 public runeKey;
    uint256 public maximumSupply;
    uint8 private _divisibility;

    error SupplyExceeded();
    error BackingUnavailable();

    /// @notice Mints the whole supply to the caller, which must be the factory. Reverts without full backing.
    function initialize(Configuration calldata config) external initializer {
        if (config.minter == address(0) || address(config.reserveRegistry) == address(0)) revert ZeroAddress();
        __Governed_init(config.timelock, config.guardian);
        __ERC20_init(config.name, config.ticker);
        _grantRole(MINTER_ROLE, config.minter);
        reserveRegistry = config.reserveRegistry;
        runeKey = config.runeKey;
        maximumSupply = config.supply;
        _divisibility = config.divisibility;
        _mintBacked(msg.sender, config.supply);
    }

    function mint(address recipient, uint256 amount) external onlyRole(MINTER_ROLE) {
        _mintBacked(recipient, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }

    function decimals() public view override returns (uint8) {
        return _divisibility;
    }

    /// @notice True while every unit that exists here is attested in custody.
    function isBacked() public view returns (bool) {
        (uint256 reserve, bool valid) = reserveRegistry.backingOf(runeKey);
        return valid && reserve >= totalSupply();
    }

    function _mintBacked(address recipient, uint256 amount) private {
        _mint(recipient, amount);
        if (totalSupply() > maximumSupply) revert SupplyExceeded();
        if (!isBacked()) revert BackingUnavailable();
    }

    function _update(address from, address to, uint256 value) internal override whenNotPaused {
        super._update(from, to, value);
    }
}
