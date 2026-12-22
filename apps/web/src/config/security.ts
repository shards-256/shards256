import { networkConfig } from "./network";

/**
 * HTTP security headers for every route. The Content-Security-Policy only allows the hosts the app
 * actually talks to: itself, the SHARD256 API, the Robinhood Chain RPC and, when WalletConnect is
 * configured, the wallet relay. Scripts stay first-party; pages cannot be framed by other sites.
 */

const WALLETCONNECT_CONNECT = [
  "https://*.walletconnect.com",
  "https://*.walletconnect.org",
  "wss://*.walletconnect.com",
  "wss://*.walletconnect.org",
  "https://api.web3modal.org",
  "https://*.coinbase.com",
  "wss://*.coinbase.com",
];
const WALLETCONNECT_FRAMES = ["https://verify.walletconnect.com", "https://verify.walletconnect.org", "https://keys.coinbase.com"];

const originOf = (url: string): string | null => {
  try {
    const { origin } = new URL(url);
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
};

const unique = (values: ReadonlyArray<string | null | undefined>): string[] =>
  [...new Set(values.filter((value): value is string => Boolean(value)))];

function contentSecurityPolicy(isDev: boolean): string {
  const { chain, apiUrl, walletConnectProjectId } = networkConfig;
  const rpc: { http: readonly string[]; webSocket?: readonly string[] } = chain.rpcUrls.default;
  const rpcOrigins = [...rpc.http, ...(rpc.webSocket ?? [])].map(originOf);
  const walletConnect = Boolean(walletConnectProjectId);

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js inlines its bootstrap scripts; without nonces they need 'unsafe-inline'. Dev adds eval for fast refresh.
    "script-src": unique(["'self'", "'unsafe-inline'", isDev ? "'unsafe-eval'" : null]),
    "style-src": ["'self'", "'unsafe-inline'"],
    // Wallet logos come from WalletConnect's registry when it is enabled.
    "img-src": unique(["'self'", "data:", "blob:", walletConnect ? "https:" : null]),
    "font-src": ["'self'"],
    "connect-src": unique([
      "'self'",
      apiUrl ? originOf(apiUrl) : null,
      ...rpcOrigins,
      ...(walletConnect ? WALLETCONNECT_CONNECT : []),
      isDev ? "ws://localhost:*" : null,
    ]),
    "frame-src": walletConnect ? WALLETCONNECT_FRAMES : ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  const policy = Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(" ")}`);
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

export function securityHeaders(isDev: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(isDev) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
  ];
}
