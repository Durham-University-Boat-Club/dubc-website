// A stand-in for GitHub, backed by a local clone, so the exec area can be tried without touching the real website.
// node dev/fake-github.mjs <path to a clone> [port]
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [dir, port = 8799] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1e8 }).trim();
const blob = (expr) => {
  try { const oid = git('rev-parse', '--verify', '-q', expr); return { oid, text: execFileSync('git', ['-C', dir, 'cat-file', 'blob', oid], { encoding: 'utf8' }) }; } catch { return null; }
};
// The same steps as GitHub's Git API: store blobs, build a tree on top of another, commit it, move the branch.
const input = (args, data, env = {}) => execFileSync('git', ['-C', dir, ...args], { input: data, env: { ...process.env, ...env } }).toString().trim();
function gitApi(kind, b) {
  if (kind === 'blobs') return { sha: input(['hash-object', '-w', '--stdin'], Buffer.from(b.content, b.encoding)) };
  if (kind === 'trees') {
    const env = { GIT_INDEX_FILE: join(tmpdir(), `fake-github-${process.pid}`) };
    input(['read-tree', b.base_tree], '', env);
    for (const e of b.tree) {
      const sha = e.content === undefined ? e.sha : input(['hash-object', '-w', '--stdin'], e.content);
      input(sha ? ['update-index', '--add', '--cacheinfo', `${e.mode},${sha},${e.path}`] : ['update-index', '--force-remove', e.path], '', env);
    }
    return { sha: input(['write-tree'], '', env) };
  }
  if (kind === 'commits') return { sha: input(['-c', 'user.name=bot', '-c', 'user.email=bot@example.com', 'commit-tree', b.tree, '-p', b.parents[0], '-m', b.message], '') };
  if (git('rev-parse', `${b.sha}^`) !== head()) return null;
  git('reset', '-q', '--hard', b.sha);
  return { ok: true };
}
const head = () => git('rev-parse', 'main');

function graphql({ query, variables: v }) {
  const repository = {};
  if (v.e) repository.object = { entries: git('ls-tree', '--name-only', v.e).split('\n').map((name) => ({ name, object: blob(`${v.e}/${name}`) })) };
  if (v.branch) repository.head = { oid: head(), tree: { oid: git('rev-parse', 'main^{tree}') } };
  for (const k of Object.keys(v).filter((x) => /^e\d+$/.test(x))) repository[k.replace('e', 'f')] = blob(v[k]);
  if (!query.includes('repository(')) return { errors: [{ message: 'unknown query' }] };
  return { data: { repository } };
}

createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const send = (data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (req.url === '/graphql') return send(graphql(JSON.parse(body)));
  const kind = req.url.match(/\/git\/(blobs|trees|commits|refs)/)?.[1];
  if (kind) { const out = gitApi(kind, JSON.parse(body)); return send(out ?? { message: 'Update is not a fast forward' }, out ? 201 : 422); }
  if (req.url.endsWith('/installation')) return send({ id: 1 });
  if (req.url.endsWith('/access_tokens')) return send({ token: 'fake', expires_at: new Date(Date.now() + 36e5).toISOString() }, 201);
  if (req.url.includes('/runs?')) return send({ workflow_runs: [{ status: 'completed', conclusion: 'success', updated_at: new Date().toISOString() }] });
  if (req.url.includes('/actions/workflows/')) return send({ state: 'active' });
  send({ message: 'Not found' }, 404);
}).listen(Number(port), () => console.log(`Fake GitHub for ${dir} on ${port}`));
