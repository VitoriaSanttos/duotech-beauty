-- =====================================================================
--  DuoTech Beauty — atualização 1.23
--  • Vários serviços para a mesma cliente num agendamento só (ficam um
--    depois do outro e ligados pelo grupo_id).
--  • Encaixe: a profissional pode marcar duas clientes no mesmo horário
--    (ex.: mãe e filha). O link de agendamento continua sem deixar choque.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.22.)
-- =====================================================================
set client_min_messages = warning;

alter table agendamentos add column if not exists encaixe boolean not null default false;
alter table agendamentos add column if not exists grupo_id uuid;
create index if not exists agendamentos_grupo_idx on agendamentos (grupo_id) where grupo_id is not null;

-- a trava de horário não vale para os encaixes marcados pela profissional
alter table agendamentos drop constraint if exists agendamento_sem_conflito;
alter table agendamentos add constraint agendamento_sem_conflito
  exclude using gist (empresa_id with =, tstzrange(inicio, fim) with &&)
  where (status <> all (array['cancelado', 'faltou']) and not encaixe);
