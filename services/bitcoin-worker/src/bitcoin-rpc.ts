import { z } from "zod";

const REQUEST_TIMEOUT_MS = 60_000;
/** RPC_INVALID_ADDRESS_OR_KEY, the answer for a transaction that the node does not know. */
const NOT_FOUND = -5;
/** RPC_VERIFY_ALREADY_IN_UTXO_SET, the answer for a sent transaction that is already in a block. */
const ALREADY_MINED = -27;
const SATS_PER_BTC = 100_000_000;
const VBYTES_PER_KVB = 1_000;
/** Blocks within which a commit or reveal should be mined. */
const CONFIRMATION_TARGET = 3;
/** Below this, some nodes do not pass a transaction on. The market price is used when it is higher. */
const MINIMUM_FEE_RATE = 1;

const hashField = z.string().regex(/^[\da-f]{64}$/);
const chainInfoSchema = z.object({ chain: z.string(), blocks: z.int(), bestblockhash: hashField, initialblockdownload: z.boolean() });
const transactionSchema = z.object({ confirmations: z.int().optional(), blockhash: hashField.optional() });
const blockSchema = z.object({ height: z.int(), confirmations: z.int(), tx: z.array(hashField) });
const outputSchema = z.object({ confirmations: z.int(), value: z.number(), scriptPubKey: z.object({ hex: z.string() }) }).nullable();
const acceptanceSchema = z.array(
  z.object({ allowed: z.boolean().optional(), "reject-reason": z.string().optional(), "package-error": z.string().optional() }),
);

class RpcError extends Error {
  override name = "RpcError";
  readonly code: number;

  constructor(method: string, code: number, message: string) {
    super(`Bitcoin ${method}: ${message}`);
    this.code = code;
  }
}

export interface BlockPosition {
  height: number;
  hash: string;
}

export interface MinedTransaction extends BlockPosition {
  confirmations: number;
  /** Position in the block. */
  index: number;
}

/** Bitcoin Core with -txindex, own or hosted. The URL holds the API key or the RPC password, so it must never get into a log. */
export function connectBitcoin(rpcUrl: string) {
  const url = new URL(rpcUrl);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (url.username) {
    const credentials = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
    headers.authorization = `Basic ${Buffer.from(credentials).toString("base64")}`;
  }
  url.username = "";
  url.password = "";

  async function call<Schema extends z.ZodType>(schema: Schema, method: string, ...params: unknown[]): Promise<z.output<Schema>> {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "1.0", id: method, method, params }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // Errors of a method also arrive with status 500, together with a JSON body.
    const body = (await response.json().catch(() => null)) as { result?: unknown; error?: { code: number; message: string } | null } | null;
    if (!body) throw new Error(`Bitcoin ${method}: the node answered ${response.status}`);
    if (body.error) throw new RpcError(method, body.error.code, body.error.message);
    return schema.parse(body.result);
  }

  async function transaction(txid: string): Promise<z.output<typeof transactionSchema> | null> {
    try {
      return await call(transactionSchema, "getrawtransaction", txid, true);
    } catch (error) {
      if (error instanceof RpcError && error.code === NOT_FOUND) return null;
      throw error;
    }
  }

  return {
    chainInfo: () => call(chainInfoSchema, "getblockchaininfo"),

    /** Null when the node does not know the transaction, 0 while it waits for a block. */
    confirmations: async (txid: string): Promise<number | null> => {
      const found = await transaction(txid);
      return found && (found.confirmations ?? 0);
    },
    minedTransaction: async (txid: string): Promise<MinedTransaction | null> => {
      const hash = (await transaction(txid))?.blockhash;
      if (!hash) return null;
      const block = await call(blockSchema, "getblock", hash, 1);
      // Negative for a block that is no longer in the best chain.
      if (block.confirmations < 1) return null;
      return { hash, height: block.height, confirmations: block.confirmations, index: block.tx.indexOf(txid) };
    },
    /** Null when the output is spent, also by a transaction that is not in a block yet. */
    unspentOutput: async (txid: string, index: number) => {
      const output = await call(outputSchema, "gettxout", txid, index, true);
      return output && { confirmations: output.confirmations, sats: BigInt(Math.round(output.value * SATS_PER_BTC)), script: output.scriptPubKey.hex };
    },
    /** Whole satoshis per virtual byte. */
    feeRate: async (): Promise<number> => {
      const [estimate, mempool] = await Promise.all([
        call(z.object({ feerate: z.number().optional() }), "estimatesmartfee", CONFIRMATION_TARGET),
        call(z.object({ mempoolminfee: z.number() }), "getmempoolinfo"),
      ]);
      const btcPerKvb = Math.max(estimate.feerate ?? 0, mempool.mempoolminfee);
      return Math.max(MINIMUM_FEE_RATE, Math.ceil((btcPerKvb * SATS_PER_BTC) / VBYTES_PER_KVB));
    },
    /** Throws unless the node would take these transactions, each of which may spend an output of the one before. Sends nothing. */
    requireAcceptable: async (transactions: readonly string[]): Promise<void> => {
      for (const { allowed, ...reasons } of await call(acceptanceSchema, "testmempoolaccept", transactions)) {
        if (!allowed) throw new Error(`the Bitcoin node would refuse a transaction: ${reasons["reject-reason"] ?? reasons["package-error"] ?? "no reason given"}`);
      }
    },
    send: async (hex: string): Promise<void> => {
      try {
        await call(hashField, "sendrawtransaction", hex);
      } catch (error) {
        if (!(error instanceof RpcError && error.code === ALREADY_MINED)) throw error;
      }
    },
  };
}

export type Bitcoin = ReturnType<typeof connectBitcoin>;
