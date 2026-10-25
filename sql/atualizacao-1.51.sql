-- =====================================================================
--  DuoTech Beauty — atualização 1.51
--  Desconto fixo na mensalidade de um studio (ex.: parceira com R$ 10 de
--  desconto). A DuoTech define em /super → editar studio. O desconto entra
--  no valor do mês calculado por _preco_mensal (fatura, Pix, Asaas, MRR).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.48.)
-- =====================================================================
set client_min_messages = warning;

alter table empresas add column if not exists desconto_mensal numeric(10,2) not null default 0;
do $$ begin
  alter table empresas add constraint empresas_desconto_mensal_ck check (desconto_mensal >= 0);
exception when duplicate_object then null; end $$;

-- só a DuoTech (super) muda o desconto: a profissional não consegue se dar desconto
create or replace function fn_empresas_protege() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
    new.lancamento := old.lancamento; new.lancamento_em := old.lancamento_em;
    new.agenda_token := old.agenda_token;
    new.areas := old.areas;
    new.desconto_mensal := old.desconto_mensal;
    if old.protocolo is null then new.protocolo := null; end if;
  end if;
  select recursos into r from planos where id = new.plano_id;
  r := coalesce(r, '{}'::jsonb);
  if not coalesce((r ->> 'whatsapp_auto')::boolean, false) then new.whatsapp_auto := false; new.ia_ativo := false; end if;
  if not coalesce((r ->> 'sinal')::boolean, false) then new.sinal_modo := 'desligado'; end if;
  if not coalesce((r ->> 'fidelidade')::boolean, false) then new.pontos_ativo := false; end if;
  if not coalesce((r ->> 'vendas')::boolean, false) then new.presente_ativo := false; new.clube_ativo := false; end if;
  if not coalesce((r ->> 'vitrine')::boolean, false) then new.avaliacoes_no_link := false; end if;
  if not coalesce((r ->> 'aparencia')::boolean, false) then new.tema_link := 'classico'; end if;
  return new;
end $$;

-- preço do mês: o mesmo cálculo de antes (plano, Diamante antes de lançar,
-- oferta de Fundadora) e, no fim, menos o desconto do studio (nunca abaixo de 0).
create or replace function _preco_mensal(e empresas) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; p planos; efetivo text := e.plano_id; pagos int := 0; pr planos; v numeric;
  dsc numeric := greatest(coalesce(e.desconto_mensal, 0), 0);
begin
  select * into cfg from plataforma_config where id = 1;
  -- Diamante antes de lançar: paga como Pro (não cobra o que ainda não existe)
  if e.plano_id = 'diamante' and not coalesce(cfg.pro_liberado, false) then efetivo := 'pro'; end if;
  select * into p from planos where id = efetivo;
  select * into pr from planos where id = e.plano_id;
  if e.lancamento and efetivo in ('pro', 'diamante') then
    select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = 'paga'
      and case when efetivo = 'diamante'
               then plano_id = 'diamante' and criado_em >= coalesce(cfg.diamante_lancado_em, '-infinity'::timestamptz)
               else plano_id is distinct from 'diamante' or criado_em < coalesce(cfg.diamante_lancado_em, 'infinity'::timestamptz) end;
    if coalesce(cfg.lanc_meses, 0) = 0 or pagos < cfg.lanc_meses then
      v := case when efetivo = 'diamante' then coalesce(cfg.lanc_preco_diamante, p.preco) else coalesce(cfg.lanc_preco, p.preco) end;
      return jsonb_build_object('valor', greatest(v - dsc, 0), 'desconto', least(dsc, v), 'lancamento', true,
        'restantes', case when coalesce(cfg.lanc_meses, 0) = 0 then null else cfg.lanc_meses - pagos end,
        'para_sempre', coalesce(cfg.lanc_meses, 0) = 0, 'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
        'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
    end if;
  end if;
  return jsonb_build_object('valor', greatest(p.preco - dsc, 0), 'desconto', least(dsc, p.preco), 'lancamento', false, 'restantes', 0,
    'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
    'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
end $$;
revoke execute on function _preco_mensal(empresas) from public, anon, authenticated;
