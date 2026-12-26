// Form controls for each kind of field in .pages.yml. Every control is { el, get() }.
import { Editor } from '@tiptap/core';
import { button, dialog, field, h, toast } from './dom.js';
import { extensions } from './markdown.js';

/** Shrinks a photo so pages stay quick, and turns it into a JPEG. */
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('That photo can’t be read. Please use a JPEG or PNG. iPhone HEIC photos need exporting as JPEG first.');
  });
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const canvas = h('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Photos chosen on this form but not saved yet, by their future path on the site. */
export class Photos {
  constructor(base, folder) { this.base = base; this.folder = folder; this.pending = new Map(); }
  url = (src) => (!src ? '' : this.pending.get(src) ?? (src.startsWith('/') ? this.base + src : src));
  async add(file) {
    const data = await shrink(file);
    const src = `/images/${this.folder}/${crypto.randomUUID().slice(0, 8)}-${Date.now().toString(36)}.jpg`;
    this.pending.set(src, data);
    return src;
  }
  /** Only the photos the saved text actually uses. */
  used(text) {
    return [...this.pending].filter(([src]) => text.includes(src)).map(([src, data]) => ({ path: `public${src}`, data: data.split(',')[1] }));
  }
}
const pickPhoto = (photos, use) => h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  try { use(await photos.add(file)); } catch (err) { toast(err.message, true); }
} });

function imageField(spec, value, { photos, changed }) {
  let src = value ?? '';
  const img = h('img', { alt: '' });
  const remove = button('Remove', () => set(''), 'link');
  const input = pickPhoto(photos, (s) => set(s));
  const choose = button('', () => input.click(), 'pill outline small');
  const show = () => {
    img.hidden = remove.hidden = !src;
    if (src) img.src = photos.url(src);
    choose.textContent = src ? 'Change photo' : 'Add a photo';
  };
  const set = (s) => { src = s; show(); changed(); };
  show();
  return { el: h('div', { class: 'field' }, h('span', { class: 'label' }, spec.label), h('div', { class: 'photo' }, img, choose, remove, input)), get: () => src };
}

function richField(spec, value, { photos, changed }) {
  const box = h('div', { class: 'editor' });
  let dirty = false;
  const editor = new Editor({
    element: box, extensions: extensions(photos.url), content: value ?? '', contentType: 'markdown',
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': spec.label } },
    onUpdate: () => { dirty = true; changed(); }, onTransaction: () => mark(),
  });
  const tools = [
    ['Bold', 'bold', (c) => c.toggleBold()], ['Italic', 'italic', (c) => c.toggleItalic()],
    ['Heading', 'heading', (c) => c.toggleHeading({ level: 2 })], ['Bullets', 'bulletList', (c) => c.toggleBulletList()],
    ['Numbers', 'orderedList', (c) => c.toggleOrderedList()], ['Quote', 'blockquote', (c) => c.toggleBlockquote()],
  ].map(([label, name, act]) => ({ name, el: button(label, () => act(editor.chain().focus()).run(), '') }));
  const mark = () => tools?.forEach((t) => t.el.setAttribute('aria-pressed', editor.isActive(t.name)));
  const link = button('Link', async () => {
    const input = h('input', { type: 'text', value: editor.getAttributes('link').href ?? '', placeholder: 'https://' });
    await dialog({ title: 'Link', body: field('Web address (leave empty to remove the link)', input), action: 'Set link', submit: async () => {
      let url = input.value.trim();
      if (!url) return void editor.chain().focus().extendMarkRange('link').unsetLink().run();
      if (!/^(https?:|mailto:|\/)/i.test(url)) url = url.includes('@') ? `mailto:${url}` : `https://${url}`;
      const c = editor.chain().focus().extendMarkRange('link');
      if (editor.state.selection.empty && !editor.isActive('link')) c.insertContent({ type: 'text', text: input.value.trim(), marks: [{ type: 'link', attrs: { href: url } }] }).run();
      else c.setLink({ href: url }).run();
    } });
  }, '');
  const input = pickPhoto(photos, (src) => editor.chain().focus().setImage({ src }).run());
  const el = h('div', { class: 'field' }, h('span', { class: 'label' }, spec.label),
    h('div', { class: 'rich' }, h('div', { class: 'tools', role: 'toolbar', onmousedown: (e) => e.preventDefault() }, tools.map((t) => t.el), link, button('Photo', () => input.click(), ''), input), box));
  // An article nobody touched is handed back exactly as it was.
  return { el, get: () => (dirty ? editor.getMarkdown() : value ?? '') };
}

