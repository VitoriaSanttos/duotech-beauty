-- =====================================================================
--  DuoTech Beauty — banco completo (Lote 1)  ·  21 tabelas
--  Supabase > SQL Editor > New query > cole tudo > Run
--  ATENÇÃO: instalação do zero (apaga as tabelas do sistema, se existirem).
--  Cada studio = UMA profissional (a própria dona). Sem cadastro de equipe.
-- =====================================================================

set client_min_messages = warning;
create extension if not exists btree_gist;
create extension if not exists pgcrypto;

drop table if exists lista_espera, push_inscricoes, whatsapp_log, whatsapp_fila, produtos, financeiro,
  fidelidade, pacote_usos, pacotes, anamneses, cliente_fotos, agendamentos, clientes,
  bloqueios, servicos, perfis, faturas, assinaturas, empresas_segredos, empresas, planos cascade;

-- =====================================================================
--  PLATAFORMA (DuoTech)
-- =====================================================================
create table planos (
  id          text primary key,                        -- basico | pro
  nome        text not null,
  preco       numeric(10,2) not null,
  preco_anual numeric(10,2),
  recursos    jsonb not null default '{}'::jsonb,
  ativo       boolean not null default true,
  ordem       int not null default 0
);

insert into planos (id, nome, preco, preco_anual, recursos, ordem) values
 ('basico','Básico',49.90,499.00,
  '{"agenda":true,"link":true,"whatsapp":true,"clientes":true,"financeiro":true,"relatorio_diario":true}',1),
 ('pro','Pro',89.90,899.00,
  '{"agenda":true,"link":true,"whatsapp":true,"clientes":true,"financeiro":true,"relatorio_diario":true,
    "relatorio_semanal":true,"relatorio_mensal":true,"anti_falta":true,"retorno":true,"pacotes":true,
    "anamnese":true,"fidelidade":true,"lista_espera":true,"estoque":true}',2);

create table empresas (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,                         -- nome do studio
  profissional  text,                                  -- nome da profissional (aparece no link)
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  plano_id      text not null default 'basico' references planos(id),
  situacao      text not null default 'teste'
                check (situacao in ('teste','ativa','atrasada','bloqueada','cancelada')),
  teste_ate     date not null default ((now() at time zone 'America/Sao_Paulo')::date + 7),
  pago_ate      date,
  whatsapp      text,
  email         text,
  cidade        text,
  endereco      text,
  instagram     text,
  logo_url      text,
  foto_url      text,
  cor_principal text not null default '#B76E79',
  cor_destaque  text not null default '#C9A45C',
  -- horário de trabalho: {"1":[["09:00","12:00"],["13:00","19:00"]], ...}  (0 = domingo)
  horarios      jsonb not null default
    '{"1":[["09:00","18:00"]],"2":[["09:00","18:00"]],"3":[["09:00","18:00"]],"4":[["09:00","18:00"]],"5":[["09:00","18:00"]],"6":[["09:00","13:00"]]}'::jsonb,
  intervalo_agenda  int not null default 15,           -- de quantos em quantos minutos oferecer horário
  antecedencia_min  int not null default 60,           -- mínimo de minutos para agendar pelo link
  dias_abertos_link int not null default 30,           -- até quantos dias à frente aceita
  link_ativo    boolean not null default true,
  instancia_whatsapp text,
  obs_duotech   text,                                  -- anotações só suas
  asaas_customer_id text,
  criado_em     timestamptz not null default now()
);

create table empresas_segredos (                       -- ninguém lê pelo app (só Edge Functions)
  empresa_id    uuid primary key references empresas(id) on delete cascade,
  mp_access_token text,
  atualizado_em timestamptz not null default now()
);

create table assinaturas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  plano_id      text not null references planos(id),
  ciclo         text not null default 'mensal' check (ciclo in ('mensal','anual')),
  valor         numeric(10,2) not null,
  forma         text check (forma in ('pix','boleto','cartao','indefinida')),
  asaas_subscription_id text unique,
  status        text not null default 'pendente'
                check (status in ('pendente','ativa','atrasada','cancelada')),
  proximo_vencimento date,
  criado_em     timestamptz not null default now()
);

