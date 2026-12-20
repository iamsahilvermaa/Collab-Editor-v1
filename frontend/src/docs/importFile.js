// Local file import. We emit plaintext or an explicitly allowed raster image, never source HTML.
export const IMPORT_ACCEPT = '.txt,.md,.markdown,.pdf,.docx,.png,.jpg,.jpeg,.gif,.webp';
const MAX_SOURCE = 15_000_000;
const MAX_IMAGE = 650_000;
const MAX_TEXT = 180_000;
const MAX_PAGES = 120;
const MAX_SCAN_PAGES = 12;
const MAX_PIXELS = 24_000_000;
const WORD = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
const IMAGE_EXT = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp' };

const ascii = (a, n, s) => [...s].every((c, i) => a[n + i] === c.charCodeAt(0));
const le = (a, n, count) => {
  let v = 0;
  for (let i = count - 1; i >= 0; i--) v = v * 256 + a[n + i];
  return v;
};
const be16 = (a, n) => a[n] * 256 + a[n + 1];
const be32 = (a, n) => be16(a, n) * 65536 + be16(a, n + 2);

function rasterDimensions(a, format) {
  if (format === 'png' && a.length >= 33 && a[0] === 0x89 && ascii(a, 1, 'PNG\r\n\x1a\n') &&
      be32(a, 8) === 13 && ascii(a, 12, 'IHDR')) return [be32(a, 16), be32(a, 20)];
  if (format === 'gif' && a.length >= 14 && (ascii(a, 0, 'GIF87a') || ascii(a, 0, 'GIF89a'))) {
    return [le(a, 6, 2), le(a, 8, 2)];
  }
  if (format === 'webp' && a.length >= 26 && ascii(a, 0, 'RIFF') && ascii(a, 8, 'WEBP') &&
      le(a, 4, 4) + 8 <= a.length) {
    if (a.length >= 30 && ascii(a, 12, 'VP8X')) return [le(a, 24, 3) + 1, le(a, 27, 3) + 1];
    if (a.length >= 30 && ascii(a, 12, 'VP8 ') && a[23] === 0x9d && a[24] === 1 && a[25] === 0x2a) {
      return [le(a, 26, 2) & 0x3fff, le(a, 28, 2) & 0x3fff];
    }
    if (ascii(a, 12, 'VP8L') && a[20] === 0x2f) {
      return [(le(a, 21, 2) & 0x3fff) + 1, ((le(a, 22, 3) >> 6) & 0x3fff) + 1];
    }
  }
  if (format === 'jpeg' && a[0] === 0xff && a[1] === 0xd8) {
    let i = 2;
    while (i + 7 < a.length && a[i++] === 0xff) {
      while (a[i] === 0xff) i++;
      const tag = a[i++];
      if (tag === 0xda || tag === 0xd9) break;
      const length = be16(a, i);
      if (!(length >= 2) || i + length > a.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(tag) && length >= 8) {
        return [be16(a, i + 5), be16(a, i + 3)];
      }
      i += length;
    }
  }
  return null;
}

const normalize = (s) => s.replace(/\r\n?/g, '\n').replace(/\f/g, '\n').replace(/^\uFEFF/, '');
function boundedText(text) {
  const normalized = normalize(text);
  if (!normalized.trim()) throw new Error('This file has no editable text.');
  if (/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(normalized)) throw new Error('This file contains unsupported control characters.');
  if (normalized.length > MAX_TEXT) throw new Error('Import is limited to 180,000 text characters.');
  return normalized;
}

function imageDataUrl(a, format) {
  const dimensions = rasterDimensions(a, format);
  if (!dimensions || dimensions.some((v) => !Number.isSafeInteger(v) || v < 1 || v > 16384)) {
    throw new Error('The image does not match its extension or cannot be opened.');
  }
  if (dimensions[0] * dimensions[1] > MAX_PIXELS) throw new Error('Choose an image under 24 megapixels.');
  let raw = '';
  for (let i = 0; i < a.length; i += 8192) raw += String.fromCharCode(...a.subarray(i, i + 8192));
  return `data:image/${format};base64,${btoa(raw)}`;
}

