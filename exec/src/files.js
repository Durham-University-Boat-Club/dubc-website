// The private files manager. Nothing here ever goes to the public website or its repository.
import { all, log, one, run } from './db.js';
import { DAY, fail, now, text } from './util.js';

export const MAX_FILE = 25 * 1024 * 1024; // the store's own limit
const MAX_TOTAL = 1000 * 1000 * 1000; // the free plan's 1 GB
const PREVIEW = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/;

const fileName = (v) => text(v, 200, 'File name', true).replace(/[\u0000-\u001f/\\]/g, '-');
const folderId = async (env, id) => {
  if (!id) return null;
  return (await one(env.DB, 'SELECT id FROM folders WHERE id = ?', id))?.id ?? fail(404, 'That folder no longer exists.');
};
const getFile = async (env, id) => (await one(env.DB, 'SELECT * FROM files WHERE id = ?', id)) ?? fail(404, 'That file no longer exists.');

export async function list(env) {
  const [folders, files] = await Promise.all([
    all(env.DB, 'SELECT * FROM folders ORDER BY name COLLATE NOCASE'),
    all(env.DB, 'SELECT * FROM files ORDER BY name COLLATE NOCASE'),
  ]);
  return { folders, files, used: files.reduce((n, f) => n + f.size, 0), total: MAX_TOTAL };
}

export async function upload(env, me, request, params) {
  const size = Number(request.headers.get('Content-Length'));
  if (!size || !request.body) fail(400, 'That file is empty.');
  if (size > MAX_FILE) fail(413, 'Files can be up to 25 MB each.');
  const name = fileName(params.get('name'));
  const folder = await folderId(env, params.get('folder'));
  const { used } = await one(env.DB, 'SELECT COALESCE(SUM(size), 0) AS used FROM files');
  if (used + size > MAX_TOTAL) fail(507, 'The file store is full. Empty the bin or remove some large files first.');
  const id = crypto.randomUUID();
  await env.FILES.put(id, request.body);
  await run(env.DB, 'INSERT INTO files (id, name, folder, type, size, added, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, name, folder, text(request.headers.get('Content-Type'), 200, 'File type') || 'application/octet-stream', size, now(), me.name);
  await log(env.DB, me.name, `Added the file “${name}”`);
}

export async function download(env, id, inline) {
  const f = await getFile(env, id);
  const body = await env.FILES.get(id, 'stream');
  if (!body) fail(404, 'That file’s contents are missing. If it was only just added, try again in a minute.');
  const show = inline && PREVIEW.test(f.type);
  return new Response(body, { headers: {
    'Content-Type': show ? f.type : 'application/octet-stream',
    'Content-Disposition': `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
  } });
}

export async function updateFile(env, me, id, body) {
  const f = await getFile(env, id);
  if (body.deleted !== undefined) {
    await run(env.DB, 'UPDATE files SET deleted = ? WHERE id = ?', body.deleted ? now() : null, id);
    return log(env.DB, me.name, body.deleted ? `Put the file “${f.name}” in the bin` : `Restored the file “${f.name}”`);
  }
  const name = fileName(body.name);
  await run(env.DB, 'UPDATE files SET name = ?, folder = ? WHERE id = ?', name, await folderId(env, body.folder), id);
  await log(env.DB, me.name, `Renamed or moved the file “${name}”`);
}

export async function destroyFile(env, me, id) {
  const f = await getFile(env, id);
  if (!f.deleted) fail(400, 'Put the file in the bin first.');
  await env.FILES.delete(id);
  await run(env.DB, 'DELETE FROM files WHERE id = ?', id);
  await log(env.DB, me.name, `Deleted the file “${f.name}” for good`);
}

/** Anything in the bin for 30 days goes for good. Limited per run to stay inside the free plan. */
export async function emptyBin(env) {
  for (const f of await all(env.DB, 'SELECT id FROM files WHERE deleted < ? LIMIT 15', now() - 30 * DAY)) {
    await env.FILES.delete(f.id);
    await run(env.DB, 'DELETE FROM files WHERE id = ?', f.id);
  }
}

export async function addFolder(env, me, body) {
  const name = text(body.name, 100, 'Folder name', true);
  await run(env.DB, 'INSERT INTO folders VALUES (?, ?, ?)', crypto.randomUUID(), name, await folderId(env, body.parent));
  await log(env.DB, me.name, `Added the folder “${name}”`);
}
export async function renameFolder(env, me, id, body) {
  await folderId(env, id);
  const name = text(body.name, 100, 'Folder name', true);
  await run(env.DB, 'UPDATE folders SET name = ? WHERE id = ?', name, id);
  await log(env.DB, me.name, `Renamed a folder to “${name}”`);
}
export async function removeFolder(env, me, id) {
  const f = await one(env.DB, 'SELECT * FROM folders WHERE id = ?', id) ?? fail(404, 'That folder no longer exists.');
  const inside = await one(env.DB, 'SELECT (SELECT COUNT(*) FROM files WHERE folder = ?1 AND deleted IS NULL) + (SELECT COUNT(*) FROM folders WHERE parent = ?1) AS n', id);
  if (inside.n) fail(400, 'Only empty folders can be deleted. Move or delete what’s inside first.');
  await env.DB.batch([
    env.DB.prepare('UPDATE files SET folder = NULL WHERE folder = ?').bind(id), // binned files restore to the top level
    env.DB.prepare('DELETE FROM folders WHERE id = ?').bind(id),
  ]);
  await log(env.DB, me.name, `Deleted the folder “${f.name}”`);
}

// Club accounts: a register of what exists and who looks after it. It deliberately has no place for a password.
export const listAccounts = (env) => all(env.DB, 'SELECT * FROM accounts ORDER BY name COLLATE NOCASE');
export async function saveAccount(env, me, id, body) {
  const url = text(body.url, 500, 'Web address');
  if (url && !/^https?:\/\//i.test(url)) fail(400, 'The web address should start with https://');
  const v = [text(body.name, 100, 'Account name', true), url, text(body.username, 200, 'Username'), text(body.holder, 200, 'Looked after by'), text(body.stored, 200, 'Where the password is'), text(body.notes, 2000, 'Notes')];
  if (id) await run(env.DB, 'UPDATE accounts SET name = ?, url = ?, username = ?, holder = ?, stored = ?, notes = ? WHERE id = ?', ...v, id);
  else await run(env.DB, 'INSERT INTO accounts (name, url, username, holder, stored, notes, id) VALUES (?, ?, ?, ?, ?, ?, ?)', ...v, crypto.randomUUID());
  await log(env.DB, me.name, `${id ? 'Updated' : 'Added'} the club account “${v[0]}”`);
}
export async function removeAccount(env, me, id) {
  const a = await one(env.DB, 'SELECT name FROM accounts WHERE id = ?', id) ?? fail(404, 'That account is no longer on the list.');
  await run(env.DB, 'DELETE FROM accounts WHERE id = ?', id);
  await log(env.DB, me.name, `Removed the club account “${a.name}”`);
}
