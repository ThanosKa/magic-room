// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDatabase } from "@/tests/supabase/migrated-database";

let db: PGlite;

async function addUser(credits: number): Promise<string> {
  const result = await db.query<{ id: string }>(
    `INSERT INTO users (clerk_user_id, email, credits)
         VALUES ('clerk_' || gen_random_uuid(), 'user@example.com', $1) RETURNING id`,
    [credits],
  );
  const row = result.rows[0];
  if (!row) throw new Error("INSERT returned no user row");
  return row.id;
}

async function balanceOf(userId: string): Promise<number> {
  const result = await db.query<{ credits: number }>(
    "SELECT credits FROM users WHERE id = $1",
    [userId],
  );
  const row = result.rows[0];
  if (!row) throw new Error(`no user row for ${userId}`);
  return row.credits;
}

async function transactionsOf(userId: string) {
  const result = await db.query<{
    type: string;
    amount: number;
    stripe_payment_id: string | null;
    metadata: unknown;
  }>(
    "SELECT type, amount, stripe_payment_id, metadata FROM transactions WHERE user_id = $1",
    [userId],
  );
  return result.rows;
}

async function designRowsOf(userId: string) {
  const result = await db.query<{
    type: string;
    amount: number;
    design_id: string | null;
  }>(
    "SELECT type, amount, design_id FROM transactions WHERE user_id = $1 ORDER BY type",
    [userId],
  );
  return result.rows;
}

async function callBoolean(sql: string, params: unknown[]): Promise<boolean> {
  const result = await db.query<{ result: boolean }>(
    `SELECT ${sql} AS result`,
    params,
  );
  const row = result.rows[0];
  if (!row) throw new Error("SELECT returned no row");
  return row.result;
}

const UNKNOWN_USER = "00000000-0000-0000-0000-000000000000";

beforeAll(async () => {
  db = await createMigratedDatabase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec("TRUNCATE users CASCADE");
});

describe("deduct_credits (005)", () => {
  it("takes the amount when the Balance covers it", async () => {
    const userId = await addUser(5);
    expect(await callBoolean("deduct_credits($1, $2)", [userId, 3])).toBe(true);
    expect(await balanceOf(userId)).toBe(2);
  });

  it("takes the whole Balance when the amount equals it", async () => {
    const userId = await addUser(3);
    expect(await callBoolean("deduct_credits($1, $2)", [userId, 3])).toBe(true);
    expect(await balanceOf(userId)).toBe(0);
  });

  it("returns false and leaves the Balance when it does not cover the amount", async () => {
    const userId = await addUser(2);
    expect(await callBoolean("deduct_credits($1, $2)", [userId, 3])).toBe(
      false,
    );
    expect(await balanceOf(userId)).toBe(2);
  });

  it("returns false for an unknown User", async () => {
    expect(await callBoolean("deduct_credits($1, $2)", [UNKNOWN_USER, 1])).toBe(
      false,
    );
  });
});

describe("add_credits (005)", () => {
  it("adds the amount and returns true", async () => {
    const userId = await addUser(2);
    expect(await callBoolean("add_credits($1, $2)", [userId, 4])).toBe(true);
    expect(await balanceOf(userId)).toBe(6);
  });

  it("returns false for an unknown User", async () => {
    expect(await callBoolean("add_credits($1, $2)", [UNKNOWN_USER, 4])).toBe(
      false,
    );
  });
});

describe("grant_purchase_credits (004)", () => {
  it("adds the credits and writes one purchase row for the first grant", async () => {
    const userId = await addUser(1);
    const granted = await callBoolean(
      "grant_purchase_credits($1, $2, $3, $4::jsonb)",
      [userId, "pi_123", 10, JSON.stringify({ pack: "small" })],
    );
    expect(granted).toBe(true);
    expect(await balanceOf(userId)).toBe(11);
    expect(await transactionsOf(userId)).toEqual([
      {
        type: "purchase",
        amount: 10,
        stripe_payment_id: "pi_123",
        metadata: { pack: "small" },
      },
    ]);
  });

  it("adds nothing and reports already granted for the same payment id", async () => {
    const userId = await addUser(1);
    const args = [userId, "pi_123", 10, "{}"];
    await callBoolean("grant_purchase_credits($1, $2, $3, $4::jsonb)", args);
    const again = await callBoolean(
      "grant_purchase_credits($1, $2, $3, $4::jsonb)",
      args,
    );
    expect(again).toBe(false);
    expect(await balanceOf(userId)).toBe(11);
    expect(await transactionsOf(userId)).toHaveLength(1);
  });
});

