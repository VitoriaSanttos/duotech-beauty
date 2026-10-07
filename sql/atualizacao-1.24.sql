-- =====================================================================
--  DuoTech Beauty — atualização 1.24
--  Páginas de venda por nicho (/cabeleireiras, /lash): esses endereços
--  ficam reservados e nenhum studio pode usar como link.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.23.)
-- =====================================================================
do $$ begin
  alter table empresas add constraint empresas_slug_paginas_ck
    check (slug not in ('cabeleireiras', 'cabeleireiro', 'cabelo', 'lash', 'cilios', 'sobrancelha', 'unhas', 'nail', 'estetica'));
exception when duplicate_object then null; end $$;
