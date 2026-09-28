-- =====================================================================
--  DuoTech Beauty — atualização 1.7 (Lote 5)
--  Avaliações · Galeria · Vale-presente online · Clube de assinatura
--  Horário relâmpago · Estoque · Google Agenda · Assistente IA no WhatsApp
--  NÃO apaga nada. Pode rodar mais de uma vez.  (Rode antes a 1.4, 1.5 e 1.6.)
-- =====================================================================
set client_min_messages = warning;

-- =====================================================================
--  COLUNAS NOVAS NO STUDIO
-- =====================================================================
alter table empresas add column if not exists google_avaliacao_url text;          -- link "avalie no Google"
alter table empresas add column if not exists avaliacoes_no_link boolean not null default true;
alter table empresas add column if not exists presente_ativo boolean not null default false;
alter table empresas add column if not exists presente_valores jsonb not null default '[50, 100, 150, 200]'::jsonb;
alter table empresas add column if not exists presente_validade_dias int not null default 180;
alter table empresas add column if not exists clube_ativo boolean not null default false;
alter table empresas add column if not exists agenda_token text;                   -- link secreto do Google Agenda
alter table empresas add column if not exists ia_ativo boolean not null default false;
alter table empresas add column if not exists ia_modo text not null default 'sempre';   -- sempre | fora_horario
alter table empresas add column if not exists ia_instrucoes text;
create unique index if not exists empresas_agenda_token on empresas (agenda_token) where agenda_token is not null;
alter table empresas drop constraint if exists empresas_ia_modo_check;
alter table empresas add constraint empresas_ia_modo_check check (ia_modo in ('sempre', 'fora_horario'));

-- =====================================================================
--  TABELAS NOVAS
-- =====================================================================
create table if not exists avaliacoes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  agendamento_id uuid unique references agendamentos(id) on delete set null,
  cliente_id  uuid references clientes(id) on delete set null,
  nome        text,
  servico     text,
  nota        int not null check (nota between 1 and 5),
  comentario  text,
  publica     boolean not null default true,
  criado_em   timestamptz not null default now()
);
create index if not exists avaliacoes_empresa on avaliacoes (empresa_id, criado_em desc);

create table if not exists galeria (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  foto_url    text not null,
  antes_url   text,                                   -- foto do "antes" (opcional)
  legenda     text,
  servico_id  uuid references servicos(id) on delete set null,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);

create table if not exists presentes (                -- vale-presente comprado pelo link
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  codigo      text not null,
  tipo        text not null default 'valor' check (tipo in ('valor', 'servico')),
  valor       numeric(10,2) not null check (valor > 0),
  servico_id  uuid references servicos(id) on delete set null,
  servico_nome text,
  de_nome     text not null,
  de_whatsapp text not null,
  para_nome   text not null,
  mensagem    text,
  status      text not null default 'aguardando' check (status in ('aguardando', 'informado', 'pago', 'usado', 'cancelado')),
  validade    date,
  agendamento_id uuid references agendamentos(id) on delete set null,
  criado_em   timestamptz not null default now(),
  informado_em timestamptz,
  pago_em     timestamptz,
  usado_em    timestamptz,
  unique (empresa_id, codigo)
);

create table if not exists clube_planos (             -- clube de assinatura da profissional
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  descricao   text,
  preco       numeric(10,2) not null check (preco > 0),
  itens       jsonb not null default '[]'::jsonb,    -- [{"servico_id": "...", "qtd": 1}]  por mês
  ativo       boolean not null default true,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);

create table if not exists clube_assinaturas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  plano_id    uuid not null references clube_planos(id) on delete restrict,
  status      text not null default 'aguardando' check (status in ('aguardando', 'ativa', 'cancelada')),
  valido_ate  date,                                   -- pago até
  informado_em timestamptz,                           -- a cliente tocou em "Já paguei"
  criado_em   timestamptz not null default now(),
  cancelada_em timestamptz
);
create index if not exists clube_assinaturas_cliente on clube_assinaturas (cliente_id);

create table if not exists clube_usos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  assinatura_id uuid not null references clube_assinaturas(id) on delete cascade,
  agendamento_id uuid unique references agendamentos(id) on delete cascade,
  servico_id  uuid references servicos(id) on delete set null,
  criado_em   timestamptz not null default now()
);

