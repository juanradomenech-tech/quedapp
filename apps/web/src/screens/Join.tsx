import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Spinner, TopBar } from '../components/ui';
import { joinByToken } from '../lib/api';

export const PENDING_INVITE = 'quedapp.pendingInvite';

/** /i/:token — se une a la QuedApp del enlace (si no hay sesión, se guarda y se retoma tras registrarse). */
export function Join() {
  const { token } = useParams();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!token) return;
    try { localStorage.removeItem(PENDING_INVITE); } catch { /* sin almacenamiento */ }
    joinByToken(token).then((id) => nav(`/q/${id}`, { replace: true }), (e) => setErr(e.message));
  }, [token, nav]);
  return <><TopBar title="Invitación" onBack={() => nav('/')} />{err ? <div className="wrap"><div className="err">{err}</div></div> : <Spinner />}</>;
}
