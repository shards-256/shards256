/** Etches the Rune of every requested pool, attests the reserves in custody and opens the pools. */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { bitcoinWorkerEnvSchema, describeError, loadEnv } from "@shards256/config";
import { connect, createStore } from "@shards256/db";
import { connectBitcoin } from "./bitcoin-rpc.ts";
import { connectChain } from "./chain.ts";
import { custodyScript, openFeeWallet } from "./etch-transactions.ts";
import { advanceEtchings } from "./etching.ts";
import { createPoolSteps } from "./pool-steps.ts";
import { updateReserves } from "./reserves.ts";
import { connectRuneIndexer } from "./rune-indexer.ts";

const POLL_INTERVAL_MS = 30_000;
/** Names that Bitcoin Core gives the networks. */
const CHAIN_NAMES = { signet: "signet", mainnet: "main" } as const;

const env = loadEnv(bitcoinWorkerEnvSchema, process.env, "bitcoin-worker");
const network = env.BITCOIN_NETWORK;
const wallet = openFeeWallet(env.BITCOIN_FEE_PRIVATE_KEY, network);
const script = readCustodyScript();
const database = connect(env);
const store = createStore(database.sql, env.DATABASE_SCHEMA);
const bitcoin = connectBitcoin(env.BITCOIN_RPC_URL);
const indexer = connectRuneIndexer(env.UNISAT_API_URL, env.UNISAT_API_KEY);

function readCustodyScript(): Uint8Array {
  try {
    return custodyScript(env.BITCOIN_CUSTODY_ADDRESS, network);
  } catch (error) {
    throw new Error(`BITCOIN_CUSTODY_ADDRESS is not usable on ${network}: ${describeError(error)}`);
  }
}

async function checkBitcoin(): Promise<void> {
  const info = await bitcoin.chainInfo();
  if (info.chain !== CHAIN_NAMES[network]) throw new Error(`BITCOIN_RPC_URL serves ${info.chain}, not ${network}`);
  if (info.initialblockdownload) throw new Error("Bitcoin Core is still syncing");
}

async function connectTasks() {
  const chain = await connectChain({
    rpcUrl: env.CHAIN_RPC_URL,
    chainId: env.CHAIN_ID,
    poolFactory: env.CONTRACT_POOL_FACTORY_ADDRESS,
    attestorKey: env.RESERVE_ATTESTOR_PRIVATE_KEY,
    activatorKey: env.POOL_ACTIVATOR_PRIVATE_KEY,
  });
  const shared = { store, chain, bitcoin, indexer, custodyScript: script, confirmations: env.BITCOIN_CONFIRMATIONS };
  const reserves = { ...shared, custodyAddress: env.BITCOIN_CUSTODY_ADDRESS, runStep: createPoolSteps("reserve") };
  const etchings = { ...shared, wallet, network, runStep: createPoolSteps("etch") };
  return {
    "update the reserves": () => updateReserves(reserves),
    "advance the etchings": () => advanceEtchings(etchings),
  };
}

const stopping = new AbortController();
let tasks: Awaited<ReturnType<typeof connectTasks>> | null = null;
/** True when every task of the last round succeeded. */
let healthy = false;

/** Runs every task, also when an earlier one failed: a stuck etch must not let an attestation expire. */
async function round(): Promise<boolean> {
  tasks ??= await connectTasks();
  await checkBitcoin();
  let succeeded = true;
  for (const [name, task] of Object.entries(tasks)) {
    if (stopping.signal.aborted) return succeeded;
    try {
      succeeded = (await task()) && succeeded;
    } catch (error) {
      succeeded = false;
      console.error(`[bitcoin-worker] could not ${name}, will try again:`, describeError(error));
    }
  }
  return succeeded;
}

async function run(): Promise<void> {
  while (!stopping.signal.aborted) {
    try {
      healthy = await round();
    } catch (error) {
      healthy = false;
      console.error("[bitcoin-worker] round failed, will try again:", describeError(error));
    }
    await sleep(POLL_INTERVAL_MS, undefined, { signal: stopping.signal }).catch(() => undefined);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** Health checks only. */
function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  // Only the path is used, so the base is a constant rather than the client-controlled Host header.
  const { pathname } = new URL(req.url ?? "/", "http://service.internal");
  if (req.method === "GET" && pathname === "/health") return sendJson(res, 200, { ok: true, service: "bitcoin-worker" });
  if (req.method === "GET" && pathname === "/ready") return sendJson(res, healthy ? 200 : 503, { ok: healthy });
  sendJson(res, 404, { error: "Not found" });
}

const server = createServer(handleRequest);
server.listen(env.BITCOIN_WORKER_PORT, "0.0.0.0", () => {
  console.log(`[bitcoin-worker] listening on http://0.0.0.0:${env.BITCOIN_WORKER_PORT}, fees are paid from ${wallet.address}`);
});
const running = run();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping.abort();
    server.close(() => {
      // The current task finishes first, so no transaction is left without its record.
      void running.then(database.close).then(() => process.exit(0));
    });
  });
}