create table if not exists relampago (                -- horário vago com desconto
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  servico_id  uuid not null references servicos(id) on delete cascade,
  inicio      timestamptz not null,
  desconto_pct int not null check (desconto_pct between 1 and 90),
  ativo       boolean not null default true,
  agendamento_id uuid references agendamentos(id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index if not exists relampago_empresa on relampago (empresa_id, inicio);

-- estoque
alter table produtos add column if not exists categoria text;
alter table produtos add column if not exists preco_venda numeric(10,2);
create table if not exists estoque_mov (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  produto_id  uuid not null references produtos(id) on delete cascade,
  tipo        text not null check (tipo in ('entrada', 'saida', 'venda', 'consumo', 'ajuste')),
  qtd         numeric(10,2) not null,                 -- sempre positivo; o tipo diz se soma ou tira (ajuste: saldo novo)
  valor       numeric(10,2),                          -- compra (entrada) ou venda
  obs         text,
  agendamento_id uuid references agendamentos(id) on delete cascade,
  saldo_antes numeric(10,2),
  criado_em   timestamptz not null default now()
);
create index if not exists estoque_mov_produto on estoque_mov (produto_id, criado_em desc);
create table if not exists servico_produtos (         -- quanto cada serviço gasta de cada produto
  empresa_id  uuid not null references empresas(id) on delete cascade,
  servico_id  uuid not null references servicos(id) on delete cascade,
  produto_id  uuid not null references produtos(id) on delete cascade,
  qtd         numeric(10,3) not null check (qtd > 0),
  primary key (servico_id, produto_id)
);
alter table financeiro add column if not exists estoque_mov_id uuid references estoque_mov(id) on delete cascade;
alter table financeiro add column if not exists presente_id uuid references presentes(id) on delete cascade;
alter table financeiro add column if not exists clube_assinatura_id uuid references clube_assinaturas(id) on delete set null;

-- assistente IA (conversas ficam guardadas para o contexto e para você acompanhar)
create table if not exists ia_conversas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  telefone    text not null,
  nome        text,
  papel       text not null check (papel in ('cliente', 'ia', 'studio')),
  texto       text not null,
  msg_id      text,
  criado_em   timestamptz not null default now()
);
create index if not exists ia_conversas_tel on ia_conversas (empresa_id, telefone, criado_em desc);
create table if not exists ia_pausas (
  empresa_id  uuid not null references empresas(id) on delete cascade,
  telefone    text not null,
  ate         timestamptz not null,
  motivo      text,
  primary key (empresa_id, telefone)
);

-- segurança: cada studio só vê o que é dele
do $$
declare t text;
begin
  foreach t in array array['avaliacoes','galeria','presentes','clube_planos','clube_assinaturas','clube_usos',
                           'relampago','estoque_mov','servico_produtos','ia_conversas','ia_pausas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %1$s_studio on %1$I', t);
    execute format('create policy %1$s_studio on %1$I for all to authenticated
                    using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id))', t);
  end loop;
end $$;

-- =====================================================================
--  PROTEÇÃO: IA só no Pro (igual ao WhatsApp automático)
-- =====================================================================
create or replace function fn_empresas_protege() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
    new.lancamento := old.lancamento; new.lancamento_em := old.lancamento_em;
    new.agenda_token := old.agenda_token;
  end if;
  if not coalesce((select (recursos ->> 'whatsapp_auto')::boolean from planos where id = new.plano_id), false) then
    new.whatsapp_auto := false; new.ia_ativo := false;
  end if;
  return new;
end $$;

-- =====================================================================
--  GATILHOS: estoque, financeiro do vale-presente, clube ao desfazer
-- =====================================================================
-- saldo do produto acompanha cada movimento
create or replace function fn_estoque_mov() returns trigger
language plpgsql security definer set search_path = public as $$
declare p produtos; delta numeric;
begin
  if tg_op = 'INSERT' then
    select * into p from produtos where id = new.produto_id for update;
    if p.empresa_id <> new.empresa_id then raise exception 'Produto de outro studio'; end if;
    new.saldo_antes := p.saldo;
    delta := case new.tipo when 'entrada' then new.qtd when 'ajuste' then new.qtd - p.saldo else -new.qtd end;
    update produtos set saldo = saldo + delta where id = p.id;
    return new;
  else   -- DELETE: desfaz
    delta := case old.tipo when 'entrada' then -old.qtd when 'ajuste' then coalesce(old.saldo_antes, 0) - old.qtd else old.qtd end;
    update produtos set saldo = saldo + delta where id = old.produto_id;
    return old;
  end if;
end $$;
drop trigger if exists trg_estoque_mov on estoque_mov;
create trigger trg_estoque_mov before insert or delete on estoque_mov for each row execute function fn_estoque_mov();

