import { execFileSync } from "node:child_process";
import path from "node:path";
import { defineConfig } from "vitest/config";
import { z } from "zod";

const LocalStackStatus = z.object({
  DB_URL: z.string(),
  API_URL: z.string(),
  SERVICE_ROLE_KEY: z.string(),
});

function localStackEnv(): Record<string, string> {
  try {
    const status = LocalStackStatus.safeParse(
      JSON.parse(
        execFileSync("supabase", ["status", "-o", "json"], {
          stdio: ["ignore", "pipe", "ignore"],
        }).toString(),
      ),
    );
    if (!status.success) return {};
    return {
      SUPABASE_DB_URL: status.data.DB_URL,
      NEXT_PUBLIC_SUPABASE_URL: status.data.API_URL,
      SUPABASE_SERVICE_ROLE_KEY: status.data.SERVICE_ROLE_KEY,
    };
  } catch {
    return {};
  }
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.db.test.ts"],
    env: localStackEnv(),
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
