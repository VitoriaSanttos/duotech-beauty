-- =====================================================================
--  DuoTech Beauty — atualização 1.34
--  Promoção em destaque no link: um serviço pode virar promoção (nome da
--  campanha, "de R$ X", até quando) e aparece no topo do link.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.33.)
-- =====================================================================
set client_min_messages = warning;

alter table servicos add column if not exists promo_ate date;            -- vazio = não é promoção
alter table servicos add column if not exists promo_titulo text;         -- ex.: Outubro Rosa
alter table servicos add column if not exists promo_preco_de numeric(10,2);  -- preço "de" (riscado), opcional
do $$ begin
  alter table servicos add constraint servicos_promo_ck check (
    (promo_titulo is null or length(promo_titulo) <= 40) and (promo_preco_de is null or promo_preco_de >= 0));
exception when duplicate_object then null; end $$;

-- o link manda a promoção que ainda vale (até o fim do dia escolhido)
do $$ declare d text;
begin
  d := pg_get_functiondef('link_studio'::regproc);
  if position('''promo''' in d) = 0 then
    d := replace(d, $r$'sinal', _sinal_do_servico(e, s)) order by s.ordem, s.nome)$r$,
      $r$'sinal', _sinal_do_servico(e, s),
        'promo', case when s.promo_ate >= (now() at time zone coalesce(e.fuso, 'America/Sao_Paulo'))::date
          then jsonb_build_object('titulo', s.promo_titulo, 'ate', s.promo_ate, 'de', s.promo_preco_de) end) order by s.ordem, s.nome)$r$);
    execute d;
  end if;
end $$;
