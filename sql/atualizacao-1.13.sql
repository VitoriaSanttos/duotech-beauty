-- =====================================================================
--  DuoTech Beauty — atualização 1.13
--  Lista de espera · Cupons no link · Meta do mês · Clientes sumidas · Assistente IA
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.11; a 1.12 não mexeu no banco.)
-- =====================================================================
set client_min_messages = warning;

-- ---------------------------------------------------------------------
--  Recursos dos planos: lista de espera, cupons e clientes sumidas no Pro e no Diamante
--  (a meta do mês é de todos os planos; o assistente IA já é do Diamante: recurso "ia")
-- ---------------------------------------------------------------------
update planos set recursos = recursos || '{"espera":true,"cupons":true,"retorno":true}'::jsonb where id in ('pro', 'diamante');

create or replace function _tem_recurso(p_empresa uuid, p_recurso text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((p.recursos ->> p_recurso)::boolean, false)
  from empresas e join planos p on p.id = e.plano_id where e.id = p_empresa
$$;
revoke execute on function _tem_recurso(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Meta do mês e "já chamei" das clientes sumidas
-- ---------------------------------------------------------------------
alter table empresas add column if not exists meta_mensal numeric(10,2) check (meta_mensal is null or meta_mensal >= 0);
alter table clientes add column if not exists retorno_avisado_em timestamptz;

-- ---------------------------------------------------------------------
--  LISTA DE ESPERA
-- ---------------------------------------------------------------------
-- a tabela já existe desde o schema (vazia até aqui); só completamos
alter table lista_espera add column if not exists servico_nome text;
alter table lista_espera add column if not exists avisada_em timestamptz;
create index if not exists lista_espera_dia_idx on lista_espera (empresa_id, data_desejada) where status in ('aguardando', 'avisada');
create unique index if not exists lista_espera_cliente_uk on lista_espera (cliente_id, data_desejada) where status in ('aguardando', 'avisada');
alter table lista_espera enable row level security;   -- política lista_espera_studio já existe desde o schema

-- cliente entra na lista pelo link
create or replace function link_espera_entrar(p_slug text, p_token text, p_servico uuid, p_data date, p_periodo text default 'qualquer')
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; s servicos; hoje date; qtd int; pos int;
begin
  e := _empresa_link(p_slug);
  if e.id is null or not _tem_recurso(e.id, 'espera') then return jsonb_build_object('erro', 'Lista de espera indisponível.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para entrar na lista.', 'sair', true); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;
  hoje := _hoje(e.fuso);
  if p_data is null or p_data < hoje or p_data > hoje + 90 then return jsonb_build_object('erro', 'Escolha um dia dos próximos 3 meses.'); end if;
  if coalesce(p_periodo, '') not in ('manha', 'tarde', 'noite', 'qualquer') then p_periodo := 'qualquer'; end if;

  if exists (select 1 from lista_espera where cliente_id = c.id and data_desejada = p_data and status in ('aguardando', 'avisada')) then
    update lista_espera set servico_id = s.id, servico_nome = s.nome, periodo = p_periodo
     where cliente_id = c.id and data_desejada = p_data and status in ('aguardando', 'avisada');
  else
    select count(*) into qtd from lista_espera where cliente_id = c.id and status in ('aguardando', 'avisada') and data_desejada >= hoje;
    if qtd >= 3 then return jsonb_build_object('erro', 'Você já está na lista de espera de 3 dias. Fale com o studio.'); end if;
    insert into lista_espera (empresa_id, cliente_id, servico_id, servico_nome, data_desejada, periodo)
    values (e.id, c.id, s.id, s.nome, p_data, p_periodo);
  end if;
  select count(*) into pos from lista_espera where empresa_id = e.id and data_desejada = p_data and status in ('aguardando', 'avisada')
     and criado_em <= (select criado_em from lista_espera where cliente_id = c.id and data_desejada = p_data and status in ('aguardando', 'avisada'));
  return jsonb_build_object('ok', true, 'posicao', pos);
end $$;
revoke execute on function link_espera_entrar(text, text, uuid, date, text) from public;
grant execute on function link_espera_entrar(text, text, uuid, date, text) to anon, authenticated;

-- agendou no dia em que esperava? sai da lista sozinha
create or replace function fn_espera_agendou() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cliente_id is not null and new.status in ('agendado', 'confirmado') then
    update lista_espera l set status = 'agendou'
      from empresas e
     where e.id = new.empresa_id and l.cliente_id = new.cliente_id and l.status in ('aguardando', 'avisada')
       and l.data_desejada = (new.inicio at time zone e.fuso)::date;
  end if;
  return new;
end $$;
drop trigger if exists trg_espera_agendou on agendamentos;
create trigger trg_espera_agendou after insert or update of inicio on agendamentos
  for each row execute function fn_espera_agendou();

-- ---------------------------------------------------------------------
--  CUPONS DE DESCONTO NO LINK
-- ---------------------------------------------------------------------
create table if not exists cupons (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  codigo        text not null check (codigo ~ '^[A-Z0-9]{3,20}$'),
  tipo          text not null default 'pct' check (tipo in ('pct', 'valor')),
  valor         numeric(10,2) not null check (valor > 0),
  servico_id    uuid references servicos(id) on delete set null,
  validade      date,
  limite_usos   int check (limite_usos is null or limite_usos > 0),
  usos          int not null default 0,
  so_primeira   boolean not null default false,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  check (tipo <> 'pct' or valor <= 100)
);
create unique index if not exists cupons_codigo_uk on cupons (empresa_id, codigo);
alter table cupons enable row level security;
drop policy if exists cupons_studio on cupons;
create policy cupons_studio on cupons for all to authenticated
  using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id));
