import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";
import * as supabaseLib from "@/lib/supabase";
import * as stripeLib from "@/lib/stripe";
import * as redisLib from "@/lib/redis";
import { sendPurchaseEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { after } from "next/server";
import {
  createMockCheckoutSession,
  TEST_USER,
  TEST_PACKAGES,
} from "@/lib/test-utils";
import type Stripe from "stripe";
import type { CreditStore } from "@/lib/credit-ledger";

const creditStore = vi.hoisted(() => ({
  charge: vi.fn<CreditStore["charge"]>(),
  refund: vi.fn<CreditStore["refund"]>(),
  grantPurchase: vi.fn<CreditStore["grantPurchase"]>(),
}));

vi.mock("@/lib/credit-ledger", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/credit-ledger")>();
  return { ...actual, ...actual.createCreditLedger(creditStore) };
});

vi.mock("@/lib/supabase", async () => {
  const actual = await vi.importActual("@/lib/supabase");
  return {
    ...actual,
    getUserById: vi.fn(),
    getUserByClerkId: vi.fn(),
  };
});
vi.mock("@/lib/stripe", async () => {
  const actual = await vi.importActual("@/lib/stripe");
  return {
    ...actual,
    parseWebhookEvent: vi.fn(),
  };
});
vi.mock("@/lib/redis", async () => {
  const actual = await vi.importActual("@/lib/redis");
  return {
    ...actual,
    isWebhookProcessed: vi.fn(),
    markWebhookProcessed: vi.fn(),
  };
});
vi.mock("next/server", () => ({
  after: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(),
  clerkClient: vi.fn(() => Promise.reject(new Error("Not Found"))),
}));
vi.mock("@/lib/email", () => ({
  sendPurchaseEmail: vi.fn(() => Promise.resolve()),
  sendWelcomeEmail: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

describe("Stripe Webhook Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/webhooks/stripe", () => {
    it("should handle checkout.session.completed event with paid status", async () => {
      const session = createMockCheckoutSession({
        payment_status: "paid",
        payment_intent: "pi_paid_test",
        client_reference_id: TEST_USER.id,
        metadata: {
          userId: TEST_USER.id,
          packageId: "starter",
        },
      });

      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
      vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
      vi.mocked(supabaseLib.getUserById).mockResolvedValue(TEST_USER);
      creditStore.grantPurchase.mockResolvedValue("granted");

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(200);
      expect(creditStore.grantPurchase).toHaveBeenCalledWith({
        userId: TEST_USER.id,
        paymentId: "pi_paid_test",
        credits: TEST_PACKAGES.starter.credits,
        metadata: {
          packageId: "starter",
          packageName: TEST_PACKAGES.starter.name,
        },
      });
      expect(sendPurchaseEmail).toHaveBeenCalledTimes(1);
      expect(redisLib.markWebhookProcessed).toHaveBeenCalledTimes(1);
      expect(redisLib.markWebhookProcessed).toHaveBeenCalledWith({
        webhookType: "stripe",
        eventId: "evt_test",
      });
    });

    it("answers Stripe without waiting for the receipt, and logs a receipt that fails", async () => {
      const session = createMockCheckoutSession({
        payment_status: "paid",
        payment_intent: "pi_receipt_test",
        metadata: { userId: TEST_USER.id, packageId: "starter" },
      });
      const event = {
        id: "evt_receipt",
        object: "event",
        data: { object: session },
        type: "checkout.session.completed",
      } as Stripe.Event;
      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
      vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
      vi.mocked(supabaseLib.getUserById).mockResolvedValue(TEST_USER);
      creditStore.grantPurchase.mockResolvedValue("granted");
      let failReceipt: (error: Error) => void = () => {};
      vi.mocked(sendPurchaseEmail).mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            failReceipt = reject;
          }),
      );

      const response = await POST(
        new Request("http://localhost:3000/api/webhooks/stripe", {
          method: "POST",
          headers: { "stripe-signature": "test_signature" },
          body: JSON.stringify(event),
        }),
      );

      expect(response.status).toBe(200);
      failReceipt(new Error("Resend unreachable"));
      await vi.mocked(after).mock.calls[0]?.[0];
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: expect.any(Error) }),
        "Failed to send purchase email",
      );
    });

    it("should handle checkout.session.completed with no_payment_required", async () => {
      const session = createMockCheckoutSession({
        payment_status: "no_payment_required",
        client_reference_id: TEST_USER.id,
        metadata: {
          userId: TEST_USER.id,
          packageId: "growth",
        },
      });

      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
      vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
      vi.mocked(supabaseLib.getUserById).mockResolvedValue(TEST_USER);
      creditStore.grantPurchase.mockResolvedValue("granted");

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(200);
    });

    it("should reject unpaid checkout.session.completed", async () => {
      const session = createMockCheckoutSession({
        payment_status: "unpaid",
        client_reference_id: TEST_USER.id,
        metadata: {
          userId: TEST_USER.id,
          packageId: "starter",
        },
      });

      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(200);
      expect(creditStore.grantPurchase).not.toHaveBeenCalled();
    });

    it("should handle missing userId in metadata", async () => {
      const session = createMockCheckoutSession({
        payment_status: "paid",
        client_reference_id: undefined,
        metadata: {
          packageId: "starter",
        },
      });

      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(400);
    });

    it("should handle user not found and not created", async () => {
      const session = createMockCheckoutSession({
        payment_status: "paid",
        client_reference_id: TEST_USER.id,
        metadata: {
          userId: TEST_USER.id,
          packageId: "starter",
        },
      });

      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
      vi.mocked(supabaseLib.getUserById).mockResolvedValue(null);
      vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(null);

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(404);
    });

    it("should handle unknown event types gracefully", async () => {
      const event: Stripe.Event = {
        id: "evt_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: {},
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "customer.created",
      } as Stripe.Event;

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
      vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(200);
      expect(creditStore.grantPurchase).not.toHaveBeenCalled();
    });

    it("should reject duplicate webhook events (idempotency)", async () => {
      const session = createMockCheckoutSession({
        payment_status: "paid",
        client_reference_id: TEST_USER.id,
        metadata: {
          userId: TEST_USER.id,
          packageId: "starter",
        },
      });

      const event: Stripe.Event = {
        id: "evt_duplicate_test",
        object: "event",
        api_version: "2024-06-20",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: session,
          previous_attributes: {},
        },
        livemode: true,
        pending_webhooks: 1,
        request: { id: "req_test", idempotency_key: null },
        type: "checkout.session.completed",
      };

      vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue(event);
      vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(true);

      const body = JSON.stringify(event);
      const request = new Request("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "test_signature",
        },
        body,
      });

      const response = await POST(request);
      expect(response.status).toBe(200);
      expect(creditStore.grantPurchase).not.toHaveBeenCalled();
    });

    describe("when the Purchase grant cannot complete", () => {
      function deliverPaidSession() {
        const session = createMockCheckoutSession({
          payment_status: "paid",
          metadata: { userId: TEST_USER.id, packageId: "starter" },
        });

        vi.mocked(stripeLib.parseWebhookEvent).mockResolvedValue({
          id: "evt_grant",
          type: "checkout.session.completed",
          data: { object: session },
        } as unknown as Stripe.Event);
        vi.mocked(redisLib.isWebhookProcessed).mockResolvedValue(false);
        vi.mocked(redisLib.markWebhookProcessed).mockResolvedValue(true);
        vi.mocked(supabaseLib.getUserById).mockResolvedValue(TEST_USER);

        return POST(
          new Request("http://localhost:3000/api/webhooks/stripe", {
            method: "POST",
            headers: { "stripe-signature": "test_signature" },
            body: "{}",
          }),
        );
      }

      it("answers 500 and stays unprocessed when the Purchase grant fails, so Stripe redelivers", async () => {
        creditStore.grantPurchase.mockResolvedValue("failed");

        const response = await deliverPaidSession();

        expect(response.status).toBe(500);
        expect(redisLib.markWebhookProcessed).not.toHaveBeenCalled();
        expect(sendPurchaseEmail).not.toHaveBeenCalled();
      });

      it("answers 200 without a second email when the Purchase grant was already made", async () => {
        creditStore.grantPurchase.mockResolvedValue("already-granted");

        const response = await deliverPaidSession();

        expect(response.status).toBe(200);
        expect(redisLib.markWebhookProcessed).toHaveBeenCalledWith({
          webhookType: "stripe",
          eventId: "evt_grant",
        });
        expect(sendPurchaseEmail).not.toHaveBeenCalled();
      });
    });
  });
});
