import assert from 'node:assert/strict';
import { DEFAULT_SETUP, SIZES, STYLE_PRESETS, cleanSection, customStyleCss, normalizeStyles, sectionLabel, sectionsCss, splitSections, styleIdOf, cleanPageColor, normalizeSetup, pageDims, pageSizeLabel, paperStyle, previewBand, printCss, splitBand } from './pageSetup.js';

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
assert.equal(normalizeSetup({ size: 'constructor' }).size, 'a4');
assert.equal(pageSizeLabel(SIZES.a4), 'A4 (210 × 297 mm)');
assert.equal(paperStyle({ size: 'a4' })['--paper-h'], '297mm');
assert.equal(paperStyle({ size: 'a4', orientation: 'landscape' })['--paper-fit-h'], '70.707cqw');
assert.equal(paperStyle({ size: 'a4' }, 150)['--paper-scaled-w'], '315mm');
assert.equal(paperStyle({ size: 'a4' }, 150)['--paper-scaled-h'], '445.5mm');
assert.equal(paperStyle({ size: 'a4' }, 150)['--m-left'], '37.5mm');
assert.deepEqual(pageDims(normalizeSetup({ size: 'tabloid', orientation: 'landscape' })), { w: 431.8, h: 279.4 });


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

// Page color: light colours only
assert.equal(cleanPageColor('#FBF5E6'), '#fbf5e6');
assert.equal(cleanPageColor('#000'), '');
assert.equal(cleanPageColor('red'), '');
assert.equal(cleanPageColor('#fff;}body{x:y'), '');
assert.equal(normalizeSetup({ pageColor: '#e9f1fb' }).pageColor, '#e9f1fb');
assert.equal(normalizeSetup({ pageColor: '#111111' }).pageColor, '');
assert.equal(paperStyle({ pageColor: '#e9f1fb' })['--doc-page'], '#e9f1fb');
assert.equal(paperStyle({})['--doc-page'], undefined);
assert.ok(printCss({ pageColor: '#e9f1fb' }).includes(':root{--page:#e9f1fb}'));

// Default text style
s = normalizeSetup({ bodyFont: 'sans', bodySize: 17, bodyLine: 1.6, bodyGap: 4 });
assert.deepEqual([s.bodyFont, s.bodySize, s.bodyLine, s.bodyGap], ['sans', 17, 1.6, 4]);
s = normalizeSetup({ bodyFont: 'comic', bodySize: 99, bodyLine: 7, bodyGap: 'x' });
assert.deepEqual([s.bodyFont, s.bodySize, s.bodyLine, s.bodyGap], ['', 0, 0, null]);
assert.equal(normalizeSetup({ bodyGap: 0 }).bodyGap, 0);          // 0 is a real value, not "unset"
let ps = paperStyle({ bodyFont: 'mono', bodySize: 20, bodyLine: 2, bodyGap: 0 }, 150);
assert.equal(ps['--doc-size'], '30px'); assert.equal(ps['--doc-lh'], 2); assert.equal(ps['--doc-gap'], '0px');
assert.ok(ps['--doc-font'].includes('monospace'));
assert.ok(!('--doc-size' in paperStyle({})));
css = printCss({ bodySize: 20, bodyLine: 2, bodyGap: 8 });
assert.ok(css.includes('font-size:15pt') && css.includes('line-height:2') && css.includes('margin-bottom:6pt'));
for (const p of STYLE_PRESETS) {                                    // every preset survives normalising unchanged
  const n = normalizeSetup(p.values);
  for (const k of Object.keys(p.values)) assert.deepEqual(n[k], p.values[k], `${p.id}.${k}`);
}
console.log('page color and default style tests passed');

