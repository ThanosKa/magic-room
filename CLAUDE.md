# Magic Room

AI interior design web app: upload one room photo, pick a room type and a style, get one redesign of that room back. Sold on one-time credit packs. Next.js App Router on Cloudflare Workers (through vinext), live at magic-room.dev. This repo is public.

## Navigation

- `lib/constants.ts`: the single source for quality tiers (credits, OpenRouter model, wait time), credit packs, room types, styles and the rate limit.
- `lib/supabase.ts`: service-role client plus every user and credit query. `types/database.ts` types its tables and SQL functions: change it with the migration.
- `proxy.ts`: Clerk protection for pages (`/generate`). It lets `/api/*` through, so each API route authenticates itself.
- `lib/seo/`: data and helpers behind the marketing pages, which live in `app/` and `components/seo/`.
- `tests/`: mirrors the source tree. Vitest collects only `tests/**/*.test.{ts,tsx}`.

**Generate**: browser shrinks the photo to base64 (`lib/room-photo.ts`) → `POST /api/generate` (synchronous, OpenRouter timeout 280 s: auth, validate, credit check, rate limit, deduct, OpenRouter) → one image comes back as a base64 data URL; any failure, a timeout or a closed tab returns the credits. No polling, no job table.
**Purchase**: `/api/checkout` → Stripe Checkout → `/api/webhooks/stripe` adds the credits.
**Sign-up**: Clerk → `/api/webhooks/clerk` creates the Supabase row with 1 free credit; `ensureUserExists` creates it if the webhook never arrived.

## Commands

