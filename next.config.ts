import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The admin address holds a secret, so "next dev" must not print it.
  logging: { incomingRequests: { ignore: [/^\/admin\//] } },
  // The PDF renderer reads its fonts from disk at run time.
  outputFileTracingIncludes: { "/api/**": ["./src/assets/fonts/*.ttf"] },
  // Turbopack's Node WASM loader ([turbopack-wasm]/node/loadWasm.ts) uses a dynamic
  // path.resolve() that over-traces unrelated dev/CLI packages and their .wasm files.
  // Keep src/generated/prisma/internal/query_compiler_fast_bg.wasm and all runtime deps.
  outputFileTracingExcludes: {
    "/*": [
      "./node_modules/prisma/**/*",
      "./node_modules/@prisma/dev/**/*",
      "./node_modules/@electric-sql/**/*",
      "./node_modules/@dimforge/**/*",
      "./node_modules/@tailwindcss/**/*",
      "./node_modules/tailwindcss/**/*",
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/playwright/**/*",
      "./node_modules/playwright-core/**/*",
      "./node_modules/@playwright/**/*",
      "./node_modules/jsdom/**/*",
      "./node_modules/vitest/**/*",
      "./node_modules/@vitest/**/*",
      "./node_modules/eslint/**/*",
      "./node_modules/@eslint/**/*",
      "./node_modules/@typescript-eslint/**/*",
      "./node_modules/@testing-library/**/*",
      "./node_modules/typescript/**/*",
      "./node_modules/wrangler/**/*",
      "./node_modules/miniflare/**/*",
      "./node_modules/workerd/**/*",
      "./node_modules/@cloudflare/**/*",
      "./node_modules/esbuild/**/*",
      "./node_modules/@esbuild/**/*",
      "./node_modules/@ast-grep/**/*",
      "./node_modules/@rolldown/**/*",
      "./node_modules/lightningcss*/**/*",
      "./node_modules/@napi-rs/**/*",
      "./node_modules/@aws-sdk/**/*",
      "./node_modules/@next/swc-*/**/*",
      "./node_modules/@next/eslint-plugin-next/**/*",
      "./node_modules/three/examples/jsm/libs/basis/**/*",
      "./node_modules/three/examples/jsm/libs/draco/**/*",
      "./node_modules/next/dist/compiled/@mswjs/**/*",
      "./node_modules/next/dist/compiled/source-map08/**/*",
    ],
    "next-server": [
      "./node_modules/prisma/**/*",
      "./node_modules/@prisma/dev/**/*",
      "./node_modules/@electric-sql/**/*",
      "./node_modules/@dimforge/**/*",
      "./node_modules/@tailwindcss/**/*",
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/playwright/**/*",
      "./node_modules/playwright-core/**/*",
      "./node_modules/wrangler/**/*",
      "./node_modules/miniflare/**/*",
      "./node_modules/workerd/**/*",
      "./node_modules/@cloudflare/**/*",
    ],
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        // Razorpay may open a bank's page in a popup that has to report back.
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
};
export default config;

if (process.env.NODE_ENV === "development") {
  void import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());
}
