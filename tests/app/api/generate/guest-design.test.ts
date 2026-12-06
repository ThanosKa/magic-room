// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/generate/route";
import * as supabaseLib from "@/lib/supabase";
import * as openrouterLib from "@/lib/openrouter";
import { auth } from "@clerk/nextjs/server";
import { GUEST_DESIGNS_PER_DAY } from "@/lib/constants";
import { visitorNetwork } from "@/lib/guest-design";
import type { CreditStore } from "@/lib/credit-ledger";

type AuthResult = Awaited<ReturnType<typeof auth>>;
type SetOptions = { nx?: boolean; ex?: number };

const store = vi.hoisted(() => new Map<string, number | string>());

const creditStore = vi.hoisted(() => ({
  charge: vi.fn<CreditStore["charge"]>(),
  refund: vi.fn<CreditStore["refund"]>(),
  grantPurchase: vi.fn<CreditStore["grantPurchase"]>(),
}));

vi.mock("@/lib/credit-ledger", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/credit-ledger")>();
  return { ...actual, ...actual.createCreditLedger(creditStore) };
});

vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set(key: string, value: string, options?: SetOptions) {
      if (options?.nx && store.has(key)) return null;
      store.set(key, value);
      return "OK";
    }
    async incr(key: string) {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, next);
      return next;
    }
    async decr(key: string) {
      const next = Number(store.get(key) ?? 0) - 1;
      store.set(key, next);
      return next;
    }
    async del(key: string) {
      return store.delete(key) ? 1 : 0;
    }
    async expire() {
      return 1;
    }
    async ttl() {
      return 3600;
    }
  },
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

vi.mock("@/lib/supabase", async () => {
  const actual = await vi.importActual("@/lib/supabase");
  return {
    ...actual,
    getUserByClerkId: vi.fn(),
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
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const GOOD_TOKEN = "good-token";
const SECRET = "turnstile-secret";

const siteverify = vi.fn<(form: URLSearchParams) => unknown>();

function guestRequest({
  ip = "203.0.113.7",
  token,
  quality,
}: {
  ip?: string;
  token?: string;
  quality?: string;
} = {}): Request {
  return new Request("http://localhost:3000/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify({
      base64Image: PHOTO,
      roomType: "living-room",
      theme: "modern",
      ...(quality ? { quality } : {}),
      ...(token ? { turnstileToken: token } : {}),
    }),
  });
}

