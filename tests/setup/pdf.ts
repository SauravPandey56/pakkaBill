import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PdfText { pages: string[]; text: string; width: number; height: number; outside: number }

/** Reads a PDF back with an independent library. `outside` counts text drawn beyond the page box. */
export async function readPdf(bytes: Uint8Array): Promise<PdfText> {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages: string[] = [];
  let outside = 0;
  let size = { width: 0, height: 0 };
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    size = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const runs = items.filter((run) => "str" in run);
    for (const run of runs) {
      const [a, , , , x, y] = run.transform as number[];
      const upright = Math.abs(a!) > 0 && run.transform[1] === 0;
      if (upright && run.str.trim() && (x! < -0.5 || x! + run.width > size.width + 0.5 || y! < 0 || y! > size.height)) outside++;
    }
    pages.push(runs.map((run) => run.str + (run.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " "));
  }
  return { pages, text: pages.join("\n"), width: size.width, height: size.height, outside };
}
