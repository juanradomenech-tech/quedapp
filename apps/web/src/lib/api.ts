import type { InvitationStatus, Message, Profile, QuedApp } from '@quedapp/core';
import { normTime } from '@quedapp/core';
import { webUrl } from './native';
import { supabase } from './supabase';

/* Capa de datos: traduce filas de Supabase al modelo de @quedapp/core. */

type Row = {
  id: string; title: string; place_name: string | null; place_lat: number | null; place_lng: number | null; place_id: string | null;
  place_phone?: string | null; place_website?: string | null; place_maps_url?: string | null;
  creator_id: string; close_at: string; final_date: string | null; final_time: string | null; final_source: 'votes' | 'manual' | null;
  status: QuedApp['status'];
  invitations?: { user_id: string; status: InvitationStatus }[];
  date_proposals?: { id: string; user_id: string; date: string; time: string | null }[];
  messages?: { count: number }[];
};

const SELECT = '*, invitations(user_id,status), date_proposals(id,user_id,date,time), messages(count)';

function toQ(r: Row): QuedApp {
  return {
    id: r.id, title: r.title, placeName: r.place_name, placeLat: r.place_lat, placeLng: r.place_lng, placeId: r.place_id,
    placePhone: r.place_phone ?? null, placeWebsite: r.place_website ?? null, placeMapsUrl: r.place_maps_url ?? null,
    creatorId: r.creator_id, closeAt: r.close_at, finalDate: r.final_date, finalTime: normTime(r.final_time),
    finalSource: r.final_source, status: r.status,
    invitations: Object.fromEntries((r.invitations ?? []).map((i) => [i.user_id, i.status])),
    proposals: (r.date_proposals ?? []).map((p) => ({ id: p.id, userId: p.user_id, date: p.date, time: normTime(p.time) })),
    messageCount: r.messages?.[0]?.count ?? 0,
  };
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(humanize(res.error.message));
  return res.data;
}

export function humanize(msg: string): string {
  if (/row-level security/i.test(msg)) return 'No tienes permiso para hacer eso (¿inscripción cerrada o invitación rechazada?)';
  if (/duplicate key/i.test(msg)) return 'Eso ya estaba guardado';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Sin conexión. Inténtalo de nuevo';
  return msg;
}

export async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/* ── QuedApps ── */
export async function listQuedapps(): Promise<QuedApp[]> {
  const data = check(await supabase.from('quedapps').select(SELECT).order('created_at', { ascending: false }));
  return (data as Row[]).map(toQ);
}

export async function getQuedapp(id: string): Promise<QuedApp | null> {
  const data = check(await supabase.from('quedapps').select(SELECT).eq('id', id).maybeSingle());
  return data ? toQ(data as Row) : null;
}

export interface QuedAppInput {
  title: string; closeAt: string;
  placeName?: string | null; placeLat?: number | null; placeLng?: number | null; placeId?: string | null;
  placePhone?: string | null; placeWebsite?: string | null; placeMapsUrl?: string | null;
}
const toRow = (i: Partial<QuedAppInput>) => {
  const r: Record<string, unknown> = {};
  if (i.title !== undefined) r.title = i.title.trim();
  if (i.closeAt !== undefined) r.close_at = i.closeAt;
  if (i.placeName !== undefined) r.place_name = i.placeName || null;
  if (i.placeLat !== undefined) r.place_lat = i.placeLat;
  if (i.placeLng !== undefined) r.place_lng = i.placeLng;
  if (i.placeId !== undefined) r.place_id = i.placeId;
  if (i.placePhone !== undefined) r.place_phone = i.placePhone?.trim() || null;
  if (i.placeWebsite !== undefined) r.place_website = i.placeWebsite;
  if (i.placeMapsUrl !== undefined) r.place_maps_url = i.placeMapsUrl;
  return r;
};

export async function createQuedapp(input: QuedAppInput): Promise<string> {
  const data = check(await supabase.from('quedapps').insert(toRow(input)).select('id').single());
  return (data as { id: string }).id;
}

export async function updateQuedapp(id: string, patch: Partial<QuedAppInput>) {
  check(await supabase.from('quedapps').update(toRow(patch)).eq('id', id));
}

export async function deleteQuedapp(id: string) {
  check(await supabase.from('quedapps').delete().eq('id', id));
}

/* ── Invitaciones ── */
export async function respond(quedappId: string, uid: string, status: 'accepted' | 'declined') {
  check(await supabase.from('invitations').update({ status }).eq('quedapp_id', quedappId).eq('user_id', uid));
}

export async function myContacts(): Promise<Profile[]> {
  const data = check(await supabase.rpc('my_contacts'));
  return ((data ?? []) as { id: string; name: string; avatar_color: string | null }[]).map((p) => ({ id: p.id, name: p.name, avatarColor: p.avatar_color }));
}

export async function inviteUsers(quedappId: string, ids: string[]) {
  return check(await supabase.rpc('invite_users', { q: quedappId, user_ids: ids })) as number;
}

/** Devuelve los teléfonos que aún no usan QuedApp */
export async function inviteByPhones(quedappId: string, phones: string[]) {
  return (check(await supabase.rpc('invite_by_phones', { q: quedappId, phones })) ?? []) as string[];
}

export async function inviteLink(quedappId: string): Promise<string> {
  const existing = check(await supabase.from('invite_links').select('token').eq('quedapp_id', quedappId).limit(1));
  let token = (existing as { token: string }[])[0]?.token;
  if (!token) {
    const created = check(await supabase.from('invite_links').insert({ quedapp_id: quedappId }).select('token').single());
    token = (created as { token: string }).token;
  }
  return `${webUrl()}#/i/${token}`;
}

