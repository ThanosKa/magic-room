# Magic Room

AI interior design web app: upload one room photo, pick a room type and a style, get one redesign back. One-time credit packs. Next.js App Router on a Cloudflare Worker (vinext), Clerk, Supabase, Stripe, OpenRouter; live at magic-room.dev.

## Where things are

- `lib/constants.ts`: the single source for quality tiers (credits, OpenRouter model, wait time), credit packs, room types, styles and the rate limit.
- `lib/supabase.ts`: service-role client plus every user query and the three credit calls (Charge, Refund, Purchase grant) that only the Credit ledger (`lib/credit-ledger.ts`) imports; `types/database.ts` types its tables and SQL functions and changes with each migration. The service-role client bypasses row-level security, so each route's user filter is the only access check.
- Generate: the browser shrinks the photo to base64 (`lib/room-photo.ts`) → `POST /api/generate` (synchronous, OpenRouter timeout 280 s) → one image back as a base64 data URL; any failure, a timeout or a closed tab returns the credits. No polling, no job table.
- Purchase: `/api/checkout` → Stripe Checkout → `/api/webhooks/stripe` adds the credits.
- Sign-up: `lib/user-account.ts` owns the User row. `/api/webhooks/clerk`, and any route that meets a signed-in User with no row, create it through `ensureUser`: one SQL call makes the row with the Free sign-up credit or leaves the existing one, and only the call that made it sends the welcome email (ADR 0008). Routes get their User from `signedInUser()`, which answers the 401 or 404 itself; lint stops any file but `lib/user-account.ts`, the Clerk webhook and tests from importing `getUserByClerkId`.
- Guest design: with both Turnstile keys set (`lib/guest-design-config.ts`), a signed-out visitor gets one free Quick design per IP per day; `/api/generate` sends a request with no Clerk user to `designForGuest` (`lib/guest-design.ts`): Turnstile check, then the Redis claim, then the design, with no credits. Without the keys it answers 401 as before.
- `proxy.ts` runs Clerk only on `/generate` (skipped while guest design is on), `/profile` and `/api/*`: it protects those pages and lets `/api/*` through, so each API route calls `auth()` itself. Every other page is prerendered at build (`prerender` and the static-assets cache in `vite.config.ts`) and served from the cache, so no page may read `auth()`, `headers()`, `cookies()` or `searchParams` on the server; read sign-in state in the browser (`useHydratedUser`). A page added to the proxy matcher loses its cache. Both webhooks verify the raw body through `lib/webhook-intake.ts`.
- `lib/seo/`: data and helpers behind the marketing pages in `app/` and `components/seo/`.
- Client state: the User and Balance in one Zustand store (`stores/user-store.ts`); the generate screen's state in `components/generate/generate-screen.ts`, a pure `transition(state, event)` that returns the next state and the side effects to run (ADR 0009), tested in `tests/components/generate/generate-screen.test.ts`.
- User-facing failure text: `components/generate/tool-messages.tsx` for the generate tool, `sonner` toasts elsewhere.
- Terms: `GLOSSARY.md`.
- Before working on credits, the generate route, prompts, model slugs, webhooks, the rate limit or the schema, read `.claude/docs/credits-and-webhooks.md`.
- Before working on UI, styling or animation, read `.claude/docs/design-system.md`.
- Before changing site copy, metadata, SEO pages, the sitemap, redirects, `public/llms*.txt` or `public/pricing.md`, read `.claude/docs/seo-and-copy.md`.

## Run it

