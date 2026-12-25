import { z } from "zod";
import { ok, readJson, route } from "@/lib/http";
import { confirmCheckout } from "@/modules/subscription/service";

const schema = z.object({
  razorpay_payment_id: z.string().regex(/^pay_\w{1,60}$/),
  razorpay_signature: z.string().regex(/^[0-9a-f]{64}$/),
});

export const POST = route("user", async ({ request, user }) => {
  const input = await readJson(request, schema);
  return ok(await confirmCheckout(user.id, { paymentId: input.razorpay_payment_id, signature: input.razorpay_signature }));
});
