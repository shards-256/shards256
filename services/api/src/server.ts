import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { apiEnvSchema, describeError, loadEnv } from "@shards256/config";
import { connect, createStore, NotIndexedError } from "@shards256/db";
import { NODE_HEARTBEAT_SECONDS, type ProtocolConfig } from "@shards256/types";
import { createPublicClient, http } from "viem";
import { z } from "zod";
import { createApprovals } from "./approvals.ts";
import { ROUTES } from "./contract.ts";
import { readBody, RequestError, sendJson } from "./http.ts";
import { parseJson } from "./parse.ts";
import { handleNodeCall } from "./node-routes.ts";
import { createConfigReader } from "./protocol-config.ts";
import { createPoolMetadata } from "./pool-metadata.ts";
import { readIndexAge } from "./queries/index-age.ts";
import { countAnchoredEpochs } from "./queries/jobs.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createResults } from "./results.ts";
import { connectStorage, createFileCheck } from "./storage.ts";
import { createUploads } from "./uploads.ts";

const NODE_PREFIX = "/node/";
const POOL_METADATA_PATH = /^\/pools\/(0x[\da-f]{64})\/metadata$/i;
const POOL_ETCH_COMMIT_PATH = /^\/pools\/(0x[\da-f]{64})\/etch-commit$/i;
const POOL_LOGO_PATH = /^\/pools\/(0x[\da-f]{64})\/logo$/i;
const etchCommitSchema = z.strictObject({ commitTxid: z.string().regex(/^[0-9a-f]{64}$/i) });
const RESULT_PATH = /^\/jobs\/(0x[\da-f]{64})\/result$/i;
const VERIFY_UPLOAD_PATH = /^\/uploads\/([^/]+)\/verify$/;
/** Enough for a receipt with its ML-DSA signature or an upload manifest, both under 10 KB. Files go straight to storage. */
const MAX_JSON_BODY_BYTES = 32 * 1024;
const MAX_METADATA_BODY_BYTES = 1024 * 1024;
const RATE_LIMIT_PER_MINUTE = 300;
/** The chain makes several blocks per second, so an older index means that the indexer has stopped. */
const MAX_INDEX_AGE_SECONDS = 120;
const CLEANUP_INTERVAL_MS = 10 * 60_000;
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
  bitcoinConfirmations: env.BITCOIN_CONFIRMATIONS,
};

const storage = connectStorage({ url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_STORAGE_BUCKET });
const fileOptions = {
  store,
  storage,
  checkFile: createFileCheck(storage),
  chainId: env.CHAIN_ID,
  jobMarket: env.CONTRACT_JOB_MARKET_ADDRESS,
  maxUploadBytes: env.MAX_UPLOAD_BYTES,
};
const chain = createPublicClient({ transport: http(env.CHAIN_RPC_URL) });
const uploads = createUploads({ ...fileOptions, chain });
const requestApproval = createApprovals({ store, chain, chainId: env.CHAIN_ID, operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS });
const poolMetadata = createPoolMetadata({ store, chain });
const results = createResults(fileOptions);
const nodeRouteOptions = { ...readContext, store, results, operatorRegistry: env.CONTRACT_OPERATOR_REGISTRY_ADDRESS };

function applyCors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("vary", "Origin");
  const { origin } = req.headers;
  if (origin === env.WEB_SITE_URL) res.setHeader("access-control-allow-origin", origin);
}

function clientAddress(req: IncomingMessage): string | undefined {
  const value = req.headers[CLIENT_IP_HEADER];
  return (Array.isArray(value) ? value[0] : value) ?? req.socket.remoteAddress;
}

const isCurrent = (indexAgeSeconds: number | null): boolean => indexAgeSeconds !== null && indexAgeSeconds <= MAX_INDEX_AGE_SECONDS;

/** Ready when the database answers and the indexer keeps up with the chain. */
async function sendReadiness(res: ServerResponse): Promise<void> {
  try {
    const indexAgeSeconds = await store.read(readIndexAge);
    const ok = isCurrent(indexAgeSeconds);
    sendJson(res, ok ? 200 : 503, { ok, indexAgeSeconds });
  } catch (error) {
    console.error("[api] not ready:", describeError(error));
    sendJson(res, 503, { ok: false });
  }
}

