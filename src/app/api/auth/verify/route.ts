import { clientIp, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { readFlow, signInResponse } from "@/modules/auth/flow-cookie";
import { verifySchema } from "@/modules/auth/schema";
import { completeRegistration } from "@/modules/auth/service";

export const POST = route("public", async ({ request }) => {
  await rateLimit(`verify-ip:${clientIp(request)}`, 60, 3600);
  const { code } = await readJson(request, verifySchema);
  return signInResponse(request, await completeRegistration(readFlow(request), code));
});
