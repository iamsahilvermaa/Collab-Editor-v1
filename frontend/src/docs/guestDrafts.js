const PREFIX = 'codocs.guest.v1:';
export const DOCUMENT_LIMIT = 900_000;

export function readDrafts(storage) {
  const drafts = [];
  try {
    const local = storage ?? window.localStorage;
    for (let i = 0; i < local.length; i++) {
      const key = local.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        const draft = JSON.parse(local.getItem(key));
        if (draft && draft.id === key.slice(PREFIX.length) && typeof draft.title === 'string' && typeof draft.html === 'string') drafts.push(draft);
      } catch { /* a corrupt entry must not hide the other drafts */ }
    }
    return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { return []; }
}

export function writeDraft(draft, storage) {
  try {
    (storage ?? window.localStorage).setItem(PREFIX + draft.id, JSON.stringify(draft));
    return true;
  } catch { return false; }
}

export const draftTitle = (value) => String(value ?? '').trim().slice(0, 200) || 'Untitled document';
