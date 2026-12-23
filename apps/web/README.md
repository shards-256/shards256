# SHARDS256 Web

Landing site for SHARDS256, a post-quantum private DePIN GPU network for physical AI.
Next.js 16 (App Router) + React 19 + TypeScript + CSS Modules. No UI library.

## Run

```bash
npm install
npm run dev:testnet        # http://localhost:3000
npm run build:testnet && npm run start:testnet
npm run lint && npm run typecheck
```

Configuration comes from `.env.testnet` or `.env.mainnet` in the repository root (see the root README). `next.config.ts`
reads only the keys in `WEB_ENV_KEYS`, validates them, and passes them to the app as one object (`src/config/web-config.ts`).
Those values are visible in the browser, so a secret must never be added to that list.

A channel only appears in the terminal's `contact` command when its variable is set.

## Pages

- `/` hero, the CRT terminal, then every terminal topic as a scrolling section with a sticky section bar
- `/apps` the web app, with wallet login (RainbowKit + wagmi on Robinhood Chain):
  - `/apps` Explore pools, `/apps/pools/[id]` pool detail with bonding curve, epochs and Buy / Sell
  - `/apps/submit` Submit Job: node key checked against OperatorRegistry, random result key saved by the user as a passphrase-encrypted file, data encrypted in the browser (AES-256-GCM, key wrapped with hybrid ML-KEM-768 + X25519), paid into escrow and tracked to its Bitcoin anchor
  - `/apps/receipts` Receipt Explorer: signatures, epoch Merkle root and Bitcoin anchor for one job
  - `/apps/operator` Operator Dashboard: register a whitelisted node, launch its pool (tracked through the Bitcoin etch), then stake, earnings, slashing and key rotation
  - `/apps/holder` Holder Dashboard: Runes held, claimable revenue, PQ Smart Account upgrade
  - `/apps/readiness` Quantum Readiness page
- `/docs` and `/docs/[slug]` documentation with sidebar, on-page contents and previous/next

## Structure

```
src/
  app/              layout, page, fonts, global design tokens (globals.css)
  config/           site identity, env-driven links, UI ids, motion timings
  content/          every piece of copy: intro, protocol, network, transparency, scene
  lib/terminal/     command ids, types, command registry, pure reducer (engine)
  hooks/            useClock, useModifierHotkey, usePrefersReducedMotion
  components/
    ui/             Kbd, PillButton, CommandLink, TerminalGlyph
    header/ hero/ footer/
    terminal/       provider, attract screen, boot sequence, console, output blocks
    scene/          CRT monitor, drive slot, power button, floppy disks, sticky notes
    content/        BlockRenderer: one markup for terminal, sections and docs, styled per surface
    sections/       home information sections + sticky section nav
    docs/           sidebar, article, table of contents, pager, chapter grid
    app/            app shell, header menu, progress tracker, wallet gate, one folder per app page
    wallet/         Web3 provider, Connect wallet button, SVG identicon avatar
    icons/          the SVG icon set (no text glyphs are used as icons)
```

## Editing content

- **Copy** lives in `src/content/*`. Components never hold text.
- **New terminal command**: add an id in `lib/terminal/command-ids.ts`, then an entry in
  `lib/terminal/registry.ts`. Help and Tab completion pick it up.
- **Disks / sticky notes / boot log**: `src/content/scene.ts`.
- **Home sections**: `src/content/sections.ts` lists which commands fill each section.
- **Docs chapters**: `src/content/docs.ts`. **App modules, roles and flow steps**: `src/content/apps.ts`.
- **Colours, spacing, type, motion**: CSS variables in `src/app/globals.css`.

## Flow

Idle CRT (press any key or click), then the post-quantum boot log, then the interactive console.
Intro links, disks (click or drag into the drive), and sticky notes all run terminal
commands. The power knob and `>_` button switch the monitor off and on.

## Wallet

`APP_ENV`, set by the `:testnet` and `:mainnet` scripts, selects the Robinhood Chain network. With `WALLETCONNECT_PROJECT_ID`
set, the connect modal lists MetaMask, Rabby, Coinbase Wallet and WalletConnect; without it, only wallets
injected by the browser (detected through EIP-6963) are offered.

## SHARDS256 API and contracts

The app reads from the SHARDS256 API at `WEB_API_URL` (types in `packages/types`):

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/pools` | `PoolSummary[]` |
| GET | `/pools/:id` | `PoolDetail` |
| GET | `/jobs/:jobId` | `JobStatus` |
| GET | `/receipts/:jobId` | `Receipt` |
| GET | `/positions/:address` | `Position[]` |
| GET | `/operators/:address` | `OperatorStatus` |
| POST | `/uploads` | `{ uri }` for an encrypted job payload (multipart: `manifest` as JSON `PayloadManifest`, and `ciphertext`) |

`PoolDetail.mlkemPublicKey` is the node's hybrid ML-KEM-768 + X25519 public key (1216 bytes, hex). The app refuses to
encrypt unless its SHA-256 equals `PoolDetail.operator.mlkemKeyHash`, the hash registered in OperatorRegistry.

Contract calls (ABIs from `packages/contracts-sdk`) go to the `CONTRACT_*_ADDRESS` values. When the API is unreachable or a contract
address is not set, the page says the data or action is unavailable rather than showing empty results.