create table faturas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  assinatura_id uuid references assinaturas(id) on delete set null,
  asaas_payment_id text unique,
  valor         numeric(10,2) not null,
  vencimento    date not null,
  forma         text,
  status        text not null default 'pendente'
                check (status in ('pendente','paga','atrasada','cancelada','estornada')),
  pago_em       timestamptz,
  link_pagamento text,
  criado_em     timestamptz not null default now()
);

-- =====================================================================
--  ACESSO
-- =====================================================================
create table perfis (
  id          uuid primary key references auth.users(id) on delete cascade,
  empresa_id  uuid references empresas(id) on delete cascade,   -- nulo para super
  tipo        text not null check (tipo in ('super','admin')),
  nome        text not null,
  email       text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  check (tipo = 'super' or empresa_id is not null)
);

create or replace function sou_super() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and tipo = 'super' and ativo);
$$;

create or replace function minha_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  select empresa_id from perfis where id = auth.uid() and ativo;
$$;

-- pode mexer nos dados desta empresa? (super: todas; dona: só a dela)
create or replace function acesso_empresa(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_super() or (eid is not null and eid = minha_empresa());
$$;

-- studio pode trabalhar? (teste no prazo, ou pago, ou até 5 dias de tolerância)
create or replace function empresa_liberada(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when e.situacao in ('bloqueada','cancelada') then false
      when e.situacao = 'teste' then e.teste_ate >= (now() at time zone 'America/Sao_Paulo')::date
      else coalesce(e.pago_ate, e.teste_ate) + 5 >= (now() at time zone 'America/Sao_Paulo')::date
    end
    from empresas e where e.id = eid), false);
$$;

-- =====================================================================
--  STUDIO
-- =====================================================================
create table servicos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  categoria   text not null default 'outros'
              check (categoria in ('laser','sobrancelha','unhas','cilios','estetica','cabelo','maquiagem','outros')),
  descricao   text,
  duracao_min int not null default 60 check (duracao_min between 5 and 600),
  preco       numeric(10,2) not null default 0,
  foto_url    text,
  dias_retorno int,                                    -- lembrar a cliente de voltar (Pro)
  sinal_valor numeric(10,2),                           -- anti-falta (Pro)
  aparece_no_link boolean not null default true,
  ativo       boolean not null default true,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);

create table bloqueios (                               -- folgas, almoço, feriados, férias
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  inicio      timestamptz not null,
  fim         timestamptz not null check (fim > inicio),
  motivo      text,
  criado_em   timestamptz not null default now()
);

-- =====================================================================
--  CLIENTES
-- =====================================================================
create table clientes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  whatsapp    text,
  email       text,
  nascimento  date,
  observacoes text,
  alergias    text,
  origem      text not null default 'balcao' check (origem in ('balcao','link','importado')),
  senha_hash  text,                                    -- conta no link (Lote 3)
  sessao_token text,
  sessao_ate  timestamptz,
  tentativas  int not null default 0,
  bloqueado_ate timestamptz,
  criado_em   timestamptz not null default now(),
  unique (empresa_id, whatsapp)
);

create table cliente_fotos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  url         text not null,
  tipo        text not null default 'antes' check (tipo in ('antes','depois','outro')),
  legenda     text,
  criado_em   timestamptz not null default now()
);

create table anamneses (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  modelo      text not null default 'geral',
  respostas   jsonb not null default '{}'::jsonb,
  assinatura_url text,
  assinado_em timestamptz,
  criado_em   timestamptz not null default now()
);

