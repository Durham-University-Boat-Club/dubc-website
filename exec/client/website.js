// Screens for editing the public website.
import schema from '../src/schema.json';
import { api, busy, button, confirm, field, h, niceDate, toast, when } from './dom.js';
import { newPath, nextSeason, primary, readEntry, writeEntry } from './entry.js';
import { fieldset, Photos } from './fields.js';
import { app, go, published } from './app.js';

export const sections = schema;
const section = (name) => schema.find((s) => s.name === name);
const SEASONAL = ['people', 'results'];
const single = { news: 'post', people: 'person', results: 'race', pages: 'page', alumni: 'story' };

const load = async (name) => (await api('GET', `content/${name}`)).filter((f) => f.text !== null && !f.path.endsWith('.gitkeep')).map((f) => {
  try { return { ...f, ...readEntry(f.path, f.text) }; } catch { return { ...f, values: { title: f.path.split('/').pop() }, body: '', broken: true }; }
});
const currentSeason = async () => (await load('settings'))[0].values.currentSeason;

async function save(message, files, photos = []) {
  const sent = [];
  for (const { path, data } of photos) {
    const res = await fetch('/api/photo', { method: 'PUT', body: JSON.stringify({ content: data, encoding: 'base64' }) });
    const out = await res.json().catch(() => ({}));
    if (!out.sha) throw new Error(out.error ?? 'A photo couldn’t be uploaded. Nothing was changed, so please try again.');
    sent.push({ path, sha: out.sha });
  }
  await api('POST', 'content', { message, files, photos: sent });
  app.dirty = false;
  published();
  toast('Saved. It’ll be live on the website in about two minutes.');
}

export async function listScreen(name) {
  const s = section(name);
  if (!s) return go('/');
  if (s.type === 'file') return editScreen(name);
  const [entries, season] = await Promise.all([load(name), SEASONAL.includes(name) ? currentSeason() : null]);
  const groups = s.fields.find((f) => f.name === 'group')?.options.values;
  const byDate = s.fields.some((f) => f.name === 'date');
  entries.sort((a, b) => (byDate ? String(b.values.date).localeCompare(String(a.values.date)) : (a.values.order ?? 99) - (b.values.order ?? 99) || primary(a.values).localeCompare(primary(b.values))));

  const search = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', oninput: () => show() });
  const seasons = [...new Set([season, ...entries.map((e) => e.values.season)])].filter(Boolean).sort().reverse();
  const pick = season && h('select', { 'aria-label': 'Season', onchange: () => show() }, seasons.map((x) => h('option', { value: x, selected: x === season }, `${x} season`)));
  const row = (e) => h('a', { class: 'line', href: `#/edit/${name}/${e.path.split('/').pop()}` },
    h('strong', {}, primary(e.values)), h('span', { class: 'muted' }, [e.values.role, byDate && niceDate(e.values.date), name === 'results' && (e.values.entries?.length ? 'Results in' : 'No results yet'), e.values.featured && 'Headline story', e.values.years].filter(Boolean).join(' · ')));
  const out = h('div');
  const show = () => {
    const q = search.value.trim().toLowerCase();
    const seen = entries.filter((e) => (!pick || e.values.season === pick.value) && `${primary(e.values)} ${e.values.role ?? ''}`.toLowerCase().includes(q));
    out.replaceChildren(...(!seen.length ? [h('p', { class: 'muted' }, 'Nothing here yet.')]
      : !groups ? [h('div', { class: 'list' }, seen.map(row))]
      : groups.map((g) => [g, seen.filter((e) => e.values.group === g.value)]).filter(([, x]) => x.length).flatMap(([g, x]) => [h('h2', {}, g.label), h('div', { class: 'list' }, x.map(row))])));
  };
  show();
  return [
    h('div', { class: 'row head' }, h('h1', {}, s.label), name === 'people' && h('a', { class: 'pill outline', href: '#/season' }, 'Start a new season'), h('a', { class: 'pill', href: `#/new/${name}` }, `Add a ${single[name]}`)),
    h('div', { class: 'row' }, search, pick), out,
  ];
}

