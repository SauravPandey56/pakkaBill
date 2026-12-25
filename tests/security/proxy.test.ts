import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "@/proxy";

const visit = (path: string, cookie?: string) => proxy(new NextRequest(`http://internal:3000${path}`, { headers: cookie ? { cookie } : {} }));
afterEach(() => vi.unstubAllEnvs());

describe("proxy", () => {
  it.each([["http://localhost:3000", "pb_session"], ["https://bills.example", "__Host-pb_session"]])("on %s lets %s through and redirects without it", (appUrl, name) => {
    vi.stubEnv("APP_URL", appUrl);
    expect(visit("/dashboard", `${name}=token`).headers.get("location")).toBeNull();
    const response = visit("/dashboard/invoices?q=mehta");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${appUrl}/login?next=%2Fdashboard%2Finvoices%3Fq%3Dmehta`);
  });
  it("does not accept the unprefixed cookie on https", () => {
    vi.stubEnv("APP_URL", "https://bills.example");
    expect(visit("/dashboard", "pb_session=token").status).toBe(307);
  });
  it("leaves public pages alone and gives signed-in pages a fresh nonce", () => {
    expect(visit("/pricing").headers.get("location")).toBeNull();
    const policy = () => visit("/login").headers.get("content-security-policy")!;
    expect(policy()).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(policy()).not.toBe(policy());
  });
  // PB-32: Next.js decodes an address before choosing the page, so this has to as well.
  it.each(["/%6Cogin", "/%64ashboard", "/%61dmin/x", "/regis%74er", "/dashboard%2Finvoices", "/%"])("gives %s the strict policy too", (path) => {
    expect(visit(path, "pb_session=token").headers.get("content-security-policy")).toMatch(/script-src 'self' 'nonce-[^']+'/);
  });
  it("asks for a login at an encoded dashboard address", () => {
    expect(visit("/%64ashboard").headers.get("location")).toContain("/login?next=");
  });
  it("covers every page address, whatever it ends in", () => {
    const covered = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
    for (const path of ["/", "/dashboard", "/dashboard/invoices/abc.png", "/admin/x/users.svg", "/login.txt"]) expect(covered(path), path).toBe(true);
    for (const path of ["/robots.txt", "/icon.svg", "/_next/static/chunk.js", "/api/invoices"]) expect(covered(path), path).toBe(false);
  });
});