describe("deduct_credits_with_usage (006)", () => {
  it("drops the Balance and writes exactly one usage row", async () => {
    const userId = await addUser(5);
    expect(
      await callBoolean("deduct_credits_with_usage($1, $2)", [userId, 3]),
    ).toBe(true);
    expect(await balanceOf(userId)).toBe(2);
    expect(await transactionsOf(userId)).toEqual([
      { type: "usage", amount: 3, stripe_payment_id: null, metadata: null },
    ]);
  });

  it("returns false and changes nothing when the Balance is too low", async () => {
    const userId = await addUser(2);
    expect(
      await callBoolean("deduct_credits_with_usage($1, $2)", [userId, 3]),
    ).toBe(false);
    expect(await balanceOf(userId)).toBe(2);
    expect(await transactionsOf(userId)).toEqual([]);
  });

  it("returns false and writes no row for an unknown User", async () => {
    expect(
      await callBoolean("deduct_credits_with_usage($1, $2)", [UNKNOWN_USER, 1]),
    ).toBe(false);
    const rows = await db.query("SELECT 1 FROM transactions");
    expect(rows.rows).toEqual([]);
  });

  it("changes nothing when the usage insert fails: both or neither", async () => {
    const userId = await addUser(5);
    await db.exec(`
          CREATE FUNCTION fail_usage_insert() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'usage insert refused'; END; $$;
          CREATE TRIGGER fail_usage_insert BEFORE INSERT ON transactions
            FOR EACH ROW EXECUTE FUNCTION fail_usage_insert();
        `);
    try {
      await expect(
        db.query("SELECT deduct_credits_with_usage($1, $2)", [userId, 3]),
      ).rejects.toThrow("usage insert refused");
    } finally {
      await db.exec("DROP TRIGGER fail_usage_insert ON transactions");
    }
    expect(await balanceOf(userId)).toBe(5);
    expect(await transactionsOf(userId)).toEqual([]);
  });
});

describe("charge_design (007)", () => {
  it("drops the Balance and writes one usage row that names the Design", async () => {
    const userId = await addUser(5);
    expect(
      await callBoolean("charge_design($1, $2, $3)", [userId, 3, "gen_a"]),
    ).toBe(true);
    expect(await balanceOf(userId)).toBe(2);
    expect(await designRowsOf(userId)).toEqual([
      { type: "usage", amount: 3, design_id: "gen_a" },
    ]);
  });

  it("returns false and changes nothing when the Balance is too low", async () => {
    const userId = await addUser(2);
    expect(
      await callBoolean("charge_design($1, $2, $3)", [userId, 3, "gen_a"]),
    ).toBe(false);
    expect(await balanceOf(userId)).toBe(2);
    expect(await designRowsOf(userId)).toEqual([]);
  });

  it("refuses a second Charge for the same Design and changes nothing", async () => {
    const userId = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [userId, 1, "gen_a"]);
    await expect(
      db.query("SELECT charge_design($1, $2, $3)", [userId, 1, "gen_a"]),
    ).rejects.toThrow("idx_transactions_usage_design_unique");
    expect(await balanceOf(userId)).toBe(4);
    expect(await designRowsOf(userId)).toHaveLength(1);
  });
});

