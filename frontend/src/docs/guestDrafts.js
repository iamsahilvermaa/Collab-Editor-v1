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

export function removeDraft(id, storage) {
  try {
    (storage ?? window.localStorage).removeItem(PREFIX + id);
    return true;
  } catch { return false; }
}

const FOLDERS_KEY = 'codocs.guest.folders.v1';
export function readGuestFolders() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(FOLDERS_KEY));
    return Array.isArray(stored) ? stored.filter(f => f && typeof f.id === 'string' && typeof f.name === 'string') : [];
  } catch { return []; }
}

export function writeGuestFolders(folders) {
  window.localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
}

export const guestTemplate = (id, today = new Date().toLocaleDateString()) => ({
  'meeting-notes': `# Meeting Notes\n\n**Date:** ${today}\n\n## Attendees\n\n## Agenda\n\n## Notes\n\n## Action Items`,
  'project-plan': '# Project Plan\n\n## Overview\n\n## Goals\n\n## Timeline\n\n## Resources\n\n## Risks',
  'journal-entry': `# Journal Entry - ${today}\n\n## Mood\n\n## What happened\n\n## Gratitude\n\n## Tomorrow`,
})[id] || '<p></p>';
