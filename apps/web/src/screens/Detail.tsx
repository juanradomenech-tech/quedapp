import {
  addDays, canEdit, canInvite, canPropose, canReadChat, canRespond, counts, finalMatch, isClosed, isCreator, isPast, matches,
  today, type Match, type QuedApp,
} from '@quedapp/core';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Calendar } from '../components/Calendar';
import { Booking, MiniMap, PlaceField, type PlaceValue } from '../components/Place';
import { Avatar, Icon, Sheet, Spinner, TopBar, useAction, useToast } from '../components/ui';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { cap, fmt, fmtLong, TIMES } from '../lib/format';
import { useQuedapp } from '../lib/useQuedapp';

const placeOf = (q: QuedApp): PlaceValue => ({
  placeName: q.placeName, placeLat: q.placeLat ?? null, placeLng: q.placeLng ?? null, placeId: q.placeId ?? null,
  placePhone: q.placePhone ?? null, placeWebsite: q.placeWebsite ?? null, placeMapsUrl: q.placeMapsUrl ?? null,
});

/* ── Nueva QuedApp: descripción + cuándo, en una sola pantalla ── */
type Slot = { date: string; time: string | null };
const slotLabel = (s: Slot) => `${cap(fmt(s.date))}${s.time ? ' · ' + s.time : ''}`;