describe("refund_design (007)", () => {
  it("gives the Charge back and writes one refund row that names the Design", async () => {
    const userId = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [userId, 2, "gen_a"]);
    expect(
      await callBoolean("refund_design($1, $2, $3)", [userId, 2, "gen_a"]),
    ).toBe(true);
    expect(await balanceOf(userId)).toBe(5);
    expect(await designRowsOf(userId)).toEqual([
      { type: "refund", amount: 2, design_id: "gen_a" },
      { type: "usage", amount: 2, design_id: "gen_a" },
    ]);
  });

  it("refunds a Design at most once", async () => {
    const userId = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [userId, 2, "gen_a"]);
    await callBoolean("refund_design($1, $2, $3)", [userId, 2, "gen_a"]);
    expect(
      await callBoolean("refund_design($1, $2, $3)", [userId, 2, "gen_a"]),
    ).toBe(false);
    expect(await balanceOf(userId)).toBe(5);
    expect(await designRowsOf(userId)).toHaveLength(2);
  });

  it.each([
    ["a Design that was never charged", { amount: 2, designId: "gen_b" }],
    ["a different amount than the Charge", { amount: 5, designId: "gen_a" }],
  ])("refuses %s and changes nothing", async (_, refund) => {
    const userId = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [userId, 2, "gen_a"]);
    expect(
      await callBoolean("refund_design($1, $2, $3)", [
        userId,
        refund.amount,
        refund.designId,
      ]),
    ).toBe(false);
    expect(await balanceOf(userId)).toBe(3);
    expect(await designRowsOf(userId)).toEqual([
      { type: "usage", amount: 2, design_id: "gen_a" },
    ]);
  });

  it("refuses a Refund to a User other than the one charged", async () => {
    const charged = await addUser(5);
    const other = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [charged, 2, "gen_a"]);
    expect(
      await callBoolean("refund_design($1, $2, $3)", [other, 2, "gen_a"]),
    ).toBe(false);
    expect(await balanceOf(charged)).toBe(3);
    expect(await balanceOf(other)).toBe(5);
    expect(await designRowsOf(other)).toEqual([]);
  });

  it("refuses a Design charged by 006, which recorded no Design id", async () => {
    const userId = await addUser(5);
    await callBoolean("deduct_credits_with_usage($1, $2)", [userId, 2]);
    expect(
      await callBoolean("refund_design($1, $2, $3)", [userId, 2, "gen_a"]),
    ).toBe(false);
    expect(await balanceOf(userId)).toBe(3);
  });

  it("lets the release before 007 keep refunding through add_credits and a plain insert", async () => {
    const userId = await addUser(5);
    for (const generationId of ["gen_old_1", "gen_old_2"]) {
      await callBoolean("deduct_credits_with_usage($1, $2)", [userId, 1]);
      await callBoolean("add_credits($1, $2)", [userId, 1]);
      await db.query(
        `INSERT INTO transactions (user_id, type, amount, metadata)
         VALUES ($1, 'refund', 1, $2::jsonb)`,
        [userId, JSON.stringify({ generationId })],
      );
    }
    expect(await balanceOf(userId)).toBe(5);
    expect(await designRowsOf(userId)).toHaveLength(4);
  });

  it("changes nothing when the Balance update fails after the refund row: both or neither", async () => {
    const userId = await addUser(5);
    await callBoolean("charge_design($1, $2, $3)", [userId, 2, "gen_a"]);
    await db.exec(`
          CREATE FUNCTION fail_balance_raise() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF NEW.credits > OLD.credits THEN RAISE EXCEPTION 'balance update refused'; END IF;
            RETURN NEW;
          END; $$;
          CREATE TRIGGER fail_balance_raise BEFORE UPDATE ON users
            FOR EACH ROW EXECUTE FUNCTION fail_balance_raise();
        `);
    try {
      await expect(
        db.query("SELECT refund_design($1, $2, $3)", [userId, 2, "gen_a"]),
      ).rejects.toThrow("balance update refused");
    } finally {
      await db.exec(`
            DROP TRIGGER fail_balance_raise ON users;
            DROP FUNCTION fail_balance_raise();
          `);
    }
    expect(await balanceOf(userId)).toBe(3);
    expect(await designRowsOf(userId)).toEqual([
      { type: "usage", amount: 2, design_id: "gen_a" },
    ]);
  });
});

describe("execute rights", () => {
  const signatures = [
    "deduct_credits(uuid, integer)",
    "add_credits(uuid, integer)",
    "grant_purchase_credits(uuid, text, integer, jsonb)",
    "deduct_credits_with_usage(uuid, integer)",
    "charge_design(uuid, integer, text)",
    "refund_design(uuid, integer, text)",
    "create_user_if_absent(text, text, text, text, integer)",
    "claim_welcome_email(uuid)",
  ];

  it.each(signatures)(
    "%s runs for the service role only",
    async (signature) => {
      const can = async (role: string) => {
        const result = await db.query<{ ok: boolean }>(
          "SELECT has_function_privilege($1, $2, 'EXECUTE') AS ok",
          [role, signature],
        );
        const row = result.rows[0];
        if (!row) throw new Error(`no privilege row for ${role}`);
        return row.ok;
      };
      expect(await can("service_role")).toBe(true);
      expect(await can("anon")).toBe(false);
      expect(await can("authenticated")).toBe(false);
      expect(await can("public")).toBe(false);
    },
  );
});
