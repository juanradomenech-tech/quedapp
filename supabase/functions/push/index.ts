// QuedApp · avisos push al iPhone (APNs).
// La llaman los Database Webhooks de Supabase al insertar invitaciones, mensajes y propuestas, y al fijarse la fecha.
// Seguridad: no se fía del cuerpo recibido; vuelve a leer el evento de la base de datos y lo marca como enviado
// (tabla push_sent), así que una llamada repetida o inventada no envía nada nuevo.
//
// Secretos (Edge Functions → Secrets): APNS_KEY_P8 (contenido del .p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@5';

// Clave con permisos de servidor: la nueva (sb_secret_…) si existe; si no, la clásica service_role
const SERVER_KEY = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(Deno.env.get('SUPABASE_URL')!, SERVER_KEY, { auth: { persistSession: false } });
const KEY_ID = Deno.env.get('APNS_KEY_ID') ?? '';
const TEAM_ID = Deno.env.get('APNS_TEAM_ID') ?? '';
const TOPIC = Deno.env.get('APNS_BUNDLE_ID') ?? 'com.juanradomenech.quedapp';
const HOST = Deno.env.get('APNS_HOST') ?? 'https://api.push.apple.com';
const FRESH_MS = 15 * 60 * 1000; // solo eventos recientes

type Push = { users: string[]; title: string; body: string; path: string; thread: string; collapse?: string };

let jwt: { token: string; at: number } | null = null;
async function apnsJwt(): Promise<string> {
  if (jwt && Date.now() - jwt.at < 40 * 60 * 1000) return jwt.token;
  const pem = (Deno.env.get('APNS_KEY_P8') ?? '').replace(/\\n/g, '\n').trim();
  const key = await importPKCS8(pem, 'ES256');
  const token = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: KEY_ID }).setIssuer(TEAM_ID).setIssuedAt().sign(key);
  jwt = { token, at: Date.now() };
  return token;
}

const fmtDate = (d: string, t?: string | null) => {
  const s = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
  return s + (t ? ` a las ${t.slice(0, 5)}` : '');
};
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

async function names(ids: string[]) {
  const { data } = await db.from('profiles').select('id,name').in('id', ids);
  return new Map((data ?? []).map((p: { id: string; name: string }) => [p.id, p.name || 'Alguien']));
}
async function members(q: string, except?: string) {
  const { data } = await db.from('invitations').select('user_id,status').eq('quedapp_id', q).neq('status', 'declined');
  return (data ?? []).map((r: { user_id: string }) => r.user_id).filter((u: string) => u !== except);
}
async function notBlocking(users: string[], author: string) {
  if (!users.length) return users;
  const { data } = await db.from('blocks').select('blocker_id').eq('blocked_id', author).in('blocker_id', users);
  const blockers = new Set((data ?? []).map((b: { blocker_id: string }) => b.blocker_id));
  return users.filter((u) => !blockers.has(u));
}
async function firstTime(key: string) {
  const { error } = await db.from('push_sent').insert({ key });
  return !error; // ya existía → no repetir
}
const recent = (ts?: string | null) => !!ts && Date.now() - new Date(ts).getTime() < FRESH_MS;

