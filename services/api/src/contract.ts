import type { ClientJobSummary, Hex, JobStatus, OperatorStatus, PayloadDownload, PoolDetail, PoolSummary, Position, ProtocolConfig, Receipt, SlashCase } from "@shards256/types";
import { listPositions, listSlashCases, readOperator } from "./queries/accounts.ts";
import { listClientJobs, readJob, readReceipt } from "./queries/jobs.ts";
import { listPools, readPool } from "./queries/pools.ts";
import type { Transaction } from "@shards256/db";

/** Response body of every public read route. */
export interface ApiResponses {
  "/config": ProtocolConfig;
  "/pools": PoolSummary[];
  "/pools/:poolId": PoolDetail;
  "/jobs/:jobId": JobStatus;
  "/client-jobs/:address": ClientJobSummary[];
  "/jobs/:jobId/result": PayloadDownload;
  "/receipts/:jobId": Receipt;
  "/positions/:address": Position[];
  "/operators/:address": OperatorStatus;
  "/slashes/:address": SlashCase[];
}

export interface ReadContext {
  sql: Transaction;
  chainId: number;
  jobMarket: Hex;
  heartbeatSeconds: number;
  bitcoinConfirmations: number;
}

const BYTES32 = /^0x[\da-f]{64}$/i;
const ADDRESS = /^0x[\da-f]{40}$/i;

/** Routes answered from the database alone. */
type DatabasePath = Exclude<keyof ApiResponses, "/config" | "/jobs/:jobId/result">;

/** `parameter` is lowercase, as in the database. Null means that the record does not exist. */
type Reader<Path extends DatabasePath> = (context: ReadContext, parameter: string) => Promise<ApiResponses[Path] | null>;

const READERS: { [Path in DatabasePath]: Reader<Path> } = {
  "/pools": ({ sql, heartbeatSeconds, bitcoinConfirmations }) => listPools(sql, heartbeatSeconds, bitcoinConfirmations),
  "/pools/:poolId": ({ sql, heartbeatSeconds, bitcoinConfirmations }, poolId) =>
    readPool(sql, heartbeatSeconds, poolId, bitcoinConfirmations),
  "/jobs/:jobId": ({ sql }, jobId) => readJob(sql, jobId),
  "/client-jobs/:address": ({ sql }, address) => listClientJobs(sql, address),
  "/receipts/:jobId": ({ sql, chainId, jobMarket }, jobId) => readReceipt(sql, jobId, { chainId, jobMarket }),
  "/positions/:address": ({ sql }, address) => listPositions(sql, address),
  "/operators/:address": ({ sql, heartbeatSeconds }, address) => readOperator(sql, heartbeatSeconds, address),
  "/slashes/:address": ({ sql }, address) => listSlashCases(sql, address),
};

/** All of them are GET routes. */
interface Route {
  /** First path segment. */
  resource: string;
  /** Format of the second segment, or null when the route has none. */
  parameter: RegExp | null;
  read: Reader<DatabasePath>;
}

export const ROUTES: readonly Route[] = [
  { resource: "pools", parameter: null, read: READERS["/pools"] },
  { resource: "pools", parameter: BYTES32, read: READERS["/pools/:poolId"] },
  { resource: "jobs", parameter: BYTES32, read: READERS["/jobs/:jobId"] },
  { resource: "client-jobs", parameter: ADDRESS, read: READERS["/client-jobs/:address"] },
  { resource: "receipts", parameter: BYTES32, read: READERS["/receipts/:jobId"] },
  { resource: "positions", parameter: ADDRESS, read: READERS["/positions/:address"] },
  { resource: "operators", parameter: ADDRESS, read: READERS["/operators/:address"] },
  { resource: "slashes", parameter: ADDRESS, read: READERS["/slashes/:address"] },
];
