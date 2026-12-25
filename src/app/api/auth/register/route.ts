import { clientIp, ok, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { setFlow } from "@/modules/auth/flow-cookie";
import { registerSchema } from "@/modules/auth/schema";
import { beginRegistration } from "@/modules/auth/service";

export const POST = route("public", async ({ request }) => {
  await rateLimit(`register-ip:${clientIp(request)}`, 20, 3600);
  const flow = await beginRegistration(await readJson(request, registerSchema));
  const response = ok({ ok: true }, 202);
  setFlow(response, flow);
  return response;
});
