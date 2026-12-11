// Unit tests for the preview/print renderer.
// Run: node src/editing/render.test.mjs
import assert from 'node:assert/strict';
import { renderMarkdown, buildPrintDocument } from './render.js';
import { ACTIONS, headingsIn, insertImage } from './format.js';

const r = renderMarkdown;
const has = (html, frag) => assert.ok(html.includes(frag), `expected ${JSON.stringify(frag)} in ${html}`);
const lacks = (html, frag) => assert.ok(!html.includes(frag), `did not expect ${JSON.stringify(frag)} in ${html}`);

// Marks really become styles
has(r('**bold** and _italic_ and ~~gone~~ and ==hot== and `code`'), '<strong>bold</strong>');
has(r('**bold** and _italic_'), '<em>italic</em>');
has(r('~~gone~~'), '<del>gone</del>');
has(r('==hot=='), '<mark>hot</mark>');
has(r('`a<b`'), '<code>a&lt;b</code>');
has(r('<u>u</u> x<sup>2</sup> H<sub>2</sub>O'), '<u>u</u>');
has(r('x<sup>2</sup>'), '<sup>2</sup>');
has(r('snake_case_name'), 'snake_case_name');           // underscores inside words stay
lacks(r('snake_case_name'), '<em>');
has(r('**_both_**'), '<strong><em>both</em></strong>');

// Headings, quotes, rules, code blocks
has(r('# T\n## S'), '<h1 id="t">T</h1>');
has(r('###### six'), '<h6 id="six">six</h6>');
has(r('> quoted\n> more'), '<blockquote><p>quoted<br>more</p></blockquote>');
has(r('a\n\n---\n\nb'), '<hr>');
has(r('```\n# not a heading <b>\n```'), '<pre><code># not a heading &lt;b&gt;</code></pre>');
lacks(r('```\n# not a heading\n```'), '<h1');

// Tables
const tbl = r('| A | B |\n| --- | :---: |\n| 1 | **2** |\n|  |  |');
has(tbl, '<table>'); has(tbl, '<th>A</th>'); has(tbl, '<th style="text-align:center">B</th>');
has(tbl, '<td style="text-align:center"><strong>2</strong></td>');
assert.equal((tbl.match(/<tr>/g) || []).length, 3);
const made = ACTIONS.table('', 0, 0).text;                        // what the toolbar inserts
has(r(made), '<th>Column 1</th>');

