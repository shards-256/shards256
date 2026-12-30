import type { WebConfig } from "@shards256/config";

/**
 * HTTP security headers for every route. The Content-Security-Policy only allows the hosts the app
 * actually talks to: itself, the SHARDS256 API, the storage for encrypted files, the Robinhood Chain RPC,
 * the Bitcoin explorer and, when WalletConnect is configured, the wallet relay. Scripts stay first-party; pages cannot be framed by other sites.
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

const unique = (values: ReadonlyArray<string | null | undefined>): string[] =>
  [...new Set(values.filter((value): value is string => Boolean(value)))];

function contentSecurityPolicy(config: WebConfig, isDev: boolean): string {
  const walletConnect = Boolean(config.WALLETCONNECT_PROJECT_ID);

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js inlines its bootstrap scripts; without nonces they need 'unsafe-inline'. Dev adds eval for fast refresh.
    "script-src": unique(["'self'", "'unsafe-inline'", isDev ? "'unsafe-eval'" : null]),
    "style-src": ["'self'", "'unsafe-inline'"],
    // Wallet logos come from WalletConnect's registry when it is enabled.
    "img-src": unique(["'self'", "data:", "blob:", config.WEB_API_URL, walletConnect ? "https:" : null]),
    "font-src": ["'self'"],
    "connect-src": unique([
      "'self'",
      config.WEB_API_URL,
      config.WEB_RPC_URL,
      config.SUPABASE_URL,
      // Receipt checks read the anchor transaction.
      new URL(config.BITCOIN_EXPLORER_URL).origin,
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

export function securityHeaders(config: WebConfig, isDev: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(config, isDev) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
  ];
}
