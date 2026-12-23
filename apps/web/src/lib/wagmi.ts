import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http, type CreateConnectorFn } from "wagmi";
import { injected } from "wagmi/connectors";
import { networkConfig } from "@/config/network";
import { siteConfig } from "@/config/site";

const { chain, rpcUrl, walletConnectProjectId } = networkConfig;

/** WalletConnect-backed wallets need a project id; without one, only injected wallets are offered. */
const buildConnectors = (): CreateConnectorFn[] =>
  walletConnectProjectId
    ? connectorsForWallets(
        [
          { groupName: "Popular", wallets: [metaMaskWallet, rabbyWallet, coinbaseWallet] },
          { groupName: "More", wallets: [walletConnectWallet, injectedWallet] },
        ],
        { appName: siteConfig.name, projectId: walletConnectProjectId, appUrl: siteConfig.url },
      )
    : [injected({ shimDisconnect: true })];

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: buildConnectors(),
  transports: { [chain.id]: http(rpcUrl) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
