# SHARD256

Post-quantum private DePIN GPU network for physical AI, anchored to Bitcoin (Runes) and settled on Robinhood Chain.

## Monorepo Structure

```
apps/
  web/                Next.js 16 landing site, docs, and web app (@shard256/web)
packages/
  types/              Shared domain types (@shard256/types)
  crypto/             Hybrid ML-KEM-768 + X25519 & AES-256-GCM primitives (@shard256/crypto)
  sdk/                Client SDK and job templates (@shard256/sdk)
services/
  node-agent/         GPU node daemon stub (@shard256/node-agent)
  orchestrator/       Epoch Merkle builder & Bitcoin anchor stub (@shard256/orchestrator)
  indexer/            REST API contract & indexer stub (@shard256/indexer)
contracts/            Robinhood Chain smart contracts workspace (@shard256/contracts)
docs/                 Architecture briefs and protocol documentation
```

## Scripts

Run from the repository root:

```bash
npm install
npm run dev           # Start @shard256/web dev server (http://localhost:3000)
npm run typecheck     # Typecheck all workspaces
npm run lint          # Lint @shard256/web
npm run build         # Production build for @shard256/web
```