alter table agendamentos add column if not exists cupom_codigo text;

-- valida o cupom e calcula o desconto (sem gastar o cupom)
create or replace function _cupom_calcular(e empresas, p_codigo text, s servicos, p_cliente uuid, p_ignorar uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k cupons; base numeric; d numeric;
begin
  if not _tem_recurso(e.id, 'cupons') then return jsonb_build_object('erro', 'Cupom inválido.'); end if;
  select * into k from cupons where empresa_id = e.id and codigo = upper(trim(coalesce(p_codigo, '')));
  if not found or not k.ativo then return jsonb_build_object('erro', 'Cupom inválido.'); end if;
  if k.validade is not null and k.validade < _hoje(e.fuso) then return jsonb_build_object('erro', 'Esse cupom venceu.'); end if;
  if k.limite_usos is not null and k.usos >= k.limite_usos then return jsonb_build_object('erro', 'Esse cupom esgotou.'); end if;
  if k.servico_id is not null and k.servico_id <> s.id then return jsonb_build_object('erro', 'Esse cupom não vale para este serviço.'); end if;
  if k.so_primeira and p_cliente is not null and exists (select 1 from agendamentos where cliente_id = p_cliente
       and status <> 'cancelado' and id is distinct from p_ignorar) then
    return jsonb_build_object('erro', 'Esse cupom é só para o primeiro atendimento.');
  end if;
  base := s.preco;
  d := case when k.tipo = 'pct' then round(base * k.valor / 100.0, 2) else least(k.valor, base) end;
  return jsonb_build_object('ok', true, 'id', k.id, 'codigo', k.codigo, 'desconto', d, 'preco_final', base - d,
    'texto', case when k.tipo = 'pct' then trim(to_char(k.valor, 'FM990')) || '% off' else 'R$ ' || replace(to_char(k.valor, 'FM9990.00'), '.', ',') || ' off' end,
    'so_primeira', k.so_primeira);
end $$;
revoke execute on function _cupom_calcular(empresas, text, servicos, uuid, uuid) from public, anon, authenticated;

create or replace function link_cupom_ver(p_slug text, p_codigo text, p_servico uuid, p_token text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; s servicos; c clientes;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Cupom inválido.'); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;
  if p_token is not null then c := _cliente_token(e.id, p_token); end if;
  return _cupom_calcular(e, p_codigo, s, c.id, null);
end $$;

-- aplica o cupom no agendamento que a cliente acabou de fazer pelo link
create or replace function link_cupom_aplicar(p_slug text, p_token text, p_agendamento uuid, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; a agendamentos; s servicos; r jsonb; k cupons;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Cupom inválido.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta.', 'sair', true); end if;
  select * into a from agendamentos where id = p_agendamento and empresa_id = e.id and cliente_id = c.id for update;
  if not found or a.origem <> 'link' or a.status not in ('agendado', 'confirmado') or a.criado_em < now() - interval '30 minutes'
     or a.cupom_codigo is not null or coalesce(a.desconto, 0) > 0 then
    return jsonb_build_object('erro', 'Não deu para usar o cupom neste horário.');
  end if;
  select * into s from servicos where id = a.servico_id;
  r := _cupom_calcular(e, p_codigo, s, c.id, a.id);
  if r ? 'erro' then return r; end if;
  select * into k from cupons where id = (r ->> 'id')::uuid for update;
  if k.limite_usos is not null and k.usos >= k.limite_usos then return jsonb_build_object('erro', 'Esse cupom esgotou.'); end if;
  update cupons set usos = usos + 1 where id = k.id;
  update agendamentos set desconto = (r ->> 'desconto')::numeric, cupom_codigo = k.codigo,
         sinal_valor = case when sinal_valor is null then null else nullif(least(sinal_valor, preco - (r ->> 'desconto')::numeric), 0) end,
         observacoes = nullif(trim(concat_ws(' · ', '🏷️ Cupom ' || k.codigo, observacoes)), '')
   where id = a.id returning * into a;
  return jsonb_build_object('ok', true, 'preco', a.preco - a.desconto, 'sinal', coalesce(a.sinal_valor, 0), 'desconto', a.desconto);
end $$;
revoke execute on function link_cupom_ver(text, text, uuid, text), link_cupom_aplicar(text, text, uuid, text) from public;
grant execute on function link_cupom_ver(text, text, uuid, text), link_cupom_aplicar(text, text, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
--  O link fica sabendo se o studio tem lista de espera e cupons
-- ---------------------------------------------------------------------
do $$
declare d text;
begin
  d := pg_get_functiondef('link_studio(text)'::regprocedure);
  if position('''espera''' in d) = 0 then
    d := replace(d, '''google_url'', e.google_avaliacao_url,',
      '''google_url'', e.google_avaliacao_url,
    ''espera'', aberto and _tem_recurso(e.id, ''espera''),
    ''cupons'', aberto and _tem_recurso(e.id, ''cupons'') and exists (select 1 from cupons k where k.empresa_id = e.id and k.ativo),');
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------------
--  CLIENTES SUMIDAS: passaram do tempo de voltar e não têm horário marcado
--  (roda com o login da profissional: o RLS limita ao studio dela)
-- ---------------------------------------------------------------------
create or replace function clientes_sumidas(p_empresa uuid)
returns table (cliente_id uuid, nome text, whatsapp text, servico text, ultima timestamptz, dias_retorno int, atraso int, avisada_em timestamptz)
language sql stable security invoker set search_path = public as $$
  with ult as (
    select distinct on (a.cliente_id) a.cliente_id, a.servico_nome, a.inicio, s.dias_retorno
      from agendamentos a join servicos s on s.id = a.servico_id
     where a.empresa_id = p_empresa and a.status = 'concluido' and a.cliente_id is not null and coalesce(s.dias_retorno, 0) > 0
     order by a.cliente_id, a.inicio desc)
  select c.id, c.nome, c.whatsapp, u.servico_nome, u.inicio, u.dias_retorno,
         (current_date - ((u.inicio at time zone 'America/Sao_Paulo')::date + u.dias_retorno))::int, c.retorno_avisado_em
    from ult u join clientes c on c.id = u.cliente_id
   where (u.inicio at time zone 'America/Sao_Paulo')::date + u.dias_retorno < current_date
     and not exists (select 1 from agendamentos f where f.cliente_id = c.id and f.inicio > u.inicio and f.status <> 'cancelado')
   order by (c.retorno_avisado_em is not null and c.retorno_avisado_em > now() - interval '15 days'), 7 desc
$$;
revoke execute on function clientes_sumidas(uuid) from public, anon;
grant execute on function clientes_sumidas(uuid) to authenticated;

-- ---------------------------------------------------------------------
--  Assistente IA: controle de uso por dia (a função "assistente" grava aqui)
-- ---------------------------------------------------------------------
create table if not exists assistente_uso (
  empresa_id uuid not null references empresas(id) on delete cascade,
  dia        date not null default current_date,
  qtd        int not null default 0,
  primary key (empresa_id, dia)
);
alter table assistente_uso enable row level security;
drop policy if exists assistente_uso_ler on assistente_uso;
create policy assistente_uso_ler on assistente_uso for select to authenticated using (acesso_empresa(empresa_id));
