import "server-only";
import type { Worker } from "node:worker_threads";
import type { DocumentView, ReceiptView } from "@/modules/documents/view";
import { AppError } from "@/lib/errors";
import { isCloudflareWorkers } from "@/lib/runtime";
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

let workerClassPromise: Promise<typeof Worker> | null = null;
function loadWorkerClass(): Promise<typeof Worker> {
  return (workerClassPromise ??= import("node:worker_threads").then((mod) => mod.Worker));
}

async function start(): Promise<Worker> {
  const WorkerClass = await loadWorkerClass();
  const worker = new WorkerClass(new URL("./worker.ts", import.meta.url));
  // An idle thread must not keep the server from shutting down.
  worker.unref();
  return worker;
}

async function take(queue: ((worker: Worker) => void)[]): Promise<Worker> {
  const free = idle.pop();
  if (free) return free;
  if (started < THREADS) {
    started++;
    try {
      return await start();
    } catch (error) {
      started--;
      throw error;
    }
  }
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
  if (next) {
    started++;
    void start().then(next, () => {
      started--;
    });
  }
}

function pdfFailed(reason: string): AppError {
  console.error("PDF failed:", reason);
  return new AppError(500, "PDF_FAILED", "We could not make this PDF. Try again, and shorten very long text if it keeps failing.");
}

/**
 * In Cloudflare Workers, `node:worker_threads` is unavailable and `@react-pdf/renderer`'s
 * `yoga-layout` dependency uses dynamic WASM compilation blocked by `workerd`.
 * Route Workers requests to the pure-JS `pdfkit` renderer while keeping Node.js worker threads intact.
 */
async function renderInProcess(job: PdfJob): Promise<Buffer> {
  try {
    const { renderLineDocumentPdfKit, renderReceiptPdfKit } = await import("./pdfkit");
    const bytes = job.kind === "RECEIPT"
      ? await renderReceiptPdfKit(job.view, job.options)
      : await renderLineDocumentPdfKit(job.view, job.options);
    return Buffer.from(bytes);
  } catch (error) {
    throw pdfFailed(error instanceof Error ? error.message : "unknown error");
  }
}

/**
 * Draws a PDF outside the main thread in Node.js so other visitors do not wait on layout.
 * Falls back to in-process rendering on Cloudflare Workers where `node:worker_threads` is unsupported.
 */
export async function renderPdf(job: PdfJob, visitor: boolean): Promise<Buffer> {
  if (isCloudflareWorkers()) return renderInProcess(job);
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
    const fail = (reason: string) => () => reject(pdfFailed(reason));
    const timer = setTimeout(() => finish(fail("took too long"), false), TIMEOUT_MS);
    worker.once("message", ({ bytes, error }: { bytes?: Uint8Array; error?: string }) =>
      finish(bytes ? () => resolve(Buffer.from(bytes)) : fail(error ?? "no file"), true));
    worker.once("error", (error) => finish(fail(error.message), false));
    worker.once("exit", () => finish(fail("the thread stopped"), false));
    worker.postMessage(job);
  });
}
