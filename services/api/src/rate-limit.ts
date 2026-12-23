const WINDOW_MS = 60_000;

export interface RateLimiter {
  /** Seconds to wait, or null when the request may go on. */
  check: (client: string) => number | null;
}

/** Fixed window per client, in memory. Each API instance counts on its own. */
export function createRateLimiter(limitPerMinute: number): RateLimiter {
  let counts = new Map<string, number>();
  let windowEnd = 0;
  return {
    check: (client) => {
      const now = Date.now();
      if (now >= windowEnd) {
        counts = new Map();
        windowEnd = now + WINDOW_MS;
      }
      const count = (counts.get(client) ?? 0) + 1;
      counts.set(client, count);
      return count > limitPerMinute ? Math.ceil((windowEnd - now) / 1000) : null;
    },
  };
}
