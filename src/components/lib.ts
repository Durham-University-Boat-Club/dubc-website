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
