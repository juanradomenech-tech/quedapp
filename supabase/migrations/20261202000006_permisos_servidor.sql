-- La función de avisos usa el rol de servidor (service_role). Como el proyecto no concede permisos automáticos
-- a las tablas nuevas, se dan aquí de forma explícita y mínima.
grant usage on schema public to service_role;
grant select on public.profiles, public.quedapps, public.invitations, public.date_proposals, public.messages, public.blocks to service_role;
grant select, delete on public.push_tokens to service_role;
grant select, insert, delete on public.push_sent to service_role;
