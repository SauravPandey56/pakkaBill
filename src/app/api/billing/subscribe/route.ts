import { ok, route } from "@/lib/http";
import { beginSubscription } from "@/modules/subscription/service";

export const POST = route("user", async ({ user }) => ok({ ...(await beginSubscription(user.id)), email: user.email, name: user.name }));
