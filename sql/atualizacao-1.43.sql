-- =====================================================================
--  DuoTech Beauty — atualização 1.43
--  Reserva o endereço /demo (demonstração do painel) para nenhum studio usar.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.42.)
-- =====================================================================
alter table empresas drop constraint if exists empresas_slug_paginas_ck;
alter table empresas add constraint empresas_slug_paginas_ck check (slug <> all (array[
  'cabeleireiras','cabeleireiro','cabelo','lash','cilios','sobrancelha','unhas','nail','estetica',
  'privacidade','termos','entrar','app','super','studio','demo']));
