import {
  deductCreditsWithUsage,
  grantPurchaseCredits,
  refundDesign,
} from "@/lib/supabase";
import { logger } from "@/lib/logger";

export type Work<T, F> = () => Promise<
  { ok: true; value: T } | { ok: false; failure: F }
>;

export type Threw = {
  kind: "threw";
  error: unknown;
};

export type Spend<T, F> =
  | { kind: "not-charged" }
  | { kind: "delivered"; value: T }
  | { kind: "refunded"; failure: F | Threw }
  | { kind: "refund-failed"; failure: F | Threw };

export type Charge = {
  userId: string;
  amount: number;
  designId: string;
};

export type PurchaseGrant = {
  userId: string;
  paymentId: string;
  credits: number;
  metadata: Record<string, unknown>;
};

export type PurchaseGrantOutcome = "granted" | "already-granted" | "failed";

export type CreditStore = {
  charge: (charge: Charge) => Promise<boolean>;
  refund: (charge: Charge) => Promise<boolean>;
  grantPurchase: (purchase: PurchaseGrant) => Promise<PurchaseGrantOutcome>;
};

export function createCreditLedger(store: CreditStore) {
  async function spendCredits<T, F>({
    charge,
    work,
  }: {
    charge: Charge;
    work: Work<T, F>;
  }): Promise<Spend<T, F>> {
    const charged = await store.charge(charge);
    if (!charged) {
      logger.error(
        { userId: charge.userId, generationId: charge.designId },
        "[Generate] Failed to deduct credits",
      );
      return { kind: "not-charged" };
    }
    logger.info(
      {
        userId: charge.userId,
        generationId: charge.designId,
        creditCost: charge.amount,
      },
      "[Generate] Credits deducted",
    );

    let failure: F | Threw;
    try {
      const result = await work();
      if (result.ok) {
        return { kind: "delivered", value: result.value };
      }
      failure = result.failure;
    } catch (error) {
      failure = { kind: "threw", error };
    }

    try {
      if (await store.refund(charge)) {
        return { kind: "refunded", failure };
      }
    } catch (error) {
      logger.error(
        { err: error, userId: charge.userId, generationId: charge.designId },
        "[Generate] Refund call threw",
      );
    }
    return { kind: "refund-failed", failure };
  }

  return { spendCredits, grantPurchase: store.grantPurchase };
}

export type CreditLedger = ReturnType<typeof createCreditLedger>;

export const { spendCredits, grantPurchase } = createCreditLedger({
  charge: deductCreditsWithUsage,
  refund: refundDesign,
  grantPurchase: grantPurchaseCredits,
});