-- compra e venda de produto entram no financeiro
create or replace function fn_estoque_financeiro() returns trigger
language plpgsql security definer set search_path = public as $$
declare nome text;
begin
  if coalesce(new.valor, 0) > 0 and new.tipo in ('entrada', 'venda') then
    select p.nome into nome from produtos p where p.id = new.produto_id;
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, estoque_mov_id)
    values (new.empresa_id, case new.tipo when 'venda' then 'entrada' else 'saida' end,
            case new.tipo when 'venda' then 'Venda de produto' else 'Produtos e material' end,
            nome || ' (' || trim(to_char(new.qtd, 'FM999990.##')) || ')', new.valor,
            case new.tipo when 'venda' then 'pix' else null end, new.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_estoque_financeiro on estoque_mov;
create trigger trg_estoque_financeiro after insert on estoque_mov for each row execute function fn_estoque_financeiro();

-- atendimento concluído: dá baixa nos produtos do serviço · desfez: devolve · e solta o crédito do clube
create or replace function fn_agendamento_estoque() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status is distinct from 'concluido') and new.servico_id is not null then
    insert into estoque_mov (empresa_id, produto_id, tipo, qtd, obs, agendamento_id)
    select new.empresa_id, sp.produto_id, 'consumo', sp.qtd, new.servico_nome, new.id
      from servico_produtos sp join produtos p on p.id = sp.produto_id and p.ativo
     where sp.servico_id = new.servico_id;
  elsif tg_op = 'UPDATE' and old.status = 'concluido' and new.status <> 'concluido' then
    delete from estoque_mov where agendamento_id = new.id and tipo = 'consumo';
    delete from clube_usos where agendamento_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_agendamento_estoque on agendamentos;
create trigger trg_agendamento_estoque after insert or update of status on agendamentos
for each row execute function fn_agendamento_estoque();

-- vale-presente pago = dinheiro que entrou
create or replace function fn_presente_financeiro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('pago', 'usado') and (tg_op = 'INSERT' or old.status not in ('pago', 'usado')) then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, presente_id)
    values (new.empresa_id, 'entrada', 'Vale-presente', 'Vale-presente para ' || new.para_nome || ' (' || new.codigo || ')', new.valor, 'pix', new.id);
  elsif tg_op = 'UPDATE' and new.status in ('aguardando', 'informado', 'cancelado') and old.status in ('pago', 'usado') then
    delete from financeiro where presente_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_presente_financeiro on presentes;
create trigger trg_presente_financeiro after insert or update of status on presentes
for each row execute function fn_presente_financeiro();

-- =====================================================================
--  FUNÇÕES DE APOIO
-- =====================================================================
-- quanto do clube a cliente ainda tem no mês atual
create or replace function _clube_saldo(a clube_assinaturas) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('servico_id', i ->> 'servico_id', 'servico', s.nome,
           'qtd', (i ->> 'qtd')::int,
           'usados', (select count(*) from clube_usos u
                       where u.assinatura_id = a.id and u.servico_id = (i ->> 'servico_id')::uuid
                         and u.criado_em >= (coalesce(a.valido_ate, current_date) - interval '1 month')))), '[]'::jsonb)
  from clube_planos p cross join jsonb_array_elements(p.itens) i
  left join servicos s on s.id = (i ->> 'servico_id')::uuid
  where p.id = a.plano_id
$$;

