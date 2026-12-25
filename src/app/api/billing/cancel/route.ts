import { ok, route } from "@/lib/http";
import { cancelSubscription } from "@/modules/subscription/service";

export const POST = route("user", async ({ user }) => ok(await cancelSubscription(user.id)));
