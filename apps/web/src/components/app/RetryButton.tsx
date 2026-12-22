"use client";

import { cn } from "@/lib/cn";
import controls from "./controls.module.css";

/** Reloads the page, which re-runs every read on it. Used where the data source did not answer. */
export function RetryButton({ label, onRetry }: { label: string; onRetry?: () => void }) {
  return (
    <button type="button" className={cn(controls.button, controls.secondary)} onClick={onRetry ?? (() => window.location.reload())}>
      {label}
    </button>
  );
}
