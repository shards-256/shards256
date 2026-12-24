import { z } from "zod";
import type { Bitcoin, BlockPosition } from "./bitcoin-rpc.ts";

const REQUEST_TIMEOUT_MS = 30_000;
const PAGE_SIZE = 500;
/** The free plan allows five requests per second. */
const REQUEST_INTERVAL_MS = 250;

const amountField = z.string().regex(/^\d+$/).transform(BigInt);
const hashField = z.string().regex(/^[\da-f]{64}$/);
const chainSchema = z.object({ bestBlockHash: hashField });
const statusSchema = z.object({ bestHeight: z.int() });
const runeSchema = z.object({
  runeid: z.string().regex(/^\d+:\d+$/),
  rune: z.string(),
  etching: z.string(),
  divisibility: z.int(),
  premine: amountField,
  mints: amountField,
  burned: amountField,
  mintable: z.boolean(),
});
const balanceSchema = z.object({ runeid: z.string(), amount: amountField });
const outputFields = { txid: hashField, vout: z.int() };
const runeListSchema = z.object({ total: z.int(), detail: z.array(runeSchema) });
const holdingsSchema = z.object({ total: z.int(), utxo: z.array(z.object({ ...outputFields, runes: z.array(balanceSchema) })) });
const coinsSchema = z.object({ utxo: z.array(z.object({ ...outputFields, satoshi: z.int() })) });

export type IndexedRune = z.output<typeof runeSchema>;

export interface RuneOutput {
  txid: string;
  index: number;
  amount: bigint;
}

/** UniSat Open API. It knows which output holds which Runes, which Bitcoin Core does not. */
export function connectRuneIndexer(apiUrl: string, apiKey: string) {
  let nextRequest = 0;

  async function get<Schema extends z.ZodType>(schema: Schema, path: string, query: Record<string, string | number> = {}): Promise<z.output<Schema>> {
    const start = Math.max(Date.now(), nextRequest);
    nextRequest = start + REQUEST_INTERVAL_MS;
    await new Promise((resolve) => setTimeout(resolve, start - Date.now()));

    const url = new URL(`/v1/indexer/${path}`, apiUrl);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
    const response = await fetch(url, {
      headers: { accept: "application/json", authorization: `Bearer ${apiKey}` },
      // A redirect must not carry the key to another host.
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`UniSat answered ${response.status} to ${path}`);
    const body = z.object({ code: z.int(), msg: z.string().optional(), data: z.unknown() }).parse(await response.json());
    if (body.code !== 0) throw new Error(`UniSat answered code ${body.code} to ${path}: ${body.msg ?? ""}`);
    const data = schema.safeParse(body.data);
    if (!data.success) throw new Error(`UniSat sent an unexpected answer to ${path}: ${z.prettifyError(data.error)}`);
    return data.data;
  }

  return {
    bestBlockHash: async () => (await get(chainSchema, "blockchain/info")).bestBlockHash,
    /** Last block whose Runes are indexed. */
    height: async () => (await get(statusSchema, "runes/status")).bestHeight,
    /** Null when no Rune has this name, without spacers. */
    findRune: async (name: string): Promise<IndexedRune | null> => {
      // The search also returns longer names that contain this one.
      for (let start = 0; ; start += PAGE_SIZE) {
        const { total, detail } = await get(runeListSchema, "runes/info-list", { rune: name, start, limit: PAGE_SIZE });
        const found = detail.find(({ rune }) => rune.replaceAll("•", "") === name);
        if (found) return found;
        if (start + detail.length >= total) return null;
        if (detail.length < PAGE_SIZE) throw new Error("UniSat sent an incomplete list of Runes");
      }
    },
    /** Every output of the address that holds the Rune. */
    holdings: async (address: string, runeId: string): Promise<RuneOutput[]> => {
      const holdings: RuneOutput[] = [];
      for (let start = 0; ; start += PAGE_SIZE) {
        const { total, utxo } = await get(holdingsSchema, `address/${address}/runes/${runeId}/utxo`, { start, limit: PAGE_SIZE });
        for (const { txid, vout, runes } of utxo) {
          const amount = runes.find(({ runeid }) => runeid === runeId)?.amount;
          if (amount) holdings.push({ txid, index: vout, amount });
        }
        if (start + utxo.length >= total) return holdings;
        if (utxo.length < PAGE_SIZE) throw new Error("UniSat sent an incomplete list of outputs");
      }
    },
    /** Outputs of an address without inscriptions. They can still hold Runes. */
    coins: async (address: string) =>
      (await get(coinsSchema, `address/${address}/utxo-data`, { cursor: 0, size: PAGE_SIZE })).utxo.map(({ txid, vout, satoshi }) => ({
        txid,
        index: vout,
        sats: BigInt(satoshi),
      })),
    holdsRunes: async (txid: string, index: number) => (await get(z.array(balanceSchema), `runes/utxo/${txid}/${index}/balance`)).length > 0,
  };
}

export type RuneIndexer = ReturnType<typeof connectRuneIndexer>;

/** The newest block, once the node and the indexer agree on it. The indexer's answers count only for this block. */
export async function readSharedTip(bitcoin: Bitcoin, indexer: RuneIndexer): Promise<BlockPosition> {
  const { blocks: height, bestblockhash: hash } = await bitcoin.chainInfo();
  // The same hash also proves that both are on the same network.
  const [indexedHash, indexedHeight] = [await indexer.bestBlockHash(), await indexer.height()];
  if (indexedHash !== hash || indexedHeight !== height) throw new Error(`UniSat has not indexed Bitcoin block ${height} yet`);
  return { height, hash };
}
