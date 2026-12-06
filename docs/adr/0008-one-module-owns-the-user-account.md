---
status: accepted
date: 2026-12-06
---

# One module owns the User account

`lib/user-account.ts` owns the User row. It has two entry points. `ensureUser` makes sure a Clerk person has a row: the Clerk webhook, the fallback in the routes and the Stripe resolver all call it. `signedInUser` gives a route the signed-in User or a ready rejection `Response`; generate, checkout and `/api/user` use it. A User is created by one rule, and the welcome email goes out at most once.

## Why

Before this, two paths created a User with different rules. The Clerk webhook took the first email address, wrote the name and image in a second call, and sent the welcome email. The fallback (`ensureUserExists`) took Clerk's primary address, wrote no name or image, and sent no email. When the fallback won the race with the webhook, the webhook found the row and stopped, so that User never got a welcome email. A race also ended in a caught unique-violation and a second read. And any route that called `getUserByClerkId` instead of the fallback left a new User stuck on "User not found"; only a warning in `CLAUDE.md` stopped that.

## Decisions inside this one

- **One SQL call creates the row: `create_user_if_absent` (`008`).** It inserts the row with the Free sign-up credit, the name and the image, with `ON CONFLICT (clerk_user_id) DO NOTHING RETURNING *`, so it answers the new row, or no row when one already existed. Two callers racing make one row and one Free sign-up credit, and exactly one of them gets the row back. Nothing is caught and read again to find out. The creator never reads the row a second time, so a failed read cannot come between creating the row and claiming its welcome email; only the caller that lost the race reads the row it lost to.
- **One creation rule.** The email is the address Clerk marks as primary (`primary_email_address_id`), or the first address when Clerk names no primary that is listed. The name is the first and last name joined, and the image is Clerk's image. The webhook reads them from the event; the fallback reads them from the Clerk API.
- **Only the call that created the row sends the welcome email, after claiming it.** It runs `claim_welcome_email` (`008`), which sets `welcome_email_sent_at` only while it is empty, and sends the email only if that call set it. The email is sent through `keepAliveUntilSettled`, so it never delays the response, and a failed send is logged. Knowing which call created the row is already enough to send once; the column records the send and stops a second claimer if a later path ever claims too.
- **Existing rows keep `welcome_email_sent_at` empty, and nothing is backfilled or sent to them.** The code claims only right after its own insert made the row, so an empty column on an older row never means "send it now". Marking the older rows as sent in the migration was not chosen: it would record a send that may not have happened (the Users the fallback created got none), and it cannot cover rows the old code creates between the migration and the deploy. Sending to older rows was not chosen: a sent email cannot be taken back, and a welcome weeks after sign-up reads as spam.
- **A crash between the claim and the send means no email.** The claim comes first so the email goes out at most once, never twice. This is the same loss as a failed send today.
- **`signedInUser` takes the rejection writer as an argument.** By default it answers 401 "Unauthorized" or 404 "User not found" as JSON. Generate passes its own: a signed-out visitor goes to `designForGuest`, and a missing account answers through `responseFor`, so every generate body keeps its `code` (ADR 0007).
- **Generate now finds the User before Zod reads the body.** `signedInUser` does the auth and the lookup in one call, so the order is auth, User, Zod. This changes which answer a request with a bad body gets, and only that: when the User lookup fails it now gets the 404 (no row, and Clerk gave no person, a failed Clerk call included) or the 500 (a database failure) instead of the 400, and a new User with a bad body gets the row and the welcome email before the 400. The bodies and statuses themselves are unchanged.
- **Lint, not a warning, keeps routes off the bare lookup.** `.oxlintrc.json` forbids importing `getUserByClerkId` from `@/lib/supabase` everywhere except `lib/user-account.ts`, the Clerk webhook (which updates and deletes rows by Clerk id) and the tests. The `CLAUDE.md` warning is gone.
- **The store is a seam, like the Credit ledger's.** `createUserAccount({ store, lookUpClerkPerson, sendWelcomeEmail })`, with a `UserRowStore`, holds the logic; the production store is three calls in `lib/supabase.ts`. `tests/lib/user-account.contract.ts` runs on PGlite with every migration (`pnpm test`) and on the local stack through the production client (`pnpm test:db`). It races the webhook and the fallback and checks one row, one Free sign-up credit and one welcome email.
- **The locked prompt-baseline test changed only its mocks.** It stubbed `ensureUserExists`, which is gone, so it now stubs `getUserByClerkId`, and its User fixture has the new column. Its prompts and recorded fixture are unchanged.
- **The duplicate rules stay in each webhook route (ADR 0002), and the row stays snake_case (ADR 0003).** `IUser` gains `welcome_email_sent_at`.

## Considered options

- **An upsert from the Supabase client (`.upsert` with `ignoreDuplicates`):** rejected. It goes through PostgREST's own upsert rather than one function the tests run on PGlite, and the `users` table would need an insert type the code otherwise never uses.
- **`create_user_if_absent` answering only true or false, then reading the row:** tried first and rejected in review. If that read failed after the insert, the request answered 500, the retry found the row as existing, and the welcome email was lost for good.
- **Keep catch-and-reread on the unique violation:** rejected. It reads a database error as an answer, and it was the place where the two paths drifted apart.
- **Send the welcome email from the webhook only:** rejected. When the fallback wins, the webhook finds the row and no email goes out, which is the bug this fixes.
- **Claim on any path that finds an unclaimed row:** rejected. Every User from before `008` has an empty column, so their next request would send a welcome email long after sign-up.
- **Mark existing rows as sent in the migration:** rejected for the reasons above: a false record, and a gap for rows created before the deploy.
- **Backfill: send the welcome email to Users who never got one:** rejected. A sent email cannot be taken back, and nothing records which older Users got one.
- **Call `auth()` twice in generate to keep Zod before the lookup:** rejected. It keeps an order no caller depends on, at the cost of a second entry point for one route.
- **Keep the `CLAUDE.md` warning about `getUserByClerkId`:** rejected. A rule only an agent reads failed once in production; lint fails the check.

## Reopening

- **Older Users should get a welcome email after all** (for example a re-engagement campaign): send it as its own email, not by clearing or reading `welcome_email_sent_at`.
- **Another route needs the bare lookup** (an admin tool, say): add it to the lint override on purpose, and make sure it never answers "User not found" to a User Clerk knows.
- **A path other than creation must send the welcome email** (for example a retry after a failed send): it claims through `claim_welcome_email` too, so the column keeps it at most once.
