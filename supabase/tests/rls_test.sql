-- Pruebas de reglas y RLS. Ejecutar sobre una base con local_auth_stub.sql + migraciones.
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

-- usuarios: A organiza, B y C invitados, D desconocido
insert into auth.users (id, phone) values
 ('00000000-0000-0000-0000-00000000000a','34600000001'),('00000000-0000-0000-0000-00000000000b','34600000002'),
 ('00000000-0000-0000-0000-00000000000c','34600000003'),('00000000-0000-0000-0000-00000000000d','34600000004');
select pg_temp.ok((select count(*) from profiles) = 4, 'perfil creado al registrarse');
grant execute on function pg_temp.expect_fail(text,text), pg_temp.ok(boolean,text), pg_temp.as_user(text) to authenticated;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update profiles set name = 'Ana' where id = auth.uid();
insert into quedapps (id, title, place_name, close_at) values ('11111111-1111-1111-1111-111111111111','Finde','Valencia', app_today() + 5);
select pg_temp.ok((select status from invitations where user_id = auth.uid()) = 'accepted', 'creador invitado y aceptado');
select pg_temp.ok(invite_by_phones('11111111-1111-1111-1111-111111111111', array['34600000002','34600000003','34699999999']) = array['34699999999'], 'invitar por teléfono devuelve no registrados');
insert into date_proposals (quedapp_id, date, time) values ('11111111-1111-1111-1111-111111111111', app_today()+10, '19:30');
select pg_temp.expect_fail($$insert into date_proposals (quedapp_id, date) values ('11111111-1111-1111-1111-111111111111', app_today()-1)$$, 'proponer fecha pasada');
select pg_temp.expect_fail($$update quedapps set final_date = app_today() where id = '11111111-1111-1111-1111-111111111111'$$, 'escribir final_date directamente');
select pg_temp.expect_fail($$update invitations set status='declined' where user_id = auth.uid()$$, 'creador rechaza su propia QuedApp');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update profiles set name = 'Bea' where id = auth.uid();
select pg_temp.ok((select count(*) from quedapps) = 1, 'invitado ve la QuedApp');
select pg_temp.ok((select count(*) from public_profiles) = 3, 've nombres de quienes comparten QuedApp');
select pg_temp.ok((select count(*) from profiles) = 1, 'no ve teléfonos ajenos');
update invitations set status = 'accepted' where user_id = auth.uid();
insert into date_proposals (quedapp_id, date, time) values ('11111111-1111-1111-1111-111111111111', app_today()+10, '19:30');
insert into messages (quedapp_id, body) values ('11111111-1111-1111-1111-111111111111', 'Hola!');
select pg_temp.expect_fail($$insert into invitations (quedapp_id, user_id) values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-00000000000d')$$, 'invitado no puede invitar');
update quedapps set title = 'hack';
select pg_temp.ok((select title from quedapps) = 'Finde', 'invitado no edita la QuedApp');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update invitations set status = 'declined' where user_id = auth.uid();
select pg_temp.ok((select count(*) from messages) = 0, 'quien rechaza no lee el chat');
select pg_temp.expect_fail($$insert into messages (quedapp_id, body) values ('11111111-1111-1111-1111-111111111111','x')$$, 'quien rechaza no escribe');
select pg_temp.expect_fail($$insert into date_proposals (quedapp_id, date) values ('11111111-1111-1111-1111-111111111111', app_today()+3)$$, 'quien rechaza no propone');
update invitations set status = 'accepted' where user_id = auth.uid();
select pg_temp.ok((select count(*) from messages) = 1, 'al volver a aceptar recupera el chat');
insert into date_proposals (quedapp_id, date) values ('11111111-1111-1111-1111-111111111111', app_today()+12);

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok((select count(*) from quedapps) = 0 and (select count(*) from messages) = 0 and (select count(*) from public_profiles) = 1, 'desconocido no ve nada ajeno');

-- enlace de invitación
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into invite_links (token, quedapp_id) values ('tok123', '11111111-1111-1111-1111-111111111111');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok(join_by_token('tok123') = '11111111-1111-1111-1111-111111111111', 'unirse por enlace');
select pg_temp.ok((select status from invitations where user_id = auth.uid()) = 'pending', 'queda pendiente de responder');

-- cierre automático (como servicio)
reset role;
alter table quedapps disable trigger quedapp_guard;
update quedapps set close_at = app_today() - 1;
alter table quedapps enable trigger quedapp_guard;
select pg_temp.ok(close_due_quedapps() = 1, 'cierra 1 QuedApp');
select pg_temp.ok((select final_date = app_today()+10 and final_time = '19:30' and final_source='votes' and status='closed' from quedapps), 'adjudica la más votada');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect_fail($$update invitations set status='accepted' where user_id = auth.uid()$$, 'no aceptar tras el cierre');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select fix_date('11111111-1111-1111-1111-111111111111', app_today()+12, null);
select pg_temp.ok((select final_source from quedapps) = 'manual', 'creador fija fecha');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_fail($$select fix_date('11111111-1111-1111-1111-111111111111', app_today()+12, null)$$, 'invitado no fija fecha');
select pg_temp.ok((select count(*) from my_contacts()) >= 1, 'my_contacts devuelve conocidos');

-- evento pasado: chat cerrado
reset role;
alter table quedapps disable trigger quedapp_guard;
update quedapps set final_date = app_today() - 1;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from messages) = 1, 'chat legible el día después');
select pg_temp.expect_fail($$insert into messages (quedapp_id, body) values ('11111111-1111-1111-1111-111111111111','tarde')$$, 'no se escribe tras el evento');
reset role;
update quedapps set final_date = app_today() - 3;
set role authenticated;
select pg_temp.ok((select count(*) from messages) = 0, 'chat oculto tras el periodo de gracia');
reset role;
select close_due_quedapps();
select pg_temp.ok((select status from quedapps) = 'done', 'marcada como celebrada');
\echo TODAS LAS PRUEBAS OK
