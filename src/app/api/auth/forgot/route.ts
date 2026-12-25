import { clientIp, ok, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { knownDevice, setFlow } from "@/modules/auth/flow-cookie";
import { forgotSchema } from "@/modules/auth/schema";
import { beginPasswordReset } from "@/modules/auth/service";

export const POST = route("public", async ({ request }) => {
  await rateLimit(`forgot-ip:${clientIp(request)}`, 20, 3600);
  const { email } = await readJson(request, forgotSchema);
  const response = ok({ ok: true }, 202);
  setFlow(response, await beginPasswordReset(email, knownDevice(request, email)));
  return response;
});
