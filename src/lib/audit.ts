import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "./db";

/** Append-only trail for billing and admin actions. Pass the transaction so the entry and the change commit together. */
export async function audit(db: Db, entry: { actorId?: string | null; action: string; targetType: string; targetId: string; metadata?: Prisma.InputJsonValue }): Promise<void> {
  await db.auditLog.create({ data: entry });
}
