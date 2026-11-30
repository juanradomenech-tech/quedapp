-- QuedApp · esquema base, seguridad (RLS) y lógica en servidor
-- Las reglas reflejan packages/core/src/index.ts.

-- ───────────────────────── utilidades ─────────────────────────
create or replace function public.app_today() returns date
language sql stable as $$ select (now() at time zone 'Europe/Madrid')::date $$;

-- ───────────────────────── tablas ─────────────────────────
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  name         text not null default '' check (char_length(name) <= 40),
  phone        text unique,                      -- E.164 sin '+', p. ej. 34600111222
  avatar_color text,
  created_at   timestamptz not null default now()
);

create table public.quedapps (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 60),
  place_name   text check (char_length(place_name) <= 200),
  place_lat    double precision,
  place_lng    double precision,
  place_id     text,
  close_at     date not null,
  final_date   date,
  final_time   time,
  final_source text check (final_source in ('votes','manual')),
  status       text not null default 'open' check (status in ('open','closed','done','cancelled')),
  created_at   timestamptz not null default now()
);
create index on public.quedapps (creator_id);
create index on public.quedapps (status, close_at);

create table public.invitations (
  quedapp_id   uuid not null references public.quedapps(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','accepted','declined')),
  invited_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (quedapp_id, user_id)
);
create index on public.invitations (user_id);

create table public.date_proposals (
  id         uuid primary key default gen_random_uuid(),
  quedapp_id uuid not null references public.quedapps(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  date       date not null,
  time       time,
  created_at timestamptz not null default now(),
  unique nulls not distinct (quedapp_id, user_id, date, time)
);
create index on public.date_proposals (quedapp_id);

create table public.messages (
  id         bigint generated always as identity primary key,
  quedapp_id uuid not null references public.quedapps(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.messages (quedapp_id, created_at);

create table public.invite_links (
  token      text primary key default replace(gen_random_uuid()::text, '-', ''),
  quedapp_id uuid not null references public.quedapps(id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ───────────────────────── helpers de permisos (security definer evita recursión RLS) ─────────────────────────
create or replace function public.is_member(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from invitations where quedapp_id = q and user_id = auth.uid())
$$;

create or replace function public.is_active_member(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from invitations where quedapp_id = q and user_id = auth.uid() and status <> 'declined')
$$;

create or replace function public.is_creator(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from quedapps where id = q and creator_id = auth.uid())
$$;

create or replace function public.is_open(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from quedapps where id = q and status = 'open' and close_at >= app_today())
$$;

-- El evento ya pasó (fecha adjudicada anterior a hoy)
create or replace function public.is_past(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from quedapps where id = q and final_date < app_today())
$$;

-- Chat legible hasta 1 día después del evento (RULES.chatGraceDays)
create or replace function public.chat_visible(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from quedapps where id = q and (final_date is null or final_date + 1 >= app_today()))
$$;

create or replace function public.shares_quedapp(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from invitations a join invitations b using (quedapp_id)
    where a.user_id = auth.uid() and b.user_id = other)
$$;

-- ───────────────────────── triggers ─────────────────────────
-- Perfil automático al registrarse con el móvil
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, phone) values (new.id, nullif(new.phone, '')) on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- El creador queda invitado y aceptado
create or replace function public.add_creator_invitation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into invitations (quedapp_id, user_id, status, responded_at) values (new.id, new.creator_id, 'accepted', now());
  return new;
end $$;
create trigger quedapp_add_creator after insert on public.quedapps
  for each row execute function public.add_creator_invitation();

-- Reglas de edición de la QuedApp por el creador
create or replace function public.guard_quedapp_update() returns trigger
language plpgsql as $$
begin
  if new.creator_id <> old.creator_id or new.id <> old.id then raise exception 'No se puede cambiar el creador'; end if;
  if old.final_date < app_today() then raise exception 'La QuedApp ya se celebró'; end if;
  if new.close_at <> old.close_at and new.close_at < app_today() then raise exception 'El cierre no puede ser pasado'; end if;
  -- Si el creador amplía el cierre de una QuedApp cerrada, se reabre
  if old.status = 'closed' and new.close_at >= app_today() and new.close_at <> old.close_at then
    new.status := 'open';
    if old.final_source = 'votes' then new.final_date := null; new.final_time := null; new.final_source := null; end if;
  end if;
  return new;
end $$;
create trigger quedapp_guard before update on public.quedapps
  for each row execute function public.guard_quedapp_update();

-- Reglas de respuesta a invitaciones
create or replace function public.guard_invitation_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.quedapp_id <> old.quedapp_id or new.user_id <> old.user_id then raise exception 'Cambio no permitido'; end if;
  if new.status = old.status then return new; end if;
  if exists (select 1 from quedapps where id = new.quedapp_id and creator_id = new.user_id) then
    raise exception 'El organizador no puede rechazar su propia QuedApp';
  end if;
  if new.status = 'accepted' and not is_open(new.quedapp_id) then
    raise exception 'La inscripción está cerrada';
  end if;
  if new.status = 'pending' then raise exception 'Respuesta no válida'; end if;
  new.responded_at := now();
  return new;
end $$;
create trigger invitation_guard before update on public.invitations
  for each row execute function public.guard_invitation_update();

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles       enable row level security;
alter table public.quedapps       enable row level security;
alter table public.invitations    enable row level security;
alter table public.date_proposals enable row level security;
alter table public.messages       enable row level security;
alter table public.invite_links   enable row level security;

-- ───────────────────────── permisos de la API (explícitos: no dependen de la opción
--   "Grant API access to new tables automatically" del proyecto) ─────────────────────────
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.quedapps to authenticated;
grant select, insert, delete on public.invitations to authenticated;
grant select, insert, delete on public.date_proposals to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert on public.invite_links to authenticated;

-- profiles: cada uno ve el suyo (con teléfono); el resto, vía la vista public_profiles (sin teléfono)
create policy "perfil propio: leer"      on public.profiles for select using (id = auth.uid());
create policy "perfil propio: actualizar" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (name, avatar_color) on public.profiles to authenticated;

create policy "quedapps: ver si invitado"   on public.quedapps for select using (is_member(id) or creator_id = auth.uid());
create policy "quedapps: crear"             on public.quedapps for insert with check (creator_id = auth.uid() and close_at >= app_today());
create policy "quedapps: editar creador"    on public.quedapps for update using (creator_id = auth.uid()) with check (creator_id = auth.uid());
create policy "quedapps: borrar creador"    on public.quedapps for delete using (creator_id = auth.uid());
revoke update on public.quedapps from anon, authenticated;
grant update (title, place_name, place_lat, place_lng, place_id, close_at, status) on public.quedapps to authenticated;

create policy "invitaciones: ver"            on public.invitations for select using (is_member(quedapp_id));
create policy "invitaciones: invita creador" on public.invitations for insert with check (is_creator(quedapp_id) and is_open(quedapp_id) and status = 'pending');
create policy "invitaciones: responder"      on public.invitations for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "invitaciones: quitar creador" on public.invitations for delete using (is_creator(quedapp_id) and user_id <> auth.uid());
revoke update on public.invitations from anon, authenticated;
grant update (status) on public.invitations to authenticated;

create policy "propuestas: ver"    on public.date_proposals for select using (is_member(quedapp_id));
create policy "propuestas: crear"  on public.date_proposals for insert with check (
  user_id = auth.uid() and is_active_member(quedapp_id) and is_open(quedapp_id) and date >= app_today());
create policy "propuestas: quitar" on public.date_proposals for delete using (user_id = auth.uid() and is_open(quedapp_id));

create policy "chat: leer"     on public.messages for select using (is_active_member(quedapp_id) and chat_visible(quedapp_id));
create policy "chat: escribir" on public.messages for insert with check (
  user_id = auth.uid() and is_active_member(quedapp_id) and not is_past(quedapp_id) and chat_visible(quedapp_id));

create policy "enlaces: ver creador"   on public.invite_links for select using (is_creator(quedapp_id));
create policy "enlaces: crear creador" on public.invite_links for insert with check (is_creator(quedapp_id) and created_by = auth.uid());

-- Nombres visibles solo entre personas que comparten alguna QuedApp; el teléfono nunca se expone
create view public.public_profiles with (security_barrier) as
  select id, name, avatar_color from public.profiles where shares_quedapp(id);
grant select on public.public_profiles to authenticated;

-- ───────────────────────── funciones RPC ─────────────────────────
-- Fija manualmente la fecha (solo el creador)
create or replace function public.fix_date(q uuid, d date, t time default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_creator(q) then raise exception 'Solo el organizador puede fijar la fecha'; end if;
  if is_past(q) then raise exception 'La QuedApp ya se celebró'; end if;
  update quedapps set final_date = d, final_time = t, final_source = 'manual' where id = q;
end $$;

-- Vuelve a decidir por votos
create or replace function public.unfix_date(q uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_creator(q) then raise exception 'Solo el organizador'; end if;
  update quedapps set final_date = null, final_time = null, final_source = null where id = q and final_source = 'manual';
  perform close_due_quedapps();
end $$;

-- Invitar por teléfono (solo creador). Devuelve los teléfonos que aún no usan QuedApp.
create or replace function public.invite_by_phones(q uuid, phones text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare missing text[] := '{}'; p text; uid uuid;
begin
  if not is_creator(q) then raise exception 'Solo el organizador puede invitar'; end if;
  if not is_open(q) then raise exception 'La inscripción está cerrada'; end if;
  foreach p in array phones loop
    select id into uid from profiles where phone = p;
    if uid is null then missing := missing || p;
    else insert into invitations (quedapp_id, user_id) values (q, uid) on conflict do nothing; end if;
  end loop;
  return missing;
end $$;

-- Invitar a personas conocidas por id (solo si comparten alguna QuedApp con el creador)
create or replace function public.invite_users(q uuid, user_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_creator(q) then raise exception 'Solo el organizador puede invitar'; end if;
  if not is_open(q) then raise exception 'La inscripción está cerrada'; end if;
  insert into invitations (quedapp_id, user_id)
    select q, u from unnest(user_ids) u where shares_quedapp(u) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Personas con las que ya he compartido QuedApps (para la pantalla Añadir participantes)
create or replace function public.my_contacts() returns table (id uuid, name text, avatar_color text)
language sql stable security definer set search_path = public as $$
  select distinct p.id, p.name, p.avatar_color
  from invitations a join invitations b using (quedapp_id) join profiles p on p.id = b.user_id
  where a.user_id = auth.uid() and b.user_id <> auth.uid() and p.name <> ''
  order by p.name
$$;

-- Unirse con un enlace de invitación
create or replace function public.join_by_token(tok text) returns uuid
language plpgsql security definer set search_path = public as $$
declare q uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select quedapp_id into q from invite_links where token = tok;
  if q is null then raise exception 'Enlace no válido'; end if;
  if not is_member(q) then
    if not is_open(q) then raise exception 'La inscripción de esta QuedApp está cerrada'; end if;
    insert into invitations (quedapp_id, user_id) values (q, auth.uid());
  end if;
  return q;
end $$;

-- Cierre automático: adjudica la propuesta con más Matches y marca las celebradas
create or replace function public.close_due_quedapps() returns int
language plpgsql security definer set search_path = public as $$
declare r record; best record; n int := 0;
begin
  for r in select * from quedapps where status = 'open' and close_at < app_today() for update loop
    if r.final_source is distinct from 'manual' then
      select p.date, p.time, count(distinct p.user_id) c into best
      from date_proposals p join invitations i on i.quedapp_id = p.quedapp_id and i.user_id = p.user_id and i.status <> 'declined'
      where p.quedapp_id = r.id
      group by p.date, p.time
      order by c desc, p.date asc, p.time asc nulls first
      limit 1;
      update quedapps set status = 'closed',
        final_date = best.date, final_time = best.time, final_source = case when best.date is null then null else 'votes' end
      where id = r.id;
    else
      update quedapps set status = 'closed' where id = r.id;
    end if;
    n := n + 1;
  end loop;
  update quedapps set status = 'done' where status in ('open','closed') and final_date < app_today();
  return n;
end $$;

revoke execute on function public.close_due_quedapps() from public, anon, authenticated;
grant execute on function public.fix_date(uuid, date, time), public.unfix_date(uuid), public.invite_by_phones(uuid, text[]),
  public.invite_users(uuid, uuid[]), public.my_contacts(), public.join_by_token(text) to authenticated;

-- ───────────────────────── tiempo real ─────────────────────────
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.date_proposals, public.invitations, public.quedapps;
  end if;
end $$;
