// Creates the database and file store if they don't exist yet, then deploys. Safe to run again at any time.
// Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and EXEC_RECOVERY_KEY.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { parse } from 'yaml';

const key = process.env.EXEC_RECOVERY_KEY ?? '';
if (key.length < 20) throw new Error('EXEC_RECOVERY_KEY must be at least 20 characters.');

const wrangler = (args, opts = {}) => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], ...opts });
const json = (out) => JSON.parse(out.slice(out.indexOf('[')));

const findDb = () => json(wrangler(['d1', 'list', '--json'])).find((d) => d.name === 'dubc-exec')?.uuid;
const findKv = () => json(wrangler(['kv', 'namespace', 'list'])).find((n) => n.title === 'dubc-exec-files')?.id;

let db = findDb();
if (!db) { wrangler(['d1', 'create', 'dubc-exec', '--location', 'weur']); db = findDb(); }
let kv = findKv();
if (!kv) { wrangler(['kv', 'namespace', 'create', 'dubc-exec-files']); kv = findKv(); }
if (!db || !kv) throw new Error('Could not find or create the database and file store.');

// JSONC is valid YAML once its comment lines are gone.
const config = parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
config.d1_databases[0].database_id = db;
config.kv_namespaces[0].id = kv;
writeFileSync('wrangler.deploy.json', JSON.stringify(config, null, 2));

// The key that encrypts saved passwords is made once and then left alone: replacing it would make them unreadable.
// So only make one when Cloudflare clearly says there isn't one, and stop on any error.
const cloudflare = async (path) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts${path}`, { headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } });
  const out = await res.json();
  if (!out.success) throw new Error(`Cloudflare refused: ${JSON.stringify(out.errors)}`);
  return out.result;
};
const exists = (await cloudflare('')).some((s) => s.id === config.name);
const hasVaultKey = exists && (await cloudflare(`/${config.name}/secrets`)).some((s) => s.name === 'VAULT_KEY');
const secrets = { RECOVERY_KEY: key, ...(!hasVaultKey && { VAULT_KEY: randomBytes(32).toString('hex') }) };
writeFileSync('.secrets.json', JSON.stringify(secrets), { mode: 0o600 });
try {
  console.log(wrangler(['deploy', '-c', 'wrangler.deploy.json', '--secrets-file', '.secrets.json']));
} finally {
  rmSync('.secrets.json');
}
