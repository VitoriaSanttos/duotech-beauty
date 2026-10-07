-- =====================================================================
--  DuoTech Beauty — atualização 1.17
--  Painel Cabelo: retorno pós-química (ex.: lavagem 72 horas depois da
--  progressiva), cuidados para mandar à cliente e ficha técnica (fórmula).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.16.)
-- =====================================================================
set client_min_messages = warning;

-- serviço que pede retorno: quantas horas depois, nome e duração do retorno e os cuidados
alter table servicos add column if not exists retorno_horas int;
alter table servicos add column if not exists retorno_nome text;
alter table servicos add column if not exists retorno_min int;
alter table servicos add column if not exists cuidados text;
do $$ begin
  alter table servicos add constraint servicos_retorno_ck check (
    (retorno_horas is null or retorno_horas between 1 and 720)
    and (retorno_min is null or retorno_min between 5 and 600)
    and (retorno_nome is null or length(retorno_nome) <= 60)
    and (cuidados is null or length(cuidados) <= 1000));
exception when duplicate_object then null; end $$;

-- o retorno marcado aponta para o atendimento de origem; fórmula do atendimento
alter table agendamentos add column if not exists retorno_de uuid references agendamentos(id) on delete set null;
alter table agendamentos add column if not exists retorno_dispensado boolean not null default false;
alter table agendamentos add column if not exists ficha_tecnica text;
do $$ begin
  alter table agendamentos add constraint agendamentos_ficha_ck check (ficha_tecnica is null or length(ficha_tecnica) <= 1000);
exception when duplicate_object then null; end $$;
create index if not exists agendamentos_retorno_idx on agendamentos (retorno_de) where retorno_de is not null;

-- recurso novo "cabelo" nos planos Pro e Diamante
update planos set recursos = recursos || '{"cabelo": true}'::jsonb
 where id in ('pro', 'diamante') and not coalesce((recursos ->> 'cabelo')::boolean, false);
