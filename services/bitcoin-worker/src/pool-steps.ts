import { describeError } from "@shards256/config";

const FIRST_DELAY_MS = 60_000;
/** Has to stay far below the lifetime of a reserve attestation. */
const MAXIMUM_DELAY_MS = 600_000;

/** The step has to wait for something outside this service, for example the operator's stake. */
export class WaitError extends Error {
  override name = "WaitError";
}

interface Pause {
  until: number;
  delay: number;
  healthy: boolean;
}

/**
 * Runs one step per pool. A step that fails or waits is tried again after a pause that doubles each time,
 * because the plan of the Rune indexer has a daily limit.
 */
export function createPoolSteps(purpose: string) {
  const pauses = new Map<string, Pause>();

  /** `step` returns what it changed, or null. The result is false while the pool has a problem. */
  return async function runStep(poolId: string, step: () => Promise<string | null>): Promise<boolean> {
    const pause = pauses.get(poolId);
    if (pause && Date.now() < pause.until) return pause.healthy;
    try {
      const change = await step();
      pauses.delete(poolId);
      if (change) console.log(`[bitcoin-worker] ${purpose} of pool ${poolId}: ${change}`);
      return true;
    } catch (error) {
      const healthy = error instanceof WaitError;
      const delay = pause ? Math.min(pause.delay * 2, MAXIMUM_DELAY_MS) : FIRST_DELAY_MS;
      pauses.set(poolId, { until: Date.now() + delay, delay, healthy });
      console[healthy ? "log" : "error"](`[bitcoin-worker] ${purpose} of pool ${poolId} waits ${delay / 1_000} s:`, describeError(error));
      return healthy;
    }
  };
}

export type RunStep = ReturnType<typeof createPoolSteps>;