async function loadPdf() {
  const pdfjs = await import('pdfjs-dist');
  // Use the bundled, same-origin worker rather than fetching a CDN script or uploading any file.
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  return pdfjs;
}

const loadOcr = async () => (await import('./scanOcr.js')).openScanReader();
const scanOps = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageXObjectRepeat',
  'paintInlineImageXObjectGroup', 'paintImageMaskXObject', 'paintImageMaskXObjectGroup',
  'paintImageMaskXObjectRepeat', 'paintSolidColorImageMask'];

async function pdfText(data, { pdfLoader: load = loadPdf, ocrLoader = loadOcr, onProgress } = {}) {
  const pdfjs = await load();
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false });
  let reader;
  let scanPages = 0;
  let emptyScanPages = 0;
  try {
    const document = await task.promise;
    if (document.numPages > MAX_PAGES) throw new Error(`Import is limited to ${MAX_PAGES} PDF pages.`);
    const imageOps = new Set(scanOps.map(name => pdfjs.OPS?.[name]).filter(Number.isInteger));
    const pages = [];
    let chars = 0;
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      try {
        const { items } = await page.getTextContent();
        let prev = null;
        let text = '';
        for (const item of items) {
          if (typeof item.str !== 'string') continue;
          if (prev && prev.transform && item.transform && prev.dir !== 'rtl' && item.dir !== 'rtl' &&
              prev.str && item.str && !/\s$/.test(prev.str) && !/^\s/.test(item.str)) {
            const gap = item.transform[4] - (prev.transform[4] + prev.width);
            if (gap > Math.max(1, (item.height || 0) * 0.15)) text += ' ';
          }
          text += item.str;
          if (item.hasEOL) text += '\n';
          if (text.length > MAX_TEXT) throw new Error('Import is limited to 180,000 text characters.');
          prev = item.hasEOL ? null : item;
        }
        if (!text.trim() && imageOps.size) {
          const { fnArray } = await page.getOperatorList();
          if (fnArray.some(op => imageOps.has(op))) {
            if (++scanPages > MAX_SCAN_PAGES) throw new Error('OCR supports up to 12 scanned pages per file. Split the PDF and try again.');
            onProgress?.({ kind: 'scan', page: i, pages: document.numPages });
            try {
              reader ??= await ocrLoader();
              text = await reader.recognize(page);
            } catch {
              throw new Error(`Could not read scanned page ${i}. Try reopening CoDocs or use a clearer scan.`);
            }
            if (!text.trim()) emptyScanPages++;
          }
        }
        pages.push(text);
        chars += text.length + (i > 1 ? 2 : 0);
        if (chars > MAX_TEXT) throw new Error('Import is limited to 180,000 text characters.');
      } finally { page.cleanup(); }
    }
    const text = pages.join('\n\n');
    if (!text.trim()) throw new Error(scanPages ? 'No readable text found in the scan. Try a clearer scan.' : 'No selectable or scanned text found in this PDF.');
    return { text, emptyScanPages };
  } catch (error) {
    if (error?.name === 'PasswordException') throw new Error('Unlock this PDF before importing it.');
    if (error?.name === 'InvalidPDFException' || error?.name === 'MissingPDFException') {
      throw new Error('This PDF is damaged or cannot be opened.');
    }
    throw error;
  } finally {
    await Promise.allSettled([task.destroy(), reader?.close()]);
  }
}

