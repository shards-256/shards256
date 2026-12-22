"use client";

import { useQuery } from "@tanstack/react-query";
import type { IndexerResult } from "./client";

const LOADING = { status: "loading" } as const;

export type IndexerState<T> = IndexerResult<T> | typeof LOADING;

interface UseIndexerOptions {
  enabled?: boolean;
  /** Poll interval in ms, for records that move through stages. */
  refetchInterval?: number;
}

/** Client-side indexer read through React Query, with an explicit loading state. */
export function useIndexer<T>(
  key: readonly unknown[],
  load: () => Promise<IndexerResult<T>>,
  { enabled = true, refetchInterval }: UseIndexerOptions = {},
): IndexerState<T> {
  const query = useQuery({ queryKey: ["indexer", ...key], queryFn: load, enabled, refetchInterval });
  return query.data ?? LOADING;
}
