import { execFileSync } from "node:child_process";
import pg from "pg";
import type { TestProject } from "vitest/node";

/** Applies the real migrations to an empty database, then copies it once per worker. */
export default async function setup(project: TestProject) {
  const url = new URL(project.config.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  if (!/^pakka_test_[a-z0-9]+$/.test(name)) throw new Error(`Refusing to reset a database called ${name}`);
  const server = new URL(url);
  server.pathname = "/postgres";
  const client = new pg.Client({ connectionString: server.href });
  const recreate = async (database: string, from = "") => {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${database}" ${from}`);
  };
  await client.connect();
  await recreate(name);
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url.href }, stdio: "pipe",
  });
  for (let worker = 1; worker <= Number(project.vitest.config.maxWorkers); worker++) await recreate(`${name}_${worker}`, `TEMPLATE "${name}"`);
  await client.end();
}
