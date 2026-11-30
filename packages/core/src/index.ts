/**
 * @quedapp/core — lógica de negocio pura, sin dependencias de UI ni de red.
 * La usa la web (Fase 1) y la usarán las apps móviles (Fase 2).
 * Las mismas reglas se aplican en la base de datos (supabase/migrations).
 */

export type InvitationStatus = 'pending' | 'accepted' | 'declined';
export type QuedAppStatus = 'open' | 'closed' | 'done' | 'cancelled';
/** Fecha local en formato YYYY-MM-DD */
export type ISODate = string;
/** Hora local HH:MM o null si no se fijó hora */
export type ISOTime = string | null;

export interface Profile {
  id: string;
  name: string;
  avatarColor?: string | null;
}

export interface Proposal {
  id?: string;
  userId: string;
  date: ISODate;
  time: ISOTime;
}

export interface Message {
  id: number | string;
  userId: string;
  body: string;
  createdAt: string;
}

export interface QuedApp {
  id: string;
  title: string;
  placeName: string | null;
  placeLat?: number | null;
  placeLng?: number | null;
  placeId?: string | null;
  /** Datos para reservar (de Google Places o puestos a mano) */
  placePhone?: string | null;
  placeWebsite?: string | null;
  placeMapsUrl?: string | null;
  creatorId: string;
  closeAt: ISODate;
  /** Fecha adjudicada: la fija el creador o el cierre automático */
  finalDate: ISODate | null;
  finalTime: ISOTime;
  finalSource?: 'votes' | 'manual' | null;
  status: QuedAppStatus;
  invitations: Record<string, InvitationStatus>;
  proposals: Proposal[];
  messageCount?: number;
}

export interface Match {
  key: string;
  date: ISODate;
  time: ISOTime;
  userIds: string[];
}

/** Configuración de reglas (ajustable sin tocar la UI). */
export const RULES = {
  /** Horas que el chat sigue visible (solo lectura) tras el día del evento */
  chatGraceDays: 1,
  timeZone: 'Europe/Madrid',
} as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** Hoy en la zona horaria de la app, como YYYY-MM-DD */
export function today(now: Date = new Date(), timeZone: string = RULES.timeZone): ISODate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(d: ISODate, n: number): ISODate {
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const normTime = (t: string | null | undefined): ISOTime => (t ? t.slice(0, 5) : null);
export const matchKey = (date: ISODate, time: ISOTime) => `${date}|${time ?? ''}`;

/** Agrupa propuestas por fecha+hora contando usuarios distintos no rechazados.
 *  Orden: más Matches primero; empate → fecha más temprana; luego hora (sin hora primero). */
export function matches(q: Pick<QuedApp, 'proposals' | 'invitations'>): Match[] {
  const groups = new Map<string, Match>();
  for (const p of q.proposals) {
    const st = q.invitations[p.userId];
    if (!st || st === 'declined') continue;
    const time = normTime(p.time);
    const key = matchKey(p.date, time);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, date: p.date, time, userIds: [] }));
    if (!g.userIds.includes(p.userId)) g.userIds.push(p.userId);
  }
  return [...groups.values()].sort(
    (a, b) => b.userIds.length - a.userIds.length || a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''),
  );
}

export const isClosed = (q: Pick<QuedApp, 'closeAt' | 'status'>, t: ISODate) =>
  q.status !== 'open' || q.closeAt < t;

/** Match definitivo: el fijado (manual o por cierre); si la inscripción cerró y aún no
 *  lo ha fijado el servidor, la propuesta ganadora. Null mientras se vota. */
export function finalMatch(q: QuedApp, t: ISODate): Match | null {
  const ms = matches(q);
  if (q.finalDate) {
    const time = normTime(q.finalTime);
    const key = matchKey(q.finalDate, time);
    return ms.find((m) => m.key === key) ?? { key, date: q.finalDate, time, userIds: [] };
  }
  return isClosed(q, t) && ms.length ? ms[0] : null;
}

/** Líder provisional (o el definitivo si existe). */
export const leadingMatch = (q: QuedApp, t: ISODate): Match | null => finalMatch(q, t) ?? matches(q)[0] ?? null;

export const isPast = (q: QuedApp, t: ISODate) => {
  const f = finalMatch(q, t);
  return !!f && f.date < t;
};

/** Inscripción cerrada pero el evento no ha pasado → nombre en rojo */
export const isLate = (q: QuedApp, t: ISODate) => isClosed(q, t) && !isPast(q, t);

export function counts(q: Pick<QuedApp, 'invitations'>) {
  const v = Object.values(q.invitations);
  return {
    total: v.length,
    accepted: v.filter((s) => s === 'accepted').length,
    declined: v.filter((s) => s === 'declined').length,
    pending: v.filter((s) => s === 'pending').length,
  };
}

export const isCreator = (q: QuedApp, uid: string) => q.creatorId === uid;

/** Puede leer el chat: invitado y no ha rechazado, y el chat no ha caducado. */
export function canReadChat(q: QuedApp, uid: string, t: ISODate): boolean {
  const st = q.invitations[uid];
  if (!st || st === 'declined') return false;
  const f = finalMatch(q, t);
  return !f || addDays(f.date, RULES.chatGraceDays) >= t;
}

/** Puede escribir: puede leer y el evento no ha pasado. */
export const canWriteChat = (q: QuedApp, uid: string, t: ISODate) => canReadChat(q, uid, t) && !isPast(q, t);

/** Puede proponer fechas: invitado sin rechazar y con la inscripción abierta. */
export function canPropose(q: QuedApp, uid: string, t: ISODate, date?: ISODate): boolean {
  const st = q.invitations[uid];
  if (!st || st === 'declined' || isClosed(q, t)) return false;
  return !date || date >= t;
}

/** Puede cambiar su respuesta: tras el cierre solo se puede rechazar, no aceptar de nuevo. */
export function canRespond(q: QuedApp, uid: string, to: InvitationStatus, t: ISODate): boolean {
  const st = q.invitations[uid];
  if (!st || q.creatorId === uid || isPast(q, t)) return false;
  if (to === 'accepted' && st !== 'accepted' && isClosed(q, t)) return false;
  return true;
}

export const canEdit = (q: QuedApp, uid: string, t: ISODate) => isCreator(q, uid) && !isPast(q, t);
export const canInvite = (q: QuedApp, uid: string, t: ISODate) => isCreator(q, uid) && !isClosed(q, t);

/** Agrupa para el listado de inicio. */
export function groupForList(qs: QuedApp[], t: ISODate) {
  const upcoming = qs.filter((q) => finalMatch(q, t) && !isPast(q, t))
    .sort((a, b) => finalMatch(a, t)!.date.localeCompare(finalMatch(b, t)!.date));
  const deciding = qs.filter((q) => !finalMatch(q, t)).sort((a, b) => a.closeAt.localeCompare(b.closeAt));
  const past = qs.filter((q) => isPast(q, t))
    .sort((a, b) => finalMatch(b, t)!.date.localeCompare(finalMatch(a, t)!.date));
  return { upcoming, deciding, past };
}

/** Normaliza un teléfono a E.164 sin '+', como lo guarda Supabase Auth (p. ej. 34600111222). */
export function normalizePhone(raw: string, defaultPrefix = '34'): string | null {
  let s = raw.trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('00')) s = s.slice(2);
  else if (s.startsWith('+')) s = s.slice(1);
  else s = defaultPrefix.replace(/\D/g, '') + s;
  return /^\d{8,15}$/.test(s) ? s : null;
}