export function NewQuedApp() {
  const nav = useNavigate();
  const t = today();
  const [title, setTitle] = useState('');
  const [closeAt, setCloseAt] = useState(addDays(t, 7));
  const [place, setPlace] = useState<PlaceValue>({ placeName: null, placeLat: null, placeLng: null, placeId: null });
  const [mode, setMode] = useState<'vote' | 'fixed'>('vote');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [d, setD] = useState(addDays(t, 7));
  const [tm, setTm] = useState('21:00');
  const { run, busy } = useAction();
  const toast = useToast();

  const fixed: Slot | null = mode === 'fixed' && d ? { date: d, time: tm || null } : null;
  // Con fecha fija, la respuesta tiene que ser antes del evento
  const effectiveClose = fixed && fixed.date < closeAt ? fixed.date : closeAt;

  const addSlot = () => {
    if (!d || d < t) return toast('Elige una fecha a partir de hoy');
    const s = { date: d, time: tm || null };
    if (slots.some((x) => x.date === s.date && x.time === s.time)) return toast('Esa fecha ya está añadida');
    setSlots((xs) => [...xs, s].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'fixed' && (!d || d < t)) { toast('Elige la fecha del plan'); return; }
    const id = await run(async () => {
      const qid = await api.createQuedapp({ title, closeAt: effectiveClose, ...place, placeName: place.placeName?.trim() || null });
      if (fixed) {
        await api.propose(qid, fixed.date, fixed.time);
        await api.fixDate(qid, fixed.date, fixed.time);
      } else {
        for (const s of slots) await api.propose(qid, s.date, s.time);
      }
      return qid;
    }, 'QuedApp creada. Ahora añade invitados');
    if (id) nav(`/q/${id}/invitar`, { replace: true });
  };

  return (
    <>
      <TopBar title="Nueva QuedApp" />
      <form className="wrap" onSubmit={submit}>
        <section className="card">
          <input className="field title-in" placeholder="Nombre de la QuedApp" value={title} maxLength={60} autoFocus
            onChange={(e) => setTitle(e.target.value)} aria-label="Nombre de la QuedApp" />
          <PlaceField value={place} onChange={setPlace}
            onText={(t) => setPlace((p) => (p.placeName === t ? p : { placeName: t.trim() || null, placeLat: null, placeLng: null, placeId: null, placePhone: null, placeWebsite: null, placeMapsUrl: null }))} />
          {place.placeName && <MiniMap name={place.placeName} lat={place.placeLat} lng={place.placeLng} />}
          <Booking value={place} canEdit onPhone={(ph) => setPlace((p) => ({ ...p, placePhone: ph }))} />
        </section>

        <section className="card">
          <h3 className="sec"><Icon n="cal" />¿Cuándo?</h3>
          <div className="seg" role="radiogroup" aria-label="Cómo se decide la fecha">
            <button type="button" role="radio" aria-checked={mode === 'vote'} className={mode === 'vote' ? 'on' : ''} onClick={() => setMode('vote')}>Que voten</button>
            <button type="button" role="radio" aria-checked={mode === 'fixed'} className={mode === 'fixed' ? 'on' : ''} onClick={() => setMode('fixed')}>Fecha fija</button>
          </div>
          <p className="small muted" style={{ margin: '10px 0' }}>
            {mode === 'vote'
              ? 'Propón una o varias opciones. Los invitados votan y pueden añadir otras; gana la que más Matches tenga.'
              : 'El plan queda cerrado en este día y hora. Los invitados solo confirman si van.'}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input className="field" type="date" value={d} min={t} onChange={(e) => setD(e.target.value)} aria-label="Fecha" style={{ flex: '1 1 150px' }} />
            <select className="field" value={tm} onChange={(e) => setTm(e.target.value)} aria-label="Hora" style={{ flex: '1 1 110px' }}>
              <option value="">Sin hora</option>
              {[...new Set([...TIMES, tm].filter(Boolean))].sort().map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            {mode === 'vote' && <button type="button" className="btn sm ghost" onClick={addSlot} style={{ minHeight: 48 }}><Icon n="plus" />Añadir</button>}
          </div>
          {mode === 'vote' && (slots.length > 0 ? (
            <div className="chips-list">
              {slots.map((s) => (
                <span key={s.date + s.time} className="pill br" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 6px 6px 12px' }}>
                  {slotLabel(s)}
                  <button type="button" aria-label={`Quitar ${slotLabel(s)}`} onClick={() => setSlots((xs) => xs.filter((x) => x !== s))} style={{ display: 'grid', placeItems: 'center', width: 24, height: 24 }}><Icon n="x" size={16} /></button>
                </span>
              ))}
            </div>
          ) : <p className="small muted" style={{ margin: '8px 0 0' }}>Opcional: si no añades ninguna, los invitados propondrán en el calendario.</p>)}
          <div className="kv" style={{ marginTop: 12 }}><Icon n="flag" /><span style={{ flex: 1 }}>
            <span className="small muted" style={{ display: 'block' }}>{mode === 'vote' ? 'Votar y responder hasta' : 'Responder hasta'}</span>
            <input type="date" value={effectiveClose} min={t} max={fixed?.date} onChange={(e) => e.target.value && setCloseAt(e.target.value)} aria-label="Fecha límite para responder" />
          </span></div>
        </section>

        <button className="btn" disabled={!title.trim() || busy}>{busy ? 'Creando…' : 'Crear QuedApp'}</button>
        <p className="small muted" style={{ textAlign: 'center' }}>Después añadirás a los invitados.</p>
      </form>
    </>
  );
}

/* ── Detalle: descripción + calendario + QuedApper's ── */
export function Detail() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { q, people, error, reload } = useQuedapp(id);
  const { run, busy } = useAction();
  const [month, setMonth] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  if (q === undefined) return <><TopBar title="QuedApp" /><Spinner /></>;
  if (!q || !me) return <><TopBar title="QuedApp" /><div className="wrap"><div className="err">{error || 'Esta QuedApp no existe o no estás invitad@.'}</div></div></>;

  const uid = me.id, t = today();
  const mine = isCreator(q, uid), st = q.invitations[uid], cl = isClosed(q, t), past = isPast(q, t);
  const f = finalMatch(q, t), ms = matches(q), c = counts(q), lead = f ?? ms[0] ?? null;
  const name = (u: string) => (u === uid ? 'Tú' : people.get(u)?.name || 'Invitado');
  const shownMonth = month ?? (lead?.date ?? t).slice(0, 7);
  const selected = sel ? ms.find((m) => m.key === sel) : undefined;
  const act = (fn: () => Promise<unknown>, ok?: string) => run(async () => { await fn(); await reload(); }, ok);

  const order = ['accepted', 'pending', 'declined'];
  const invitees = Object.keys(q.invitations).sort((a, b) =>
    (a === q.creatorId ? -1 : b === q.creatorId ? 1 : 0) || order.indexOf(q.invitations[a]) - order.indexOf(q.invitations[b]) || name(a).localeCompare(name(b)));

  const onDay = (d: string) => {
    if (cl) return toast('La inscripción está cerrada');
    if (st === 'declined') return toast('Acepta la invitación para proponer fechas');
    if (canPropose(q, uid, t, d)) setDay(d);
  };
  const propose = async (time: string | null) => {
    if (!day) return;
    const d = day;
    setDay(null);
    await act(async () => {
      if (st === 'pending') await api.respond(q.id, uid, 'accepted');
      await api.propose(q.id, d, time);
    }, `Propuesta: ${fmt(d)}${time ? ' · ' + time : ' · sin hora'}`);
  };

  const calNote = cl ? 'La inscripción está cerrada: ya no se pueden proponer fechas.'
    : st === 'declined' ? 'Has rechazado la invitación: acepta para proponer fechas.'
    : 'Toca un día para proponerlo. Desliza para cambiar de mes.';

  return (
    <>
      <TopBar title="QuedApp" right={canReadChat(q, uid, t) && !past
        ? <button className="ib" onClick={() => nav(`/q/${q.id}/chat`)} aria-label="Abrir chat"><Icon n="chat" /></button> : undefined} />
      <div className="wrap">
        <section className="card">
          {canEdit(q, uid, t) ? <EditableHeader q={q} onSaved={reload} /> : (
            <>
              <h2 style={{ margin: '0 0 4px', fontSize: 22, color: cl && !past ? 'var(--no)' : undefined }}>{q.title}</h2>
              <p className="small muted" style={{ margin: '0 0 6px' }}>Organiza {name(q.creatorId)}</p>
              <div className="kv"><Icon n="pin" /><span>{q.placeName || 'Sin lugar'}</span></div>
              {q.placeName && <MiniMap name={q.placeName} lat={q.placeLat} lng={q.placeLng} />}
              <Booking value={placeOf(q)} canEdit={false} />
            </>
          )}
          <div className="kv"><Icon n="users" />
            <span className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span className="pill">{c.total} invitados</span><span className="pill ok">{c.accepted} aceptan</span><span className="pill no">{c.declined} rechazan</span>
            </span><span className="sp" />
            {canInvite(q, uid, t) && <button className="btn sm ghost" onClick={() => nav(`/q/${q.id}/invitar`)}><Icon n="plus" />Añadir</button>}
          </div>
          {!canEdit(q, uid, t) && (
            <div className="kv"><Icon n="flag" /><span style={{ flex: 1 }}><span className="small muted" style={{ display: 'block' }}>Responder hasta</span>
              <strong>{fmtLong(q.closeAt)}</strong></span>{cl && <span className="pill no">Cerrada</span>}</div>
          )}
          {!mine && st && !past && (
            <>
              <div className="resp">
                <button className={`a ${st === 'accepted' ? 'on' : ''}`} disabled={busy || !canRespond(q, uid, 'accepted', t)} aria-pressed={st === 'accepted'}
                  onClick={() => st !== 'accepted' && act(() => api.respond(q.id, uid, 'accepted'), '¡Te apuntas! Ya puedes proponer fechas y chatear')}><Icon n="check" />Acepto</button>
                <button className={`r ${st === 'declined' ? 'on' : ''}`} disabled={busy} aria-pressed={st === 'declined'}
                  onClick={() => st !== 'declined' && act(() => api.respond(q.id, uid, 'declined'), 'Has rechazado. No verás el chat hasta que aceptes')}><Icon n="x" />Rechazo</button>
              </div>
              {st === 'pending' && <p className="small muted" style={{ margin: '8px 0 0', textAlign: 'center' }}>Responde a la invitación{cl ? ' (la inscripción ya está cerrada)' : ''}</p>}
            </>
          )}
        </section>

        {lead && <MatchCard m={lead} fixed={!!f} past={past} closeAt={q.closeAt} />}

        <section className="card">
          <Calendar q={q} uid={uid} month={shownMonth} onMonth={setMonth} onDay={onDay} final={f} today={t} note={calNote} />
        </section>

        <section className="card">
          <h3 className="sec">Fechas propuestas <span className="pill">{ms.length}</span></h3>
          {ms.length ? ms.map((m, i) => (
            <div className="row" key={m.key}>
              <button className={`prop ${sel === m.key ? 'sel' : ''} ${(f ? f.key === m.key : i === 0) ? 'win' : ''}`} aria-pressed={sel === m.key}
                onClick={() => setSel(sel === m.key ? null : m.key)}>
                <span className="c">{m.userIds.length}</span>
                <span style={{ flex: 1 }}><strong style={{ display: 'block' }}>{cap(fmt(m.date))}</strong>
                  <span className="small muted">{m.time ? m.time + ' h' : 'Sin hora'} · {m.userIds.length} match{m.userIds.length === 1 ? '' : 'es'}</span></span>
                <span className="stack">{m.userIds.slice(0, 4).map((u) => <Avatar key={u} id={u} name={name(u)} small />)}</span>
              </button>
              {mine && !past && f?.key !== m.key && (
                <button className="btn sm ghost" disabled={busy} onClick={() => act(() => api.fixDate(q.id, m.date, m.time), `Match definitivo: ${fmtLong(m.date)}`)}>Fijar</button>
              )}
            </div>
          )) : <p className="muted small" style={{ margin: 0 }}>Todavía nadie ha propuesto fechas. Toca un día del calendario.</p>}
          {mine && q.finalSource === 'manual' && !past && <button className="link" onClick={() => act(() => api.unfixDate(q.id), 'Vuelve a decidirse por votos')}>Volver a decidir por votos</button>}
        </section>

        <section className="card">
          <h3 className="sec">QuedApper's
            {selected && <><span className="pill br" style={{ textTransform: 'none' }}>Match el {fmt(selected.date)}{selected.time ? ' · ' + selected.time : ''}</span>
              <span className="sp" /><button className="link" onClick={() => setSel(null)}>Ver todos</button></>}
          </h3>
          {invitees.map((u) => (
            <div key={u} className={`who ${selected && !selected.userIds.includes(u) ? 'dim' : ''}`}>
              <Avatar id={u} name={name(u)} />
              <span style={{ flex: 1 }}><strong>{name(u)}</strong>{u === q.creatorId && <span className="small muted"> · organiza</span>}</span>
              {q.invitations[u] === 'accepted' ? <span className="st ok"><Icon n="check" />Acepta</span>
                : q.invitations[u] === 'declined' ? <span className="st no"><Icon n="x" />Rechaza</span> : <span className="st pe">Pendiente</span>}
            </div>
          ))}
        </section>

        {mine && <p style={{ textAlign: 'center' }}><button className="link" style={{ color: 'var(--no)' }} onClick={() => setConfirmDel(true)}>Eliminar QuedApp</button></p>}
      </div>

      <Sheet open={!!day} onClose={() => setDay(null)}>
        {day && <DaySheet q={q} uid={uid} day={day} onPick={propose}
          onRemove={() => { const d = day; setDay(null); act(() => api.unpropose(q.id, uid, d), 'Propuesta retirada'); }} onCancel={() => setDay(null)} />}
      </Sheet>
      <Sheet open={confirmDel} onClose={() => setConfirmDel(false)}>
        <h3>¿Eliminar «{q.title}»?</h3>
        <p className="muted">Se borrará para todos los invitados, junto con su chat. No se puede deshacer.</p>
        <div className="btns">
          <button className="btn" style={{ background: 'var(--no)' }} disabled={busy}
            onClick={async () => { const ok = await run(() => api.deleteQuedapp(q.id).then(() => true), 'QuedApp eliminada'); if (ok) nav('/', { replace: true }); }}>Eliminar</button>
          <button className="btn ghost" onClick={() => setConfirmDel(false)}>Cancelar</button>
        </div>
      </Sheet>
    </>
  );
}

