import { z } from "zod";
import { CREDIT_PACKAGES } from "@/lib/constants";
import { createCheckoutSession } from "@/lib/stripe";
import { signedInUser } from "@/lib/user-account";
import { logger } from "@/lib/logger";

const CheckoutSchema = z.object({
  packageId: z.enum(["starter", "growth", "premium"]),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const account = await signedInUser();
    if (!account.ok) return account.response;
    const { user } = account;

    const body: unknown = await request.json();
    const parsed = CheckoutSchema.safeParse(body);

    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: "Invalid input", issues: parsed.error.issues }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const { packageId } = parsed.data;

    const pkg = CREDIT_PACKAGES.find((p) => p.id === packageId);
    if (!pkg) {
      return new Response(JSON.stringify({ error: "Package not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const session = await createCheckoutSession({
      userId: user.id,
      packageId,
      stripePriceId: pkg.stripePriceId,
      successUrl: `${appUrl}/pricing?success=true`,
      cancelUrl: `${appUrl}/pricing?success=false`,
      customerEmail: user.email,
    });

    return new Response(
      JSON.stringify({
        url: session.url,
        sessionId: session.id,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error(
      {
        err: error,
        errorMessage: error instanceof Error ? error.message : String(error),
      },
      "Checkout route error",
    );
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
