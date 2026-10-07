-- =====================================================================
--  DuoTech Beauty — atualização 1.19
--  Serviços longos: duração de até 12 horas (cabelo: mega hair, tranças,
--  progressiva + corte etc.). Antes o limite era 10 horas.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.18.)
-- =====================================================================
set client_min_messages = warning;

alter table servicos drop constraint if exists servicos_duracao_min_check;
alter table servicos add constraint servicos_duracao_min_check check (duracao_min between 5 and 720);

alter table pacote_modelos drop constraint if exists pacote_modelos_duracao_min_check;
alter table pacote_modelos add constraint pacote_modelos_duracao_min_check check (duracao_min is null or duracao_min between 5 and 720);

alter table servicos drop constraint if exists servicos_retorno_ck;
alter table servicos add constraint servicos_retorno_ck check (
  (retorno_horas is null or retorno_horas between 1 and 720)
  and (retorno_min is null or retorno_min between 5 and 720)
  and (retorno_nome is null or length(retorno_nome) <= 60)
  and (cuidados is null or length(cuidados) <= 1000));
