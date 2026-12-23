import assert from "node:assert/strict";
import test from "node:test";
import { buildMerkleTree, encodeAnchor, generateHybridKey, hashReceipt, sha256Hex, signHybrid, signMldsa } from "@shards256/crypto";
import type { Hex, ReceiptBody, SignedReceipt } from "@shards256/types";
import { verifyReceipt, type VerifyReceiptOptions } from "../src/index.ts";

const bytes32 = (seed: number): Hex => sha256Hex(new Uint8Array([seed]));
const ANCHOR_TX = "ab".repeat(32);
const node = generateHybridKey();
const protocol = generateHybridKey();

const body: ReceiptBody = {
  chainId: 46630,
  jobMarket: `0x${"11".repeat(20)}`,
  jobId: bytes32(1),
  poolId: bytes32(2),
  operator: `0x${"44".repeat(20)}`,
  inputHash: bytes32(3),
  outputHash: bytes32(4),
  attestationDigest: bytes32(5),
  gpuSeconds: 120,
  startedAt: 1_798_000_000,
  finishedAt: 1_798_000_120,
};

const tree = buildMerkleTree([bytes32(6), hashReceipt(body), bytes32(7)]);
const receipt: SignedReceipt = {
  body,
  signature: await signHybrid(hashReceipt(body), node.signingKey),
  mldsaPublicKey: node.publicKey.mldsaPublicKey,
  epoch: { number: 9, proof: tree.proof(1) },
  bitcoinAnchorTx: ANCHOR_TX,
};
const anchorData = encodeAnchor(9, tree.root, signMldsa(new Uint8Array(32), protocol.signingKey.mldsaSecretKey));

const options = (sources: Partial<VerifyReceiptOptions["sources"]> = {}): VerifyReceiptOptions => ({
  chainId: body.chainId,
  jobMarket: body.jobMarket,
  bitcoinConfirmations: 6,
  sources: {
    readJob: async () => ({ poolId: body.poolId, operator: body.operator, inputHash: body.inputHash }),
    readNodeKeys: async () => ({ mldsaKeyHash: sha256Hex(node.publicKey.mldsaPublicKey), ecdsaAddress: node.publicKey.ecdsaAddress }),
    readEpochRoot: async () => tree.root,
    readAnchor: async () => ({ opReturns: [anchorData], confirmations: 6 }),
    ...sources,
  },
});

test("a genuine receipt passes every check", async () => {
  const report = await verifyReceipt(receipt, options());
  assert.deepEqual(report, { job: "pass", mldsa: "pass", ecdsa: "pass", epoch: "pass", anchor: "pass", verified: true });
});

test("later steps stay pending and never count as verified", async () => {
  const open = await verifyReceipt({ ...receipt, epoch: null, bitcoinAnchorTx: null }, options());
  assert.deepEqual([open.epoch, open.anchor, open.verified], ["pending", "pending", false]);
  const unconfirmed = await verifyReceipt(receipt, options({ readAnchor: async () => ({ opReturns: [anchorData], confirmations: 5 }) }));
  assert.deepEqual([unconfirmed.anchor, unconfirmed.verified], ["pending", false]);
});

test("a forged receipt fails", async () => {
  const forged = await verifyReceipt({ ...receipt, body: { ...body, gpuSeconds: 9_999 } }, options());
  assert.deepEqual([forged.mldsa, forged.ecdsa, forged.epoch, forged.verified], ["fail", "fail", "fail", false]);

  const unregistered = generateHybridKey();
  const selfSigned = {
    ...receipt,
    signature: await signHybrid(hashReceipt(body), unregistered.signingKey),
    mldsaPublicKey: unregistered.publicKey.mldsaPublicKey,
  };
  assert.deepEqual([(await verifyReceipt(selfSigned, options())).mldsa, (await verifyReceipt(selfSigned, options())).ecdsa], ["fail", "fail"]);

  assert.equal((await verifyReceipt(receipt, options({ readJob: async () => null }))).job, "fail");
  const otherOperator = { poolId: body.poolId, operator: options().jobMarket, inputHash: body.inputHash };
  assert.equal((await verifyReceipt(receipt, options({ readJob: async () => otherOperator }))).job, "fail");
  assert.equal((await verifyReceipt(receipt, options({ readEpochRoot: async () => bytes32(8) }))).epoch, "fail");
  const wrongEpoch = encodeAnchor(10, tree.root, "0x00");
  assert.equal((await verifyReceipt(receipt, options({ readAnchor: async () => ({ opReturns: [wrongEpoch], confirmations: 6 }) }))).anchor, "fail");
});