-- =====================================================================
--  LINK: dados do studio (tudo que aparece para a cliente)
-- =====================================================================
create or replace function link_studio(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; aberto boolean; modo text; tem_pix boolean;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'nao_encontrado'); end if;
  aberto := e.link_ativo and empresa_liberada(e.id);
  modo := _sinal_modo(e);
  tem_pix := coalesce(trim(e.pix_chave), '') <> '';
  return jsonb_build_object(
    'nome', e.nome, 'profissional', e.profissional, 'slug', e.slug, 'logo_url', e.logo_url, 'foto_url', e.foto_url,
    'cor_principal', e.cor_principal, 'cor_destaque', e.cor_destaque, 'whatsapp', e.whatsapp,
    'instagram', e.instagram, 'endereco', e.endereco, 'cidade', e.cidade,
    'aberto', aberto, 'intervalo', e.intervalo_agenda, 'antecedencia_min', e.antecedencia_min,
    'dias_abertos', e.dias_abertos_link, 'hoje', _hoje(e.fuso), 'fuso', e.fuso,
    'horarios', e.horarios,
    'sinal_modo', modo, 'sinal_prazo_min', e.sinal_prazo_min, 'sinal_regras', e.sinal_regras,
    'pix', case when tem_pix then jsonb_build_object('tipo', e.pix_tipo, 'chave', e.pix_chave,
             'nome', e.pix_nome, 'cidade', e.pix_cidade) else null end,
    'servicos', case when aberto then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'categoria', s.categoria, 'descricao', s.descricao,
        'duracao_min', s.duracao_min, 'preco', s.preco, 'foto_url', s.foto_url,
        'sinal', _sinal_do_servico(e, s)) order by s.ordem, s.nome)
      from servicos s where s.empresa_id = e.id and s.ativo and s.aparece_no_link), '[]'::jsonb) else '[]'::jsonb end,
    -- avaliações
    'avaliacao', case when e.avaliacoes_no_link then (
      select jsonb_build_object('media', round(avg(nota)::numeric, 1), 'qtd', count(*))
      from avaliacoes where empresa_id = e.id and publica) else null end,
    'depoimentos', case when e.avaliacoes_no_link then coalesce((
      select jsonb_agg(x) from (select jsonb_build_object('nome', split_part(coalesce(nome, 'Cliente'), ' ', 1), 'nota', nota,
               'comentario', comentario, 'servico', servico, 'em', criado_em) x
        from avaliacoes where empresa_id = e.id and publica and coalesce(trim(comentario), '') <> ''
        order by criado_em desc limit 8) q), '[]'::jsonb) else '[]'::jsonb end,
    'google_url', e.google_avaliacao_url,
    -- galeria
    'galeria', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'foto', g.foto_url, 'antes', g.antes_url,
        'legenda', g.legenda, 'servico_id', g.servico_id) order by g.ordem, g.criado_em desc)
      from (select * from galeria where empresa_id = e.id order by ordem, criado_em desc limit 36) g), '[]'::jsonb),
    -- vale-presente
    'presente', case when e.presente_ativo and tem_pix and aberto then jsonb_build_object('valores', e.presente_valores,
        'validade_dias', e.presente_validade_dias) else null end,
    -- clube de assinatura
    'clube', case when e.clube_ativo and tem_pix and aberto then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'preco', p.preco,
        'itens', (select coalesce(jsonb_agg(jsonb_build_object('servico', s.nome, 'qtd', (i ->> 'qtd')::int)), '[]'::jsonb)
                    from jsonb_array_elements(p.itens) i join servicos s on s.id = (i ->> 'servico_id')::uuid))
        order by p.ordem, p.preco)
      from clube_planos p where p.empresa_id = e.id and p.ativo), '[]'::jsonb) else '[]'::jsonb end,
    -- horário relâmpago (só os que continuam livres)
    'relampago', case when aberto then coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'servico_id', s.id, 'servico', s.nome, 'inicio', r.inicio,
        'duracao_min', s.duracao_min, 'preco', s.preco, 'desconto_pct', r.desconto_pct,
        'preco_final', round(s.preco * (100 - r.desconto_pct) / 100.0, 2)) order by r.inicio)
      from relampago r join servicos s on s.id = r.servico_id and s.ativo and s.aparece_no_link
      where r.empresa_id = e.id and r.ativo and r.agendamento_id is null and r.inicio > now()
        and exists (select 1 from link_horarios(e.slug, r.servico_id, (r.inicio at time zone e.fuso)::date) t where t = r.inicio)),
      '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

-- =====================================================================
--  LINK: agendar (agora aceita horário relâmpago)
-- =====================================================================
drop function if exists link_agendar(text, text, uuid, timestamptz, text, boolean);

