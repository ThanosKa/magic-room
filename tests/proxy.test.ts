// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { describe, it, expect } from "vitest";

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const { unstable_doesMiddlewareMatch } =
  await import("next/experimental/testing/server");
const { config } = await import("@/proxy");
const { default: sitemap } = await import("@/app/sitemap");

const runsProxy = (path: string) =>
  unstable_doesMiddlewareMatch({
    config,
    url: `https://magic-room.dev${path}`,
  });

describe("proxy matcher", () => {
  it("skips every prerendered page in the sitemap, so the cache serves it", () => {
    const pagesThatRunProxy = sitemap()
      .map((entry) => new URL(entry.url).pathname)
      .filter((path) => path !== "/generate")
      .filter(runsProxy);

    expect(pagesThatRunProxy).toEqual([]);
  });

  it.each(["/robots.txt", "/sitemap.xml", "/llms.txt", "/pricing.md"])(
    "skips %s",
    (path) => {
      expect(runsProxy(path)).toBe(false);
    },
  );

  it.each([
    "/generate",
    "/profile",
    "/profile/settings",
    "/api/user",
    "/api/checkout",
    "/api/generate",
    "/api/webhooks/stripe",
  ])("runs on %s", (path) => {
    expect(runsProxy(path)).toBe(true);
  });
});
