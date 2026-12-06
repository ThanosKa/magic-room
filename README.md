<div align="center">

<h1>✨ Magic Room ✨</h1>

[![Next.js 15](https://img.shields.io/badge/Next.js_15-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript_5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind v4](https://img.shields.io/badge/Tailwind_v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![shadcn/ui](https://img.shields.io/badge/shadcn/ui-Radix-8A3FFC?style=for-the-badge)](https://ui.shadcn.com/)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white)](https://clerk.com/)
[![OpenRouter](https://img.shields.io/badge/OpenRouter-000000?style=for-the-badge&logo=openai&logoColor=white)](https://openrouter.ai/)
[![Stripe](https://img.shields.io/badge/Stripe-635BFF?style=for-the-badge&logo=stripe&logoColor=white)](https://stripe.com/)
[![Upstash Redis](https://img.shields.io/badge/Upstash_Redis-00E9A3?style=for-the-badge&logo=redis&logoColor=white)](https://upstash.com/)
[![pnpm](https://img.shields.io/badge/pnpm-FFCF00?style=for-the-badge&logo=pnpm&logoColor=black)](https://pnpm.io/)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg?style=for-the-badge)](LICENSE)
[![Stars](https://img.shields.io/github/stars/ThanosKa/magic-room?style=for-the-badge&logo=github)](https://github.com/ThanosKa/magic-room/stargazers)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-brightgreen?style=for-the-badge)](CONTRIBUTING.md)

<p>AI-powered interior design assistant that transforms your room photos into stunning design variations using Google Gemini and OpenAI image models. Upload a room image, choose your style, and get professional design suggestions instantly.</p>

[Report Bug](https://github.com/ThanosKa/magic-room/issues/new?template=bug_report.md) · [Request Feature](https://github.com/ThanosKa/magic-room/issues/new?template=feature_request.md) · [Discussions](https://github.com/ThanosKa/magic-room/discussions)

</div>

---

## 📸 Screenshots

<div align="center">
  <img src="./public/hero.png" alt="Magic room hero section" width="90%" />
</div>

---

## Table of Contents

- [About](#about)
- [Features](#features)
  - [SEO and Performance](#seo-and-performance)
  - [Enhanced UX](#enhanced-ux)
- [Demo](#demo)
- [How It Works](#how-it-works)
- [Built With](#built-with)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Setup](#environment-setup)
  - [Database Setup](#database-setup)
  - [Run Locally](#run-locally)
  - [Testing](#testing)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [Architecture](#architecture)
- [Deployment](#deployment)
  - [Deploy to Cloudflare Workers](#deploy-to-cloudflare-workers)
  - [Manual Deploy](#manual-deploy)
  - [Production Checklist](#production-checklist)
- [CI](#ci)
- [Contributing](#contributing)
- [Security](#security)
- [Acknowledgments](#acknowledgments)
- [Star History](#star-history)
- [Contact](#contact)
- [Support](#support)
- [License](#license)
- [Back to Top](#back-to-top)

---

## About

Magic Room is an AI-powered interior design assistant that helps anyone transform their living spaces. Upload a photo of your room, select a design theme, and get instant professional design suggestions powered by Google Gemini and OpenAI image models. With a transparent credit system, secure authentication, and privacy-first approach, redesigning your space has never been easier.

## Features

- **Instant AI Design Generation**: Upload any room photo and get a redesigned version in under a minute
- **Multiple Design Themes**: Choose from Bohemian, Industrial, Minimalist, Modern, Scandinavian, and Tropical styles
- **Credit-Based System**: Start with free credits, purchase packs that never expire
- **Before/After Comparison**: Interactive slider to compare original and redesigned rooms
- **Privacy-First**: Images processed in-memory only, never stored on servers
- **Real-Time Generation**: Synchronous processing with live status updates
- **Design History**: View and revisit all your previous design generations
- **Responsive Design**: Works seamlessly on desktop and mobile devices

### SEO and Performance

- Next.js Metadata API for dynamic Open Graph and Twitter cards
- Core Web Vitals optimization for fast loading
- Optimized images and Tailwind v4 for minimal bundle size
- App Router for improved performance and SEO

### Enhanced UX

- Smooth page transitions and loading states
- Drag-and-drop image upload with validation
- Animated buttons and interactive elements
- Accessible forms with keyboard navigation
- Clear progress indicators during AI processing
- Responsive layouts for all screen sizes

## Demo

- Run locally with `pnpm dev` at `http://localhost:3000`
- Deploy to Cloudflare Workers with `pnpm build:vinext` and `pnpm exec cf deploy --prebuilt`

Quick preview: Upload room photo → Select design theme → AI generates variations → Compare with slider → Download results

## How It Works

1. User uploads a room image via drag-and-drop (converted to base64 client-side)
2. User selects room type and design theme, optionally adds custom prompt
3. System validates authentication and credit balance
4. Image is sent to OpenRouter's image models (Google Gemini or OpenAI, depending on quality tier) for processing
5. AI generates design variations and returns results immediately
6. Credits are deducted and generation metadata is stored
7. User can compare designs with before/after slider and download results

## Built With

| Category         | Technology                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 15 (App Router)                                                                                                                |
| Language         | TypeScript (strict)                                                                                                                    |
| Styling          | Tailwind CSS v4 + shadcn/ui                                                                                                            |
| State Management | Zustand                                                                                                                                |
| Auth             | Clerk                                                                                                                                  |
| Database         | Supabase (PostgreSQL)                                                                                                                  |
| AI Model         | Quick: google/gemini-nano-banana-2.1 (1 credit), Pro: google/gemini-3-pro-image (2), Ultra: openai/gpt-5.4-image-2 (3), via OpenRouter |
| Rate Limiting    | Upstash Redis                                                                                                                          |
| Payments         | Stripe                                                                                                                                 |
| Validation       | Zod                                                                                                                                    |
| Logging          | Pino                                                                                                                                   |
| Hosting          | Cloudflare Workers (vinext)                                                                                                            |

## Getting Started

### Prerequisites

- Node.js 26 (`.nvmrc`)
- pnpm
- Accounts: Clerk, Supabase, Stripe, OpenRouter, Upstash Redis

### Installation

```bash
git clone https://github.com/ThanosKa/magic-room.git
cd magic-room
pnpm install
```

### Environment Setup

```bash
cp .env.example .env.local
# Fill in the following variables:
# Clerk: NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY
# Supabase: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY
# Stripe: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, STRIPE_PRICE_IDS
# OpenRouter: OPENROUTER_API_KEY
# Upstash Redis: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
# App: NEXT_PUBLIC_APP_URL
# Optional, guest design: NEXT_PUBLIC_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY (off unless both are set)
```

### Database Setup

A hosted Supabase project needs the files in `supabase/migrations/` applied in order. The deploy workflow does that for production (see [Deploy to Cloudflare Workers](#deploy-to-cloudflare-workers)).

### Run Locally

```bash
pnpm dev
# Visit http://localhost:3000
```

For a local database, start Docker, then run `supabase start` (the [Supabase CLI](https://supabase.com/docs/guides/cli)). It applies every migration and prints the API URL (`http://127.0.0.1:54421`) and the service-role key: put them in `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The ports start at 54421 so another local Supabase project on the default ports can run beside it. `supabase db reset` rebuilds the database from the migrations, and `supabase stop` shuts it down.

To run the app the way the Worker does: `pnpm dev:vinext` (Vite dev server on port 3001), or `pnpm build:vinext` then `pnpm start:vinext` (a local Workers preview of the production build; use this one for pages that need sign-in). Set `CLOUDFLARE_VITE_FORCE_LOCAL=true` so neither touches the Cloudflare account. Deploying is only the two commands under [Deploy to Cloudflare Workers](#deploy-to-cloudflare-workers).

### Testing

- `pnpm lint` — Oxlint quality checks (`pnpm lint:fix` fixes what it can)
- `pnpm format` — format with oxfmt; `pnpm format:check` only checks
- `pnpm typecheck` — TypeScript compilation check
- `pnpm test` — Run the Vitest suite once (`pnpm test:watch` for watch mode)
- `pnpm test:db` — Run the Credit ledger contract on the local Supabase stack (`supabase start`); not part of `pnpm check`, and skipped when no local stack is running
- `pnpm check` — lint, format check, typecheck and tests in one go; the pre-push hook (`.githooks/pre-push`) runs it before every push, and `pnpm install` turns the hook on
- `pnpm test:coverage` — Run tests with coverage report

## Usage

1. Sign up or sign in with Clerk authentication (with the Turnstile keys set, a signed-out visitor can make one free Quick design first)
2. Upload a photo of your room via drag-and-drop
3. Select your room type and preferred design theme
4. Optionally add custom design instructions
5. Click "Generate Designs" (requires available credits)
6. Wait 30-60 seconds for AI processing
7. Compare results with the before/after slider
8. Download your favorite design variations
9. View your design history in your account

## Project Structure

```
magic-room/
├── app/                    # Next.js App Router pages and API routes
│   ├── api/               # API endpoints (generate, checkout, webhooks)
│   ├── generate/          # Main generation page
│   └── pricing/           # Pricing page
├── components/            # Reusable UI components
│   ├── ui/               # shadcn/ui components
│   └── ...               # Custom components
├── lib/                  # Utility libraries and configurations
│   ├── openrouter.ts     # AI model integration
│   ├── stripe.ts         # Payment processing
│   └── supabase.ts       # Database client
├── stores/               # Zustand store for the User and Balance
├── supabase/             # Database migrations and seed data
├── tests/                # Test files
└── .github/              # GitHub configuration
```

## Architecture

- **App Router**: Next.js 15 App Router for routing and API endpoints
- **Authentication**: Clerk middleware for session management
- **Credit System**: Atomic operations in Supabase with non-expiring credits
- **AI Processing**: Synchronous OpenRouter API calls with Google Gemini and OpenAI image models
- **Privacy**: Images processed in-memory only, no persistent storage
- **Rate Limiting**: Upstash Redis for abuse prevention (100 generations/hour per user)
- **State Management**: Zustand for the User and Balance; the generate screen's state is a pure transition module (`components/generate/generate-screen.ts`)
- **Validation**: Zod schemas for type-safe API validation
- **Logging**: Structured logging with Pino

## Deployment

### Deploy to Cloudflare Workers

Magic Room runs on Cloudflare Workers through [vinext](https://github.com/cloudflare/vinext):

1. Put every value in `.env.production.local`, with `NEXT_PUBLIC_APP_URL` set to your `https://` production domain
2. Build with `pnpm build:vinext`, which reads the `NEXT_PUBLIC_*` values. It stops if `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_URL` is missing, or if the app URL is not `https://`
3. Put the other values in a JSON file outside the repo, then deploy with `pnpm exec cf deploy --prebuilt --secrets-file <file>`. Later deploys keep them, so the flag is only needed when a value changes

Merging to `main` updates the Worker: `.github/workflows/deploy.yml` builds and deploys on every push to `main`, without running the checks again. When the `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` secrets and the `SUPABASE_PROJECT_REF` variable are set, it applies new migrations with `supabase db push` before the build. Without them, it stops if `supabase/migrations/` changed: apply the migration, then press Run workflow in the Actions tab. To deploy by hand, run `pnpm build:vinext`, then `pnpm exec cf deploy --prebuilt`, on Node 26 (`.nvmrc`).

### Error tracking

Server and browser errors go to Better Stack Errors through the Sentry SDK (`lib/error-tracking.ts`, `worker/index.ts`, `instrumentation.ts`, `instrumentation-client.ts`). It is off unless the build sets `NEXT_PUBLIC_ERROR_TRACKING_ENV`: the deploy workflow sets `production` and the commit SHA as the release. Set `development` in `.env.local` to send local errors, and `production` in `.env.production.local` before a manual deploy. Events carry no user, cookies, headers, bodies, query strings or image data. The browser drops errors that say nothing about our code (`lib/error-noise.ts`): it does not start for crawlers and automated browsers, ignores scripts from browser extensions, drops a script download cut off because the visitor left the page, and drops a hydration mismatch on a page Chrome translated. Uptime: [status page](https://thanoska.betteruptime.com).

### Manual Deploy

Build locally and run on Node 26 (`.nvmrc`):

```bash
pnpm build
pnpm start
```

### Production Checklist

- [ ] Configure production environment variables
- [ ] Set up Supabase connection pooling
- [ ] Configure Clerk production instance and webhooks
- [ ] Enable Stripe live mode with webhook endpoints
- [ ] Set up Upstash Redis production instance
- [ ] Configure custom domain and SSL
- [ ] Test all payment flows and webhooks
- [ ] Verify AI model integration works in production

## CI

`.github/workflows/ci.yml` runs on pull requests only; nothing runs on a merge into `dev`, and a merge into `main` only deploys:

- Pull request into `dev`: Oxlint, oxfmt format check and TypeScript type checking
- Pull request into `main`: those three, the Vitest suite, the Next build (`pnpm build`) and the Worker build (`pnpm build:vinext`), with placeholder values only
- A newer push to the same pull request cancels the older run; `[skip ci]` in the head commit skips it
- Uses Node.js from `.nvmrc` and pnpm from `packageManager` for consistency

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and follow our [Code of Conduct](CODE_OF_CONDUCT.md). Use the issue templates for bugs and features, and the PR template when submitting changes.

## Security

Report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Do not file public issues for security concerns.

## Acknowledgments

- [Google Gemini](https://gemini.google.com/) and [OpenAI](https://openai.com/) for the AI image models
- [OpenRouter](https://openrouter.ai/) for API access
- [shadcn/ui](https://ui.shadcn.com) for beautiful UI components
- [Cloudflare](https://www.cloudflare.com) for hosting and deployment
- [Next.js](https://nextjs.org/) for the framework

## Star History

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=ThanosKa/magic-room&type=Date)](https://star-history.com/#ThanosKa/magic-room&Date)

</div>

## Contact

- GitHub Issues: [Open an issue](https://github.com/ThanosKa/magic-room/issues)
- X: [@KazakisThanos](https://x.com/KazakisThanos)
- Email: kazakis.th@gmail.com

## Support

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/thaka)

## License

Licensed under Apache License 2.0. See [LICENSE](LICENSE).

---

<div id="back-to-top" align="center">

[Back to Top](#readme)

</div>
