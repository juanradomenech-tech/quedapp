const pd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export const fmt = (s: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  pd(s).toLocaleDateString('es-ES', o);
export const fmtLong = (s: string) => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const monthTitle = (y: number, m: number) => cap(new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }));
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

export const COLORS = ['#0a6cff', '#ff7a1a', '#1e9a45', '#d63384', '#7a4dff', '#0c9aa8', '#c9302c', '#8a6d00', '#4b5bd6', '#e05d2a'];
export const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const colorFor = (id: string) => COLORS[hash(id) % COLORS.length];
export const initials = (n: string) => n.split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
export const TIMES = ['10:00', '13:30', '14:00', '17:00', '19:30', '20:00', '21:00', '22:00'];
export const mapsLink = (place: string, lat?: number | null, lng?: number | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat != null && lng != null ? `${lat},${lng}` : place)}`;
