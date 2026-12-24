# SHARDS256

Post-quantum private DePIN GPU network for physical AI, anchored to Bitcoin (Runes) and settled on Robinhood Chain.

## Monorepo Structure

```
apps/
  web/                Next.js 16 landing site, docs, and web app (@shards256/web)
packages/
  config/             Environment schemas, one per service, no default values (@shards256/config)
  db/                 Supabase Postgres connection and migration runner (@shards256/db)
  types/              Shared domain types (@shards256/types)
  crypto/             Hybrid ML-KEM-768 + X25519 & AES-256-GCM primitives (@shards256/crypto)
  sdk/                Client SDK and job templates (@shards256/sdk)
services/
  node-agent/         Node keys, signed heartbeats and job runner, needs Docker (@shards256/node-agent)
  orchestrator/       Receipt checks, epochs, holder allocations, settlement & slashing (@shards256/orchestrator)
  api/                Public HTTP API, the only service the web app calls (@shards256/api)
  indexer/            Copies contract events into Postgres, not public (@shards256/indexer)
supabase/             Database migrations
contracts/            Robinhood Chain smart contracts workspace (@shards256/contracts)
docs/                 Architecture briefs and protocol documentation
```

## Scripts

Run from the repository root:

```bash
npm install
cp .env.testnet.example .env.testnet   # Then fill in the empty values
cp .env.mainnet.example .env.mainnet
npm run dev:testnet   # Start the web dev server on testnet (dev:mainnet for mainnet)
npm run typecheck     # Typecheck all workspaces
npm run lint          # Lint @shards256/web
npm run build:testnet # Production web build for testnet (build:mainnet for mainnet)
```

Each service has the same pair of scripts, for example `npm --workspace=@shards256/api run dev:testnet`.
Apply the database migrations with `npm run db:migrate:testnet` (see `supabase/README.md`).

## Environment

- `.env.testnet` and `.env.mainnet` live in the repository root and are never committed. Only the `.example` files are.
- Every process validates its own keys at startup and stops with the list of missing ones. There are no default values.
- The web app receives only the keys in `WEB_ENV_KEYS` (`packages/config/src/web.ts`). Those values are visible in the
  browser. Every other key, including the Supabase keys, stays in the backend.
- On a build platform or in a container without these files, set the same keys as environment variables.
