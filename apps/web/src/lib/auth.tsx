import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { forgetPushToken, myProfile } from './api';
import { supabase } from './supabase';

type Me = { id: string; name: string; phone: string | null } | null;
type Ctx = { session: Session | null; me: Me; loading: boolean; reloadMe: () => Promise<void>; signOut: () => Promise<void> };

const AuthCtx = createContext<Ctx>({ session: null, me: null, loading: true, reloadMe: async () => {}, signOut: async () => {} });
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me>(null);
  const [loading, setLoading] = useState(true);

  const reloadMe = useCallback(async () => {
    const p = await myProfile().catch(() => null);
    setMe(p ? { id: p.id, name: p.name, phone: p.phone } : null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) await reloadMe();
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s) reloadMe(); else setMe(null);
    });
    return () => data.subscription.unsubscribe();
  }, [reloadMe]);

  const signOut = useCallback(async () => { await forgetPushToken().catch(() => {}); await supabase.auth.signOut(); setMe(null); }, []);
  return <AuthCtx.Provider value={{ session, me, loading, reloadMe, signOut }}>{children}</AuthCtx.Provider>;
}

export async function sendCode(e164: string) {
  const { error } = await supabase.auth.signInWithOtp({ phone: '+' + e164 });
  if (error) { console.error('sendCode', error.message); throw new Error(sendError(error.message)); }
}

/** Traduce los errores del envío de SMS a mensajes cortos y en castellano. */
export function sendError(m: string) {
  if (/rate|too many|security purposes/i.test(m)) return 'Demasiados intentos. Espera un minuto y vuelve a probar';
  if (/invalid.*phone|not a valid|60200|21211|21614/i.test(m)) return 'Ese número no parece válido. Revísalo';
  if (/unverified|compliance|21608|21408|permission/i.test(m)) return 'Ahora mismo no podemos enviar SMS a ese número. Inténtalo más tarde';
  return 'No hemos podido enviar el código. Inténtalo de nuevo en un momento';
}

export async function verifyCode(e164: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({ phone: '+' + e164, token, type: 'sms' });
  if (error) { console.error('verifyCode', error.message); throw new Error(/expired|invalid|incorrect|60202|20404/i.test(error.message) ? 'Código incorrecto o caducado' : 'No hemos podido comprobar el código. Inténtalo de nuevo'); }
}
