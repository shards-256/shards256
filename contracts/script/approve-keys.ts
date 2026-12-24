/**
 * Checks the registration file of an operator, then approves exactly those keys in OperatorRegistry.
 *
 *   npm run approve:testnet -- <file>               checks the file and prints the call, sends nothing
 *   npm run approve:testnet -- <file> --broadcast   sends the approval with OPERATOR_APPROVER_PRIVATE_KEY
 *
 * It cannot judge a TEE report. Review the report before you approve it.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { approveKeysEnvSchema, ConfigError, describeError, loadEnv } from "@shards256/config";
import { operatorRegistryAbi } from "@shards256/contracts-sdk";
import { equalHex, hashKeySet, hashRegistration, isHybridValid, sha256Hex, statementWithoutTee, verifyHybrid } from "@shards256/crypto";
import type { Hex } from "@shards256/types";
import { createPublicClient, createWalletClient, encodeFunctionData, http, size } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicKeyToAddress } from "viem/utils";
import { z } from "zod";

const hexOf = (bytes?: number) =>
  z
    .string()
    .regex(/^0x([\da-fA-F]{2})+$/, { error: "must be a 0x hex value" })
    .transform((value) => value as Hex)
    .refine((value) => bytes === undefined || size(value) === bytes, { error: `must have ${bytes} bytes` });

const registrationSchema = z.strictObject({
  format: z.literal("shards256-node-registration"),
  version: z.literal(1),
  chainId: z.int(),
  operatorRegistry: hexOf(20),
  operator: hexOf(20),
  ecdsaPublicKey: hexOf(65),
  mldsaPublicKey: hexOf(1_312),
  /** ML-KEM-768 key followed by an X25519 key. */
  mlkemPublicKey: hexOf(1_216),
  attestation: hexOf(),
  signature: z.strictObject({ mldsa: hexOf(2_420), ecdsa: hexOf(65) }),
});

async function readRegistration(file: string) {
  const result = registrationSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
  if (result.success) return result.data;
  throw new Error(`${file} is not a valid registration: ${result.error.issues.map(({ path, message }) => `${path.join(".")} ${message}`).join("; ")}`);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { broadcast: { type: "boolean" } } });
  const [file] = positionals;
  if (!file || positionals.length !== 1) throw new Error("Usage: approve-keys <registration file> [--broadcast]");

  const env = loadEnv(approveKeysEnvSchema, process.env, "key approval");
  const registry = env.CONTRACT_OPERATOR_REGISTRY_ADDRESS;
  const registration = await readRegistration(file);
  if (registration.chainId !== env.CHAIN_ID || !equalHex(registration.operatorRegistry, registry)) {
    throw new Error("The file was made for another chain or another OperatorRegistry");
  }

  // Only the holder of both private keys can make this signature.
  const ecdsaAddress = publicKeyToAddress(registration.ecdsaPublicKey);
  const verification = await verifyHybrid(registration.signature, hashRegistration(registration), {
    mldsaPublicKey: registration.mldsaPublicKey,
    ecdsaAddress,
  });
  if (!isHybridValid(verification)) throw new Error("The signatures do not match the keys in the file");

  const hasTee = !equalHex(registration.attestation, statementWithoutTee(registration));
  if (!hasTee && env.APP_ENV === "mainnet") throw new Error("A mainnet node needs a TEE attestation, and this one says it has none");

  const chain = createPublicClient({ transport: http(env.DEPLOY_RPC_URL) });
  if ((await chain.getChainId()) !== env.CHAIN_ID) throw new Error("DEPLOY_RPC_URL serves another chain");
  const { operator } = registration;
  const keySetHash = hashKeySet({
    ecdsaPublicKey: registration.ecdsaPublicKey,
    mldsaKeyHash: sha256Hex(registration.mldsaPublicKey),
    mlkemKeyHash: sha256Hex(registration.mlkemPublicKey),
    attestation: registration.attestation,
  });
  const [approved, keyCount] = await Promise.all([
    chain.readContract({ address: registry, abi: operatorRegistryAbi, functionName: "approvedKeySet", args: [operator] }),
    chain.readContract({ address: registry, abi: operatorRegistryAbi, functionName: "keyCount", args: [operator] }),
  ]);

  console.log(`Operator       ${operator}
Purpose        ${keyCount === 0n ? "first registration" : `key rotation, after ${keyCount} earlier key set(s)`}
Node address   ${ecdsaAddress}
Key set hash   ${keySetHash}
Signatures     both valid
Attestation    ${hasTee ? `report with SHA-256 ${sha256Hex(registration.attestation)}. NOT checked here: review it first.` : "none. The operator states that this testnet node has no TEE."}`);
  if (equalHex(approved, keySetHash)) return console.log("\nThese keys are already approved.");

  const call = { address: registry, abi: operatorRegistryAbi, functionName: "approveKeySet", args: [operator, keySetHash] } as const;
  await chain.simulateContract({ ...call, account: env.OPERATOR_APPROVER_ADDRESS });
  if (!values.broadcast) {
    return console.log(`\nNothing was sent. Add --broadcast to approve, or send this from ${env.OPERATOR_APPROVER_ADDRESS}:\nto   ${registry}\ndata ${encodeFunctionData(call)}`);
  }

  if (!env.OPERATOR_APPROVER_PRIVATE_KEY) throw new Error("--broadcast needs OPERATOR_APPROVER_PRIVATE_KEY");
  const account = privateKeyToAccount(env.OPERATOR_APPROVER_PRIVATE_KEY);
  if (!equalHex(account.address, env.OPERATOR_APPROVER_ADDRESS)) throw new Error("OPERATOR_APPROVER_PRIVATE_KEY does not belong to OPERATOR_APPROVER_ADDRESS");
  const hash = await createWalletClient({ account, transport: http(env.DEPLOY_RPC_URL) }).writeContract({ ...call, chain: null });
  console.log(`\nSent ${hash}`);
  const receipt = await chain.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The approval was reverted");
  console.log("Approved. The operator can now register these keys on the Operator page.");
}

try {
  await main();
} catch (error) {
  // A ConfigError names every missing key on its own line, and never a value.
  console.error(error instanceof ConfigError ? error.message : describeError(error));
  process.exitCode = 1;
}
