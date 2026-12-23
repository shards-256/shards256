import type { Hex, JobStatus, OperatorStatus, PoolDetail, PoolSummary, Position, ProtocolConfig, Receipt } from "@shards256/types";
import { listPositions, readOperator } from "./queries/accounts.ts";
import { readJob, readReceipt } from "./queries/jobs.ts";
import { listPools, readPool } from "./queries/pools.ts";
import type { Transaction } from "@shards256/db";

/** Response body of every public read route. */
export interface ApiResponses {
  "/config": ProtocolConfig;
  "/pools": PoolSummary[];
  "/pools/:poolId": PoolDetail;
  "/jobs/:jobId": JobStatus;
  "/receipts/:jobId": Receipt;
  "/positions/:address": Position[];
  "/operators/:address": OperatorStatus;
}

export interface ReadContext {
  sql: Transaction;
  chainId: number;
  jobMarket: Hex;
  heartbeatSeconds: number;
}

const BYTES32 = /^0x[\da-f]{64}$/i;
const ADDRESS = /^0x[\da-f]{40}$/i;

/** Routes answered from the database alone. */
type DatabasePath = Exclude<keyof ApiResponses, "/config">;

/** `parameter` is lowercase, as in the database. Null means that the record does not exist. */
type Reader<Path extends DatabasePath> = (context: ReadContext, parameter: string) => Promise<ApiResponses[Path] | null>;

const READERS: { [Path in DatabasePath]: Reader<Path> } = {
  "/pools": ({ sql, heartbeatSeconds }) => listPools(sql, heartbeatSeconds),
  "/pools/:poolId": ({ sql, heartbeatSeconds }, poolId) => readPool(sql, heartbeatSeconds, poolId),
  "/jobs/:jobId": ({ sql }, jobId) => readJob(sql, jobId),
  "/receipts/:jobId": ({ sql, chainId, jobMarket }, jobId) => readReceipt(sql, jobId, { chainId, jobMarket }),
  "/positions/:address": ({ sql }, address) => listPositions(sql, address),
  "/operators/:address": ({ sql, heartbeatSeconds }, address) => readOperator(sql, heartbeatSeconds, address),
};

interface Route {
  method: "GET" | "POST";
  /** First path segment. */
  resource: string;
  /** Format of the second segment, or null when the route has none. */
  parameter: RegExp | null;
  /** Null for a route that is not built yet. */
  read: Reader<DatabasePath> | null;
}

export const ROUTES: readonly Route[] = [
  { method: "GET", resource: "pools", parameter: null, read: READERS["/pools"] },
  { method: "GET", resource: "pools", parameter: BYTES32, read: READERS["/pools/:poolId"] },
  { method: "GET", resource: "jobs", parameter: BYTES32, read: READERS["/jobs/:jobId"] },
  { method: "GET", resource: "receipts", parameter: BYTES32, read: READERS["/receipts/:jobId"] },
  { method: "GET", resource: "positions", parameter: ADDRESS, read: READERS["/positions/:address"] },
  { method: "GET", resource: "operators", parameter: ADDRESS, read: READERS["/operators/:address"] },
  { method: "POST", resource: "uploads", parameter: null, read: null },
];