// Custom styles
let st = normalizeStyles([
  { id: 'abc', name: 'Warning', font: 'sans', size: 16, color: '#C0392B', bold: true, italic: true, align: 'center', line: 1.5, before: 8, after: 12 },
  { id: 'abc', name: 'Duplicate id' },                       // same id: dropped
  { id: 'x2', name: 'warning' },                             // same name (any case): dropped
  { id: 'BAD ID', name: 'Bad' },                             // invalid id: dropped
  { id: 'nm', name: '' },                                    // no name: dropped
  { id: 'q', name: 'Plain', font: 'comic', size: 99, color: 'red; } body { display:none', align: 'sideways', before: 'x', after: '' },
  null, 'x',
]);
assert.deepEqual(st.map((x) => x.id), ['abc', 'q']);
assert.deepEqual(st[0], { id: 'abc', name: 'Warning', font: 'sans', size: 16, color: '#c0392b', bold: true, italic: true, align: 'center', line: 1.5, before: 8, after: 12 });
assert.deepEqual(st[1], { id: 'q', name: 'Plain', font: '', size: 0, color: '', bold: false, italic: false, align: '', line: 0, before: null, after: null });
assert.equal(normalizeStyles(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, name: `S${i}` }))).length, 12);   // limit
assert.deepEqual(normalizeSetup({ customStyles: 'nope' }).customStyles, []);
assert.equal(normalizeSetup({ customStyles: [{ id: 'abc', name: 'A' }] }).customStyles.length, 1);
assert.equal(styleIdOf('s-abc'), 'abc'); assert.equal(styleIdOf('title'), null); assert.equal(styleIdOf('s-a b'), null);
let scss = customStyleCss({ customStyles: [{ id: 'abc', name: 'W', size: 16, bold: true, before: 8, after: 0, color: '#c0392b' }] }, { scope: '.rich-content ' });
assert.equal(scss, '.rich-content p[data-doc-style="s-abc"]{font-size:16px;color:#c0392b;font-weight:700;margin-top:8px;margin-bottom:0px}');
assert.ok(customStyleCss({ customStyles: [{ id: 'abc', name: 'W', size: 16 }] }, { unit: 'pt' }).includes('font-size:12pt'));
assert.equal(customStyleCss({ customStyles: [{ id: 'abc', name: 'Empty' }] }), '');                        // a style that sets nothing writes nothing
assert.ok(printCss({ customStyles: [{ id: 'abc', name: 'W', bold: true }] }).includes('p[data-doc-style="s-abc"]{font-weight:700}'));

// Section breaks
assert.deepEqual(cleanSection({ columns: '2', orientation: 'landscape', margins: 'narrow' }), { columns: 2, orientation: 'landscape', margins: 'narrow' });
assert.deepEqual(cleanSection({ columns: 9, orientation: 'tilted', margins: 'huge' }), { columns: 0, orientation: '', margins: '' });
assert.deepEqual(cleanSection(undefined), { columns: 0, orientation: '', margins: '' });
assert.equal(sectionLabel({}), 'Section break (next page)');
assert.equal(sectionLabel({ columns: 2, orientation: 'landscape' }), 'Section break (next page) · 2 columns · landscape');
const sp = splitSections('<p>one</p><hr data-page-break="section" data-columns="2" data-orientation="landscape" data-label="x"><p>two</p><hr data-page-break="page"><p>2b</p><hr data-page-break="section"><p>three</p>');
assert.equal(sp.parts.length, 3);
assert.equal(sp.parts[0], '<p>one</p>'); assert.equal(sp.parts[1], '<p>two</p><hr data-page-break="page"><p>2b</p>'); assert.equal(sp.parts[2], '<p>three</p>');
assert.deepEqual(sp.sections, [{}, { columns: 2, orientation: 'landscape', margins: '' }, { columns: 0, orientation: '', margins: '' }]);
assert.equal(splitSections('<p>no breaks</p>').parts.length, 1);
assert.equal(splitSections('<ul><li>a<hr data-page-break="section"></li></ul>').parts.length, 1);              // inside a list: not cut
let sc = sectionsCss({ size: 'a4', columnGap: 8 }, sp.sections);
assert.ok(sc.includes('.doc-section+.doc-section{break-before:page}'));
assert.ok(sc.includes('@page p1{size:297mm 210mm;margin:25mm 25mm 25mm 25mm}.doc-section.s1{page:p1}'));        // landscape section
assert.ok(sc.includes('.doc-section.s1{column-count:2;column-gap:8mm}'));
assert.ok(!sc.includes('@page p2'));                                                                            // plain section: document page
assert.ok(sc.includes('.doc-section.s2{column-count:1}'));
sc = sectionsCss({ size: 'letter', orientation: 'landscape', columns: 3 }, [{}, { orientation: 'portrait', margins: 'narrow' }]);
assert.ok(sc.includes('@page p1{size:215.9mm 279.4mm;margin:13mm 13mm 13mm 13mm}'));                          // portrait wins over a landscape document
assert.ok(sc.includes('.doc-section.s0{column-count:3'));                                                      // the first section follows the document
console.log('custom style and section tests passed');
