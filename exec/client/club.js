// Private screens: files, club accounts and exec members.
import { api, busy, button, confirm, dialog, field, h, niceDate, size, toast, when } from './dom.js';
import { app, go, stretch } from './app.js';
import { footerLink } from './website.js';

const input = (value = '', props = {}) => h('input', { type: 'text', value: value ?? '', ...props });
const PREVIEW = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/;

export async function filesScreen(folder = '') {
  const { folders, files, used, total } = await api('GET', 'files');
  const refresh = () => go(location.hash.slice(1));
  const bin = folder === 'bin';
  const here = folders.find((f) => f.id === folder);
  if (folder && !bin && !here) return go('/files');
  const trail = [];
  for (let f = here; f; f = folders.find((x) => x.id === f.parent)) trail.unshift(f);
  const pathOf = (f) => (f.parent ? `${pathOf(folders.find((x) => x.id === f.parent))} / ` : '') + f.name;
  const binned = files.filter((f) => f.deleted);

  const progress = h('p', { role: 'status', class: 'muted' });
  async function upload(list) {
    let done = 0;
    const failed = [];
    for (const file of list) {
      progress.textContent = `Uploading ${file.name} (${done + failed.length + 1} of ${list.length})…`;
      try {
        if (!file.size) throw new Error('it’s empty, or it’s a folder');
        if (file.size > 25 * 1024 * 1024) throw new Error('it’s over 25 MB');
        const res = await fetch(`/api/files?${new URLSearchParams({ name: file.name, folder })}`, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'the upload failed');
        done++;
      } catch (e) { failed.push(`${file.name}: ${e.message}`); }
    }
    progress.textContent = '';
    if (failed.length) toast(`Not uploaded. ${failed.join(' ')}`, true);
    else toast(done === 1 ? 'File added.' : `${done} files added.`);
    refresh();
  }
  const picker = h('input', { type: 'file', multiple: true, hidden: true, onchange: (e) => upload([...e.target.files]) });

  const edit = (f) => {
    const name = input(f.name, { required: true });
    const where = h('select', {}, h('option', { value: '' }, 'Files (top level)'), folders.map((x) => ({ x, p: pathOf(x) })).sort((a, b) => a.p.localeCompare(b.p)).map(({ x, p }) => h('option', { value: x.id, selected: x.id === f.folder }, p)));
    dialog({ title: 'Rename or move', body: [field('Name', name), field('Folder', where)], submit: async () => { await api('PATCH', `files/${f.id}`, { name: name.value, folder: where.value }); refresh(); } });
  };
  const fileRow = (f) => h('div', { class: 'line' },
    h('div', { class: 'grow' }, h('a', { href: `/api/files/${f.id}${PREVIEW.test(f.type) ? '?view' : ''}`, target: PREVIEW.test(f.type) ? '_blank' : '' }, f.name),
      h('div', { class: 'muted' }, `${size(f.size)} · ${f.added_by} · ${when(f.added)}`, search.value && f.folder ? ` · ${pathOf(folders.find((x) => x.id === f.folder))}` : '')),
    bin ? [button('Restore', (e) => busy(e.target, async () => { await api('PATCH', `files/${f.id}`, { deleted: false }); refresh(); }), 'link'),
      button('Delete for good', () => confirm(`Delete ${f.name} for good?`, 'This can’t be undone.', 'Delete for good', async () => { await api('DELETE', `files/${f.id}`); refresh(); }), 'link danger')]
    : [h('a', { class: 'link', href: `/api/files/${f.id}` }, 'Download'), button('Edit', () => edit(f), 'link'),
      button('Delete', (e) => busy(e.target, async () => { await api('PATCH', `files/${f.id}`, { deleted: true }); toast('Moved to the bin. It’s deleted for good after 30 days.'); refresh(); }), 'link danger')]);
  const folderRow = (f) => h('a', { class: 'line', href: `#/files/${f.id}` }, h('strong', {}, `📁 ${f.name}`), h('span', { class: 'muted' }, `${files.filter((x) => x.folder === f.id && !x.deleted).length} files`));

  const search = h('input', { type: 'search', placeholder: 'Search all files', 'aria-label': 'Search all files', oninput: () => show() });
  const out = h('div', { class: 'list' });
  const show = () => {
    const q = search.value.trim().toLowerCase();
    const rows = bin ? binned.map(fileRow) : q ? files.filter((f) => !f.deleted && f.name.toLowerCase().includes(q)).map(fileRow)
      : [...folders.filter((f) => (f.parent ?? '') === folder).map(folderRow), ...files.filter((f) => !f.deleted && (f.folder ?? '') === folder).map(fileRow)];
    out.replaceChildren(...(rows.length ? rows : [h('p', { class: 'muted pad' }, bin ? 'The bin is empty.' : q ? 'No files match.' : 'This folder is empty. Drop files here or use Add files.')]));
  };
  show();

  const nameFolder = (title, value, send) => { const name = input(value, { required: true }); dialog({ title, body: field('Folder name', name), submit: async () => { await send(name.value); refresh(); } }); };
  const zone = h('div', {
    class: 'zone', ondragover: (e) => { if (!bin) { e.preventDefault(); zone.classList.add('over'); } }, ondragleave: () => zone.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); if (!bin && e.dataTransfer.files.length) upload([...e.dataTransfer.files]); },
  }, out);
  return [
    folder && h('nav', { class: 'back' }, h('a', { href: '#/files' }, 'Files'), trail.slice(0, -1).map((f) => [' / ', h('a', { href: `#/files/${f.id}` }, f.name)])),
    h('div', { class: 'row head' }, h('h1', {}, bin ? 'Bin' : here?.name ?? 'Files'),
      !bin && [button('New folder', () => nameFolder('New folder', '', (name) => api('POST', 'folders', { name, parent: folder })), 'pill outline'), button('Add files', () => picker.click()), picker]),
    !folder && h('p', { class: 'muted' }, 'Private to the exec. Nothing here appears on the public website.'),
    h('div', { class: 'row' }, !bin && search, here && button('Rename folder', () => nameFolder('Rename folder', here.name, (name) => api('PATCH', `folders/${folder}`, { name })), 'link'),
      here && button('Delete folder', () => confirm(`Delete the folder ${here.name}?`, 'Only empty folders can be deleted.', 'Delete', async () => { await api('DELETE', `folders/${folder}`); go(here.parent ? `/files/${here.parent}` : '/files'); }), 'link danger')),
    progress, zone,
    h('p', { class: 'muted' }, !bin && [h('a', { href: '#/files/bin' }, `Bin (${binned.length})`), ' · '], `${size(used)} of ${size(total)} used`),
  ];
}

