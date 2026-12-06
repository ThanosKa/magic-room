import { auth, clerkClient } from "@clerk/nextjs/server";
import {
  claimWelcomeEmail,
  createUserIfAbsent,
  getUserByClerkId,
} from "@/lib/supabase";
import { sendWelcomeEmail } from "@/lib/email";
import { keepAliveUntilSettled } from "@/lib/keep-alive";
import { logger } from "@/lib/logger";
import { FREE_SIGNUP_CREDITS } from "@/lib/constants";
import type { ClerkUserData } from "@/lib/webhook-intake";
import type { IUser } from "@/types";

export type ClerkPerson = {
  clerkUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
};

export type NewUser = {
  clerkUserId: string;
  email: string;
  name: string | null;
  profileImageUrl: string | null;
  credits: number;
};

export type UserRowStore = {
  findByClerkId: (clerkUserId: string) => Promise<IUser | null>;
  createIfAbsent: (user: NewUser) => Promise<IUser | null>;
  claimWelcomeEmail: (userId: string) => Promise<boolean>;
};

export type Welcome = {
  to: string;
  firstName: string | null;
  lastName: string | null;
};

export type UserAccountDeps = {
  store: UserRowStore;
  lookUpClerkPerson: (clerkUserId: string) => Promise<ClerkPerson | null>;
  sendWelcomeEmail: (welcome: Welcome) => Promise<void>;
};

export type EnsuredUser =
  | { kind: "existing"; user: IUser }
  | { kind: "created"; user: IUser }
  | { kind: "no-clerk-person" };

export type Who = { clerkUserId: string } | { person: ClerkPerson };

export type Rejection = "signed-out" | "account-missing";

export type SignedIn =
  | { ok: true; user: IUser }
  | { ok: false; response: Response };

type EmailAddress = { id?: string | null; email?: string | null };

export function primaryEmail({
  primaryId,
  addresses,
}: {
  primaryId: string | null | undefined;
  addresses: EmailAddress[];
}): string | null {
  const primary = primaryId
    ? addresses.find((address) => address.id === primaryId)
    : undefined;
  return primary?.email || addresses[0]?.email || null;
}

export function fullName({
  firstName,
  lastName,
}: {
  firstName: string | null | undefined;
  lastName: string | null | undefined;
}): string | null {
  const parts = [firstName, lastName].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

export function webhookPrimaryEmail(data: ClerkUserData): string | null {
  return primaryEmail({
    primaryId: data.primary_email_address_id,
    addresses: (data.email_addresses ?? []).map((address) => ({
      id: address.id,
      email: address.email_address,
    })),
  });
}

export function personFromWebhook(data: ClerkUserData): ClerkPerson | null {
  const email = webhookPrimaryEmail(data);
  if (!email) return null;
  return {
    clerkUserId: data.id,
    email,
    firstName: data.first_name ?? null,
    lastName: data.last_name ?? null,
    profileImageUrl: data.image_url || null,
  };
}

export function createUserAccount({
  store,
  lookUpClerkPerson,
  sendWelcomeEmail: send,
}: UserAccountDeps) {
  async function welcome({
    user,
    person,
  }: {
    user: IUser;
    person: ClerkPerson;
  }): Promise<void> {
    if (!(await store.claimWelcomeEmail(user.id))) return;
    keepAliveUntilSettled(
      send({
        to: person.email,
        firstName: person.firstName,
        lastName: person.lastName,
      }).catch((err: unknown) => {
        logger.error({ err, userId: user.id }, "Failed to send welcome email");
      }),
    );
  }

  async function ensureUser(who: Who): Promise<EnsuredUser> {
    const given = "person" in who ? who.person : null;
    const clerkUserId =
      "person" in who ? who.person.clerkUserId : who.clerkUserId;
    const existing = await store.findByClerkId(clerkUserId);
    if (existing) return { kind: "existing", user: existing };

    const person = given ?? (await lookUpClerkPerson(clerkUserId));
    if (!person) return { kind: "no-clerk-person" };

    const created = await store.createIfAbsent({
      clerkUserId,
      email: person.email,
      name: fullName(person),
      profileImageUrl: person.profileImageUrl,
      credits: FREE_SIGNUP_CREDITS,
    });

    if (created) {
      logger.info(
        {
          clerkUserId,
          userId: created.id,
          from: given ? "webhook" : "fallback",
        },
        "User created",
      );
      await welcome({ user: created, person });
      return { kind: "created", user: created };
    }

    const winner = await store.findByClerkId(clerkUserId);
    if (!winner) {
      throw new Error("The User row was deleted while it was being created");
    }
    return { kind: "existing", user: winner };
  }

  return { ensureUser };
}

async function lookUpClerkPerson(
  clerkUserId: string,
): Promise<ClerkPerson | null> {
  logger.warn(
    { clerkUserId },
    "User missing in Supabase - webhook may have failed, creating from Clerk API",
  );
  try {
    const client = await clerkClient();
    const clerkUser = await client.users.getUser(clerkUserId);
    const email = primaryEmail({
      primaryId: clerkUser.primaryEmailAddressId,
      addresses: clerkUser.emailAddresses.map((address) => ({
        id: address.id,
        email: address.emailAddress,
      })),
    });
    if (!email) {
      logger.error(
        { clerkUserId },
        "No email found for Clerk user - cannot create user",
      );
      return null;
    }
    return {
      clerkUserId,
      email,
      firstName: clerkUser.firstName,
      lastName: clerkUser.lastName,
      profileImageUrl: clerkUser.imageUrl || null,
    };
  } catch (error) {
    logger.error({ err: error, clerkUserId }, "Could not load the Clerk user");
    return null;
  }
}

export const supabaseUserRowStore: UserRowStore = {
  findByClerkId: getUserByClerkId,
  createIfAbsent: createUserIfAbsent,
  claimWelcomeEmail,
};

export const { ensureUser } = createUserAccount({
  store: supabaseUserRowStore,
  lookUpClerkPerson,
  sendWelcomeEmail,
});

const JSON_REJECTIONS: Record<Rejection, { status: number; error: string }> = {
  "signed-out": { status: 401, error: "Unauthorized" },
  "account-missing": { status: 404, error: "User not found" },
};

function jsonRejection(rejection: Rejection): Response {
  const { status, error } = JSON_REJECTIONS[rejection];
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function signedInUser(
  answer: (
    rejection: Rejection,
  ) => Response | Promise<Response> = jsonRejection,
): Promise<SignedIn> {
  const { userId } = await auth();
  if (!userId) return { ok: false, response: await answer("signed-out") };

  const ensured = await ensureUser({ clerkUserId: userId });
  if (ensured.kind === "no-clerk-person") {
    logger.error({ userId }, "User not found");
    return { ok: false, response: await answer("account-missing") };
  }
  return { ok: true, user: ensured.user };
}
