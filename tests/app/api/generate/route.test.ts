// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "@/app/api/generate/route";
import * as supabaseLib from "@/lib/supabase";
import * as redisLib from "@/lib/redis";
import * as openrouterLib from "@/lib/openrouter";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { after } from "next/server";
import type { Charge, CreditStore } from "@/lib/credit-ledger";

type AuthResult = Awaited<ReturnType<typeof auth>>;

const creditStore = vi.hoisted(() => ({
  charge: vi.fn<CreditStore["charge"]>(),
  refund: vi.fn<CreditStore["refund"]>(),
  grantPurchase: vi.fn<CreditStore["grantPurchase"]>(),
}));

vi.mock("@/lib/credit-ledger", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/credit-ledger")>();
  return { ...actual, ...actual.createCreditLedger(creditStore) };
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(),
  clerkClient: vi.fn(),
}));

vi.mock("next/server", () => ({
  after: vi.fn(),
}));

vi.mock("@/lib/supabase", async () => {
  const actual = await vi.importActual("@/lib/supabase");
  return {
    ...actual,
    getUserByClerkId: vi.fn(),
  };
});

vi.mock("@/lib/redis", async () => {
  const actual = await vi.importActual("@/lib/redis");
  return {
    ...actual,
    checkRateLimit: vi.fn(),
  };
});

vi.mock("@/lib/openrouter", async () => {
  const actual = await vi.importActual("@/lib/openrouter");
  return {
    ...actual,
    generateDesign: vi.fn(),
    buildDesignPrompt: vi.fn(),
  };
});

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

