"use client";

import type { Address } from "viem";
import { useAccount } from "wagmi";
import { networkConfig } from "@/config/network";
import { appShellCopy } from "@/content/apps";
import { ConnectWalletButton } from "@/components/wallet/ConnectWalletButton";
import { EmptyState } from "./EmptyState";

/** Renders its children only for a wallet connected to the app's network; otherwise asks to connect or switch. */
export function WalletGate({ children }: { children: (address: Address) => React.ReactNode }) {
  const { address, isConnected, chainId } = useAccount();

  if (!isConnected || !address) {
    return (
      <EmptyState
        illustration="wallet"
        title={appShellCopy.walletPrompt.title}
        body={appShellCopy.walletPrompt.body}
        action={<ConnectWalletButton size="large" />}
      />
    );
  }

  if (chainId !== networkConfig.chain.id) {
    return (
      <EmptyState
        illustration="network"
        title={appShellCopy.wrongNetwork.title(networkConfig.chain.name)}
        body={appShellCopy.wrongNetwork.body}
        action={<ConnectWalletButton size="large" />}
      />
    );
  }

  return <>{children(address)}</>;
}