function EditableHeader({ q, onSaved }: { q: QuedApp; onSaved: () => void }) {
  const [title, setTitle] = useState(q.title);
  const { run } = useAction();
  const t = today();
  const save = (patch: Partial<api.QuedAppInput>, ok?: string) => run(async () => { await api.updateQuedapp(q.id, patch); onSaved(); }, ok);
  const cl = isClosed(q, t);
  return (
    <>
      <input className="field title-in" value={title} maxLength={60} aria-label="Nombre de la QuedApp" onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title.trim() !== q.title && save({ title })} />
      <PlaceField value={placeOf(q)} onChange={(v) => save(v)} />
      {q.placeName && <MiniMap name={q.placeName} lat={q.placeLat} lng={q.placeLng} />}
      <Booking value={placeOf(q)} canEdit onPhone={(ph) => save({ placePhone: ph }, ph ? 'Teléfono guardado' : undefined)} />
      <div className="kv"><Icon n="flag" /><span style={{ flex: 1 }}>
        <span className="small muted" style={{ display: 'block' }}>Responder hasta</span>
        <input type="date" value={q.closeAt} min={t} aria-label="Fecha de cierre"
          onChange={(e) => e.target.value && e.target.value !== q.closeAt && save({ closeAt: e.target.value }, `Cierre: ${fmtLong(e.target.value)}`)} />
      </span>{cl && <span className="pill no">Cerrada</span>}</div>
    </>
  );
}

