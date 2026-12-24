import { operatorRegistryAbi } from "@shards256/contracts-sdk";
import { equalHex, sha256Hex } from "@shards256/crypto";
import type { Hex } from "@shards256/types";
import type { PublicClient } from "viem";
import { JobError } from "./job-error.ts";
import { openKeySet, readKeystore, type NodeKeySet } from "./keystore.ts";

export interface RegisteredKeysOptions {
  chain: PublicClient;
  chainId: number;
  operatorRegistry: Hex;
  operator: Hex;
  keystorePath: string;
  passphrase: string;
}

export interface RegisteredKeys {
  mldsaKeyHash: Hex;
  /** SHA-256 of the attestation report that came with the keys. Every receipt repeats it. */
  attestationHash: Hex;
}

/** What the operator has registered now. Null before the registration. */
export async function readRegisteredKeys({ chain, operatorRegistry, operator }: RegisteredKeysOptions): Promise<RegisteredKeys | null> {
  const registry = { address: operatorRegistry, abi: operatorRegistryAbi, args: [operator] } as const;
  if ((await chain.readContract({ ...registry, functionName: "keyCount" })) === 0n) return null;
  const { mldsaKeyHash, attestationHash } = await chain.readContract({ ...registry, functionName: "currentKeys" });
  return { mldsaKeyHash, attestationHash };
}

/** Opens the key set that is registered onchain. After "rotate", that is the old one until the operator registers the new one. */
export async function openRegisteredKeySet(options: RegisteredKeysOptions, mldsaKeyHash: Hex): Promise<NodeKeySet> {
  const keystore = await readKeystore(options.keystorePath, options.chainId);
  const keySet = keystore.keySets.find(({ publicKeys }) => equalHex(sha256Hex(publicKeys.mldsaPublicKey), mldsaKeyHash));
  if (!keySet) throw new Error("The keystore does not hold the keys that this operator registered");
  return openKeySet(keystore, keySet, options.passphrase);
}

/** Secret key that a job input was encrypted to. After a rotation, open jobs may still need an older one. */
export async function openEncryptionKey(options: RegisteredKeysOptions, mlkemKeyHash: Hex): Promise<Uint8Array> {
  const keystore = await readKeystore(options.keystorePath, options.chainId);
  const keySet = keystore.keySets.find(({ publicKeys }) => equalHex(sha256Hex(publicKeys.mlkemPublicKey), mlkemKeyHash));
  if (!keySet) throw new JobError("The input is encrypted to a key that this node does not have");
  return (await openKeySet(keystore, keySet, options.passphrase)).secrets.mlkemSecretKey;
}
