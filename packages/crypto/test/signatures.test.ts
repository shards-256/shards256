import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { generateHybridKey, isHybridValid, sha256Hex, signHybrid, verifyHybrid } from "../src/index.ts";

interface Vectors {
  keyGen: { tcId: number; seed: string; pk: string; sk: string }[];
  sigGen: { tcId: number; message: string; context: string; sk: string; signature: string }[];
  sigVer: { tcId: number; message: string; context: string; pk: string; signature: string; testPassed: boolean }[];
}

// Set ACVP_VECTORS to a larger file in the same format to run the full NIST set.
const vectorFile = process.env.ACVP_VECTORS ?? new URL("vectors/ml-dsa-44.json", import.meta.url);
const vectors = JSON.parse(readFileSync(vectorFile, "utf8")) as Vectors;
const bytes = (hex: string) => hexToBytes(`0x${hex.toLowerCase()}` as Hex);

test("ML-DSA-44 matches the NIST ACVP vectors", () => {
  for (const { tcId, seed, pk, sk } of vectors.keyGen) {
    const keys = ml_dsa44.keygen(bytes(seed));
    assert.deepEqual(keys.publicKey, bytes(pk), `keyGen ${tcId}`);
    assert.deepEqual(keys.secretKey, bytes(sk), `keyGen ${tcId}`);
  }
  for (const { tcId, message, context, sk, signature } of vectors.sigGen) {
    const signed = ml_dsa44.sign(bytes(message), bytes(sk), { context: bytes(context), extraEntropy: false });
    assert.deepEqual(signed, bytes(signature), `sigGen ${tcId}`);
  }
  for (const { tcId, message, context, pk, signature, testPassed } of vectors.sigVer) {
    let valid = false;
    try {
      valid = ml_dsa44.verify(bytes(signature), bytes(message), bytes(pk), { context: bytes(context) });
    } catch {
      // A malformed signature counts as invalid.
    }
    assert.equal(valid, testPassed, `sigVer ${tcId}`);
  }
});

test("a hybrid signature needs both parts", async () => {
  const digest = sha256Hex("0x01");
  const { signingKey, publicKey } = generateHybridKey();
  const other = generateHybridKey();
  const signature = await signHybrid(digest, signingKey);
  const foreign = await signHybrid(digest, other.signingKey);

  assert.equal(isHybridValid(await verifyHybrid(signature, digest, publicKey)), true);
  assert.deepEqual(await verifyHybrid({ ...signature, mldsa: foreign.mldsa }, digest, publicKey), { mldsaValid: false, ecdsaValid: true });
  assert.deepEqual(await verifyHybrid({ ...signature, ecdsa: foreign.ecdsa }, digest, publicKey), { mldsaValid: true, ecdsaValid: false });
  assert.equal(isHybridValid(await verifyHybrid(signature, sha256Hex("0x02"), publicKey)), false);
  assert.deepEqual(await verifyHybrid({ mldsa: "0x00", ecdsa: "0x00" }, digest, publicKey), { mldsaValid: false, ecdsaValid: false });
});

test("ECDSA rejects the malleated form of a valid signature", async () => {
  const digest = sha256Hex("0x03");
  const { signingKey, publicKey } = generateHybridKey();
  const signature = await signHybrid(digest, signingKey);
  const raw = hexToBytes(signature.ecdsa);
  const order = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const s = order - BigInt(bytesToHex(raw.slice(32, 64)));
  const malleated = bytesToHex(
    new Uint8Array([...raw.slice(0, 32), ...hexToBytes(`0x${s.toString(16).padStart(64, "0")}`), raw[64] === 27 ? 28 : 27]),
  );
  assert.equal((await verifyHybrid({ ...signature, ecdsa: malleated }, digest, publicKey)).ecdsaValid, false);
});