-- =====================================================================
--  AGENDA
-- =====================================================================
create table agendamentos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid references clientes(id) on delete set null,
  servico_id  uuid references servicos(id) on delete set null,
  servico_nome text not null default '',               -- guarda o nome mesmo se o serviço mudar
  inicio      timestamptz not null,
  fim         timestamptz not null,
  preco       numeric(10,2) not null default 0,
  desconto    numeric(10,2) not null default 0,
  status      text not null default 'agendado'
              check (status in ('agendado','confirmado','em_atendimento','concluido','cancelado','faltou')),
  origem      text not null default 'balcao' check (origem in ('balcao','link','whatsapp')),
  forma_pagamento text check (forma_pagamento in ('dinheiro','pix','cartao_credito','cartao_debito','pacote','cortesia')),
  pago        boolean not null default false,
  sinal_valor numeric(10,2),
  sinal_pago  boolean not null default false,
  pacote_id   uuid,
  observacoes text,
  cancelado_por text,
  criado_em   timestamptz not null default now(),
  check (fim > inicio),
  -- nunca dois horários do mesmo studio se sobrepondo
  constraint agendamento_sem_conflito exclude using gist (
    empresa_id with =, tstzrange(inicio, fim) with &&
  ) where (status not in ('cancelado','faltou'))
);
create index on agendamentos (empresa_id, inicio);

create table lista_espera (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  servico_id  uuid references servicos(id) on delete set null,
  data_desejada date not null,
  periodo     text not null default 'qualquer' check (periodo in ('manha','tarde','noite','qualquer')),
  status      text not null default 'aguardando' check (status in ('aguardando','avisada','agendou','cancelada')),
  criado_em   timestamptz not null default now()
);

-- =====================================================================
--  VENDAS
-- =====================================================================
create table pacotes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  servico_id  uuid references servicos(id) on delete set null,
  descricao   text not null,
  sessoes_total int not null check (sessoes_total > 0),
  sessoes_usadas int not null default 0,
  valor       numeric(10,2) not null default 0,
  forma_pagamento text,
  validade    date,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);
alter table agendamentos add constraint agendamentos_pacote_fk
  foreign key (pacote_id) references pacotes(id) on delete set null;

create table pacote_usos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  pacote_id   uuid not null references pacotes(id) on delete cascade,
  agendamento_id uuid references agendamentos(id) on delete set null,
  usado_em    timestamptz not null default now()
);

create table fidelidade (
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  selos       int not null default 0,
  premios_usados int not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (empresa_id, cliente_id)
);

-- =====================================================================
--  FINANCEIRO E ESTOQUE
-- =====================================================================
create table financeiro (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  tipo        text not null check (tipo in ('entrada','saida')),
  categoria   text not null default 'Atendimento',
  descricao   text,
  valor       numeric(10,2) not null check (valor >= 0),
  forma       text,
  data        date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  vencimento  date,
  pago        boolean not null default true,
  agendamento_id uuid references agendamentos(id) on delete cascade,
  pacote_id   uuid references pacotes(id) on delete cascade,
  criado_em   timestamptz not null default now()
);
create index on financeiro (empresa_id, data);

create table produtos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  unidade     text not null default 'un',
  saldo       numeric(10,2) not null default 0,
  minimo      numeric(10,2) not null default 0,
  custo       numeric(10,2),
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- =====================================================================
--  WHATSAPP E AVISOS
-- =====================================================================
create table whatsapp_fila (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  agendamento_id uuid references agendamentos(id) on delete cascade,
  telefone    text not null,
  tipo        text not null,     -- confirmacao | lembrete_24h | lembrete_2h | pos | retorno | aniversario
  mensagem    text not null,
  enviar_em   timestamptz not null,
  status      text not null default 'pendente' check (status in ('pendente','enviado','erro','cancelado')),
  tentativas  int not null default 0,
  criado_em   timestamptz not null default now()
);
create index on whatsapp_fila (status, enviar_em);

create table whatsapp_log (
  id          bigint generated always as identity primary key,
  empresa_id  uuid references empresas(id) on delete cascade,
  telefone    text,
  tipo        text,
  ok          boolean,
  erro        text,
  criado_em   timestamptz not null default now()
);

create table push_inscricoes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid references empresas(id) on delete cascade,
  perfil_id   uuid not null references perfis(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  criado_em   timestamptz not null default now()
);

-- =====================================================================
--  GATILHOS
-- =====================================================================

