import * as auth from './auth.js';
import * as content from './content.js';
import * as files from './files.js';
import * as github from './github.js';
import * as vault from './vault.js';
import { log, prepare, run } from './db.js';
import { fail, HttpError, now } from './util.js';

const json = (data, headers = {}) => Response.json(data ?? { ok: true }, { headers });

// Routes anyone can call. Everything else needs a signed-in, current exec member.
const open = {
  'POST login': async ({ env, request, body }) => json(null, { 'Set-Cookie': await auth.login(env, request, body) }),
  'POST logout': async ({ env, request }) => json(null, { 'Set-Cookie': await auth.logout(env, request) }),
  'POST link': async ({ env, body }) => { const { name, email } = await auth.readLink(env, body.token); return json({ name, email }); },
  'POST password': async ({ env, body }) => json(null, { 'Set-Cookie': await auth.useLink(env, body) }),
  'POST recover': async ({ env, request, body }) => json({ token: await auth.recover(env, request, body) }),
};

const members = {
  'GET me': ({ env, me }) => ({ me, site: env.SITE_URL, photos: `https://raw.githubusercontent.com/${env.GITHUB_REPO}/${env.GITHUB_BRANCH}/public` }),
  'GET status': ({ env }) => github.publishStatus(env),

  'GET members': ({ env }) => auth.listMembers(env),
  'POST members': async ({ env, me, body }) => ({ token: await auth.addMember(env, me, body) }),
  'PATCH members/:id': ({ env, me, id, body }) => auth.updateMember(env, me, id, body),
  'POST members/:id': async ({ env, me, id }) => ({ token: await auth.newLink(env, me, id) }),
  'DELETE members/:id': ({ env, me, id }) => auth.removeMember(env, me, id),

  'GET content/:id': ({ env, id }) => content.read(env, id),
  'PUT photo': ({ env, request }) => github.addPhoto(env, request),
  'POST content': ({ env, me, body }) => content.save(env, me, body),
  'GET activity': ({ env }) => content.activity(env),
  'POST undo/:id': ({ env, me, id }) => content.undo(env, me, id),

  'GET files': ({ env }) => files.list(env),
  'GET files/:id': ({ env, id, url }) => files.download(env, id, url.searchParams.has('view')),
  'PUT files': ({ env, me, request, url }) => files.upload(env, me, request, url.searchParams),
  'PATCH files/:id': ({ env, me, id, body }) => files.updateFile(env, me, id, body),
  'DELETE files/:id': ({ env, me, id }) => files.destroyFile(env, me, id),
  'POST folders': ({ env, me, body }) => files.addFolder(env, me, body),
  'PATCH folders/:id': ({ env, me, id, body }) => files.renameFolder(env, me, id, body),
  'DELETE folders/:id': ({ env, me, id }) => files.removeFolder(env, me, id),

  'GET accounts': ({ env }) => vault.listAccounts(env),
  'POST accounts': ({ env, me, body }) => vault.saveAccount(env, me, null, body),
  'PATCH accounts/:id': ({ env, me, id, body }) => vault.saveAccount(env, me, id, body),
  'DELETE accounts/:id': ({ env, me, id }) => vault.removeAccount(env, me, id),
  'POST reveal/:id': ({ env, request, me, id, body }) => vault.reveal(env, request, me, id, body),

  'GET setup': ({ env }) => github.connection(env),
  'POST setup': ({ env, url }) => github.beginConnect(env, url.origin),
};

async function api(request, env, url) {
  const [name, id, extra] = url.pathname.slice('/api/'.length).split('/');
  if (extra !== undefined) fail(404, 'Not found.');
  const route = `${request.method} ${name}${id ? '/:id' : ''}`;
  // Browsers always say where a change came from; refuse any that didn't come from the exec area itself.
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) fail(403, 'That request didn’t come from the exec area.');
  const isJson = request.headers.get('Content-Type')?.startsWith('application/json') && request.method !== 'PUT';
  const body = (isJson && await request.json().catch(() => null)) || {};
  const ctx = { env, request, url, id, body };
  if (Object.hasOwn(open, route)) return open[route](ctx);
  ctx.me = await auth.currentMember(env, request) ?? fail(401, 'Please sign in.');
  if (!Object.hasOwn(members, route)) fail(404, 'Not found.');
  const out = await members[route](ctx);
  return out instanceof Response ? out : json(out);
}

async function handle(request, env) {
  const url = new URL(request.url);
  await prepare(env.DB);
  if (url.pathname.startsWith('/api/')) return api(request, env, url);
  if (url.pathname === '/setup/github') {
    const me = await auth.currentMember(env, request) ?? fail(401, 'Please sign in to the exec area first.');
    const next = await github.finishConnect(env, url.searchParams);
    await log(env.DB, me.name, 'Connected the exec area to the website');
    return Response.redirect(next, 302);
  }
  return env.ASSETS.fetch(request);
}

const CSP = (env) => [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "connect-src 'self'", "font-src 'self'",
  `img-src 'self' data: blob: https://raw.githubusercontent.com ${new URL(env.SITE_URL).origin}`,
  "form-action 'self' https://github.com", "frame-ancestors 'none'", "base-uri 'none'",
].join('; ');

export default {
  async fetch(request, env) {
    let res;
    try {
      res = await handle(request, env);
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      const status = e instanceof HttpError ? e.status : 500;
      res = Response.json({ error: status === 500 ? 'Something went wrong. Please try again.' : e.message }, { status });
    }
    res = new Response(res.body, res);
    const url = new URL(request.url);
    // PDFs need the browser's own viewer, which a strict policy would block. They can't run scripts on this site.
    if (res.headers.get('Content-Type') !== 'application/pdf') res.headers.set('Content-Security-Policy', CSP(env));
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('X-Frame-Options', 'DENY');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('X-Robots-Tag', 'noindex');
    if (url.protocol === 'https:') res.headers.set('Strict-Transport-Security', 'max-age=31536000');
    if (url.pathname.startsWith('/api/')) res.headers.set('Cache-Control', 'no-store');
    return res;
  },

  async scheduled(_event, env) {
    await prepare(env.DB);
    for (const [table, column, before] of [['sessions', 'expires', now()], ['links', 'expires', now()], ['attempts', 'at', now() - 3600]]) {
      await run(env.DB, `DELETE FROM ${table} WHERE ${column} < ?`, before);
    }
    await files.emptyBin(env);
    await github.keepPublishing(env);
  },
};
