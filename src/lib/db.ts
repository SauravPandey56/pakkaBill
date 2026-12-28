import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaUrl?: string;
};

// One real PrismaClient per Cloudflare Workers ExecutionContext so TCP sockets
// are never shared across requests, while parallel queries in one request share it.
const requestClients = new WeakMap<object, PrismaClient>();

function createClient(connectionString: string, hyperdrive: boolean): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg(hyperdrive ? { connectionString, maxUses: 1 } : { connectionString }),
  });
}

function getLocalClient(): PrismaClient | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;
  if (globalForPrisma.prisma && globalForPrisma.prismaUrl === connectionString) {
    return globalForPrisma.prisma;
  }
  const client = createClient(connectionString, false);
  // Hot reload re-evaluates modules; keep one pool in Node.js environments.
  globalForPrisma.prisma = client;
  globalForPrisma.prismaUrl = connectionString;
  return client;
}

async function getHyperdriveClient(): Promise<PrismaClient | null> {
  let cf: Awaited<ReturnType<typeof getCloudflareContext>>;
  try {
    cf = await getCloudflareContext({ async: true });
  } catch {
    // Not running inside a Cloudflare Workers request context.
    return null;
  }
  const connectionString = cf.env.HYPERDRIVE?.connectionString;
  if (!connectionString) return null;
  const ctxKey = typeof cf.ctx === "object" && cf.ctx !== null ? cf.ctx : null;
  if (ctxKey) {
    const cached = requestClients.get(ctxKey);
    if (cached) return cached;
  }
  const client = createClient(connectionString, true);
  if (ctxKey) requestClients.set(ctxKey, client);
  return client;
}

/**
 * Returns a real PrismaClient for the current execution context.
 * - In Cloudflare Workers production, resolves env.HYPERDRIVE.connectionString via
 *   getCloudflareContext({ async: true }) and caches the client per ExecutionContext.
 * - In local development and tests, uses process.env.DATABASE_URL with a singleton pool.
 * Never call this during static prerendering.
 */
export async function getDb(): Promise<PrismaClient> {
  if (process.env.NODE_ENV === "production") {
    const hyperdrive = await getHyperdriveClient();
    if (hyperdrive) return hyperdrive;
    const local = getLocalClient();
    if (local) return local;
  } else {
    const local = getLocalClient();
    if (local) return local;
    const hyperdrive = await getHyperdriveClient();
    if (hyperdrive) return hyperdrive;
  }
  throw new Error("Database connection is not configured. Bind HYPERDRIVE in Cloudflare or set DATABASE_URL.");
}

/** Disconnects the local Node.js singleton PrismaClient if initialized. */
export async function disconnectDb(): Promise<void> {
  const client = globalForPrisma.prisma;
  globalForPrisma.prisma = undefined;
  globalForPrisma.prismaUrl = undefined;
  if (client) await client.$disconnect();
}

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

/** The fields of the unique constraint that failed, or null for any other error. */
export function uniqueViolation(error: unknown): string | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return null;
  return JSON.stringify(error.meta ?? {});
}
