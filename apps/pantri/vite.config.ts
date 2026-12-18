import { execSync } from "node:child_process";

import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { reactRouterDevTools } from "react-router-devtools";
import { defineConfig } from "vite";

function resolveGitSha(): string {
  const fromCi = process.env.GITHUB_SHA?.trim();
  if (fromCi) return fromCi.slice(0, 7);

  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

export default defineConfig({
  define: {
    "import.meta.env.PANTRI_GIT_SHA": JSON.stringify(resolveGitSha()),
  },
  plugins: [
    reactRouterDevTools(),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      // The app e2e harness (e2e-app/serve.ts) runs with no Cloudflare account, from a
      // worker config of its own: local stand-ins for R2 and the rest, and no AI.
      remoteBindings: process.env.PANTRI_E2E !== "1",
      configPath:
        process.env.PANTRI_E2E === "1" ? process.env.PANTRI_E2E_WRANGLER_CONFIG : undefined,
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    dedupe: ["react", "react-dom"],
    tsconfigPaths: true,
  },
  // Swiper has no React peerDependency, so Vite can resolve a second React copy
  // during SSR / late dep optimization (useState on null dispatcher).
  optimizeDeps: {
    include: ["swiper", "swiper/react"],
  },
  ssr: {
    noExternal: ["swiper", "cf-workers-og"],
    resolve: {
      conditions: ["workerd", "worker", "browser"],
    },
  },
});
