export type StepState = "pending" | "active" | "done" | "error";

/**
 * Maps progress onto an ordered list of steps. `completed` counts the steps already finished;
 * the next one is active (or failed), the rest are pending.
 */
export function stepStates<S extends string>(order: readonly S[], completed: number, failed = false): Record<S, StepState> {
  return Object.fromEntries(
    order.map((step, index) => [
      step,
      index < completed ? "done" : index === completed ? (failed ? "error" : "active") : "pending",
    ]),
  ) as Record<S, StepState>;
}

/** Number of steps finished when `stage` is the latest milestone reached, or 0 when there is none. */
export const completedThrough = <S extends string>(order: readonly S[], stage: S | null): number =>
  stage ? order.indexOf(stage) + 1 : 0;