async function readConfig(): Promise<ProtocolConfig> {
  const [protocol, anchoredEpochs] = await Promise.all([
    readChainConfig().catch((error: unknown) => {
      console.error("[api] cannot read the contracts:", describeError(error));
      throw new RequestError(503, "The chain cannot be read");
    }),
    store.read(countAnchoredEpochs),
  ]);
  return { ...protocol, bitcoin: { confirmations: env.BITCOIN_CONFIRMATIONS, anchoredEpochs }, maxUploadBytes: env.MAX_UPLOAD_BYTES };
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
    const body = await readBody(req, MAX_JSON_BODY_BYTES);
    const segments = pathname.slice(NODE_PREFIX.length).split("/");
    const result = await handleNodeCall(nodeRouteOptions, { method: req.method ?? "", segments, path: pathname, headers: req.headers, body });
    if (result === undefined) throw new RequestError(404, "Not found");
    return sendJson(res, 200, result);
  }

  // On mainnet, the approver reviews the TEE report of every node first.
  if (env.APP_ENV === "testnet" && req.method === "POST" && pathname === "/approvals") {
    return sendJson(res, 200, await requestApproval(await readBody(req, MAX_JSON_BODY_BYTES)));
  }
  if (req.method === "POST" && pathname === "/uploads") {
    return sendJson(res, 200, await uploads.request(await readBody(req, MAX_JSON_BODY_BYTES)));
  }
  const verifyHash = req.method === "POST" ? VERIFY_UPLOAD_PATH.exec(pathname)?.[1] : undefined;
  if (verifyHash) return sendJson(res, 200, await uploads.verify(verifyHash));

  const metadataPoolId = req.method === "POST" ? POOL_METADATA_PATH.exec(pathname)?.[1] : undefined;
  if (metadataPoolId) {
    return sendJson(res, 200, await poolMetadata.save(metadataPoolId, await readBody(req, MAX_METADATA_BODY_BYTES)));
  }

  const etchCommitPoolId = req.method === "POST" ? POOL_ETCH_COMMIT_PATH.exec(pathname)?.[1] : undefined;
  if (etchCommitPoolId) {
    const { commitTxid } = parseJson(etchCommitSchema, await readBody(req, MAX_JSON_BODY_BYTES));
    const poolId = etchCommitPoolId.toLowerCase();
    const updated = await store.write(async (sql) => {
      const rows = await sql<{ pool_id: string }[]>`
        update rune_etchings
        set commit_txid = ${commitTxid.toLowerCase()}, updated_at = now()
        where pool_id = ${poolId} and stage = 'awaiting_funding' and commit_txid is null
        returning pool_id`;
      return rows.length > 0;
    });
    if (!updated) throw new RequestError(409, "Pool is not awaiting funding or already has a commit transaction");
    return sendJson(res, 200, { ok: true });
  }

  const logoPoolId = req.method === "GET" ? POOL_LOGO_PATH.exec(pathname)?.[1] : undefined;
  if (logoPoolId) {
    const logo = await poolMetadata.readLogo(logoPoolId);
    if (!logo) throw new RequestError(404, "Pool logo not found");
    res.writeHead(200, { "content-type": logo.mime, "cache-control": "public, max-age=300" });
    res.end(logo.data);
    return;
  }

  const resultJobId = req.method === "GET" ? RESULT_PATH.exec(pathname)?.[1] : undefined;
  if (resultJobId) {
    const result = await results.read(resultJobId.toLowerCase());
    if (!result) throw new RequestError(404, "This job has no result yet");
    return sendJson(res, 200, result);
  }

  const [resource, parameter, ...rest] = pathname.slice(1).split("/");
  const route = req.method === "GET" && ROUTES.find(
    (item) =>
      item.resource === resource &&
      (item.parameter === null) === (parameter === undefined) &&
      rest.length === 0,
  );
  if (!route) throw new RequestError(404, "Not found");
  if (route.parameter && !route.parameter.test(parameter ?? "")) throw new RequestError(400, "Invalid identifier");

  const result = await store.read((sql) => route.read({ ...readContext, sql }, (parameter ?? "").toLowerCase()));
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

async function cleanUp(): Promise<void> {
  try {
    // An old index may not show a job that uses the file.
    if (!isCurrent(await store.read(readIndexAge))) return;
    const removed = (await uploads.removeExpired()) + (await results.removeExpired());
    if (removed > 0) console.log(`[api] deleted ${removed} files that no job or receipt uses`);
  } catch (error) {
    console.error("[api] cannot delete old files, will try again:", describeError(error));
  }
}
const cleanUpTimer = setInterval(() => void cleanUp(), CLEANUP_INTERVAL_MS);

server.listen(env.API_PORT, "0.0.0.0", () => {
  console.log(`[api] listening on http://0.0.0.0:${env.API_PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    clearInterval(cleanUpTimer);
    server.close(() => {
      void database.close().then(() => process.exit(0));
    });
  });
}
