import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { IMPORT_ACCEPT } from '../docs/importFile.js';

// Native drag-and-drop for desktop, with a picker for touch devices and keyboard users.
export default function FileImport({ onImport }) {
  const picker = useRef(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const inFlight = useRef(false);
  const onImportRef = useRef(onImport);
  onImportRef.current = onImport;

  const importOne = async (files) => {
    if (!files?.length || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProgress(null);
    try { await onImportRef.current(files[0], files.length, setProgress); }
    finally { inFlight.current = false; setBusy(false); setProgress(null); }
  };

  useEffect(() => {
    const hasFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const enter = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current++;
      setDragging(true);
    };
    const over = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const leave = () => {
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    };
    const drop = (event) => {
      depth.current = 0;
      setDragging(false);
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void importOne(event.dataTransfer.files);
    };
    window.addEventListener('dragenter', enter, true);
    window.addEventListener('dragover', over, true);
    window.addEventListener('dragleave', leave, true);
    window.addEventListener('drop', drop, true);
    return () => {
      window.removeEventListener('dragenter', enter, true);
      window.removeEventListener('dragover', over, true);
      window.removeEventListener('dragleave', leave, true);
      window.removeEventListener('drop', drop, true);
    };
  }, []);

  return <>
    <button type="button" className="secondary-btn codocs-import" disabled={busy} onClick={() => picker.current?.click()}>
      <Upload size={15} aria-hidden="true" /> {busy ? (progress ? `Reading scan ${progress.page}/${progress.pages}…` : 'Importing…') : 'Import file'}
    </button>
    {busy && <span className="codocs-import-announcement" role="status">{progress ? `Recognizing scanned page ${progress.page} of ${progress.pages}` : 'Importing file'}</span>}
    <input type="file" aria-label="Choose file to import" ref={picker} accept={IMPORT_ACCEPT} hidden
      onChange={event => { void importOne(event.target.files); event.target.value = ''; }} />
    {dragging && <div className="codocs-drop-overlay" aria-hidden="true"><div>Drop a file to open it as a new document</div></div>}
  </>;
}
