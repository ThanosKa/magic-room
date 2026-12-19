import { defineConfig, loadEnv } from "vite";
import vinext from "vinext";
import babel from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import { imagesOptimizer } from "@vinext/cloudflare/images/images-optimizer";
import { staticAssetsAdapter } from "@vinext/cloudflare/cache/static-assets-adapter";
import { findPublicEnvProblems } from "./lib/public-env";

export default defineConfig(({ command, mode }) => {
  if (command === "build") {
    const problems = findPublicEnvProblems(
      loadEnv(mode, process.cwd(), "NEXT_PUBLIC_"),
    );
    if (problems.length > 0) {
      throw new Error(
        `Worker build stopped, fix .env.${mode}.local:\n- ${problems.join("\n- ")}`,
      );
    }
  }

  return {
    plugins: [
      vinext({
        cache: { cdn: staticAssetsAdapter() },
        prerender: { routes: "*" },
        images: { optimizer: imagesOptimizer() },
      }),
      babel({ presets: [reactCompilerPreset()] }),
      cloudflare({
        viteEnvironment: {
          name: "rsc",
          childEnvironments: ["ssr"],
        },
      }),
    ],
  };
});
