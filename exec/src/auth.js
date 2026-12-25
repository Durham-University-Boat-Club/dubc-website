// Email and password login. The browser stretches the password (PBKDF2, 600,000 rounds) before sending it, because
// Cloudflare's free plan allows too little CPU to do that here. We store only a salted hash of the stretched value.
import { all, log, one, run } from './db.js';
import { DAY, email, fail, now, randomToken, sha256, text } from './util.js';

const SESSION_DAYS = 14;
const LINK_DAYS = 7;
const COOKIE = '__Host-exec';
const today = () => new Date().toISOString().slice(0, 10);
const isKey = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const readCookie = (request) => request.headers.get('Cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})`))?.[1];

export async function currentMember(env, request) {
  const token = readCookie(request);
  if (!token) return null;
  return one(env.DB, `SELECT m.id, m.name, m.email, m.role FROM sessions s JOIN members m ON m.id = s.member_id
    WHERE s.hash = ? AND s.expires > ? AND (m.ends IS NULL OR m.ends >= ?)`, await sha256(token), now(), today());
}

async function startSession(env, memberId) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await sha256(token), memberId, now() + SESSION_DAYS * DAY),
    env.DB.prepare('UPDATE members SET last_seen = ? WHERE id = ?').bind(now(), memberId),
  ]);
  return cookie(token, SESSION_DAYS * DAY);
}

// Records the attempt first, so parallel guesses can't slip past the limit.
async function limit(env, checks) {
  const since = now() - 15 * 60;
  await env.DB.batch(checks.map(([who]) => env.DB.prepare('INSERT INTO attempts VALUES (?, ?)').bind(who, now())));
  for (const [who, max] of checks) {
    const { n } = await one(env.DB, 'SELECT COUNT(*) AS n FROM attempts WHERE who = ? AND at > ?', who, since);
    if (n > max) fail(429, 'Too many attempts. Please wait 15 minutes and try again.');
  }
}
const ip = (request) => request.headers.get('CF-Connecting-IP') ?? 'local';

export async function login(env, request, body) {
  const address = email(body.email);
  const pair = `login:${address}:${ip(request)}`;
  await limit(env, [[pair, 8], [`ip:${ip(request)}`, 40], [`login:${address}`, 60]]);
  const m = await one(env.DB, 'SELECT * FROM members WHERE email = ?', address);
  const ok = m?.hash && isKey(body.key) && (await sha256(m.salt + body.key)) === m.hash;
  if (!ok) fail(401, 'That email and password don’t match. Any other exec member can send you a new sign-in link.');
  if (m.ends && m.ends < today()) fail(403, 'Your exec access has ended. A current exec member can extend it.');
  await run(env.DB, 'DELETE FROM attempts WHERE who = ?', pair);
  return startSession(env, m.id);
}

/** Checks a signed-in member's own password again before something sensitive. */
export async function confirmPassword(env, request, me, key) {
  const who = `confirm:${me.id}`;
  await limit(env, [[who, 8], [`ip:${ip(request)}`, 40]]);
  const m = await one(env.DB, 'SELECT salt, hash FROM members WHERE id = ?', me.id);
  if (!m?.hash || !isKey(key) || (await sha256(m.salt + key)) !== m.hash) fail(403, 'That isn’t your exec password.');
  await run(env.DB, 'DELETE FROM attempts WHERE who = ?', who);
}

export async function logout(env, request) {
  const token = readCookie(request);
  if (token) await run(env.DB, 'DELETE FROM sessions WHERE hash = ?', await sha256(token));
  return cookie('', 0);
}

// One-time links: used to join, and to set a new password.
export async function makeLink(env, memberId) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM links WHERE member_id = ?').bind(memberId),
    env.DB.prepare('INSERT INTO links VALUES (?, ?, ?)').bind(await sha256(token), memberId, now() + LINK_DAYS * DAY),
  ]);
  return token;
}

export async function readLink(env, token) {
  const m = isKey(token) && await one(env.DB, `SELECT m.id, m.name, m.email FROM links l JOIN members m ON m.id = l.member_id
    WHERE l.hash = ? AND l.expires > ? AND (m.ends IS NULL OR m.ends >= ?)`, await sha256(token), now(), today());
  return m || fail(410, 'This link has already been used or has expired. Ask an exec member for a new one.');
}

