import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { describeError, loadEnv, orchestratorEnvSchema } from "@shards256/config";
import { generateMldsaKeyPair } from "@shards256/crypto";
import { connect, createStore } from "@shards256/db";
import { hexToBytes } from "viem";
import { approveOperators } from "./approvals.ts";
import { connectChain } from "./chain.ts";
import { checkNewReceipts } from "./check-receipts.ts";
import { advanceEpoch, type EpochOptions } from "./epochs.ts";
import { closeJobs, settleJobs } from "./settlement.ts";
import { handleSlashes, type SlashingOptions } from "./slashing.ts";

const POLL_INTERVAL_MS = 5_000;

const env = loadEnv(orchestratorEnvSchema, process.env, "orchestrator");
const database = connect(env);
const store = createStore(database.sql, env.DATABASE_SCHEMA);
const chain = connectChain({
  rpcUrl: env.CHAIN_RPC_URL,
  chainId: env.CHAIN_ID,
  jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
  operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
  operatorStaking: env.CONTRACT_OPERATOR_STAKING_ADDRESS,
  epochVerifier: env.CONTRACT_EPOCH_VERIFIER_ADDRESS,
  revenueSplitter: env.CONTRACT_REVENUE_SPLITTER_ADDRESS,
  privateKey: env.PROTOCOL_ECDSA_PRIVATE_KEY,
  slasherPrivateKey: env.SLASHER_PRIVATE_KEY,
});
const domain = {
  chainId: env.CHAIN_ID,
  jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
  epochVerifier: env.CONTRACT_EPOCH_VERIFIER_ADDRESS,
  revenueSplitter: env.CONTRACT_REVENUE_SPLITTER_ADDRESS,
};
const epochOptions: EpochOptions = {
  store,
  chain,
  domain,
  protocolContracts: [
    env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
    env.CONTRACT_OPERATOR_STAKING_ADDRESS,
    env.CONTRACT_POOL_FACTORY_ADDRESS,
    env.CONTRACT_JOB_MARKET_ADDRESS,
    env.CONTRACT_EPOCH_VERIFIER_ADDRESS,
    env.CONTRACT_REVENUE_SPLITTER_ADDRESS,
  ],
  signingKey: {
    mldsaSecretKey: generateMldsaKeyPair(hexToBytes(env.PROTOCOL_MLDSA_SEED)).secretKey,
    ecdsaPrivateKey: env.PROTOCOL_ECDSA_PRIVATE_KEY,
  },
};
const slashingOptions: SlashingOptions = {
  store,
  chain,
  domain: {
    chainId: env.CHAIN_ID,
    jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
    operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
    operatorStaking: env.CONTRACT_OPERATOR_STAKING_ADDRESS,
  },
};

const { OPERATOR_APPROVER_PRIVATE_KEY: approverKey } = env;
const TASKS = {
  ...(approverKey && { "approve operators": () => approveOperators(store, chain, approverKey) }),
  "check receipts": () => checkNewReceipts(store, chain, domain),
  "advance the epoch": () => advanceEpoch(epochOptions),
  "settle jobs": () => settleJobs(store, chain, domain),
  "close jobs": () => closeJobs(store, chain),
  "handle slashes": () => handleSlashes(slashingOptions),
};

const stopping = new AbortController();
let chainChecked = false;
/** True when every task of the last round succeeded. */
let healthy = false;

/** Runs every task, also when an earlier one failed: a stuck epoch must not hold back refunds. */
async function round(): Promise<boolean> {
  let succeeded = true;
  if (!chainChecked) {
    const chainId = await chain.chainId();
    if (chainId !== env.CHAIN_ID) throw new Error(`CHAIN_RPC_URL serves chain ${chainId}, but CHAIN_ID is ${env.CHAIN_ID}`);
    chainChecked = true;
  }
  for (const [name, task] of Object.entries(TASKS)) {
    if (stopping.signal.aborted) return succeeded;
    try {
      await task();
    } catch (error) {
      succeeded = false;
      console.error(`[orchestrator] could not ${name}, will try again:`, describeError(error));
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
      console.error("[orchestrator] round failed, will try again:", describeError(error));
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
  if (req.method === "GET" && pathname === "/health") return sendJson(res, 200, { ok: true, service: "orchestrator" });
  if (req.method === "GET" && pathname === "/ready") return sendJson(res, healthy ? 200 : 503, { ok: healthy });
  sendJson(res, 404, { error: "Not found" });
}

const server = createServer(handleRequest);
server.listen(env.ORCHESTRATOR_PORT, "0.0.0.0", () => {
  console.log(`[orchestrator] listening on http://0.0.0.0:${env.ORCHESTRATOR_PORT}`);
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