function selectField(spec, value, { changed }) {
  const options = spec.options.values.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
  if (spec.options.multiple) {
    const boxes = options.map((o) => h('input', { type: 'checkbox', value: o.value, checked: (value ?? []).includes(o.value), onchange: changed }));
    return { el: h('fieldset', { class: 'field' }, h('legend', { class: 'label' }, spec.label), h('div', { class: 'checks' }, boxes.map((b, i) => h('label', {}, b, ` ${options[i].label}`)))),
      get: () => boxes.filter((b) => b.checked).map((b) => b.value) };
  }
  if (value && !options.some((o) => o.value === value)) options.push({ value, label: value });
  const el = h('select', { onchange: changed, required: spec.required }, h('option', { value: '' }, 'Choose…'), options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
  return { el: field(spec.label, el), get: () => el.value };
}

function objectField(spec, value, ctx) {
  const form = fieldset(spec.fields, value ?? {}, ctx);
  return { el: h('fieldset', { class: 'group' }, h('legend', {}, spec.label ?? spec.name), form.el), get: form.get };
}

function listField(spec, value, ctx) {
  const rows = h('div', { class: 'rows' });
  let items = [];
  const add = (v, focus) => {
    const form = fieldset(spec.fields, v, ctx);
    const item = { form };
    const move = (by) => {
      const i = items.indexOf(item), j = i + by;
      if (j < 0 || j >= items.length) return;
      items.splice(i, 1);
      items.splice(j, 0, item);
      rows.replaceChildren(...items.map((x) => x.el));
      ctx.changed();
    };
    item.el = h('div', { class: 'item' }, form.el, h('div', { class: 'row end' },
      button('Move up', () => move(-1), 'link'), button('Move down', () => move(1), 'link'),
      button('Remove', () => { items = items.filter((x) => x !== item); item.el.remove(); ctx.changed(); }, 'link')));
    items.push(item);
    rows.append(item.el);
    if (focus) { item.el.querySelector('input, textarea, select')?.focus(); ctx.changed(); }
  };
  (value ?? []).forEach((v) => add(v));
  return { el: h('fieldset', { class: 'field' }, h('legend', { class: 'label' }, spec.label), rows, button('Add another', () => add({}, true), 'pill outline small')),
    get: () => items.map((i) => i.form.get()).filter((v) => Object.keys(v).length) };
}

function plainField(spec, value, { changed }) {
  const props = { oninput: changed, required: spec.required };
  if (spec.type === 'boolean') {
    const el = h('input', { type: 'checkbox', checked: Boolean(value), onchange: changed });
    return { el: h('label', { class: 'field check' }, el, ` ${spec.label}`), get: () => el.checked };
  }
  if (spec.type === 'text') {
    const el = h('textarea', { ...props, rows: 4, value: value ?? '' });
    return { el: field(spec.label, el), get: () => el.value.trim() };
  }
  const el = h('input', { ...props, type: spec.type === 'date' ? 'date' : spec.type === 'number' ? 'number' : 'text', value: value === undefined || value === null ? '' : String(value) });
  if (spec.type === 'number') el.step = 'any';
  return { el: field(spec.label ?? spec.name, el), get: () => (spec.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value.trim()) };
}

const make = (spec) => (spec.type === 'object' ? (spec.list ? listField : objectField) : { image: imageField, 'rich-text': richField, select: selectField }[spec.type] ?? plainField);

/** Fields for one object. get() keeps any keys the form doesn't know about, and leaves out empty ones that weren't there before. */
export function fieldset(specs, values, ctx) {
  const parts = specs.map((s) => [s, make(s)(s, values[s.name], ctx)]);
  const el = h('div', { class: 'fields' }, parts.map(([, p]) => p.el));
  const get = () => {
    const out = { ...values };
    for (const [s, p] of parts) {
      const v = p.get();
      if (s.name in values || !(v === '' || v === false || (Array.isArray(v) && !v.length))) out[s.name] = v;
    }
    return out;
  };
  return { el, get };
}
