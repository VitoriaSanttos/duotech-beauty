-- =====================================================================
--  DuoTech Beauty — atualização 1.18
--  Preço de Fundadora contado separado em cada plano:
--  • Pro: preço de fundadora nos N primeiros meses pagos do Pro;
--  • Diamante: preço de fundadora nos N primeiros meses pagos DEPOIS que
--    o Diamante lançar (não "gasta" os meses já pagos no Pro).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.17.)
-- =====================================================================
set client_min_messages = warning;

-- dia em que o Diamante foi liberado (marcado sozinho ao ligar "Diamante liberado")
alter table plataforma_config add column if not exists diamante_lancado_em timestamptz;

create or replace function fn_config_diamante() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.pro_liberado, false) and not coalesce(old.pro_liberado, false) and new.diamante_lancado_em is null then
    new.diamante_lancado_em := now();
  end if;
  return new;
end $$;
revoke execute on function fn_config_diamante() from public, anon, authenticated;
do $$ begin
  create trigger trg_config_diamante before update on plataforma_config for each row execute function fn_config_diamante();
exception when duplicate_object then null; end $$;

-- conta os meses de fundadora de cada plano separadamente
do $$
declare d text;
begin
  d := pg_get_functiondef('_preco_mensal(empresas)'::regprocedure);
  if position('diamante_lancado_em' in d) = 0 then
    d := replace(d, 'select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = ''paga'';',
      'select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = ''paga''
      and case when efetivo = ''diamante''
               then plano_id = ''diamante'' and criado_em >= coalesce(cfg.diamante_lancado_em, ''-infinity''::timestamptz)
               else plano_id is distinct from ''diamante'' or criado_em < coalesce(cfg.diamante_lancado_em, ''infinity''::timestamptz) end;');
    if position('diamante_lancado_em' in d) = 0 then raise exception '_preco_mensal: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;