create or replace function link_agendar(p_slug text, p_token text, p_servico uuid, p_inicio timestamptz,
                                        p_obs text default null, p_pagar_sinal boolean default null,
                                        p_relampago uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; s servicos; qtd int; novo agendamentos; modo text; v_sinal numeric := 0; v_ate timestamptz;
        r relampago; v_desc numeric := 0;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para agendar.', 'sair', true); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;

  if p_relampago is not null then
    select * into r from relampago where id = p_relampago and empresa_id = e.id for update;
    if not found or not r.ativo or r.agendamento_id is not null or r.servico_id <> s.id or r.inicio <> p_inicio then
      return jsonb_build_object('erro', 'Esse horário relâmpago já foi pego. Escolha outro, por favor.', 'ocupado', true);
    end if;
    v_desc := round(s.preco * r.desconto_pct / 100.0, 2);
  end if;

  perform _expirar_sinais(e.id);

  select count(*) into qtd from agendamentos where cliente_id = c.id and inicio > now()
     and status in ('agendado', 'confirmado');
  if qtd >= e.max_agendamentos_cliente then
    return jsonb_build_object('erro', format('Você já tem %s horários marcados. Para marcar mais, fale com o studio.', qtd));
  end if;

  if not exists (select 1 from link_horarios(p_slug, p_servico, (p_inicio at time zone e.fuso)::date) t where t = p_inicio) then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end if;

  modo := _sinal_modo(e);
  if modo = 'obrigatorio' or (modo = 'opcional' and coalesce(p_pagar_sinal, false)) then
    v_sinal := least(_sinal_do_servico(e, s), s.preco - v_desc);
  end if;
  if v_sinal > 0 and modo = 'obrigatorio' then
    v_ate := least(now() + make_interval(mins => e.sinal_prazo_min), p_inicio);
  end if;

  begin
    insert into agendamentos (empresa_id, cliente_id, servico_id, servico_nome, inicio, fim, preco, desconto, status, origem,
                              observacoes, aviso_pendente, sinal_valor, sinal_ate)
    values (e.id, c.id, s.id, s.nome, p_inicio, p_inicio + make_interval(mins => s.duracao_min), s.preco, v_desc, 'agendado', 'link',
            nullif(trim(concat_ws(' · ', case when r.id is not null then '⚡ Relâmpago -' || r.desconto_pct || '%' end,
                                  nullif(left(trim(coalesce(p_obs, '')), 200), ''))), ''),
            'novo', nullif(v_sinal, 0), v_ate)
    returning * into novo;
  exception when exclusion_violation then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end;
  if r.id is not null then update relampago set agendamento_id = novo.id where id = r.id; end if;

  return jsonb_build_object('ok', true, 'id', novo.id, 'inicio', novo.inicio, 'fim', novo.fim,
                            'servico', novo.servico_nome, 'preco', novo.preco - novo.desconto,
                            'sinal', coalesce(novo.sinal_valor, 0), 'sinal_ate', novo.sinal_ate);
end $$;

-- =====================================================================
--  LINK: avaliações
-- =====================================================================
create or replace function cliente_avaliar(p_slug text, p_token text, p_agendamento uuid, p_nota int, p_comentario text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; a agendamentos;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  select * into a from agendamentos where id = p_agendamento and cliente_id = c.id and status = 'concluido';
  if not found then return jsonb_build_object('erro', 'Atendimento não encontrado.'); end if;
  if p_nota is null or p_nota not between 1 and 5 then return jsonb_build_object('erro', 'Escolha de 1 a 5 estrelas.'); end if;
  insert into avaliacoes (empresa_id, agendamento_id, cliente_id, nome, servico, nota, comentario)
  values (e.id, a.id, c.id, c.nome, a.servico_nome, p_nota, nullif(left(trim(coalesce(p_comentario, '')), 500), ''))
  on conflict (agendamento_id) do update set nota = excluded.nota, comentario = excluded.comentario, criado_em = now();
  return jsonb_build_object('ok', true, 'google_url', case when p_nota >= 4 then e.google_avaliacao_url end);
end $$;

-- =====================================================================
--  LINK: vale-presente
-- =====================================================================
create or replace function link_presente_criar(p_slug text, p_tipo text, p_valor numeric, p_servico uuid,
  p_de_nome text, p_de_whatsapp text, p_para_nome text, p_mensagem text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; s servicos; v numeric; cod text; novo presentes; tel text := _fone(p_de_whatsapp);
begin
  e := _empresa_link(p_slug);
  if e.id is null or not e.presente_ativo or coalesce(trim(e.pix_chave), '') = '' then
    return jsonb_build_object('erro', 'Vale-presente indisponível no momento.');
  end if;
  if length(tel) < 10 then return jsonb_build_object('erro', 'Informe seu WhatsApp com DDD.'); end if;
  if coalesce(trim(p_de_nome), '') = '' or coalesce(trim(p_para_nome), '') = '' then
    return jsonb_build_object('erro', 'Preencha o seu nome e o nome de quem vai ganhar.');
  end if;
  if (select count(*) from presentes where empresa_id = e.id and de_whatsapp = tel and status = 'aguardando'
       and criado_em > now() - interval '1 day') >= 5 then
    return jsonb_build_object('erro', 'Você já tem vales esperando pagamento. Pague ou fale com o studio.');
  end if;
  if p_tipo = 'servico' then
    select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
    if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;
    v := s.preco;
  else
    if not exists (select 1 from jsonb_array_elements_text(e.presente_valores) x where x::numeric = p_valor) then
      return jsonb_build_object('erro', 'Escolha um dos valores do vale.');
    end if;
    v := p_valor;
  end if;
  loop
    cod := _codigo_vale();
    exit when not exists (select 1 from presentes where empresa_id = e.id and codigo = cod)
          and not exists (select 1 from vales where empresa_id = e.id and codigo = cod);
  end loop;
  insert into presentes (empresa_id, codigo, tipo, valor, servico_id, servico_nome, de_nome, de_whatsapp, para_nome, mensagem, validade)
  values (e.id, cod, case when p_tipo = 'servico' then 'servico' else 'valor' end, v, s.id, s.nome,
          left(trim(p_de_nome), 80), tel, left(trim(p_para_nome), 80), nullif(left(trim(coalesce(p_mensagem, '')), 300), ''),
          _hoje(e.fuso) + e.presente_validade_dias)
  returning * into novo;
  return jsonb_build_object('ok', true, 'codigo', novo.codigo, 'valor', novo.valor, 'id', novo.id);
end $$;

create or replace function link_presente_informar(p_slug text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  update presentes set status = 'informado', informado_em = now()
   where empresa_id = e.id and codigo = upper(trim(p_codigo)) and status = 'aguardando';
  return jsonb_build_object('ok', true);
end $$;

-- o cartão do vale (quem tem o código vê)
create or replace function link_presente_ver(p_slug text, p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; p presentes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into p from presentes where empresa_id = e.id and codigo = upper(trim(p_codigo));
  if not found or p.status = 'cancelado' then return jsonb_build_object('erro', 'Vale não encontrado.'); end if;
  return jsonb_build_object('codigo', p.codigo, 'tipo', p.tipo, 'valor', p.valor, 'servico', p.servico_nome,
    'de', p.de_nome, 'para', p.para_nome, 'mensagem', p.mensagem, 'validade', p.validade, 'status', p.status);
end $$;

-- =====================================================================
--  LINK: clube de assinatura
-- =====================================================================
create or replace function cliente_clube_assinar(p_slug text, p_token text, p_plano uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; pl clube_planos; a clube_assinaturas;
begin
  e := _empresa_link(p_slug);
  if e.id is null or not e.clube_ativo then return jsonb_build_object('erro', 'Clube indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para assinar.', 'sair', true); end if;
  select * into pl from clube_planos where id = p_plano and empresa_id = e.id and ativo;
  if not found then return jsonb_build_object('erro', 'Plano indisponível.'); end if;
  select * into a from clube_assinaturas where cliente_id = c.id and status in ('aguardando', 'ativa') order by criado_em desc limit 1;
  if found then
    if a.status = 'aguardando' and a.plano_id <> pl.id then
      update clube_assinaturas set plano_id = pl.id where id = a.id returning * into a;
    elsif a.status = 'ativa' then
      return jsonb_build_object('erro', 'Você já faz parte do clube. Para trocar de plano, fale com o studio.');
    end if;
  else
    insert into clube_assinaturas (empresa_id, cliente_id, plano_id) values (e.id, c.id, pl.id) returning * into a;
  end if;
  return jsonb_build_object('ok', true, 'id', a.id, 'preco', pl.preco, 'plano', pl.nome);
end $$;

create or replace function cliente_clube_informar(p_slug text, p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  update clube_assinaturas set informado_em = now() where cliente_id = c.id and status in ('aguardando', 'ativa');
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  MINHA CONTA: + avaliar, clube
-- =====================================================================
create or replace function cliente_eu(p_slug text, p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; ca clube_assinaturas;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  perform _expirar_sinais(e.id);
  select * into ca from clube_assinaturas where cliente_id = c.id and status in ('aguardando', 'ativa') order by criado_em desc limit 1;
  return jsonb_build_object(
    'nome', c.nome, 'whatsapp', c.whatsapp, 'nascimento', c.nascimento,
    'limite_min', (extract(epoch from _limite_mexer(e)) / 60)::int,
    'pontos_ativo', e.pontos_ativo, 'pontos', saldo_pontos(c.id),
    'recompensas', case when e.pontos_ativo then coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'pontos', pontos) order by pontos)
        from recompensas where empresa_id = e.id and ativo), '[]'::jsonb) else '[]'::jsonb end,
    'vales', coalesce((select jsonb_agg(jsonb_build_object('codigo', codigo, 'titulo', titulo, 'validade', validade) order by criado_em desc)
        from vales where cliente_id = c.id and status = 'ativo' and (validade is null or validade >= current_date)), '[]'::jsonb),
    'proximos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'fim', a.fim,
        'servico', a.servico_nome, 'servico_id', a.servico_id, 'preco', a.preco - a.desconto, 'status', a.status,
        'sinal', coalesce(a.sinal_valor, 0), 'sinal_pago', a.sinal_pago, 'sinal_ate', a.sinal_ate,
        'sinal_informado', a.sinal_informado_em is not null,
        'pode_mexer', a.inicio > now() + _limite_mexer(e) and a.status in ('agendado', 'confirmado')) order by a.inicio)
      from agendamentos a where a.cliente_id = c.id and a.fim >= now()
        and a.status in ('agendado', 'confirmado', 'em_atendimento')), '[]'::jsonb),
    'historico', coalesce((select jsonb_agg(x order by x->>'inicio' desc) from (
        select jsonb_build_object('id', a.id, 'inicio', a.inicio, 'servico', a.servico_nome, 'status', a.status) x
        from agendamentos a where a.cliente_id = c.id and (a.fim < now() or a.status in ('concluido', 'cancelado', 'faltou'))
        order by a.inicio desc limit 12) q), '[]'::jsonb),
    'avaliar', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'servico', a.servico_nome) order by a.inicio desc)
        from (select * from agendamentos a where a.cliente_id = c.id and a.status = 'concluido' and a.inicio > now() - interval '60 days'
                and not exists (select 1 from avaliacoes v where v.agendamento_id = a.id) order by a.inicio desc limit 3) a), '[]'::jsonb),
    'clube', case when ca.id is null then null else jsonb_build_object('id', ca.id, 'status', ca.status, 'valido_ate', ca.valido_ate,
        'informado', ca.informado_em is not null,
        'plano', (select nome from clube_planos where id = ca.plano_id), 'preco', (select preco from clube_planos where id = ca.plano_id),
        'saldo', _clube_saldo(ca)) end
  );
