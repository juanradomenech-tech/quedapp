import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';
import { Logo, Spinner, ToastProvider } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import { configured } from './lib/supabase';
import { Login, Name, Welcome } from './screens/Auth';
import { Chat } from './screens/Chat';
import { Detail, NewQuedApp } from './screens/Detail';
import { Guests } from './screens/Guests';
import { Join, PENDING_INVITE } from './screens/Join';
import { List } from './screens/List';
import { Account } from './screens/Account';
import { initNative, isNative, registerPush } from './lib/native';
import { savePushToken } from './lib/api';
import './styles.css';

// En la app nativa no hay service worker: los archivos ya van dentro de la app
if (!Capacitor.isNativePlatform()) registerSW({ immediate: true });
else document.documentElement.classList.add('native');

const store = {
  get: () => { try { return localStorage.getItem(PENDING_INVITE); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem(PENDING_INVITE, v); } catch { /* */ } },
};

/** Sin sesión, un enlace de invitación se guarda y se retoma tras registrarse. */
function RememberInvite() {
  const { token } = useParams();
  useEffect(() => { if (token) store.set(token); }, [token]);
  return <Navigate to="/entrar" replace />;
}

function AfterLogin() {
  const nav = useNavigate();
  useEffect(() => { const t = store.get(); nav(t ? `/i/${t}` : '/', { replace: true }); }, [nav]);
  return <Spinner />;
}

function Setup() {
  return (
    <div className="auth"><Logo /><h2>Falta configurar</h2>
      <p className="muted">Copia <code>apps/web/.env.example</code> a <code>apps/web/.env.local</code> y rellena la URL y la clave anónima de tu proyecto de Supabase. Los pasos están en el README.</p></div>
  );
}

/** En el iPhone: barra de estado, avisos y abrir la pantalla de un aviso al tocarlo. */
function NativeBridge() {
  const nav = useNavigate();
  const { me } = useAuth();
  useEffect(() => { initNative((p) => nav(p)); }, [nav]);
  // Tras iniciar sesión (y tener nombre) pide permiso de avisos y guarda el token
  useEffect(() => { if (me?.id && me.name.trim()) registerPush(savePushToken).catch(() => {}); }, [me?.id, me?.name]);
  return null;
}

function AppRoutes() {
  const { session, me, loading } = useAuth();
  if (!configured) return <Setup />;
  if (loading) return <Spinner />;
  if (!session) return (
    <Routes>
      <Route path="/" element={<Welcome />} />
      <Route path="/entrar" element={<Login />} />
      <Route path="/i/:token" element={<RememberInvite />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
  if (!me) return <Spinner />;
  if (!me.name.trim()) return <Name />;
  return (
    <Routes>
      <Route path="/" element={<List />} />
      <Route path="/entrar" element={<AfterLogin />} />
      <Route path="/perfil" element={<Name />} />
      <Route path="/cuenta" element={<Account />} />
      <Route path="/q/nueva" element={<NewQuedApp />} />
      <Route path="/q/:id" element={<Detail />} />
      <Route path="/q/:id/chat" element={<Chat />} />
      <Route path="/q/:id/invitar" element={<Guests />} />
      <Route path="/i/:token" element={<Join />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <AuthProvider>
          <div id="app">{isNative && <NativeBridge />}<AppRoutes /></div>
        </AuthProvider>
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
);
