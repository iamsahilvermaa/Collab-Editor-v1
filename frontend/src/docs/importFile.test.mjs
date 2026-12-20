import assert from 'node:assert/strict';
import path from 'node:path';
import { readImportFile, importToHtml } from './importFile.js';

const asFile = (name, data) => new File([data], name);
const fromBase64 = (s) => Buffer.from(s, 'base64');
const txt = await readImportFile(asFile('Lesson.TXT', '<script>unsafe</script>\r\n& okay'));
assert.deepEqual(txt, { title: 'Lesson', kind: 'text', text: '<script>unsafe</script>\n& okay' });
assert.equal(importToHtml(txt), '<p>&lt;script&gt;unsafe&lt;/script&gt;<br>&amp; okay</p>');
assert.equal((await readImportFile(asFile('literal.markdown', '# Markdown'))).text, '# Markdown');
assert.equal((await readImportFile(asFile('bom.txt', Uint8Array.from([255, 254, 97, 0])))).text, 'a');
await assert.rejects(readImportFile(asFile('raw.txt', Uint8Array.from([0, 2, 3]))), /unsupported control/i);
await assert.rejects(readImportFile(asFile('wrong.txt', Uint8Array.from([255]))), /save this text/i);
await assert.rejects(readImportFile(asFile('big.txt', 'a'.repeat(180001))), /180,000/);
await assert.rejects(readImportFile(asFile('blank.txt', '  \n')), /no editable text/i);
await assert.rejects(readImportFile(asFile('a.svg', '<svg/>')), /choose a pdf/i);
await assert.rejects(readImportFile(asFile('wrong.pdf', 'not pdf')), /not a valid pdf/i);
await assert.rejects(readImportFile(asFile('wrong.docx', 'not docx')), /not a valid docx/i);
await assert.rejects(readImportFile(asFile('evil.png', '<svg onload="bad()"/>')), /image does not match/i);
await assert.rejects(readImportFile(asFile('big.png', new Uint8Array(650001))), /650 KB/);
const pngBytes = fromBase64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/d0AAAAASUVORK5CYII=');
const png = await readImportFile(asFile('photo".png', pngBytes));
assert.equal(png.kind, 'image');
assert.match(importToHtml(png), /<img src="data:image\/png;base64,[^"]+" alt="photo&quot;">/);
assert.throws(() => importToHtml({ kind: 'image', src: 'javascript:evil()' }), /Invalid imported image/);
const largeDimensions = Buffer.from(pngBytes);
largeDimensions.writeUInt32BE(16000, 16);
largeDimensions.writeUInt32BE(10000, 20);
await assert.rejects(readImportFile(asFile('big.png', largeDimensions)), /24 megapixels/);

// A small real PDF fixture generated in memory; offsets are ASCII byte offsets.
function makePdf(contents = 'BT /F1 12 Tf 72 700 Td (Editable CoDocs text.) Tj ET') {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  return pdf + `xref\n0 6\n0000000000 65535 f \n${offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}
const pdfLoader = async () => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const standardFontDataUrl = path.resolve(import.meta.dirname, '../../node_modules/pdfjs-dist/standard_fonts') + '/';
  return { getDocument: (options) => getDocument({ ...options, standardFontDataUrl }) };
};
const pdf = await readImportFile(asFile('Fixture.pdf', makePdf()), { pdfLoader });
assert.deepEqual(pdf, { title: 'Fixture', kind: 'text', text: 'Editable CoDocs text.' });
await assert.rejects(readImportFile(asFile('blank.pdf', makePdf('')), { pdfLoader }), /no selectable or scanned text/i);
const sample = asFile('Mixed.pdf', '%PDF-1.4');
const mock = (pages) => async () => ({
  OPS: { paintImageXObject: 85 },
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (i) => ({
        getTextContent: async () => ({ items: pages[i - 1]?.text ? [{ str: pages[i - 1].text, hasEOL: false }] : [] }),
        getOperatorList: async () => ({ fnArray: pages[i - 1]?.scan ? [85] : [] }),
        cleanup() {},
      }),
    }),
    destroy: async () => {},
  }),
});
let loads = 0;
let jobs = 0;
let closes = 0;
const progress = [];
const ocrLoader = async () => {
  loads++;
  return { recognize: async () => ++jobs === 1 ? 'Scanned <page>' : '', close: async () => { closes++; } };
};
const mixed = await readImportFile(sample, {
  pdfLoader: mock([{ text: 'Selectable' }, { scan: true }, { scan: true }, {}]),
  onProgress: e => progress.push(e.page),
  ocrLoader,
});
assert.equal(mixed.emptyScanPages, 1);
assert.equal(mixed.text, 'Selectable\n\nScanned <page>\n\n\n\n');
assert.match(importToHtml(mixed), /Scanned &lt;page&gt;/);
assert.deepEqual(progress, [2, 3]);
assert.equal(loads, 1);
assert.equal(closes, 1);
await assert.rejects(readImportFile(sample, {
  pdfLoader: mock(Array.from({length: 13}, () => ({ scan: true }))),
  ocrLoader,
}), /12 scanned pages/);
assert.equal(closes, 2);
await assert.rejects(readImportFile(sample, { pdfLoader: mock([{ scan: true }]), ocrLoader: async () => { throw Error('load failed'); } }), /Could not read scanned page 1/);
console.log('File import safety, text PDF extraction, and OCR fallback checks passed.');
