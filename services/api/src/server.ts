import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { apiEnvSchema, describeError, loadEnv } from "@shards256/config";
import { connect, createStore, NotIndexedError } from "@shards256/db";
import { NODE_HEARTBEAT_SECONDS, type ProtocolConfig } from "@shards256/types";
import { ROUTES } from "./contract.ts";
import { readBody, RequestError, sendJson } from "./http.ts";
import { handleNodeCall } from "./node-routes.ts";
import { createConfigReader } from "./protocol-config.ts";
import { readIndexAge } from "./queries/index-age.ts";
import { countAnchoredEpochs } from "./queries/jobs.ts";
import { createRateLimiter } from "./rate-limit.ts";

const NODE_PREFIX = "/node/";
/** The largest node request is a receipt with its ML-DSA signature, about 6 KB of JSON. */
const MAX_NODE_BODY_BYTES = 32 * 1024;
const RATE_LIMIT_PER_MINUTE = 300;
/** The chain makes several blocks per second, so an older index means that the indexer has stopped. */
const MAX_INDEX_AGE_SECONDS = 120;
/** Set by the Railway proxy. Without a proxy, as in local development, the socket address counts. */
const CLIENT_IP_HEADER = "x-real-ip";

const env = loadEnv(apiEnvSchema, process.env, "api");
const database = connect(env);
const store = createStore(database.sql, env.DATABASE_SCHEMA);
const rateLimiter = createRateLimiter(RATE_LIMIT_PER_MINUTE);
const readChainConfig = createConfigReader({
  rpcUrl: env.CHAIN_RPC_URL,
  chainId: env.CHAIN_ID,
  contracts: {
    operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
    operatorStaking: env.CONTRACT_OPERATOR_STAKING_ADDRESS,
    poolFactory: env.CONTRACT_POOL_FACTORY_ADDRESS,
    jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
    epochVerifier: env.CONTRACT_EPOCH_VERIFIER_ADDRESS,
    revenueSplitter: env.CONTRACT_REVENUE_SPLITTER_ADDRESS,
  },
});
const readContext = {
  chainId: env.CHAIN_ID,
  jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
  heartbeatSeconds: NODE_HEARTBEAT_SECONDS,
};
const nodeRouteOptions = { ...readContext, store, operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS };

function applyCors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("vary", "Origin");
  const { origin } = req.headers;
  if (origin === env.WEB_SITE_URL) res.setHeader("access-control-allow-origin", origin);
}

function clientAddress(req: IncomingMessage): string | undefined {
  const value = req.headers[CLIENT_IP_HEADER];
  return (Array.isArray(value) ? value[0] : value) ?? req.socket.remoteAddress;
}

/** Ready when the database answers and the indexer keeps up with the chain. */
async function sendReadiness(res: ServerResponse): Promise<void> {
  try {
    const indexAgeSeconds = await store.read(readIndexAge);
    const ok = indexAgeSeconds <= MAX_INDEX_AGE_SECONDS;
    sendJson(res, ok ? 200 : 503, { ok, indexAgeSeconds });
  } catch (error) {
    console.error("[api] not ready:", describeError(error));
    sendJson(res, 503, { ok: false });
  }
}

async function readConfig(): Promise<ProtocolConfig> {
  const [chain, anchoredEpochs] = await Promise.all([
    readChainConfig().catch((error: unknown) => {
      console.error("[api] cannot read the contracts:", describeError(error));
      throw new RequestError(503, "The chain cannot be read");
    }),
    store.read(countAnchoredEpochs),
  ]);
  return { ...chain, bitcoin: { confirmations: env.BITCOIN_CONFIRMATIONS, anchoredEpochs }, maxUploadBytes: env.MAX_UPLOAD_BYTES };
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  applyCors(req, res);

  // Only the path is used, so the base is a constant rather than the client-controlled Host header.
  const { pathname } = new URL(req.url ?? "/", "http://service.internal");
  if (req.method === "GET" && pathname === "/health") return sendJson(res, 200, { ok: true, service: "api" });
  if (req.method === "GET" && pathname === "/ready") return sendReadiness(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type" });
    res.end();
    return;
  }

  const waitSeconds = rateLimiter.check(clientAddress(req) ?? "unknown");
  if (waitSeconds !== null) {
    res.setHeader("retry-after", waitSeconds);
    throw new RequestError(429, "Too many requests");
  }

  if (req.method === "GET" && pathname === "/config") return sendJson(res, 200, await readConfig());

  if (pathname.startsWith(NODE_PREFIX)) {
    const body = await readBody(req, MAX_NODE_BODY_BYTES);
    const segments = pathname.slice(NODE_PREFIX.length).split("/");
    const result = await handleNodeCall(nodeRouteOptions, { method: req.method ?? "", segments, path: pathname, headers: req.headers, body });
    if (result === undefined) throw new RequestError(404, "Not found");
    return sendJson(res, 200, result);
  }

  const [resource, parameter, ...rest] = pathname.slice(1).split("/");
  const route = ROUTES.find(
    (item) =>
      item.method === req.method &&
      item.resource === resource &&
      (item.parameter === null) === (parameter === undefined) &&
      rest.length === 0,
  );
  if (!route) throw new RequestError(404, "Not found");
  if (route.parameter && !route.parameter.test(parameter ?? "")) throw new RequestError(400, "Invalid identifier");
  const { read } = route;
  if (!read) throw new RequestError(501, "Not available yet");

  const result = await store.read((sql) => read({ ...readContext, sql }, (parameter ?? "").toLowerCase()));
  if (result === null) throw new RequestError(404, "Not found");
  sendJson(res, 200, result);
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error: unknown) => {
    if (res.headersSent) {
      res.destroy();
    } else if (error instanceof RequestError) {
      sendJson(res, error.status, { error: error.message });
    } else if (error instanceof NotIndexedError) {
      // An empty list or a 404 would claim that nothing exists onchain. Until the indexer has run, the API cannot know that.
      sendJson(res, 503, { error: "Not indexed yet" });
    } else {
      console.error("[api] request failed:", describeError(error));
      sendJson(res, 500, { error: "Internal error" });
    }
  });
});

server.listen(env.API_PORT, "0.0.0.0", () => {
  console.log(`[api] listening on http://0.0.0.0:${env.API_PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void database.close().then(() => process.exit(0));
    });
  });
}