export async function useLink(env, body) {
  const m = await readLink(env, body.token);
  if (!isKey(body.key)) fail(400, 'Please choose a password.');
  const used = await run(env.DB, 'DELETE FROM links WHERE hash = ?', await sha256(body.token));
  if (!used.meta.changes) fail(410, 'This link has already been used.');
  const salt = randomToken();
  await env.DB.batch([
    env.DB.prepare('UPDATE members SET salt = ?, hash = ? WHERE id = ?').bind(salt, await sha256(salt + body.key), m.id),
    env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(m.id),
  ]);
  await log(env.DB, m.name, 'Set a new password');
  return startSession(env, m.id);
}

// The recovery key creates the first exec member, and gets the club back in if nobody can sign in.
export async function recover(env, request, body) {
  await limit(env, [[`recover:${ip(request)}`, 8], ['recover', 40]]);
  if (!env.RECOVERY_KEY || env.RECOVERY_KEY.length < 20) fail(503, 'No recovery key has been set up.');
  if ((await sha256(String(body.recoveryKey ?? '').trim())) !== (await sha256(env.RECOVERY_KEY.trim()))) fail(401, 'That recovery key isn’t right.');
  const address = email(body.email);
  const name = text(body.name, 100, 'Name', true);
  await run(env.DB, `INSERT INTO members (id, name, email, created) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO UPDATE SET ends = NULL`,
    crypto.randomUUID(), name, address, now());
  const { id } = await one(env.DB, 'SELECT id FROM members WHERE email = ?', address);
  await log(env.DB, name, 'Used the recovery key');
  return makeLink(env, id);
}

export const listMembers = (env) => all(env.DB, `SELECT id, name, email, role, ends, last_seen, hash IS NOT NULL AS joined FROM members ORDER BY name COLLATE NOCASE`);

const endDate = (v) => {
  if (!v) return null;
  if (!/^\d{4}-\d\d-\d\d$/.test(v)) fail(400, 'That end date doesn’t look right.');
  return v;
};

export async function addMember(env, me, body) {
  const m = { id: crypto.randomUUID(), name: text(body.name, 100, 'Name', true), email: email(body.email), role: text(body.role, 100, 'Role'), ends: endDate(body.ends) };
  if (await one(env.DB, 'SELECT 1 FROM members WHERE email = ?', m.email)) fail(409, 'Someone with that email is already on the list.');
  await run(env.DB, 'INSERT INTO members (id, name, email, role, ends, created) VALUES (?, ?, ?, ?, ?, ?)', m.id, m.name, m.email, m.role, m.ends, now());
  await log(env.DB, me.name, `Added ${m.name} to the exec`);
  return makeLink(env, m.id);
}

const find = async (env, id) => (await one(env.DB, 'SELECT * FROM members WHERE id = ?', id)) ?? fail(404, 'That person is no longer on the list.');

export async function updateMember(env, me, id, body) {
  const m = await find(env, id);
  const ends = endDate(body.ends);
  if (id === me.id && ends && ends < today()) fail(400, 'You can’t end your own access. Ask another exec member.');
  await run(env.DB, 'UPDATE members SET name = ?, role = ?, ends = ? WHERE id = ?', text(body.name, 100, 'Name', true), text(body.role, 100, 'Role'), ends, id);
  await log(env.DB, me.name, `Updated ${m.name}’s exec details`);
}

export async function newLink(env, me, id) {
  const m = await find(env, id);
  await log(env.DB, me.name, `Made a new sign-in link for ${m.name}`);
  return makeLink(env, id);
}

export async function removeMember(env, me, id) {
  if (id === me.id) fail(400, 'You can’t remove yourself. Ask another exec member to do it.');
  const m = await find(env, id);
  await env.DB.batch(['sessions WHERE member_id', 'links WHERE member_id', 'members WHERE id'].map((t) => env.DB.prepare(`DELETE FROM ${t} = ?`).bind(id)));
  await log(env.DB, me.name, `Removed ${m.name} from the exec`);
}