end $$;

-- =====================================================================
--  PAINEL: clube (confirmar mensalidade, usar crédito)
-- =====================================================================
create or replace function clube_confirmar(p_assinatura uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a clube_assinaturas; pl clube_planos; c clientes; novo date;
begin
  select * into a from clube_assinaturas where id = p_assinatura;
  if not found or not acesso_empresa(a.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into pl from clube_planos where id = a.plano_id;
  select * into c from clientes where id = a.cliente_id;
  novo := (greatest(coalesce(a.valido_ate, current_date), current_date) + interval '1 month')::date;
  update clube_assinaturas set status = 'ativa', valido_ate = novo, informado_em = null where id = a.id;
  insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, clube_assinatura_id)
  values (a.empresa_id, 'entrada', 'Clube de assinatura', pl.nome || ' · ' || c.nome, pl.preco, 'pix', a.id);
  return jsonb_build_object('ok', true, 'valido_ate', novo);
end $$;

create or replace function clube_usar(p_agendamento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ag agendamentos; a clube_assinaturas; item jsonb;
begin
  select * into ag from agendamentos where id = p_agendamento;
  if not found or not acesso_empresa(ag.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into a from clube_assinaturas where cliente_id = ag.cliente_id and status = 'ativa' and valido_ate >= current_date
   order by criado_em desc limit 1;
  if not found then return jsonb_build_object('erro', 'A cliente não tem clube ativo.'); end if;
  select x into item from jsonb_array_elements(_clube_saldo(a)) x where x ->> 'servico_id' = ag.servico_id::text;
  if item is null then return jsonb_build_object('erro', 'Esse serviço não faz parte do plano dela.'); end if;
  if (item ->> 'usados')::int >= (item ->> 'qtd')::int then return jsonb_build_object('erro', 'Os créditos deste mês já foram usados.'); end if;
  insert into clube_usos (empresa_id, assinatura_id, agendamento_id, servico_id)
  values (ag.empresa_id, a.id, ag.id, ag.servico_id) on conflict (agendamento_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- créditos do clube de uma cliente (para a tela de concluir)
create or replace function clube_da_cliente(p_cliente uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a clube_assinaturas; c clientes;
begin
  select * into c from clientes where id = p_cliente;
  if not found or not acesso_empresa(c.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into a from clube_assinaturas where cliente_id = p_cliente and status = 'ativa' order by criado_em desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('id', a.id, 'valido_ate', a.valido_ate, 'em_dia', a.valido_ate >= current_date,
    'plano', (select nome from clube_planos where id = a.plano_id), 'saldo', _clube_saldo(a));
end $$;

-- =====================================================================
--  PAINEL: vale-presente (usar no atendimento)
-- =====================================================================
create or replace function usar_presente(p_codigo text, p_agendamento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ag agendamentos; p presentes;
begin
  select * into ag from agendamentos where id = p_agendamento;
  if not found or not acesso_empresa(ag.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into p from presentes where empresa_id = ag.empresa_id and codigo = upper(trim(p_codigo)) for update;
  if not found then return jsonb_build_object('erro', 'Código não encontrado.'); end if;
  if p.status = 'usado' then return jsonb_build_object('erro', 'Esse vale já foi usado.'); end if;
  if p.status <> 'pago' then return jsonb_build_object('erro', 'Esse vale ainda não foi pago.'); end if;
  if p.validade is not null and p.validade < current_date then return jsonb_build_object('erro', 'Vale vencido.'); end if;
  update presentes set status = 'usado', usado_em = now(), agendamento_id = ag.id where id = p.id;
  return jsonb_build_object('ok', true, 'valor', p.valor, 'tipo', p.tipo, 'servico', p.servico_nome, 'para', p.para_nome);
end $$;

-- =====================================================================
--  PAINEL: link secreto do Google Agenda
-- =====================================================================
create or replace function gerar_token_agenda() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare eid uuid := minha_empresa(); t text := encode(gen_random_bytes(18), 'hex');
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set agenda_token = t where id = eid;
  return t;
end $$;

-- =====================================================================
--  MODELO "pós-atendimento" agora pede avaliação
-- =====================================================================
create or replace function _modelo(e empresas, p_tipo text) returns text
language sql immutable as $$
  select coalesce(nullif(e.mensagens ->> p_tipo, ''), case p_tipo
    when 'confirmacao' then 'Oi, {nome}! ✨ Seu horário está confirmado:' || chr(10) || chr(10) || '💅 *{servico}*' || chr(10) || '📅 {dia}, às {hora}' || chr(10) || chr(10) || 'Qualquer imprevisto, me avise por aqui. Até lá! 💖' || chr(10) || '_{studio}_'
    when 'lembrete'    then 'Oi, {nome}! Passando para lembrar do seu horário de *{servico}* amanhã ({data}) às {hora}. Posso confirmar? É só me responder aqui 😊'
    when 'lembrete_dia' then 'Oi, {nome}! Te espero hoje às {hora} para o seu *{servico}* 💖'
    when 'pos'         then 'Oi, {nome}! Obrigada pela visita hoje 💖 Espero que tenha amado o resultado! Se puder, me conta como foi (leva 10 segundos): {link}#avaliar ✨'
    when 'aniversario' then 'Feliz aniversário, {nome}! 🎉🎂 Que seu novo ciclo seja lindo e cheio de coisas boas. Obrigada por fazer parte do {studio} 💖{vale}'
    when 'retorno'     then 'Oi, {nome}! Já está na hora de renovar seu *{servico}* ✨ Quer que eu reserve um horário? Agende aqui: {link}'
    else '' end);
$$;

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _clube_saldo(clube_assinaturas) from public, anon, authenticated;
revoke execute on function link_studio(text), link_agendar(text, text, uuid, timestamptz, text, boolean, uuid),
  cliente_avaliar(text, text, uuid, int, text), link_presente_criar(text, text, numeric, uuid, text, text, text, text),
  link_presente_informar(text, text), link_presente_ver(text, text), cliente_clube_assinar(text, text, uuid),
  cliente_clube_informar(text, text), cliente_eu(text, text),
  clube_confirmar(uuid), clube_usar(uuid), clube_da_cliente(uuid), usar_presente(text, uuid), gerar_token_agenda() from public;
grant execute on function link_studio(text), link_agendar(text, text, uuid, timestamptz, text, boolean, uuid),
  cliente_avaliar(text, text, uuid, int, text), link_presente_criar(text, text, numeric, uuid, text, text, text, text),
  link_presente_informar(text, text), link_presente_ver(text, text), cliente_clube_assinar(text, text, uuid),
  cliente_clube_informar(text, text), cliente_eu(text, text) to anon, authenticated;
revoke execute on function clube_confirmar(uuid), clube_usar(uuid), clube_da_cliente(uuid), usar_presente(text, uuid),
  gerar_token_agenda() from anon;
grant execute on function clube_confirmar(uuid), clube_usar(uuid), clube_da_cliente(uuid), usar_presente(text, uuid),
  gerar_token_agenda() to authenticated;
grant execute on function link_horarios(text, uuid, date, uuid), link_dias(text, uuid, date, int), link_studio(text) to service_role;

-- FIM da atualização 1.7
