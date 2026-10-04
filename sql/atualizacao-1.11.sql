-- =====================================================================
--  DuoTech Beauty — atualização 1.11
--  3 planos (Essencial · Pro · Diamante), oferta Fundadora (Pro com
--  preço fixo para sempre) e "Indique e ganhe 1 mês grátis".
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.10.)
-- =====================================================================
set client_min_messages = warning;

-- ---------------------------------------------------------------------
--  1. PLANOS
--  Os ids continuam 'basico' e 'pro' (os studios já apontam para eles);
--  só mudam nome, preço e o que cada um libera.
-- ---------------------------------------------------------------------
-- o que cada recurso libera no painel (app/app.js → RECURSOS_PAGINA)
--   essencial: agenda, link, clientes, whatsapp (1 toque), avisos
--   pro:       + sinal, financeiro, relatorios, estoque, fidelidade, vales, pacotes, anamnese, clube, vitrine, vendas, aparencia
--   diamante:  + whatsapp_auto, ia, suporte_prioritario
update planos set nome = 'Essencial', preco = 24.90, preco_anual = 249, ordem = 1, ativo = true,
  recursos = '{"agenda":true,"link":true,"clientes":true,"whatsapp":true,"avisos":true}'::jsonb
where id = 'basico';

update planos set nome = 'Pro', preco = 49.90, preco_anual = 499, ordem = 2, ativo = true,
  recursos = '{"agenda":true,"link":true,"clientes":true,"whatsapp":true,"avisos":true,
    "sinal":true,"financeiro":true,"relatorios":true,"estoque":true,"fidelidade":true,"vales":true,"pacotes":true,
    "anamnese":true,"clube":true,"vitrine":true,"vendas":true,"aparencia":true}'::jsonb
where id = 'pro';

insert into planos (id, nome, preco, preco_anual, ordem, ativo, recursos) values ('diamante', 'Diamante', 89.90, 899, 3, true,
  '{"agenda":true,"link":true,"clientes":true,"whatsapp":true,"avisos":true,
    "sinal":true,"financeiro":true,"relatorios":true,"estoque":true,"fidelidade":true,"vales":true,"pacotes":true,
    "anamnese":true,"clube":true,"vitrine":true,"vendas":true,"aparencia":true,
    "whatsapp_auto":true,"ia":true,"suporte_prioritario":true}'::jsonb)
on conflict (id) do update set nome = excluded.nome, preco = excluded.preco, preco_anual = excluded.preco_anual,
  ordem = excluded.ordem, ativo = true, recursos = excluded.recursos;

-- studio novo começa testando o Pro (vê tudo e depois escolhe)
alter table empresas alter column plano_id set default 'pro';

-- "pro_liberado" agora quer dizer: o Diamante (WhatsApp automático) já está no ar
comment on column plataforma_config.pro_liberado is 'Diamante liberado: o WhatsApp automático está funcionando';

-- Fundadora: Pro por R$ 39,90 e Diamante por R$ 69,90 para sempre, 10 vagas (lanc_meses = 0 → para sempre)
alter table plataforma_config add column if not exists lanc_preco_diamante numeric default 69.90;
update plataforma_config set lanc_ativo = true, lanc_preco = 39.90, lanc_preco_diamante = 69.90, lanc_meses = 0, lanc_vagas = 10 where id = 1;

