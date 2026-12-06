import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CreditLedger } from "@/lib/credit-ledger";

export type Sql = (text: string, params?: unknown[]) => Promise<unknown[]>;

export type LedgerUnderTest = {
  ledger: CreditLedger;
  sql: Sql;
};

type Problem = { user_id: string; problem: string };

const RECONCILIATION_QUERY = readReconciliationQuery();

function readReconciliationQuery(): string {
  const doc = readFileSync(
    path.resolve(__dirname, "../../.claude/docs/credits-and-webhooks.md"),
    "utf8",
  );
  const section = doc.split("## Reconciliation query")[1];
  const query = section?.match(/```sql\n([\s\S]*?)```/)?.[1];
  if (!query) {
    throw new Error("No sql block under ## Reconciliation query");
  }
  return query;
}

const deliver = async () => ({ ok: true as const, value: "design" });
const fail = async () => ({ ok: false as const, failure: "provider-error" });
const explode = async (): Promise<{ ok: true; value: string }> => {
  throw new Error("work threw");
};

export function describeCreditLedgerContract(
  name: string,
  subject: () => LedgerUnderTest,
) {
  describe(`Credit ledger contract (${name})`, () => {
    let users: string[] = [];
    let faults: string[] = [];

    const sql: Sql = (text, params) => subject().sql(text, params);
    const ledger = () => subject().ledger;

    async function one<Row>(text: string, params?: unknown[]): Promise<Row> {
      const [row] = await sql(text, params);
      if (!row) throw new Error(`no row from: ${text}`);
      return row as Row;
    }

    async function addUser(credits = 0): Promise<string> {
      const { id } = await one<{ id: string }>(
        "INSERT INTO users (clerk_user_id, email) VALUES ($1, $2) RETURNING id",
        [`clerk_contract_${randomUUID()}`, "contract@example.com"],
      );
      users.push(id);
      if (credits > 0) {
        expect(
          await ledger().grantPurchase({
            userId: id,
            paymentId: `pi_contract_${randomUUID()}`,
            credits,
            metadata: {},
          }),
        ).toBe("granted");
      }
      return id;
    }

    async function balanceOf(userId: string): Promise<number> {
      const { credits } = await one<{ credits: number }>(
        "SELECT credits FROM users WHERE id = $1",
        [userId],
      );
      return Number(credits);
    }

    async function rowsOf(userId: string) {
      const rows = await sql(
        `SELECT type, amount, design_id FROM transactions
         WHERE user_id = $1 AND type <> 'purchase' ORDER BY type`,
        [userId],
      );
      return rows as { type: string; amount: number; design_id: string }[];
    }

    async function problems(): Promise<Problem[]> {
      const rows = (await sql(RECONCILIATION_QUERY)) as Problem[];
      return rows.filter((row) => users.includes(row.user_id));
    }

    async function expectReconciled() {
      expect(await problems()).toEqual([]);
    }

    async function injectFault(
      fault:
        | {
            kind: "insert";
            userId: string;
            type: "usage" | "refund" | "purchase";
          }
        | { kind: "balance-rise"; userId: string },
    ) {
      const name = `contract_fault_${randomUUID().replaceAll("-", "")}`;
      const [table, condition] =
        fault.kind === "insert"
          ? [
              "transactions",
              `NEW.user_id = '${fault.userId}' AND NEW.type = '${fault.type}'`,
            ]
          : [
              "users",
              `NEW.id = '${fault.userId}' AND NEW.credits > OLD.credits`,
            ];
      const event = fault.kind === "insert" ? "INSERT" : "UPDATE";
      await sql(`
        CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF ${condition} THEN RAISE EXCEPTION 'injected fault'; END IF;
          RETURN NEW;
        END; $$`);
      faults.push(name);
      await sql(
        `CREATE TRIGGER ${name} BEFORE ${event} ON ${table}
         FOR EACH ROW EXECUTE FUNCTION ${name}()`,
      );
    }

    async function clearFaults() {
      for (const name of faults) {
        await sql(`DROP FUNCTION IF EXISTS ${name}() CASCADE`);
      }
      faults = [];
    }

    afterEach(async () => {
      await clearFaults();
      for (const id of users) {
        await sql("DELETE FROM users WHERE id = $1", [id]);
      }
      users = [];
    });

    describe("spendCredits", () => {
      it("keeps the Charge of a delivered Design and names the Design on its usage row", async () => {
        const userId = await addUser(10);
        const designId = `gen_${randomUUID()}`;

        const spend = await ledger().spendCredits({
          charge: { userId, amount: 2, designId },
          work: deliver,
        });

        expect(spend).toEqual({ kind: "delivered", value: "design" });
        expect(await balanceOf(userId)).toBe(9);
        expect(await rowsOf(userId)).toEqual([
          { type: "usage", amount: 2, design_id: designId },
        ]);
        await expectReconciled();
      });

      it.each([
        ["fails", fail, "provider-error"],
        ["throws", explode, { kind: "threw", error: new Error("work threw") }],
      ] as const)(
        "refunds a Design whose work %s, once, with a refund row for that Design",
        async (_, work, failure) => {
          const userId = await addUser(10);
          const designId = `gen_${randomUUID()}`;

          const spend = await ledger().spendCredits({
            charge: { userId, amount: 2, designId },
            work,
          });

          expect(spend).toEqual({ kind: "refunded", failure });
          expect(await balanceOf(userId)).toBe(11);
          expect(await rowsOf(userId)).toEqual([
            { type: "refund", amount: 2, design_id: designId },
            { type: "usage", amount: 2, design_id: designId },
          ]);
          await expectReconciled();
        },
      );

      it("charges nothing and starts no work when the Balance is too low", async () => {
        const userId = await addUser();
        let ran = false;

        const spend = await ledger().spendCredits({
          charge: { userId, amount: 2, designId: `gen_${randomUUID()}` },
          work: async () => {
            ran = true;
            return deliver();
          },
        });

        expect(spend).toEqual({ kind: "not-charged" });
        expect(ran).toBe(false);
        expect(await balanceOf(userId)).toBe(1);
        expect(await rowsOf(userId)).toEqual([]);
        await expectReconciled();
      });

      it("charges only one of two Designs that land together on a Balance of 1", async () => {
        const userId = await addUser();

        const spends = await Promise.all(
          ["a", "b"].map((suffix) =>
            ledger().spendCredits({
              charge: {
                userId,
                amount: 1,
                designId: `gen_${randomUUID()}_${suffix}`,
              },
              work: deliver,
            }),
          ),
        );

        expect(spends.map((spend) => spend.kind).sort()).toEqual([
          "delivered",
          "not-charged",
        ]);
        expect(await balanceOf(userId)).toBe(0);
        expect(await rowsOf(userId)).toHaveLength(1);
        await expectReconciled();
      });

      it("does not charge a Design id a second time", async () => {
        const userId = await addUser(10);
        const charge = { userId, amount: 2, designId: `gen_${randomUUID()}` };
        await ledger().spendCredits({ charge, work: deliver });

        const again = await ledger().spendCredits({ charge, work: deliver });

        expect(again).toEqual({ kind: "not-charged" });
        expect(await balanceOf(userId)).toBe(9);
        expect(await rowsOf(userId)).toHaveLength(1);
        await expectReconciled();
      });
    });

    describe("all or nothing, with a fault raised inside the SQL function", () => {
      it("Charge: a failing usage insert leaves the Balance and starts no work", async () => {
        const userId = await addUser(10);
        await injectFault({ kind: "insert", userId, type: "usage" });
        let ran = false;

        const spend = await ledger().spendCredits({
          charge: { userId, amount: 2, designId: `gen_${randomUUID()}` },
          work: async () => {
            ran = true;
            return deliver();
          },
        });

        expect(spend).toEqual({ kind: "not-charged" });
        expect(ran).toBe(false);
        expect(await balanceOf(userId)).toBe(11);
        expect(await rowsOf(userId)).toEqual([]);
        await expectReconciled();
      });

      it("Refund: a failing refund insert gives no Credits back", async () => {
        const userId = await addUser(10);
        await injectFault({ kind: "insert", userId, type: "refund" });

        const spend = await ledger().spendCredits({
          charge: { userId, amount: 2, designId: `gen_${randomUUID()}` },
          work: fail,
        });

        expect(spend).toEqual({
          kind: "refund-failed",
          failure: "provider-error",
        });
        expect(await balanceOf(userId)).toBe(9);
        expect(await rowsOf(userId)).toEqual([
          expect.objectContaining({ type: "usage" }),
        ]);
        await expectReconciled();
      });

      it("Refund: a failing Balance update leaves no refund row", async () => {
        const userId = await addUser(10);
        await injectFault({ kind: "balance-rise", userId });

        const spend = await ledger().spendCredits({
          charge: { userId, amount: 2, designId: `gen_${randomUUID()}` },
          work: fail,
        });

        expect(spend).toEqual({
          kind: "refund-failed",
          failure: "provider-error",
        });
        expect(await balanceOf(userId)).toBe(9);
        expect(await rowsOf(userId)).toEqual([
          expect.objectContaining({ type: "usage" }),
        ]);
        await expectReconciled();
      });

      it("Purchase grant: a failing Balance update records no purchase, so a retry grants it", async () => {
        const userId = await addUser();
        const purchase = {
          userId,
          paymentId: `pi_contract_${randomUUID()}`,
          credits: 10,
          metadata: { packageId: "starter" },
        };
        await injectFault({ kind: "balance-rise", userId });

        expect(await ledger().grantPurchase(purchase)).toBe("failed");
        expect(await balanceOf(userId)).toBe(1);
        await expectReconciled();

        await clearFaults();
        expect(await ledger().grantPurchase(purchase)).toBe("granted");
        expect(await balanceOf(userId)).toBe(11);
        await expectReconciled();
      });
    });

    describe("grantPurchase", () => {
      it("adds the credits once per payment", async () => {
        const userId = await addUser();
        const purchase = {
          userId,
          paymentId: `pi_contract_${randomUUID()}`,
          credits: 10,
          metadata: { packageId: "starter" },
        };

        expect(await ledger().grantPurchase(purchase)).toBe("granted");
        expect(await ledger().grantPurchase(purchase)).toBe("already-granted");

        expect(await balanceOf(userId)).toBe(11);
        await expectReconciled();
      });

      it("fails and adds nothing for a User who does not exist", async () => {
        expect(
          await ledger().grantPurchase({
            userId: randomUUID(),
            paymentId: `pi_contract_${randomUUID()}`,
            credits: 10,
            metadata: {},
          }),
        ).toBe("failed");
      });
    });

    describe("the reconciliation query", () => {
      it("names each kind of disagreement it guards against", async () => {
        const drifted = await addUser();
        await sql("UPDATE users SET credits = credits + 5 WHERE id = $1", [
          drifted,
        ]);

        const unmatched = await addUser();
        const neverCharged = `gen_${randomUUID()}`;
        await sql(
          `INSERT INTO transactions (user_id, type, amount, design_id)
           VALUES ($1, 'refund', 2, $2)`,
          [unmatched, neverCharged],
        );
        await sql("UPDATE users SET credits = credits + 2 WHERE id = $1", [
          unmatched,
        ]);

        const oldRows = await addUser(2);
        await ledger().spendCredits({
          charge: {
            userId: oldRows,
            amount: 2,
            designId: `gen_${randomUUID()}`,
          },
          work: deliver,
        });
        await sql(
          `INSERT INTO transactions (user_id, type, amount, metadata)
           VALUES ($1, 'refund', 2, '{}'::jsonb)`,
          [oldRows],
        );
        await sql("UPDATE users SET credits = credits + 2 WHERE id = $1", [
          oldRows,
        ]);

        const found = await problems();
        const problemOf = (userId: string) =>
          found
            .filter((row) => row.user_id === userId)
            .map((row) => row.problem);

        expect(problemOf(drifted)).toEqual(["balance differs from ledger"]);
        expect(problemOf(unmatched)).toEqual([
          `refund for Design ${neverCharged} has no matching usage`,
        ]);
        expect(problemOf(oldRows)).toEqual([
          "more refunds than charges of 2 credits (rows without a Design id)",
        ]);
      });
    });
  });
}
