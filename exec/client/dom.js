// Small helpers for building the page. Text always goes in as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export async function api(method, path, body) {
  const res = await fetch(`/api/${path}`, { method, ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
    .catch(() => { throw new Error('You seem to be offline. Nothing was changed.'); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error ?? 'Something went wrong. Please try again.'), { status: res.status });
  return out;
}

export function toast(message, bad = false) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: bad ? 'alert' : 'status', popover: 'manual' }, message);
  document.body.append(t);
  t.showPopover(); // so it also shows above an open dialog
  setTimeout(() => t.remove(), bad ? 9000 : 5000);
}

/** Runs an action from a button: disables it meanwhile, and shows any error. Resolves to true if it worked. */
export async function busy(button, action) {
  button.disabled = true;
  try { await action(); return true; } catch (e) {
    if (e.message === 'Please sign in.') toast('You’ve been signed out. Copy anything unsaved, then sign in again.', true);
    else toast(e.message, true);
    return false;
  } finally { button.disabled = false; }
}

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), input, hint && h('span', { class: 'hint' }, hint));
export const button = (label, onclick, cls = 'pill') => h('button', { type: 'button', class: cls, onclick }, label);

/** A dialog with a form. `submit` runs on the main button; the dialog closes if it succeeds. Resolves to true or false. */
export function dialog({ title, body = [], action = 'Save', danger = false, cancel = 'Cancel', submit = async () => {} }) {
  return new Promise((resolve) => {
    let ok = false;
    const go = h('button', { type: 'submit', class: `pill${danger ? ' danger' : ''}` }, action);
    const form = h('form', { onsubmit: async (e) => { e.preventDefault(); ok = await busy(go, submit); if (ok) d.close(); } },
      h('h2', {}, title), body, h('div', { class: 'row end' }, cancel && button(cancel, () => d.close(), 'pill outline'), go));
    const d = h('dialog', { onclose: () => { d.remove(); resolve(ok); } }, form);
    document.body.append(d);
    d.showModal();
  });
}
export const confirm = (title, text, action, submit) => dialog({ title, body: h('p', {}, text), action, danger: true, submit });

export const when = (seconds) => new Date(seconds * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const niceDate = (iso) => (/^\d{4}-\d\d-\d\d/.test(iso ?? '') ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const size = (n) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);