- `pnpm dev` at `localhost:3000`. A local database: `supabase start` (Docker), on ports from 54421 (`supabase/config.toml`); `supabase db reset` rebuilds it from the migrations. Before running the Worker build locally (`dev:vinext`, or `build:vinext` + `start:vinext` for pages that need sign-in), read README, Run Locally.
- Done means `pnpm check` passes (lint, format:check, typecheck, test); the `.githooks/pre-push` hook runs it before every push (`pnpm install` sets `core.hooksPath`).
- Tests: `pnpm test` runs once (`pnpm test:watch` is watch mode). Vitest collects only `tests/**/*.test.{ts,tsx}` except `*.db.test.ts`, mirroring the source tree. `tests/supabase/` runs the credit SQL functions, `tests/lib/credit-ledger.test.ts` the Credit ledger contract and `tests/lib/user-account.test.ts` the user account contract, on in-memory Postgres (PGlite) with every migration; route tests mock the ledger's store, the user queries and the third-party services with `vi.mock`.
- `pnpm test:db` runs the same Credit ledger and user account contracts on the local stack (`supabase start`, then `supabase db reset` after a new migration) through the production Supabase client. It is not part of `pnpm check` and skips unless `supabase status` points at this machine.
- `pnpm test:coverage` fails: `@vitest/coverage-v8` is not installed.
- A `pnpm typecheck` error only in `.next/types/` is a stale generated file: `pnpm build`, then typecheck again.
- A package with a build script must be listed in `allowBuilds` in `pnpm-workspace.yaml`, or `pnpm install` fails.
- `scripts/generate-design-images.mjs` and `scripts/test-image-gen.mjs` spend OpenRouter money and overwrite `public/images/designs`; `scripts/indexnow.mjs` submits the live sitemap.

## Deploy

- `main` is the released code; a release is a PR `dev` → `main` titled `release: ...`. CI (`.github/workflows/ci.yml`) runs lint, format:check and typecheck on a PR into `dev`, and those plus test, `build` and `build:vinext` on a PR into `main`; nothing runs on a merge into `dev`. Merging to `main` deploys straight away, with no checks run again (`.github/workflows/deploy.yml`); with the `SUPABASE_DB_URL` secret (production, session pooler) set it runs `supabase db push` before the build, so a migration lands before the code that needs it; without it it stops if `supabase/migrations/` changed, so the migration is applied by hand and then Run workflow is pressed.
- The SEO autopilot (runbook in the private `ThanosKa/seo-hub` repo) opens `autopilot/seo-YYYY-MM-DD` PRs against `main`.
- Logs: `npx wrangler tail magic-room --format pretty` streams live requests (start it before the request). The last 3 days are in Better Stack Logs, source "Magic Room (Cloudflare Worker)".
- Errors: Better Stack Errors (Sentry SDK, `lib/error-tracking.ts`) gets server and browser errors from the live site only; a build without `NEXT_PUBLIC_ERROR_TRACKING_ENV` sends nothing.

## Code

- Room photos and generated images live only in memory (no bucket, no column, sizes only in logs): the site promises this to every user.
- `lib/supabase.ts`, `lib/stripe.ts`, `lib/redis.ts` and `lib/openrouter.ts` are server-only modules.
- Error bodies are `{ error: string }`; a Zod failure is 400 `{ error: "Invalid input", issues }`, 402 means not enough credits, a 500 says `"Internal server error"`. Every `/api/generate` body also carries a `code`, and `lib/generate-response.ts` alone writes those responses (`responseFor`) and reads them in the browser (`readDesignAnswer`): add a case there, never a `new Response` in the route (ADR 0007).
- Domain models in `types/index.ts`, `lib/seo/pruned.ts` and `lib/seo/*-data.ts` carry an `I` prefix (`IUser`, `IBlogPost`); other types do not.
- Hydration error #418 came twice: from plain `useUser` (use `useHydratedUser`, `hooks/use-hydrated-user.ts`) and from dates formatted without a fixed `timeZone` (the Worker renders in UTC; use `formatPostDate` in `lib/seo/post-date.ts`).
- `logger` (`lib/logger.ts`, Pino) takes the context first; on the Workers runtime it writes through the console.
- One-time setup runs in `useMountEffect` (`hooks/use-mount-effect.ts`). The React Compiler Babel preset sits after `vinext(...)` in `vite.config.ts`.
