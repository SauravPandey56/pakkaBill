import { z } from "zod";
import { clientIp, ok, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { knownDevice, readFlow } from "@/modules/auth/flow-cookie";
import { resendCode } from "@/modules/auth/service";

const schema = z.object({ purpose: z.enum(["REGISTER", "RESET_PASSWORD"]) });

export const POST = route("public", async ({ request }) => {
  await rateLimit(`resend-ip:${clientIp(request)}`, 30, 3600);
  const { purpose } = await readJson(request, schema);
  await resendCode(readFlow(request), purpose, (email) => knownDevice(request, email));
  return ok();
});
