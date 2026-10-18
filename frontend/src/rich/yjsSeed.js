// A document that existed before the Yjs move has its content only as HTML in the old store.
// The first editor to connect to a Yjs room with NO stored updates turns that HTML into Yjs.
//
// Two people can do this at the same instant. To keep that harmless the seed is built by a
// throw-away document with a FIXED client id, so both produce byte-identical items; Yjs treats the
// second copy as something it already has, and nothing is duplicated.
import * as Y from 'yjs';
import { prosemirrorToYXmlFragment } from 'y-prosemirror';
import { DOMParser as PMParser } from '@tiptap/pm/model';

export const SEED_CLIENT_ID = 1;

export function seedUpdate(schema, html, field = 'default') {
  const scratch = new Y.Doc();
  scratch.clientID = SEED_CLIENT_ID;
  const body = new window.DOMParser().parseFromString(String(html || '<p></p>'), 'text/html').body;
  const node = PMParser.fromSchema(schema).parse(body);
  prosemirrorToYXmlFragment(node, scratch.getXmlFragment(field));
  const update = Y.encodeStateAsUpdate(scratch);
  scratch.destroy();
  return update;
}