-- ---------------------------------------------------------------------
--  2. PREÇO DO MÊS
--  · Fundadora paga o preço da oferta no Pro, para sempre (ou pelos meses configurados)
--  · Diamante antes do WhatsApp automático sair paga como Pro (não cobra o que ainda não existe)
-- ---------------------------------------------------------------------
create or replace function _preco_mensal(e empresas) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; p planos; efetivo text := e.plano_id; pagos int := 0; pr planos; v numeric;
begin
  select * into cfg from plataforma_config where id = 1;
  if e.plano_id = 'diamante' and not coalesce(cfg.pro_liberado, false) then efetivo := 'pro'; end if;
  select * into p from planos where id = efetivo;
  select * into pr from planos where id = e.plano_id;
  if e.lancamento and efetivo in ('pro', 'diamante') then
    select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = 'paga';
    if coalesce(cfg.lanc_meses, 0) = 0 or pagos < cfg.lanc_meses then
      v := case when efetivo = 'diamante' then coalesce(cfg.lanc_preco_diamante, p.preco) else cfg.lanc_preco end;
      return jsonb_build_object('valor', v, 'lancamento', true,
        'restantes', case when coalesce(cfg.lanc_meses, 0) = 0 then null else cfg.lanc_meses - pagos end,
        'para_sempre', coalesce(cfg.lanc_meses, 0) = 0, 'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
        'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
    end if;
  end if;
  return jsonb_build_object('valor', p.preco, 'lancamento', false, 'restantes', 0, 'normal', p.preco, 'cheio', pr.preco, 'efetivo', efetivo,
    'diamante_em_breve', e.plano_id = 'diamante' and efetivo = 'pro');
end $$;

create or replace function escolher_plano(p_plano text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa();
begin
  if eid is null or not exists (select 1 from planos where id = p_plano and ativo) then raise exception 'Plano inválido'; end if;
  if p_plano = 'diamante' and not coalesce((select pro_liberado from plataforma_config where id = 1), false)
     and (select plano_id from empresas where id = eid) <> 'diamante' then
    raise exception 'O Diamante chega em breve. Por enquanto, escolha o Pro.';
  end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set plano_id = p_plano where id = eid;
  return jsonb_build_object('ok', true, 'plano', p_plano);
end $$;

create or replace function entrar_lancamento() returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; cfg plataforma_config; usadas int;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into cfg from plataforma_config where id = 1 for update;     -- uma de cada vez (vagas)
  select * into e from empresas where id = eid;
  if e.lancamento then return jsonb_build_object('ok', true); end if;
  if not cfg.lanc_ativo then raise exception 'A oferta de fundadora foi encerrada.'; end if;
  if exists (select 1 from faturas where empresa_id = eid and status = 'paga') then
    raise exception 'A oferta de fundadora é para quem ainda não assinou.';
  end if;
  select count(*) into usadas from empresas where lancamento;
  if usadas >= cfg.lanc_vagas then raise exception 'As vagas de fundadora acabaram.'; end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set lancamento = true, lancamento_em = now(),
    plano_id = case when plano_id = 'basico' then 'pro' else plano_id end     -- a oferta é do Pro
  where id = eid;
  return jsonb_build_object('ok', true);
end $$;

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
    'vagas_restantes', greatest(cfg.lanc_vagas - usadas, 0), 'na_oferta', e.lancamento,
    'diamante_liberado', coalesce(cfg.pro_liberado, false),
    'pode_entrar', cfg.lanc_ativo and not e.lancamento and not ja_pagou and usadas < cfg.lanc_vagas);
end $$;

create or replace function pagina_publica() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; usadas int; b planos; p planos; d planos;
begin
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  select * into b from planos where id = 'basico';
  select * into p from planos where id = 'pro';
  select * into d from planos where id = 'diamante';
  return jsonb_build_object(
    'whatsapp', cfg.whatsapp, 'demo_slug', cfg.demo_slug,
    'basico', jsonb_build_object('nome', b.nome, 'preco', b.preco, 'preco_anual', b.preco_anual),
    'pro', jsonb_build_object('nome', p.nome, 'preco', p.preco, 'preco_anual', p.preco_anual),
    'diamante', jsonb_build_object('nome', d.nome, 'preco', d.preco, 'preco_anual', d.preco_anual, 'liberado', coalesce(cfg.pro_liberado, false)),
    'oferta', case when coalesce(cfg.lanc_ativo, false) and cfg.lanc_vagas > usadas then jsonb_build_object(
      'preco', cfg.lanc_preco, 'preco_diamante', cfg.lanc_preco_diamante, 'meses', cfg.lanc_meses, 'vagas_restantes', cfg.lanc_vagas - usadas, 'vagas', cfg.lanc_vagas) else null end
  );
end $$;

-- Sem o recurso no plano, as funções que aparecem para a cliente no link são desligadas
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
  end if;
  select recursos into r from planos where id = new.plano_id;
  r := coalesce(r, '{}'::jsonb);
  if not coalesce((r ->> 'whatsapp_auto')::boolean, false) then new.whatsapp_auto := false; new.ia_ativo := false; end if;
  if not coalesce((r ->> 'sinal')::boolean, false) then new.sinal_modo := 'desligado'; end if;
  if not coalesce((r ->> 'fidelidade')::boolean, false) then new.pontos_ativo := false; end if;
  if not coalesce((r ->> 'vendas')::boolean, false) then new.presente_ativo := false; new.clube_ativo := false; end if;
  if not coalesce((r ->> 'vitrine')::boolean, false) then new.avaliacoes_no_link := false; end if;
  return new;
end $$;

-- os studios que já estavam testando ficam no Diamante; as profissionais reais viram Fundadoras
-- (o studio de demonstração não ocupa vaga)
update empresas set plano_id = 'diamante' where slug in ('anasantoshair', 'natanacoimbranails', 'studio-fernanda-campos');
update empresas set lancamento = true, lancamento_em = coalesce(lancamento_em, now()) where slug in ('anasantoshair', 'natanacoimbranails');

-- ---------------------------------------------------------------------
--  3. INDIQUE E GANHE
--  O código de indicação é o endereço do link do studio (ex.: ?indica=studio-ana).
--  Quando a indicada paga a primeira mensalidade, quem indicou ganha 1 mês.
-- ---------------------------------------------------------------------
create table if not exists indicacoes (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references empresas(id) on delete cascade,     -- quem indicou
  indicada_id  uuid not null unique references empresas(id) on delete cascade,
  status       text not null default 'aguardando' check (status in ('aguardando', 'ganhou')),
  premiado_em  timestamptz,
  criado_em    timestamptz not null default now(),
  check (empresa_id <> indicada_id)
);
alter table indicacoes enable row level security;
drop policy if exists indicacoes_ler on indicacoes;
create policy indicacoes_ler on indicacoes for select using (acesso_empresa(empresa_id) or sou_super());
drop policy if exists indicacoes_super on indicacoes;
create policy indicacoes_super on indicacoes for all using (sou_super()) with check (sou_super());

-- a DuoTech liga a indicada a quem indicou (ao criar o studio a partir da interessada)
create or replace function registrar_indicacao(p_indicada uuid, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare quem empresas;
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  select * into quem from empresas where slug = lower(trim(p_codigo));
  if not found then return jsonb_build_object('erro', 'Código de indicação não encontrado.'); end if;
  if quem.id = p_indicada then return jsonb_build_object('erro', 'O studio não pode indicar ele mesmo.'); end if;
  insert into indicacoes (empresa_id, indicada_id) values (quem.id, p_indicada)
  on conflict (indicada_id) do nothing;
  return jsonb_build_object('ok', true, 'quem', quem.nome);
end $$;

-- lista para o painel do studio (nome da indicada sem expor outros dados)
create or replace function minhas_indicacoes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare eid uuid := minha_empresa();
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('nome', e.nome, 'status', i.status, 'criado_em', i.criado_em,
      'premiado_em', i.premiado_em) order by i.criado_em desc)
    from indicacoes i join empresas e on e.id = i.indicada_id where i.empresa_id = eid), '[]'::jsonb);
