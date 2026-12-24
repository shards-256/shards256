import type { NodePublicKeys, NodeRegistration } from "@shards256/types";
import { bytesToHex, concatHex, encodeAbiParameters, hexToBytes, keccak256, stringToHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { publicKeyToAddress } from "viem/utils";
import { concatBytes, domainTag, randomBytes, sha256Hex } from "./bytes.ts";
import { encryptionPublicKey, generateEncryptionKeyPair } from "./result-key.ts";
import { generateMldsaKeyPair, type HybridSigningKey } from "./signatures.ts";

const REGISTRATION_DOMAIN = domainTag("shards256/node-registration/v1");
const SECRET_BYTES = 32;

/** The three secrets of a node, 32 bytes each. */
export interface NodeSecrets {
  mldsaSeed: Uint8Array;
  ecdsaPrivateKey: Hex;
  mlkemSecretKey: Uint8Array;
}

export const generateNodeSecrets = (): NodeSecrets => ({
  mldsaSeed: randomBytes(SECRET_BYTES),
  ecdsaPrivateKey: generatePrivateKey(),
  mlkemSecretKey: generateEncryptionKeyPair().secretKey,
});

export const nodePublicKeys = ({ mldsaSeed, ecdsaPrivateKey, mlkemSecretKey }: NodeSecrets): NodePublicKeys => ({
  ecdsaPublicKey: privateKeyToAccount(ecdsaPrivateKey).publicKey,
  mldsaPublicKey: generateMldsaKeyPair(mldsaSeed).publicKey,
  mlkemPublicKey: encryptionPublicKey(mlkemSecretKey),
});

export const nodeSigningKey = ({ mldsaSeed, ecdsaPrivateKey }: NodeSecrets): HybridSigningKey => ({
  mldsaSecretKey: generateMldsaKeyPair(mldsaSeed).secretKey,
  ecdsaPrivateKey,
});

export interface KeySet {
  ecdsaPublicKey: Hex;
  mldsaKeyHash: Hex;
  mlkemKeyHash: Hex;
  attestation: Hex;
}

/** Same hash as OperatorRegistry.hashKeySet, which the approver confirms for one wallet. */
export const hashKeySet = ({ ecdsaPublicKey, mldsaKeyHash, mlkemKeyHash, attestation }: KeySet): Hex =>
  keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }],
      [publicKeyToAddress(ecdsaPublicKey), mldsaKeyHash, mlkemKeyHash, sha256Hex(attestation)],
    ),
  );

type RegistrationBody = Omit<NodeRegistration, "format" | "version" | "signature">;

/** Digest that both node keys sign, which proves that the operator holds the keys it asks to register. */
export const hashRegistration = (registration: RegistrationBody): Hex =>
  sha256Hex(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }],
      [
        REGISTRATION_DOMAIN,
        BigInt(registration.chainId),
        registration.operatorRegistry,
        registration.operator,
        sha256Hex(
          concatHex([
            sha256Hex(registration.ecdsaPublicKey),
            sha256Hex(registration.mldsaPublicKey),
            sha256Hex(registration.mlkemPublicKey),
            sha256Hex(registration.attestation),
          ]),
        ),
      ],
    ),
  );

/**
 * What a testnet node registers in place of a TEE report when its hardware has none. It says so in plain text, so nobody
 * can take the hash onchain for a hardware attestation.
 */
export const statementWithoutTee = (registration: Omit<RegistrationBody, "attestation">): Hex =>
  stringToHex(
    [
      "SHARDS256 node keys without a TEE attestation",
      `chain ${registration.chainId}`,
      `registry ${registration.operatorRegistry.toLowerCase()}`,
      `operator ${registration.operator.toLowerCase()}`,
      `ecdsa ${publicKeyToAddress(registration.ecdsaPublicKey).toLowerCase()}`,
      `ml-dsa-44 ${sha256Hex(registration.mldsaPublicKey)}`,
      `ml-kem-768 ${sha256Hex(registration.mlkemPublicKey)}`,
    ].join("\n"),
  );

/** One byte string for the keystore file. `decodeNodeSecrets` reads it back. */
export const encodeNodeSecrets = ({ mldsaSeed, ecdsaPrivateKey, mlkemSecretKey }: NodeSecrets): Uint8Array =>
  concatBytes(mldsaSeed, hexToBytes(ecdsaPrivateKey), mlkemSecretKey);

export function decodeNodeSecrets(bytes: Uint8Array): NodeSecrets {
  if (bytes.length !== 3 * SECRET_BYTES) throw new Error("The node secrets have the wrong length");
  return {
    mldsaSeed: bytes.slice(0, SECRET_BYTES),
    ecdsaPrivateKey: bytesToHex(bytes.slice(SECRET_BYTES, 2 * SECRET_BYTES)),
    mlkemSecretKey: bytes.slice(2 * SECRET_BYTES),
  };
}
