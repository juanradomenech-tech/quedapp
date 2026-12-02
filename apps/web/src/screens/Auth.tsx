import { normalizePhone } from '@quedapp/core';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { HERO_SVG } from '../components/hero';
import { Logo, TopBar, useAction } from '../components/ui';
import { setMyName } from '../lib/api';
import { sendCode, useAuth, verifyCode } from '../lib/auth';
import { LEGAL } from '../lib/legal';

const DEFAULT_CC = (import.meta.env.VITE_DEFAULT_COUNTRY_CODE as string) || '34';
const PREFIXES = [['34', 'España'], ['351', 'Portugal'], ['33', 'Francia'], ['44', 'R. Unido'], ['49', 'Alemania'], ['39', 'Italia'], ['1', 'EE. UU.'], ['52', 'México'], ['54', 'Argentina'], ['57', 'Colombia']];

export function Welcome() {
  const nav = useNavigate();
  return (
    <div className="hero">
      <Logo tagline />
      <div dangerouslySetInnerHTML={{ __html: HERO_SVG }} />
      <h2>Quedar con tus amig@s, <em>sin mil mensajes</em> 🙌</h2>
      <p>Propón fechas, haz match y chatea con tu grupo. La fecha con más coincidencias gana.</p>
      <div className="sp" />
      <button className="btn" onClick={() => nav('/entrar')}>Registrarse</button>
      <p className="small muted" style={{ textAlign: 'center', margin: '12px 0 0' }}>Solo necesitas tu número de móvil</p>
    </div>
  );
}

export function Login() {
  const [pre, setPre] = useState(DEFAULT_CC);
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const { run, busy } = useAction();
  const e164 = normalizePhone(phone, pre);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const ask = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!e164) return;
    const ok = await run(() => sendCode(e164).then(() => true));
    if (ok) { setStep('code'); setCode(''); setWait(30); }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (e164 && code.length === 6) await run(() => verifyCode(e164, code));
    // AuthProvider detecta la sesión y el router redirige
  };

  return (
    <>
      <TopBar onBack={step === 'code' ? () => setStep('phone') : undefined} />
      {step === 'phone' ? (
        <form className="auth" onSubmit={ask}>
          <Logo /><h2>Registro</h2>
          <p className="muted">Solo tu número de móvil. Te enviaremos un código por SMS.</p>
          <div className="phone">
            <select className="field" value={pre} onChange={(e) => setPre(e.target.value)} aria-label="Prefijo">
              {PREFIXES.map(([p, c]) => <option key={p} value={p}>+{p} {c}</option>)}
            </select>
            <input className="field" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="600 000 000"
              value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Número de móvil" autoFocus />
          </div>
          <button className="btn" disabled={!e164 || busy}>{busy ? 'Enviando…' : 'Código registro'}</button>
          <p className="small muted">Al continuar aceptas las <a className="link" href={LEGAL.terms} target="_blank" rel="noopener">condiciones de uso</a> y
            la <a className="link" href={LEGAL.privacy} target="_blank" rel="noopener">política de privacidad</a>. En QuedApp no se toleran contenidos ofensivos ni el acoso.
            Usamos tu número solo para identificarte y para que tus amig@s te encuentren.</p>
        </form>
      ) : (
        <form className="auth" onSubmit={verify}>
          <Logo /><h2>Introduce el código</h2>
          <p className="muted">Enviado por SMS al +{e164}</p>
          <input className="field otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="······" autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Código de 6 dígitos" style={{ margin: '14px 0' }} />
          <button className="btn" disabled={code.length !== 6 || busy}>{busy ? 'Comprobando…' : 'Entrar en QuedApp'}</button>
          <p style={{ textAlign: 'center' }}>
            <button type="button" className="link" disabled={wait > 0 || busy} onClick={() => ask()}>
              {wait > 0 ? `Reenviar código en ${wait} s` : 'Reenviar código'}
            </button>
          </p>
        </form>
      )}
    </>
  );
}

export function Name() {
  const { me, reloadMe } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState(me?.name ?? '');
  const { run, busy } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!me || !name.trim()) return;
    const ok = await run(async () => { await setMyName(me.id, name); await reloadMe(); return true; });
    if (ok) nav('/', { replace: true });
  };
  return (
    <form className="auth" onSubmit={submit} style={{ paddingTop: 'calc(40px + env(safe-area-inset-top))' }}>
      <Logo /><h2>¿Cómo te llamas? 👋</h2>
      <p className="muted">Así te verán tus amig@s en las QuedApp's.</p>
      <input className="field" autoComplete="given-name" placeholder="Tu nombre" maxLength={40} autoFocus
        value={name} onChange={(e) => setName(e.target.value)} style={{ margin: '16px 0' }} />
      <button className="btn" disabled={!name.trim() || busy}>Empezar</button>
    </form>
  );
}
