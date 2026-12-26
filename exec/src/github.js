// Reads and saves the website's content. The exec area has its own GitHub App, so nobody on the exec needs a GitHub login
// and nothing expires when a member leaves.
import { getSetting, setSetting } from './db.js';
import { b64url, fail, now } from './util.js';

const HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'dubc-exec', 'X-GitHub-Api-Version': '2022-11-28' };
const call = (env, path, auth, init = {}) => fetch(env.GITHUB_API + path, {
  ...init, headers: { ...HEADERS, ...(auth && { Authorization: `Bearer ${auth}` }), ...(init.body && { 'Content-Type': 'application/json' }) },
});

// GitHub's key is PKCS#1; WebCrypto wants PKCS#8, which is the same key inside a short wrapper.
const der = (tag, bytes) => {
  const n = bytes.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Uint8Array.from([tag, ...len, ...bytes]);
};
async function appJwt(app) {
  const pkcs1 = Uint8Array.from(atob(app.pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const rsa = [0x30, 0x0d, 6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 1, 1, 1, 5, 0];
  const pkcs8 = der(0x30, [2, 1, 0, ...rsa, ...der(4, pkcs1)]);
  const key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = `${b64url('{"alg":"RS256","typ":"JWT"}')}.${b64url(JSON.stringify({ iat: now() - 60, exp: now() + 540, iss: String(app.id) }))}`;
  return `${head}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head)))}`;
}

async function token(env) {
  const saved = await getSetting(env.DB, 'github_token');
  if (saved && saved.expires > now() + 300) return saved.token;
  const app = await getSetting(env.DB, 'github_app');
  if (!app) fail(503, 'The website isn’t connected yet. Open Setup to connect it.');
  const jwt = await appJwt(app);
  const found = await call(env, `/repos/${env.GITHUB_REPO}/installation`, jwt);
  if (!found.ok) fail(503, 'The website connection isn’t finished. Open Setup and choose “Install”.');
  const made = await call(env, `/app/installations/${(await found.json()).id}/access_tokens`, jwt, { method: 'POST' });
  if (!made.ok) fail(502, 'GitHub refused the website connection. Try again in a minute.');
  const t = await made.json();
  await setSetting(env.DB, 'github_token', { token: t.token, expires: Math.floor(Date.parse(t.expires_at) / 1000) });
  return t.token;
}

async function graphql(env, query, variables) {
  const res = await call(env, '/graphql', await token(env), { method: 'POST', body: JSON.stringify({ query, variables }) });
  if (!res.ok) fail(502, 'GitHub isn’t answering. Nothing was changed, so please try again in a minute.');
  return res.json();
}
const repoVars = (env) => { const [owner, name] = env.GITHUB_REPO.split('/'); return { owner, name }; };

async function query(env, fields, vars = {}, types = '') {
  const out = await graphql(env, `query($owner:String!,$name:String!${types}){repository(owner:$owner,name:$name){${fields}}}`, { ...repoVars(env), ...vars });
  if (!out.data?.repository) fail(502, 'GitHub couldn’t find the website’s files.');
  return out.data.repository;
}

/** Text of every file in a folder, in one request. */
export async function readFolder(env, path) {
  const r = await query(env, 'object(expression:$e){...on Tree{entries{name object{...on Blob{oid text}}}}}', { e: `${env.GITHUB_BRANCH}:${path}` }, ',$e:String!');
  return (r.object?.entries ?? []).filter((f) => f.object?.oid).map((f) => ({ path: `${path}/${f.name}`, oid: f.object.oid, text: f.object.text }));
}

/** Files at a commit or branch: { path: { oid, text } | null }, plus the branch's latest commit and its tree. */
export async function readFiles(env, paths, ref = env.GITHUB_BRANCH) {
  const vars = Object.fromEntries(paths.map((p, i) => [`e${i}`, `${ref}:${p}`]));
  const r = await query(env, `head:object(expression:$branch){oid ...on Commit{tree{oid}}} ${paths.map((_, i) => `f${i}:object(expression:$e${i}){...on Blob{oid text}}`).join(' ')}`,
    { ...vars, branch: env.GITHUB_BRANCH }, ',$branch:String!' + paths.map((_, i) => `,$e${i}:String!`).join(''));
  return { head: r.head.oid, tree: r.head.tree.oid, files: Object.fromEntries(paths.map((p, i) => [p, r[`f${i}`] ?? null])) };
}

const post = async (env, path, body, method = 'POST') => call(env, `/repos/${env.GITHUB_REPO}/git/${path}`, await token(env), { method, body });

/** Hands a photo to GitHub ready for the next commit. The browser has already wrapped it in the form GitHub wants. */
export async function addPhoto(env, request) {
  if (!(Number(request.headers.get('Content-Length')) < 8_000_000)) fail(413, 'That photo is too large.');
  const res = await post(env, 'blobs', await request.arrayBuffer());
  if (!res.ok) fail(502, 'That photo couldn’t be saved. Nothing was changed.');
  return { sha: (await res.json()).sha };
}

/**
 * Saves files as one commit. `files` is [{ path, text }] with text null to delete, `photos` is [{ path, sha }], and `base`
 * holds the version of each file the editor started from (null for a new file), so two people editing the same thing
 * can't silently overwrite each other.
 */
export async function commit(env, { message, files, photos = [], base }) {
  const entry = { mode: '100644', type: 'blob' };
  const changes = [...files.map((f) => ({ path: f.path, ...entry, ...(f.text === null ? { sha: null } : { content: f.text }) })), ...photos.map((p) => ({ path: p.path, ...entry, sha: p.sha }))];
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = await readFiles(env, Object.keys(base));
    for (const [path, oid] of Object.entries(base)) {
      if ((now.files[path]?.oid ?? null) !== oid) fail(409, 'Someone else has changed this since you opened it. Reload to see their version, then make your change again.');
    }
    const tree = await post(env, 'trees', JSON.stringify({ base_tree: now.tree, tree: changes }));
    const made = tree.ok && await post(env, 'commits', JSON.stringify({ message, tree: (await tree.json()).sha, parents: [now.head] }));
    if (!made?.ok) {
      console.error('commit failed', tree.status, made && made.status);
      fail(502, 'The website couldn’t save that. Nothing was changed.');
    }
    const { sha } = await made.json();
    const moved = await post(env, `refs/heads/${env.GITHUB_BRANCH}`, JSON.stringify({ sha, force: false }), 'PATCH');
    if (moved.ok) return sha;
    if (moved.status !== 422 && moved.status !== 409) fail(502, 'The website couldn’t save that. Nothing was changed.');
    // Someone else saved in the last moment: look again and retry on top of their change.
  }
  fail(409, 'Someone else is saving at the same time. Please try again.');
}

const WORKFLOW = 'actions/workflows/deploy.yml';
export async function publishStatus(env) {
  const res = await call(env, `/repos/${env.GITHUB_REPO}/${WORKFLOW}/runs?per_page=1&branch=${env.GITHUB_BRANCH}`, await token(env));
  const run = res.ok && (await res.json()).workflow_runs?.[0];
  if (!run) return { state: 'unknown' };
  if (run.status !== 'completed') return { state: 'publishing' };
  return { state: run.conclusion === 'success' ? 'live' : run.conclusion === 'cancelled' ? 'unknown' : 'failed', at: run.updated_at };
}

/** GitHub switches off scheduled publishing after 60 quiet days, which would also stop edits going live. Switch it back on. */
export async function keepPublishing(env) {
  const auth = await token(env);
  const path = `/repos/${env.GITHUB_REPO}/${WORKFLOW}`;
  const wf = await (await call(env, path, auth)).json();
  if (wf.state !== 'disabled_inactivity') return;
  await call(env, `${path}/enable`, auth, { method: 'PUT' });
  await call(env, `${path}/dispatches`, auth, { method: 'POST', body: JSON.stringify({ ref: env.GITHUB_BRANCH }) });
}

// Setup: GitHub creates the App from this description after one click, then sends back a code to swap for its key.
export async function beginConnect(env, origin) {
  const state = crypto.randomUUID();
  await setSetting(env.DB, 'github_state', { state, expires: now() + 3600 });
  return {
    action: `https://github.com/organizations/${env.GITHUB_REPO.split('/')[0]}/settings/apps/new?state=${state}`,
    manifest: JSON.stringify({
      name: 'DUBC exec area', url: origin, redirect_url: `${origin}/setup/github`, setup_url: `${origin}/setup`, public: false,
      hook_attributes: { url: `${origin}/unused`, active: false }, default_permissions: { contents: 'write', actions: 'write', metadata: 'read' }, default_events: [],
    }),
  };
}
export async function finishConnect(env, params) {
  const saved = await getSetting(env.DB, 'github_state');
  if (!saved || saved.state !== params.get('state') || saved.expires < now()) fail(400, 'That setup link has expired. Start again from Setup.');
  const res = await call(env, `/app-manifests/${encodeURIComponent(params.get('code') ?? '')}/conversions`, null, { method: 'POST' });
  if (!res.ok) fail(502, 'GitHub didn’t finish the connection. Start again from Setup.');
  const app = await res.json();
  await setSetting(env.DB, 'github_app', { id: app.id, slug: app.slug, pem: app.pem });
  await setSetting(env.DB, 'github_token', { token: '', expires: 0 });
  await setSetting(env.DB, 'github_state', { state: '', expires: 0 });
  return `https://github.com/apps/${app.slug}/installations/new`;
}
export async function connection(env) {
  const app = await getSetting(env.DB, 'github_app');
  if (!app) return { step: 'connect' };
  try { await token(env); return { step: 'done' }; } catch { return { step: 'install', url: `https://github.com/apps/${app.slug}/installations/new` }; }
}
