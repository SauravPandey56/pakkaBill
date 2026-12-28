import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfJob } from "@/modules/pdf/render";

const mockGetCloudflareContext = vi.fn();
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (...args: unknown[]) => mockGetCloudflareContext(...args),
}));

const mockFontRegister = vi.fn();
const mockFontHyphenation = vi.fn();
vi.mock("@react-pdf/renderer", () => ({
  Document: ({ children }: { children?: unknown }) => children,
  Page: ({ children }: { children?: unknown }) => children,
  View: ({ children }: { children?: unknown }) => children,
  Text: ({ children }: { children?: unknown }) => children,
  Image: () => null,
  StyleSheet: { create: <T,>(styles: T) => styles },
  Font: {
    register: (...args: unknown[]) => mockFontRegister(...args),
    registerHyphenationCallback: (...args: unknown[]) => mockFontHyphenation(...args),
  },
  renderToBuffer: vi.fn(async () => Buffer.from("%PDF-1.4")),
}));

/** Minimal valid PNG header with given width/height in IHDR. */
function makePng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const originalUserAgentDescriptor = Object.getOwnPropertyDescriptor(globalThis.navigator, "userAgent");
function setUserAgent(value: string) {
  Object.defineProperty(globalThis.navigator, "userAgent", { value, configurable: true });
}

const baseEnv = {
  NODE_ENV: "test",
  APP_URL: "https://pakkabill.example.com",
  AUTH_SECRET: "a".repeat(48),
  MAIL_TRANSPORT: "resend",
  MAIL_FROM: "PakkaBill <no-reply@example.com>",
  RESEND_API_KEY: "re_test_key_123",
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mockGetCloudflareContext.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const [k, v] of Object.entries(baseEnv)) process.env[k] = v;
});

afterEach(() => {
  if (originalUserAgentDescriptor) {
    Object.defineProperty(globalThis.navigator, "userAgent", originalUserAgentDescriptor);
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.RESEND_API_KEY;
  delete process.env.MAIL_TRANSPORT;
});

describe("isCloudflareWorkers", () => {
  it("returns false in Node.js and true for Cloudflare-Workers userAgent", async () => {
    const { isCloudflareWorkers } = await import("@/lib/runtime");
    expect(isCloudflareWorkers()).toBe(false);
    setUserAgent("Cloudflare-Workers");
    expect(isCloudflareWorkers()).toBe(true);
  });
});

describe("Resend mail transport and waitUntil", () => {
  it("validates resend transport in env()", async () => {
    const { env, resetEnvCache } = await import("@/lib/env");
    resetEnvCache();
    expect(env().MAIL_TRANSPORT).toBe("resend");
    expect(env().RESEND_API_KEY).toBe("re_test_key_123");
  });

  it("posts JSON payload to Resend API with bearer token and reply_to", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { resetEnvCache } = await import("@/lib/env");
    resetEnvCache();
    const { sendMail } = await import("@/modules/mail/send");

    await sendMail({
      to: "user@example.com",
      subject: "Hello",
      text: "Body text",
      html: "<p>Body text</p>",
      replyTo: "reply@example.com",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key_123");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "PakkaBill <no-reply@example.com>",
      to: ["user@example.com"],
      subject: "Hello",
      text: "Body text",
      html: "<p>Body text</p>",
      reply_to: "reply@example.com",
    });
  });

  it("maps Resend HTTP errors to MAIL_FAILED without leaking secrets", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("rate limited", { status: 429 })));
    const { resetEnvCache } = await import("@/lib/env");
    resetEnvCache();
    const { sendMail } = await import("@/modules/mail/send");

    await expect(sendMail({ to: "user@example.com", subject: "OTP", text: "123456", html: "123456" }))
      .rejects.toMatchObject({ status: 502, code: "MAIL_FAILED" });
    expect(console.error).toHaveBeenCalledWith("Email delivery failed", "Resend responded with HTTP 429");
  });

  it("registers background email promise with Cloudflare ctx.waitUntil", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const waitUntil = vi.fn();
    mockGetCloudflareContext.mockReturnValue({ ctx: { waitUntil } });

    const { resetEnvCache } = await import("@/lib/env");
    resetEnvCache();
    const { sendInBackground } = await import("@/modules/mail/send");

    sendInBackground({ to: "user@example.com", subject: "Hi", text: "text", html: "<p>text</p>" });
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await (waitUntil.mock.calls[0]![0] as Promise<void>);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Cloudflare Images upload path", () => {
  it("parses PNG IHDR dimensions and rejects invalid buffers", async () => {
    const { readPngDimensions } = await import("@/modules/business/service");
    expect(readPngDimensions(makePng(320, 180))).toEqual({ width: 320, height: 180 });
    expect(readPngDimensions(Buffer.from("<svg></svg>"))).toBeNull();
    expect(readPngDimensions(makePng(0, 100))).toBeNull();
    expect(readPngDimensions(Buffer.alloc(10))).toBeNull();
  });

  it("uses IMAGES binding in Cloudflare Workers and returns output IHDR dimensions", async () => {
    setUserAgent("Cloudflare-Workers");
    const outputPng = makePng(800, 400);
    const info = vi.fn(async () => ({ format: "image/png", fileSize: 100, width: 1600, height: 800 }));
    const output = vi.fn(async () => ({ response: () => new Response(new Uint8Array(outputPng)) }));
    const transform = vi.fn(() => ({ output }));
    const input = vi.fn(() => ({ transform }));
    mockGetCloudflareContext.mockResolvedValue({ env: { IMAGES: { info, input } } });

    const { sanitizeImage } = await import("@/modules/business/service");
    const result = await sanitizeImage(makePng(1600, 800));

    expect(info).toHaveBeenCalledTimes(1);
    expect(transform).toHaveBeenCalledWith({ width: 800, height: 400, fit: "scale-down" });
    expect(output).toHaveBeenCalledWith({ format: "image/png" });
    expect(result.width).toBe(800);
    expect(result.height).toBe(400);
    expect(result.bytes.byteLength).toBe(outputPng.byteLength);
  });

  it("rejects images exceeding pixel limit in Cloudflare Workers", async () => {
    setUserAgent("Cloudflare-Workers");
    const info = vi.fn(async () => ({ format: "image/png", fileSize: 100, width: 10000, height: 10000 }));
    const input = vi.fn();
    mockGetCloudflareContext.mockResolvedValue({ env: { IMAGES: { info, input } } });

    const { sanitizeImage } = await import("@/modules/business/service");
    await expect(sanitizeImage(makePng(100, 100))).rejects.toMatchObject({ status: 422, code: "BAD_IMAGE" });
    expect(input).not.toHaveBeenCalled();
  });
});

