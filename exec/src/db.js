// All private data lives in this D1 database. File contents live in the FILES store, keyed by files.id.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT '',
    ends TEXT, salt TEXT, hash TEXT, created INTEGER NOT NULL, last_seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (who TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS attempts_who ON attempts (who, at)`,
  `CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT)`,
  `CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, type TEXT NOT NULL, size INTEGER NOT NULL,
    added INTEGER NOT NULL, added_by TEXT NOT NULL, deleted INTEGER)`,
  `CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', username TEXT NOT NULL DEFAULT '',
    holder TEXT NOT NULL DEFAULT '', stored TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL,
    sha TEXT, paths TEXT, undone INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
];
const FOLDERS = ['Contacts', 'How the club is run', 'Procedures', 'Socials and media', 'Handover'];

let ready;
export function prepare(db) {
  ready ??= db.batch([
    ...SCHEMA.map((s) => db.prepare(s)),
    ...FOLDERS.map((name, i) => db.prepare(`INSERT INTO folders (id, name) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')`).bind(`start-${i}`, name)),
    db.prepare(`INSERT OR IGNORE INTO settings VALUES ('seeded', '1')`),
  ]).catch((e) => { ready = undefined; throw e; });
  return ready;
}

export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

export const getSetting = async (db, key) => {
  const row = await one(db, 'SELECT value FROM settings WHERE key = ?', key);
  return row && JSON.parse(row.value);
};
export const setSetting = (db, key, value) => run(db, 'INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));

export const log = (db, who, what, sha = null, paths = null) =>
  run(db, 'INSERT INTO activity (at, who, what, sha, paths) VALUES (?, ?, ?, ?, ?)', Math.floor(Date.now() / 1000), who, what, sha, paths && JSON.stringify(paths));