export async function editScreen(name, file) {
  const s = section(name);
  if (!s) return go('/');
  const entries = await load(name);
  const isFile = s.type === 'file';
  const entry = isFile ? entries[0] : entries.find((e) => e.path.split('/').pop() === file);
  if (file && !entry) return [h('h1', {}, 'Not found'), h('p', {}, 'Someone may have deleted this.')];
  if (entry?.broken) return [h('h1', {}, 'This can’t be opened'), h('p', {}, 'The file has a formatting problem. Undo the last change to it from Activity.')];

  const start = entry ? { ...entry.values, body: entry.body } : { ...(SEASONAL.includes(name) && { season: await currentSeason() }), ...(name === 'news' && { date: new Date().toLocaleDateString('en-CA') }) };
  let fields = s.fields;
  if (name === 'results') { // choose the race report from a list instead of typing a file name
    const posts = (await load('news')).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
    fields = fields.map((f) => (f.name === 'report' ? { ...f, type: 'select', label: 'Race report (a news post)', options: { values: posts.map((p) => ({ value: p.path.split('/').pop().replace(/\.md$/, ''), label: p.values.title })) } } : f));
  }
  const photos = new Photos(app.photos, isFile ? name : s.path.split('/').pop());
  const form = fieldset(fields, start, { photos, changed: () => { app.dirty = true; } });
  const what = isFile ? s.label : `${s.label}:`;

  const saveButton = h('button', { class: 'pill', type: 'submit' }, 'Save');
  const submit = async (e) => {
    e.preventDefault();
    await busy(saveButton, async () => {
      const { body, ...values } = form.get();
      const path = entry?.path ?? newPath(s, values, entries.map((x) => x.path));
      const files = [{ path, oid: entry?.oid ?? null, text: writeEntry(path, entry?.text ?? '', values, body) }];
      if (entry && files[0].text === entry.text) { app.dirty = false; return toast('Nothing to save: there are no changes.'); }
      if (values.featured) { // only one headline story at a time
        for (const x of entries) if (x.path !== path && x.values.featured) files.push({ path: x.path, oid: x.oid, text: writeEntry(x.path, x.text, { featured: false }) });
      }
      await save(isFile ? `Updated ${s.label}` : `${what} ${entry ? 'updated' : 'added'} ${primary(values)}`, files, photos.used(files[0].text));
      go(isFile ? '/' : `/list/${name}`);
    });
  };
  const remove = entry && !isFile && button('Delete', () => confirm(`Delete ${primary(entry.values)}?`, 'It will come off the website. You can undo this from Activity.', 'Delete', async () => {
    await save(`${what} deleted ${primary(entry.values)}`, [{ path: entry.path, oid: entry.oid, text: null }]);
    go(`/list/${name}`);
  }), 'link danger');
  return [
    !isFile && h('a', { class: 'back', href: `#/list/${name}` }, `‹ ${s.label}`),
    h('h1', {}, isFile ? s.label : entry ? primary(entry.values) : `Add a ${single[name]}`),
    h('form', { onsubmit: submit }, form.el, h('div', { class: 'row savebar' }, saveButton, h('span', { class: 'muted grow' }, 'Everything here is public.'), remove)),
  ];
}

/** Puts an "Exec login" link in the public site's footer, pointing here. Returns nothing if it's already there. */
export async function footerLink() {
  const [s] = await load('settings');
  if (s.values.execUrl === location.origin) return null;
  return button('Add the Exec login link to the website', (e) => busy(e.target, async () => {
    await save('Added the Exec login link', [{ path: s.path, oid: s.oid, text: writeEntry(s.path, s.text, { ...s.values, execUrl: location.origin }) }]);
    go('/setup');
  }));
}

export async function seasonScreen() {
  const [people, [settings]] = await Promise.all([load('people'), load('settings')]);
  const from = settings.values.currentSeason;
  const groups = section('people').fields.find((f) => f.name === 'group').options.values;
  const name = h('input', { type: 'text', value: nextSeason(from), required: true, pattern: '\\d{4}-\\d{2}', title: 'Like 2027-28', oninput: () => { app.dirty = true; } });
  const now = people.filter((p) => p.values.season === from && !p.broken);
  const boxes = now.map((p) => ({ p, box: h('input', { type: 'checkbox', checked: p.values.group === 'coaches', onchange: () => { app.dirty = true; } }) }));
  const start = h('button', { class: 'pill', type: 'submit' }, 'Start the new season');
  return [
    h('a', { class: 'back', href: '#/list/people' }, '‹ Squads & coaches'), h('h1', {}, 'Start a new season'),
    h('p', {}, `The Squads page switches to the new season. The ${from} page stays on the site as a past season. Tick anyone who is staying on and they’ll be copied across, then edit their role or bio if it’s changed.`),
    h('form', { onsubmit: async (e) => {
      e.preventDefault();
      await busy(start, async () => {
        const season = name.value.trim();
        if (season === from) throw new Error('That’s already the current season.');
        const taken = people.map((p) => p.path);
        const copies = boxes.filter((b) => b.box.checked).map(({ p }) => {
          const values = { ...p.values, season };
          if (people.some((x) => x.values.season === season && x.values.name === p.values.name)) return null;
          const path = newPath(section('people'), values, taken);
          taken.push(path);
          return { path, oid: null, text: writeEntry(p.path, p.text, values) };
        }).filter(Boolean);
        await save(`Started the ${season} season`, [...copies, { path: settings.path, oid: settings.oid, text: writeEntry(settings.path, settings.text, { ...settings.values, currentSeason: season }) }]);
        go('/list/people');
      });
    } }, field('New season', name),
    groups.map((g) => [g, boxes.filter((b) => b.p.values.group === g.value)]).filter(([, b]) => b.length).map(([g, b]) => h('fieldset', { class: 'field' }, h('legend', { class: 'label' }, g.label),
      h('div', { class: 'checks tall' }, b.map(({ p, box }) => h('label', {}, box, ` ${p.values.name}`, p.values.role && h('span', { class: 'muted' }, ` ${p.values.role}`)))))),
    h('div', { class: 'row savebar' }, start)),
  ];
}

export async function activityScreen() {
  const rows = await api('GET', 'activity');
  return [h('h1', {}, 'Activity'), h('p', { class: 'muted' }, 'The last 200 changes. Edits to the website can be undone, as long as nobody has changed the same thing since.'),
    h('div', { class: 'list' }, rows.map((r) => h('div', { class: 'line' }, h('div', { class: 'grow' }, r.what, h('div', { class: 'muted' }, `${r.who} · ${when(r.at)}`)),
      Boolean(r.edit) && (r.undone ? h('span', { class: 'muted' }, 'Undone') : button('Undo', () => confirm('Undo this change?', r.what, 'Undo it', async () => {
        await api('POST', `undo/${r.id}`, {});
        published();
        toast('Undone. The website will update in about two minutes.');
        go('/activity');
      }), 'link')))))];
}
