import assert from "node:assert/strict";
import test from "node:test";
import { buildMerkleTree, sha256Hex, verifyMerkleProof } from "../src/index.ts";

const leaves = (count: number) => Array.from({ length: count }, (_, i) => sha256Hex(new Uint8Array([i])));

test("every leaf of trees up to 17 leaves has a valid proof bound to its position", () => {
  for (let count = 1; count <= 17; count += 1) {
    const values = leaves(count);
    const { root, proof } = buildMerkleTree(values);
    values.forEach((value, index) => {
      const path = proof(index);
      assert.equal(verifyMerkleProof(root, value, path), true, `${index}/${count}`);
      assert.equal(verifyMerkleProof(root, value, { ...path, leafCount: count + 1 }), false);
      assert.equal(verifyMerkleProof(root, value, { ...path, siblings: [...path.siblings, value] }), false);
      if (count > 1) assert.equal(verifyMerkleProof(root, value, { ...path, leafIndex: (index + 1) % count }), false);
    });
  }
  assert.throws(() => buildMerkleTree([]));
});
