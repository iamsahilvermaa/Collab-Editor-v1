// Tiptap's side of the Yjs move. Kept apart from extensions.js so the plain editor (and its Node
// tests) never need the Yjs packages.
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';

export function collabExtensions({ provider, user }) {
  return [
    Collaboration.configure({ document: provider.doc, field: 'default' }),
    CollaborationCursor.configure({ provider, user }),
  ];
}
