import { parentPort } from "node:worker_threads";
import { renderLineDocument, renderReceipt } from "./document";
import type { PdfJob } from "./render";

/** Runs in its own thread. Draws one document at a time and posts the file, or only the reason it failed. */
parentPort?.on("message", async (job: PdfJob) => {
  try {
    const bytes = job.kind === "RECEIPT" ? await renderReceipt(job.view, job.options) : await renderLineDocument(job.view, job.options);
    parentPort!.postMessage({ bytes: new Uint8Array(bytes) });
  } catch (error) {
    parentPort!.postMessage({ error: error instanceof Error ? error.message : "unknown error" });
  }
});
