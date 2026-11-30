import { canReadChat, canRespond, canWriteChat, finalMatch, isClosed, today, type Message } from '@quedapp/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Spinner, TopBar, useAction } from '../components/ui';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { colorFor, dayLabel, fmtLong, hhmm } from '../lib/format';
import { useQuedapp } from '../lib/useQuedapp';

export function Chat() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const { run, busy } = useAction();
  const loadMsgs = useCallback(() => { if (id) api.listMessages(id).then(setMsgs, () => setMsgs([])); }, [id]);
  const { q, people, reload } = useQuedapp(id, loadMsgs);
  const end = useRef<HTMLDivElement>(null);

  useEffect(loadMsgs, [loadMsgs, q?.invitations[me?.id ?? '']]);
  useLayoutEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);

  if (q === undefined || !me) return <><TopBar /><Spinner /></>;
  if (!q) return <><TopBar /><div className="wrap"><div className="err">Esta QuedApp ya no existe.</div></div></>;

  const uid = me.id, t = today(), f = finalMatch(q, t);
  const name = (u: string) => (u === uid ? 'Tú' : people.get(u)?.name || 'Invitado');
  const members = Object.keys(q.invitations).filter((u) => q.invitations[u] !== 'declined');
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    const ok = await run(() => api.sendMessage(q.id, body).then(() => true));
    if (ok) loadMsgs(); else setText(body);
  };

  const header = (
    <TopBar title={<button onClick={() => nav(`/q/${q.id}`)} style={{ width: '100%' }}>
      <strong style={{ display: 'block', fontSize: 16 }}>{q.title}</strong>
      <span className="small muted" style={{ fontWeight: 500 }}>{members.slice(0, 4).map(name).join(', ')}{members.length > 4 ? ` y ${members.length - 4} más` : ''}</span>
    </button>} />
  );

  if (q.invitations[uid] === 'declined') return (
    <>{header}<div className="lock card"><Icon n="chat" size={32} /><h3>No tienes acceso al chat</h3>
      <p className="muted">Has rechazado la invitación. Si cambias de idea, vuelve a aceptarla.</p>
      {canRespond(q, uid, 'accepted', t)
        ? <button className="btn" disabled={busy} onClick={() => run(async () => { await api.respond(q.id, uid, 'accepted'); await reload(); }, '¡De vuelta en el grupo!')}>Aceptar invitación</button>
        : <p className="small muted">{isClosed(q, t) ? 'La inscripción ya está cerrada.' : ''}</p>}
    </div></>
  );
  if (!canReadChat(q, uid, t)) return <>{header}<div className="lock card"><Icon n="chat" size={32} /><h3>Chat cerrado</h3><p className="muted">El chat desaparece cuando vence la QuedApp.</p></div></>;

  let last = '';
  return (
    <>
      {header}
      <div className="msgs" aria-live="polite">
        {f && <div className="sys">Match definitivo: {fmtLong(f.date)}{f.time ? ' · ' + f.time : ''}</div>}
        {!msgs ? <Spinner /> : msgs.length === 0 ? <div className="sys">Aún no hay mensajes. ¡Rompe el hielo!</div> : msgs.map((m) => {
          const d = dayLabel(m.createdAt), sep = d !== last; last = d;
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {sep && <div className="sys">{d}</div>}
              <div className={`bub ${m.userId === uid ? 'me' : 'them'}`}>
                {m.userId !== uid && <div className="who2" style={{ color: colorFor(m.userId) }}>{name(m.userId)}</div>}
                {m.body}<time>{hhmm(m.createdAt)}</time>
              </div>
            </div>
          );
        })}
        {!canWriteChat(q, uid, t) && <div className="sys">El evento ya pasó: el chat es de solo lectura</div>}
        <div ref={end} />
      </div>
      {canWriteChat(q, uid, t) && (
        <form className="composer" onSubmit={send}>
          <input placeholder="Mensaje" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="Escribe un mensaje" autoComplete="off" />
          <button className="send" disabled={!text.trim()} aria-label="Enviar"><Icon n="send" /></button>
        </form>
      )}
    </>
  );
}
