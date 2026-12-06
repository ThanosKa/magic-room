import { z } from "zod";
import { TURNSTILE_ACTION } from "@/lib/guest-design-config";
import { logger } from "@/lib/logger";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SITEVERIFY_TIMEOUT_MS = 10_000;

const siteverifySchema = z.object({
  success: z.boolean(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export type TurnstileCheck =
  | { kind: "verified" }
  | { kind: "rejected"; reason: string }
  | { kind: "unavailable" };

export async function verifyTurnstileToken({
  token,
  remoteIp,
  secret,
}: {
  token: string;
  remoteIp: string;
  secret: string;
}): Promise<TurnstileCheck> {
  let json: unknown;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: remoteIp,
      }),
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    json = await response.json();
  } catch (err) {
    logger.error({ err }, "[Turnstile] Siteverify unreachable");
    return { kind: "unavailable" };
  }

  const parsed = siteverifySchema.safeParse(json);
  if (!parsed.success) {
    logger.error({}, "[Turnstile] Siteverify answer not understood");
    return { kind: "unavailable" };
  }

  const answer = parsed.data;
  if (!answer.success) {
    return {
      kind: "rejected",
      reason: (answer["error-codes"] ?? []).join(",") || "not-success",
    };
  }
  if (answer.action !== TURNSTILE_ACTION) {
    return { kind: "rejected", reason: `action:${answer.action ?? "none"}` };
  }
  return { kind: "verified" };
}
