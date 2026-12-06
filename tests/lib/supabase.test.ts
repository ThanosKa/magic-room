import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deductCreditsWithUsage,
  ensureUserExists,
  getUserByClerkId,
  getUserById,
  grantPurchaseCredits,
  refundDesign,
} from "@/lib/supabase";
import { logger } from "@/lib/logger";

const { mockRpc, mockSingle, mockEq, mockSelect, mockFrom, mockInsert } =
  vi.hoisted(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://test.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-key";
    const mockSingle = vi.fn();
    const mockEq = vi.fn(() => ({ single: mockSingle }));
    const mockSelect = vi.fn(() => ({ eq: mockEq }));
    const mockInsert = vi.fn(() => ({
      select: () => ({ single: mockSingle }),
    }));
    const mockFrom = vi.fn(() => ({ select: mockSelect, insert: mockInsert }));
    return {
      mockRpc: vi.fn(),
      mockSingle,
      mockEq,
      mockSelect,
      mockFrom,
      mockInsert,
    };
  });

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: mockRpc, from: mockFrom }),
}));

const { mockGetClerkUser } = vi.hoisted(() => ({ mockGetClerkUser: vi.fn() }));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({ users: { getUser: mockGetClerkUser } }),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const USER_ID = "33333333-3333-3333-3333-333333333333";
const CHARGE = { userId: USER_ID, amount: 2, designId: "gen_1_abc" };
const PURCHASE = {
  userId: USER_ID,
  paymentId: "pi_123",
  credits: 30,
  metadata: { packageId: "starter", packageName: "Starter" },
};

describe("Balance writes", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    vi.mocked(logger.error).mockClear();
  });

  describe("deductCreditsWithUsage", () => {
    it("asks the database to make the Charge for the Design", async () => {
      mockRpc.mockResolvedValue({ data: true, error: null });

      expect(await deductCreditsWithUsage(CHARGE)).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith("charge_design", {
        p_user_id: USER_ID,
        p_amount: 2,
        p_design_id: "gen_1_abc",
      });
    });

    it("reports false when the Balance is too low", async () => {
      mockRpc.mockResolvedValue({ data: false, error: null });

      expect(await deductCreditsWithUsage(CHARGE)).toBe(false);
    });

    it("reports false and logs the error when the database call fails", async () => {
      const error = {
        message:
          'insert or update on table "transactions" violates a constraint',
      };
      mockRpc.mockResolvedValue({ data: null, error });

      expect(await deductCreditsWithUsage(CHARGE)).toBe(false);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: error, userId: USER_ID, amount: 2 }),
        expect.any(String),
      );
    });
  });

  describe("refundDesign", () => {
    it("asks the database to Refund the Charge for the Design", async () => {
      mockRpc.mockResolvedValue({ data: true, error: null });

      expect(await refundDesign(CHARGE)).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith("refund_design", {
        p_user_id: USER_ID,
        p_amount: 2,
        p_design_id: "gen_1_abc",
      });
    });

    it("reports false and logs the refusal when the database refuses the Refund", async () => {
      mockRpc.mockResolvedValue({ data: false, error: null });

      expect(await refundDesign(CHARGE)).toBe(false);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          amount: 2,
          generationId: "gen_1_abc",
        }),
        "Refund refused: no matching Charge, or already refunded",
      );
    });

    it("reports false and logs the error when the database call fails", async () => {
      const error = { message: "down" };
      mockRpc.mockResolvedValue({ data: null, error });

      expect(await refundDesign(CHARGE)).toBe(false);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: error, userId: USER_ID, amount: 2 }),
        expect.any(String),
      );
    });
  });

  describe("grantPurchaseCredits", () => {
    it("asks the database for the Purchase grant and reports it granted", async () => {
      mockRpc.mockResolvedValue({ data: true, error: null });

      expect(await grantPurchaseCredits(PURCHASE)).toBe("granted");
      expect(mockRpc).toHaveBeenCalledWith("grant_purchase_credits", {
        p_user_id: USER_ID,
        p_stripe_payment_id: "pi_123",
        p_credits: 30,
        p_metadata: { packageId: "starter", packageName: "Starter" },
      });
    });

    it("reports already-granted when the payment already has its Purchase grant", async () => {
      mockRpc.mockResolvedValue({ data: false, error: null });

      expect(await grantPurchaseCredits(PURCHASE)).toBe("already-granted");
    });

    it("reports failed and logs the error when the database call fails", async () => {
      const error = { message: "down" };
      mockRpc.mockResolvedValue({ data: null, error });

      expect(await grantPurchaseCredits(PURCHASE)).toBe("failed");
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: error, userId: USER_ID, credits: 30 }),
        expect.any(String),
      );
    });
  });
});

