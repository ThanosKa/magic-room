import postgres from "postgres";
import { afterAll, beforeAll, describe, vi } from "vitest";
import type { CreditLedger } from "@/lib/credit-ledger";
import { describeCreditLedgerContract } from "@/tests/lib/credit-ledger.contract";

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

function isOnThisMachine(url: string | undefined): url is string {
  if (!url) return false;
  const { hostname } = new URL(url);
  return ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
}

const dbUrl = process.env.SUPABASE_DB_URL;
const onLocalStack =
  isOnThisMachine(dbUrl) &&
  isOnThisMachine(process.env.NEXT_PUBLIC_SUPABASE_URL);

describe.skipIf(!onLocalStack)("on the local Supabase stack", () => {
  let sql: postgres.Sql;
  let ledger: CreditLedger;

  beforeAll(async () => {
    sql = postgres(dbUrl ?? "", { max: 4, onnotice: () => {} });
    const [row] = await sql<{ ready: boolean }[]>`
      SELECT to_regprocedure('refund_design(uuid, integer, text)') IS NOT NULL AS ready`;
    if (!row?.ready) {
      throw new Error("Migration 007 is not applied: run `supabase db reset`");
    }
    const production = await import("@/lib/credit-ledger");
    ledger = {
      spendCredits: production.spendCredits,
      grantPurchase: production.grantPurchase,
    };
  });

  afterAll(async () => {
    await sql.end();
  });

  describeCreditLedgerContract("Supabase client, local stack", () => ({
    ledger,
    sql: (text, params) =>
      sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]),
  }));
});
