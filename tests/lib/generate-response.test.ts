import { describe, expect, it } from "vitest";
import {
  readDesignAnswer,
  responseFor,
  type DesignAnswer,
  type GenerateOutcome,
} from "@/lib/generate-response";
import {
  classifyBefore0007,
  type DesignAnswerBefore0007,
} from "./__fixtures__/classify-before-0007";

const ISSUES = [
  {
    code: "invalid_value" as const,
    values: ["bedroom"],
    path: ["roomType"],
    message: "Invalid option",
    input: "attic",
  },
];
const RESET_AT = 1_800_000_000_000;

type Case = {
  outcome: GenerateOutcome;
  status: number;
  bodyBefore: Record<string, unknown>;
  code: string;
  answer: DesignAnswer;
  answerBefore: DesignAnswerBefore0007;
};

const cases: Record<string, Case> = {
  design: {
    outcome: { kind: "design", designId: "gen_1", images: ["data:image/a"] },
    status: 200,
    bodyBefore: {
      success: true,
      predictionId: "gen_1",
      outputUrls: ["data:image/a"],
    },
    code: "design",
    answer: { kind: "design", id: "gen_1", outputUrls: ["data:image/a"] },
    answerBefore: { kind: "design", id: "gen_1", outputUrls: ["data:image/a"] },
  },
  "signed out": {
    outcome: { kind: "signed-out" },
    status: 401,
    bodyBefore: { error: "Unauthorized" },
    code: "signed-out",
    answer: { kind: "signed-out" },
    answerBefore: { kind: "signed-out" },
  },
  "invalid input": {
    outcome: { kind: "invalid-input", issues: ISSUES },
    status: 400,
    bodyBefore: { error: "Invalid input", issues: ISSUES },
    code: "invalid-input",
    answer: { kind: "invalid-input" },
    answerBefore: { kind: "photo-rejected" },
  },
  "account missing": {
    outcome: { kind: "account-missing" },
    status: 404,
    bodyBefore: { error: "User not found" },
    code: "account-missing",
    answer: { kind: "account-missing" },
    answerBefore: { kind: "account-missing" },
  },
  "not enough credits": {
    outcome: { kind: "not-enough-credits" },
    status: 402,
    bodyBefore: { error: "Insufficient credits" },
    code: "not-enough-credits",
    answer: { kind: "not-enough-credits" },
    answerBefore: { kind: "not-enough-credits" },
  },
  "too many, with a reset time": {
    outcome: { kind: "too-many", remaining: 0, resetAt: RESET_AT },
    status: 429,
    bodyBefore: {
      error: "Rate limit exceeded",
      message: "You're making requests too quickly. Please wait a moment.",
      remaining: 0,
      resetAt: RESET_AT,
    },
    code: "too-many",
    answer: { kind: "too-many", resetAt: RESET_AT },
    answerBefore: { kind: "too-many", resetAt: RESET_AT },
  },
  "too many, without a reset time": {
    outcome: { kind: "too-many", remaining: 0 },
    status: 429,
    bodyBefore: {
      error: "Rate limit exceeded",
      message: "You're making requests too quickly. Please wait a moment.",
      remaining: 0,
    },
    code: "too-many",
    answer: { kind: "too-many" },
    answerBefore: { kind: "too-many" },
  },
  "not verified, no token": {
    outcome: { kind: "not-verified", reason: "no-token" },
    status: 403,
    bodyBefore: { error: "Verification required" },
    code: "not-verified",
    answer: { kind: "not-verified" },
    answerBefore: { kind: "not-verified" },
  },
  "not verified, check failed": {
    outcome: { kind: "not-verified", reason: "failed" },
    status: 403,
    bodyBefore: { error: "Verification failed" },
    code: "not-verified",
    answer: { kind: "not-verified" },
    answerBefore: { kind: "not-verified" },
  },
  "guest design used": {
    outcome: { kind: "guest-used" },
    status: 429,
    bodyBefore: { error: "Guest design used", code: "guest-used" },
    code: "guest-used",
    answer: { kind: "guest-used" },
    answerBefore: { kind: "guest-used" },
  },
  "guest designs paused": {
    outcome: { kind: "guest-closed" },
    status: 429,
    bodyBefore: { error: "Guest designs paused", code: "guest-closed" },
    code: "guest-closed",
    answer: { kind: "guest-closed" },
    answerBefore: { kind: "guest-closed" },
  },
  "failed and given back, with the model's message": {
    outcome: { kind: "failed-refunded", message: "No image in response" },
    status: 500,
    bodyBefore: { error: "No image in response", success: false },
    code: "failed-refunded",
    answer: { kind: "failed-refunded" },
    answerBefore: { kind: "failed-refunded" },
  },
  "failed and given back, without a message": {
    outcome: { kind: "failed-refunded" },
    status: 500,
    bodyBefore: { error: "Failed to generate images", success: false },
    code: "failed-refunded",
    answer: { kind: "failed-refunded" },
    answerBefore: { kind: "failed-refunded" },
  },
  "not charged": {
    outcome: { kind: "not-charged" },
    status: 500,
    bodyBefore: { error: "Failed to deduct credits" },
    code: "failed",
    answer: { kind: "failed" },
    answerBefore: { kind: "failed" },
  },
  failed: {
    outcome: { kind: "failed" },
    status: 500,
    bodyBefore: { error: "Internal server error" },
    code: "failed",
    answer: { kind: "failed" },
    answerBefore: { kind: "failed" },
  },
};

