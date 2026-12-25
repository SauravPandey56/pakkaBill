import "server-only";
import { Worker } from "node:worker_threads";
import type { DocumentView, ReceiptView } from "@/modules/documents/view";
import { AppError } from "@/lib/errors";
import type { PdfOptions } from "./document";

export type PdfJob =
  | { kind: "LINES"; view: DocumentView; options: PdfOptions }
  | { kind: "RECEIPT"; view: ReceiptView; options: Pick<PdfOptions, "watermark" | "brandColor" | "logo" | "signature"> };

/** Twice the longest document the forms accept takes. */
const TIMEOUT_MS = 30_000;
const THREADS = 2;
/** For each of the two queues below. */
const MAX_WAITING = 10;

const idle: Worker[] = [];
/** People with an account go first, so visitors using the free tools cannot keep them waiting. */
const waiting: Record<"account" | "visitor", ((worker: Worker) => void)[]> = { account: [], visitor: [] };
const nextInLine = () => waiting.account.shift() ?? waiting.visitor.shift();
let started = 0;

function start(): Worker {
  started++;
  const worker = new Worker(new URL("./worker.ts", import.meta.url));
  // An idle thread must not keep the server from shutting down.
  worker.unref();
  return worker;
}

async function take(queue: ((worker: Worker) => void)[]): Promise<Worker> {
  const free = idle.pop() ?? (started < THREADS ? start() : undefined);
  if (free) return free;
  if (queue.length >= MAX_WAITING) throw new AppError(503, "PDF_BUSY", "Many PDFs are being made right now. Try again in a moment.", undefined, { "Retry-After": "10" });
  return new Promise((resolve) => queue.push(resolve));
}

function give(worker: Worker): void {
  const next = nextInLine();
  if (next) next(worker);
  else idle.push(worker);
}

function replace(broken: Worker): void {
  void broken.terminate();
  started--;
  const next = nextInLine();
  if (next) next(start());
}

/**
 * Draws a PDF outside the main thread. A long invoice takes seconds to lay out, and on the
 * main thread every other visitor would wait for it.
 */
export async function renderPdf(job: PdfJob, visitor: boolean): Promise<Buffer> {
  const worker = await take(waiting[visitor ? "visitor" : "account"]);
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void, healthy: boolean) => {
      clearTimeout(timer);
      // By name: without one, Node's own listeners go too and the thread never answers again.
      for (const event of ["message", "error", "exit"]) worker.removeAllListeners(event);
      if (healthy) give(worker);
      else replace(worker);
      settle();
    };
    const fail = (reason: string) => () => {
      console.error("PDF failed:", reason);
      reject(new AppError(500, "PDF_FAILED", "We could not make this PDF. Try again, and shorten very long text if it keeps failing."));
    };
    const timer = setTimeout(() => finish(fail("took too long"), false), TIMEOUT_MS);
    worker.once("message", ({ bytes, error }: { bytes?: Uint8Array; error?: string }) =>
      finish(bytes ? () => resolve(Buffer.from(bytes)) : fail(error ?? "no file"), true));
    worker.once("error", (error) => finish(fail(error.message), false));
    worker.once("exit", () => finish(fail("the thread stopped"), false));
    worker.postMessage(job);
  });
}
