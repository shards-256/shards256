import {
  buildMerkleTree,
  EMPTY_MERKLE_ROOT,
  equalHex,
  hashAllocation,
  hashEpoch,
  hashReceipt,
  signHybrid,
  type HybridSigningKey,
} from "@shards256/crypto";
import type { Store, Transaction } from "@shards256/db";
import type { EpochBody, Hex, HybridSignature } from "@shards256/types";
import { zeroHash } from "viem";
import { readNewAllocations } from "./allocations.ts";
import type { Chain } from "./chain.ts";
import { receiptBody, type ReceiptBodyRow, type ReceiptDomain } from "./receipt-row.ts";

/** Keeps the proofs short and the transaction that stores an epoch small. */
const RECEIPTS_PER_EPOCH = 5_000;
const ROWS_PER_INSERT = 1_000;

export interface EpochOptions {
  store: Store;
  chain: Chain;
  domain: ReceiptDomain & { epochVerifier: Hex; revenueSplitter: Hex };
  /** Contracts that hold no Runes for a person. */
  protocolContracts: readonly Hex[];
  signingKey: HybridSigningKey;
}

interface EpochRow {
  number: string;
  closed_at: Date;
  receipt_root: Hex;
  allocation_root: Hex;
  mldsa_signature: Hex | null;
  ecdsa_signature: Hex | null;
}

interface EpochProgress {
  /** Stored here, and not seen onchain by the indexer. */
  pending: { body: EpochBody; signature: HybridSignature | null } | null;
  /** Number after the last epoch the indexer has seen. */
  nextIndexed: number;
  lastClosedAt: number | null;
}

const unixSeconds = (date: Date): number => Math.round(date.getTime() / 1000);

async function readProgress(sql: Transaction, { chainId, epochVerifier }: EpochOptions["domain"]): Promise<EpochProgress> {
  const [row] = await sql<EpochRow[]>`
    select * from epochs
    where not exists (select 1 from epoch_acceptances accepted where accepted.epoch = epochs.number)
    order by number limit 1`;
  const [last] = await sql<{ epoch: string; closed_at: Date }[]>`
    select epoch, closed_at from epoch_acceptances order by epoch desc limit 1`;
  return {
    pending: row
      ? {
          body: {
            chainId,
            epochVerifier,
            number: Number(row.number),
            closedAt: unixSeconds(row.closed_at),
            receiptRoot: row.receipt_root,
            allocationRoot: row.allocation_root,
          },
          signature: row.mldsa_signature && row.ecdsa_signature ? { mldsa: row.mldsa_signature, ecdsa: row.ecdsa_signature } : null,
        }
      : null,
    nextIndexed: last ? Number(last.epoch) + 1 : 0,
    lastClosedAt: last ? unixSeconds(last.closed_at) : null,
  };
}

