-- =====================================================================
--  DuoTech Beauty · 1.29 · Estoque: marca, variação (tom/cor) e código
--  Cada variação (ex.: Coloração Igora 7.0) é um produto com a própria
--  quantidade; o painel agrupa pelo nome + marca. Pode rodar mais de uma vez.
-- =====================================================================
alter table produtos add column if not exists marca    text;
alter table produtos add column if not exists variacao text;
alter table produtos add column if not exists codigo   text;
alter table produtos drop constraint if exists produtos_detalhes_check;
alter table produtos add constraint produtos_detalhes_check
  check (coalesce(length(marca), 0) <= 60 and coalesce(length(variacao), 0) <= 60 and coalesce(length(codigo), 0) <= 40);
