-- QuedApp · avisos push (iPhone) y limpieza de denuncias antiguas

create table public.push_tokens (
  token      text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  platform   text not null default 'ios' check (platform in ('ios')),
  updated_at timestamptz not null default now()
);
create index on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
grant select, insert, update, delete on public.push_tokens to authenticated;
create policy "avisos: ver los míos"    on public.push_tokens for select using (user_id = auth.uid());
create policy "avisos: guardar el mío"  on public.push_tokens for insert with check (user_id = auth.uid());
-- Si el iPhone pasa a otra cuenta, el token cambia de dueño (lo hace la función, no la política)
create policy "avisos: actualizar el mío" on public.push_tokens for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "avisos: borrar el mío"   on public.push_tokens for delete using (user_id = auth.uid());

-- Guardar el token del iPhone: si existía con otra cuenta (cambio de sesión en el mismo móvil), pasa a la actual
create or replace function public.save_push_token(tok text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if tok is null or char_length(tok) not between 32 and 200 then raise exception 'Token no válido'; end if;
  insert into push_tokens (token, user_id, platform, updated_at) values (tok, auth.uid(), 'ios', now())
    on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;
revoke execute on function public.save_push_token(text) from public, anon;
grant execute on function public.save_push_token(text) to authenticated;

-- Las denuncias se conservan como máximo un año
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('quedapp-purge-reports', '17 3 * * *', $c$delete from public.reports where created_at < now() - interval '1 year'$c$);
  end if;
end $$;

-- Registro de avisos ya enviados: hace la función de avisos idempotente (un evento = un aviso)
create table public.push_sent (
  key     text primary key,
  sent_at timestamptz not null default now()
);
alter table public.push_sent enable row level security;  -- sin políticas ni permisos: solo la función de avisos (service role)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('quedapp-purge-push-sent', '27 3 * * *', $c$delete from public.push_sent where sent_at < now() - interval '30 days'$c$);
  end if;
end $$;
