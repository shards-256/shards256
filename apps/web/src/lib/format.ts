import { formatUnits } from "viem";
import { activeChain } from "@/config/network";

/** 0x1234...abcd style address or hash for compact UI. */
export const shortAddress = (value: string): string => `${value.slice(0, 6)}...${value.slice(-4)}`;

const DISPLAY_DIGITS = 6;
/** Digits kept of an amount that is too small for DISPLAY_DIGITS, so that it never reads as zero. */
const SMALL_AMOUNT_DIGITS = 3;
const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";
const COMPACT_ZERO_THRESHOLD = 4;

const toSubscript = (value: number): string =>
  String(value)
    .split("")
    .map((digit) => SUBSCRIPTS[Number(digit)] ?? digit)
    .join("");

/** Symbol of the chain's native currency, used for prices, payments and stake. */
export const nativeSymbol = activeChain.nativeCurrency.symbol;

/** Base units to a readable amount, cut to a few decimals (uses subscript zeros for tiny values). */
export const formatAmount = (baseUnits: bigint, decimals: number): string => {
  const [whole, fraction = ""] = formatUnits(baseUnits, decimals).split(".");
  const leadingZeros = fraction.search(/[1-9]/);
  if (whole === "0" && leadingZeros >= COMPACT_ZERO_THRESHOLD) {
    const significant = fraction.slice(leadingZeros, leadingZeros + SMALL_AMOUNT_DIGITS).replace(/0+$/, "");
    return `0.0${toSubscript(leadingZeros)}${significant}`;
  }
  const digits = whole === "0" ? Math.max(DISPLAY_DIGITS, leadingZeros + SMALL_AMOUNT_DIGITS) : DISPLAY_DIGITS;
  const trimmed = fraction.slice(0, digits).replace(/0+$/, "");
  return `${whole}${trimmed ? `.${trimmed}` : ""}`;
};

export const formatNative = (baseUnits: string): string =>
  `${formatAmount(BigInt(baseUnits), activeChain.nativeCurrency.decimals)} ${nativeSymbol}`;

export const formatPercent = (ratio: number, digits = 1): string => `${(ratio * 100).toFixed(digits)}%`;

/** Formats bonding-curve progress so small early buys never look like 0%. */
export const formatCurveProgress = (ratio: number): string => {
  if (ratio <= 0) return "0%";
  if (ratio < 0.0001) return formatPercent(ratio, 4);
  if (ratio < 0.01) return formatPercent(ratio, 2);
  return formatPercent(ratio, 1);
};

export const formatNumber = (value: number): string => new Intl.NumberFormat("en").format(value);

/** Date and time in the time zone of the reader. */
export const formatTime = (iso: string): string => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(iso));

const KB = 1024;
const BYTE_UNITS = ["B", "KB", "MB", "GB"] as const;

export const formatBytes = (bytes: number): string => {
  const exponent = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(KB)), BYTE_UNITS.length - 1);
  return `${(bytes / KB ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${BYTE_UNITS[exponent]}`;
};
