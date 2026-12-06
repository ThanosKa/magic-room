import type { IGenerateResponse } from "@/types";
import { GUEST_DESIGN_QUALITY } from "@/lib/constants";
import { guestRequestSchema } from "@/lib/generate-request";
import { isGuestDesignEnabled } from "@/lib/guest-design-config";
import {
  claimGuestDesign,
  releaseGuestDesign,
  type GuestDesignSlot,
} from "@/lib/redis";
import { designRoom } from "@/lib/room-designer";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { logger } from "@/lib/logger";

function json({ status, body }: { status: number; body: object }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function clientIp(request: Request): string | null {
  const ip = request.headers.get("cf-connecting-ip")?.trim();
  if (ip) return ip;
  return process.env.NODE_ENV === "development" ? "127.0.0.1" : null;
}

export function visitorNetwork(ip: string): string {
  if (!ip.includes(":")) return ip;
  const lastPart = ip.slice(ip.lastIndexOf(":") + 1);
  if (lastPart.includes(".")) return lastPart;

  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = ip.includes("::") && tail ? tail.split(":") : [];
  const missing = Math.max(0, 8 - headGroups.length - tailGroups.length);
  const groups = ip.includes("::")
    ? [...headGroups, ...Array<string>(missing).fill("0"), ...tailGroups]
    : headGroups;
  return `${groups
    .slice(0, 4)
    .map((group) => group.padStart(4, "0"))
    .join(":")}::/64`;
}

async function visitorKeyFor(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(visitorNetwork(ip)),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function designForGuest({
  request,
}: {
  request: Request;
}): Promise<Response> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!isGuestDesignEnabled() || !secret) {
    logger.warn({}, "[Generate] Unauthorized - no userId");
    return json({ status: 401, body: { error: "Unauthorized" } });
  }

  const body: unknown = await request.json();
  const parsed = guestRequestSchema.safeParse(body);
  if (!parsed.success) {
    logger.warn({ issues: parsed.error.issues }, "[Guest] Validation failed");
    return json({
      status: 400,
      body: { error: "Invalid input", issues: parsed.error.issues },
    });
  }

  const {
    base64Image,
    roomType,
    theme,
    quality,
    customPrompt,
    turnstileToken,
  } = parsed.data;
  if (quality !== GUEST_DESIGN_QUALITY) {
    logger.warn({ quality }, "[Guest] Quality needs an account");
    return json({ status: 401, body: { error: "Unauthorized" } });
  }
  if (!turnstileToken) {
    logger.warn({}, "[Guest] No Turnstile token");
    return json({ status: 403, body: { error: "Verification required" } });
  }

  const ip = clientIp(request);
  if (!ip) {
    logger.warn({}, "[Guest] No client IP");
    return json({ status: 403, body: { error: "Verification failed" } });
  }

  const check = await verifyTurnstileToken({
    token: turnstileToken,
    remoteIp: ip,
    secret,
  });
  if (check.kind !== "verified") {
    logger.warn(
      {
        check: check.kind,
        reason: check.kind === "rejected" ? check.reason : undefined,
      },
      "[Guest] Turnstile check failed",
    );
    return json({ status: 403, body: { error: "Verification failed" } });
  }

  const slot: GuestDesignSlot = {
    visitorKey: await visitorKeyFor(ip),
    day: today(),
  };
  const visitor = slot.visitorKey.slice(0, 12);
  const claim = await claimGuestDesign(slot);
  switch (claim.kind) {
    case "used":
      logger.info({ visitor }, "[Guest] Free design already used");
      return json({
        status: 429,
        body: { error: "Guest design used", code: "guest-used" },
      });
    case "closed":
      logger.warn({ visitor }, "[Guest] Daily guest cap reached");
      return json({
        status: 429,
        body: { error: "Guest designs paused", code: "guest-closed" },
      });
    case "claimed":
      break;
    default: {
      const _exhaustive: never = claim;
      return _exhaustive;
    }
  }

  const designId = `guest_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  let delivered = false;
  try {
    const design = await designRoom({
      req: {
        photo: base64Image,
        roomType,
        theme,
        quality: GUEST_DESIGN_QUALITY,
        note: customPrompt,
      },
      signal: request.signal,
    });

    if (design.ok) {
      delivered = true;
      logger.info(
        { visitor, generationId: designId, roomType, theme },
        "[Guest] Design delivered",
      );
      const response: IGenerateResponse = {
        success: true,
        predictionId: designId,
        outputUrls: design.images,
      };
      return json({ status: 200, body: response });
    }

    const { failure } = design;
    logger.warn(
      {
        visitor,
        generationId: designId,
        failure: failure.kind,
        err: failure.kind === "provider-error" ? failure.cause : undefined,
      },
      "[Guest] Design failed - free design returned",
    );
    return json({
      status: 500,
      body: {
        error:
          (failure.kind === "no-image" ? failure.message : undefined) ??
          "Failed to generate images",
        success: false,
      },
    });
  } finally {
    if (!delivered) await releaseGuestDesign(slot);
  }
}
