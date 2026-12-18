CoDocs: Add Page
================

+ Add Page (beside Paper size) appends a blank, editable sheet to
the SAME document and moves the cursor there. Pages appear one
below the other. Guest drafts save the breaks in the browser.
Signed-in editors share the breaks with collaborators; viewers
can read the pages without editing. Signed-in Print / Save as PDF
honors the breaks. Long content flows on screen until a manual
break; print also paginates longer content automatically. There
are no spreadsheet cells, formulas, or tabs.

Choose ONE patch:
- Already applied the earlier CoDocs_Editor_Upgrades.zip patch?
  Use codocs-add-page-only.patch.
- Haven't applied it? Use codocs-editor-upgrades-with-pages.patch.
  It includes guest writing/share sign-in, paper sizes, file
  import/drag-and-drop, and the new Add Page feature. File import
  extracts editable text from TXT/Markdown/DOCX/selectable PDF
  text, not scanned PDFs. Images remain image objects.

Target: the Yjs version of Collab-Editor-v1, branch ai_audit/v2,
commit 1ad00f3b96bce686acee3fb54426840d143d6976. No backend or
database change, no push, and no Render deployment.

Windows PowerShell (from the repository root):
  git status --short
  $patch = "C:\path\to\codocs-editor-upgrades-with-pages.patch"
  # Use the add-page-only filename instead if the earlier patch is present.
  git apply --check "$patch"
  # Apply only if the check succeeds:
  git apply "$patch"
  cd frontend
  npm ci
  npm test
  npm run build

Then start your normal CoDocs backend and open /app/index.html.
Open a draft, type something, click + Add Page, type more, and
reopen the draft to check that both pages are still there.

Verified: both patches apply to their respective baselines.
Frontend tests and production build passed. Chromium verified
page creation, cursor placement, paper-size changes and reload
on desktop and mobile widths. With a simulated API and WebSocket
relay, an owner added a page, a viewer received it but couldn't
add one, and two short pages printed to a two-page PDF.
No live account, WebSocket server, or deployment was changed.
