# Layout model

**Decision: this editor is a flowing web document, not a paginated word processor.**

What that means in practice:

- On screen the text is one continuous page. It is as wide as the chosen paper size and margins, and it can have 1 to 3 columns, but there are no visible page boundaries and no page-by-page editing.
- Pages exist when you **print or save as PDF**. That is where paper size, orientation, margins, headers, footers, page numbers, different first / odd / even pages, the watermark, page breaks and the page color become real pages (they are written as CSS `@page` rules, see `frontend/src/rich/pageSetup.js`).
- Page setup, the default text style (font, size, line spacing, paragraph spacing) and the page color belong to the document and are shared with everyone on it. Zoom, spell check and the reading theme stay personal.

Known limits that follow from this choice:

- A **section break** starts a new printed page and can set columns (1 to 3), orientation and margins (normal, narrow, wide) for the text after it, up to the next section break. Anything it leaves on "Same as document" comes from Page setup, and a section never inherits from the section before it. These settings take effect in print and PDF output. On screen the break only shows a label such as "Section break (next page) · 2 columns · landscape"; the editing page keeps one width and the document-wide column setting.
- Headers, footers, watermark and paper size are document-wide. A section can change orientation and margins but not its own header or footer text.
- **Custom styles** are named looks (font, size, color, bold, italic, alignment, spacing) stored in Page setup and shared by everyone on the document. They apply to paragraphs. A style that is deleted leaves its paragraphs looking like normal text.
- Headers, footers and page numbers are shown in print and PDF output only. They need a current Chrome or Edge.
- Page numbers and "page X of Y" cannot be previewed accurately on screen.

Moving to a true paginated model would mean measuring text into pages in the editor itself. That is a much larger change and is not planned.
