import { z } from "zod";

/** What an admin logs in with. The database checks the same rule. It has no @, so it is never taken for an email. */
export const adminUsername = z.string().trim().toLowerCase()
  .regex(/^[a-z][a-z0-9._-]{3,31}$/, "Use 4 to 32 letters, digits, dots, hyphens or underscores, starting with a letter");

/** Every account needs an email. An admin made with only a username gets one that can never exist (RFC 2606). */
const NO_EMAIL = "@admin.invalid";
export const placeholderEmail = (id: string) => id + NO_EMAIL;
export const hasEmail = (email: string) => !email.endsWith(NO_EMAIL);

/** What to call an account on screen. */
export const accountLabel = (user: { email: string; adminUsername: string | null }) => (hasEmail(user.email) ? user.email : user.adminUsername ?? "No email");
