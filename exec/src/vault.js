// Club accounts and their passwords. Passwords are encrypted with VAULT_KEY, which lives in Cloudflare's secrets and not in
// the database, so a copy of the database alone doesn't reveal them. Showing one needs the member's own password again.
import { confirmPassword } from './auth.js';
import { all, log, one, run } from './db.js';
import { fail, text } from './util.js';

const enc = new TextEncoder();
const bytes = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (x) => parseInt(x, 16));
const vaultKey = (env) => {
  if (!/^[0-9a-f]{64}$/.test(env.VAULT_KEY ?? '')) fail(503, 'Passwords can’t be saved yet because the exec area’s encryption key is missing. Run “Deploy exec area” again.');
  return crypto.subtle.importKey('raw', bytes(env.VAULT_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
};
// Tying each password to its account's id means one can't be swapped for another inside the database.
const cipher = (id, iv) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(id) });

async function seal(env, id, password) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(cipher(id, iv), await vaultKey(env), enc.encode(password));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)));
}
async function unseal(env, id, secret) {
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  const key = await vaultKey(env);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt(cipher(id, raw.slice(0, 12)), key, raw.slice(12)));
  } catch { return fail(422, 'This password can’t be unlocked. Reset it on the account itself, then save the new one here.'); }
}

export const listAccounts = (env) => all(env.DB, `SELECT id, name, url, username, holder, notes, secret IS NOT NULL AS has_password, changed
  FROM accounts ORDER BY name COLLATE NOCASE`);

/** An empty password leaves the saved one alone; forget: true removes it. */
export async function saveAccount(env, me, id, body) {
  const url = text(body.url, 500, 'Web address');
  if (url && !/^https?:\/\//i.test(url)) fail(400, 'The web address should start with https://');
  const name = text(body.name, 100, 'Account name', true);
  const password = typeof body.password === 'string' ? body.password : ''; // never trimmed: spaces can be part of it
  if (password.length > 500) fail(400, 'That password is too long.');
  const old = id && (await one(env.DB, 'SELECT secret, changed FROM accounts WHERE id = ?', id) ?? fail(404, 'That account is no longer on the list.'));
  id ??= crypto.randomUUID();
  const secret = password ? await seal(env, id, password) : body.forget ? null : old?.secret ?? null;
  const changed = password ? Math.floor(Date.now() / 1000) : secret ? old.changed : null;
  await run(env.DB, `INSERT INTO accounts (id, name, url, username, holder, notes, secret, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, url = excluded.url, username = excluded.username, holder = excluded.holder,
    notes = excluded.notes, secret = excluded.secret, changed = excluded.changed`,
  id, name, url, text(body.username, 200, 'Username'), text(body.holder, 200, 'Looked after by'), text(body.notes, 2000, 'Notes'), secret, changed);
  await log(env.DB, me.name, `${old ? 'Updated' : 'Added'} the club account “${name}”${password ? ' and its password' : ''}`);
}

export async function removeAccount(env, me, id) {
  const a = await one(env.DB, 'SELECT name FROM accounts WHERE id = ?', id) ?? fail(404, 'That account is no longer on the list.');
  await run(env.DB, 'DELETE FROM accounts WHERE id = ?', id);
  await log(env.DB, me.name, `Removed the club account “${a.name}”`);
}

export async function reveal(env, request, me, id, body) {
  await confirmPassword(env, request, me, body.key);
  const a = await one(env.DB, 'SELECT name, secret FROM accounts WHERE id = ?', id);
  if (!a?.secret) fail(404, 'There’s no password saved for that account.');
  const password = await unseal(env, id, a.secret);
  await log(env.DB, me.name, `Looked at the password for “${a.name}”`);
  return { password };
}
