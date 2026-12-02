import { canInvite, normalizePhone, today, type Profile } from '@quedapp/core';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar, Icon, Sheet, Spinner, TopBar, useAction, useToast } from '../components/ui';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuedapp } from '../lib/useQuedapp';
import { canPickContact, pickContact, shareText } from '../lib/native';

const CC = (import.meta.env.VITE_DEFAULT_COUNTRY_CODE as string) || '34';
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

type ContactsApi = { select: (props: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };

export function Guests() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { q } = useQuedapp(id);
  const [contacts, setContacts] = useState<Profile[] | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [phones, setPhones] = useState<{ phone: string; label: string }[]>([]);
  const [search, setSearch] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [link, setLink] = useState('');
  const { run, busy } = useAction();
  const picker = (navigator as Navigator & { contacts?: ContactsApi }).contacts;

  useEffect(() => { api.myContacts().then(setContacts, () => setContacts([])); }, []);
  const list = useMemo(() => (contacts ?? []).filter((c) => plain(c.name).includes(plain(search))), [contacts, search]);
  const typed = normalizePhone(search, CC);
  const total = pick.length + phones.length;

  if (q === undefined || !me) return <><TopBar title="Añadir participantes" /><Spinner /></>;
  if (!q || !canInvite(q, me.id, today())) return <><TopBar title="Añadir participantes" /><div className="wrap"><div className="err">Solo el organizador puede invitar mientras la inscripción está abierta.</div></div></>;

  const addPhone = (raw: string, label?: string) => {
    const p = normalizePhone(raw, CC);
    if (!p) return toast('Número no válido');
    if (!phones.some((x) => x.phone === p)) setPhones((ps) => [...ps, { phone: p, label: label || '+' + p }]);
    setSearch('');
  };
  const fromAgenda = async () => {
    if (canPickContact) {
      try { const c = await pickContact(); if (c) addPhone(c.phones[0], c.name || undefined); } catch { toast('No se pudo abrir la agenda'); }
      return;
    }
    try {
      const sel = await picker!.select(['name', 'tel'], { multiple: true });
      sel.forEach((c) => c.tel?.[0] && addPhone(c.tel[0], c.name?.[0]));
    } catch { /* cancelado */ }
  };
  const getLink = async () => { const l = await run(() => api.inviteLink(q.id)); if (l) setLink(l); return l; };
  const copy = async () => {
    const l = link || (await getLink());
    if (!l) return;
    if (await shareText(q.title, `Te invito a «${q.title}» en QuedApp:`, l)) return;
    try { await navigator.clipboard.writeText(l); toast('Enlace copiado'); } catch { toast(l); }
  };
  const submit = async () => {
    const res = await run(async () => {
      if (pick.length) await api.inviteUsers(q.id, pick);
      return phones.length ? await api.inviteByPhones(q.id, phones.map((p) => p.phone)) : [];
    });
    if (!res) return;
    const invited = total - res.length;
    if (invited) toast(`${invited} invitad${invited > 1 ? 'os' : 'o'}`);
    if (res.length) { setMissing(res); if (!link) getLink(); } else nav(`/q/${q.id}`, { replace: true });
  };

  return (
    <>
      <TopBar onBack={() => nav(`/q/${q.id}`, { replace: true })} title={<>Añadir participantes<span className="small muted" style={{ display: 'block', fontWeight: 600 }}>{total} seleccionad{total === 1 ? 'o' : 'os'}</span></>} />
      <div className="wrap">
        <label className="kv card" style={{ padding: '4px 14px', border: 0 }}><Icon n="search" />
          <input placeholder="Buscar o escribir un móvil" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar o escribir un número"
            onKeyDown={(e) => { if (e.key === 'Enter' && typed) { e.preventDefault(); addPhone(search); } }} />
        </label>
        {typed && <button className="btn ghost" style={{ marginBottom: 14 }} onClick={() => addPhone(search)}><Icon n="phone" />Invitar al +{typed}</button>}
        {(picker || canPickContact) && <button className="btn ghost" style={{ marginBottom: 14 }} onClick={fromAgenda}><Icon n="book" />Elegir de mi agenda</button>}
        {phones.length > 0 && <div className="card" style={{ padding: '4px 12px' }}>
          {phones.map((p) => (
            <button key={p.phone} className="ct on" onClick={() => setPhones((ps) => ps.filter((x) => x.phone !== p.phone))} aria-pressed="true">
              <span className="ck"><Icon n="check" /></span><Avatar id={p.phone} name={p.label.replace('+', '')} />
              <span style={{ flex: 1 }}><strong>{p.label}</strong><span className="small muted" style={{ display: 'block' }}>Por número de móvil</span></span>
            </button>))}
        </div>}
        <div className="group">Personas con las que ya has quedado</div>
        <div className="card" style={{ padding: '4px 12px' }}>
          {!contacts ? <Spinner /> : list.length === 0
            ? <p className="muted small">{contacts.length ? 'Sin resultados.' : 'Aún no tienes contactos en QuedApp. Escribe un móvil o comparte el enlace de invitación.'}</p>
            : list.map((c) => {
              const inv = !!q.invitations[c.id], on = inv || pick.includes(c.id);
              return (
                <button key={c.id} className={`ct ${on ? 'on' : ''}`} disabled={inv} aria-pressed={on}
                  onClick={() => setPick((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))}>
                  <span className="ck">{on && <Icon n="check" />}</span><Avatar id={c.id} name={c.name} />
                  <span style={{ flex: 1 }}><strong>{c.name}</strong><span className="small muted" style={{ display: 'block' }}>{inv ? 'Ya invitado' : 'Usa QuedApp'}</span></span>
                </button>);
            })}
        </div>
      </div>
      <div className="bar">
        <button className="btn ghost sm" style={{ minHeight: 52 }} onClick={copy}><Icon n="link" />Enlace</button>
        <button className="btn" disabled={!total || busy} onClick={submit}>Añadir{total ? ` (${total})` : ''}</button>
      </div>
      <Sheet open={missing.length > 0} onClose={() => nav(`/q/${q.id}`, { replace: true })}>
        <h3>Aún no usan QuedApp</h3>
        <p className="muted">Envíales el enlace; al registrarse entrarán directamente a «{q.title}».</p>
        {missing.map((p) => {
          const msg = encodeURIComponent(`Te invito a «${q.title}» en QuedApp: ${link}`);
          return (
            <div className="who" key={p}><Avatar id={p} name={p} /><strong style={{ flex: 1 }}>+{p}</strong>
              <a className="btn sm ghost" href={`https://wa.me/${p}?text=${msg}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>WhatsApp</a>
              <a className="btn sm ghost" href={`sms:+${p}?&body=${msg}`} style={{ textDecoration: 'none' }}>SMS</a>
            </div>);
        })}
        <div className="btns"><button className="btn" onClick={() => nav(`/q/${q.id}`, { replace: true })}>Hecho</button></div>
      </Sheet>
    </>
  );
}