describe("PDF fonts and rendering in Cloudflare Workers", () => {
  it("loads Anek Devanagari fonts from ASSETS as base64 data URLs once", async () => {
    setUserAgent("Cloudflare-Workers");
    const fakeFont = new Uint8Array([0, 1, 0, 0]);
    const assetsFetch = vi.fn(async () => new Response(fakeFont, { status: 200 }));
    mockGetCloudflareContext.mockResolvedValue({ env: { ASSETS: { fetch: assetsFetch } } });

    const { ensureFontsRegistered } = await import("@/modules/pdf/document");
    await ensureFontsRegistered();
    await ensureFontsRegistered();

    expect(assetsFetch).toHaveBeenCalledTimes(3);
    expect(mockFontRegister).toHaveBeenCalledTimes(1);
    const registration = mockFontRegister.mock.calls[0]![0] as { family: string; fonts: { src: string; fontWeight: number }[] };
    expect(registration.family).toBe("Anek");
    expect(registration.fonts.map((f) => f.fontWeight)).toEqual([400, 600, 800]);
    for (const font of registration.fonts) {
      expect(font.src).toBe("data:font/ttf;base64,AAEAAA==");
    }
  });

  it("renders PDFs in-process in Cloudflare Workers without worker_threads", async () => {
    setUserAgent("Cloudflare-Workers");
    const fakeFont = new Uint8Array([0, 1, 0, 0]);
    mockGetCloudflareContext.mockResolvedValue({
      env: { ASSETS: { fetch: vi.fn(async () => new Response(fakeFont, { status: 200 })) } },
    });

    const { renderPdf } = await import("@/modules/pdf/render");
    const job = {
      kind: "RECEIPT",
      view: {
        number: "R-1",
        date: "2026-12-28",
        amount: "₹100",
        words: "One hundred rupees",
        seller: { name: "Acme", lines: [] },
        customer: { name: "Buyer", lines: [] },
        rows: [],
        notes: "",
        signatory: { forName: "Acme", name: "Owner" },
      },
      options: { watermark: true },
    } as unknown as PdfJob;

    const bytes = await renderPdf(job, true);
    expect(bytes.toString("ascii")).toBe("%PDF-1.4");
  });
});
