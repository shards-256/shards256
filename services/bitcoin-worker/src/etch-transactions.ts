import { Address, NETWORK, OutScript, p2tr, p2wpkh, Script, TaprootControlBlock, TEST_NETWORK, Transaction } from "@scure/btc-signer";
import { pubECDSA, pubSchnorr } from "@scure/btc-signer/utils.js";
import { hexToBytes, type Hex } from "viem";
import { encodeEtching, runeCommitment, type Etching } from "./runestone.ts";

/** Value of the output that holds the Runes: the least that nodes pass on for a P2WSH or P2TR output. */
const POSTAGE_SATS = 330n;
/** The same limit for the P2WPKH change. */
const CHANGE_DUST_SATS = 294n;
const CHANGE_VBYTES = 31;
/** Lets a later transaction replace this one with a higher fee. */
const REPLACEABLE = 0xfffffffd;

export type BitcoinNetwork = "signet" | "mainnet";

export const networkOf = (network: BitcoinNetwork): typeof NETWORK => (network === "mainnet" ? NETWORK : TEST_NETWORK);

export interface FeeWallet {
  address: string;
  privateKey: Uint8Array;
}

/** The wallet that pays the Bitcoin fees. It never holds Runes. */
export function openFeeWallet(privateKey: Hex, network: BitcoinNetwork): FeeWallet {
  const key = hexToBytes(privateKey);
  return { address: p2wpkh(pubECDSA(key), networkOf(network)).address!, privateKey: key };
}

/** Script of the custody address. Only addresses with a script are accepted, because one key alone must not hold the supply. */
export function custodyScript(address: string, network: BitcoinNetwork): Uint8Array {
  const decoded = Address(networkOf(network)).decode(address);
  if (decoded.type !== "wsh" && decoded.type !== "tr") throw new Error("must be a P2WSH or P2TR address");
  return OutScript.encode(decoded);
}

export interface Coin {
  txid: string;
  index: number;
  sats: bigint;
}

export interface EtchTransactions {
  commitTxid: string;
  commitTx: string;
  revealTxid: string;
  revealTx: string;
  coins: readonly Coin[];
}

/** Spends the commit and creates the Rune. Output 0 is the runestone, output 1 holds the whole supply. */
function buildReveal(
  etching: Etching,
  custody: Uint8Array,
  privateKey: Uint8Array,
  commit: { txid: string; index?: number; sats: bigint },
  network: BitcoinNetwork,
) {
  // ord looks for the name in the script that the reveal shows. The key makes sure that nobody else can spend the commit.
  const tapscript = Script.encode([runeCommitment(etching.name), "DROP", pubSchnorr(privateKey), "CHECKSIG"]);
  const payment = p2tr(undefined, { script: tapscript }, networkOf(network), true);
  const transaction = new Transaction({ allowUnknownOutputs: true, allowUnknownInputs: true });
  transaction.addInput({
    txid: commit.txid,
    index: commit.index ?? 0,
    sequence: REPLACEABLE,
    witnessUtxo: { script: payment.script, amount: commit.sats },
    tapLeafScript: payment.tapLeafScript,
  });
  transaction.addOutput({ script: encodeEtching(etching), amount: 0n });
  transaction.addOutput({ script: custody, amount: POSTAGE_SATS });
  transaction.signIdx(privateKey, 0);
  const input = transaction.getInput(0);
  const signature = input.tapScriptSig?.[0]?.[1];
  const [controlBlock] = payment.tapLeafScript![0]!;
  if (!signature) throw new Error("The reveal could not be signed");
  transaction.updateInput(0, { finalScriptWitness: [signature, tapscript, TaprootControlBlock.encode(controlBlock)] }, true);
  return { transaction, script: payment.script, address: payment.address };
}