async function showPassword(a) {
  const mine = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  let password;
  if (!await dialog({ title: `Password for ${a.name}`, action: 'Show it', body: [field('Your own exec password', mine, 'To check it’s you. Everyone can see in Activity who has looked.')],
    submit: async () => { ({ password } = await api('POST', `reveal/${a.id}`, { key: await stretch(app.me.email, mine.value) })); } })) return;
  await dialog({ title: a.name, action: 'Done', cancel: null, body: [a.username && field('Username or email', input(a.username, { readOnly: true })), field('Password', input(password, { readOnly: true, class: 'mono', onfocus: (e) => e.target.select() })),
    button('Copy password', async () => { await navigator.clipboard.writeText(password); toast('Password copied.'); }, 'pill outline')] });
}

export async function accountsScreen() {
  const rows = await api('GET', 'accounts');
  const edit = (a = {}) => {
    const f = { name: input(a.name, { required: true, placeholder: 'Instagram' }), url: input(a.url, { type: 'url', placeholder: 'https://' }), username: input(a.username, { autocomplete: 'off' }),
      password: input('', { autocomplete: 'off', spellcheck: false, class: 'mono' }), holder: input(a.holder, { placeholder: 'Media secretary' }), notes: h('textarea', { rows: 3, value: a.notes ?? '' }) };
    const forget = h('input', { type: 'checkbox' });
    dialog({ title: a.id ? 'Edit account' : 'Add an account', body: [field('Account', f.name), field('Web address', f.url), field('Username or email', f.username),
      field(a.has_password ? 'New password' : 'Password', f.password, a.has_password ? 'Leave this empty to keep the saved one.' : 'It’s stored encrypted.'), a.has_password && h('label', { class: 'field' }, forget, ' Remove the saved password'),
      field('Looked after by', f.holder), field('Notes', f.notes, 'Don’t put passwords or backup codes here.')],
    submit: async () => { await api(a.id ? 'PATCH' : 'POST', a.id ? `accounts/${a.id}` : 'accounts', { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])), forget: forget.checked }); go('/accounts'); } });
  };
  return [
    h('div', { class: 'row head' }, h('h1', {}, 'Club accounts'), button('Add an account', () => edit())),
    h('p', { class: 'muted' }, 'Every account the club has, who looks after it, and its password. Change the passwords whenever someone leaves the exec, and turn on two-step verification where you can.'),
    h('div', { class: 'list' }, rows.length ? rows.map((a) => h('div', { class: 'line' },
      h('div', { class: 'grow' }, h('strong', {}, a.url ? h('a', { href: a.url, target: '_blank', rel: 'noopener' }, a.name) : a.name), a.username && ` ${a.username}`,
        h('div', { class: 'muted' }, [a.holder && `Looked after by ${a.holder}`, a.has_password ? `Password last changed here ${when(a.changed)}` : 'No password saved'].filter(Boolean).join(' · ')), a.notes && h('div', { class: 'muted pre' }, a.notes)),
      Boolean(a.has_password) && button('Show password', () => showPassword(a), 'link'),
      button('Edit', () => edit(a), 'link'), button('Remove', () => confirm(`Remove ${a.name}?`, 'This takes it and its saved password off this list. The account itself isn’t affected.', 'Remove', async () => { await api('DELETE', `accounts/${a.id}`); go('/accounts'); }), 'link danger')))
      : h('p', { class: 'muted pad' }, 'No accounts listed yet.'))];
}

