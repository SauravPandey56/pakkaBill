import { clientIp, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { readFlow, signInResponse } from "@/modules/auth/flow-cookie";
import { resetSchema } from "@/modules/auth/schema";
import { completePasswordReset } from "@/modules/auth/service";

export const POST = route("public", async ({ request }) => {
  await rateLimit(`verify-ip:${clientIp(request)}`, 60, 3600);
  const { code, password } = await readJson(request, resetSchema);
  return signInResponse(request, await completePasswordReset(readFlow(request), code, password));
});
