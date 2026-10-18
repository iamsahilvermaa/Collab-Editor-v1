# Phase 6 fixes

- Yjs packages were in a stray root package.json (not installed by the Dockerfile) and were Tiptap v3
  versions while the editor is on Tiptap v2. They are now in frontend/package.json with v2-compatible
  versions (yjs, y-prosemirror, y-protocols, @tiptap/extension-collaboration, ...-collaboration-cursor).
  The root package.json and lock file were removed.
- Checked: `npm test` (all 16 test files, real Yjs) passes and `VITE_YJS=1 npm run build` succeeds.
- Not checked here (no Maven Central access): `mvn compile` / `mvn test`.
- backend/config/ (local SMTP credentials) is left out of this zip on purpose.
