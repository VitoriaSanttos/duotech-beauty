-- =====================================================================
--  DuoTech Beauty — atualização 1.35
--  "Indique e ganhe" vira liga/desliga no /super (começa DESLIGADO).
--  Desligado: some do painel e o mês grátis não é dado.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.34.)
-- =====================================================================
set client_min_messages = warning;

alter table plataforma_config add column if not exists indicacao_ativa boolean not null default false;

-- mês grátis de quem indicou só com a indicação ligada
do $$ declare d text;
begin
  d := pg_get_functiondef('_confirmar_fatura(uuid)'::regprocedure);
  if position('indicacao_ativa' in d) = 0 then
    d := replace(d, $r$select * into ind from indicacoes where indicada_id = e.id and status = 'aguardando' for update;$r$,
      $r$select * into ind from indicacoes where indicada_id = e.id and status = 'aguardando'
    and coalesce((select indicacao_ativa from plataforma_config where id = 1), false) for update;$r$);
    execute d;
  end if;
end $$;
