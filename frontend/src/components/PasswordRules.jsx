// Same rules as the server (StrongPasswordValidator.java): 8+ characters,
// a letter, a number and a symbol. The server is the final judge.
export const passwordChecks = (pw) => [
  { ok: pw.length >= 8, text: 'At least 8 characters' },
  { ok: /[\p{L}\p{M}]/u.test(pw), text: 'A letter (a-z)' },
  { ok: /\p{N}/u.test(pw), text: 'A number (0-9)' },
  { ok: /[^\p{L}\p{M}\p{N}\s]/u.test(pw), text: 'A symbol (! @ # $ % ...)' },
];

export const isStrongPassword = (pw) =>
  passwordChecks(pw).every((c) => c.ok) && new TextEncoder().encode(pw).length <= 72;

export default function PasswordRules({ value }) {
  if (!value) return <p className="muted small">Use 8+ characters with a letter, a number and a symbol.</p>;
  return (
    <ul className="muted small" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {passwordChecks(value).map((c) => (
        <li key={c.text} style={{ color: c.ok ? 'var(--ok, #1a7f37)' : undefined }}>{c.ok ? '\u2713' : '\u25CB'} {c.text}</li>
      ))}
    </ul>
  );
}
