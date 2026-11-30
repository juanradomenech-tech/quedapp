import type { Match, QuedApp } from '@quedapp/core';
import { useRef } from 'react';
import { fmtLong, monthTitle } from '../lib/format';
import { Icon } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');

export function Calendar({ q, uid, month, onMonth, onDay, final, today, note }: {
  q: QuedApp; uid: string; month: string; onMonth: (m: string) => void; onDay: (d: string) => void;
  final: Match | null; today: string; note: string;
}) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const by = new Map<string, Set<string>>();
  for (const p of q.proposals) {
    if (q.invitations[p.userId] === 'declined' || !q.invitations[p.userId]) continue;
    (by.get(p.date) ?? by.set(p.date, new Set()).get(p.date)!).add(p.userId);
  }
  const shift = (d: number) => { const n = new Date(y, m - 1 + d, 1); onMonth(`${n.getFullYear()}-${pad(n.getMonth() + 1)}`); };
  const x0 = useRef<number | null>(null);

  return (
    <>
      <div className="cal-h">
        <button className="ib" onClick={() => shift(-1)} aria-label="Mes anterior"><Icon n="left" /></button>
        <strong>{monthTitle(y, m)}</strong>
        <button className="ib" onClick={() => shift(1)} aria-label="Mes siguiente"><Icon n="right" /></button>
      </div>
      <div className="cal"
        onTouchStart={(e) => (x0.current = e.touches[0].clientX)}
        onTouchEnd={(e) => { if (x0.current == null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(dx) > 50) shift(dx < 0 ? 1 : -1); }}
        onKeyDown={(e) => { if (e.key === 'PageUp') shift(-1); if (e.key === 'PageDown') shift(1); }}>
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} className="wd">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={'l' + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const s = `${y}-${pad(m)}-${pad(i + 1)}`;
          const n = by.get(s)?.size ?? 0;
          const mine = q.proposals.some((p) => p.userId === uid && p.date === s);
          const cls = [s === today ? 'today' : '', final?.date === s ? 'fin' : mine ? 'mine' : n >= 4 ? 'h3' : n >= 2 ? 'h2' : n ? 'h1' : ''].join(' ');
          return (
            <button key={s} className={`day ${cls}`} disabled={s < today} onClick={() => onDay(s)}
              aria-label={`${fmtLong(s)}${n ? `, ${n} propuestas` : ''}${mine ? ', propuesta tuya' : ''}`}>
              {i + 1}{n > 0 && <i>{n}</i>}
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span><b style={{ background: 'var(--brand)' }} />Tus fechas</span>
        <span><b style={{ background: 'color-mix(in srgb,var(--ok) 40%,transparent)' }} />Propuestas de otros</span>
        <span><b style={{ background: 'var(--ok)' }} />Match definitivo</span>
      </div>
      <p className="small muted" style={{ margin: '8px 0 0' }}>{note}</p>
    </>
  );
}