describe("generate response round trip", () => {
  it.each(Object.entries(cases))("%s", async (_name, c) => {
    const response = responseFor(c.outcome);
    const oldTab = response.clone();

    expect(response.status).toBe(c.status);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(await response.clone().json()).toEqual({
      ...c.bodyBefore,
      code: c.code,
    });
    expect(await readDesignAnswer(response)).toEqual(c.answer);
    const sentBefore = new Response(JSON.stringify(c.bodyBefore), {
      status: c.status,
    });
    expect(await classifyBefore0007(sentBefore)).toEqual(c.answerBefore);
    expect(await classifyBefore0007(oldTab)).toEqual(c.answerBefore);
  });
});

function raw({ status, body }: { status: number; body: string | null }) {
  return new Response(body, { status });
}

describe("readDesignAnswer on a response the route did not write", () => {
  it.each([408, 502, 503, 504])(
    "reads a %i with no JSON body as timed out",
    async (status) => {
      expect(
        await readDesignAnswer(raw({ status, body: "<html>gateway</html>" })),
      ).toEqual({ kind: "timed-out" });
    },
  );

  it("reads a 429 with no code, such as a platform rate limit, as too many", async () => {
    expect(
      await readDesignAnswer(raw({ status: 429, body: "<html>1015</html>" })),
    ).toEqual({ kind: "too-many" });
  });

  it("reads any other body without a code as failed", async () => {
    const before = [
      { status: 500, body: { success: false } },
      { status: 401, body: { error: "Unauthorized" } },
      { status: 200, body: { success: true, outputUrls: ["u"] } },
    ];
    for (const { status, body } of before) {
      expect(
        await readDesignAnswer(raw({ status, body: JSON.stringify(body) })),
      ).toEqual({ kind: "failed" });
    }
  });

  it("reads an unknown code as failed", async () => {
    expect(
      await readDesignAnswer(
        raw({ status: 500, body: JSON.stringify({ code: "new-thing" }) }),
      ),
    ).toEqual({ kind: "failed" });
  });

  it("reads a design with no image as failed", async () => {
    const body = JSON.stringify({
      code: "design",
      success: true,
      predictionId: "gen_1",
      outputUrls: [],
    });
    expect(await readDesignAnswer(raw({ status: 200, body }))).toEqual({
      kind: "failed",
    });
  });

  it("drops a reset time that is not a number", async () => {
    const body = JSON.stringify({ code: "too-many", resetAt: "soon" });
    expect(await readDesignAnswer(raw({ status: 429, body }))).toEqual({
      kind: "too-many",
    });
  });
});
