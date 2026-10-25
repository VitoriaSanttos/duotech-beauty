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

-- ---------------------------------------------------------------------
--  Fundadora no Diamante com prazo próprio (lanc_meses_diamante)
--  Ex.: Pro de Fundadora R$ 49,90 (igual ao normal) e Diamante de Fundadora
--  R$ 49,90 só no 1º mês depois do lançamento, depois o preço normal.
--  Vazio = usa os mesmos meses do Pro (lanc_meses). A DuoTech muda tudo em
--  /super → Meu Pix e planos, sem precisar mexer no código.
-- ---------------------------------------------------------------------
alter table plataforma_config add column if not exists lanc_meses_diamante int;

create or replace function _preco_mensal(e empresas) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; p planos; efetivo text := e.plano_id; pagos int := 0; pr planos; v numeric; meses int;
  dsc numeric := greatest(coalesce(e.desconto_mensal, 0), 0);
begin
  select * into cfg from plataforma_config where id = 1;
  -- Diamante antes de lançar: paga como Pro (não cobra o que ainda não existe)
  if e.plano_id = 'diamante' and not coalesce(cfg.pro_liberado, false) then efetivo := 'pro'; end if;
  select * into p from planos where id = efetivo;
  select * into pr from planos where id = e.plano_id;
  meses := case when efetivo = 'diamante' then coalesce(cfg.lanc_meses_diamante, cfg.lanc_meses, 0) else coalesce(cfg.lanc_meses, 0) end;
  if e.lancamento and efetivo in ('pro', 'diamante') then
    select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = 'paga'
      and case when efetivo = 'diamante'
               then plano_id = 'diamante' and criado_em >= coalesce(cfg.diamante_lancado_em, '-infinity'::timestamptz)
               else plano_id is distinct from 'diamante' or criado_em < coalesce(cfg.diamante_lancado_em, 'infinity'::timestamptz) end;
    if meses = 0 or pagos < meses then
      v := case when efetivo = 'diamante' then coalesce(cfg.lanc_preco_diamante, p.preco) else coalesce(cfg.lanc_preco, p.preco) end;
      return jsonb_build_object('valor', greatest(v - dsc, 0), 'desconto', least(dsc, v), 'lancamento', true,
        'restantes', case when meses = 0 then null else meses - pagos end,
        'para_sempre', meses = 0, 'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
        'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
    end if;
  end if;
  return jsonb_build_object('valor', greatest(p.preco - dsc, 0), 'desconto', least(dsc, p.preco), 'lancamento', false, 'restantes', 0,
    'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
    'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
end $$;
revoke execute on function _preco_mensal(empresas) from public, anon, authenticated;

-- Minha assinatura passa a mandar também os meses do Diamante
create or replace function minha_assinatura() returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; cfg plataforma_config; usadas int; ja_pagou boolean;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  ja_pagou := exists (select 1 from faturas where empresa_id = eid and status = 'paga');
  return _preco_mensal(e) || jsonb_build_object(
    'lanc_ativo', cfg.lanc_ativo, 'lanc_preco', cfg.lanc_preco, 'lanc_preco_diamante', cfg.lanc_preco_diamante, 'lanc_meses', cfg.lanc_meses,
    'lanc_meses_diamante', coalesce(cfg.lanc_meses_diamante, cfg.lanc_meses),
    'vagas_restantes', greatest(cfg.lanc_vagas - usadas, 0), 'na_oferta', e.lancamento,
    'diamante_liberado', coalesce(cfg.pro_liberado, false),
    'pode_entrar', cfg.lanc_ativo and not e.lancamento and not ja_pagou and usadas < cfg.lanc_vagas);
end $$;

create or replace function minha_assinatura(p_empresa uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid; e empresas; cfg plataforma_config; usadas int; ja_pagou boolean;
begin
  eid := case when p_empresa is not null and acesso_empresa(p_empresa) then p_empresa else minha_empresa() end;
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  ja_pagou := exists (select 1 from faturas where empresa_id = eid and status = 'paga');
  return _preco_mensal(e) || jsonb_build_object(
    'lanc_ativo', cfg.lanc_ativo, 'lanc_preco', cfg.lanc_preco, 'lanc_preco_diamante', cfg.lanc_preco_diamante, 'lanc_meses', cfg.lanc_meses,
    'lanc_meses_diamante', coalesce(cfg.lanc_meses_diamante, cfg.lanc_meses),
    'vagas_restantes', greatest(cfg.lanc_vagas - usadas, 0), 'na_oferta', e.lancamento,
    'diamante_liberado', coalesce(cfg.pro_liberado, false),
    'pode_entrar', cfg.lanc_ativo and not e.lancamento and not ja_pagou and usadas < cfg.lanc_vagas);
end $$;

-- preços de outubro/2026 (pedido da Vitória): Fundadora paga o Pro normal
-- (R$ 49,90); Diamante de Fundadora R$ 49,90 no 1º mês; Diamante normal R$ 79,90.
update plataforma_config set lanc_preco = 49.90, lanc_meses = 0, lanc_preco_diamante = 49.90, lanc_meses_diamante = 1 where id = 1;
update planos set preco = 79.90, preco_anual = 799.00 where id = 'diamante';

-- ---------------------------------------------------------------------
--  Sinal em valor fixo para o studio todo (ex.: R$ 30 para reservar)
--  sinal_fixo > 0 → todo serviço sem sinal próprio cobra esse valor
--  (nunca mais que o preço do serviço); vazio → usa a % (sinal_percentual).
--  O valor fixo do próprio serviço (servicos.sinal_valor) continua mandando.
-- ---------------------------------------------------------------------
alter table empresas add column if not exists sinal_fixo numeric(10,2);
do $$ begin
  alter table empresas add constraint empresas_sinal_fixo_ck check (sinal_fixo is null or sinal_fixo >= 0);
exception when duplicate_object then null; end $$;

create or replace function _sinal_do_servico(e empresas, s servicos) returns numeric
language sql stable set search_path = public, extensions as $$
  select case
    when _sinal_modo(e) = 'desligado' then 0
    when s.sinal_valor is not null then greatest(0, least(s.sinal_valor, s.preco))
    when coalesce(e.sinal_fixo, 0) > 0 then greatest(0, least(e.sinal_fixo, s.preco))
    else greatest(0, round(s.preco * e.sinal_percentual / 100.0, 2)) end
$$;
