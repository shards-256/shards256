import type { MerkleProof } from "@shards256/types";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, numberToBytes, type Hex } from "viem";
import { concatBytes, equalHex } from "./bytes.ts";

/**
 * SHA-256 Merkle tree, mirrored by contracts/src/libraries/Sha256Merkle.sol.
 * Leaves, nodes and the root have different prefixes, so none can be presented as another. The root also
 * commits to the number of leaves. An unpaired node moves up unchanged.
 */
const LEAF_PREFIX = new Uint8Array([0]);
const NODE_PREFIX = new Uint8Array([1]);
const ROOT_PREFIX = new Uint8Array([2]);
const BYTES32 = 32;

const hashLeaf = (value: Hex): Uint8Array => {
  const bytes = hexToBytes(value);
  if (bytes.length !== BYTES32) throw new Error("A Merkle leaf must be a bytes32 value");
  return sha256(concatBytes(LEAF_PREFIX, bytes));
};
const hashNode = (left: Uint8Array, right: Uint8Array): Uint8Array => sha256(concatBytes(NODE_PREFIX, left, right));
const hashRoot = (top: Uint8Array, leafCount: number): Hex =>
  bytesToHex(sha256(concatBytes(ROOT_PREFIX, numberToBytes(leafCount, { size: BYTES32 }), top)));

/** Root of a tree without leaves. No proof verifies against it, because every leaf index is out of range. */
export const EMPTY_MERKLE_ROOT: Hex = hashRoot(new Uint8Array(BYTES32), 0);

export interface MerkleTree {
  root: Hex;
  proof: (index: number) => MerkleProof;
}

export function buildMerkleTree(values: readonly Hex[]): MerkleTree {
  if (values.length === 0) throw new Error("A Merkle tree needs at least one leaf");
  const levels: Uint8Array[][] = [values.map(hashLeaf)];
  for (let level = levels[0]!; level.length > 1; level = levels.at(-1)!) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const right = level[i + 1];
      next.push(right ? hashNode(level[i]!, right) : level[i]!);
    }
    levels.push(next);
  }

  return {
    root: hashRoot(levels.at(-1)![0]!, values.length),
    proof: (index) => {
      if (!Number.isInteger(index) || index < 0 || index >= values.length) throw new RangeError("Leaf index out of range");
      const siblings = levels.slice(0, -1).flatMap((level, depth) => {
        const sibling = level[(index >> depth) ^ 1];
        return sibling ? [bytesToHex(sibling)] : [];
      });
      return { leafIndex: index, leafCount: values.length, siblings };
    },
  };
}

export function verifyMerkleProof(root: Hex, value: Hex, { leafIndex, leafCount, siblings }: MerkleProof): boolean {
  if (!Number.isSafeInteger(leafIndex) || !Number.isSafeInteger(leafCount) || leafIndex < 0 || leafIndex >= leafCount) return false;
  try {
    let node = hashLeaf(value);
    let index = leafIndex;
    let used = 0;
    for (let width = leafCount; width > 1; width = Math.ceil(width / 2)) {
      const unpaired = index === width - 1 && width % 2 === 1;
      if (!unpaired) {
        const sibling = siblings[used];
        if (!sibling) return false;
        const other = hexToBytes(sibling);
        if (other.length !== BYTES32) return false;
        node = index % 2 === 0 ? hashNode(node, other) : hashNode(other, node);
        used += 1;
      }
      index = Math.floor(index / 2);
    }
    return used === siblings.length && equalHex(hashRoot(node, leafCount), root);
  } catch {
    return false;
  }
}
