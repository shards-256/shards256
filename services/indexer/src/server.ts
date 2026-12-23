import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { describeError, indexerEnvSchema, loadEnv } from "@shards256/config";
import { connect } from "@shards256/db";
import { connectChain } from "./chain.ts";
import { createStore } from "./store.ts";
import { syncStep, type SyncOptions } from "./sync.ts";

/** Blocks per eth_getLogs request. */
const BLOCK_RANGE = 10_000;
/** Blocks to stay behind the head, about two seconds. A lagging RPC node returns no logs for a block it has not seen, without an error. */
const CONFIRMATIONS = 10;
const POLL_INTERVAL_MS = 2_000;

const env = loadEnv(indexerEnvSchema, process.env, "indexer");
const database = connect(env);
const chain = connectChain(env.CHAIN_RPC_URL);
const stopping = new AbortController();

const options: SyncOptions = {
  chain,
  store: createStore(database, env.DATABASE_SCHEMA),
  contracts: {
    operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
    operatorStaking: env.CONTRACT_OPERATOR_STAKING_ADDRESS,
    poolFactory: env.CONTRACT_POOL_FACTORY_ADDRESS,
    jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
    epochVerifier: env.CONTRACT_EPOCH_VERIFIER_ADDRESS,
    revenueSplitter: env.CONTRACT_REVENUE_SPLITTER_ADDRESS,
  },
  startBlock: env.INDEXER_START_BLOCK,
  blockRange: BLOCK_RANGE,
  confirmations: CONFIRMATIONS,
};

/** True after the last step succeeded and no blocks were left to read. */
let caughtUp = false;
let chainChecked = false;

async function step(): Promise<boolean> {
  if (!chainChecked) {
    const chainId = await chain.chainId();
    if (chainId !== env.CHAIN_ID) throw new Error(`CHAIN_RPC_URL serves chain ${chainId}, but CHAIN_ID is ${env.CHAIN_ID}`);
    chainChecked = true;
  }
  const result = await syncStep(options);
  if (result.kind === "rewound") console.warn(`[indexer] reorg: went back to ${result.block ?? "the start block"}`);
  if (result.kind === "indexed" && result.events > 0) console.log(`[indexer] block ${result.block}: ${result.events} events`);
  caughtUp = result.kind === "idle" || (result.kind === "indexed" && result.behind === 0);
  return caughtUp || result.kind === "retry";
}

async function run(): Promise<void> {
  while (!stopping.signal.aborted) {
    let wait = true;
    try {
      wait = await step();
    } catch (error) {
      caughtUp = false;
      console.error("[indexer] step failed, will try again:", describeError(error));
    }
    if (wait) await sleep(POLL_INTERVAL_MS, undefined, { signal: stopping.signal }).catch(() => undefined);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** Health checks only. Public data is served by services/api. */
function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  // Only the path is used, so the base is a constant rather than the client-controlled Host header.
  const { pathname } = new URL(req.url ?? "/", "http://service.internal");
  if (req.method === "GET" && pathname === "/health") return sendJson(res, 200, { ok: true, service: "indexer" });
  if (req.method === "GET" && pathname === "/ready") return sendJson(res, caughtUp ? 200 : 503, { ok: caughtUp });
  sendJson(res, 404, { error: "Not found" });
}

const server = createServer(handleRequest);
server.listen(env.INDEXER_PORT, "0.0.0.0", () => {
  console.log(`[indexer] listening on http://0.0.0.0:${env.INDEXER_PORT}`);
});
const running = run();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping.abort();
    server.close(() => {
      // The current step finishes first, so its transaction is not cut off.
      void running.then(database.close).then(() => process.exit(0));
    });
  });
}
