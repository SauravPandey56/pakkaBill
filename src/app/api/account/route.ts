import { getDb } from "@/lib/db";
import { ok, readJson, route } from "@/lib/http";
import { accountSchema } from "@/modules/auth/schema";

export const PATCH = route("user", async ({ request, user }) => {
  const data = await readJson(request, accountSchema);
  const db = await getDb();
  await db.user.update({ where: { id: user.id }, data });
  return ok();
});
