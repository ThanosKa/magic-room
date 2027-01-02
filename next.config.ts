import type { NextConfig } from "next";
import { PRUNED_NOINDEX_PATHS, PRUNED_REDIRECTS } from "./lib/seo/pruned";

const nextConfig: NextConfig = {
  reactCompiler: true,
  typescript: { ignoreBuildErrors: Boolean(process.env.CHECK_BUILD) },
  // oxlint-disable-next-line local/no-comments -- vinext keeps generateMetadata output in the initial head only for this bot list
  // https://github.com/cloudflare/vinext/blob/main/docs/caching.mdx (generateMetadata output stays in the initial <head>)
  htmlLimitedBots: /.*/,
  images: { qualities: [75] },
  serverExternalPackages: [
    "pino",
    "pino-pretty",
    "thread-stream",
    "sonic-boom",
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      ...PRUNED_NOINDEX_PATHS.map((path) => ({
        source: path,
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      })),
    ];
  },
  async redirects() {
    return PRUNED_REDIRECTS.map((entry) => ({
      source: entry.path,
      destination: entry.target,
      permanent: true,
    }));
  },
};

export default nextConfig;
