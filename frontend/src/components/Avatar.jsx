import { colorFor } from '../protocol.js';

export default function Avatar({ id, name = '?', size = 28, className = '' }) {
  const hue = colorFor(id ?? name);
  return (
    <span
      className={`avatar ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.42, background: hue }}
      title={name}
    >
      {String(name).trim().slice(0, 1).toUpperCase() || '?'}
    </span>
  );
}
