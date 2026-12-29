import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        // Runs inside workerd with a local D1 database and rate limiters
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./wrangler.jsonc" },
            miniflare: {
              // Fixed values, so results never depend on a developer's .dev.vars
              bindings: {
                TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")),
                TURNSTILE_SITE_KEY: "test-site-key",
                TURNSTILE_SECRET: "test-turnstile-secret",
                TURNSTILE_HOSTNAMES: "mist.test",
                ADMIN_TOKEN: "test-admin-token",
                RESEND_API_KEY: "",
                NOTIFY_EMAIL: "",
              },
            },
          })),
        ],
        test: {
          name: "worker",
          include: ["test/worker/**/*.test.ts"],
          setupFiles: ["./test/worker/setup.ts"],
        },
      },
      {
        test: { name: "web", include: ["test/web/**/*.test.js"], environment: "jsdom" },
      },
      {
        test: { name: "project", include: ["test/project/**/*.test.js"], environment: "node" },
      },
    ],
  },
});
