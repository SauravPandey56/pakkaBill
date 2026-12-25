/**
 * Cookie naming, shared with the proxy, which must not load the database code
 * behind the session module. On https the __Host- prefix makes browsers refuse
 * the cookie from subdomains or over http.
 */
export const SESSION_COOKIE = "pb_session";
export const cookieNameFor = (name: string, appUrl: string | undefined) => (appUrl?.startsWith("https://") ? `__Host-${name}` : name);
