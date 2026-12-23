import { readOpReturn } from "@shards256/crypto";
import type { Hex } from "@shards256/types";
import type { AnchorTransaction } from "./verify-receipt.ts";

interface EsploraTransaction {
  vout: readonly { scriptpubkey: string }[];
  status: { confirmed: boolean; block_height?: number };
}

const HTTP_NOT_FOUND = 404;
const TXID = /^[\da-f]{64}$/i;

/** Reads anchor transactions from an Esplora API, such as `https://mempool.space/signet/api`. */
export const esploraAnchorReader =
  (apiUrl: string) =>
  async (txid: string): Promise<AnchorTransaction | null> => {
    if (!TXID.test(txid)) return null;
    const [transaction, tip] = await Promise.all([fetch(`${apiUrl}/tx/${txid}`), fetch(`${apiUrl}/blocks/tip/height`)]);
    if (transaction.status === HTTP_NOT_FOUND) return null;
    if (!transaction.ok || !tip.ok) throw new Error("The Bitcoin explorer did not answer");

    const { vout, status } = (await transaction.json()) as EsploraTransaction;
    const height = Number(await tip.text());
    const mined = status.confirmed && status.block_height !== undefined;
    return {
      opReturns: vout.flatMap(({ scriptpubkey }) => {
        const data = readOpReturn(`0x${scriptpubkey}` as Hex);
        return data ? [data] : [];
      }),
      confirmations: mined ? Math.max(0, height - status.block_height! + 1) : 0,
    };
  };
