import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { colorFor, initials } from '../lib/format';

/* ── Iconos ── */
const P: Record<string, ReactNode> = {
  back: <path d="M15 18l-6-6 6-6" />, chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />, plus: <path d="M12 5v14M5 12h14" />,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  cal: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />, x: <path d="M6 6l12 12M18 6L6 18" />, send: <path d="M4 12l16-8-6 16-2.5-6.5z" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>, left: <path d="M15 18l-6-6 6-6" />, right: <path d="M9 6l6 6-6 6" />,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />, loc: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  book: <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5" />,
};
export const Icon = ({ n, size }: { n: keyof typeof P | string; size?: number }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>{P[n]}</svg>
);

/** Marca: calendario naranja sonriente, de pegatina */
export const Mark = () => (
  <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="4" y="8" width="56" height="52" rx="16" fill="#FF671F" />
    <rect x="4" y="8" width="56" height="16" rx="8" fill="#E8540C" />
    <rect x="17" y="3" width="6" height="13" rx="3" fill="#2B2118" /><rect x="41" y="3" width="6" height="13" rx="3" fill="#2B2118" />
    <circle cx="23" cy="36" r="4" fill="#fff" /><circle cx="41" cy="36" r="4" fill="#fff" />
    <path d="M21 45c6 6 16 6 22 0" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" fill="none" />
    <circle cx="52" cy="46" r="3.5" fill="#FFC93C" />
  </svg>
);

export const Logo = ({ size, tagline }: { size?: number; tagline?: boolean }) => (
  <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
    <span className="logo" style={size ? { fontSize: size } : undefined}><Mark /><span>Qued<span className="light">App</span></span></span>
    {tagline && <span className="tagline">Quedar con amig@s, sin líos</span>}
  </span>
);

export function Avatar({ id, name, small }: { id: string; name: string; small?: boolean }) {
  return <span className={`av${small ? ' s' : ''}`} style={{ background: colorFor(id) }} title={name}>{initials(name)}</span>;
}

export function TopBar({ title, right, onBack }: { title?: ReactNode; right?: ReactNode; onBack?: () => void }) {
  const nav = useNavigate();
  return (
    <div className="top">
      <button className="ib" onClick={onBack ?? (() => (history.length > 1 ? nav(-1) : nav('/')))} aria-label="Volver"><Icon n="back" /></button>
      <h1>{title}</h1>
      {right ?? <span className="ib" />}
    </div>
  );
}

export const Spinner = () => <div className="spinner" role="status" aria-label="Cargando" />;

/* ── Bottom sheet ── */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div id="sheet" className="on">
      <div className="bk" onClick={onClose} />
      <div className="pn" role="dialog" aria-modal="true"><div className="grab" />{children}</div>
    </div>
  );
}

/* ── Toasts ── */
const ToastCtx = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState(''), [on, setOn] = useState(false);
  const t = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m); setOn(true); clearTimeout(t.current);
    t.current = window.setTimeout(() => setOn(false), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div id="toast" className={on ? 'on' : ''} role="status" aria-live="polite">{msg}</div>
    </ToastCtx.Provider>
  );
}

/** Ejecuta una acción async mostrando el error como toast. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await fn(); if (ok) toast(ok); return r; }
    catch (e) { toast(e instanceof Error ? e.message : 'Algo ha fallado'); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return { run, busy };
}