-- agendamento: preenche nome/duração do serviço e impede misturar studios
create or replace function fn_agendamento_prepara() returns trigger
language plpgsql as $$
declare s servicos%rowtype;
begin
  if new.servico_id is not null and (tg_op = 'INSERT' or new.servico_id is distinct from old.servico_id) then
    select * into s from servicos where id = new.servico_id and empresa_id = new.empresa_id;
    if not found then raise exception 'Serviço não pertence a este studio'; end if;
    if coalesce(new.servico_nome,'') = '' then new.servico_nome := s.nome; end if;
    if new.fim is null then new.fim := new.inicio + make_interval(mins => s.duracao_min); end if;
    if tg_op = 'INSERT' and new.preco = 0 then new.preco := s.preco; end if;
  end if;
  if new.cliente_id is not null and not exists
     (select 1 from clientes where id = new.cliente_id and empresa_id = new.empresa_id) then
    raise exception 'Cliente não pertence a este studio';
  end if;
  return new;
end $$;

create trigger trg_agendamento_prepara before insert or update on agendamentos
for each row execute function fn_agendamento_prepara();

-- concluído + pago → entrada no financeiro (e sai se voltar atrás)
create or replace function fn_agendamento_financeiro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from financeiro where agendamento_id = new.id and categoria = 'Atendimento';
  if new.status = 'concluido' and new.pago
     and coalesce(new.forma_pagamento,'') not in ('pacote','cortesia')
     and (new.preco - new.desconto) > 0 then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id)
    values (new.empresa_id, 'entrada', 'Atendimento', new.servico_nome,
            new.preco - new.desconto, new.forma_pagamento,
            (new.inicio at time zone 'America/Sao_Paulo')::date, new.id);
  end if;
  return new;
end $$;

create trigger trg_agendamento_financeiro
after insert or update of status, pago, preco, desconto, forma_pagamento, inicio
on agendamentos for each row execute function fn_agendamento_financeiro();

-- a dona do studio não troca: endereço do link, plano, situação, datas, anotações da DuoTech
create or replace function fn_empresas_protege() returns trigger
language plpgsql as $$
begin
  -- sem usuário logado = SQL Editor ou Edge Function: libera
  if auth.uid() is not null and not sou_super() then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
  end if;
  return new;
end $$;

create trigger trg_empresas_protege before update on empresas
for each row execute function fn_empresas_protege();

-- a dona não vira super nem muda de studio
create or replace function fn_perfis_protege() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not sou_super() then
    new.tipo := old.tipo; new.empresa_id := old.empresa_id; new.ativo := old.ativo;
  end if;
  return new;
end $$;

create trigger trg_perfis_protege before update on perfis
for each row execute function fn_perfis_protege();

-- =====================================================================
--  SEGURANÇA (RLS)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['planos','empresas','empresas_segredos','assinaturas','faturas','perfis',
    'servicos','bloqueios','clientes','cliente_fotos','anamneses','agendamentos','lista_espera',
    'pacotes','pacote_usos','fidelidade','financeiro','produtos','whatsapp_fila','whatsapp_log','push_inscricoes']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

create policy planos_ler   on planos for select to authenticated using (true);
create policy planos_super on planos for all to authenticated using (sou_super()) with check (sou_super());

create policy empresas_ler   on empresas for select to authenticated using (acesso_empresa(id));
create policy empresas_super on empresas for all to authenticated using (sou_super()) with check (sou_super());
create policy empresas_dona  on empresas for update to authenticated
  using (acesso_empresa(id)) with check (acesso_empresa(id));

-- empresas_segredos: sem policy = ninguém pelo app

create policy assinaturas_ler   on assinaturas for select to authenticated using (acesso_empresa(empresa_id));
create policy assinaturas_super on assinaturas for all to authenticated using (sou_super()) with check (sou_super());
create policy faturas_ler       on faturas for select to authenticated using (acesso_empresa(empresa_id));
create policy faturas_super     on faturas for all to authenticated using (sou_super()) with check (sou_super());

create policy perfis_ler   on perfis for select to authenticated using (id = auth.uid() or sou_super());
create policy perfis_super on perfis for all to authenticated using (sou_super()) with check (sou_super());
create policy perfis_eu    on perfis for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['servicos','bloqueios','clientes','cliente_fotos','anamneses','agendamentos',
    'lista_espera','pacotes','pacote_usos','fidelidade','financeiro','produtos',
    'whatsapp_fila','whatsapp_log','push_inscricoes']
  loop
    execute format('create policy %1$s_studio on %1$I for all to authenticated
                    using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id))', t);
  end loop;
