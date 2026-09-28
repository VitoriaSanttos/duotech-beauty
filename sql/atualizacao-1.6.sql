-- =====================================================================
--  DuoTech Beauty — atualização 1.6
--  Oferta de lançamento: Básico por R$ 49,90 nos 3 primeiros meses,
--  com vagas limitadas. Depois volta sozinho para o preço normal.
--  NÃO apaga nada. Pode rodar mais de uma vez.  (Rode antes a 1.5.)
-- =====================================================================
set client_min_messages = warning;

-- regras da oferta (você muda em /super → Meu Pix e planos)
alter table plataforma_config add column if not exists lanc_ativo boolean not null default true;
alter table plataforma_config add column if not exists lanc_preco numeric(10,2) not null default 49.90;
alter table plataforma_config add column if not exists lanc_meses int not null default 3;
alter table plataforma_config add column if not exists lanc_vagas int not null default 10;

-- studio que pegou a vaga · mensalidade paga com o preço de lançamento
alter table empresas add column if not exists lancamento boolean not null default false;
alter table empresas add column if not exists lancamento_em timestamptz;
alter table faturas  add column if not exists lancamento boolean not null default false;

-- a dona do studio não consegue se colocar na oferta sozinha (só pela função com vagas)
create or replace function fn_empresas_protege() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
    new.lancamento := old.lancamento; new.lancamento_em := old.lancamento_em;
  end if;
  if new.whatsapp_auto and not coalesce((select (recursos ->> 'whatsapp_auto')::boolean from planos where id = new.plano_id), false) then
    new.whatsapp_auto := false;
  end if;
  return new;
end $$;

-- =====================================================================
--  PREÇO DO MÊS de um studio (lançamento ou normal)
-- =====================================================================
create or replace function _preco_mensal(e empresas) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; p planos; pagos int := 0;
begin
  select * into cfg from plataforma_config where id = 1;
  select * into p from planos where id = e.plano_id;
  if e.lancamento and e.plano_id = 'basico' then
    select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = 'paga';
    if pagos < cfg.lanc_meses then
      return jsonb_build_object('valor', cfg.lanc_preco, 'lancamento', true, 'restantes', cfg.lanc_meses - pagos,
                                'normal', p.preco);
    end if;
  end if;
  return jsonb_build_object('valor', p.preco, 'lancamento', false, 'restantes', 0, 'normal', p.preco);
end $$;

-- tudo que a tela "Minha assinatura" precisa sobre a oferta
create or replace function minha_assinatura() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; cfg plataforma_config; usadas int; ja_pagou boolean;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  ja_pagou := exists (select 1 from faturas where empresa_id = eid and status = 'paga');
  return _preco_mensal(e) || jsonb_build_object(
    'lanc_ativo', cfg.lanc_ativo, 'lanc_preco', cfg.lanc_preco, 'lanc_meses', cfg.lanc_meses,
    'vagas_restantes', greatest(cfg.lanc_vagas - usadas, 0), 'na_oferta', e.lancamento,
    'pode_entrar', cfg.lanc_ativo and not e.lancamento and not ja_pagou and e.plano_id = 'basico' and usadas < cfg.lanc_vagas);
end $$;

-- a profissional garante a vaga (só enquanto houver vaga e antes do primeiro pagamento)
create or replace function entrar_lancamento() returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; cfg plataforma_config; usadas int;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into cfg from plataforma_config where id = 1 for update;     -- uma de cada vez (vagas)
  select * into e from empresas where id = eid;
  if e.lancamento then return jsonb_build_object('ok', true); end if;
  if not cfg.lanc_ativo then raise exception 'A oferta de lançamento foi encerrada.'; end if;
  if e.plano_id <> 'basico' then raise exception 'A oferta de lançamento é do plano Básico.'; end if;
  if exists (select 1 from faturas where empresa_id = eid and status = 'paga') then
    raise exception 'A oferta de lançamento é para quem ainda não assinou.';
  end if;
  select count(*) into usadas from empresas where lancamento;
  if usadas >= cfg.lanc_vagas then raise exception 'As vagas da oferta de lançamento acabaram.'; end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set lancamento = true, lancamento_em = now() where id = eid;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  "Já paguei": a fatura sai com o preço de lançamento quando vale
-- =====================================================================
create or replace function informar_pagamento(p_ciclo text default 'mensal') returns faturas
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; p planos; f faturas; cfg plataforma_config; pm jsonb; anual boolean;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into p from planos where id = e.plano_id;
  select * into cfg from plataforma_config where id = 1;
  select * into f from faturas where empresa_id = eid and status = 'em_analise' order by criado_em desc limit 1;
  if found then return f; end if;
  anual := p_ciclo = 'anual';
  pm := _preco_mensal(e);
  insert into faturas (empresa_id, plano_id, ciclo, valor, vencimento, forma, status, lancamento)
  values (eid, p.id, case when anual then 'anual' else 'mensal' end,
          case when anual then coalesce(p.preco_anual, p.preco * 12) else (pm ->> 'valor')::numeric end,
          coalesce(e.pago_ate, e.teste_ate, current_date), 'pix', 'em_analise',
          not anual and (pm ->> 'lancamento')::boolean)
  returning * into f;
  perform set_config('duotech.liberar', '1', true);
  update empresas set analise_ate = current_date + cfg.analise_dias where id = eid;
  return f;
end $$;

-- receita mensal no /super já considera quem está no preço de lançamento
create or replace function resumo_plataforma() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  return jsonb_build_object(
    'total',      (select count(*) from empresas),
    'teste',      (select count(*) from empresas where situacao = 'teste'),
    'ativas',     (select count(*) from empresas where situacao = 'ativa'),
    'atrasadas',  (select count(*) from empresas where situacao = 'atrasada'),
    'bloqueadas', (select count(*) from empresas where situacao in ('bloqueada','cancelada')),
    'mrr',        (select coalesce(sum((_preco_mensal(e) ->> 'valor')::numeric), 0) from empresas e where e.situacao = 'ativa'),
    'lancamento', (select count(*) from empresas where lancamento),
    'recebido_mes', (select coalesce(sum(valor),0) from faturas where status = 'paga'
                     and date_trunc('month', pago_em at time zone 'America/Sao_Paulo')
                       = date_trunc('month', now() at time zone 'America/Sao_Paulo'))
  );
end $$;

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _preco_mensal(empresas) from public, anon, authenticated;
revoke execute on function minha_assinatura(), entrar_lancamento() from public, anon;
grant execute on function minha_assinatura(), entrar_lancamento() to authenticated;

-- FIM da atualização 1.6
