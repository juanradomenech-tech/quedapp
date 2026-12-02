-- Pruebas de tokens de avisos. Se ejecuta después de moderacion_test.sql.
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

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select save_push_token(repeat('a', 64));
select pg_temp.ok((select count(*) from push_tokens) = 1, 'avisos: B guarda su token');
select pg_temp.expect_fail($$select save_push_token('corto')$$, 'avisos: token no válido');
select pg_temp.expect_fail($$insert into push_tokens (token, user_id) values (repeat('c',64), '00000000-0000-0000-0000-00000000000c')$$, 'avisos: no guardar tokens de otro');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from push_tokens) = 0, 'avisos: C no ve tokens ajenos');
select save_push_token(repeat('a', 64));  -- mismo iPhone, otra cuenta
select pg_temp.ok((select count(*) from push_tokens) = 1, 'avisos: el token pasa a la cuenta actual');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from push_tokens) = 0, 'avisos: B ya no recibe en ese iPhone');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select delete_my_account();
reset role;
select pg_temp.ok(not exists (select 1 from push_tokens), 'avisos: al borrar la cuenta se borra el token');
\o
\echo TODAS LAS PRUEBAS DE AVISOS OK
-- El rol de servidor (función de avisos) puede leer lo que necesita y registrar envíos
set role service_role;
\o /dev/null
select count(*) from messages; select count(*) from invitations; select count(*) from blocks; select count(*) from profiles;
insert into push_sent (key) values ('prueba');
delete from push_sent where key = 'prueba';
reset role;
\o
\echo PERMISOS DEL SERVIDOR OK
