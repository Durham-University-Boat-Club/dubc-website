export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };
export const now = () => Math.floor(Date.now() / 1000);
export const DAY = 86400;

const enc = new TextEncoder();
export const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const randomToken = () => toHex(crypto.getRandomValues(new Uint8Array(32)));
export const b64url = (data) => btoa(String.fromCharCode(...new Uint8Array(typeof data === 'string' ? enc.encode(data) : data)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const text = (v, max, label, required = false) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(400, `${label} is needed.`);
  if (s.length > max) fail(400, `${label} is too long.`);
  return s;
};
export const email = (v) => {
  const s = text(v, 200, 'Email', true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(400, 'That email address doesn’t look right.');
  return s;
};