async function send(request: Request) {
  const response = await POST(request);
  const body: unknown = await response.json();
  return { status: response.status, body };
}

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", SECRET);
  vi.mocked(auth).mockResolvedValue({ userId: null } as AuthResult);

  siteverify.mockImplementation((form) =>
    form.get("response") === GOOD_TOKEN
      ? { success: true, action: "guest-design" }
      : { success: false, "error-codes": ["invalid-input-response"] },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      );
      const form =
        init?.body instanceof URLSearchParams
          ? init.body
          : new URLSearchParams();
      return new Response(JSON.stringify(siteverify(form)));
    }),
  );

  vi.mocked(openrouterLib.buildDesignPrompt).mockReturnValue("test prompt");
  vi.mocked(openrouterLib.generateDesign).mockResolvedValue({
    success: true,
    images: ["data:image/png;base64,result"],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Guest design (signed out)", () => {
  it("refuses a request with no Turnstile token, before checking or generating", async () => {
    const { status, body } = await send(guestRequest());

    expect(status).toBe(403);
    expect(body).toEqual({
      error: "Verification required",
      code: "not-verified",
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
  });

  it("refuses a token Turnstile rejects, and does not use up the free design", async () => {
    const refused = await send(guestRequest({ token: "forged" }));

    expect(refused.status).toBe(403);
    expect(refused.body).toEqual({
      error: "Verification failed",
      code: "not-verified",
    });
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();

    const allowed = await send(guestRequest({ token: GOOD_TOKEN }));
    expect(allowed.status).toBe(200);
  });

  it("sends the secret, the token and the visitor's IP to siteverify", async () => {
    await send(guestRequest({ token: GOOD_TOKEN, ip: "198.51.100.4" }));

    const form = siteverify.mock.calls[0]?.[0];
    expect(form?.get("secret")).toBe(SECRET);
    expect(form?.get("response")).toBe(GOOD_TOKEN);
    expect(form?.get("remoteip")).toBe("198.51.100.4");
  });

  it("refuses a valid token made for another action", async () => {
    siteverify.mockReturnValue({ success: true, action: "login" });

    const { status } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(403);
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
  });

  it("refuses when siteverify cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    const { status } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(403);
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
  });

  it("makes one free Quick Guest design with no Charge", async () => {
    const { status, body } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      outputUrls: ["data:image/png;base64,result"],
    });
    expect(openrouterLib.generateDesign).toHaveBeenCalledWith(
      expect.objectContaining({ quality: "standard" }),
    );
    expect(supabaseLib.getUserByClerkId).not.toHaveBeenCalled();
    expect(creditStore.charge).not.toHaveBeenCalled();
  });

  it("refuses a second guest design from the same IP on the same day", async () => {
    const first = await send(guestRequest({ token: GOOD_TOKEN }));
    const second = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(second.body).toMatchObject({ code: "guest-used" });
    expect(openrouterLib.generateDesign).toHaveBeenCalledTimes(1);
  });

  it("counts every address in one IPv6 /64 as the same visitor", async () => {
    const first = await send(
      guestRequest({ token: GOOD_TOKEN, ip: "2001:db8:1:2::1" }),
    );
    const second = await send(
      guestRequest({ token: GOOD_TOKEN, ip: "2001:db8:1:2:abcd::99" }),
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
  });

  it("gives the free design back when the design fails", async () => {
    vi.mocked(openrouterLib.generateDesign).mockResolvedValueOnce({
      success: false,
      images: [],
      error: "No image returned",
    });

    const failed = await send(guestRequest({ token: GOOD_TOKEN }));
    const retry = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({
      error: "No image returned",
      success: false,
      code: "failed-refunded",
    });
    expect(retry.status).toBe(200);
  });

  it("refuses guests once the daily cap for all guests is reached", async () => {
    const day = new Date().toISOString().slice(0, 10);
    store.set(`guest-design:day:${day}`, GUEST_DESIGNS_PER_DAY);

    const { status, body } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(429);
    expect(body).toMatchObject({ code: "guest-closed" });
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
  });

  it("refuses Pro and Ultra without an account", async () => {
    const { status } = await send(
      guestRequest({ token: GOOD_TOKEN, quality: "premium" }),
    );

    expect(status).toBe(401);
    expect(openrouterLib.generateDesign).not.toHaveBeenCalled();
  });

  it("answers 401 as before when the Turnstile keys are not set", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");

    const { status, body } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(401);
    expect(body).toEqual({ error: "Unauthorized", code: "signed-out" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 401 when only the secret is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");

    const { status } = await send(guestRequest({ token: GOOD_TOKEN }));

    expect(status).toBe(401);
  });
});

describe("Signed-in design while guest design is on", () => {
  it("needs no Turnstile token, makes a Charge and leaves the guest cap alone", async () => {
    const user = {
      id: "user_test_123",
      clerk_user_id: "clerk_user_123",
      email: "test@example.com",
      credits: 5,
      name: null,
      profile_image_url: null,
      welcome_email_sent_at: null,
      created_at: null,
      updated_at: null,
    };
    vi.mocked(auth).mockResolvedValue({
      userId: user.clerk_user_id,
    } as AuthResult);
    vi.mocked(supabaseLib.getUserByClerkId).mockResolvedValue(user);
    creditStore.charge.mockResolvedValue(true);

    const first = await send(guestRequest());
    const second = await send(guestRequest({ quality: "ultra" }));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(fetch).not.toHaveBeenCalled();
    expect(creditStore.charge).toHaveBeenNthCalledWith(1, {
      userId: user.id,
      amount: 1,
      designId: expect.stringMatching(/^gen_/),
    });
    expect(creditStore.charge).toHaveBeenNthCalledWith(2, {
      userId: user.id,
      amount: 3,
      designId: expect.stringMatching(/^gen_/),
    });
    expect(
      [...store.keys()].filter((key) => key.startsWith("guest-design:")),
    ).toEqual([]);
  });
});

describe("visitorNetwork", () => {
  it("keeps an IPv4 address whole", () => {
    expect(visitorNetwork("203.0.113.7")).toBe("203.0.113.7");
  });

  it("reads an IPv4-mapped IPv6 address as its IPv4 address", () => {
    expect(visitorNetwork("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("cuts an IPv6 address to its /64", () => {
    expect(visitorNetwork("2001:DB8:1:2:3:4:5:6")).toBe(
      "2001:0db8:0001:0002::/64",
    );
    expect(visitorNetwork("2001:db8::1")).toBe("2001:0db8:0000:0000::/64");
  });
});
