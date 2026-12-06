import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  createUserAccount,
  type ClerkPerson,
  type UserRowStore,
  type Welcome,
} from "@/lib/user-account";
import { FREE_SIGNUP_CREDITS } from "@/lib/constants";

export type Sql = (text: string, params?: unknown[]) => Promise<unknown[]>;

export type StoreUnderTest = {
  store: UserRowStore;
  sql: Sql;
};

type Row = {
  id: string;
  email: string;
  name: string | null;
  profile_image_url: string | null;
  credits: number;
  welcome_email_sent_at: unknown;
};

function meetAtCreation({
  store,
  racers,
}: {
  store: UserRowStore;
  racers: number;
}): UserRowStore {
  let arrived = 0;
  let open: () => void = () => {};
  const everyoneSawNoRow = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    ...store,
    createIfAbsent: async (user) => {
      arrived += 1;
      if (arrived === racers) open();
      await everyoneSawNoRow;
      return store.createIfAbsent(user);
    },
  };
}

export function describeUserAccountContract(
  name: string,
  subject: () => StoreUnderTest,
) {
  describe(`User account contract (${name})`, () => {
    let clerkIds: string[] = [];

    afterEach(async () => {
      await subject().sql(
        "DELETE FROM users WHERE clerk_user_id = ANY($1::text[])",
        [clerkIds],
      );
      clerkIds = [];
    });

    function newPerson(): ClerkPerson {
      const clerkUserId = `user_contract_${randomUUID()}`;
      clerkIds.push(clerkUserId);
      return {
        clerkUserId,
        email: "ada@example.com",
        firstName: "Ada",
        lastName: "Lovelace",
        profileImageUrl: "https://img.example.com/ada.png",
      };
    }

    async function rowsOf(clerkUserId: string): Promise<Row[]> {
      return (await subject().sql(
        "SELECT id, email, name, profile_image_url, credits, welcome_email_sent_at FROM users WHERE clerk_user_id = $1",
        [clerkUserId],
      )) as Row[];
    }

    function accountWith(store: UserRowStore, person: ClerkPerson) {
      const welcomes: Welcome[] = [];
      const account = createUserAccount({
        store,
        lookUpClerkPerson: async () => person,
        sendWelcomeEmail: async (welcome) => {
          welcomes.push(welcome);
        },
      });
      return { account, welcomes };
    }

    it("makes one row, one Free sign-up credit and one welcome email when the webhook and the fallback race", async () => {
      const person = newPerson();
      const { account, welcomes } = accountWith(
        meetAtCreation({ store: subject().store, racers: 2 }),
        person,
      );

      const outcomes = await Promise.all([
        account.ensureUser({ person }),
        account.ensureUser({ clerkUserId: person.clerkUserId }),
      ]);

      expect(outcomes.map((outcome) => outcome.kind).sort()).toEqual([
        "created",
        "existing",
      ]);
      const rows = await rowsOf(person.clerkUserId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        email: "ada@example.com",
        name: "Ada Lovelace",
        profile_image_url: "https://img.example.com/ada.png",
        credits: FREE_SIGNUP_CREDITS,
      });
      expect(rows[0]?.welcome_email_sent_at).not.toBeNull();
      expect(welcomes).toEqual([
        { to: "ada@example.com", firstName: "Ada", lastName: "Lovelace" },
      ]);
    });

    it("finds the row on a later call and sends no second welcome email", async () => {
      const person = newPerson();
      const { account, welcomes } = accountWith(subject().store, person);

      const first = await account.ensureUser({
        clerkUserId: person.clerkUserId,
      });
      const again = await account.ensureUser({ person });

      expect(first.kind).toBe("created");
      expect(again.kind).toBe("existing");
      expect(await rowsOf(person.clerkUserId)).toHaveLength(1);
      expect(welcomes).toHaveLength(1);
    });

    it("lets only one caller claim the welcome email of a row", async () => {
      const person = newPerson();
      const { store } = subject();
      const row = await store.createIfAbsent({
        clerkUserId: person.clerkUserId,
        email: person.email,
        name: null,
        profileImageUrl: null,
        credits: FREE_SIGNUP_CREDITS,
      });
      if (!row) throw new Error("no row was created");

      const claims = await Promise.all([
        store.claimWelcomeEmail(row.id),
        store.claimWelcomeEmail(row.id),
      ]);

      expect(claims.filter((claimed) => claimed)).toEqual([true]);
    });

    it("leaves an existing row as it was when asked to create it again", async () => {
      const person = newPerson();
      const { store } = subject();
      const newUser = {
        clerkUserId: person.clerkUserId,
        email: person.email,
        name: null,
        profileImageUrl: null,
        credits: FREE_SIGNUP_CREDITS,
      };

      expect(await store.createIfAbsent(newUser)).toMatchObject({
        clerk_user_id: person.clerkUserId,
        email: person.email,
        credits: FREE_SIGNUP_CREDITS,
        welcome_email_sent_at: null,
      });
      expect(
        await store.createIfAbsent({
          ...newUser,
          email: "other@example.com",
          credits: 50,
        }),
      ).toBeNull();
      expect(await rowsOf(person.clerkUserId)).toEqual([
        expect.objectContaining({
          email: person.email,
          credits: FREE_SIGNUP_CREDITS,
        }),
      ]);
    });
  });
}
