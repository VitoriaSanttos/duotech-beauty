-- =====================================================================
--  WhatsApp automático (plano Pro): roda a fila a cada 15 minutos
--  1) Database > Extensions: ligue pg_cron e pg_net
--  2) Troque SEU-PROJETO e SEU_CRON_TOKEN abaixo e clique Run
-- =====================================================================
do $$ begin perform cron.unschedule('beauty-whatsapp'); exception when others then null; end $$;

select cron.schedule('beauty-whatsapp', '*/15 * * * *', $cmd$
  select net.http_post(
    url     := 'https://SEU-PROJETO.supabase.co/functions/v1/whatsapp',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', 'SEU_CRON_TOKEN'),
    body    := '{"acao":"rodar"}'::jsonb,
    timeout_milliseconds := 150000
  );
$cmd$);

-- conferir: deve aparecer "beauty-whatsapp"
select jobname, schedule, active from cron.job;
