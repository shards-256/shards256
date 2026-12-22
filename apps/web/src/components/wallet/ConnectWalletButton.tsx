"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { cn } from "@/lib/cn";
import { AddressIdenticon } from "./WalletAvatar";
import styles from "./ConnectWalletButton.module.css";

interface ConnectWalletButtonProps {
  size?: "regular" | "large";
  className?: string;
}

/** Wallet login: connect, switch to Robinhood Chain, or open the account panel. */
export function ConnectWalletButton({ size = "regular", className }: ConnectWalletButtonProps) {
  return (
    <ConnectButton.Custom>
      {({ account, chain, mounted, openConnectModal, openChainModal, openAccountModal }) => {
        const buttonClass = cn(styles.button, styles[size], className);

        if (!mounted) {
          return <span className={cn(buttonClass, styles.placeholder)} aria-hidden="true" />;
        }

        if (!account || !chain) {
          return (
            <button type="button" className={cn(buttonClass, styles.primary)} onClick={openConnectModal} aria-label="Connect wallet">
              <span>
                Connect<span className={styles.optional}> wallet</span>
              </span>
            </button>
          );
        }

        if (chain.unsupported) {
          return (
            <button type="button" className={cn(buttonClass, styles.warning)} onClick={openChainModal}>
              Switch network
            </button>
          );
        }

        return (
          <button type="button" className={cn(buttonClass, styles.account)} onClick={openAccountModal}>
            <AddressIdenticon address={account.address} size={20} />
            {account.displayName}
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}
