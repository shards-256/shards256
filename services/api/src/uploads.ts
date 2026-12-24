import { equalHex, hashManifest, uploadMessage } from "@shards256/crypto";
import type { Store } from "@shards256/db";
import type { Hex, UploadTicket, VerifiedUpload } from "@shards256/types";
import type { PublicClient } from "viem";
import { z } from "zod";
import { RequestError } from "./http.ts";
import { inputManifestSchema } from "./manifests.ts";
import { hexOf, parse, parseJson } from "./parse.ts";
import { createUpload, deleteUploads, listExpiredUploads, markVerified, readUpload, requireOpenPool } from "./queries/uploads.ts";
import type { FileCheck, FileStorage } from "./storage.ts";

/** Signatures of smart accounts are longer than the 65 bytes of a normal wallet. */
const SIGNATURE = /^0x([\da-f]{2}){65,4096}$/i;

const requestSchema = z.strictObject({
  manifest: inputManifestSchema,
  signature: z.string().regex(SIGNATURE, { error: "must be a wallet signature" }).transform((value) => value as Hex),
});

export interface UploadOptions {
  store: Store;
  storage: FileStorage;
  checkFile: FileCheck;
  chain: PublicClient;
  chainId: number;
  jobMarket: Hex;
  /** Largest file before encryption. */
  maxUploadBytes: number;
}

export const inputPath = (manifestHash: string): string => `inputs/${manifestHash}`;
const uriOf = (manifestHash: string): string => `shards256://inputs/${manifestHash}`;

export interface Uploads {
  /** `POST /uploads`: checks who asks and for which pool, then allows one upload. */
  request: (body: Buffer) => Promise<UploadTicket>;
  /** `POST /uploads/:manifestHash/verify`: reads the stored file and compares it with the manifest. */
  verify: (manifestHash: string) => Promise<VerifiedUpload>;
  /** Deletes files that got no job in time. Call it only while the index is current, or it misses new jobs. */
  removeExpired: () => Promise<number>;
}

export function createUploads({ store, storage, checkFile, chain, chainId, jobMarket, maxUploadBytes }: UploadOptions): Uploads {
  return {
    request: async (body) => {
      const { manifest, signature } = parseJson(requestSchema, body);
      const { binding } = manifest;
      if (binding.chainId !== chainId || !equalHex(binding.jobMarket, jobMarket)) {
        throw new RequestError(400, "The file was encrypted for another chain or another JobMarket");
      }
      if (manifest.plaintextBytes > maxUploadBytes) throw new RequestError(413, `The file is larger than ${maxUploadBytes} bytes`);

      const manifestHash = hashManifest(manifest);
      await store.read((sql) => requireOpenPool(sql, { ...binding, recipientKeyHash: manifest.recipientKeyHash }));
      // Asks the chain, because the wallet may be a contract.
      const signed = await chain.verifyMessage({ address: binding.client, message: uploadMessage(manifestHash), signature });
      if (!signed) throw new RequestError(401, "The signature is not from the wallet in the manifest");

      await store.write((sql) => createUpload(sql, { manifestHash, client: binding.client, manifest }));
      return { uploadUrl: await storage.createUploadUrl(inputPath(manifestHash)) };
    },

    verify: async (value) => {
      const manifestHash = parse(hexOf(32), value);
      const upload = await store.read((sql) => readUpload(sql, manifestHash));
      if (!upload) throw new RequestError(404, "Unknown upload");
      if (!upload.verified) {
        await checkFile(inputPath(manifestHash), upload.manifest);
        await store.write((sql) => markVerified(sql, manifestHash));
      }
      return { uri: uriOf(manifestHash) };
    },

    removeExpired: async () => {
      const expired = await store.read(listExpiredUploads);
      if (expired.length === 0) return 0;
      // The rows go last, so a failed deletion is tried again.
      await storage.remove(expired.map(inputPath));
      await store.write((sql) => deleteUploads(sql, expired));
      return expired.length;
    },
  };
}
