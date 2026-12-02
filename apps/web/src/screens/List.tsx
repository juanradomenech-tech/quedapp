import { canReadChat, counts, finalMatch, groupForList, isClosed, isLate, isPast, matches, today, type QuedApp } from '@quedapp/core';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Icon, Logo, Spinner } from '../components/ui';
import { listQuedapps, subscribeMine } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colorFor, fmt, fmtLong } from '../lib/format';

export function List() {
  const { me } = useAuth();
  const nav = useNavigate();
  const [qs, setQs] = useState<QuedApp[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => listQuedapps().then(setQs, (e) => setErr(e.message)), []);

  useEffect(() => {
    load();
    if (!me) return;
    const off = subscribeMine(me.id, load);
    const vis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', vis);
    return () => { off(); document.removeEventListener('visibilitychange', vis); };
  }, [load, me]);

  const t = today();
  const g = qs ? groupForList(qs, t) : null;
  const Group = ({ title, list }: { title: string; list: QuedApp[] }) =>
    list.length ? <><div className="group">{title}</div>{list.map((q) => <Card key={q.id} q={q} uid={me!.id} t={t} />)}</> : null;

  return (
    <>
      <div className="top">
        <span style={{ paddingLeft: 4 }}><Logo size={22} /></span>
        <span className="sp" />
        {me && <button onClick={() => nav('/cuenta')} aria-label="Mi cuenta"><Avatar id={me.id} name={me.name} /></button>}
      </div>
      <div className="wrap">
        {err && <div className="err">{err}</div>}
        {!qs ? <Spinner /> : qs.length === 0 ? (
          <div className="empty"><Icon n="cal" size={40} /><h2>Aún no hay QuedApp's</h2>
            <p className="muted">Crea la primera, invita a tu gente y dejad que el calendario decida.</p></div>
        ) : (
          <>
            <Group title="Próximas" list={g!.upcoming} />
            <Group title="Por decidir fecha" list={g!.deciding} />
            <Group title="Pasadas" list={g!.past} />
          </>
        )}
      </div>
      <Link className="btn fab" to="/q/nueva" style={{ textDecoration: 'none' }}><Icon n="plus" /> Nueva QuedApp</Link>
    </>
  );
}

function Card({ q, uid, t }: { q: QuedApp; uid: string; t: string }) {
  const nav = useNavigate();
  const f = finalMatch(q, t), c = counts(q), past = isPast(q, t), ms = matches(q);
  return (
    <div className={`qc ${past ? 'past' : ''}`} role="link" tabIndex={0} onClick={() => nav(`/q/${q.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/q/${q.id}`)}>
      <span className="qi" style={{ background: colorFor(q.id) }}><Icon n="cal" /></span>
      <span>
        <h3 className={isLate(q, t) ? 'late' : ''}>{q.title}</h3>
        <span className="meta" style={{ display: 'block' }}>{q.placeName || 'Sin lugar'}</span>
        <span className="meta" style={{ display: 'block' }}><strong style={{ color: 'var(--ink)' }}>
          {f ? `${fmtLong(f.date)}${f.time ? ' · ' + f.time : ''}` : `Fecha por decidir · ${ms.length} propuesta${ms.length === 1 ? '' : 's'}`}
        </strong></span>
        <span className="meta" style={{ display: 'block' }}>{isClosed(q, t) ? 'Respuestas cerradas el ' : 'Responder hasta el '}{fmt(q.closeAt)}</span>
        <span className="cnts">
          <span className="pill">{c.total} invitados</span><span className="pill ok">{c.accepted} aceptan</span><span className="pill no">{c.declined} rechazan</span>
          {q.invitations[uid] === 'pending' && !isClosed(q, t) && <span className="pill br">Responde</span>}
          {!past && canReadChat(q, uid, t) && (
            <button className="chatb" onClick={(e) => { e.stopPropagation(); nav(`/q/${q.id}/chat`); }} aria-label="Abrir chat">
              <Icon n="chat" />{q.messageCount ?? 0}
            </button>
          )}
        </span>
      </span>
    </div>
  );
}
