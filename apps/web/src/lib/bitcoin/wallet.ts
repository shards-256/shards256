import { networkConfig } from "@/config/network";

export type BitcoinWalletKind = "unisat" | "xverse" | "leather";

export interface ConnectedBitcoinWallet {
  kind: BitcoinWalletKind;
  address: string;
}

interface UnisatProvider {
  requestAccounts: () => Promise<string[]>;
  getAccounts: () => Promise<string[]>;
  getNetwork?: () => Promise<string>;
  switchNetwork?: (network: string) => Promise<void>;
  sendBitcoin: (toAddress: string, satoshis: number) => Promise<string>;
}

interface XverseProvider {
  request: (method: string, params?: Record<string, unknown>) => Promise<{ status?: string; result?: unknown; error?: { message?: string } }>;
}

interface LeatherProvider {
  request: (method: string, params?: Record<string, unknown>) => Promise<{ result?: unknown; error?: { message?: string } }>;
}

declare global {
  interface Window {
    unisat?: UnisatProvider;
    XverseProviders?: { BitcoinProvider?: XverseProvider };
    LeatherProvider?: LeatherProvider;
  }
}

export function availableBitcoinWallets(): { kind: BitcoinWalletKind; label: string; installed: boolean }[] {
  if (typeof window === "undefined") return [];
  return [
    { kind: "unisat", label: "UniSat", installed: Boolean(window.unisat) },
    { kind: "xverse", label: "Xverse", installed: Boolean(window.XverseProviders?.BitcoinProvider) },
    { kind: "leather", label: "Leather", installed: Boolean(window.LeatherProvider) },
  ];
}

export async function connectBitcoinWallet(kind: BitcoinWalletKind): Promise<ConnectedBitcoinWallet> {
  const isSignet = networkConfig.selfServiceApproval;
  if (kind === "unisat") {
    const provider = window.unisat;
    if (!provider) throw new Error("UniSat wallet extension is not installed.");
    if (provider.switchNetwork) {
      try {
        await provider.switchNetwork(isSignet ? "signet" : "livenet");
      } catch {
        // Older UniSat builds may use BITCOIN_SIGNET / BITCOIN_MAINNET or prompt user manually.
      }
    }
    const accounts = await provider.requestAccounts();
    const address = accounts[0];
    if (!address) throw new Error("No Bitcoin address returned by UniSat.");
    return { kind, address };
  }

  if (kind === "xverse") {
    const provider = window.XverseProviders?.BitcoinProvider;
    if (!provider) throw new Error("Xverse wallet extension is not installed.");
    const res = await provider.request("getAddresses", { purposes: ["payment"] });
    const list = (res.result as { addresses?: { address: string; purpose?: string }[] } | undefined)?.addresses ?? [];
    const payment = list.find((item) => item.purpose === "payment") ?? list[0];
    if (!payment?.address) throw new Error(res.error?.message ?? "No payment address returned by Xverse.");
    return { kind, address: payment.address };
  }

  const provider = window.LeatherProvider;
  if (!provider) throw new Error("Leather wallet extension is not installed.");
  const res = await provider.request("getAddresses");
  const list = (res.result as { addresses?: { address: string; type?: string }[] } | undefined)?.addresses ?? [];
  const payment = list.find((item) => item.type === "p2wpkh") ?? list[0];
  if (!payment?.address) throw new Error(res.error?.message ?? "No payment address returned by Leather.");
  return { kind, address: payment.address };
}

export async function sendBitcoinEtchFee(kind: BitcoinWalletKind, toAddress: string, satoshis: number): Promise<string> {
  if (!Number.isSafeInteger(satoshis) || satoshis <= 0) throw new Error("Invalid satoshi amount.");

  if (kind === "unisat") {
    const provider = window.unisat;
    if (!provider) throw new Error("UniSat wallet extension is not installed.");
    return await provider.sendBitcoin(toAddress, satoshis);
  }

  if (kind === "xverse") {
    const provider = window.XverseProviders?.BitcoinProvider;
    if (!provider) throw new Error("Xverse wallet extension is not installed.");
    const res = await provider.request("sendTransfer", {
      recipients: [{ address: toAddress, amount: satoshis }],
    });
    const txid = (res.result as { txid?: string } | undefined)?.txid;
    if (!txid) throw new Error(res.error?.message ?? "Xverse did not return a transaction ID.");
    return txid;
  }

  const provider = window.LeatherProvider;
  if (!provider) throw new Error("Leather wallet extension is not installed.");
  const res = await provider.request("sendTransfer", {
    recipients: [{ address: toAddress, amount: String(satoshis) }],
    network: networkConfig.selfServiceApproval ? "signet" : "mainnet",
  });
  const txid = (res.result as { txid?: string } | undefined)?.txid;
  if (!txid) throw new Error(res.error?.message ?? "Leather did not return a transaction ID.");
  return txid;
}

export async function reportEtchCommit(poolId: string, commitTxid: string): Promise<void> {
  const response = await fetch(`${networkConfig.apiUrl}/pools/${poolId}/etch-commit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ commitTxid }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Failed to record Bitcoin commit transaction.");
  }
}
