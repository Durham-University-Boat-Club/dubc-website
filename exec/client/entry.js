// Turns the website's files into plain values and back, changing only what was edited.
import { parseDocument, Scalar, isScalar } from 'yaml';

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
export const kind = (path) => path.split('.').pop();

export function readEntry(path, text) {
  if (kind(path) === 'json') return { values: JSON.parse(text), body: '' };
  const match = kind(path) === 'md' && text.match(FRONT);
  const doc = parseDocument(match ? match[1] : kind(path) === 'md' ? '' : text);
  if (doc.errors.length) throw new Error('This file has a formatting problem and can’t be opened here.');
  return { values: doc.toJS() ?? {}, body: match ? text.slice(match[0].length).replace(/^(\r?\n)+/, '') : kind(path) === 'md' ? text : '' };
}

export const isEmpty = (v) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** `original` is the file's text (or '' for a new file). Fields that didn't change keep their exact formatting. */
export function writeEntry(path, original, values, body) {
  if (kind(path) === 'json') return `${JSON.stringify(values, null, 2)}\n`;
  const old = original ? readEntry(path, original) : { values: {}, body: '' };
  const match = original.match(FRONT);
  const doc = parseDocument(kind(path) === 'md' ? match?.[1] ?? '' : original);
  for (const [key, value] of Object.entries(values)) {
    if (same(value, old.values[key]) || (isEmpty(value) && isEmpty(old.values[key]))) continue;
    if (isEmpty(value)) { doc.delete(key); continue; }
    const node = doc.createNode(value);
    // Quote text so that things like "4th" or "2026-27" can never be read as numbers or dates.
    const quote = (n) => {
      if (isScalar(n)) { if (typeof n.value === 'string' && !/^\d{4}-\d\d-\d\d$/.test(n.value)) n.type = Scalar.QUOTE_DOUBLE; }
      else n.items?.forEach((i) => quote(i.value !== undefined && i.key !== undefined ? i.value : i));
    };
    quote(node);
    doc.set(key, node);
  }
  const yaml = doc.contents ? doc.toString({ lineWidth: 0 }) : '';
  if (kind(path) !== 'md') return yaml;
  return `---\n${yaml.trimEnd()}\n---\n\n${body === undefined || body === old.body ? old.body : `${body.trim()}\n`}`;
}

export const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'untitled';

const PRIMARY = ['title', 'name', 'event'];
export const primary = (values) => values[PRIMARY.find((k) => values[k])] ?? '';

/** The path for a new entry, following the section's own file-name pattern and avoiding any name already in use. */
export function newPath(section, values, taken) {
  const [year, month] = (/^\d{4}-\d\d/.test(values.date) ? values.date : new Date().toISOString()).split('-');
  const ext = section.format === 'yaml' ? '.yml' : '.md';
  const stem = (section.filename ?? '{primary}').replace(/\.\w+$/, '')
    .replace('{year}', year).replace('{month}', month).replace('{primary}', slug(primary(values)))
    .replace(/\{fields\.(\w+)\}/g, (_, k) => slug(String(values[k] ?? '')));
  for (let n = 1; ; n++) {
    const path = `${section.path}/${stem}${n > 1 ? `-${n}` : ''}${ext}`;
    if (!taken.includes(path)) return path;
  }
}

export const nextSeason = (s) => {
  const y = Number(s?.slice(0, 4)) + 1;
  return y ? `${y}-${String(y + 1).slice(2)}` : '';
};
