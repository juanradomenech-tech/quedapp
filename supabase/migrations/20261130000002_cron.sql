-- Programación del cierre automático cada 15 minutos (pg_cron, incluido en Supabase).
-- Si tu proyecto no tiene pg_cron activo: Dashboard → Database → Extensions → pg_cron.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('quedapp-close-due', '*/15 * * * *', $$select public.close_due_quedapps()$$);
