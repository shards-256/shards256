import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  decodeNodeSecrets,
  encodeNodeSecrets,
  generateNodeSecrets,
  nodePublicKeys,
  openWithPassphrase,
  sealWithPassphrase,
  type NodeSecrets,
} from "@shards256/crypto";
import type { NodePublicKeys, SealedSecret } from "@shards256/types";
import { z } from "zod";

/** Only the account that runs the node may read the keystore. */
const FILE_MODE = 0o600;
const DIRECTORY_MODE = 0o700;

interface StoredKeySet {
  publicKeys: NodePublicKeys;
  sealed: SealedSecret;
}

/** Oldest first. Old keys stay, because jobs that were encrypted to them may still be open after a rotation. */
export interface Keystore {
  format: "shards256-node-keystore";
  version: 1;
  chainId: number;
  keySets: StoredKeySet[];
}

export interface NodeKeySet {
  publicKeys: NodePublicKeys;
  secrets: NodeSecrets;
}

const hexField = z.templateLiteral(["0x", z.string().regex(/^([\da-f]{2})+$/)]);
const keystoreSchema = z.object({
  format: z.literal("shards256-node-keystore"),
  version: z.literal(1),
  chainId: z.int(),
  keySets: z
    .array(
      z.object({
        publicKeys: z.object({ ecdsaPublicKey: hexField, mldsaPublicKey: hexField, mlkemPublicKey: hexField }),
        sealed: z.object({ salt: hexField, iv: hexField, ciphertext: hexField }),
      }),
    )
    .min(1),
});

/** Ties the sealed secrets to their public keys and to one chain. */
const publicPart = (chainId: number, { ecdsaPublicKey, mldsaPublicKey, mlkemPublicKey }: NodePublicKeys): Uint8Array =>
  new TextEncoder().encode([chainId, ecdsaPublicKey, mldsaPublicKey, mlkemPublicKey].join("|"));

async function generateKeySet(chainId: number, passphrase: string): Promise<StoredKeySet> {
  const secrets = generateNodeSecrets();
  const publicKeys = nodePublicKeys(secrets);
  return { publicKeys, sealed: await sealWithPassphrase(encodeNodeSecrets(secrets), publicPart(chainId, publicKeys), passphrase) };
}

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

export async function createKeystore(path: string, chainId: number, passphrase: string): Promise<void> {
  const keystore: Keystore = { format: "shards256-node-keystore", version: 1, chainId, keySets: [await generateKeySet(chainId, passphrase)] };
  await mkdir(dirname(path), { recursive: true, mode: DIRECTORY_MODE });
  try {
    // "wx" fails when the file exists: overwriting it would destroy the only copy of the keys.
    await writeFile(path, `${JSON.stringify(keystore, null, 2)}\n`, { mode: FILE_MODE, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new Error(`${path} already exists. Use "rotate" to add new keys to it.`);
  }
}

export async function readKeystore(path: string, chainId: number): Promise<Keystore> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if (!isMissing(error)) throw error;
    throw new Error(`${path} does not exist. Run "init" first.`);
  }
  const keystore = keystoreSchema.parse(JSON.parse(content));
  if (keystore.chainId !== chainId) throw new Error(`${path} belongs to chain ${keystore.chainId}, not ${chainId}`);
  return keystore;
}

export async function openKeySet({ chainId }: Keystore, { publicKeys, sealed }: StoredKeySet, passphrase: string): Promise<NodeKeySet> {
  let secrets: NodeSecrets;
  try {
    secrets = decodeNodeSecrets(await openWithPassphrase(sealed, publicPart(chainId, publicKeys), passphrase));
  } catch {
    throw new Error("The passphrase is wrong, or the keystore was changed");
  }
  return { publicKeys, secrets };
}

export const openNewestKeySet = (keystore: Keystore, passphrase: string): Promise<NodeKeySet> =>
  openKeySet(keystore, keystore.keySets.at(-1)!, passphrase);

/** Adds new keys. The current passphrase is checked first, so one file never needs two passphrases. */
export async function addKeySet(path: string, chainId: number, passphrase: string): Promise<void> {
  const keystore = await readKeystore(path, chainId);
  await openNewestKeySet(keystore, passphrase);
  const next: Keystore = { ...keystore, keySets: [...keystore.keySets, await generateKeySet(chainId, passphrase)] };
  // A rename replaces the file in one step, so a crash cannot leave half a keystore.
  const draft = `${path}.new`;
  await writeFile(draft, `${JSON.stringify(next, null, 2)}\n`, { mode: FILE_MODE });
  await rename(draft, path);
}
