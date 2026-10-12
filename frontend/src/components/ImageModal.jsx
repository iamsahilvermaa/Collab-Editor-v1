import { useRef, useState } from 'react';
import Modal from './Modal.jsx';

const MAX_BYTES = 350_000;
const WIDTHS = ['25%', '50%', '75%', '100%'];
const ALIGNS = [
  ['center', 'Center'],
  ['left', 'Left'],
  ['right', 'Right'],
  ['wrapLeft', 'Wrap left'],
  ['wrapRight', 'Wrap right'],
];

function cropDataUrl(src, insets) {
  const { left, top, right, bottom } = insets;
  if (!left && !top && !right && !bottom) return Promise.resolve(src);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const x = (img.width * left) / 100;
      const y = (img.height * top) / 100;
      const w = Math.max(1, img.width * (1 - (left + right) / 100));
      const h = Math.max(1, img.height * (1 - (top + bottom) / 100));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w);
      canvas.height = Math.round(h);
      canvas.getContext('2d').drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Could not crop that image.'));
    img.src = src;
  });
}

export default function ImageModal({ onInsert, onClose, toast }) {
  const fileRef = useRef(null);
  const [url, setUrl] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [alt, setAlt] = useState('');
  const [caption, setCaption] = useState('');
  const [width, setWidth] = useState('100%');
  const [align, setAlign] = useState('center');
  const [insets, setInsets] = useState({ left: 0, top: 0, right: 0, bottom: 0 });
  const [busy, setBusy] = useState(false);
  const preview = fileUrl || url;

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Choose an image file', 'warn'); return; }
    if (file.size > MAX_BYTES) { toast('Keep images under 350 KB so they stay in the shared text', 'warn'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || '');
      if (data.length > MAX_BYTES * 1.4) { toast('That image is too large after encoding', 'warn'); return; }
      setFileUrl(data);
      setUrl('');
      if (!alt) setAlt(file.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    const src = fileUrl || url.trim();
    if (!src) return;
    setBusy(true);
    try {
      const cropped = fileUrl ? await cropDataUrl(fileUrl, insets) : src;
      if (cropped.startsWith('data:') && cropped.length > MAX_BYTES * 1.5) {
        toast('Cropped image is still too large', 'warn');
        return;
      }
      onInsert({ url: cropped, alt: alt.trim() || 'image', caption: caption.trim(), width, align });
    } catch (err) {
      toast(err.message || 'Could not insert image', 'warn');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Insert image" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Image URL
          <input
            value={url}
            onChange={(e) => { setUrl(e.target.value); setFileUrl(''); }}
            placeholder="https://…"
            autoFocus
          />
        </label>
        <div className="row-actions">
          <button type="button" className="chip" onClick={() => fileRef.current?.click()}>From this device</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        </div>
        {preview && (
          <div className="img-preview">
            <img src={preview} alt="" />
          </div>
        )}
        {fileUrl && (
          <fieldset className="crop-fields">
            <legend>Crop (percent from each edge)</legend>
            {['left', 'top', 'right', 'bottom'].map((side) => (
              <label key={side}>{side}
                <input
                  type="range" min="0" max="40" value={insets[side]}
                  onChange={(e) => setInsets((v) => ({ ...v, [side]: Number(e.target.value) }))}
                />
              </label>
            ))}
          </fieldset>
        )}
        <label>Alt text
          <input value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Describe the image" maxLength={200} />
        </label>
        <label>Caption
          <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Optional caption under the image" maxLength={200} />
        </label>
        <label>Width
          <select value={width} onChange={(e) => setWidth(e.target.value)}>
            {WIDTHS.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </label>
        <label>Alignment
          <select value={align} onChange={(e) => setAlign(e.target.value)}>
            {ALIGNS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button className="btn-primary" disabled={busy || !(fileUrl || url.trim())}>{busy ? 'Inserting…' : 'Insert'}</button>
      </form>
    </Modal>
  );
}