const TEST_USER = {
  id: "user_test_123",
  clerk_user_id: "clerk_user_123",
  email: "test@example.com",
  credits: 10,
  name: null,
  profile_image_url: null,
  welcome_email_sent_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const TEST_BASE64_IMAGE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function chargeOf(amount: number): Charge {
  return {
    userId: TEST_USER.id,
    amount,
    designId: expect.stringMatching(/^gen_/),
  };
}

function theCharge(): Charge {
  const [charge] = creditStore.charge.mock.calls[0] ?? [];
  if (!charge) throw new Error("No Charge was made");
  return charge;
}

describe("Generate Route - Quality Feature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({
      userId: TEST_USER.clerk_user_id,
    } as AuthResult);
    vi.mocked(redisLib.checkRateLimit).mockResolvedValue({
      success: true,
      remaining: 99,
      resetAt: Date.now() + 3600000,
    });
    creditStore.charge.mockResolvedValue(true);
    creditStore.refund.mockResolvedValue(true);
  });

  describe("Standard Quality (1 credit)", () => {
    it("Charges 1 Credit for a standard-quality Design", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "standard",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(200);
      expect(data).toMatchObject({ success: true });
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(1));
    });

    it("should use gemini-3.1-flash-image model for standard quality", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "standard",
        }),
      });

      await POST(request);

      expect(openrouterLib.generateDesign).toHaveBeenCalledWith({
        base64Image: TEST_BASE64_IMAGE,
        prompt: "test prompt",
        quality: "standard",
        signal: expect.any(AbortSignal),
      });
    });

    it("Charges 1 Credit when no quality is given", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(200);
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(1));
    });
  });

  describe("Premium Quality (2 credits)", () => {
    it("Charges 2 Credits for a premium-quality Design", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "premium",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(200);
      expect(data).toMatchObject({ success: true });
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(2));
    });

    it("should use gemini-3-pro-image model for premium quality", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "premium",
        }),
      });

      await POST(request);

      expect(openrouterLib.generateDesign).toHaveBeenCalledWith({
        base64Image: TEST_BASE64_IMAGE,
        prompt: "test prompt",
        quality: "premium",
        signal: expect.any(AbortSignal),
      });
    });

    it("refuses a premium Design without a Charge when the Balance is 1", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue({
        ...TEST_USER,
        credits: 1,
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "premium",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(402);
      expect(data).toMatchObject({ error: "Insufficient credits" });
      expect(creditStore.charge).not.toHaveBeenCalled();
    });
  });

  describe("Credit Refunds", () => {
    it.each([
      ["standard", 1],
      ["premium", 2],
    ])("Refunds the Charge when a %s Design fails", async (quality, cost) => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: false,
        images: [],
        error: "Generation failed",
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality,
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: "Generation failed",
        success: false,
        code: "failed-refunded",
      });
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(cost));
      expect(creditStore.refund).toHaveBeenCalledOnce();
      expect(creditStore.refund).toHaveBeenCalledWith(theCharge());
    });

    it("Refunds the Charge and says so when the AI call throws", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockRejectedValue(
        new Error("OpenRouter API error: 502"),
      );

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "premium",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: "Failed to generate images",
        success: false,
        code: "failed-refunded",
      });
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(2));
      expect(creditStore.refund).toHaveBeenCalledOnce();
      expect(creditStore.refund).toHaveBeenCalledWith(theCharge());
    });

    it.each([
      [
        "the AI reports a failure",
        () =>
          vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
            success: false,
            images: [],
            error: "Generation failed",
          }),
      ],
      [
        "the AI call throws",
        () =>
          vi
            .mocked(openrouterLib.generateDesign)
            .mockRejectedValue(new Error("OpenRouter API error: 502")),
      ],
    ])(
      "does not claim a Refund that failed when %s",
      async (_name, failGeneration) => {
        vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
        creditStore.refund.mockResolvedValue(false);
        vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue(
          "test prompt",
        );
        failGeneration();

        const request = new Request("http://localhost:3000/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64Image: TEST_BASE64_IMAGE,
            roomType: "living-room",
            theme: "modern",
          }),
        });

        const response = await POST(request);

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({
          error: "Internal server error",
          code: "failed",
        });
        expect(creditStore.refund).toHaveBeenCalledOnce();
        expect(creditStore.refund).toHaveBeenCalledWith(theCharge());
      },
    );

    it("answers not charged, and starts no Design, when the Charge is not written", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      creditStore.charge.mockResolvedValue(false);

      const response = await POST(
        new Request("http://localhost:3000/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64Image: TEST_BASE64_IMAGE,
            roomType: "living-room",
            theme: "modern",
          }),
        }),
      );

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: "Failed to deduct credits",
        code: "failed",
      });
      expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
      expect(creditStore.refund).not.toHaveBeenCalled();
    });

    it("does not Refund or claim a Refund when it fails before the Charge", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(redisLib.checkRateLimit).mockRejectedValue(
        new Error("Redis down"),
      );

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
        }),
      });

      const response = await POST(request);

      expect(response.status).toBe(500);
      expect(await response.json()).not.toHaveProperty("success");
      expect(creditStore.charge).not.toHaveBeenCalled();
      expect(creditStore.refund).not.toHaveBeenCalled();
    });
  });

  describe("Validation", () => {
    it("answers account missing when no User row can be found or made", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(null);
      vi.mocked(clerkClient).mockRejectedValue(new Error("Not Found"));

      const response = await POST(
        new Request("http://localhost:3000/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64Image: TEST_BASE64_IMAGE,
            roomType: "living-room",
            theme: "modern",
          }),
        }),
      );

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: "User not found",
        code: "account-missing",
      });
      expect(creditStore.charge).not.toHaveBeenCalled();
    });

    it("should reject invalid quality value", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "deluxe",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(400);
      expect(data).toMatchObject({ error: "Invalid input" });
    });

    it("should reject when user has 0 credits", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue({
        ...TEST_USER,
        credits: 0,
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "standard",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(402);
      expect(data).toMatchObject({ error: "Insufficient credits" });
    });

    it("should reject unauthorized requests", async () => {
      vi.mocked(auth).mockResolvedValue({ userId: null } as AuthResult);

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "standard",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(401);
      expect(data).toMatchObject({ error: "Unauthorized" });
    });
  });

  describe("Rate Limiting", () => {
    it("refuses without a Charge when the rate limit is exceeded", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(redisLib.checkRateLimit).mockResolvedValue({
        success: false,
        remaining: 0,
        resetAt: Date.now() + 3600000,
      });

      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "standard",
        }),
      });

      const response = await POST(request);
      const data: unknown = await response.json();

      expect(response.status).toBe(429);
      expect(data).toMatchObject({ error: "Rate limit exceeded" });
      expect(creditStore.charge).not.toHaveBeenCalled();
    });
  });

  describe("Ultra Quality (3 credits)", () => {
    const ultraRequest = () =>
      new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "ultra",
        }),
      });

    it("Charges 3 Credits and asks for an ultra Design", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
        success: true,
        images: ["data:image/png;base64,result"],
      });

      const response = await POST(ultraRequest());

      expect(response.status).toBe(200);
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(3));
      expect(openrouterLib.generateDesign).toHaveBeenCalledWith({
        base64Image: TEST_BASE64_IMAGE,
        prompt: "test prompt",
        quality: "ultra",
        signal: expect.any(AbortSignal),
      });
    });

    it("refuses an ultra Design without a Charge when the Balance is 2", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue({
        ...TEST_USER,
        credits: 2,
      });

      const response = await POST(ultraRequest());

      expect(response.status).toBe(402);
      expect(creditStore.charge).not.toHaveBeenCalled();
    });
  });

  describe("Browser disconnects mid-generation", () => {
    it("stops the AI call, Refunds the Charge and keeps the request alive until the Refund is written", async () => {
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(TEST_USER);
      vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
      vi.mocked(openrouterLib.generateDesign).mockImplementation(
        ({ signal }) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener("abort", () =>
              reject(
                signal.reason instanceof Error
                  ? signal.reason
                  : new Error("aborted"),
              ),
            );
          }),
      );

      const browser = new AbortController();
      const request = new Request("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image: TEST_BASE64_IMAGE,
          roomType: "living-room",
          theme: "modern",
          quality: "premium",
        }),
        signal: browser.signal,
      });

      void POST(request);
      await vi.waitFor(() =>
        expect(openrouterLib.generateDesign).toHaveBeenCalled(),
      );
      expect(creditStore.charge).toHaveBeenCalledWith(chargeOf(2));
      expect(creditStore.refund).not.toHaveBeenCalled();

      browser.abort();
      const keptAlive = vi.mocked(after).mock.calls[0]?.[0];
      expect(keptAlive).toBeInstanceOf(Promise);
      await keptAlive;

      expect(creditStore.refund).toHaveBeenCalledOnce();
      expect(creditStore.refund).toHaveBeenCalledWith(theCharge());
    });
  });
});
