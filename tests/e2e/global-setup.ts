import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { ADMIN_ROUTE_SECRET, APP_URL, CONTROL_URL, DATABASE_SERVER, DATABASE_URL, FIRST_ADMIN, RAZORPAY_PORT } from "./environment";

/** Makes the first admin as the README says, from an .env in a folder of its own. */
function bootstrapAdmin() {
  const cwd = mkdtempSync(path.join(tmpdir(), "pakka-e2e-"));
  const file = path.join(cwd, ".env");
  try {
    writeFileSync(file, `ADMIN_BOOTSTRAP_USERNAME="${FIRST_ADMIN.username}"\nADMIN_BOOTSTRAP_PASSWORD="${FIRST_ADMIN.password}"\n`);
    execFileSync(process.execPath, [path.resolve("scripts/bootstrap-admin.mjs")], { cwd, env: { ...process.env, DATABASE_URL, ADMIN_ROUTE_SECRET }, stdio: "pipe" });
    if (readFileSync(file, "utf8") !== 'ADMIN_BOOTSTRAP_USERNAME=""\nADMIN_BOOTSTRAP_PASSWORD=""\n') throw new Error("The bootstrap left its credentials in .env.");
  } finally {
    rmSync(cwd, { recursive: true });
  }
}

export default async function globalSetup() {
  if (!existsSync(".next/BUILD_ID")) throw new Error("No production build found. Run `npm run build` first.");

  const admin = new pg.Client({ connectionString: `${DATABASE_SERVER}/postgres` });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS "pakka_test_e2e" WITH (FORCE)');
  await admin.query('CREATE DATABASE "pakka_test_e2e"');
  await admin.end();
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL }, stdio: "pipe" });
  bootstrapAdmin();

  const razorpay = new FakeRazorpay();
  const RAZORPAY_API_BASE = await razorpay.start(RAZORPAY_PORT);
  const control = createServer((request, response) => {
    const url = new URL(request.url!, CONTROL_URL);
    if (url.pathname.startsWith("/refund/")) {
      const amount = Number(url.searchParams.get("amount")) || undefined;
      const event = razorpay.webhook("refund.processed", razorpay.refund(url.pathname.slice(8), { amount }));
      void fetch(`${APP_URL}/api/webhooks/razorpay`, { method: "POST", body: event.raw, headers: event.headers }).then(async (answer) => response.writeHead(answer.status).end(await answer.text()), () => response.writeHead(500).end());
      return;
    }
    const { payment, signature } = razorpay.charge(url.pathname.slice(1), { status: url.searchParams.get("status") ?? "captured" });
    response.end(JSON.stringify({ paymentId: payment.id, signature }));
  });
  await new Promise<void>((resolve) => control.listen(Number(new URL(CONTROL_URL).port), "127.0.0.1", resolve));

  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", new URL(APP_URL).port], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env, NODE_ENV: "production", ADMIN_ROUTE_SECRET, APP_URL, DATABASE_URL, RAZORPAY_API_BASE,
      AUTH_SECRET: "e2e-secret-that-is-long-enough-for-validation", MAIL_TRANSPORT: "file", SUPPORT_EMAIL: "support@pakka.test",
      GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
      RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: razorpay.keySecret, RAZORPAY_PLAN_ID: "plan_premium", RAZORPAY_WEBHOOK_SECRET: razorpay.webhookSecret,
    },
  });
  const stop = async () => {
    app.kill();
    control.close();
    await razorpay.stop();
  };
  for (let attempt = 0; attempt < 60; attempt++) {
    if (app.exitCode !== null) break;
    if (await fetch(`${APP_URL}/robots.txt`).then((response) => response.ok, () => false)) return stop;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error("The app did not start for the end-to-end tests.");
}
