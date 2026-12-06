---
status: accepted
date: 2026-12-06
---

# The deploy applies migrations, and stops for a hand-applied one until its secrets are set

When the `SUPABASE_DB_URL` secret (production, session pooler) exists, `deploy.yml` runs `supabase db push --db-url` before the Worker build, so a migration lands before the code that needs it. When it is missing, the deploy keeps the old guard: it stops on a changed migration until the owner applies it and presses Run workflow. The repo now has a Supabase CLI config, and `supabase start` runs a local database from the same migrations.

## Why

Applying migrations by hand was a step the owner could forget, and the guard only caught it after the merge. Keeping the guard as the fallback means this change does nothing until the secrets are added, so there is no moment where a deploy runs with neither safety.

## Decisions inside this one

- **Migration file names stay `001_…` to `006_…`.** `supabase db reset` applied them in order and recorded the versions `001` to `006`, so no rename was needed.
- **The deploy refuses an empty remote history.** Production got 001 to 006 by hand, so its history table was empty until `supabase migration repair --status applied 001 002 003 004 005 006` ran (2026-12-07). A dry run that would push `001_initial_schema` stops the deploy instead of running old migrations again.
- **One database URL, not an access token.** Updated 2026-12-07: the deploy reaches the database with `SUPABASE_DB_URL`, as WhisperAPP does, so it needs no Supabase account token.
- **The CLI version is pinned** (`supabase/setup-cli` with the version tested locally), so a CLI release cannot change what a deploy does.
- **Local ports start at 54421**, not the default 54321, so this stack runs beside another local Supabase project.

## Considered options

- **Always apply migrations, no fallback:** rejected for now; deploys would fail until the secrets exist. It becomes right once the secrets are set and the fallback has never fired again.
- **Keep applying by hand only:** rejected; the forgotten step is the problem.
- **Apply migrations in CI on the PR into `main`:** rejected; the migration would land before the merge, and a PR closed without merging would leave it applied.
- **Rename the files to timestamps:** rejected; the CLI accepts the current names, and renaming would break the history the repair writes.
- **Add the Supabase CLI as an npm dev dependency:** rejected; it downloads a binary in a build script, which needs an `allowBuilds` entry, for no gain over the pinned action.
