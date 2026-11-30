/**
 * The text of a PDF, read in this browser with pdf.js. Nothing is uploaded. pdf.js loads only when
 * a lesson is read, so the rest of the app stays small.
 */

import type { PDFDocumentProxy } from 'pdfjs-dist';

/** Pages read from one file; longer files are measured from these and scaled up. */
export const MAX_PAGES_READ = 120;

export interface PdfText {
  /** Text of each page read, in order. */
  pages: string[];
  totalPages: number;
}

/** Pages asked of the pdf.js worker at once: keeps it busy without holding many pages in memory. */
const PAGES_IN_FLIGHT = 4;

/** One page's text, with the page's resources released as soon as it has been read. */
async function readPage(doc: PDFDocumentProxy, n: number): Promise<string> {
  const page = await doc.getPage(n);
  try {
    const content = await page.getTextContent();
    return content.items
      .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();
  } finally {
    page.cleanup();
  }
}

export async function pdfText(bytes: Uint8Array, maxPages = MAX_PAGES_READ): Promise<PdfText> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // Text only: no forms, no fonts loaded into the page.
  const task = pdfjs.getDocument({ data: bytes, enableXfa: false, disableFontFace: true });
  try {
    // Inside the try, so a damaged or protected file still shuts its worker down.
    const doc = await task.promise;
    const count = Math.min(doc.numPages, maxPages);
    const pages: string[] = new Array<string>(count);
    // A few pages at a time instead of one round trip to the worker per page; order is kept.
    for (let first = 1; first <= count; first += PAGES_IN_FLIGHT) {
      const last = Math.min(count, first + PAGES_IN_FLIGHT - 1);
      const batch = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => readPage(doc, first + i)));
      batch.forEach((text, i) => (pages[first - 1 + i] = text));
    }
    return { pages, totalPages: doc.numPages };
  } finally {
    void task.destroy();
  }
}
