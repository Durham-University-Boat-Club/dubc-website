// What the exec may change on the website: only the places listed in .pages.yml, plus photos.
import schema from './schema.json';
import { all, log, one, run } from './db.js';
import { commit, readFiles, readFolder } from './github.js';
import { fail, text } from './util.js';

const PHOTO = /^public\/images\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:jpg|png|webp)$/;
const places = schema.map((c) => (c.type === 'file'
  ? (p) => p === c.path
  : (p) => p.startsWith(`${c.path}/`) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(p.slice(c.path.length + 1)) && p.endsWith(c.format === 'yaml' ? '.yml' : '.md')));
export const isContent = (p) => typeof p === 'string' && places.some((ok) => ok(p));
export const isPhoto = (p) => typeof p === 'string' && PHOTO.test(p);

export async function read(env, name) {
  const c = schema.find((x) => x.name === name) ?? fail(404, 'There’s no such section.');
  if (c.type === 'file') return [{ path: c.path, ...((await readFiles(env, [c.path])).files[c.path] ?? fail(404, 'That page’s file is missing.')) }];
  return readFolder(env, c.path);
}

/** body: { message, files: [{ path, oid, text }], photos: [{ path, sha }] }. text: null deletes the file. */
export async function save(env, me, body) {
  const files = Array.isArray(body.files) ? body.files : [];
  const photos = Array.isArray(body.photos) ? body.photos : [];
  if (!files.length || files.length > 150 || photos.length > 30) fail(400, 'There’s nothing to save.');
  if (!files.every((f) => isContent(f.path) && (f.text === null || typeof f.text === 'string'))) fail(400, 'That part of the website can’t be edited here.');
  if (!photos.every((p) => isPhoto(p.path) && /^[0-9a-f]{40}$/.test(p.sha))) fail(400, 'That photo can’t be used.');
  const message = text(body.message, 200, 'Description', true).replace(/\s+/g, ' ');
  const sha = await commit(env, { message, files, photos, base: Object.fromEntries([...files.map((f) => [f.path, f.oid ?? null]), ...photos.map((p) => [p.path, null])]) });
  await log(env.DB, me.name, message, sha, files.map((f) => f.path));
}

export const activity = (env) => all(env.DB, 'SELECT id, at, who, what, undone, sha IS NOT NULL AS edit FROM activity ORDER BY id DESC LIMIT 200');

/** Puts the files in one edit back to how they were, as long as nobody has changed them since. */
export async function undo(env, me, id) {
  const entry = await one(env.DB, 'SELECT * FROM activity WHERE id = ? AND sha IS NOT NULL AND undone = 0', id) ?? fail(404, 'That change can’t be undone.');
  const paths = JSON.parse(entry.paths);
  const before = (await readFiles(env, paths, `${entry.sha}^`)).files;
  const after = (await readFiles(env, paths, entry.sha)).files;
  const message = `Undid: ${entry.what}`.slice(0, 200);
  const sha = await commit(env, {
    message,
    files: paths.map((p) => ({ path: p, text: before[p]?.text ?? null })),
    base: Object.fromEntries(paths.map((p) => [p, after[p]?.oid ?? null])),
  });
  await run(env.DB, 'UPDATE activity SET undone = 1 WHERE id = ?', id);
  await log(env.DB, me.name, message, sha, paths);
}
