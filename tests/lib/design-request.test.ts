import { afterEach, describe, expect, it, vi } from "vitest";
import { requestDesign } from "@/lib/design-request";

const choices = {
  photo: "data:image/jpeg;base64,AAA",
  roomType: "bedroom",
  theme: "japandi",
  quality: "standard",
} as const;

function answerWith(status: number, body: unknown, json = true) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: json
      ? async () => body
      : async () => Promise.reject(new SyntaxError("not json")),
  } as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("requestDesign", () => {
  it("answers with what the route's response says", async () => {
    answerWith(429, { code: "too-many", resetAt: 123 });
    expect(await requestDesign(choices)).toEqual({
      kind: "too-many",
      resetAt: 123,
    });
  });

  it("reads a gateway timeout with no JSON body as timed out", async () => {
    answerWith(504, null, false);
    expect(await requestDesign(choices)).toEqual({ kind: "timed-out" });
  });

  it("gives offline when fetch rejects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    expect(await requestDesign(choices)).toEqual({ kind: "offline" });
  });

  it("sends the request as before, with the note only when it has text", async () => {
    const fetchMock = answerWith(200, {
      success: true,
      predictionId: "d",
      outputUrls: ["u"],
    });
    await requestDesign({ ...choices, note: "  " });
    await requestDesign({ ...choices, note: " warm light " });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/generate");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init?.body as string)).toEqual({
      base64Image: choices.photo,
      roomType: "bedroom",
      theme: "japandi",
      quality: "standard",
    });
    expect(
      JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string),
    ).toMatchObject({
      customPrompt: "warm light",
    });
  });

  it("sends the Turnstile token only for a guest design", async () => {
    const fetchMock = answerWith(200, {
      success: true,
      predictionId: "d",
      outputUrls: ["u"],
    });
    await requestDesign({ ...choices, turnstileToken: "token-1" });
    expect(
      JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string),
    ).toMatchObject({ turnstileToken: "token-1" });
  });
});