end $$;

create or replace function confirmar_pagamento(p_fatura uuid, p_recebido boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f faturas; e empresas; base date; ind indicacoes; q empresas; premio text;
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  select * into f from faturas where id = p_fatura;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  select * into e from empresas where id = f.empresa_id;
  if p_recebido then
    base := greatest(coalesce(e.pago_ate, current_date), current_date);
    if e.situacao = 'teste' then base := greatest(e.teste_ate, current_date); end if;
    update faturas set status = 'paga', pago_em = now() where id = f.id;
    update empresas set situacao = 'ativa', analise_ate = null, plano_id = coalesce(f.plano_id, plano_id),
      pago_ate = base + case when f.ciclo = 'anual' then interval '1 year' else interval '1 month' end
    where id = e.id;
    -- indicação: a indicada pagou → quem indicou ganha 1 mês (uma vez só)
    select * into ind from indicacoes where indicada_id = e.id and status = 'aguardando' for update;
    if found then
      select * into q from empresas where id = ind.empresa_id;
      if q.situacao = 'teste' then
        update empresas set teste_ate = greatest(teste_ate, current_date) + interval '1 month' where id = q.id;
      else
        update empresas set pago_ate = greatest(coalesce(pago_ate, current_date), current_date) + interval '1 month' where id = q.id;
      end if;
      update indicacoes set status = 'ganhou', premiado_em = now() where id = ind.id;
      premio := q.nome;
    end if;
  else
    update faturas set status = 'recusada' where id = f.id;
    update empresas set analise_ate = null where id = e.id;
  end if;
  return jsonb_build_object('ok', true, 'premio_para', premio);
end $$;

revoke execute on function registrar_indicacao(uuid, text), minhas_indicacoes() from public, anon;
grant execute on function registrar_indicacao(uuid, text), minhas_indicacoes() to authenticated;