export function showLink(person, token) {
  const link = `${location.origin}/#/welcome/${token}`;
  const box = input(link, { readOnly: true, onfocus: (e) => e.target.select() });
  const mail = `mailto:${encodeURIComponent(person.email)}?subject=${encodeURIComponent('Your DUBC exec login')}&body=${encodeURIComponent(`Hi ${person.name},\n\nUse this link to choose your password for the DUBC exec area:\n${link}\n\nIt works once and lasts 7 days.`)}`;
  return dialog({ title: `Send this link to ${person.name}`, cancel: null, action: 'Done', body: [
    h('p', {}, 'They’ll use it to choose a password. It works once and lasts 7 days. Only send it to them.'), box,
    h('div', { class: 'row' }, button('Copy link', async () => { await navigator.clipboard.writeText(link); toast('Link copied.'); }, 'pill outline'), h('a', { class: 'pill outline', href: mail }, 'Email it')),
  ] });
}

export async function membersScreen() {
  const rows = await api('GET', 'members');
  const today = new Date().toISOString().slice(0, 10);
  const details = (m = {}) => ({ name: input(m.name, { required: true }), email: input(m.email, { type: 'email', required: true, disabled: Boolean(m.id) }), role: input(m.role, { placeholder: 'Media secretary' }), ends: h('input', { type: 'date', value: m.ends ?? '' }) });
  const body = (f) => [field('Name', f.name), field('Email', f.email), field('Role', f.role), field('Access ends (optional)', f.ends, 'After this date they can’t sign in. Handy for handover.')];
  const values = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value]));
  const add = async () => {
    const f = details();
    let token;
    if (await dialog({ title: 'Add an exec member', body: body(f), action: 'Add', submit: async () => { ({ token } = await api('POST', 'members', values(f))); } })) {
      await showLink(values(f), token);
      go('/members');
    }
  };
  const edit = (m) => { const f = details(m); dialog({ title: m.name, body: body(f), submit: async () => { await api('PATCH', `members/${m.id}`, values(f)); go('/members'); } }); };
  return [
    h('div', { class: 'row head' }, h('h1', {}, 'Exec members'), button('Add a member', add)),
    h('p', { class: 'muted' }, 'Everyone here can edit the website, see the files and add or remove other members. To change who appears on the public Squads page, use Squads & coaches.'),
    h('div', { class: 'list' }, rows.map((m) => h('div', { class: 'line' },
      h('div', { class: 'grow' }, h('strong', {}, m.name), m.role && ` ${m.role}`, h('div', { class: 'muted' }, [m.email, m.ends && m.ends < today ? 'Access ended' : !m.joined ? 'Hasn’t chosen a password yet' : m.last_seen && `Last signed in ${when(m.last_seen)}`, m.ends && m.ends >= today && `Access ends ${niceDate(m.ends)}`].filter(Boolean).join(' · '))),
      button('Edit', () => edit(m), 'link'),
      button(m.joined ? 'Reset password' : 'New link', (e) => busy(e.target, async () => { const { token } = await api('POST', `members/${m.id}`, {}); showLink(m, token); }), 'link'),
      m.id !== app.me.id && button('Remove', () => confirm(`Remove ${m.name}?`, 'They’ll be signed out straight away and lose access to everything here. Afterwards, change the passwords in Club accounts, because they may have seen them.', 'Remove', async () => { await api('DELETE', `members/${m.id}`); go('/members'); }), 'link danger'))))];
}

export async function setupScreen() {
  const s = await api('GET', 'setup');
  const connect = button(s.step === 'connect' ? 'Connect to GitHub' : 'Start again', (e) => busy(e.target, async () => {
    const { action, manifest } = await api('POST', 'setup', {});
    const form = h('form', { method: 'post', action }, h('input', { type: 'hidden', name: 'manifest', value: manifest }));
    document.body.append(form);
    form.submit();
  }), s.step === 'connect' ? 'pill' : 'link');
  return [h('h1', {}, 'Setup'), ...{
    connect: [h('p', {}, 'This is done once. It gives the exec area its own permission to update the website, so exec members never need a GitHub account. You need to be signed in to GitHub as an owner of the club’s organisation.'), connect],
    install: [h('p', {}, 'Nearly there. Choose “Install”, pick “Only select repositories” and choose dubc-website.'), h('div', { class: 'row' }, h('a', { class: 'pill', href: s.url }, 'Install on GitHub'), connect)],
    done: [h('p', {}, '✓ The exec area is connected to the website.')],
  }[s.step], s.step === 'done' && (await footerLink() ?? h('p', { class: 'muted' }, 'There’s nothing else to do here.'))];
}