function MatchCard({ m, fixed, past, closeAt }: { m: Match; fixed: boolean; past: boolean; closeAt: string }) {
  return (
    <section className={`match ${fixed ? 'fixed' : ''}`} style={{ marginBottom: 14 }} aria-live="polite">
      <div className="n">{m.userIds.length}<small>MATCHES</small></div>
      <div className="d">{cap(fmtLong(m.date))}</div>
      <div style={{ fontWeight: 700, opacity: 0.9 }}>{m.time ? m.time + ' h' : 'Sin hora fijada'}</div>
      <span className="tag">{fixed ? (past ? 'Se celebró' : 'Match definitivo') : `Va ganando · se fija el ${fmt(closeAt)}`}</span>
    </section>
  );
}

function DaySheet({ q, uid, day, onPick, onRemove, onCancel }: {
  q: QuedApp; uid: string; day: string; onPick: (t: string | null) => void; onRemove: () => void; onCancel: () => void;
}) {
  const [custom, setCustom] = useState('');
  const mineOnDay = q.proposals.filter((p) => p.userId === uid && p.date === day);
  const others = matches(q).filter((m) => m.date === day);
  return (
    <>
      <h3>{cap(fmtLong(day))}</h3>
      <p className="small muted" style={{ margin: 0 }}>¿A qué hora te viene bien? Puedes dejarlo sin hora.</p>
      {others.length > 0 && <p className="small" style={{ margin: '10px 0 0' }}>
        {others.map((m, i) => <span key={m.key}>{i > 0 && ' · '}<strong>{m.userIds.length}</strong> {m.time ? 'a las ' + m.time : 'sin hora'}</span>)}</p>}
      <div className="chips">{TIMES.map((t) => <button key={t} className="chip" onClick={() => onPick(t)}>{t}</button>)}</div>
      <label className="row" style={{ gap: 8 }}><span className="small muted">Otra hora</span>
        <input type="time" className="field" style={{ minHeight: 44, padding: '6px 12px' }} value={custom} onChange={(e) => setCustom(e.target.value)} /></label>
      <div className="btns">
        <button className="btn" disabled={!custom} onClick={() => onPick(custom)}>Guardar hora</button>
        <button className="btn ghost" onClick={() => onPick(null)}>Sin hora</button>
        {mineOnDay.length > 0 && <button className="btn ghost" style={{ color: 'var(--no)', background: 'var(--nos)' }} onClick={onRemove}>
          Quitar mi{mineOnDay.length > 1 ? 's' : ''} propuesta{mineOnDay.length > 1 ? 's' : ''} ({mineOnDay.map((p) => p.time ?? 'sin hora').join(', ')})</button>}
        <button className="btn ghost" style={{ background: 'transparent' }} onClick={onCancel}>Cancelar</button>
      </div>
    </>
  );
}