- pnpm only (version pinned by `packageManager`). Scripts are in `package.json`.
- Comments are banned by lint (`local/no-comments`): delete them and let names say it. One stays only for a constraint an outside vendor or platform forces, with an `oxlint-disable-next-line local/no-comments -- <reason>` line above it.
- Run tests once with `pnpm test:run`; `pnpm test` is watch mode.
- `tests/supabase/` runs the credit SQL functions on in-memory Postgres (PGlite): no database needed, never point it at a real one.
- `pnpm test:coverage` fails today: `@vitest/coverage-v8` is not installed.
- Before declaring done, run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test:run`. Lint is Oxlint (`.oxlintrc.json`, which extends `tooling/oxlint/base.json`, `style.json`, `bugs.json`, `unsafe.json`, `react-compiler.json` and `no-use-effect.json`; type-aware rules on; custom rules in `tooling/oxlint/plugins/`) and the formatter is oxfmt (`.oxfmtrc.json`). `tooling/` is a copy of the home repo's shared setup, so change it there too. `pnpm format` and `pnpm lint:fix` fix what they can.
- React Compiler is on in both builds: `reactCompiler: true` in `next.config.ts` and the Babel preset in `vite.config.ts` (after `vinext(...)`). Lint bans `memo`, `useMemo` and `useCallback`; write plain functions and values. Lint also bans `useEffect`, `useLayoutEffect` and `useInsertionEffect`: derive values in render, put event logic in the handler, reset state with `key`, read outside values with `useSyncExternalStore` (with a server snapshot), and for a one-time setup outside React use `useMountEffect` from `hooks/use-mount-effect.ts`, the only file that may call `useEffect`. An effect that has to re-run when props change goes in a small component keyed by those props. The compiler skips a component silently when it hits syntax it does not support (a `finally`, a `throw` or `||` inside `try`): check with the home repo script `tooling/scripts/react-compiler-report.mjs` (`node <path> .`) after changing a component with `try`.
- A `pnpm typecheck` error that points only into `.next/types/` is a stale generated file: run `pnpm build`, then run typecheck again.
- Leave to the developer: `scripts/generate-design-images.mjs` and `scripts/test-image-gen.mjs` (spend OpenRouter money, overwrite `public/images/designs`), `scripts/indexnow.mjs` (submits the live sitemap, after a deploy to the Worker).

## Before working on

- Credits, the generate route, prompts, model slugs, Stripe or Clerk webhooks, the rate limit, database schema or migrations → read `.claude/docs/credits-and-webhooks.md`
- UI, styling or animation → read `.claude/docs/design-system.md`
- Site copy, metadata, SEO pages, the sitemap, redirects or pruning, `public/llms*.txt`, `public/pricing.md` → read `.claude/docs/seo-and-copy.md`

## Code conventions

- Data access is Supabase (service-role client in `lib/supabase.ts`); multi-write changes go through SQL functions called with `.rpc()`, because the client has no transactions.
- Open every API route with `await auth()` from Clerk and return 401 without a `userId`; `proxy.ts` does not cover `/api/*`. Webhook routes authenticate by signature through `lib/webhook-intake.ts` (`receiveStripeEvent`, `receiveClerkEvent`), which verifies the raw body before parsing.
- Resolve the user with `ensureUserExists(clerkUserId)`, which survives a missed Clerk webhook; `getUserByClerkId` alone left new users stuck on "User not found" in production.
- Scope every query on a user's rows by that resolved user: the service-role client bypasses row-level security, so app code is the only access check.
- Parse every request body with a Zod schema via `safeParse` and return 400 `{ error: "Invalid input", issues }`. Other errors are `{ error: string }` with the matching status; 402 means not enough credits, and a 500 says `"Internal server error"` while the real error goes to the log.
- Log through `logger` (`lib/logger.ts`, Pino) with the context first. `console` stays out of app code; `lib/logger.ts` itself writes through the console on the Workers runtime. Keep secrets and image data out of log context.
- Show every failure to the user in plain language: generate tool messages live in `components/generate/tool-messages.tsx`, elsewhere a `sonner` toast.
- Domain models in `types/index.ts`, `lib/seo/pruned.ts` and `lib/seo/*-data.ts` carry an `I` prefix (`IUser`, `IBlogPost`); props, store shapes and file-local types do not.
- Read Clerk's user with `useHydratedUser` (`hooks/use-hydrated-user.ts`) for anything that changes rendered markup: plain `useUser` reports the user on the first client render and causes hydration error #418.
- Format a date that appears in markup with a fixed `timeZone` (post dates: `formatPostDate` in `lib/seo/post-date.ts`). The Worker renders in UTC and the browser in the visitor's zone, so a bare `toLocaleDateString` printed the day before for visitors in the Americas and caused hydration error #418 on every blog post.
- One Zustand store per domain in `stores/`, plain `create()` with no middleware. Persistent data lives in Supabase, component-only state in React hooks.
- Tests: mock external services (Supabase, Upstash, OpenRouter, Stripe, Clerk) with `vi.mock`; run everything else for real.

## Git

- `main` is the released code; `dev` collects work and is released by a PR `dev` → `main` titled `release: ...`.
- Merging to `main` updates the live site: `.github/workflows/deploy.yml` deploys once CI passes, and stops if `supabase/migrations/` changed, so apply the migration first and then press Run workflow.
- Logs: `npx wrangler tail magic-room --format pretty` streams live requests through the owner's `wrangler login`, so start it before the request you want to see. The last 3 days of production logs are in Better Stack Logs, source "Magic Room (Cloudflare Worker)", which the Better Stack MCP can query.
- Errors: Better Stack Errors (Sentry SDK, `lib/error-tracking.ts`) gets server and browser errors from the live site only; a build without `NEXT_PUBLIC_ERROR_TRACKING_ENV` sends nothing.
- Branch from `dev` as `<type>/<slug>` (`fix/header-scope-selector`, `seo/model-facts`) and open the PR against `dev`.
- The scheduled SEO autopilot is the exception: its runbook lives in the private `ThanosKa/seo-hub` repo and it opens `autopilot/seo-YYYY-MM-DD` PRs against `main`.
- Commits are Conventional Commits with a scope, lowercase and imperative: `fix(copy): ...`, `feat(generate): ...`. Types in use: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `seo`.
- PR bodies say what changed and why, with the evidence for each change.
- CI (lint, format check, typecheck, `test:run`, the Next build and the Worker build) runs on PRs into `main` and `dev` and on pushes to `main`.
- If your change makes a line in these docs false, fix that line in the same PR.
- The owner merges.

## Hard guardrails

- Room photos and generated images stay in memory: no bucket upload, no database column, no image data in logs (log sizes). The site promises this to every user.
- Secrets stay server-side: `lib/supabase.ts`, `lib/stripe.ts`, `lib/redis.ts` and `lib/openrouter.ts` are imported only by server code, and client code reads only `NEXT_PUBLIC_*`. Never commit `.env*`; `.env.example` holds placeholders.
- The repo is public: never write user, revenue or sign-up numbers into any file, commit or PR. Search Console aggregates are fine.
- Add a dependency only with the owner's approval. A package with a build script must also be listed in `allowBuilds` in `pnpm-workspace.yaml`, or `pnpm install` fails.

## Agent skills

### Issue tracker

Issues and specs are local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels, recorded as a `Status:` line in each issue. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.
