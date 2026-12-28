import "server-only";
import { getDb } from "./db";
import { AppError } from "./errors";

/**
 * Fixed-window limiter kept in PostgreSQL, so limits hold across processes.
 * The upsert is a single atomic statement; concurrent callers cannot both slip under the limit.
 * `cost` makes one heavy request count for several.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number, cost = 1): Promise<void> {
  const db = await getDb();
  const [row] = await db.$queryRaw<{ count: number; retry: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, ${cost}::int, (now() AT TIME ZONE 'UTC') + make_interval(secs => ${windowSeconds}::int))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC') THEN ${cost}::int ELSE "RateLimit"."count" + ${cost}::int END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC') THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count", CEIL(EXTRACT(EPOCH FROM "resetAt" - (now() AT TIME ZONE 'UTC')))::int AS "retry"`;
  // Expired rows are swept occasionally instead of by a scheduled job.
  if (Math.random() < 0.01) await db.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" < (now() AT TIME ZONE 'UTC')`;
  if (row && row.count > limit) {
    const seconds = Math.max(1, row.retry);
    const wait = seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
    throw new AppError(429, "RATE_LIMITED", `Too many attempts. Try again in ${wait}.`, undefined, { "Retry-After": String(seconds) });
  }
}
