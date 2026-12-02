-- Pruebas de bloqueo, denuncias, filtro y borrado de cuenta. Se ejecuta después de rls_test.sql.
\set ON_ERROR_STOP on
\pset tuples_only on
\o /dev/null
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'OK (rechazado): % → %', label, sqlerrm; return; end;
  raise exception 'FALLO: se esperaba error en %', label;
end $$;
create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin if not cond then raise exception 'FALLO: %', label; end if; raise notice 'OK: %', label; end $$;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function pg_temp.expect_fail(text,text), pg_temp.ok(boolean,text), pg_temp.as_user(text) to authenticated, anon;

insert into auth.users (id, phone) values ('00000000-0000-0000-0000-00000000000e','34600000005');  -- E: no comparte nada
set role authenticated;
-- A crea una QuedApp nueva con B y C
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into quedapps (id, title, close_at) values ('22222222-2222-2222-2222-222222222222','Cena', app_today() + 5);
select invite_by_phones('22222222-2222-2222-2222-222222222222', array['34600000002','34600000003']);
insert into messages (quedapp_id, body) values ('22222222-2222-2222-2222-222222222222', 'Hola a todos');

-- Filtro: insultos graves fuera, conversación normal dentro
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update invitations set status = 'accepted' where quedapp_id = '22222222-2222-2222-2222-222222222222' and user_id = auth.uid();
select pg_temp.expect_fail($$insert into messages (quedapp_id, body) values ('22222222-2222-2222-2222-222222222222','eres un maricón')$$, 'filtro: insulto homófobo');
select pg_temp.expect_fail($$insert into messages (quedapp_id, body) values ('22222222-2222-2222-2222-222222222222','SUDACA')$$, 'filtro: insulto racista en mayúsculas');
insert into messages (quedapp_id, body) values ('22222222-2222-2222-2222-222222222222', 'Déjate de mariconadas y trae panchitos, que te voy a matar si llegas tarde');
select pg_temp.ok((select count(*) from messages where quedapp_id = '22222222-2222-2222-2222-222222222222') = 2, 'filtro: no bloquea conversación normal');

-- Denuncias
select pg_temp.ok((select count(*) from messages m where m.user_id = '00000000-0000-0000-0000-00000000000a') = 1, 'B ve el mensaje de A');
select report_message((select id from messages where user_id = '00000000-0000-0000-0000-00000000000a' and quedapp_id = '22222222-2222-2222-2222-222222222222'), 'Me molesta');
select pg_temp.expect_fail($$select report_message((select id from messages where user_id = auth.uid() limit 1), 'yo')$$, 'no denunciar mis propios mensajes');
select pg_temp.expect_fail($$select * from reports$$, 'los usuarios no leen las denuncias');
select report_user('00000000-0000-0000-0000-00000000000a', 'Spam');
select pg_temp.expect_fail($$select report_user('00000000-0000-0000-0000-00000000000e', 'x')$$, 'no denunciar a desconocidos');

-- E (desconocido) no puede denunciar mensajes que no ve
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_fail($$select report_message(1, 'x')$$, 'desconocido no denuncia mensajes ajenos');

-- Bloqueo: B bloquea a A
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into blocks (blocked_id) values ('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) from messages m where m.user_id = '00000000-0000-0000-0000-00000000000a') = 0, 'bloqueo: B deja de ver los mensajes de A');
select pg_temp.ok((select count(*) from my_blocks()) = 1, 'bloqueo: aparece en mis bloqueados');
select pg_temp.ok(not exists (select 1 from my_contacts() where id = '00000000-0000-0000-0000-00000000000a'), 'bloqueo: A sale de mi gente');
select pg_temp.expect_fail($$insert into blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a')$$, 'no bloquear en nombre de otro');

-- C no ve los bloqueos de B
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from blocks) = 0, 'los bloqueos son privados');

-- A no puede volver a invitar a B
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into quedapps (id, title, close_at) values ('33333333-3333-3333-3333-333333333333','Otra', app_today() + 5);
select invite_by_phones('33333333-3333-3333-3333-333333333333', array['34600000002','34600000003']);
select invite_users('33333333-3333-3333-3333-333333333333', array['00000000-0000-0000-0000-00000000000b'::uuid]);
select pg_temp.ok(not exists (select 1 from invitations where quedapp_id = '33333333-3333-3333-3333-333333333333' and user_id = '00000000-0000-0000-0000-00000000000b'), 'bloqueo: A no puede invitar a B');
select pg_temp.ok(exists (select 1 from invitations where quedapp_id = '33333333-3333-3333-3333-333333333333' and user_id = '00000000-0000-0000-0000-00000000000c'), 'A sí invita a C');

-- B desbloquea
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
delete from blocks where blocked_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok((select count(*) from messages m where m.user_id = '00000000-0000-0000-0000-00000000000a') = 1, 'desbloqueo: vuelve a ver a A');

-- Borrar cuenta: A se va y con ella sus QuedApps; las denuncias quedan sin vincular
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select delete_my_account();
reset role;
select pg_temp.ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'baja: usuario borrado');
select pg_temp.ok(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000a'), 'baja: perfil borrado');
select pg_temp.ok(not exists (select 1 from quedapps where creator_id = '00000000-0000-0000-0000-00000000000a'), 'baja: sus QuedApps borradas');
select pg_temp.ok(not exists (select 1 from messages where user_id = '00000000-0000-0000-0000-00000000000a'), 'baja: sus mensajes borrados');
select pg_temp.ok((select count(*) from reports) = 2 and not exists (select 1 from reports where reported_id is not null and reported_id = '00000000-0000-0000-0000-00000000000a'), 'baja: denuncias conservadas sin la persona');
select pg_temp.ok(exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000b'), 'baja: los demás siguen');
set role anon;
select pg_temp.expect_fail($$select delete_my_account()$$, 'anónimo no puede llamar a borrar cuenta');
reset role;
\o
\echo TODAS LAS PRUEBAS DE MODERACIÓN OK
