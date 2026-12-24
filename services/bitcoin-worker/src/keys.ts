/**
 * Creates the Bitcoin keys. Run it on a trusted machine. It writes nothing to disk.
 *
 *   npm run keys -- fee <signet|mainnet>                          key that pays the fees
 *   npm run keys -- signer                                        key of one custody signer, run by each signer alone
 *   npm run keys -- custody <signet|mainnet> <key> <key> <key>    2-of-3 address from the public keys of the signers
 */
import { randomBytes } from "node:crypto";
import { NETWORK, sortedMultisig, TEST_NETWORK, WIF } from "@scure/btc-signer";
import { pubECDSA } from "@scure/btc-signer/utils.js";
import { describeError } from "@shards256/config";
import { bytesToHex, hexToBytes } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { networkOf, openFeeWallet, type BitcoinNetwork } from "./etch-transactions.ts";

const REQUIRED_SIGNERS = 2;
const SIGNERS = 3;
const USAGE = "Usage: fee <signet|mainnet> | signer | custody <signet|mainnet> <key> <key> <key>";

function readNetwork(value: string | undefined): BitcoinNetwork {
  if (value !== "signet" && value !== "mainnet") throw new Error(USAGE);
  return value;
}

function readPublicKey(value: string): Uint8Array {
  if (!/^0[23][\da-f]{64}$/i.test(value)) throw new Error(`${value} is not a compressed public key`);
  return hexToBytes(`0x${value}`);
}

function printKeys([command, ...args]: string[]): string {
  if (command === "fee") {
    const network = readNetwork(args[0]);
    const privateKey = generatePrivateKey();
    return `# SECRET, bitcoin-worker only\nBITCOIN_FEE_PRIVATE_KEY=${privateKey}\n\n# Send ${network} bitcoin for the fees to\n${openFeeWallet(privateKey, network).address}`;
  }
  if (command === "signer" && args.length === 0) {
    const privateKey = new Uint8Array(randomBytes(32));
    return `# SECRET, keep it offline. No service needs it\n${WIF(NETWORK).encode(privateKey)}    (mainnet)\n${WIF(TEST_NETWORK).encode(privateKey)}    (signet)\n\n# Public key for the custody address\n${bytesToHex(pubECDSA(privateKey)).slice(2)}`;
  }
  if (command === "custody") {
    const network = readNetwork(args[0]);
    const keys = args.slice(1).map(readPublicKey);
    if (new Set(args.slice(1).map((key) => key.toLowerCase())).size !== SIGNERS || keys.length !== SIGNERS) {
      throw new Error(`The custody address needs ${SIGNERS} different public keys`);
    }
    return `BITCOIN_CUSTODY_ADDRESS=${sortedMultisig(REQUIRED_SIGNERS, keys, true, networkOf(network)).address}\n\n# Every signer needs this to spend\nwsh(sortedmulti(${REQUIRED_SIGNERS},${args.slice(1).join(",").toLowerCase()}))`;
  }
  throw new Error(USAGE);
}

try {
  console.log(printKeys(process.argv.slice(2)));
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
