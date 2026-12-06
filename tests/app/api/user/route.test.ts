// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from "vitest";
import { GET } from "@/app/api/user/route";
import { TEST_USER } from "@/lib/test-utils";

const { mockSingle, mockRpc } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-key";
  return { mockSingle: vi.fn(), mockRpc: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: mockSingle }) }) }),
    rpc: mockRpc,
  }),
}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(),
  clerkClient: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/email", () => ({
  sendWelcomeEmail: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const { auth, clerkClient } = await import("@clerk/nextjs/server");
const { sendWelcomeEmail } = await import("@/lib/email");
type AuthResult = Awaited<ReturnType<typeof auth>>;
type ClerkClient = Awaited<ReturnType<typeof clerkClient>>;

describe("User route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSingle.mockReset();
    mockRpc.mockReset();
    vi.mocked(auth).mockResolvedValue({
      userId: TEST_USER.clerk_user_id,
    } as AuthResult);
  });

  it("answers with the user when the row exists", async () => {
    mockSingle.mockResolvedValue({ data: TEST_USER, error: null });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ user: { id: TEST_USER.id } });
  });

  it("creates a missing User from Clerk with the primary address, the name and the image, and welcomes them once", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: "PGRST116", message: "no rows" },
    });
    vi.mocked(clerkClient).mockResolvedValue({
      users: {
        getUser: vi.fn().mockResolvedValue({
          primaryEmailAddressId: "idn_2",
          emailAddresses: [
            { id: "idn_1", emailAddress: "old@example.com" },
            { id: "idn_2", emailAddress: "new@example.com" },
          ],
          firstName: "Ada",
          lastName: "Lovelace",
          imageUrl: "https://img.example.com/ada.png",
        }),
      },
    } as unknown as ClerkClient);
    mockRpc.mockImplementation(async (fn: string) =>
      fn === "create_user_if_absent"
        ? { data: [TEST_USER], error: null }
        : { data: true, error: null },
    );

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ user: { id: TEST_USER.id } });
    expect(mockRpc).toHaveBeenCalledWith("create_user_if_absent", {
      p_clerk_user_id: TEST_USER.clerk_user_id,
      p_email: "new@example.com",
      p_name: "Ada Lovelace",
      p_profile_image_url: "https://img.example.com/ada.png",
      p_credits: 1,
    });
    expect(mockRpc).toHaveBeenCalledWith("claim_welcome_email", {
      p_user_id: TEST_USER.id,
    });
    expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(sendWelcomeEmail).toHaveBeenCalledWith({
      to: "new@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  it("answers 500 when the database fails", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: "08006", message: "connection failure" },
    });

    const response = await GET();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});
