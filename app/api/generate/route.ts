import { auth } from "@clerk/nextjs/server";
import { ensureUserExists } from "@/lib/supabase";
import { spendCredits } from "@/lib/credit-ledger";
import { checkRateLimit } from "@/lib/redis";
import { designRoom } from "@/lib/room-designer";
import { designForGuest } from "@/lib/guest-design";
import { generateRequestSchema } from "@/lib/generate-request";
import { responseFor } from "@/lib/generate-response";
import { keepAliveUntilSettled } from "@/lib/keep-alive";
import { logger } from "@/lib/logger";
import { QUALITY_OPTIONS } from "@/lib/constants";

type NoImage = {
  kind: "no-image";
  message?: string;
};

export async function POST(request: Request): Promise<Response> {
  const handled = handleGenerate(request);
  keepAliveUntilSettled(handled);
  return handled;
}

async function handleGenerate(request: Request): Promise<Response> {
  const startTime = Date.now();
  let generationId: string | null = null;

  try {
    logger.info({}, "[Generate] POST request received");

    const { userId: clerkUserId } = await auth();
    if (!clerkUserId) {
      return await designForGuest({ request });
    }
    logger.info({ userId: clerkUserId }, "[Generate] User authenticated");

    const body: unknown = await request.json();
    const parsed = generateRequestSchema.safeParse(body);

    if (!parsed.success) {
      logger.warn(
        { issues: parsed.error.issues },
        "[Generate] Validation failed",
      );
      return responseFor({
        kind: "invalid-input",
        issues: parsed.error.issues,
      });
    }

    const { base64Image, roomType, theme, quality, customPrompt } = parsed.data;
    const creditCost = QUALITY_OPTIONS[quality].credits;
    logger.info(
      { roomType, theme, quality, creditCost, hasCustomPrompt: !!customPrompt },
      "[Generate] Request validated",
    );

    const user = await ensureUserExists(clerkUserId);
    if (!user) {
      logger.error({ userId: clerkUserId }, "[Generate] User not found");
      return responseFor({ kind: "account-missing" });
    }

    logger.info(
      { credits: user.credits, required: creditCost },
      "[Generate] User loaded",
    );

    if (user.credits < creditCost) {
      logger.warn(
        { credits: user.credits, required: creditCost },
        "[Generate] Insufficient credits",
      );
      return responseFor({ kind: "not-enough-credits" });
    }

    const rateLimitResult = await checkRateLimit(user.id);
    if (!rateLimitResult.success) {
      logger.warn(
        { remaining: rateLimitResult.remaining },
        "[Generate] Rate limit exceeded",
      );
      return responseFor({
        kind: "too-many",
        remaining: rateLimitResult.remaining,
        resetAt: rateLimitResult.resetAt,
      });
    }
    logger.info({}, "[Generate] Rate limit check passed");

    const designId = `gen_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    generationId = designId;

    const spend = await spendCredits<string[], NoImage>({
      charge: { userId: user.id, amount: creditCost, designId },
      work: async () => {
        const design = await designRoom({
          req: {
            photo: base64Image,
            roomType,
            theme,
            quality,
            note: customPrompt,
          },
          signal: request.signal,
        });
        if (design.ok) return { ok: true, value: design.images };
        if (design.failure.kind === "provider-error")
          throw design.failure.cause;
        return { ok: false, failure: design.failure };
      },
    });

    switch (spend.kind) {
      case "not-charged":
        return responseFor({ kind: "not-charged" });

      case "delivered": {
        const totalDuration = Date.now() - startTime;
        logger.info(
          {
            generationId: designId,
            totalDuration,
            imagesCount: spend.value.length,
          },
          "[Generate] Request complete",
        );
        return responseFor({
          kind: "design",
          designId,
          images: spend.value,
        });
      }

      case "refunded": {
        const { failure } = spend;
        if (failure.kind === "threw") {
          logRouteError({
            startTime,
            generationId: designId,
            err: failure.error,
          });
          logger.warn(
            { generationId: designId, creditCost },
            "[Generate] Route error - credits refunded",
          );
          return responseFor({ kind: "failed-refunded" });
        }

        logger.warn(
          { generationId: designId, error: failure.message, creditCost },
          "[Generate] Generation failed - credits refunded",
        );
        return responseFor({
          kind: "failed-refunded",
          message: failure.message,
        });
      }

      case "refund-failed": {
        const { failure } = spend;
        if (failure.kind === "threw") {
          logRouteError({
            startTime,
            generationId: designId,
            err: failure.error,
          });
          logger.error({ generationId: designId }, "[Generate] Refund failed");
        } else {
          logRouteError({ startTime, generationId: designId });
        }
        return responseFor({ kind: "failed" });
      }
    }
  } catch (error) {
    logRouteError({ startTime, generationId, err: error });
    return responseFor({ kind: "failed" });
  }
}

function logRouteError({
  startTime,
  generationId,
  err,
}: {
  startTime: number;
  generationId: string | null;
  err?: unknown;
}): void {
  const totalDuration = Date.now() - startTime;
  logger.error({ err, totalDuration, generationId }, "[Generate] Route error");
}
