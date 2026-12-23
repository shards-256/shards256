/**
 * Writes test/fixtures/epochs.json: two epochs signed with real ML-DSA-44 and ECDSA keys. The keys are new on every
 * run and only their public parts are written. Run it after a change to a hash format: `npm run fixtures`.
 */
import { writeFile } from "node:fs/promises";
import {
  buildMerkleTree,
  encodeMldsaVerifierKey,
  generateHybridKey,
  hashAllocation,
  hashEpoch,
  hashReceipt,
  sha256Hex,
  signHybrid,
} from "@shards256/crypto";
import { encodeAbiParameters, parseEther, stringToHex, type Hex } from "viem";

const label = (name: string): Hex => sha256Hex(stringToHex(name));
const address = (name: string): Hex => `0x${label(name).slice(-40)}`;

const chainId = 31337;
const submittedAt = 1_798_000_000;
const jobMarket = address("job market");
const epochVerifier = address("epoch verifier");
const revenueSplitter = address("revenue splitter");
const operator = address("operator");
const client = address("client");
const holders = [address("holder 1"), address("holder 2")] as const;
const poolId = label("pool");

/** Same as JobMarket.submitJob. */
const jobIdOf = (index: number, payloadHash: Hex): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "uint256" },
        { type: "address" },
        { type: "bytes32" },
        { type: "bytes32" },
      ],
      [stringToHex("shards256/job/v1", { size: 32 }), BigInt(chainId), jobMarket, BigInt(index), client, poolId, payloadHash],
    ),
  );

const receiptOf = (index: number) => {
  const inputHash = label(`payload ${index}`);
  return {
    chainId,
    jobMarket,
    jobId: jobIdOf(index, inputHash),
    poolId,
    operator,
    inputHash,
    outputHash: label(`output ${index}`),
    attestationDigest: label(`attestation ${index}`),
    gpuSeconds: 60 * index,
    startedAt: submittedAt + 10,
    finishedAt: submittedAt + 10 + 60 * index,
  };
};

const { signingKey, publicKey } = generateHybridKey();

async function epochOf(number: number, closedAt: number, jobs: readonly number[], cumulativeEther: readonly [string, string]) {
  const receipts = jobs.map(receiptOf);
  const receiptTree = buildMerkleTree(receipts.map(hashReceipt));
  const allocations = holders.map((holder, i) => ({
    chainId,
    revenueSplitter,
    poolId,
    holder,
    cumulativeWei: parseEther(cumulativeEther[i]!).toString(),
  }));
  const allocationTree = buildMerkleTree(allocations.map(hashAllocation));
  const body = {
    chainId,
    epochVerifier,
    number,
    closedAt,
    receiptRoot: receiptTree.root,
    allocationRoot: allocationTree.root,
  };
  return {
    ...body,
    signature: await signHybrid(hashEpoch(body), signingKey),
    receipts: receipts.map((receipt, i) => ({ ...receipt, proof: receiptTree.proof(i) })),
    allocations: allocations.map((allocation, i) => ({ ...allocation, proof: allocationTree.proof(i) })),
  };
}

const fixture = {
  chainId,
  submittedAt,
  jobMarket,
  epochVerifier,
  revenueSplitter,
  operator,
  client,
  poolId,
  ecdsaSigner: publicKey.ecdsaAddress,
  mldsaVerifierKey: encodeMldsaVerifierKey(publicKey.mldsaPublicKey),
  epochs: [
    // Jobs pay 1 ETH each and holders get 20%.
    await epochOf(0, submittedAt + 3600, [1, 2, 3], ["0.1", "0.3"]),
    await epochOf(1, submittedAt + 7200, [4], ["0.25", "0.35"]),
  ],
};

await writeFile(new URL("../test/fixtures/epochs.json", import.meta.url), `${JSON.stringify(fixture, null, 2)}\n`);
