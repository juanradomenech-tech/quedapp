import { canReadChat, canRespond, canWriteChat, finalMatch, isClosed, today, type Message } from '@quedapp/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Sheet, Spinner, TopBar, useAction } from '../components/ui';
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
  const [sel, setSel] = useState<Message | null>(null);
  const [why, setWhy] = useState<string | null>(null);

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
        {msgs?.some((m) => m.userId !== uid) && <div className="sys" style={{ fontWeight: 600 }}>Toca un mensaje para denunciarlo o bloquear a quien lo envió</div>}
        {f && <div className="sys">Match definitivo: {fmtLong(f.date)}{f.time ? ' · ' + f.time : ''}</div>}
        {!msgs ? <Spinner /> : msgs.length === 0 ? <div className="sys">Aún no hay mensajes. ¡Rompe el hielo!</div> : msgs.map((m) => {
          const d = dayLabel(m.createdAt), sep = d !== last; last = d;
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {sep && <div className="sys">{d}</div>}
              <div className={`bub ${m.userId === uid ? 'me' : 'them'}`}
                {...(m.userId !== uid ? { role: 'button', tabIndex: 0, 'aria-label': `Opciones del mensaje de ${name(m.userId)}`,
                  onClick: () => { setSel(m); setWhy(null); }, onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && setSel(m) } : {})}>
                {m.userId !== uid && <div className="who2" style={{ color: colorFor(m.userId) }}>{name(m.userId)}</div>}
                {m.body}<time>{hhmm(m.createdAt)}</time>
              </div>
            </div>
          );
        })}
        {!canWriteChat(q, uid, t) && <div className="sys">El evento ya pasó: el chat es de solo lectura</div>}
        <div ref={end} />
      </div>
      <Sheet open={!!sel} onClose={() => setSel(null)}>
        {sel && (why === null ? (
          <>
            <h3>Mensaje de {name(sel.userId)}</h3>
            <p className="muted" style={{ overflowWrap: 'anywhere' }}>«{sel.body.length > 140 ? sel.body.slice(0, 140) + '…' : sel.body}»</p>
            <div className="btns">
              <button className="btn ghost" onClick={() => setWhy('')}>Denunciar mensaje</button>
              <button className="btn ghost" style={{ color: 'var(--no)' }} disabled={busy} onClick={async () => {
                const ok = await run(() => api.blockUser(sel.userId).then(() => true), `Has bloqueado a ${name(sel.userId)}. Ya no verás sus mensajes ni podrá invitarte`);
                if (ok) { setSel(null); loadMsgs(); }
              }}>Bloquear a {name(sel.userId)}</button>
              <button className="btn ghost" style={{ background: 'transparent', boxShadow: 'none', border: 0 }} onClick={() => setSel(null)}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <h3>¿Por qué lo denuncias?</h3>
            <p className="muted">Lo revisaremos en menos de 24 horas. Si incumple las normas, borraremos el contenido y podremos expulsar a quien lo envió.</p>
            <div className="chips-list" role="radiogroup">
              {['Ofensivo o de odio', 'Acoso o amenazas', 'Contenido sexual', 'Spam o estafa', 'Otro motivo'].map((r) => (
                <button key={r} role="radio" aria-checked={why === r} className={`chip ${why === r ? 'on' : ''}`} style={{ padding: '0 14px' }} onClick={() => setWhy(r)}>{r}</button>
              ))}
            </div>
            <div className="btns">
              <button className="btn" disabled={!why || busy} onClick={async () => {
                const ok = await run(() => api.reportMessage(sel.id, why!).then(() => true), 'Gracias. Hemos recibido tu denuncia');
                if (ok) setSel(null);
              }}>Enviar denuncia</button>
              <button className="btn ghost" onClick={() => setWhy(null)}>Volver</button>
            </div>
          </>
        ))}
      </Sheet>
      {canWriteChat(q, uid, t) && (
        <form className="composer" onSubmit={send}>
          <input placeholder="Mensaje" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="Escribe un mensaje" autoComplete="off" />
          <button className="send" disabled={!text.trim()} aria-label="Enviar"><Icon n="send" /></button>
        </form>
      )}
    </>
  );
}
