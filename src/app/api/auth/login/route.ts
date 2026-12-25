import { clientIp, readJson, route } from "@/lib/http";
import { knownDevice, signInResponse } from "@/modules/auth/flow-cookie";
import { loginSchema } from "@/modules/auth/schema";
import { login } from "@/modules/auth/service";

export const POST = route("public", async ({ request }) => {
  const { email, password } = await readJson(request, loginSchema);
  return signInResponse(request, await login(email, password, clientIp(request), knownDevice(request, email)));
});
