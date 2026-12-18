import { Doc } from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { normalizeSetup } from './pageSetup.js';

// Same in-memory editor model, without a WebSocket, cloud backup, or API calls.
export function createLocalProvider({ setup, size }) {
  const doc = new Doc();
  const awareness = new Awareness(doc);
  doc.getMap('pageSetup').set('v', normalizeSetup(setup || { size }));
  return {
    doc, awareness, synced: true, replayed: 0, status: 'online', busy: false, backedUp: false, canEdit: true,
    me: { userId: 'guest', name: 'You', role: 'OWNER' },
    on: () => () => {},
    isLeader: () => true,
    setCanEdit(value) { this.canEdit = value; },
    destroy() { awareness.destroy(); doc.destroy(); },
  };
}
