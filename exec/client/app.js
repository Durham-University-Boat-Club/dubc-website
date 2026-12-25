import { api, busy, button, dialog, field, h } from './dom.js';
import { accountsScreen, filesScreen, membersScreen, setupScreen } from './club.js';
import { activityScreen, editScreen, listScreen, seasonScreen, sections } from './website.js';

export const app = { me: null, photos: '', site: '', dirty: false };
const root = document.getElementById('app');

/** The browser does the slow password hashing, so the password itself never leaves it. */
export async function stretch(email, password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: enc.encode(`dubc-exec:${email.trim().toLowerCase()}`) }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const card = (title, ...body) => h('main', { class: 'card' }, h('img', { src: '/logo.png', alt: 'DUBC', class: 'logo' }), h('h1', {}, title), body);
const input = (props) => h('input', { type: 'text', required: true, ...props });

function loginScreen() {
  const email = input({ type: 'email', autocomplete: 'username' });
  const password = input({ type: 'password', autocomplete: 'current-password' });
  const submit = h('button', { class: 'pill wide', type: 'submit' }, 'Sign in');
  return card('Exec login', h('form', { onsubmit: (e) => {
    e.preventDefault();
    busy(submit, async () => { await api('POST', 'login', { email: email.value, key: await stretch(email.value, password.value) }); await signedIn(); });
  } }, field('Email', email), field('Password', password), submit),
  h('p', { class: 'muted' }, 'Forgotten your password? Any other exec member can send you a new link from Exec members.'), h('a', { href: '#/recover' }, 'Use the club’s recovery key'));
}

async function welcomeScreen(token) {
  const m = await api('POST', 'link', { token });
  const password = input({ type: 'password', autocomplete: 'new-password', minLength: 12 });
  const submit = h('button', { class: 'pill wide', type: 'submit' }, 'Save and sign in');
  return card(`Hello, ${m.name}`, h('p', {}, 'Choose a password for the DUBC exec area.'), h('form', { onsubmit: (e) => {
    e.preventDefault();
    busy(submit, async () => {
      if (password.value.toLowerCase().includes(m.email.split('@')[0])) throw new Error('Please choose a password that doesn’t include your email.');
      await api('POST', 'password', { token, key: await stretch(m.email, password.value) });
      await signedIn();
    });
  } }, field('Email', input({ type: 'email', value: m.email, readOnly: true, autocomplete: 'username' })), field('Password', password, 'At least 12 characters. Three random words work well. Use one you don’t use anywhere else.'), submit));
}

function recoverScreen() {
  const f = { recoveryKey: input({ type: 'password', autocomplete: 'off' }), name: input({ autocomplete: 'name' }), email: input({ type: 'email', autocomplete: 'email' }) };
  const submit = h('button', { class: 'pill wide', type: 'submit' }, 'Continue');
  return card('Recovery key', h('p', {}, 'For setting up the first exec member, or getting back in if nobody can sign in.'), h('form', { onsubmit: (e) => {
    e.preventDefault();
    busy(submit, async () => {
      const { token } = await api('POST', 'recover', Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])));
      go(`/welcome/${token}`);
    });
  } }, field('Recovery key', f.recoveryKey), field('Your name', f.name), field('Your email', f.email), submit), h('a', { href: '#/login' }, 'Back to sign in'));
}

async function signedIn() {
  app.me = null;
  go(sessionStorage.getItem('next') ?? '/');
  sessionStorage.removeItem('next');
}

const NOTES = { news: 'Posts and newsletters', people: 'Coaches, committee and athletes, by season', results: 'The race calendar, and results after each race', banners: 'The photo at the top of each page', settings: 'Contact details, current season, social links' };
const homeScreen = async () => {
  const setup = await api('GET', 'setup');
  return [h('h1', {}, `Hello, ${app.me.name.split(' ')[0]}`),
    setup.step !== 'done' && h('a', { class: 'tile notice', href: '#/setup' }, h('strong', {}, 'Finish setting up'), h('span', {}, 'The exec area isn’t connected to the website yet, so pages can’t be edited.')),
    h('h2', {}, 'Update the website'), h('div', { class: 'tiles' }, sections.map((s) => h('a', { class: 'tile', href: `#/list/${s.name}` }, h('strong', {}, s.label), NOTES[s.name] && h('span', { class: 'muted' }, NOTES[s.name])))),
    h('h2', {}, 'Run the club'), h('div', { class: 'tiles' }, CLUB.map(([href, label, note]) => h('a', { class: 'tile', href: `#${href}` }, h('strong', {}, label), h('span', { class: 'muted' }, note))))];
};

