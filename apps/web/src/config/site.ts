/** Returns the value when it is a non-empty string, otherwise undefined. */
const readEnv = (value: string | undefined): string | undefined =>
  value && value.trim().length > 0 ? value.trim() : undefined;

export const siteConfig = {
  name: "SHARD256",
  monogram: "S256",
  title: "SHARD256 | Post-Quantum Private DePIN GPU for Physical AI",
  description:
    "SHARD256 is a post-quantum private DePIN GPU network for physical AI. GPU pools launch as Bitcoin Runes, settle on Robinhood Chain and seal client data with ML-KEM-768 + AES-256-GCM.",
  url: readEnv(process.env.NEXT_PUBLIC_SITE_URL) ?? "http://localhost:3000",
  /** The live web app. When unset, "Launch app" calls to action are not shown. */
  appUrl: readEnv(process.env.NEXT_PUBLIC_APP_URL),
  keywords: [
    "SHARD256",
    "post-quantum",
    "DePIN",
    "GPU",
    "physical AI",
    "Bitcoin Runes",
    "Robinhood Chain",
    "ML-DSA",
    "ML-KEM",
  ],
  device: {
    label: "SHARD256 PQ-01",
    cliName: "SHARD256 CLI",
    cliVersion: "1.0",
    tagline: "post-quantum secured compute",
  },
  prompt: { user: "shard", host: "node", cwd: "~" },
} as const;

export type SocialLinkId = "x" | "github" | "docs" | "email";

export interface SocialLink {
  id: SocialLinkId;
  label: string;
  href: string;
}

const socialLinkCandidates: ReadonlyArray<{ id: SocialLinkId; label: string; href?: string }> = [
  { id: "x", label: "X", href: readEnv(process.env.NEXT_PUBLIC_X_URL) },
  { id: "github", label: "GitHub", href: readEnv(process.env.NEXT_PUBLIC_GITHUB_URL) },
  { id: "docs", label: "Docs", href: readEnv(process.env.NEXT_PUBLIC_DOCS_URL) },
  {
    id: "email",
    label: "Email",
    href: readEnv(process.env.NEXT_PUBLIC_CONTACT_EMAIL)?.replace(/^(?!mailto:)/, "mailto:"),
  },
];

/** Only links that are configured through the environment are published. */
export const socialLinks: readonly SocialLink[] = socialLinkCandidates.filter(
  (link): link is SocialLink => Boolean(link.href),
);
