// @vitest-environment node
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createUserAccount,
  personFromWebhook,
  primaryEmail,
  type ClerkPerson,
  type UserRowStore,
} from "@/lib/user-account";
import type { IUser } from "@/types";
import { createMigratedDatabase } from "@/tests/supabase/migrated-database";
import { describeUserAccountContract } from "@/tests/lib/user-account.contract";

vi.mock("next/server", () => ({ after: vi.fn() }));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

async function first<T>(rows: Promise<{ rows: T[] }>): Promise<T | undefined> {
  return (await rows).rows[0];
}

function pgliteUserRowStore(db: PGlite): UserRowStore {
  return {
    findByClerkId: async (clerkUserId) =>
      (await first(
        db.query<IUser>("SELECT * FROM users WHERE clerk_user_id = $1", [
          clerkUserId,
        ]),
      )) ?? null,
    createIfAbsent: async (user) =>
      (await first(
        db.query<IUser>(
          "SELECT * FROM create_user_if_absent($1, $2, $3, $4, $5)",
          [
            user.clerkUserId,
            user.email,
            user.name,
            user.profileImageUrl,
            user.credits,
          ],
        ),
      )) ?? null,
    claimWelcomeEmail: async (userId) =>
      (
        await first(
          db.query<{ ok: boolean }>("SELECT claim_welcome_email($1) AS ok", [
            userId,
          ]),
        )
      )?.ok === true,
  };
}

let db: PGlite;

beforeAll(async () => {
  db = await createMigratedDatabase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

describeUserAccountContract("PGlite, every migration", () => ({
  store: pgliteUserRowStore(db),
  sql: async (text, params) => (await db.query(text, params)).rows,
}));

const PERSON: ClerkPerson = {
  clerkUserId: "user_unit",
  email: "ada@example.com",
  firstName: "Ada",
  lastName: null,
  profileImageUrl: null,
};

describe("ensureUser around the store", () => {
  it("creates nothing and answers no-clerk-person when Clerk cannot give the person", async () => {
    const store = pgliteUserRowStore(db);
    const sendWelcomeEmail = vi.fn(async () => undefined);
    const account = createUserAccount({
      store,
      lookUpClerkPerson: async () => null,
      sendWelcomeEmail,
    });

    const outcome = await account.ensureUser({ clerkUserId: "user_ghost" });

    expect(outcome).toEqual({ kind: "no-clerk-person" });
    expect(await store.findByClerkId("user_ghost")).toBeNull();
    expect(sendWelcomeEmail).not.toHaveBeenCalled();
  });

  it("throws on a database failure, without asking Clerk or creating a row", async () => {
    const outage = new Error("connection failure");
    const lookUpClerkPerson = vi.fn(async () => PERSON);
    const createIfAbsent = vi.fn(async () => null);
    const account = createUserAccount({
      store: {
        findByClerkId: () => Promise.reject(outage),
        createIfAbsent,
        claimWelcomeEmail: async () => true,
      },
      lookUpClerkPerson,
      sendWelcomeEmail: async () => undefined,
    });

    await expect(
      account.ensureUser({ clerkUserId: PERSON.clerkUserId }),
    ).rejects.toBe(outage);
    expect(lookUpClerkPerson).not.toHaveBeenCalled();
    expect(createIfAbsent).not.toHaveBeenCalled();
  });

  it("sends no welcome email when this call created the row but lost the claim", async () => {
    const store = pgliteUserRowStore(db);
    const sendWelcomeEmail = vi.fn(async () => undefined);
    const account = createUserAccount({
      store: { ...store, claimWelcomeEmail: async () => false },
      lookUpClerkPerson: async () => null,
      sendWelcomeEmail,
    });

    const outcome = await account.ensureUser({
      person: { ...PERSON, clerkUserId: "user_claimed_elsewhere" },
    });

    expect(outcome.kind).toBe("created");
    expect(sendWelcomeEmail).not.toHaveBeenCalled();
  });
});

describe("primaryEmail", () => {
  it("picks the address Clerk marks as primary", () => {
    expect(
      primaryEmail({
        primaryId: "idn_2",
        addresses: [
          { id: "idn_1", email: "old@example.com" },
          { id: "idn_2", email: "new@example.com" },
        ],
      }),
    ).toBe("new@example.com");
  });

  it("falls back to the first address when Clerk names no primary that is listed", () => {
    expect(
      primaryEmail({
        primaryId: null,
        addresses: [{ email: "only@example.com" }],
      }),
    ).toBe("only@example.com");
  });

  it("answers null when there is no address", () => {
    expect(primaryEmail({ primaryId: "idn_1", addresses: [] })).toBeNull();
  });
});

describe("personFromWebhook", () => {
  it("reads the primary address, the names and the image", () => {
    expect(
      personFromWebhook({
        id: "user_1",
        primary_email_address_id: "idn_2",
        email_addresses: [
          { id: "idn_1", email_address: "old@example.com" },
          { id: "idn_2", email_address: "new@example.com" },
        ],
        first_name: "Ada",
        last_name: "Lovelace",
        image_url: "https://img.example.com/ada.png",
      }),
    ).toEqual({
      clerkUserId: "user_1",
      email: "new@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
      profileImageUrl: "https://img.example.com/ada.png",
    });
  });

  it("answers null when the event carries no email", () => {
    expect(personFromWebhook({ id: "user_1", email_addresses: [] })).toBeNull();
  });
});