async function wordText(data) {
  if (!ascii(data, 0, 'PK\x03\x04')) throw new Error('This is not a valid DOCX file.');
  const { unzipSync } = await import('fflate');
  let oversized = false;
  const path = 'word/document.xml';
  let entries;
  try {
    entries = unzipSync(data, { filter(file) {
      if (file.name !== path) return false;
      oversized = file.originalSize > 2_000_000;
      return !oversized;
    } });
  } catch {
    throw new Error('This DOCX is damaged or cannot be opened.');
  }
  if (oversized) throw new Error('This DOCX has too much document markup to import.');
  if (!entries[path]) throw new Error('This DOCX has no document body.');
  if (entries[path].length > 2_000_000) throw new Error('This DOCX has too much document markup to import.');
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(entries[path]);
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error('This DOCX contains unsupported XML.');
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length) throw new Error('This DOCX contains invalid XML.');
  const root = parsed.documentElement;
  if (!WORD.has(root.namespaceURI) || root.localName !== 'document') throw new Error('This DOCX has no document body.');
  const paragraphs = [...root.getElementsByTagNameNS(root.namespaceURI, 'p')];
  const nearestParagraph = (element) => {
    let p = element.parentElement;
    while (p && (p.namespaceURI !== root.namespaceURI || p.localName !== 'p')) p = p.parentElement;
    return p;
  };
  return paragraphs.map((p) => [...p.getElementsByTagNameNS(root.namespaceURI, '*')].filter((el) =>
    ['t', 'tab', 'br', 'cr'].includes(el.localName) && nearestParagraph(el) === p
  ).map((el) => el.localName === 't' ? el.textContent : el.localName === 'tab' ? '\t' : '\n').join('')).join('\n');
}

export async function readImportFile(file, options = {}) {
  const name = file?.name || '';
  const ext = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  const image = Object.hasOwn(IMAGE_EXT, ext) ? IMAGE_EXT[ext] : null;
  if (!image && !['txt', 'md', 'markdown', 'pdf', 'docx'].includes(ext)) {
    throw new Error('Choose a PDF, TXT, Markdown, DOCX, PNG, JPG, GIF or WebP file.');
  }
  if (file.size > (image ? MAX_IMAGE : MAX_SOURCE)) {
    throw new Error(image ? 'Choose an image under 650 KB.' : 'Choose a document under 15 MB.');
  }
  const title = name.slice(0, name.length - ext.length - 1).replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200)
    || 'Imported document';
  const data = new Uint8Array(await file.arrayBuffer());
  if (image) {
    const src = imageDataUrl(data, image);
    if (typeof globalThis.Image === 'function') {
      const decoded = new Image();
      decoded.src = src;
      try { await decoded.decode(); } catch { throw new Error('This image is damaged or cannot be opened.'); }
    }
    return { title, kind: 'image', src, alt: title };
  }
  let text;
  let emptyScanPages = 0;
  if (ext === 'pdf') {
    if (!ascii(data, 0, '%PDF-')) throw new Error('This is not a valid PDF file.');
    ({ text, emptyScanPages } = await pdfText(data, options));
  } else if (ext === 'docx') {
    text = await wordText(data);
  } else {
    try {
      const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' :
        data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8';
      text = new TextDecoder(encoding, { fatal: true }).decode(data);
    } catch {
      throw new Error('Save this text file as UTF-8 or UTF-16 and try again.');
    }
  }
  return { title, kind: 'text', text: boundedText(text), ...(emptyScanPages ? { emptyScanPages } : {}) };
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Preserve line breaks and make the existing Tiptap input recognize text as a document fragment.
export function importToHtml(result) {
  if (result.kind === 'image') {
    if (!/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(result.src)) {
      throw new Error('Invalid imported image.');
    }
    return `<p></p><img src="${result.src}" alt="${escapeHtml(result.alt || '')}"><p></p>`;
  }
  // Newlines become lightweight hard breaks instead of emitting a new node wrapper on every line.
  const html = `<p>${escapeHtml(result.text).replace(/\n/g, '<br>')}</p>`;
  if (html.length > 900_000) throw new Error('This file contains too much text for one document.');
  return html;
}
