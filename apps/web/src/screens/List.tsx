import { canReadChat, counts, finalMatch, groupForList, isClosed, isLate, isPast, matches, today, type QuedApp } from '@quedapp/core';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Icon, Sheet, Spinner, useToast } from '../components/ui';
import { listQuedapps, subscribeMine } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colorFor, fmt, fmtLong } from '../lib/format';

export function List() {
  const { me, signOut } = useAuth();
  const [qs, setQs] = useState<QuedApp[] | null>(null);
  const [err, setErr] = useState('');
  const [menu, setMenu] = useState(false);
  const toast = useToast();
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
        <span style={{ paddingLeft: 4 }}><span className="logo" style={{ fontSize: 22 }}><span>Qued<b>App</b></span></span></span>
        <span className="sp" />
        {me && <button onClick={() => setMenu(true)} aria-label="Tu perfil"><Avatar id={me.id} name={me.name} /></button>}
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
      <Sheet open={menu} onClose={() => setMenu(false)}>
        {me && <div className="row"><Avatar id={me.id} name={me.name} /><span><strong>{me.name}</strong>
          <span className="small muted" style={{ display: 'block' }}>+{me.phone}</span></span></div>}
        <div className="btns" style={{ marginTop: 18 }}>
          <Link className="btn ghost" to="/perfil" style={{ textDecoration: 'none' }}>Cambiar mi nombre</Link>
          <button className="btn ghost" style={{ color: 'var(--no)', background: 'var(--nos)' }} onClick={async () => { await signOut(); toast('Sesión cerrada'); }}>Cerrar sesión</button>
          <button className="btn ghost" style={{ background: 'transparent' }} onClick={() => setMenu(false)}>Cerrar</button>
        </div>
      </Sheet>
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
        <span className="meta" style={{ display: 'block' }}>{isClosed(q, t) ? 'Inscripción cerrada el ' : 'Inscripción hasta el '}{fmt(q.closeAt)}</span>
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
