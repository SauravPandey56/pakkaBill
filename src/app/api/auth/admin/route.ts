import { notFound } from "@/lib/errors";
import { clientIp, readJson, route } from "@/lib/http";
import { knownDevice, signInResponse } from "@/modules/auth/flow-cookie";
import { adminLoginSchema } from "@/modules/auth/schema";
import { loginAdmin } from "@/modules/auth/service";
import { isAdminAddress } from "@/modules/auth/session";

/** The only login for an admin who has a username. The secret address is one more hurdle: the username and password decide. */
export const POST = route("public", async ({ request }) => {
  const { key, username, password } = await readJson(request, adminLoginSchema);
  if (!isAdminAddress(key)) throw notFound();
  return signInResponse(request, await loginAdmin(username, password, clientIp(request), knownDevice(request, username)));
});
