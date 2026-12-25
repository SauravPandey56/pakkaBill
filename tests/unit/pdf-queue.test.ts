import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PdfJob } from "@/modules/pdf/render";

/** The real queue, timeout and replacement of threads (PB-14, PB-35). Only the thread itself is a stand-in. */
class Thread extends EventEmitter {
  static all: Thread[] = [];
  jobs: string[] = [];
  terminate = vi.fn(async () => 0);
  unref = vi.fn();
  constructor() { super(); Thread.all.push(this); }
  postMessage(job: { name: string }) { this.jobs.push(job.name); }
  finish() { this.emit("message", { bytes: new Uint8Array([1]) }); }
}
vi.mock("node:worker_threads", () => ({ Worker: Thread }));

let renderPdf: (job: PdfJob, visitor: boolean) => Promise<Buffer>;
const draw = (name: string, visitor = false) => renderPdf({ name } as unknown as PdfJob, visitor);
const settled = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(async () => {
  Thread.all = [];
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  ({ renderPdf } = await import("../../src/modules/pdf/render") as unknown as { renderPdf: typeof renderPdf });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("draws two at a time and hands a free thread the next document", async () => {
  const files = ["one", "two", "three"].map((name) => draw(name));
  await settled();
  expect(Thread.all.map((thread) => thread.jobs)).toEqual([["one"], ["two"]]);
  Thread.all[1]!.finish();
  await settled();
  expect(Thread.all.map((thread) => thread.jobs)).toEqual([["one"], ["two", "three"]]);
  Thread.all.forEach((thread) => thread.finish());
  expect((await Promise.all(files)).map((file) => file.length)).toEqual([1, 1, 1]);
});

it("serves people with an account before visitors, and visitors cannot fill the queue", async () => {
  for (const name of ["one", "two"]) void draw(name, true);
  await settled();
  const visitors = Array.from({ length: 12 }, (_, i) => draw(`visitor ${i}`, true).catch((error: { code: string }) => error.code));
  void draw("owner");
  await settled();
  expect((await Promise.all(visitors.slice(10)))).toEqual(["PDF_BUSY", "PDF_BUSY"]);
  Thread.all[0]!.finish();
  await settled();
  expect(Thread.all[0]!.jobs).toEqual(["one", "owner"]);
});

it("stops a document that takes too long and starts a fresh thread for the next one", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const slow = [draw("one"), draw("two")].map((file) => file.catch((error: { code: string }) => error.code));
  void draw("three");
  await settled();
  vi.advanceTimersByTime(30_000);
  expect(await Promise.all(slow)).toEqual(["PDF_FAILED", "PDF_FAILED"]);
  await settled();
  expect(Thread.all.slice(0, 2).every((thread) => thread.terminate.mock.calls.length === 1)).toBe(true);
  expect(Thread.all[2]!.jobs).toEqual(["three"]);
});

it("replaces a thread that crashes", async () => {
  const file = draw("one").catch((error: { code: string }) => error.code);
  await settled();
  Thread.all[0]!.emit("error", new Error("out of memory"));
  expect(await file).toBe("PDF_FAILED");
  void draw("two");
  await settled();
  expect(Thread.all[1]!.jobs).toEqual(["two"]);
});