end $$;

-- =====================================================================
--  RESUMO DO INÍCIO (dashboard do studio)
-- =====================================================================
create or replace function resumo_inicio(eid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
  return jsonb_build_object(
    'agendamentos_hoje', (select count(*) from agendamentos where empresa_id = eid
                            and (inicio at time zone 'America/Sao_Paulo')::date = hoje
                            and status not in ('cancelado','faltou')),
    'concluidos_hoje',   (select count(*) from agendamentos where empresa_id = eid
                            and (inicio at time zone 'America/Sao_Paulo')::date = hoje and status = 'concluido'),
    'faturamento_hoje',  (select coalesce(sum(valor),0) from financeiro where empresa_id = eid
                            and tipo = 'entrada' and data = hoje),
    'faturamento_mes',   (select coalesce(sum(valor),0) from financeiro where empresa_id = eid
                            and tipo = 'entrada' and date_trunc('month', data) = date_trunc('month', hoje)),
    'despesas_mes',      (select coalesce(sum(valor),0) from financeiro where empresa_id = eid
                            and tipo = 'saida' and pago and date_trunc('month', data) = date_trunc('month', hoje)),
    'clientes_total',    (select count(*) from clientes where empresa_id = eid),
    'aniversariantes', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'whatsapp', whatsapp))
                            from clientes where empresa_id = eid and nascimento is not null
                            and extract(month from nascimento) = extract(month from hoje)
                            and extract(day from nascimento) = extract(day from hoje)), '[]'::jsonb),
    'proximos', coalesce((select jsonb_agg(x) from (
                   select jsonb_build_object('id', a.id, 'inicio', a.inicio, 'fim', a.fim,
                          'servico', a.servico_nome, 'cliente', c.nome, 'whatsapp', c.whatsapp,
                          'status', a.status, 'preco', a.preco) x
                   from agendamentos a left join clientes c on c.id = a.cliente_id
                   where a.empresa_id = eid and a.fim >= now()
                     and a.status in ('agendado','confirmado','em_atendimento')
                   order by a.inicio limit 8) q), '[]'::jsonb),
    'semana', (select jsonb_agg(jsonb_build_object('dia', d::date, 'valor', coalesce(f.v,0)) order by d)
                 from generate_series(hoje - 6, hoje, interval '1 day') d
                 left join (select data, sum(valor) v from financeiro
                            where empresa_id = eid and tipo = 'entrada' and data >= hoje - 6
                            group by data) f on f.data = d::date)
  );
end $$;

-- =====================================================================
--  PAINEL DUOTECH — números da plataforma
-- =====================================================================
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
    'mrr',        (select coalesce(sum(case when e.situacao = 'ativa' then p.preco else 0 end),0)
                     from empresas e join planos p on p.id = e.plano_id),
    'recebido_mes', (select coalesce(sum(valor),0) from faturas where status = 'paga'
                     and date_trunc('month', pago_em at time zone 'America/Sao_Paulo')
                       = date_trunc('month', now() at time zone 'America/Sao_Paulo'))
  );
end $$;

revoke execute on function resumo_inicio(uuid), resumo_plataforma(), empresa_liberada(uuid) from public, anon;
grant execute on function resumo_inicio(uuid), resumo_plataforma(), empresa_liberada(uuid) to authenticated;

-- =====================================================================
--  FOTOS (Supabase Storage) — bucket público "fotos", pasta = id do studio
-- =====================================================================
insert into storage.buckets (id, name, public) values ('fotos','fotos', true)
on conflict (id) do nothing;

drop policy if exists beauty_fotos_ler on storage.objects;
drop policy if exists beauty_fotos_gravar on storage.objects;
drop policy if exists beauty_fotos_apagar on storage.objects;
create policy beauty_fotos_ler on storage.objects for select using (bucket_id = 'fotos');
create policy beauty_fotos_gravar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and acesso_empresa(((storage.foldername(name))[1])::uuid));
create policy beauty_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and acesso_empresa(((storage.foldername(name))[1])::uuid));

-- FIM. Próximo passo: transformar o seu login em "super" (LOTE-1.md, passo 3).