export async function joinByToken(token: string): Promise<string> {
  return check(await supabase.rpc('join_by_token', { tok: token })) as string;
}

/* ── Propuestas y Match ── */
export async function propose(quedappId: string, date: string, time: string | null) {
  const res = await supabase.from('date_proposals').insert({ quedapp_id: quedappId, date, time });
  if (res.error && !/duplicate key/i.test(res.error.message)) throw new Error(humanize(res.error.message));
}

export async function unpropose(quedappId: string, uid: string, date: string) {
  check(await supabase.from('date_proposals').delete().eq('quedapp_id', quedappId).eq('user_id', uid).eq('date', date));
}

export async function fixDate(quedappId: string, date: string, time: string | null) {
  check(await supabase.rpc('fix_date', { q: quedappId, d: date, t: time }));
}

export async function unfixDate(quedappId: string) {
  check(await supabase.rpc('unfix_date', { q: quedappId }));
}

/* ── Chat ── */
export async function listMessages(quedappId: string): Promise<Message[]> {
  const data = check(await supabase.from('messages').select('id,user_id,body,created_at').eq('quedapp_id', quedappId).order('created_at').limit(500));
  return (data as { id: number; user_id: string; body: string; created_at: string }[]).map((m) => ({ id: m.id, userId: m.user_id, body: m.body, createdAt: m.created_at }));
}

export async function sendMessage(quedappId: string, body: string) {
  check(await supabase.from('messages').insert({ quedapp_id: quedappId, body: body.trim() }));
}

/* ── Perfiles ── */
export async function myProfile(): Promise<(Profile & { phone: string | null }) | null> {
  const uid = await myId();
  if (!uid) return null;
  const data = check(await supabase.from('profiles').select('id,name,phone,avatar_color').eq('id', uid).maybeSingle());
  if (!data) return null;
  const p = data as { id: string; name: string; phone: string | null; avatar_color: string | null };
  return { id: p.id, name: p.name, phone: p.phone, avatarColor: p.avatar_color };
}

export async function setMyName(uid: string, name: string) {
  check(await supabase.from('profiles').update({ name: name.trim() }).eq('id', uid));
}

const cache = new Map<string, Profile>();
export async function profiles(ids: string[]): Promise<Map<string, Profile>> {
  const missing = ids.filter((id) => !cache.has(id));
  if (missing.length) {
    const data = check(await supabase.from('public_profiles').select('id,name,avatar_color').in('id', missing));
    for (const p of data as { id: string; name: string; avatar_color: string | null }[]) cache.set(p.id, { id: p.id, name: p.name, avatarColor: p.avatar_color });
  }
  return new Map(ids.map((id) => [id, cache.get(id) ?? { id, name: 'Invitado' }]));
}
export const forgetProfile = (id: string) => cache.delete(id);

/* ── Tiempo real: refresca cuando cambia algo de una QuedApp ── */
export function subscribeQuedapp(quedappId: string, onChange: () => void) {
  const ch = supabase.channel(`q-${quedappId}-${Math.random().toString(36).slice(2)}`);
  for (const table of ['invitations', 'date_proposals', 'messages'])
    ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `quedapp_id=eq.${quedappId}` }, onChange);
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'quedapps', filter: `id=eq.${quedappId}` }, onChange);
  ch.subscribe();
  return () => { supabase.removeChannel(ch); };
}

export function subscribeMine(uid: string, onChange: () => void) {
  const ch = supabase.channel(`mine-${uid}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'invitations', filter: `user_id=eq.${uid}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quedapps' }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}

/* ── Moderación y cuenta (requisitos de App Store) ── */
export async function reportMessage(messageId: number | string, reason?: string) {
  check(await supabase.rpc('report_message', { m: Number(messageId), why: reason ?? null }));
}
export async function reportUser(uid: string, reason?: string) {
  check(await supabase.rpc('report_user', { u: uid, why: reason ?? null }));
}
export async function blockUser(uid: string) {
  const res = await supabase.from('blocks').insert({ blocked_id: uid });
  if (res.error && !/duplicate key/i.test(res.error.message)) throw new Error(humanize(res.error.message));
}
export async function unblockUser(uid: string) {
  check(await supabase.from('blocks').delete().eq('blocked_id', uid));
}
export async function myBlocks(): Promise<Profile[]> {
  const data = check(await supabase.rpc('my_blocks'));
  return (data as { id: string; name: string; avatar_color: string | null }[]).map((p) => ({ id: p.id, name: p.name, avatarColor: p.avatar_color }));
}
/** Borra la cuenta y todos sus datos; después cierra la sesión en este dispositivo. */
export async function deleteMyAccount() {
  check(await supabase.rpc('delete_my_account'));
  await supabase.auth.signOut({ scope: 'local' });
}

/* ── Avisos push ── */
const PUSH_KEY = 'qa-push-token';
export async function savePushToken(token: string) {
  check(await supabase.rpc('save_push_token', { tok: token }));
  try { localStorage.setItem(PUSH_KEY, token); } catch { /* */ }
}
/** Al cerrar sesión, este iPhone deja de recibir avisos de esa cuenta. */
export async function forgetPushToken() {
  let token: string | null = null;
  try { token = localStorage.getItem(PUSH_KEY); } catch { /* */ }
  if (token) await supabase.from('push_tokens').delete().eq('token', token);
}
