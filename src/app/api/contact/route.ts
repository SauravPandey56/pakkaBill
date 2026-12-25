import { z } from "zod";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { clientIp, ok, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { text } from "@/modules/documents/schema";
import { contactMail, sendMail } from "@/modules/mail/send";

const schema = z.object({
  name: text(80).refine((value) => value.length > 0, "Enter your name"),
  email: z.string().trim().pipe(z.email("Enter a valid email address").max(254)),
  message: text(3000, 200).refine((value) => value.length >= 10, "Write at least 10 characters"),
});

export const POST = route("public", async ({ request }) => {
  await rateLimit(`contact-ip:${clientIp(request)}`, 5, 3600);
  const input = await readJson(request, schema);
  const { SUPPORT_EMAIL } = env();
  // Better than thanking someone for a message nobody will read.
  if (!SUPPORT_EMAIL) throw new AppError(503, "CONTACT_NOT_CONFIGURED", "This form is not connected to an inbox yet, so your message was not sent.");
  await sendMail(contactMail(SUPPORT_EMAIL, input));
  return ok();
});