/** Null when the coins are not enough. Change that is too small for an output goes to the miners. */
function buildCommit(wallet: FeeWallet, coins: readonly Coin[], script: Uint8Array, sats: bigint, feeRate: bigint, network: BitcoinNetwork) {
  const payment = p2wpkh(pubECDSA(wallet.privateKey), networkOf(network));
  const total = coins.reduce((sum, coin) => sum + coin.sats, 0n);
  const build = (change: bigint | null) => {
    const transaction = new Transaction();
    for (const { txid, index, sats: amount } of coins) {
      transaction.addInput({ txid, index, sequence: REPLACEABLE, witnessUtxo: { script: payment.script, amount } });
    }
    transaction.addOutput({ script, amount: sats });
    if (change !== null) transaction.addOutput({ script: payment.script, amount: change });
    transaction.sign(wallet.privateKey);
    transaction.finalize();
    return transaction;
  };
  if (total < sats) return null;
  const change = total - sats - BigInt(build(null).vsize + CHANGE_VBYTES) * feeRate;
  if (change >= CHANGE_DUST_SATS) return build(change);
  const withoutChange = build(null);
  return total - sats >= BigInt(withoutChange.vsize) * feeRate ? withoutChange : null;
}

export interface EtchOptions {
  etching: Etching;
  wallet: FeeWallet;
  custody: Uint8Array;
  /** Coins of the fee wallet that hold nothing but bitcoin. */
  coins: readonly Coin[];
  /** Satoshis per virtual byte. */
  feeRate: number;
  network: BitcoinNetwork;
}

export interface CommitTarget {
  commitAddress: string;
  requiredSats: bigint;
}

/** Computes the deterministic P2TR commit address and required sats for a user-funded Rune etch. */
export function prepareCommitTarget({
  etching,
  wallet,
  custody,
  feeRate,
  network,
}: Omit<EtchOptions, "coins">): CommitTarget {
  const bufferedRate = BigInt(Math.max(feeRate + 2, Math.ceil(feeRate * 1.25)));
  const placeholder = buildReveal(etching, custody, wallet.privateKey, { txid: "11".repeat(32), index: 0, sats: POSTAGE_SATS }, network);
  if (!placeholder.address) throw new Error("Could not derive commit address");
  return {
    commitAddress: placeholder.address,
    requiredSats: POSTAGE_SATS + BigInt(placeholder.transaction.vsize) * bufferedRate,
  };
}

/** Builds and signs the reveal transaction spending a confirmed user-funded commit UTXO. */
export function buildRevealFromFunding({
  etching,
  custody,
  wallet,
  commit,
  network,
}: {
  etching: Etching;
  custody: Uint8Array;
  wallet: FeeWallet;
  commit: { txid: string; index: number; sats: bigint };
  network: BitcoinNetwork;
}): { revealTxid: string; revealTx: string } {
  const { transaction } = buildReveal(etching, custody, wallet.privateKey, commit, network);
  return { revealTxid: transaction.id, revealTx: transaction.hex };
}

/** Signs the commit and its reveal together, so both can be stored before anything is sent. */
export function buildEtch({ etching, wallet, custody, coins, feeRate, network }: EtchOptions): EtchTransactions {
  const rate = BigInt(feeRate);
  const placeholder = buildReveal(etching, custody, wallet.privateKey, { txid: "11".repeat(32), sats: POSTAGE_SATS }, network);
  const commitSats = POSTAGE_SATS + BigInt(placeholder.transaction.vsize) * rate;

  const largestFirst = [...coins].sort((a, b) => Number(b.sats - a.sats));
  for (let count = 1; count <= largestFirst.length; count += 1) {
    const used = largestFirst.slice(0, count);
    const commit = buildCommit(wallet, used, placeholder.script, commitSats, rate, network);
    if (!commit) continue;
    const reveal = buildReveal(etching, custody, wallet.privateKey, { txid: commit.id, sats: commitSats }, network).transaction;
    return { commitTxid: commit.id, commitTx: commit.hex, revealTxid: reveal.id, revealTx: reveal.hex, coins: used };
  }
  throw new Error(`the fee wallet ${wallet.address} needs more confirmed bitcoin, more than ${commitSats} satoshis for this etch`);
}
