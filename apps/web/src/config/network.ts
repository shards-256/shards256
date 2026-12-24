import type { Chain } from "viem";
import { robinhood, robinhoodTestnet } from "viem/chains";
import { webConfig } from "./web-config";

const baseChain: Chain = { mainnet: robinhood, testnet: robinhoodTestnet }[webConfig.APP_ENV];

/** Robinhood Chain network of this build, with its RPC and explorer taken from the env. */
export const activeChain: Chain = {
  ...baseChain,
  rpcUrls: { default: { http: [webConfig.WEB_RPC_URL] } },
  blockExplorers: { default: { name: "Explorer", url: webConfig.CHAIN_EXPLORER_URL } },
};

const BASIS_POINTS = 10_000;
const bpsToRatio = (bps: number): number => bps / BASIS_POINTS;

export const networkConfig = {
  chain: activeChain,
  rpcUrl: webConfig.WEB_RPC_URL,
  /** WalletConnect Cloud project id. Without it, only browser-injected wallets are offered. */
  walletConnectProjectId: webConfig.WALLETCONNECT_PROJECT_ID,
  explorerUrl: webConfig.CHAIN_EXPLORER_URL,
  bitcoinExplorerUrl: webConfig.BITCOIN_EXPLORER_URL,
  /** Bitcoin confirmations required before an etch step counts as done. */
  bitcoinConfirmations: webConfig.BITCOIN_CONFIRMATIONS,
  /** SHARDS256 API: indexed pools, jobs, receipts, positions and operators, plus encrypted uploads. */
  apiUrl: webConfig.WEB_API_URL,
  /** Largest file before encryption. The API refuses anything above the same limit. */
  maxUploadBytes: webConfig.MAX_UPLOAD_BYTES,
  /** Encrypted files go straight to Supabase Storage. Without its address, the browser blocks the upload. */
  uploadsEnabled: webConfig.SUPABASE_URL !== undefined,
  /** On testnet, a wallet asks for the approval of its node keys here. On mainnet the team reviews them first. */
  selfServiceApproval: webConfig.APP_ENV === "testnet",
  /** Slippage choices offered when trading and the preselected one, as ratios. */
  slippageOptions: webConfig.WEB_SLIPPAGE_OPTIONS_BPS.map(bpsToRatio),
  defaultSlippage: bpsToRatio(webConfig.WEB_DEFAULT_SLIPPAGE_BPS),
} as const;

/** Deployed SHARDS256 contracts on Robinhood Chain. A missing address disables the action that needs it. */
export const contractAddresses = {
  jobMarket: webConfig.CONTRACT_JOB_MARKET_ADDRESS,
  operatorRegistry: webConfig.CONTRACT_OPERATOR_REGISTRY_ADDRESS,
  operatorStaking: webConfig.CONTRACT_OPERATOR_STAKING_ADDRESS,
  poolFactory: webConfig.CONTRACT_POOL_FACTORY_ADDRESS,
  epochVerifier: webConfig.CONTRACT_EPOCH_VERIFIER_ADDRESS,
  revenueSplitter: webConfig.CONTRACT_REVENUE_SPLITTER_ADDRESS,
  ethTradeRouter: webConfig.CONTRACT_ETH_TRADE_ROUTER_ADDRESS,
} as const;

export const explorerTxUrl = (hash: string): string => `${networkConfig.explorerUrl}/tx/${hash}`;
export const explorerAddressUrl = (address: string): string => `${networkConfig.explorerUrl}/address/${address}`;
export const bitcoinTxUrl = (txid: string): string => `${networkConfig.bitcoinExplorerUrl}/tx/${txid}`;
