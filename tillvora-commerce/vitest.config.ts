import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";

const vectors = JSON.parse(readFileSync(new URL("../shared/license-spec/test-vectors.json", import.meta.url), "utf8"));
const migrations = await readD1Migrations(new URL("./database/migrations", import.meta.url).pathname);
// Every secret here is public test data
export default defineConfig({
  plugins: [cloudflareTest({
    main: "./apps/worker/src/index.ts",
    miniflare: {
      compatibilityDate: "2026-08-01", d1Databases: ["DB"], r2Buckets: ["RELEASES"],
      bindings: { MIGRATIONS: migrations, VECTORS: vectors, APP_URL: "https://shop.test", ADMIN_EMAIL: "*", PAYMENTS_MODE: "test", PAYMENTS_LK_SECRET_KEY: "sk_test_vitest", PAYMENTS_LK_WEBHOOK_SECRET: "whsec_vitest_current_secret", PAYMENTS_LK_WEBHOOK_SECRET_PREVIOUS: "whsec_vitest_previous_secret", LICENSE_KEY_ID: vectors.key_id, LICENSE_PUBLIC_KEY: vectors.public_key, LICENSE_SIGNING_PRIVATE_KEY: vectors.private_seed, SESSION_SECRET: "vitest-session-secret", EMAIL_FROM: "TILLVORA <test@shop.test>", EMAIL_PROVIDER_API_KEY: "re_vitest" },
    },
  })],
  test: { include: ["tests/*.test.ts"] },
});
