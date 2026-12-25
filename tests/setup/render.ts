import { renderLineDocument, renderReceipt } from "@/modules/pdf/document";
import type { PdfJob } from "@/modules/pdf/render";

/** Vitest cannot start the bundled worker thread, so its suites draw in place. Playwright covers the thread. */
export const renderPdf = (job: PdfJob): Promise<Buffer> =>
  (job.kind === "RECEIPT" ? renderReceipt(job.view, job.options) : renderLineDocument(job.view, job.options));
