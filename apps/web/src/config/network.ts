import { isAddress, type Address } from "viem";
import { robinhood, robinhoodTestnet } from "viem/chains";

export type NetworkId = "mainnet" | "testnet";

const CHAINS = { mainnet: robinhood, testnet: robinhoodTestnet } as const;

/** Bitcoin explorer per network: testnet pools are etched on signet. */
const BITCOIN_EXPLORERS: Record<NetworkId, string> = {
  mainnet: "https://mempool.space",
  testnet: "https://mempool.space/signet",
};

const readNetwork = (value: string | undefined): NetworkId => (value === "testnet" ? "testnet" : "mainnet");

const readUrl = (value: string | undefined): string | undefined => value?.trim().replace(/\/+$/, "") || undefined;

const readAddress = (value: string | undefined): Address | undefined => {
  const address = value?.trim();
  return address && isAddress(address) ? address : undefined;
};

/** Robinhood Chain network the app connects wallets to. Mainnet unless the env says testnet. */
export const networkId: NetworkId = readNetwork(process.env.NEXT_PUBLIC_NETWORK);

export const activeChain = CHAINS[networkId];

export const networkConfig = {
  chain: activeChain,
  /** WalletConnect Cloud project id. Without it, only browser-injected wallets are offered. */
  walletConnectProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || undefined,
  explorerUrl: activeChain.blockExplorers.default.url,
  bitcoinExplorerUrl: BITCOIN_EXPLORERS[networkId],
  /** SHARD256 API: indexed pools, jobs, receipts, positions and operators, plus encrypted uploads. */
  apiUrl: readUrl(process.env.NEXT_PUBLIC_API_URL),
} as const;

/** Deployed SHARD256 contracts on Robinhood Chain. A missing address disables the action that needs it. */
export const contractAddresses = {
  jobMarket: readAddress(process.env.NEXT_PUBLIC_JOB_MARKET_ADDRESS),
  operatorRegistry: readAddress(process.env.NEXT_PUBLIC_OPERATOR_REGISTRY_ADDRESS),
  poolFactory: readAddress(process.env.NEXT_PUBLIC_POOL_FACTORY_ADDRESS),
  privacyPool: readAddress(process.env.NEXT_PUBLIC_PRIVACY_POOL_ADDRESS),
  revenueSplitter: readAddress(process.env.NEXT_PUBLIC_REVENUE_SPLITTER_ADDRESS),
} as const;

export const explorerTxUrl = (hash: string): string => `${networkConfig.explorerUrl}/tx/${hash}`;
export const explorerAddressUrl = (address: string): string => `${networkConfig.explorerUrl}/address/${address}`;
export const bitcoinTxUrl = (txid: string): string => `${networkConfig.bitcoinExplorerUrl}/tx/${txid}`;
