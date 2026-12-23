// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @title Sha256Merkle
/// @notice Verifies proofs built by packages/crypto/src/merkle.ts. Leaves, nodes and the root use different
/// prefixes, and the root commits to the number of leaves. An unpaired node moves up unchanged.
library Sha256Merkle {
    bytes1 private constant LEAF_PREFIX = 0x00;
    bytes1 private constant NODE_PREFIX = 0x01;
    bytes1 private constant ROOT_PREFIX = 0x02;

    function verify(bytes32 root, bytes32 value, uint256 leafIndex, uint256 leafCount, bytes32[] calldata siblings)
        internal
        pure
        returns (bool)
    {
        if (leafIndex >= leafCount) return false;

        bytes32 node = sha256(abi.encodePacked(LEAF_PREFIX, value));
        uint256 used = 0;
        for (uint256 width = leafCount; width > 1; width = width / 2 + (width % 2)) {
            bool unpaired = leafIndex == width - 1 && width % 2 == 1;
            if (!unpaired) {
                if (used == siblings.length) return false;
                bytes32 sibling = siblings[used++];
                node = leafIndex % 2 == 0
                    ? sha256(abi.encodePacked(NODE_PREFIX, node, sibling))
                    : sha256(abi.encodePacked(NODE_PREFIX, sibling, node));
            }
            leafIndex /= 2;
        }
        return used == siblings.length && sha256(abi.encodePacked(ROOT_PREFIX, leafCount, node)) == root;
    }
}