const CLUB = [['/files', 'Files', 'Contacts, procedures and how the club is run'], ['/accounts', 'Club accounts', 'Socials and other logins, with their passwords'], ['/members', 'Exec members', 'Who can sign in here'], ['/activity', 'Activity', 'Who changed what, with undo']];
const status = h('span', { class: 'status', role: 'status' });
let timer;
async function checkStatus() {
  clearTimeout(timer);
  const s = await api('GET', 'status').catch(() => ({ state: 'unknown' }));
  status.className = `status ${s.state}`;
  status.textContent = { publishing: 'Publishing changes…', live: 'Website up to date', failed: 'The last change didn’t publish. Undo it from Activity.', unknown: '' }[s.state];
  if (s.state === 'publishing') timer = setTimeout(checkStatus, 15_000);
}
export function published() {
  status.className = 'status publishing';
  status.textContent = 'Publishing changes…';
  clearTimeout(timer);
  timer = setTimeout(checkStatus, 20_000); // GitHub takes a few seconds to pick a change up
}

function frame(screen) {
  const here = location.hash.slice(1) || '/';
  const link = (href, label) => h('a', { href: `#${href}`, 'aria-current': (href === '/' ? here === '/' : here.startsWith(href) || here.startsWith(href.replace('/list/', '/edit/')) || here.startsWith(href.replace('/list/', '/new/'))) ? 'page' : null }, label);
  return [
    h('header', {}, h('a', { href: '#/' }, h('img', { src: '/logo.png', alt: 'DUBC exec home', class: 'logo' })), status, h('a', { href: app.site, target: '_blank', rel: 'noopener' }, 'View website'),
      button('Sign out', async (e) => { if (await busy(e.target, () => api('POST', 'logout', {}))) { app.me = null; app.dirty = false; go('/login'); } }, 'link')),
    h('div', { class: 'layout' }, h('details', { class: 'menu', open: matchMedia('(min-width: 860px)').matches }, h('summary', {}, 'Menu'),
      h('nav', { 'aria-label': 'Exec area' }, link('/', 'Home'), h('h2', {}, 'Website'), sections.map((s) => link(`/list/${s.name}`, s.label)), h('h2', {}, 'Club'), CLUB.map(([href, label]) => link(href, label)))),
    h('main', {}, screen)),
  ];
}

const PUBLIC = { login: loginScreen, welcome: welcomeScreen, recover: recoverScreen };
const SCREENS = { '': homeScreen, list: listScreen, edit: editScreen, new: (name) => editScreen(name), season: seasonScreen, files: filesScreen, accounts: accountsScreen, members: membersScreen, activity: activityScreen, setup: setupScreen };

let shown = '';
let turn = 0;
export function go(path) {
  app.dirty = false;
  if (location.hash === `#${path}`) return void render();
  location.hash = path;
}
async function render() {
  const hash = location.hash || '#/';
  if (app.dirty && hash !== shown) {
    history.replaceState(null, '', shown);
    if (await dialog({ title: 'Leave without saving?', body: h('p', {}, 'Your changes on this page will be lost.'), action: 'Leave', cancel: 'Keep editing', danger: true })) go(hash.slice(1));
    return;
  }
  shown = hash;
  const mine = ++turn; // ignore a slow screen if the person has already moved on
  const [name, ...args] = hash.slice(2).split('/').map(decodeURIComponent);
  let view;
  try {
    if (PUBLIC[name]) view = await PUBLIC[name](...args);
    else {
      if (!app.me) { const m = await api('GET', 'me'); Object.assign(app, { me: m.me, photos: m.photos, site: m.site }); checkStatus(); }
      if (mine === turn && !root.querySelector('.layout')) root.replaceChildren(...frame(h('p', { class: 'muted' }, 'Loading…')));
      view = await (SCREENS[name] ?? homeScreen)(...args);
      if (view === undefined) return; // the screen redirected
      view = frame(view.flat(Infinity).filter(Boolean));
    }
  } catch (e) {
    if (mine !== turn) return;
    if (e.status === 401) { app.me = null; sessionStorage.setItem('next', hash.slice(1)); return go('/login'); }
    view = PUBLIC[name] ? card('Sorry', h('p', {}, e.message), h('a', { href: '#/login' }, 'Go to sign in'))
      : frame([h('h1', {}, 'Sorry'), h('p', {}, e.message), button('Try again', render)]);
  }
  if (mine !== turn) return;
  root.replaceChildren(...[view].flat());
  app.dirty = false;
  scrollTo(0, 0);
}
addEventListener('hashchange', render);
addEventListener('beforeunload', (e) => { if (app.dirty) e.preventDefault(); });
if (location.pathname !== '/') history.replaceState(null, '', location.pathname === '/setup' ? '/#/setup' : '/');
render();
