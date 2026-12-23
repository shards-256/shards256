/**
 * Prints new protocol keys. Run it on a trusted machine, and store the two secret values in the env of the
 * orchestrator only. The public values go into the env of the contract deployment.
 */
import { randomBytes } from "node:crypto";
import { generateMldsaKeyPair } from "@shards256/crypto";
import { bytesToHex } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";

const seed = new Uint8Array(randomBytes(32));
const ecdsaPrivateKey = generatePrivateKey();
console.log(`# SECRET, orchestrator only
PROTOCOL_MLDSA_SEED=${bytesToHex(seed)}
PROTOCOL_ECDSA_PRIVATE_KEY=${ecdsaPrivateKey}

# Public, for the contract deployment
EPOCH_MLDSA_PUBLIC_KEY=${generateMldsaKeyPair(seed).publicKey}
EPOCH_ECDSA_SIGNER_ADDRESS=${privateKeyToAddress(ecdsaPrivateKey)}`);
