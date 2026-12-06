// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createCreditLedger,
  type CreditLedger,
  type CreditStore,
} from "@/lib/credit-ledger";
import { createMigratedDatabase } from "@/tests/supabase/migrated-database";
import { describeCreditLedgerContract } from "@/tests/lib/credit-ledger.contract";

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

function pgliteCreditStore(db: PGlite): CreditStore {
  async function call(
    text: string,
    params: unknown[],
  ): Promise<boolean | "error"> {
    try {
      const { rows } = await db.query<{ ok: boolean }>(text, params);
      return rows[0]?.ok === true;
    } catch {
      return "error";
    }
  }

  return {
    charge: async ({ userId, amount, designId }) =>
      (await call("SELECT charge_design($1, $2, $3) AS ok", [
        userId,
        amount,
        designId,
      ])) === true,
    refund: async ({ userId, amount, designId }) =>
      (await call("SELECT refund_design($1, $2, $3) AS ok", [
        userId,
        amount,
        designId,
      ])) === true,
    grantPurchase: async ({ userId, paymentId, credits, metadata }) => {
      const granted = await call(
        "SELECT grant_purchase_credits($1, $2, $3, $4::jsonb) AS ok",
        [userId, paymentId, credits, JSON.stringify(metadata)],
      );
      if (granted === "error") return "failed";
      return granted ? "granted" : "already-granted";
    },
  };
}

let db: PGlite;
let ledger: CreditLedger;

beforeAll(async () => {
  db = await createMigratedDatabase();
  ledger = createCreditLedger(pgliteCreditStore(db));
}, 60_000);

afterAll(async () => {
  await db.close();
});

describeCreditLedgerContract("PGlite, every migration", () => ({
  ledger,
  sql: async (text, params) => (await db.query(text, params)).rows,
}));

describe("a Refund call that throws", () => {
  it("answers refund-failed instead of throwing", async () => {
    const throwing = createCreditLedger({
      charge: async () => true,
      refund: () => Promise.reject(new Error("connection reset")),
      grantPurchase: async () => "failed",
    });

    const spend = await throwing.spendCredits({
      charge: { userId: "user_1", amount: 2, designId: "gen_1" },
      work: async () => ({ ok: false, failure: "no-image" }),
    });

    expect(spend).toEqual({ kind: "refund-failed", failure: "no-image" });
  });
});
