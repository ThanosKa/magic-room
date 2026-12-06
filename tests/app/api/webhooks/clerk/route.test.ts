import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { POST } from "@/app/api/webhooks/clerk/route";
import * as supabaseLib from "@/lib/supabase";
import * as redisLib from "@/lib/redis";
import { sendWelcomeEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { after } from "next/server";
import type { IUser } from "@/types";

const verifyMock = vi.hoisted(() =>
  vi.fn<(payload: string, headers: Record<string, string>) => unknown>(),
);

const { mockSingle } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-key";
  return { mockSingle: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: mockSingle }) }) }),
  }),
}));

vi.mock("svix", () => {
  class WebhookMock {
    constructor() {}

    verify(payload: string, headers: Record<string, string>) {
      return verifyMock(payload, headers);
    }
  }

  return { Webhook: WebhookMock };
});

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}));

vi.mock("next/server", () => ({
  after: vi.fn(),
}));

vi.mock("@/lib/email", () => ({
  sendWelcomeEmail: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/lib/supabase", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/supabase")>("@/lib/supabase");
  return {
    ...actual,
    createUserIfAbsent: vi.fn(),
    claimWelcomeEmail: vi.fn(),
    getUserByClerkId: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn(),
  };
});

vi.mock("@/lib/redis", async () => {
  const actual = await vi.importActual("@/lib/redis");
  return {
    ...actual,
    markWebhookProcessed: vi.fn(),
  };
});

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

const TEST_CLERK_USER_ID = "user_test_123";
const TEST_EMAIL = "test@example.com";
const TEST_USER: IUser = {
  id: "db_user_123",
  clerk_user_id: TEST_CLERK_USER_ID,
  email: TEST_EMAIL,
  credits: 1,
  name: "Test User",
  profile_image_url: "https://example.com/avatar.jpg",
  welcome_email_sent_at: null,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
};

function createRequest(body: string): Request {
  return new Request("http://localhost:3000/api/webhooks/clerk", {
    method: "POST",
    body,
  });
}

async function mockSvixHeaders(values: Record<string, string>) {
  const { headers } = await import("next/headers");
  vi.mocked(headers).mockResolvedValue(new Headers(values));
}

function givenTheRowIsCreatedByThisCall() {
  let row: IUser | null = null;
  vi.mocked(supabaseLib.getUserByClerkId).mockImplementation(async () => row);
  vi.mocked(supabaseLib.createUserIfAbsent).mockImplementation(async () => {
    if (row) return null;
    row = TEST_USER;
    return row;
  });
  vi.mocked(supabaseLib.claimWelcomeEmail).mockResolvedValue(true);
}

