import assert from 'node:assert/strict';
import { DEFAULT_SETUP, normalizeSetup, pageDims, paperStyle, previewBand, printCss, splitBand } from './pageSetup.js';

// Normalising: junk in, valid setup out
assert.deepEqual(normalizeSetup(undefined), DEFAULT_SETUP);
assert.deepEqual(normalizeSetup('x'), DEFAULT_SETUP);
let s = normalizeSetup({ size: 'nope', orientation: 'sideways', columns: 9, columnGap: -4, margins: { top: 'a', left: 999 }, header: 'x'.repeat(500), watermark: ' DRAFT ' });
assert.equal(s.size, 'a4'); assert.equal(s.orientation, 'portrait'); assert.equal(s.columns, 1);
assert.equal(s.columnGap, 3); assert.equal(s.margins.top, 25); assert.equal(s.margins.left, 60);
assert.equal(s.header.length, 160); assert.equal(s.watermark, 'DRAFT');
// margins that leave no room for text are reset
s = normalizeSetup({ size: 'a5', margins: { left: 60, right: 60 } });
assert.deepEqual(s.margins, DEFAULT_SETUP.margins);

// Size and orientation
assert.deepEqual(pageDims(normalizeSetup({ size: 'letter' })), { w: 215.9, h: 279.4 });
assert.deepEqual(pageDims(normalizeSetup({ size: 'a4', orientation: 'landscape' })), { w: 297, h: 210 });
assert.equal(paperStyle({ size: 'a4', orientation: 'landscape' })['--paper-w'], '297mm');
assert.equal(paperStyle({ columns: 2 })['--cols'], 2);

// Header / footer parts
assert.deepEqual(splitBand('Hello'), { left: '', center: 'Hello', right: '' });
assert.deepEqual(splitBand('A | B'), { left: 'A', center: '', right: 'B' });
assert.deepEqual(splitBand('A | B | C | D'), { left: 'A', center: 'B', right: 'C' });
assert.deepEqual(splitBand(''), { left: '', center: '', right: '' });
assert.equal(previewBand('Page {page} of {pages}', 3, 9).center, 'Page 3 of 9');

// Print CSS
let css = printCss({ size: 'a4', margins: { top: 20, right: 15, bottom: 20, left: 15 }, footer: 'Page {page} of {pages}', header: 'Report | Draft' });
assert.ok(css.includes('size:210mm 297mm'));
assert.ok(css.includes('margin:20mm 15mm 20mm 15mm'));
assert.ok(css.includes('@bottom-center{') && css.includes('"Page " counter(page) " of " counter(pages)'));
assert.ok(css.includes('@top-left{') && css.includes('@top-right{') && !css.includes('@top-center'));
assert.ok(!css.includes('@page:first') && !css.includes('@page:left') && !css.includes('column-count'));
css = printCss({ diffFirst: true, headerFirst: '', footerFirst: 'Cover', oddEven: true, headerEven: 'Even', columns: 2, columnGap: 8 });
assert.ok(css.includes('@page:first{') && css.includes('@page:left{'));
assert.ok(css.includes('column-count:2;column-gap:8mm'));
// first page overrides every box, so a header from the normal pages cannot leak onto it
const first = css.slice(css.indexOf('@page:first{'));
assert.equal((first.match(/@(top|bottom)-(left|center|right)\{/g) || []).length, 6);
// Hostile text cannot leave the string or the <style> element
css = printCss({ footer: 'a"}</style><script>alert(1)</script>', watermark: '</style>x' });
assert.ok(!css.includes('</style'), 'no closing style tag');
assert.ok(!/content:"[^"]*"\}[^;]*<script/.test(css));
assert.ok(css.includes('\\"'), 'quote is escaped');
assert.ok(css.includes('position:fixed'), 'watermark repeats on every page');
console.log('page setup tests passed');
