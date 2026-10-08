-- =====================================================================
--  DuoTech Beauty · 1.28 · Estoque por embalagem
--  O produto pode ter o tamanho da embalagem (ex.: pote de 1000 g).
--  saldo, mínimo e a baixa por serviço continuam na medida (g, ml, un).
--  Com embalagem, custo e preço de venda passam a ser da embalagem.
--  Pode rodar mais de uma vez.
-- =====================================================================
alter table produtos add column if not exists embalagem      numeric(10,2);
alter table produtos add column if not exists embalagem_nome text;
alter table produtos drop constraint if exists produtos_embalagem_check;
alter table produtos add constraint produtos_embalagem_check
  check ((embalagem is null or embalagem > 0) and (embalagem_nome is null or length(embalagem_nome) <= 20));
