import postgres from "postgres";
import { afterAll, beforeAll, describe, vi } from "vitest";
import type { UserRowStore } from "@/lib/user-account";
import { describeUserAccountContract } from "@/tests/lib/user-account.contract";

vi.mock("next/server", () => ({ after: vi.fn() }));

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
  let store: UserRowStore;

  beforeAll(async () => {
    sql = postgres(dbUrl ?? "", { max: 4, onnotice: () => {} });
    const [row] = await sql<{ ready: boolean }[]>`
      SELECT to_regprocedure('claim_welcome_email(uuid)') IS NOT NULL AS ready`;
    if (!row?.ready) {
      throw new Error("Migration 008 is not applied: run `supabase db reset`");
    }
    ({ supabaseUserRowStore: store } = await import("@/lib/user-account"));
  });

  afterAll(async () => {
    await sql.end();
  });

  describeUserAccountContract("Supabase client, local stack", () => ({
    store,
    sql: (text, params) =>
      sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]),
  }));
});
