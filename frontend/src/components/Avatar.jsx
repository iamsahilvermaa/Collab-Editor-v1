import { colorFor } from '../protocol.js';

// Round initial badge. The colour comes from the person's id, so the same person has the
// same colour in the presence row, the cursor labels and the access list.
export default function Avatar({ id, name = '?', size = 25, className = '', title, image }) {
  const hue = colorFor(id ?? name);
  return (
    <span
      className={`avatar ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.4)), background: hue, color: '#fff' }}
      title={title ?? name}
    >
      {image ? <img src={image} alt="" className="profile-avatar-img" /> : String(name).trim().slice(0, 1).toUpperCase() || '?'}
    </span>
  );
}