describe("getUserByClerkId", () => {
  beforeEach(() => {
    mockSingle.mockReset();
  });

  it("returns the row when the user is found", async () => {
    const row = { id: USER_ID, clerk_user_id: "user_abc", credits: 1 };
    mockSingle.mockResolvedValue({ data: row, error: null });

    expect(await getUserByClerkId("user_abc")).toEqual(row);
    expect(mockFrom).toHaveBeenCalledWith("users");
    expect(mockSelect).toHaveBeenCalledWith("*");
    expect(mockEq).toHaveBeenCalledWith("clerk_user_id", "user_abc");
  });

  it("returns null when no row matches (PGRST116)", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: "PGRST116", message: "no rows" },
    });

    expect(await getUserByClerkId("user_abc")).toBeNull();
  });

  it("throws on any other database error", async () => {
    const dbError = { code: "08006", message: "connection failure" };
    mockSingle.mockResolvedValue({ data: null, error: dbError });

    await expect(getUserByClerkId("user_abc")).rejects.toBe(dbError);
  });
});

describe("getUserById", () => {
  beforeEach(() => {
    mockSingle.mockReset();
  });

  it("returns the row when the user is found", async () => {
    const row = { id: USER_ID, clerk_user_id: "user_abc", credits: 1 };
    mockSingle.mockResolvedValue({ data: row, error: null });

    expect(await getUserById(USER_ID)).toEqual(row);
    expect(mockEq).toHaveBeenCalledWith("id", USER_ID);
  });

  it("returns null when no row matches (PGRST116)", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: "PGRST116", message: "no rows" },
    });

    expect(await getUserById(USER_ID)).toBeNull();
  });

  it("throws on any other database error", async () => {
    const dbError = { code: "08006", message: "connection failure" };
    mockSingle.mockResolvedValue({ data: null, error: dbError });

    await expect(getUserById(USER_ID)).rejects.toBe(dbError);
  });
});

describe("ensureUserExists", () => {
  beforeEach(() => {
    mockSingle.mockReset();
    mockInsert.mockClear();
    mockGetClerkUser.mockReset();
  });

  it("returns the row when the user exists", async () => {
    const row = { id: USER_ID, clerk_user_id: "user_abc", credits: 1 };
    mockSingle.mockResolvedValue({ data: row, error: null });

    expect(await ensureUserExists("user_abc")).toEqual(row);
    expect(mockGetClerkUser).not.toHaveBeenCalled();
  });

  it("throws on a database failure, without calling Clerk or creating a user", async () => {
    const dbError = { code: "08006", message: "connection failure" };
    mockSingle.mockResolvedValue({ data: null, error: dbError });

    await expect(ensureUserExists("user_abc")).rejects.toBe(dbError);
    expect(mockGetClerkUser).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("creates the user from Clerk when the row is missing", async () => {
    const created = { id: USER_ID, clerk_user_id: "user_abc", credits: 1 };
    mockSingle
      .mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST116", message: "no rows" },
      })
      .mockResolvedValueOnce({ data: created, error: null });
    mockGetClerkUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "a@example.com" },
      emailAddresses: [],
    });

    expect(await ensureUserExists("user_abc")).toEqual(created);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("returns null when the Clerk API fails in the fallback, as today", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { code: "PGRST116", message: "no rows" },
    });
    mockGetClerkUser.mockRejectedValue(new Error("clerk down"));

    expect(await ensureUserExists("user_abc")).toBeNull();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("throws when the database fails on the lookup after a lost creation race", async () => {
    const dbError = { code: "08006", message: "connection failure" };
    mockSingle
      .mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST116", message: "no rows" },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "23505", message: "duplicate key" },
      })
      .mockResolvedValueOnce({ data: null, error: dbError });
    mockGetClerkUser.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "a@example.com" },
      emailAddresses: [],
    });

    await expect(ensureUserExists("user_abc")).rejects.toBe(dbError);
  });
});
