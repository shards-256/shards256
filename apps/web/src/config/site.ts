import { webConfig } from "./web-config";

export const siteConfig = {
  name: "SHARDS256",
  monogram: "S256",
  title: "SHARDS256 | Post-Quantum Private DePIN GPU for Physical AI",
  description:
    "SHARDS256 is a post-quantum private DePIN GPU network for physical AI. GPU pools launch as Bitcoin Runes, settle on Robinhood Chain and seal client data with ML-KEM-768 + AES-256-GCM.",
  url: webConfig.WEB_SITE_URL,
  keywords: [
    "SHARDS256",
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
    label: "SHARDS256 PQ-01",
    cliName: "SHARDS256 CLI",
    cliVersion: "1.0",
    tagline: "post-quantum secured compute",
  },
  prompt: { user: "shards256", host: "node", cwd: "~" },
} as const;

export type SocialLinkId = "x" | "github" | "docs" | "email";

export interface SocialLink {
  id: SocialLinkId;
  label: string;
  href: string;
}

const socialLinkCandidates: ReadonlyArray<{ id: SocialLinkId; label: string; href?: string }> = [
  { id: "x", label: "X", href: webConfig.WEB_X_URL },
  { id: "github", label: "GitHub", href: webConfig.WEB_GITHUB_URL },
  { id: "docs", label: "Docs", href: webConfig.WEB_DOCS_URL },
  {
    id: "email",
    label: "Email",
    href: webConfig.WEB_CONTACT_EMAIL ? `mailto:${webConfig.WEB_CONTACT_EMAIL}` : undefined,
  },
];

/** Only links that are configured through the environment are published. */
export const socialLinks: readonly SocialLink[] = socialLinkCandidates.filter(
  (link): link is SocialLink => Boolean(link.href),
);
