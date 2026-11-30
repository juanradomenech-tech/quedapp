import { describe, expect, it } from 'vitest';
import {
  addDays, canPropose, canReadChat, canRespond, canWriteChat, counts, finalMatch, groupForList,
  isLate, isPast, matches, normalizePhone, today, type QuedApp,
} from './index';

const T = '2026-11-30';
const base = (over: Partial<QuedApp> = {}): QuedApp => ({
  id: 'q', title: 'Finde', placeName: 'Valencia', creatorId: 'a', closeAt: addDays(T, 5),
  finalDate: null, finalTime: null, status: 'open',
  invitations: { a: 'accepted', b: 'accepted', c: 'pending', d: 'declined' },
  proposals: [], ...over,
});

describe('matches', () => {
  it('cuenta usuarios distintos por fecha+hora y ordena por número', () => {
    const q = base({ proposals: [
      { userId: 'a', date: '2026-12-12', time: '19:30' },
      { userId: 'b', date: '2026-12-12', time: '19:30:00' },
      { userId: 'b', date: '2026-12-12', time: '19:30' },
      { userId: 'c', date: '2026-12-13', time: null },
    ] });
    const ms = matches(q);
    expect(ms[0]).toMatchObject({ date: '2026-12-12', time: '19:30', userIds: ['a', 'b'] });
    expect(ms[1]).toMatchObject({ date: '2026-12-13', time: null, userIds: ['c'] });
  });
  it('ignora a quien rechaza o no está invitado', () => {
    const q = base({ proposals: [{ userId: 'd', date: '2026-12-12', time: null }, { userId: 'z', date: '2026-12-12', time: null }] });
    expect(matches(q)).toEqual([]);
  });
  it('empate → gana la fecha más temprana', () => {
    const q = base({ proposals: [{ userId: 'a', date: '2026-12-20', time: null }, { userId: 'b', date: '2026-12-14', time: null }] });
    expect(matches(q)[0].date).toBe('2026-12-14');
  });
});

describe('finalMatch', () => {
  const props = [{ userId: 'a', date: '2026-12-12', time: '20:00' }, { userId: 'b', date: '2026-12-12', time: '20:00' }, { userId: 'c', date: '2026-12-15', time: null }];
  it('null mientras la inscripción está abierta', () => expect(finalMatch(base({ proposals: props }), T)).toBeNull());
  it('la más votada al cerrar', () => expect(finalMatch(base({ proposals: props, closeAt: addDays(T, -1) }), T)?.date).toBe('2026-12-12'));
  it('la fijada manualmente tiene prioridad', () => {
    const f = finalMatch(base({ proposals: props, finalDate: '2026-12-15', finalTime: null }), T);
    expect(f).toMatchObject({ date: '2026-12-15', userIds: ['c'] });
  });
});

describe('estados y permisos', () => {
  const pastQ = base({ closeAt: addDays(T, -10), finalDate: addDays(T, -3), finalTime: null });
  it('pasada y tarde', () => {
    expect(isPast(pastQ, T)).toBe(true);
    expect(isLate(base({ closeAt: addDays(T, -1), finalDate: addDays(T, 4) }), T)).toBe(true);
  });
  it('chat: rechazados fuera, caduca tras el evento + gracia', () => {
    const q = base();
    expect(canReadChat(q, 'b', T)).toBe(true);
    expect(canReadChat(q, 'd', T)).toBe(false);
    expect(canReadChat(pastQ, 'a', T)).toBe(false);
    const yesterday = base({ finalDate: addDays(T, -1) });
    expect(canReadChat(yesterday, 'a', T)).toBe(true);
    expect(canWriteChat(yesterday, 'a', T)).toBe(false);
  });
  it('proponer solo abierto, sin rechazo y fechas futuras', () => {
    expect(canPropose(base(), 'c', T, addDays(T, 2))).toBe(true);
    expect(canPropose(base(), 'c', T, addDays(T, -1))).toBe(false);
    expect(canPropose(base(), 'd', T)).toBe(false);
    expect(canPropose(base({ closeAt: addDays(T, -1) }), 'a', T)).toBe(false);
  });
  it('tras el cierre no se puede volver a aceptar', () => {
    const q = base({ closeAt: addDays(T, -1) });
    expect(canRespond(q, 'd', 'accepted', T)).toBe(false);
    expect(canRespond(q, 'b', 'declined', T)).toBe(true);
    expect(canRespond(base(), 'a', 'declined', T)).toBe(false); // el creador no responde
  });
  it('contadores', () => expect(counts(base())).toEqual({ total: 4, accepted: 2, declined: 1, pending: 1 }));
});

describe('utilidades', () => {
  it('groupForList', () => {
    const g = groupForList([base({ id: '1' }), base({ id: '2', finalDate: addDays(T, 3) }), base({ id: '3', finalDate: addDays(T, -5) })], T);
    expect([g.deciding[0].id, g.upcoming[0].id, g.past[0].id]).toEqual(['1', '2', '3']);
  });
  it('normalizePhone', () => {
    expect(normalizePhone('633 48 26 82')).toBe('34633482682');
    expect(normalizePhone('+351 912 345 678')).toBe('351912345678');
    expect(normalizePhone('0033 6 12 34 56 78')).toBe('33612345678');
    expect(normalizePhone('12')).toBeNull();
  });
  it('today en Madrid', () => expect(today(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01'));
});
