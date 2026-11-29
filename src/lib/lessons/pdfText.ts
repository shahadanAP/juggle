/**
 * The text of a PDF, read in this browser with pdf.js. Nothing is uploaded. pdf.js loads only when
 * a lesson is read, so the rest of the app stays small.
 */

/** Pages read from one file; longer files are measured from these and scaled up. */
export const MAX_PAGES_READ = 120;

export interface PdfText {
  /** Text of each page read, in order. */
  pages: string[];
  totalPages: number;
}

export async function pdfText(bytes: Uint8Array, maxPages = MAX_PAGES_READ): Promise<PdfText> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // Text only: no forms, no fonts loaded into the page.
  const task = pdfjs.getDocument({ data: bytes, enableXfa: false, disableFontFace: true });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    const count = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= count; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
          .join('')
          .replace(/[ \t]+/g, ' ')
          .trim(),
      );
      page.cleanup();
    }
    return { pages, totalPages: doc.numPages };
  } finally {
    void task.destroy();
  }
}