describe("Clerk Webhook Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyMock.mockReset();
  });

  describe("POST /api/webhooks/clerk", () => {
    describe("user.created event", () => {
      it("should create new user with metadata", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
            first_name: "Test",
            last_name: "User",
            image_url: "https://example.com/avatar.jpg",
          },
        };

        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        givenTheRowIsCreatedByThisCall();

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(await response.text()).toBe("User created successfully");
        expect(supabaseLib.createUserIfAbsent).toHaveBeenCalledWith({
          clerkUserId: TEST_CLERK_USER_ID,
          email: TEST_EMAIL,
          name: "Test User",
          profileImageUrl: "https://example.com/avatar.jpg",
          credits: 1,
        });
        expect(sendWelcomeEmail).toHaveBeenCalledWith({
          to: TEST_EMAIL,
          firstName: "Test",
          lastName: "User",
        });
      });

      it("creates the User with the address Clerk marks as primary, not the first one", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            primary_email_address_id: "idn_primary",
            email_addresses: [
              { id: "idn_other", email_address: "old@example.com" },
              { id: "idn_primary", email_address: TEST_EMAIL },
            ],
          },
        };
        await mockSvixHeaders({
          "svix-id": "msg_primary",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        givenTheRowIsCreatedByThisCall();

        await POST(createRequest(JSON.stringify(eventPayload)));

        expect(supabaseLib.createUserIfAbsent).toHaveBeenCalledWith(
          expect.objectContaining({ email: TEST_EMAIL }),
        );
        expect(sendWelcomeEmail).toHaveBeenCalledWith(
          expect.objectContaining({ to: TEST_EMAIL }),
        );
      });

      it("sends no welcome email when the fallback created the row first", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        await mockSvixHeaders({
          "svix-id": "msg_lost_race",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        vi.mocked(supabaseLib.getUserByClerkId)
          .mockResolvedValueOnce(null)
          .mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.createUserIfAbsent).mockResolvedValue(null);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(200);
        expect(await response.text()).toBe("User already exists");
        expect(supabaseLib.claimWelcomeEmail).not.toHaveBeenCalled();
        expect(sendWelcomeEmail).not.toHaveBeenCalled();
      });

      it("answers Clerk without waiting for the welcome email, and logs one that fails", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        await mockSvixHeaders({
          "svix-id": "msg_welcome",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        givenTheRowIsCreatedByThisCall();
        let failWelcome: (error: Error) => void = () => {};
        vi.mocked(sendWelcomeEmail).mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              failWelcome = reject;
            }),
        );

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(200);
        failWelcome(new Error("Resend unreachable"));
        await vi.mocked(after).mock.calls[0]?.[0];
        expect(logger.error).toHaveBeenCalledWith(
          expect.objectContaining({ err: expect.any(Error) }),
          "Failed to send welcome email",
        );
      });

      it("never writes the user's email address to the logs", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        await mockSvixHeaders({
          "svix-id": "msg_privacy",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        givenTheRowIsCreatedByThisCall();

        await POST(createRequest(JSON.stringify(eventPayload)));
        await POST(createRequest(JSON.stringify(eventPayload)));

        const logged = JSON.stringify([
          vi.mocked(logger.info).mock.calls,
          vi.mocked(logger.warn).mock.calls,
          vi.mocked(logger.error).mock.calls,
        ]);
        expect(logged).toContain(TEST_CLERK_USER_ID);
        expect(logged).not.toContain(TEST_EMAIL);
      });

      it("should skip creation if user already exists", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(supabaseLib.createUserIfAbsent).not.toHaveBeenCalled();
        expect(sendWelcomeEmail).not.toHaveBeenCalled();
      });

      it("answers a second delivery of the same svix id with 200 and creates the User once", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        await mockSvixHeaders({
          "svix-id": "msg_twice",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        givenTheRowIsCreatedByThisCall();

        const first = await POST(createRequest(JSON.stringify(eventPayload)));
        const second = await POST(createRequest(JSON.stringify(eventPayload)));

        expect(first.status).toBe(200);
        expect(await first.text()).toBe("User created successfully");
        expect(second.status).toBe(200);
        expect(await second.text()).toBe("User already exists");
        expect(supabaseLib.createUserIfAbsent).toHaveBeenCalledTimes(1);
        expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);
      });

      it("should return 400 if no email found", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [],
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(400);
        expect(await response.text()).toBe("No email found");
      });

      it("should handle creation error", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(null);
        vi.mocked(supabaseLib.createUserIfAbsent).mockRejectedValue(
          new Error("connection refused"),
        );

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error creating user");
      });
    });

    describe("user.updated event", () => {
      it("should update user email only", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const newEmail = "newemail@example.com";
        const eventPayload = {
          type: "user.updated",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: newEmail }],
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.updateUser).mockResolvedValue({
          ...TEST_USER,
          email: newEmail,
        });

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(supabaseLib.updateUser).toHaveBeenCalledWith({
          clerkUserId: TEST_CLERK_USER_ID,
          updates: expect.objectContaining({ email: newEmail }),
        });
      });

      it("should update user name and profile image", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.updated",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
            first_name: "Updated",
            last_name: "Name",
            image_url: "https://example.com/newavatar.jpg",
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.updateUser).mockResolvedValue({
          ...TEST_USER,
          name: "Updated Name",
          profile_image_url: "https://example.com/newavatar.jpg",
        });

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(supabaseLib.updateUser).toHaveBeenCalledWith({
          clerkUserId: TEST_CLERK_USER_ID,
          updates: expect.objectContaining({
            name: "Updated Name",
            profileImageUrl: "https://example.com/newavatar.jpg",
          }),
        });
      });

      it("should return 404 if user not found", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.updated",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(null);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(404);
        expect(await response.text()).toBe("User not found");
      });

      it("should handle update error", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.updated",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
            first_name: "Updated",
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.updateUser).mockResolvedValue(null);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error updating user");
      });
    });

    describe("user.deleted event", () => {
      it("should delete user successfully", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.deleted",
          data: {
            id: TEST_CLERK_USER_ID,
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.deleteUser).mockResolvedValue(true);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(supabaseLib.deleteUser).toHaveBeenCalledWith(TEST_CLERK_USER_ID);
      });

      it("should return 200 if user not found (idempotent deletion)", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.deleted",
          data: {
            id: TEST_CLERK_USER_ID,
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(null);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
        expect(await response.text()).toBe("User already deleted");
      });

      it("should handle deletion error", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "user.deleted",
          data: {
            id: TEST_CLERK_USER_ID,
          },
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        vi.mocked(supabaseLib.deleteUser).mockResolvedValue(false);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error deleting user");
      });
    });

    describe("user.deleted event during a database outage", () => {
      const eventPayload = {
        type: "user.deleted",
        data: { id: TEST_CLERK_USER_ID },
      };

      async function stubSupabaseLookup(result: {
        data: unknown;
        error: { code: string; message: string } | null;
      }) {
        const actual =
          await vi.importActual<typeof import("@/lib/supabase")>(
            "@/lib/supabase",
          );
        vi.mocked(supabaseLib.getUserByClerkId).mockImplementation(
          actual.getUserByClerkId,
        );
        mockSingle.mockResolvedValue(result);
      }

      beforeEach(async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
      });

      afterEach(() => {
        vi.mocked(supabaseLib.getUserByClerkId).mockReset();
        mockSingle.mockReset();
      });

      it("answers 500 and deletes nothing when the lookup hits a database error", async () => {
        await stubSupabaseLookup({
          data: null,
          error: { code: "08006", message: "connection failure" },
        });

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error deleting user");
        expect(supabaseLib.deleteUser).not.toHaveBeenCalled();
        expect(redisLib.markWebhookProcessed).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith(
          expect.objectContaining({ clerkUserId: TEST_CLERK_USER_ID }),
          "Error deleting user in Supabase",
        );
      });

      it("deletes the row when Clerk redelivers after the database is back", async () => {
        await stubSupabaseLookup({ data: TEST_USER, error: null });
        vi.mocked(supabaseLib.deleteUser).mockResolvedValue(true);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(200);
        expect(await response.text()).toBe("User deleted successfully");
        expect(supabaseLib.deleteUser).toHaveBeenCalledTimes(1);
        expect(supabaseLib.deleteUser).toHaveBeenCalledWith(TEST_CLERK_USER_ID);
      });

      it("still answers 200 when there is no such user (PGRST116)", async () => {
        await stubSupabaseLookup({
          data: null,
          error: { code: "PGRST116", message: "no rows" },
        });

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(200);
        expect(await response.text()).toBe("User already deleted");
        expect(supabaseLib.deleteUser).not.toHaveBeenCalled();
      });
    });

    describe("user.created and user.updated events during a database outage", () => {
      afterEach(() => {
        vi.mocked(supabaseLib.getUserByClerkId).mockReset();
        mockSingle.mockReset();
      });

      async function failTheLookup() {
        const actual =
          await vi.importActual<typeof import("@/lib/supabase")>(
            "@/lib/supabase",
          );
        vi.mocked(supabaseLib.getUserByClerkId).mockImplementation(
          actual.getUserByClerkId,
        );
        mockSingle.mockResolvedValue({
          data: null,
          error: { code: "08006", message: "connection failure" },
        });
        await mockSvixHeaders({
          "svix-id": "msg_outage",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
      }

      it("user.created answers 500, tries no creation and sends no welcome email", async () => {
        const eventPayload = {
          type: "user.created",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        verifyMock.mockReturnValue(eventPayload);
        await failTheLookup();

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error creating user");
        expect(supabaseLib.createUserIfAbsent).not.toHaveBeenCalled();
        expect(sendWelcomeEmail).not.toHaveBeenCalled();
        expect(redisLib.markWebhookProcessed).not.toHaveBeenCalled();
      });

      it("user.updated answers 500 and updates nothing", async () => {
        const eventPayload = {
          type: "user.updated",
          data: {
            id: TEST_CLERK_USER_ID,
            email_addresses: [{ email_address: TEST_EMAIL }],
          },
        };
        verifyMock.mockReturnValue(eventPayload);
        await failTheLookup();

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );

        expect(response.status).toBe(500);
        expect(await response.text()).toBe("Error updating user");
        expect(supabaseLib.updateUser).not.toHaveBeenCalled();
        expect(redisLib.markWebhookProcessed).not.toHaveBeenCalled();
      });
    });

    describe("unknown event types", () => {
      it("should return 200 for unknown event type", async () => {
        await mockSvixHeaders({
          "svix-id": "msg_test",
          "svix-timestamp": "1234567890",
          "svix-signature": "v1,test",
        });

        const eventPayload = {
          type: "email.verification_requested",
          data: {},
        };

        verifyMock.mockReturnValue(eventPayload);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

        const response = await POST(
          createRequest(JSON.stringify(eventPayload)),
        );
        expect(response.status).toBe(200);
      });
    });
  });
});
