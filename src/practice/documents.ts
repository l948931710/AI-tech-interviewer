export const ACCEPTED_FILES = '.pdf,.docx,.txt,.md,.markdown';
export const MAX_DOCUMENT_CHARS = 60000;
const MAX_BYTES = 10 * 1024 * 1024;

class DocumentError extends Error {}

async function pdfText(data: Uint8Array) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data, disableFontFace: true, useWorkerFetch: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > 50) throw new DocumentError('Use a PDF of up to 50 pages or paste the relevant sections.');
    const pages = [];
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index);
      const { items } = await page.getTextContent();
      let result = '';
      for (const item of items) {
        if (!('str' in item)) continue;
        // PDF.js supplies spacing. A single word may span font runs
        // (for example a ligature followed by the rest of the word).
        result += item.str;
        if (item.hasEOL) result += '\n';
      }
      pages.push(result.trim());
      page.cleanup();
    }
    return pages.join('\n\n');
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new DocumentError('This PDF needs a password. Choose an unlocked copy or paste the text.');
    }
    throw error;
  } finally {
    await task.destroy();
  }
}

async function docxText(data: Uint8Array) {
  const { unzipSync } = await import('fflate');
  // Read only the body. Do not load images, follow links or render document markup.
  const path = 'word/document.xml';
  const xml = unzipSync(data, {
    filter: entry => entry.name === path && entry.originalSize <= MAX_BYTES,
  })[path];
  if (!xml) throw new DocumentError('Couldn’t read this DOCX. Save a new copy in Word or paste the text.');
  const source = new TextDecoder('utf-8', { fatal: true }).decode(xml);
  if (/<!DOCTYPE/i.test(source)) throw new DocumentError('Unsupported DOCX format. Paste the text instead.');
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.querySelector('parsererror')) throw new DocumentError('Couldn’t read the Word document. Try exporting it as a PDF.');
  return Array.from(doc.getElementsByTagNameNS('*', 'p'), paragraph =>
    Array.from(paragraph.getElementsByTagNameNS('*', '*'), node => {
      if (node.localName === 't') return node.textContent;
      if (node.localName === 'tab') return ' ';
      return node.localName === 'br' ? '\n' : '';
    }).join(''),
  ).join('\n');
}

export async function readDocument(file: File): Promise<string> {
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!ACCEPTED_FILES.split(',').includes(extension)) {
    throw new DocumentError('Choose a PDF, DOCX, TXT or Markdown file.');
  }
  if (file.size > MAX_BYTES) throw new DocumentError('Choose a file up to 10 MB or paste the relevant sections.');
  if (!file.size) throw new DocumentError('This file is empty. Choose another file or paste the text.');
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    const raw = extension === '.pdf' ? await pdfText(data) : extension === '.docx' ? await docxText(data) :
      new TextDecoder('utf-8', { fatal: true }).decode(data);
    if (raw.includes('\0')) throw new DocumentError('Save the text as UTF-8 or paste it instead.');
    const text = raw.replace(/\r\n?/g, '\n').replace(/[\u200B\uFEFF]/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) {
      throw new DocumentError('No readable text found. For scans, use a searchable PDF or paste the text.');
    }
    if (text.length > MAX_DOCUMENT_CHARS) {
      throw new DocumentError('The document is too long. Paste up to 60,000 characters of relevant text.');
    }
    return text;
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    throw new DocumentError('Couldn’t read this file. Try a different copy or paste the text.');
  }
}