/** Traduce el evento de la base de datos en un aviso (o null si no toca avisar). */
async function build(table: string, rec: Record<string, unknown>): Promise<Push | null> {
  if (table === 'messages') {
    const { data: m } = await db.from('messages').select('id,quedapp_id,user_id,body,created_at').eq('id', rec.id).maybeSingle();
    if (!m || !recent(m.created_at) || !(await firstTime(`msg:${m.id}`))) return null;
    const { data: q } = await db.from('quedapps').select('id,title').eq('id', m.quedapp_id).single();
    if (!q) return null;
    const who = (await names([m.user_id])).get(m.user_id);
    const users = await notBlocking(await members(m.quedapp_id, m.user_id), m.user_id);
    return { users, title: q.title, body: cut(`${who}: ${m.body}`, 180), path: `/q/${q.id}/chat`, thread: q.id };
  }
  if (table === 'invitations') {
    const { data: i } = await db.from('invitations').select('quedapp_id,user_id,status,invited_at').eq('quedapp_id', rec.quedapp_id).eq('user_id', rec.user_id).maybeSingle();
    if (!i || i.status !== 'pending' || !recent(i.invited_at) || !(await firstTime(`inv:${i.quedapp_id}:${i.user_id}`))) return null;
    const { data: q } = await db.from('quedapps').select('id,title,creator_id').eq('id', i.quedapp_id).single();
    if (!q) return null;
    const { data: blocked } = await db.from('blocks').select('blocker_id').eq('blocker_id', i.user_id).eq('blocked_id', q.creator_id).maybeSingle();
    if (blocked) return null;
    const who = (await names([q.creator_id])).get(q.creator_id);
    return { users: [i.user_id], title: 'Nueva QuedApp', body: `${who} te invita a «${q.title}». ¿Te apuntas?`, path: `/q/${q.id}`, thread: q.id };
  }
  if (table === 'date_proposals') {
    const { data: p } = await db.from('date_proposals').select('id,quedapp_id,user_id,date,time,created_at').eq('id', rec.id).maybeSingle();
    if (!p || !recent(p.created_at) || !(await firstTime(`prop:${p.id}`))) return null;
    const { data: q } = await db.from('quedapps').select('id,title,creator_id,final_source').eq('id', p.quedapp_id).single();
    if (!q) return null;
    if (q.final_source === 'manual') return null; // fecha fija: la propuesta es la propia fecha, ya avisa la invitación
    const who = (await names([p.user_id])).get(p.user_id);
    const users = await notBlocking(await members(q.id, p.user_id), p.user_id);
    return { users, title: q.title, body: `${who} propone ${fmtDate(p.date, p.time)}`, path: `/q/${q.id}`, thread: q.id, collapse: `prop-${q.id}-${p.user_id}` };
  }
  if (table === 'quedapps') {
    const { data: q } = await db.from('quedapps').select('id,title,final_date,final_time,final_source,creator_id').eq('id', rec.id).maybeSingle();
    if (!q?.final_date || !(await firstTime(`final:${q.id}:${q.final_date}:${q.final_time ?? ''}`))) return null;
    const users = await members(q.id, q.final_source === 'manual' ? q.creator_id : undefined);
    return { users, title: `¡Match! ${q.title}`, body: `Quedáis el ${fmtDate(q.final_date, q.final_time)}`, path: `/q/${q.id}`, thread: q.id, collapse: `final-${q.id}` };
  }
  return null;
}

async function send(p: Push) {
  if (!p.users.length) return 0;
  const { data: tokens } = await db.from('push_tokens').select('token').in('user_id', p.users);
  if (!tokens?.length) return 0;
  const auth = await apnsJwt();
  const payload = JSON.stringify({ aps: { alert: { title: p.title, body: p.body }, sound: 'default', 'thread-id': p.thread }, path: p.path });
  let ok = 0;
  await Promise.all(tokens.map(async ({ token }: { token: string }) => {
    const headers: Record<string, string> = {
      authorization: `bearer ${auth}`, 'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json',
    };
    if (p.collapse) headers['apns-collapse-id'] = p.collapse.slice(0, 64);
    const r = await fetch(`${HOST}/3/device/${token}`, { method: 'POST', headers, body: payload });
    if (r.ok) { ok++; return; }
    const reason = (await r.json().catch(() => ({}))).reason ?? r.status;
    console.error('APNs', r.status, reason);
    if (r.status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered') await db.from('push_tokens').delete().eq('token', token);
  }));
  return ok;
}

Deno.serve(async (req) => {
  try {
    const ev = await req.json();
    if (ev?.schema !== 'public' || !ev?.record) return new Response('ignorado', { status: 200 });
    const push = await build(ev.table, ev.record);
    const sent = push ? await send(push) : 0;
    return Response.json({ sent });
  } catch (e) {
    console.error(e);
    return new Response('error', { status: 500 });
  }
});
