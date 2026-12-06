---
status: accepted
date: 2026-12-06
---

# The Refund is one SQL call that requires a matching Charge

A Refund is now one SQL function, `refund_design` (migration 007), like the Charge (006) and the Purchase grant (004): it gives the Credits back and writes the `refund` row together, or does neither. It refunds only a Design that has a `usage` row for the same Design id, User and amount, and at most once per Design. The Charge moves to `charge_design`, which records the Design id on its `usage` row. The Credit ledger (`lib/credit-ledger.ts`) is the only code that reaches these functions, and it is tested against the real migrations.

## Why

The old Refund was two calls: `add_credits`, then an insert of the `refund` row. A failure between them gave Credits back with no row, and the Balance stopped agreeing with the Credit ledger. One SQL call removes that gap. Requiring a matching Charge goes further: a Refund that is doubled, sent for a Design never charged, for another amount or to another User changes nothing, instead of handing out Credits and leaving a row for the reconciliation query to find later.

## Decisions inside this one

- **Refund requires a matching Charge, not only a unique Design id.** Both were prototyped on PGlite with migrations 001 to 006. Keyed-only stopped the double Refund but returned true, and added Credits, for a Refund with no Charge, the wrong amount and the wrong User. Requires-Charge refused all four and the reconciliation query stayed at zero rows. Both survived rolling the code back to the release before 007.
- **The Design id is a column, `transactions.design_id`, not a key in `metadata`.** Two partial unique indexes on it (one per type, like the purchase index in 004) give one Charge and one Refund per Design, and the Refund's lookup and the reconciliation query join on it directly. Old rows keep the column empty; their Refunds still carry `generationId` in `metadata` and are checked by the old count-per-amount rule.
- **The seam is a `CreditStore` with three calls (charge, refund, grantPurchase), each one all-or-nothing SQL function.** `createCreditLedger(store)` holds the logic (charge, run the work, refund every failure once); the production store is the three wrappers in `lib/supabase.ts`. A test store over PGlite is the second real adapter. Route tests swap the store for `vi.fn()` calls and keep the real ledger logic.
- **The Charge wrapper keeps the name `deductCreditsWithUsage`.** `tests/app/api/generate/prompt-baseline.test.ts` is locked and stubs that name, so the production ledger charges through it; it now calls `charge_design`.
- **One contract suite, two runs.** `pnpm test` runs it on PGlite with every migration. `pnpm test:db` runs it on the local Supabase stack through the production Supabase client, which also tests two connections at once. That run reads the stack from `supabase status`, skips unless both URLs point at this machine, and is not part of `pnpm check`, so `pnpm check` keeps working without Docker. Faults are raised inside the SQL functions by test triggers scoped to one test User, and the reconciliation query from the credits doc runs after every scenario.

## Considered options

- **Keyed-only Refund (unique Design id, no Charge check):** rejected; the prototype showed it hands out Credits for a Refund with no Charge, the wrong amount or the wrong User.
- **Keep the two-call Refund (`add_credits`, then the insert):** rejected; a failure between the calls leaves Credits with no row.
- **Design id inside `metadata` with an expression index:** rejected; the unique index, the Refund lookup and the reconciliation join all read clearer on a typed column, and `metadata` also holds Stripe data on purchase rows.
- **Backfill `design_id` from old `metadata.generationId`:** rejected; old `usage` rows never recorded a Design id, so backfilled Refunds would have no matching Charge and would be flagged.
- **Change `deduct_credits_with_usage` (006) to take the Design id:** rejected; a migration must work with the code already live, so 006 stays for the release before this one and 007 adds new functions.
- **Keep the in-memory ledger fake for ledger tests:** rejected; it re-implemented the SQL in TypeScript and could pass while the real functions failed.
- **Run the local-stack suite in `pnpm check` or CI:** rejected; it needs Docker and a running stack, which `pnpm check` and the CI jobs do not have.
- **A raw-SQL adapter for the local-stack run instead of the Supabase client:** rejected; the run exists to prove the production adapter, so it goes through `lib/supabase.ts`. Raw SQL (the `postgres` dev dependency) is used only for setup, fault triggers and checks.

## Reopening

- **A Refund with no Charge becomes a real need** (for example Credits given back by hand for support): add a separate kind of row and function for it; do not loosen `refund_design`.
- **One transaction row has to name more than one Design:** the `design_id` column and its unique indexes stop fitting.
- **CI gets a Supabase stack** (a job that runs `supabase start`): then run `pnpm test:db` on the PR into `main` and drop the reason it is opt-in.
- **`prompt-baseline.test.ts` is recorded again:** rename `deductCreditsWithUsage` to say Charge at the same time.
- **No release before this one can be rolled back to any more:** a later migration may drop `deduct_credits`, `add_credits` and `deduct_credits_with_usage`.
