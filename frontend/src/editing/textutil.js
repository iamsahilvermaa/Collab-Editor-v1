// Small pure helpers shared by the formatter (format.js) and the preview/print renderer (render.js).
// Keeping the slug rules in ONE place matters: the table of contents writes "#slug" links and the
// renderer puts the same slug on each heading, so the two must always agree.

const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const RULE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;

// A heading's text without Markdown/HTML marks, e.g. "**Big** [idea](#x)" -> "Big idea".
export function plainTitle(s) {
  return String(s ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|~~|==|`)/g, '')
    .replace(/(^|[^\w])_(.+?)_(?=$|[^\w])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(title) {
  const slug = plainTitle(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'section';
}

// Returns a function that turns titles into unique slugs, in document order:
// "Intro", "Intro" -> "intro", "intro-2".
export function makeSlugger() {
  const seen = new Map();
  return (title) => {
    const base = slugify(title);
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}

// The text a reader actually sees: no heading hashes, list bullets, emphasis marks, tags or
// link addresses. Used for word and character counts so "# Title" is one word, not two.
export function visibleText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      if (/^\s*```/.test(line) || RULE.test(line) || TABLE_SEP.test(line)) return '';
      let l = line
        .replace(/^\s*(?:>\s?)+/, '')
        .replace(/^\s*#{1,6}\s+/, '')
        .replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '');
      l = l
        .replace(/<img\b[^>]*>/gi, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/<[^>]+>/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\|/g, ' ')
        .replace(/\*\*|~~|==|`/g, '')
        .replace(/(^|[^\w])_(.+?)_(?=$|[^\w])/g, '$1$2');
      return l;
    })
    .join('\n');
}