/** Fixes the content of an epoch in one transaction, so a restart continues with the same roots. */
async function closeEpoch(sql: Transaction, options: EpochOptions, excluded: readonly Hex[], number: number, closedAt: number): Promise<EpochBody | null> {
  const { domain } = options;
  const { chainId, epochVerifier, revenueSplitter } = domain;
  const receipts = await sql<ReceiptBodyRow[]>`
    select * from receipts
    where mldsa_valid and ecdsa_valid and rejection is null
      -- New, or part of an epoch the guardian cancelled.
      and (epoch is null or exists (select 1 from epoch_cancellations cancelled where cancelled.epoch = receipts.epoch))
      and not exists (select 1 from job_events where job_events.job_id = receipts.job_id)
    order by received_at, job_id limit ${RECEIPTS_PER_EPOCH}`;
  const allocations = await readNewAllocations(sql, excluded);
  if (receipts.length === 0 && allocations.length === 0) return null;

  const receiptTree = receipts.length > 0 ? buildMerkleTree(receipts.map((row) => hashReceipt(receiptBody(row, domain)))) : null;
  const allocationTree =
    allocations.length > 0
      ? buildMerkleTree(
          allocations.map(({ poolId, holder, cumulativeWei }) =>
            hashAllocation({ chainId, revenueSplitter, poolId, holder, cumulativeWei: cumulativeWei.toString() }),
          ),
        )
      : null;
  const body: EpochBody = {
    chainId,
    epochVerifier,
    number,
    closedAt,
    // PQEpochVerifier needs a receipt root, also when the epoch only pays holders.
    receiptRoot: receiptTree?.root ?? EMPTY_MERKLE_ROOT,
    allocationRoot: allocationTree?.root ?? zeroHash,
  };

  await sql`insert into epochs ${sql({ number, closed_at: new Date(closedAt * 1000), receipt_root: body.receiptRoot, allocation_root: body.allocationRoot })}`;
  for (const [index, { job_id }] of receipts.entries()) {
    const { leafCount, siblings } = receiptTree!.proof(index);
    await sql`
      update receipts set epoch = ${number}, leaf_index = ${index}, leaf_count = ${leafCount}, siblings = ${siblings as Hex[]}
      where job_id = ${job_id}`;
  }
  const rows = allocations.map(({ poolId, holder, cumulativeWei }, index) => {
    const { leafCount, siblings } = allocationTree!.proof(index);
    return {
      epoch: number,
      pool_id: poolId,
      holder,
      cumulative_wei: cumulativeWei.toString(),
      leaf_index: index,
      leaf_count: leafCount,
      siblings: siblings as Hex[],
    };
  });
  for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
    await sql`insert into holder_allocations ${sql(rows.slice(start, start + ROWS_PER_INSERT))}`;
  }
  console.log(`[orchestrator] closed epoch ${number}: ${receipts.length} receipts, ${allocations.length} allocations`);
  return body;
}

async function submit({ store, chain, signingKey }: EpochOptions, body: EpochBody, stored: HybridSignature | null): Promise<void> {
  const signature = stored ?? (await signHybrid(hashEpoch(body), signingKey));
  if (!stored) {
    // Only signatures the contract accepts are stored. The Bitcoin anchor commits to the stored one.
    await chain.simulateEpoch(body, signature);
    await store.write(
      (sql) => sql`update epochs set mldsa_signature = ${signature.mldsa}, ecdsa_signature = ${signature.ecdsa} where number = ${body.number}`,
    );
  }
  console.log(`[orchestrator] epoch ${body.number} submitted in ${await chain.submitEpoch(body, signature)}`);
}

/**
 * Moves the epochs on by at most one: submits the stored one, or closes the next one.
 *
 * A new epoch closes once the challenge window of the previous one has passed. That needs no setting of its own,
 * and a cancelled epoch is known before its receipts are used again.
 */
export async function advanceEpoch(options: EpochOptions): Promise<void> {
  const { store, chain, domain } = options;
  const [nextOnchain, progress] = await Promise.all([chain.nextEpoch(), store.read((sql) => readProgress(sql, domain))]);

  if (progress.pending) {
    const { body, signature } = progress.pending;
    if (body.number === nextOnchain) return submit(options, body, signature);
    if (body.number > nextOnchain) throw new Error(`Epoch ${body.number} is stored, but the contract expects ${nextOnchain}`);
    const { receiptRoot, allocationRoot } = await chain.epoch(body.number);
    if (!equalHex(receiptRoot, body.receiptRoot) || !equalHex(allocationRoot, body.allocationRoot)) {
      throw new Error(`Epoch ${body.number} has other roots onchain than in the database`);
    }
    // Accepted, but not indexed yet.
    return;
  }
  if (progress.nextIndexed !== nextOnchain) return;

  const [now, challengeSeconds, signer, treasury] = await Promise.all([chain.now(), chain.challengeSeconds(), chain.epochSigner(), chain.treasury()]);
  if (progress.lastClosedAt !== null && now < progress.lastClosedAt + challengeSeconds) return;
  if (!equalHex(signer, chain.signer)) throw new Error("PROTOCOL_ECDSA_PRIVATE_KEY is not the epoch signer of the contract");

  const body = await store.write((sql) => closeEpoch(sql, options, [...options.protocolContracts, treasury], nextOnchain, now));
  if (body) await submit(options, body, null);
}
