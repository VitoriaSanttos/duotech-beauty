-- =====================================================================
--  DuoTech Beauty — atualização 1.41
--  Reserva os endereços das páginas do site (privacidade, termos, entrar,
--  app, super, studio) para nenhum studio usar esses nomes no link.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.40.)
-- =====================================================================
alter table empresas drop constraint if exists empresas_slug_paginas_ck;
alter table empresas add constraint empresas_slug_paginas_ck check (slug <> all (array[
  'cabeleireiras','cabeleireiro','cabelo','lash','cilios','sobrancelha','unhas','nail','estetica',
  'privacidade','termos','entrar','app','super','studio']));
