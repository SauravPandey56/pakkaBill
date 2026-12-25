/** What the login and settings pages say when Google sign-in comes back with an error code. */
export const GOOGLE_ERRORS: Record<string, string> = {
  LOGIN_AGAIN: "To protect your account, log out and log in again first. Then connect Google within 15 minutes.",
  BAD_STATE: "That sign-in took too long or was started in another window. Try again.",
  GOOGLE_UNVERIFIED: "Google has not verified that email address. Verify it with Google, or use your email and password.",
  LINK_REQUIRED: "That email already has an account here. Log in with your password, then connect Google under Settings.",
  GOOGLE_IN_USE: "That Google account is connected to a different account.",
  GOOGLE_NOT_ALLOWED: "Google cannot be used with that account.",
  SUSPENDED: "This account is suspended. Contact support.",
  GOOGLE_FAILED: "Google sign-in did not finish. Try again.",
};
