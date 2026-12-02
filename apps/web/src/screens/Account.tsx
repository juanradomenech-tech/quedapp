import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Profile } from '@quedapp/core';
import { Avatar, Sheet, Spinner, TopBar, useAction, useToast } from '../components/ui';
import { deleteMyAccount, myBlocks, unblockUser } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LEGAL } from '../lib/legal';

/** Mi cuenta: nombre, bloqueados, textos legales, cerrar sesión y borrar la cuenta. */
export function Account() {
  const { me, signOut } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { run, busy } = useAction();
  const [blocks, setBlocks] = useState<Profile[] | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => { myBlocks().then(setBlocks, () => setBlocks([])); }, []);
  if (!me) return <><TopBar title="Mi cuenta" /><Spinner /></>;

  const unblock = (p: Profile) => run(async () => {
    await unblockUser(p.id);
    setBlocks((b) => (b ?? []).filter((x) => x.id !== p.id));
  }, `${p.name || 'Persona'} desbloqueada`);

  const remove = async () => {
    const ok = await run(async () => { await deleteMyAccount(); return true; });
    if (ok) { setConfirm(false); toast('Tu cuenta y tus datos se han borrado'); nav('/', { replace: true }); }
  };

  return (
    <>
      <TopBar title="Mi cuenta" />
      <div className="wrap">
        <div className="card">
          <div className="row"><Avatar id={me.id} name={me.name} />
            <span><strong>{me.name || 'Sin nombre'}</strong><span className="small muted" style={{ display: 'block' }}>+{me.phone}</span></span></div>
          <div className="btns" style={{ marginTop: 14 }}>
            <Link className="btn ghost" to="/perfil" style={{ textDecoration: 'none' }}>Cambiar mi nombre</Link>
          </div>
        </div>

        <div className="card">
          <h3 className="sec">Personas bloqueadas</h3>
          {!blocks ? <Spinner /> : blocks.length === 0
            ? <p className="small muted" style={{ margin: 0 }}>No has bloqueado a nadie. Para bloquear a alguien, toca uno de sus mensajes en el chat.</p>
            : blocks.map((p) => (
              <div key={p.id} className="who"><Avatar id={p.id} name={p.name} /><span className="sp"><strong>{p.name || 'Persona'}</strong></span>
                <button className="btn ghost sm" disabled={busy} onClick={() => unblock(p)}>Desbloquear</button></div>
            ))}
        </div>

        <div className="card">
          <h3 className="sec">Información</h3>
          <div className="btns">
            <a className="btn ghost" href={LEGAL.privacy} target="_blank" rel="noopener" style={{ textDecoration: 'none' }}>Política de privacidad</a>
            <a className="btn ghost" href={LEGAL.terms} target="_blank" rel="noopener" style={{ textDecoration: 'none' }}>Condiciones de uso</a>
            <a className="btn ghost" href={LEGAL.support} target="_blank" rel="noopener" style={{ textDecoration: 'none' }}>Ayuda y contacto</a>
          </div>
        </div>

        <div className="btns" style={{ marginBottom: 24 }}>
          <button className="btn ghost" onClick={async () => { await signOut(); toast('Sesión cerrada'); nav('/', { replace: true }); }}>Cerrar sesión</button>
          <button className="btn ghost" style={{ color: 'var(--no)' }} onClick={() => setConfirm(true)}>Borrar mi cuenta</button>
        </div>
      </div>

      <Sheet open={confirm} onClose={() => setConfirm(false)}>
        <h3>¿Borrar tu cuenta?</h3>
        <p className="muted">Se borrarán ahora mismo y para siempre:</p>
        <ul className="muted" style={{ paddingLeft: 20, marginTop: 0 }}>
          <li>tu perfil y tu número de móvil,</li>
          <li>las QuedApp's que organizas (también para tus invitados),</li>
          <li>tus respuestas, fechas propuestas y mensajes.</li>
        </ul>
        <p className="muted">No se puede deshacer. Podrás volver a registrarte cuando quieras con tu número.</p>
        <div className="btns">
          <button className="btn" style={{ background: 'var(--no)', boxShadow: '0 4px 0 #B8233F' }} disabled={busy} onClick={remove}>{busy ? 'Borrando…' : 'Sí, borrar mi cuenta'}</button>
          <button className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
        </div>
      </Sheet>
    </>
  );
}
