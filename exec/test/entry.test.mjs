import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { newPath, nextSeason, readEntry, writeEntry } from '../client/entry.js';

const root = new URL('../../', import.meta.url).pathname;
const files = ['news', 'people', 'results', 'pages', 'alumni'].flatMap((d) => readdirSync(`${root}src/content/${d}`).filter((f) => /\.(md|yml)$/.test(f)).map((f) => `src/content/${d}/${f}`));
const read = (p) => readFileSync(root + p, 'utf8');

test('saving an entry without changes leaves the file exactly as it was', () => {
  for (const path of files) {
    const text = read(path);
    const { values, body } = readEntry(path, text);
    const again = writeEntry(path, text, values, body);
    assert.deepEqual(readEntry(path, again), { values, body }, path);
  }
});

test('changing one field changes only that field', () => {
  const path = 'src/content/people/2026-27-will-fletcher.md';
  const text = read(path);
  const { values, body } = readEntry(path, text);
  const out = writeEntry(path, text, { ...values, role: 'Director: rowing "HP"', college: '' }, body);
  assert.equal(out, text.replace('"Head coach"', '"Director: rowing \\"HP\\""'));
});

test('text that looks like a number or date stays text, and dates stay dates', () => {
  const values = { event: '2026', date: '2027-02-06', season: '2026-27', entries: [{ crew: "Men's 8+", result: '4' }] };
  const out = writeEntry('src/content/results/x.yml', '', values);
  assert.match(out, /^event: "2026"$/m);
  assert.match(out, /^date: 2027-02-06$/m);
  assert.match(out, /result: "4"/);
  assert.deepEqual(readEntry('x.yml', out).values, values);
});

test('cleared fields are removed', () => {
  const out = writeEntry('a.md', '---\ntitle: "A"\nfeatured: true\n---\n\nHi\n', { title: 'A', featured: false }, 'Hi\n');
  assert.equal(out, '---\ntitle: "A"\n---\n\nHi\n');
});

test('new entries follow the section’s file names without clashing', () => {
  const s = { path: 'src/content/people', filename: '{fields.season}-{primary}.md' };
  const v = { name: "Zoë O'Neil", season: '2027-28' };
  assert.equal(newPath(s, v, []), 'src/content/people/2027-28-zoe-oneil.md');
  assert.equal(newPath(s, v, ['src/content/people/2027-28-zoe-oneil.md']), 'src/content/people/2027-28-zoe-oneil-2.md');
  assert.equal(nextSeason('2026-27'), '2027-28');
  assert.equal(nextSeason('2098-99'), '2099-00');
});
