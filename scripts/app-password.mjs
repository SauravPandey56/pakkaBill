// The app's own password hashing and username rule, for scripts that run outside Next.js.
import module from "node:module";

if (!module.registerHooks || !process.features.typescript) {
  console.error(`This command needs Node 22.18 or newer. This is ${process.version}.`);
  process.exit(1);
}
// "server-only" is a marker that only Next.js understands.
module.registerHooks({
  resolve(name, context, next) {
    if (name === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    const found = next(name, context);
    return found.url.endsWith(".ts") ? { ...found, format: "module-typescript" } : found;
  },
});
export const { hashPassword } = await import("../src/modules/auth/password.ts");
export const { adminUsername, placeholderEmail } = await import("../src/modules/auth/admin-username.ts");
