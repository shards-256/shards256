/**
 * Creates and shows the keys of a node. Run it on the node itself: the secrets never leave the keystore file.
 *
 *   npm run keys:testnet -- init           creates the keystore
 *   npm run keys:testnet -- register-info  writes the registration file and prints its values
 *   npm run keys:testnet -- rotate         adds new keys, which need a new approval
 *
 * With a TEE, register-info also needs --attestation <file>, the report of the enclave.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { ConfigError, describeError, loadEnv, nodeKeysEnvSchema, type NodeKeysEnv } from "@shards256/config";
import { hashKeySet, hashRegistration, nodeSigningKey, sha256Hex, signHybrid, statementWithoutTee } from "@shards256/crypto";
import type { Hex, NodeRegistration } from "@shards256/types";
import { bytesToHex } from "viem";
import { describeGpus, readGpus } from "./gpus.ts";
import { addKeySet, createKeystore, openNewestKeySet, readKeystore } from "./keystore.ts";

const COMMANDS = ["init", "register-info", "rotate"] as const;
const USAGE = `Usage: ${COMMANDS.join(" | ")} [--attestation <file>]`;

async function readAttestation(env: NodeKeysEnv, file: string | undefined, body: Parameters<typeof statementWithoutTee>[0]): Promise<Hex> {
  if (!env.NODE_AGENT_TEE_ENABLED) {
    if (file) throw new Error("NODE_AGENT_TEE_ENABLED is false, so this node cannot have an attestation report");
    return statementWithoutTee(body);
  }
  if (!file) throw new Error("This node has a TEE, so pass its report with --attestation <file>");
  const report = await readFile(file);
  if (report.length === 0) throw new Error(`${file} is empty`);
  return bytesToHex(report);
}

async function registerInfo(env: NodeKeysEnv, path: string, attestationFile: string | undefined): Promise<void> {
  const keystore = await readKeystore(path, env.CHAIN_ID);
  const { publicKeys, secrets } = await openNewestKeySet(keystore, env.NODE_AGENT_KEYSTORE_PASSPHRASE);
  const identity = {
    chainId: env.CHAIN_ID,
    operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
    operator: env.NODE_AGENT_OPERATOR_ADDRESS,
    ...publicKeys,
  };
  const body = { ...identity, attestation: await readAttestation(env, attestationFile, identity) };
  const registration: NodeRegistration = {
    format: "shards256-node-registration",
    version: 1,
    ...body,
    signature: await signHybrid(hashRegistration(body), nodeSigningKey(secrets)),
  };

  const gpu = await readGpus().then(describeGpus, (error: unknown) => `Not detected. ${describeError(error)}`);
  const mldsaKeyHash = sha256Hex(publicKeys.mldsaPublicKey);
  const mlkemKeyHash = sha256Hex(publicKeys.mlkemPublicKey);
  const keySetHash = hashKeySet({ ecdsaPublicKey: publicKeys.ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation: body.attestation });
  const file = join(dirname(path), `registration-${keySetHash.slice(2, 10)}.json`);
  await writeFile(file, `${JSON.stringify(registration, null, 2)}\n`);

  const approval =
    env.APP_ENV === "testnet" && !env.NODE_AGENT_TEE_ENABLED
      ? "Choose this file on the Operator page to have the keys approved. It holds no secrets:"
      : "Send this file to the SHARDS256 team for approval. It holds no secrets:";
  console.log(`${approval}
${file}

After the approval, register these values on the Operator page with the wallet ${env.NODE_AGENT_OPERATOR_ADDRESS}. The page reads them from the file.

GPU
${gpu}

ECDSA public key
${publicKeys.ecdsaPublicKey}

ML-DSA-44 key hash
${mldsaKeyHash}

ML-KEM-768 key hash
${mlkemKeyHash}

Attestation report${env.NODE_AGENT_TEE_ENABLED ? "" : " (a statement that this testnet node has no TEE)"}
${body.attestation}

Key set hash, to compare with the approval
${keySetHash}`);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { attestation: { type: "string" } } });
  const command = COMMANDS.find((name) => name === positionals[0]);
  if (!command || positionals.length !== 1) throw new Error(USAGE);
  if (values.attestation && command !== "register-info") throw new Error(USAGE);

  const env = loadEnv(nodeKeysEnvSchema, process.env, "node keys");
  const path = resolve(env.NODE_AGENT_KEYSTORE_PATH);
  switch (command) {
    case "init":
      await createKeystore(path, env.CHAIN_ID, env.NODE_AGENT_KEYSTORE_PASSPHRASE);
      return console.log(`Created ${path}. Back it up together with its passphrase, then run "register-info".`);
    case "rotate":
      await addKeySet(path, env.CHAIN_ID, env.NODE_AGENT_KEYSTORE_PASSPHRASE);
      return console.log(`Added new keys to ${path}. The old keys stay in use until the new ones are registered. Run "register-info" next.`);
    case "register-info":
      return registerInfo(env, path, values.attestation);
  }
}

try {
  await main();
} catch (error) {
  // A ConfigError names every missing key on its own line, and never a value.
  console.error(error instanceof ConfigError ? error.message : describeError(error));
  process.exitCode = 1;
}
