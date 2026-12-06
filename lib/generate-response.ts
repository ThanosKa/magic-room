import { z } from "zod";

export type GenerateOutcome =
  | { kind: "design"; designId: string; images: string[] }
  | { kind: "signed-out" }
  | { kind: "invalid-input"; issues: z.core.$ZodIssue[] }
  | { kind: "account-missing" }
  | { kind: "not-enough-credits" }
  | { kind: "too-many"; remaining: number; resetAt?: number }
  | { kind: "not-verified"; reason: "no-token" | "failed" }
  | { kind: "guest-used" }
  | { kind: "guest-closed" }
  | { kind: "failed-refunded"; message?: string }
  | { kind: "not-charged" }
  | { kind: "failed" };

export type DesignAnswer =
  | { kind: "design"; id: string; outputUrls: string[] }
  | { kind: "signed-out" }
  | { kind: "account-missing" }
  | { kind: "invalid-input" }
  | { kind: "timed-out" }
  | { kind: "not-enough-credits" }
  | { kind: "too-many"; resetAt?: number }
  | { kind: "not-verified" }
  | { kind: "guest-used" }
  | { kind: "guest-closed" }
  | { kind: "failed-refunded" }
  | { kind: "failed" }
  | { kind: "offline" };

type ResponseCode = Exclude<DesignAnswer["kind"], "timed-out" | "offline">;
type PlainCode = Exclude<ResponseCode, "design" | "too-many">;

type Wire = {
  status: number;
  body: { code: ResponseCode } & Record<string, unknown>;
};

function wireFor(outcome: GenerateOutcome): Wire {
  switch (outcome.kind) {
    case "design":
      return {
        status: 200,
        body: {
          code: "design",
          success: true,
          predictionId: outcome.designId,
          outputUrls: outcome.images,
        },
      };
    case "signed-out":
      return {
        status: 401,
        body: { code: outcome.kind, error: "Unauthorized" },
      };
    case "invalid-input":
      return {
        status: 400,
        body: {
          code: outcome.kind,
          error: "Invalid input",
          issues: outcome.issues,
        },
      };
    case "account-missing":
      return {
        status: 404,
        body: { code: outcome.kind, error: "User not found" },
      };
    case "not-enough-credits":
      return {
        status: 402,
        body: { code: outcome.kind, error: "Insufficient credits" },
      };
    case "too-many":
      return {
        status: 429,
        body: {
          code: outcome.kind,
          error: "Rate limit exceeded",
          message: "You're making requests too quickly. Please wait a moment.",
          remaining: outcome.remaining,
          resetAt: outcome.resetAt,
        },
      };
    case "not-verified":
      return {
        status: 403,
        body: {
          code: outcome.kind,
          error:
            outcome.reason === "no-token"
              ? "Verification required"
              : "Verification failed",
        },
      };
    case "guest-used":
      return {
        status: 429,
        body: { code: outcome.kind, error: "Guest design used" },
      };
    case "guest-closed":
      return {
        status: 429,
        body: { code: outcome.kind, error: "Guest designs paused" },
      };
    case "failed-refunded":
      return {
        status: 500,
        body: {
          code: outcome.kind,
          error: outcome.message || "Failed to generate images",
          success: false,
        },
      };
    case "not-charged":
      return {
        status: 500,
        body: { code: "failed", error: "Failed to deduct credits" },
      };
    case "failed":
      return {
        status: 500,
        body: { code: outcome.kind, error: "Internal server error" },
      };
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

export function responseFor(outcome: GenerateOutcome): Response {
  const { status, body } = wireFor(outcome);
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const PLAIN_CODES: { [C in PlainCode]: C } = {
  "signed-out": "signed-out",
  "invalid-input": "invalid-input",
  "account-missing": "account-missing",
  "not-enough-credits": "not-enough-credits",
  "not-verified": "not-verified",
  "guest-used": "guest-used",
  "guest-closed": "guest-closed",
  "failed-refunded": "failed-refunded",
  failed: "failed",
};

const answerBodySchema = z.discriminatedUnion("code", [
  z.object({
    code: z.literal("design"),
    predictionId: z.string(),
    outputUrls: z.array(z.string()).min(1),
  }),
  z.object({
    code: z.literal("too-many"),
    resetAt: z.number().optional().catch(undefined),
  }),
  z.object({ code: z.enum(PLAIN_CODES) }),
]);

const GATEWAY_TIMEOUTS: ReadonlySet<number> = new Set([408, 502, 503, 504]);

function answerWithoutCode(status: number): DesignAnswer {
  if (GATEWAY_TIMEOUTS.has(status)) return { kind: "timed-out" };
  if (status === 429) return { kind: "too-many" };
  return { kind: "failed" };
}

export async function readDesignAnswer(
  response: Response,
): Promise<DesignAnswer> {
  const json: unknown = await response.json().catch(() => null);
  const parsed = answerBodySchema.safeParse(json);
  if (!parsed.success) return answerWithoutCode(response.status);
  const body = parsed.data;
  if (body.code === "design") {
    return {
      kind: "design",
      id: body.predictionId,
      outputUrls: body.outputUrls,
    };
  }
  if (body.code === "too-many") {
    return body.resetAt === undefined
      ? { kind: "too-many" }
      : { kind: "too-many", resetAt: body.resetAt };
  }
  return { kind: body.code };
}
