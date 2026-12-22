import { formatUnits } from "viem";
import { activeChain } from "@/config/network";

/** 0x1234...abcd style address or hash for compact UI. */
export const shortAddress = (value: string): string => `${value.slice(0, 6)}...${value.slice(-4)}`;

const DISPLAY_DIGITS = 6;

/** Symbol of the chain's native currency, used for prices, payments and stake. */
export const nativeSymbol = activeChain.nativeCurrency.symbol;

/** Base-unit string to a readable native-currency amount, trimmed to a few decimals. */
export const formatNative = (baseUnits: string): string => {
  const [whole, fraction = ""] = formatUnits(BigInt(baseUnits), activeChain.nativeCurrency.decimals).split(".");
  const trimmed = fraction.slice(0, DISPLAY_DIGITS).replace(/0+$/, "");
  return `${whole}${trimmed ? `.${trimmed}` : ""} ${nativeSymbol}`;
};

export const formatPercent = (ratio: number, digits = 1): string => `${(ratio * 100).toFixed(digits)}%`;

export const formatNumber = (value: number): string => new Intl.NumberFormat("en").format(value);

const KB = 1024;
const BYTE_UNITS = ["B", "KB", "MB", "GB"] as const;

export const formatBytes = (bytes: number): string => {
  const exponent = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(KB)), BYTE_UNITS.length - 1);
  return `${(bytes / KB ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${BYTE_UNITS[exponent]}`;
};
