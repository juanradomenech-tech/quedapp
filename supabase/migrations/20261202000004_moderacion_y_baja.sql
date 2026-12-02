-- QuedApp · requisitos de App Store: borrar la cuenta, bloquear, denunciar y filtrar contenido

-- ───────────────────────── bloqueos ─────────────────────────
create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
grant select, insert, delete on public.blocks to authenticated;
create policy "bloqueos: ver los míos"    on public.blocks for select using (blocker_id = auth.uid());
create policy "bloqueos: bloquear"        on public.blocks for insert with check (blocker_id = auth.uid());
create policy "bloqueos: desbloquear"     on public.blocks for delete using (blocker_id = auth.uid());

-- ¿He bloqueado yo a u?
create or replace function public.i_blocked(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where blocker_id = auth.uid() and blocked_id = u)
$$;
-- ¿u me ha bloqueado a mí?
create or replace function public.blocked_me(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where blocker_id = u and blocked_id = auth.uid())
$$;

-- Los mensajes de alguien bloqueado dejan de verse
drop policy "chat: leer" on public.messages;
create policy "chat: leer" on public.messages for select using (
  is_active_member(quedapp_id) and chat_visible(quedapp_id) and not i_blocked(user_id));

-- Quien te ha bloqueado no puede volver a invitarte
create or replace function public.invite_by_phones(q uuid, phones text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare missing text[] := '{}'; p text; uid uuid;
begin
  if not is_creator(q) then raise exception 'Solo el organizador puede invitar'; end if;
  if not is_open(q) then raise exception 'La inscripción está cerrada'; end if;
  foreach p in array phones loop
    select id into uid from profiles where phone = p;
    if uid is null then missing := missing || p;
    elsif not blocked_me(uid) then insert into invitations (quedapp_id, user_id) values (q, uid) on conflict do nothing; end if;
  end loop;
  return missing;
end $$;

create or replace function public.invite_users(q uuid, user_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_creator(q) then raise exception 'Solo el organizador puede invitar'; end if;
  if not is_open(q) then raise exception 'La inscripción está cerrada'; end if;
  insert into invitations (quedapp_id, user_id)
    select q, u from unnest(user_ids) u where shares_quedapp(u) and not blocked_me(u) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Ni aparecen en «tu gente» las personas que has bloqueado
create or replace function public.my_contacts() returns table (id uuid, name text, avatar_color text)
language sql stable security definer set search_path = public as $$
  select distinct p.id, p.name, p.avatar_color
  from invitations a join invitations b using (quedapp_id) join profiles p on p.id = b.user_id
  where a.user_id = auth.uid() and b.user_id <> auth.uid() and p.name <> '' and not i_blocked(p.id)
  order by p.name
$$;

-- Personas que he bloqueado (con nombre, para poder desbloquear)
create or replace function public.my_blocks() returns table (id uuid, name text, avatar_color text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.avatar_color from blocks b join profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid() order by p.name
$$;

-- ───────────────────────── denuncias ─────────────────────────
create table public.reports (
  id           bigint generated always as identity primary key,
  reporter_id  uuid references public.profiles(id) on delete set null,
  reported_id  uuid references public.profiles(id) on delete set null,
  quedapp_id   uuid references public.quedapps(id) on delete set null,
  message_id   bigint references public.messages(id) on delete set null,
  message_body text,                         -- copia para poder revisarlo aunque se borre
  reason       text check (char_length(reason) <= 500),
  status       text not null default 'new' check (status in ('new','resolved')),
  created_at   timestamptz not null default now()
);
alter table public.reports enable row level security;  -- sin políticas: solo se escribe con la función y lo revisa el administrador

create or replace function public.report_message(m bigint, why text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r messages%rowtype;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into r from messages where id = m;
  if r.id is null or not is_member(r.quedapp_id) then raise exception 'Mensaje no encontrado'; end if;
  if r.user_id = auth.uid() then raise exception 'No puedes denunciar tus propios mensajes'; end if;
  insert into reports (reporter_id, reported_id, quedapp_id, message_id, message_body, reason)
    values (auth.uid(), r.user_id, r.quedapp_id, r.id, r.body, left(why, 500));
end $$;

create or replace function public.report_user(u uuid, why text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if u = auth.uid() or not shares_quedapp(u) then raise exception 'Persona no encontrada'; end if;
  insert into reports (reporter_id, reported_id, reason) values (auth.uid(), u, left(why, 500));
end $$;

-- ───────────────────────── filtro de contenido ─────────────────────────
-- Rechaza mensajes con insultos graves (racistas, homófobos, de odio). Lista corta para no bloquear conversaciones normales.
create or replace function public.guard_message() returns trigger
language plpgsql as $$
declare t text := lower(translate(new.body, 'áéíóúàèìòùäëïöüâêîôûñ', 'aeiouaeiouaeiouaeioun'));
begin
  if t ~ '(^|[^a-z])(maricon(es)?|maric[oa]s?|sudacas?|negrat[ao]s?|moro de mierda|put[oa] negr[oa]|nigg(a|er)s?|faggots?|retrasad[oa] de mierda|kill yourself|suicidate)([^a-z]|$)' then
    raise exception 'Tu mensaje incumple las normas de QuedApp y no se ha enviado';
  end if;
  return new;
end $$;
create trigger message_guard before insert on public.messages
  for each row execute function public.guard_message();

-- ───────────────────────── borrar la cuenta ─────────────────────────
-- Borra el usuario de Auth: en cascada se van su perfil, sus QuedApps (las que organiza), invitaciones, propuestas,
-- mensajes, enlaces y bloqueos. Las denuncias que hizo o recibió se conservan sin vincular a la persona.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Inicia sesión'; end if;
  delete from auth.users where id = me;
end $$;

revoke execute on function public.delete_my_account(), public.report_message(bigint, text), public.report_user(uuid, text),
  public.my_blocks(), public.i_blocked(uuid), public.blocked_me(uuid) from public, anon;
grant execute on function public.delete_my_account(), public.report_message(bigint, text), public.report_user(uuid, text),
  public.my_blocks(), public.i_blocked(uuid), public.blocked_me(uuid) to authenticated;
