// Page setup is shared by everyone on the document: it lives in a Yjs map next to the text.
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETUP, normalizeSetup } from './pageSetup.js';

export function usePageSetup(provider) {
  const [setup, setSetup] = useState(DEFAULT_SETUP);

  useEffect(() => {
    if (!provider) return undefined;
    const map = provider.doc.getMap('pageSetup');
    const read = () => setSetup(normalizeSetup(map.get('v')));
    read();
    map.observe(read);
    return () => map.unobserve(read);
  }, [provider]);

  // Returns false when this person cannot edit (the change would only exist on their screen).
  const update = useCallback((patch) => {
    if (!provider || !provider.canEdit) return false;
    const map = provider.doc.getMap('pageSetup');
    const cur = normalizeSetup(map.get('v'));
    map.set('v', normalizeSetup({ ...cur, ...patch, margins: { ...cur.margins, ...(patch.margins || {}) } }));
    return true;
  }, [provider]);

  return [setup, update];
}
