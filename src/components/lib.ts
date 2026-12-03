export const base = () => import.meta.env.BASE_URL.replace(/\/$/, '');
export const u = (p?: string) => (p && p.startsWith('/') ? base() + p : p);
export const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export const seasonLabel = (s: string) => s.replace('-', '/');
export const medalClass = (r: string) => {
  const x = r.toLowerCase();
  if (x.startsWith('gold') || x.startsWith('1st') || x.startsWith('win')) return 'medal-gold';
  if (x.startsWith('silver') || x.startsWith('2nd')) return 'medal-silver';
  if (x.startsWith('bronze') || x.startsWith('3rd')) return 'medal-bronze';
  return '';
};

// Link to the alumni sign-up form (Google Forms or Tally), set in Club settings.
// `name` and `about` pre-fill the form when the form's field ids are set; with no form yet, it falls back to an email.
export const alumniFormLink = (
  site: { alumniFormUrl?: string; alumniFormNameField?: string; alumniFormAboutField?: string; contactEmail: string },
  opts: { name?: string; about?: 'Myself' | 'Someone I know' } = {},
) => {
  const url = (site.alumniFormUrl ?? '').trim();
  if (!url) {
    const subject = opts.name ? `Lost alumni: ${opts.name}` : 'Join the DUBC alumni network';
    const body = opts.about === 'Someone I know'
      ? `I know ${opts.name}. Their contact details or last known whereabouts:\n\nMy name, college and years at Durham:\n`
      : 'My name (and any previous name):\nCollege:\nYears at Durham:\nCrews or races I remember:\n\nI am happy for DUBC to keep my details and email me about the club and alumni events.';
    return `mailto:${site.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  const params = new URLSearchParams();
  if (opts.name && site.alumniFormNameField) params.set(site.alumniFormNameField, opts.name);
  if (opts.about && site.alumniFormAboutField) params.set(site.alumniFormAboutField, opts.about);
  const q = params.toString();
  return q ? `${url}${url.includes('?') ? '&' : '?'}${q}` : url;
};
