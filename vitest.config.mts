import path from "node:path";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;
const alias = { "@/modules/pdf/render": path.join(root, "tests/setup/render.ts"), "@": path.join(root, "src"), "server-only": path.join(root, "tests/setup/empty.ts") };
const databaseServer = process.env.TEST_DATABASE_SERVER ?? "postgresql://pakka:pakka_local_dev@127.0.0.1:5442";

/** Each suite, and each worker in it, owns a database, so suites and files can run at the same time. */
const databaseSuite = (name: string) => ({
  resolve: { alias },
  test: {
    name,
    include: [`tests/${name}/**/*.test.{ts,tsx}`],
    environment: "node",
    globalSetup: ["tests/setup/database.ts"],
    setupFiles: ["tests/setup/server.ts"],
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: {
      APP_URL: "http://localhost:3000",
      DATABASE_URL: `${databaseServer}/pakka_test_${name}`,
      AUTH_SECRET: "test-secret-that-is-long-enough-for-validation",
      ADMIN_ROUTE_SECRET: "test-admin-route-0123456789abcdefghij",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "localhost",
      SUPPORT_EMAIL: "support@pakka.test",
      GOOGLE_CLIENT_ID: "test-client-id",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
      RAZORPAY_KEY_ID: "rzp_test_key",
      RAZORPAY_KEY_SECRET: "rzp_test_secret",
      RAZORPAY_PLAN_ID: "plan_premium",
      RAZORPAY_WEBHOOK_SECRET: "webhook_test_secret",
    },
  },
});

export default defineConfig({
  test: {
    maxWorkers: 4,
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["tests/unit/**/*.test.{ts,tsx}"], environment: "node", setupFiles: ["tests/setup/unit.ts"] },
      },
      databaseSuite("integration"),
      databaseSuite("api"),
      databaseSuite("security"),
    ],
  },
});
