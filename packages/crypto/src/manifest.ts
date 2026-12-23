import type { InputBinding, PayloadManifest, ResultBinding } from "@shards256/types";
import { encodeAbiParameters, hexToBytes, stringToHex, type Hex } from "viem";
import { domainTag, equalHex, sha256Hex } from "./bytes.ts";

const INPUT_DOMAIN = domainTag("shards256/input-binding/v1");
const RESULT_DOMAIN = domainTag("shards256/result-binding/v1");
const HEADER_DOMAIN = domainTag("shards256/payload-header/v1");
const MANIFEST_DOMAIN = domainTag("shards256/payload-manifest/v1");

export type PayloadHeader = Pick<PayloadManifest, "version" | "binding" | "recipientKeyHash" | "kemCiphertext" | "plaintextBytes">;

const hashInputBinding = (binding: InputBinding): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "address" },
        { type: "bytes32" },
      ],
      [
        INPUT_DOMAIN,
        BigInt(binding.chainId),
        binding.jobMarket,
        binding.poolId,
        stringToHex(binding.template, { size: 32 }),
        binding.client,
        sha256Hex(binding.resultPublicKey),
      ],
    ),
  );

const hashResultBinding = (binding: ResultBinding): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }],
      [RESULT_DOMAIN, BigInt(binding.chainId), binding.jobMarket, binding.jobId],
    ),
  );

/** Hash of everything known before encryption. It is the additional data of every AES-GCM operation. */
export function hashPayloadHeader(header: PayloadHeader): Hex {
  if (header.version !== 1) throw new Error("Unsupported payload version");
  const { binding } = header;
  return sha256Hex(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }],
      [
        HEADER_DOMAIN,
        binding.purpose === "input" ? hashInputBinding(binding) : hashResultBinding(binding),
        header.recipientKeyHash,
        sha256Hex(header.kemCiphertext),
        BigInt(header.plaintextBytes),
      ],
    ),
  );
}

/**
 * Hash recorded on-chain with a job, or signed in a receipt. It covers every field, so an untrusted
 * API cannot swap the result key, the wrapped key or the ciphertext.
 */
export const hashManifest = (manifest: PayloadManifest): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }],
      [
        MANIFEST_DOMAIN,
        hashPayloadHeader(manifest),
        sha256Hex(manifest.wrapIv),
        sha256Hex(manifest.wrappedKey),
        manifest.ciphertextHash,
      ],
    ),
  );

/**
 * True when a node's published public key matches the hash it registered in OperatorRegistry.
 * Only the hash lives on-chain; the full key is served off-chain and must be checked before use.
 */
export function matchesRegisteredKey(publicKey: Hex, registeredHash: Hex): boolean {
  return hexToBytes(publicKey).length > 0 && equalHex(sha256Hex(publicKey), registeredHash);
}
