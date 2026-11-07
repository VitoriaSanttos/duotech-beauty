-- =====================================================================
--  DuoTech Beauty 1.55 · Valores de manutenção no serviço (lash)
--  Cada serviço de cílios pode ter uma lista de valores de manutenção
--  (ex.: "Até 15 dias" R$ 75, "Após 15 dias" R$ 90). Eles aparecem
--  embaixo do preço, na lista do painel e no link de agendamento — como
--  na tabela de valores impressa. É só informativo: não cria horário.
--  NÃO apaga dados. Pode rodar mais de uma vez. (Rode as anteriores antes.)
-- =====================================================================
set client_min_messages = warning;

-- manutencao: lista de objetos { "rotulo": texto, "preco": numero }.
-- Vazio/null = o serviço não mostra manutenção.
alter table servicos add column if not exists manutencao jsonb;

-- Guarda-corpo: só aceita uma LISTA (array) com no máximo 4 itens.
alter table servicos drop constraint if exists servicos_manutencao_ck;
alter table servicos add constraint servicos_manutencao_ck check (
  manutencao is null or (jsonb_typeof(manutencao) = 'array' and jsonb_array_length(manutencao) <= 4));

-- link de agendamento: cada serviço passa a levar os valores de manutenção.
-- Inserimos logo depois de 'foto_url' no objeto de cada serviço, do mesmo
-- jeito que a 1.53 inseriu as orientações (mexe só se ainda não existir).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.link_studio(text)'::regprocedure);
  if position('''manutencao''' in d) = 0 then
    d := replace(d, '''foto_url'', s.foto_url,', '''foto_url'', s.foto_url, ''manutencao'', s.manutencao,');
    if position('''manutencao''' in d) = 0 then raise exception 'link_studio: ponto de inserção não encontrado'; end if;
    execute d;
  end if;
end $$;
