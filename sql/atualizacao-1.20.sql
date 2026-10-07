-- =====================================================================
--  DuoTech Beauty — atualização 1.20
--  Ficha técnica organizada em cada atendimento: técnica, produtos com
--  quantidade, fórmula, tempo de pausa e observações (só anotação: não
--  mexe no estoque). Aparece no Histórico da ficha da cliente.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.19.)
-- =====================================================================
set client_min_messages = warning;

-- { "tecnicas": ["Mechas"], "produtos": [{"nome": "Pó descolorante", "qtd": "30", "un": "g"}],
--   "formula": "...", "pausa": "40 min", "obs": "..." }
alter table agendamentos add column if not exists ficha jsonb;
do $$ begin
  alter table agendamentos add constraint agendamentos_ficha_json_ck
    check (ficha is null or (jsonb_typeof(ficha) = 'object' and length(ficha::text) <= 6000));
exception when duplicate_object then null; end $$;
-- o resumo em texto (ficha_tecnica) passa a caber a ficha inteira
do $$ begin
  alter table agendamentos drop constraint if exists agendamentos_ficha_ck;
  alter table agendamentos add constraint agendamentos_ficha_ck check (ficha_tecnica is null or length(ficha_tecnica) <= 3000);
end $$;

-- histórico da ficha da cliente traz a ficha técnica de cada atendimento
do $$
declare d text;
begin
  d := pg_get_functiondef('cliente_ficha(uuid)'::regprocedure);
  if position('''ficha'', ficha' in d) = 0 then
    d := replace(d, '''pago'', pago) x', '''pago'', pago, ''servico_id'', servico_id, ''ficha'', ficha, ''ficha_tecnica'', ficha_tecnica) x');
    if position('''ficha'', ficha' in d) = 0 then raise exception 'cliente_ficha: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;