// Lists: nesting, numbers kept as typed, tasks
const nested = r('- a\n  - b\n- c');
assert.equal(nested, '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
has(r('1. a\n2. b\n1. c'), '<li value="1">c</li>');                // restarted numbering is honoured
has(r('3. x\n4. y'), '<li value="3">x</li>');
has(r('- [ ] todo\n- [x] done'), '<input type="checkbox" disabled checked>');
has(r('1. a\n   1. x\n2. b'), '<ol><li value="1">a<ol><li value="1">x</li></ol></li><li value="2">b</li></ol>');

// Links: safe ones become anchors, dangerous ones are dropped to plain text
has(r('[docs](https://example.com/a_b_c)'), '<a href="https://example.com/a_b_c" target="_blank" rel="noopener noreferrer">docs</a>');
has(r('[jump](#intro)'), '<a href="#intro">jump</a>');
lacks(r('[x](javascript:alert(1))'), '<a ');
lacks(r('[x](javascript:alert(1))'), 'href');
lacks(r('[x](data:text/html,hi)'), '<a ');
has(r('[x](example.com)'), 'href="https://example.com"');
has(r('<a id="top"></a>Start'), '<a id="top"></a>Start');

// Images from the toolbar helper round-trip through the renderer
const img = insertImage('', 0, 0, { url: 'https://e.com/p.png', alt: 'a "cat"', width: '50%', align: 'right', caption: 'Cap' }).text;
const imgHtml = r(img);
has(imgHtml, '<img src="https://e.com/p.png"'); has(imgHtml, 'alt="a &quot;cat&quot;"'); has(imgHtml, 'width:50%'); has(imgHtml, 'margin:0 0 0 auto'); has(imgHtml, '<em>Cap</em>');

// XSS attempts must never produce live markup
for (const evil of [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<img src="https://e.com/a.png" onerror="alert(1)" />',
  '<img src="javascript:alert(1)" />',
  '<a href="javascript:alert(1)">x</a>',
  '<iframe src="https://evil"></iframe>',
  '[a](https://x" onmouseover="alert(1))',
  '<u onclick="x()">t</u>',
  '# <script>x</script>',
  '| <b>x</b> | y |\n| --- | --- |\n| <i>1</i> | 2 |',
  '\uE0000\uE001 injected placeholder',
]) {
  const out = r(evil);
  assert.ok(!/<script|<iframe|<b>|<i>|onerror=|onclick=|javascript:/i.test(out.replace(/&lt;[^]*?&gt;/g, '')), `unsafe output for ${evil}: ${out}`);
  assert.ok(!/<img[^>]*\son\w+=/i.test(out), `event handler on img for ${evil}: ${out}`);
}
has(r('<img src="https://e.com/a.png" onerror="alert(1)" />'), '<img src="https://e.com/a.png"');   // handler dropped
lacks(r('<img src="https://e.com/a.png" onerror="alert(1)" />'), 'onerror');

// Heading ids match the slugs the table of contents links to (including duplicates)
const doc = '# Intro\n\ntext\n\n## Intro\n\n```\n# Intro\n```\n\n### Other thing!';
const ids = [...r(doc).matchAll(/<h\d id="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(ids, headingsIn(doc).map((h) => h.slug));
assert.deepEqual(ids, ['intro', 'intro-2', 'other-thing']);
const withToc = ACTIONS.toc(doc, 0, 0).text;
for (const m of withToc.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(ids.includes(m[1]) , `TOC link ${m[1]} has no heading`);
const tocHtml = r(withToc);
has(tocHtml, '<a href="#intro">Intro</a>');

// Print document
const page = buildPrintDocument({ title: 'A <b> title', html: '<p>x</p>', page: '#fbf5e6', font: "Georgia, serif" });
has(page, '<title>A &lt;b&gt; title</title>'); has(page, '--page:#fbf5e6'); has(page, '<body><p>x</p></body>');
has(buildPrintDocument({ title: 't', html: '', page: 'red;}</style><script>' }), '--page:#ffffff');   // bad colour rejected

console.log('renderer OK');

// Unbalanced inline tags cannot leak into later paragraphs
const bal = renderMarkdown('<u>never closed\n\nnext </sup> para');
assert.equal((bal.match(/<u>/g) || []).length, (bal.match(/<\/u>/g) || []).length);
assert.ok(!bal.includes('</sup>'));
console.log('balance OK');

// Print output with page setup: paper, margins, footer page number, columns, watermark
{
  const { buildPrintDocument } = await import('./render.js');
  const out = buildPrintDocument({ title: 'T', html: '<p>x</p><hr data-page-break="page"><p>y</p>', setup: { size: 'letter', orientation: 'landscape', footer: 'Page {page} of {pages}', columns: 2, watermark: 'DRAFT' } });
  assert.ok(out.includes('size:279.4mm 215.9mm'), 'landscape letter');
  assert.ok(out.includes('counter(page)'), 'page number in the footer');
  assert.ok(out.includes('<div class="doc-body"><p>x</p>'), 'two columns wrap the text');
  assert.ok(out.includes('hr[data-page-break]{') && out.includes('break-after:page'), 'page break rule');
  assert.ok(out.includes('"DRAFT"') && out.includes('position:fixed'), 'watermark on every page');
  const plain = buildPrintDocument({ title: 'T', html: '<p>x</p>' });
  assert.ok(!plain.includes('doc-body"') && !plain.includes('@bottom'), 'no setup, no extras');
  console.log('print setup OK');
}


// Section breaks become sections with their own page layout in the printout
{
  const html = '<p>A</p><hr data-page-break="section" data-orientation="landscape" data-columns="2"><p>B</p>';
  const doc = buildPrintDocument({ title: 't', html, setup: { size: 'a4' } });
  has(doc, '<section class="doc-section s0"><p>A</p></section><section class="doc-section s1"><p>B</p></section>');
  has(doc, '@page p1{size:297mm 210mm');
  lacks(doc, 'data-page-break="section"');                    // the break itself is replaced by the section boundary
  const plain = buildPrintDocument({ title: 't', html: '<p>A</p>', setup: { size: 'a4' } });
  lacks(plain, 'doc-section');
  console.log('print sections OK');
}
