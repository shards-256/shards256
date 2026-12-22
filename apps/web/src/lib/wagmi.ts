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
import { robinhood, robinhoodTestnet } from "viem/chains";
import { networkConfig } from "@/config/network";
import { siteConfig } from "@/config/site";

const { chain, walletConnectProjectId } = networkConfig;

/** WalletConnect-backed wallets need a project id; without one, fall back to injected wallets only. */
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
  transports: { [robinhood.id]: http(), [robinhoodTestnet.id]: http() },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
