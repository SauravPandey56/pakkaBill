import { ok, route } from "@/lib/http";
import { syncForUser } from "@/modules/subscription/service";

export const POST = route("user", async ({ user }) => ok(await syncForUser(user.id)));
