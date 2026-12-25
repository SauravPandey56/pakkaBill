export const APP_URL = "http://localhost:3100";
export const RAZORPAY_PORT = 3199;
/** Lets a test decide what the stand-in for Razorpay does with a payment. */
export const CONTROL_URL = "http://127.0.0.1:3198";
export const DATABASE_SERVER = process.env.TEST_DATABASE_SERVER ?? "postgresql://pakka:pakka_local_dev@127.0.0.1:5442";
export const DATABASE_URL = `${DATABASE_SERVER}/pakka_test_e2e`;
/** Made-up values for the test server. global-setup makes this admin with npm run admin:bootstrap. */
export const ADMIN_ROUTE_SECRET = "e2e-admin-route-0123456789abcdefghij";
export const ADMIN_PATH = `/admin/${ADMIN_ROUTE_SECRET}`;
export const FIRST_ADMIN = { username: "first.admin@pakka.test", password: "e2e bootstrap pass phrase" };
