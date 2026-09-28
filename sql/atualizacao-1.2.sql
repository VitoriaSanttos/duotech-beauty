-- =====================================================================
--  DuoTech Beauty — atualização 1.2 (Lote 3: link de agendamento)
--  NÃO apaga nada. Pode rodar mais de uma vez.
--  Supabase > SQL Editor > New query > cole tudo > Run
-- =====================================================================
set client_min_messages = warning;
create extension if not exists pgcrypto;

-- ---------- colunas novas ----------
alter table empresas     add column if not exists fuso text not null default 'America/Sao_Paulo';
alter table empresas     add column if not exists max_agendamentos_cliente int not null default 3;
alter table agendamentos add column if not exists aviso_pendente text;         -- novo | cancelado | remarcado
alter table agendamentos add column if not exists atualizado_em timestamptz not null default now();

-- ---------- sessões da cliente no link (vários aparelhos) ----------
create table if not exists cliente_sessoes (
  token_hash  text primary key,
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  expira      timestamptz not null default now() + interval '180 days',
  criado_em   timestamptz not null default now()
);
alter table cliente_sessoes enable row level security;   -- sem policy: só pelas funções

-- =====================================================================
--  FUNÇÕES DE APOIO (internas)
-- =====================================================================
create or replace function _fone(p text) returns text
language sql immutable as $$
  select case when length(n) > 11 and n like '55%' then substr(n, 3) else n end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') n) x;
$$;

create or replace function _hoje(p_fuso text) returns date
language sql stable as $$ select (now() at time zone coalesce(p_fuso, 'America/Sao_Paulo'))::date $$;

-- studio aberto para o link? (pago/teste em dia + link ligado)
create or replace function _empresa_link(p_slug text) returns empresas
language plpgsql stable security definer set search_path = public as $$
declare e empresas;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found or not e.link_ativo or not empresa_liberada(e.id) then return null; end if;
  return e;
end $$;

create or replace function _cliente_token(p_empresa uuid, p_token text) returns clientes
language plpgsql stable security definer set search_path = public, extensions as $$
declare c clientes;
begin
  if coalesce(p_token, '') = '' then return null; end if;
  select cl.* into c from cliente_sessoes s join clientes cl on cl.id = s.cliente_id
   where s.token_hash = encode(digest(p_token, 'sha256'), 'hex')
     and s.empresa_id = p_empresa and s.expira > now();
  return c;
end $$;

create or replace function _nova_sessao(p_empresa uuid, p_cliente uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text := encode(gen_random_bytes(24), 'hex');
begin
  insert into cliente_sessoes (token_hash, empresa_id, cliente_id)
  values (encode(digest(t, 'sha256'), 'hex'), p_empresa, p_cliente);
  delete from cliente_sessoes where cliente_id = p_cliente and expira < now();
  return t;
end $$;

-- =====================================================================
--  LINK: dados públicos do studio
-- =====================================================================
create or replace function link_studio(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; aberto boolean;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'nao_encontrado'); end if;
  aberto := e.link_ativo and empresa_liberada(e.id);
  return jsonb_build_object(
    'nome', e.nome, 'profissional', e.profissional, 'slug', e.slug, 'logo_url', e.logo_url, 'foto_url', e.foto_url,
    'cor_principal', e.cor_principal, 'cor_destaque', e.cor_destaque, 'whatsapp', e.whatsapp,
    'instagram', e.instagram, 'endereco', e.endereco, 'cidade', e.cidade,
    'aberto', aberto, 'intervalo', e.intervalo_agenda, 'antecedencia_min', e.antecedencia_min,
    'dias_abertos', e.dias_abertos_link, 'hoje', _hoje(e.fuso), 'fuso', e.fuso,
    'horarios', e.horarios,
    'servicos', case when aberto then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'categoria', s.categoria, 'descricao', s.descricao,
        'duracao_min', s.duracao_min, 'preco', s.preco, 'foto_url', s.foto_url) order by s.ordem, s.nome)
      from servicos s where s.empresa_id = e.id and s.ativo and s.aparece_no_link), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

-- =====================================================================
--  LINK: horários livres de um dia para um serviço
-- =====================================================================
create or replace function link_horarios(p_slug text, p_servico uuid, p_data date, p_ignorar uuid default null)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare e empresas; s servicos; turno jsonb; ini timestamptz; fim timestamptz; hoje date;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return; end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return; end if;
  hoje := _hoje(e.fuso);
  if p_data < hoje or p_data > hoje + e.dias_abertos_link then return; end if;

  for turno in select * from jsonb_array_elements(coalesce(e.horarios -> extract(dow from p_data)::int::text, '[]'::jsonb))
  loop
    ini := (p_data + (turno ->> 0)::time) at time zone e.fuso;
    fim := (p_data + (turno ->> 1)::time) at time zone e.fuso;
    return query
      select t from generate_series(ini, fim - make_interval(mins => s.duracao_min),
                                    make_interval(mins => greatest(e.intervalo_agenda, 5))) t
      where t >= now() + make_interval(mins => e.antecedencia_min)
        and not exists (select 1 from agendamentos a
                        where a.empresa_id = e.id and a.status not in ('cancelado', 'faltou')
                          and (p_ignorar is null or a.id <> p_ignorar)
                          and a.inicio < t + make_interval(mins => s.duracao_min) and a.fim > t)
        and not exists (select 1 from bloqueios b
                        where b.empresa_id = e.id
                          and b.inicio < t + make_interval(mins => s.duracao_min) and b.fim > t);
  end loop;
end $$;

-- quantos horários livres em cada dia (para a faixa de dias)
create or replace function link_dias(p_slug text, p_servico uuid, p_de date, p_qtd int default 14)
returns table (dia date, livres int)
language plpgsql stable security definer set search_path = public as $$
declare d date; n int;
begin
  for d in select generate_series(p_de, p_de + least(greatest(p_qtd, 1), 62) - 1, interval '1 day')::date loop
    select count(*) into n from link_horarios(p_slug, p_servico, d);
    dia := d; livres := n; return next;
  end loop;
end $$;

-- =====================================================================
--  CONTA DA CLIENTE (WhatsApp + senha)
-- =====================================================================
create or replace function cliente_cadastrar(p_slug text, p_nome text, p_whatsapp text, p_senha text, p_nascimento date default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes; wa text := _fone(p_whatsapp);
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then return jsonb_build_object('erro', 'Digite seu nome.'); end if;
  if length(wa) not in (10, 11) then return jsonb_build_object('erro', 'WhatsApp inválido. Use DDD + número.'); end if;
  if length(coalesce(p_senha, '')) < 4 then return jsonb_build_object('erro', 'A senha precisa ter pelo menos 4 caracteres.'); end if;

  select * into c from clientes where empresa_id = e.id and whatsapp = wa;
  if found and c.senha_hash is not null then
    return jsonb_build_object('erro', 'Esse WhatsApp já tem conta. Toque em "Já tenho conta" e entre com sua senha.', 'tem_conta', true);
  end if;
  if found then
    update clientes set senha_hash = crypt(p_senha, gen_salt('bf')),
      nome = case when length(trim(nome)) < 2 then trim(p_nome) else nome end,
      nascimento = coalesce(nascimento, p_nascimento), tentativas = 0, bloqueado_ate = null
    where id = c.id returning * into c;
  else
    insert into clientes (empresa_id, nome, whatsapp, nascimento, origem, senha_hash)
    values (e.id, trim(p_nome), wa, p_nascimento, 'link', crypt(p_senha, gen_salt('bf'))) returning * into c;
  end if;
  return jsonb_build_object('token', _nova_sessao(e.id, c.id), 'nome', c.nome, 'whatsapp', c.whatsapp);
end $$;

create or replace function cliente_entrar(p_slug text, p_whatsapp text, p_senha text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes; wa text := _fone(p_whatsapp);
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into c from clientes where empresa_id = e.id and whatsapp = wa;
  if not found or c.senha_hash is null then
    return jsonb_build_object('erro', 'Não achamos conta com esse WhatsApp. Toque em "Criar conta".', 'sem_conta', true);
  end if;
  if c.bloqueado_ate is not null and c.bloqueado_ate > now() then
    return jsonb_build_object('erro', 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
  end if;
  if c.senha_hash <> crypt(coalesce(p_senha, ''), c.senha_hash) then
    -- 5 erros seguidos = espera 15 minutos
    update clientes set
      bloqueado_ate = case when tentativas + 1 >= 5 then now() + interval '15 minutes' else null end,
      tentativas    = case when tentativas + 1 >= 5 then 0 else tentativas + 1 end
    where id = c.id;
    return jsonb_build_object('erro', 'Senha incorreta. Esqueceu? Peça uma senha nova ao studio.');
  end if;
  update clientes set tentativas = 0, bloqueado_ate = null where id = c.id;
  return jsonb_build_object('token', _nova_sessao(e.id, c.id), 'nome', c.nome, 'whatsapp', c.whatsapp);
end $$;

create or replace function cliente_sair(p_token text) returns void
language sql security definer set search_path = public, extensions as $$
  delete from cliente_sessoes where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function cliente_trocar_senha(p_slug text, p_token text, p_atual text, p_nova text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  if c.senha_hash <> crypt(coalesce(p_atual, ''), c.senha_hash) then return jsonb_build_object('erro', 'Senha atual incorreta.'); end if;
  if length(coalesce(p_nova, '')) < 4 then return jsonb_build_object('erro', 'A senha nova precisa ter pelo menos 4 caracteres.'); end if;
  update clientes set senha_hash = crypt(p_nova, gen_salt('bf')) where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- limite para a cliente cancelar/remarcar sozinha (mínimo 1 hora antes)
create or replace function _limite_mexer(e empresas) returns interval
language sql immutable as $$ select make_interval(mins => greatest(coalesce(e.antecedencia_min, 0), 60)) $$;

-- =====================================================================
--  ÁREA DA CLIENTE: meus horários
-- =====================================================================
create or replace function cliente_eu(p_slug text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  return jsonb_build_object(
    'nome', c.nome, 'whatsapp', c.whatsapp, 'nascimento', c.nascimento,
    'limite_min', (extract(epoch from _limite_mexer(e)) / 60)::int,
    'proximos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'fim', a.fim,
        'servico', a.servico_nome, 'servico_id', a.servico_id, 'preco', a.preco - a.desconto, 'status', a.status,
        'pode_mexer', a.inicio > now() + _limite_mexer(e) and a.status in ('agendado', 'confirmado')) order by a.inicio)
      from agendamentos a where a.cliente_id = c.id and a.fim >= now()
        and a.status in ('agendado', 'confirmado', 'em_atendimento')), '[]'::jsonb),
    'historico', coalesce((select jsonb_agg(x order by x->>'inicio' desc) from (
        select jsonb_build_object('id', a.id, 'inicio', a.inicio, 'servico', a.servico_nome, 'status', a.status) x
        from agendamentos a where a.cliente_id = c.id and (a.fim < now() or a.status in ('concluido', 'cancelado', 'faltou'))
        order by a.inicio desc limit 12) q), '[]'::jsonb)
  );
end $$;

-- =====================================================================
--  AGENDAR / REMARCAR / CANCELAR pelo link
-- =====================================================================
create or replace function link_agendar(p_slug text, p_token text, p_servico uuid, p_inicio timestamptz, p_obs text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; s servicos; qtd int; novo agendamentos;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para agendar.', 'sair', true); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;

  select count(*) into qtd from agendamentos where cliente_id = c.id and inicio > now()
     and status in ('agendado', 'confirmado');
  if qtd >= e.max_agendamentos_cliente then
    return jsonb_build_object('erro', format('Você já tem %s horários marcados. Para marcar mais, fale com o studio.', qtd));
  end if;

  if not exists (select 1 from link_horarios(p_slug, p_servico, (p_inicio at time zone e.fuso)::date) t where t = p_inicio) then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end if;

  begin
    insert into agendamentos (empresa_id, cliente_id, servico_id, servico_nome, inicio, fim, preco, status, origem,
                              observacoes, aviso_pendente)
    values (e.id, c.id, s.id, s.nome, p_inicio, p_inicio + make_interval(mins => s.duracao_min), s.preco, 'agendado', 'link',
            nullif(left(trim(coalesce(p_obs, '')), 200), ''), 'novo')
    returning * into novo;
  exception when exclusion_violation then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end;

  return jsonb_build_object('ok', true, 'id', novo.id, 'inicio', novo.inicio, 'fim', novo.fim,
                            'servico', novo.servico_nome, 'preco', novo.preco);
end $$;

create or replace function cliente_remarcar(p_slug text, p_token text, p_agendamento uuid, p_inicio timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; a agendamentos; s servicos;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  select * into a from agendamentos where id = p_agendamento and cliente_id = c.id;
  if not found or a.status not in ('agendado', 'confirmado') then return jsonb_build_object('erro', 'Agendamento não encontrado.'); end if;
  if a.inicio <= now() + _limite_mexer(e) then
    return jsonb_build_object('erro', 'Está muito perto do horário. Para remarcar, fale com o studio pelo WhatsApp.');
  end if;
  select * into s from servicos where id = a.servico_id;
  if not found then return jsonb_build_object('erro', 'Para remarcar este serviço, fale com o studio.'); end if;
  if not exists (select 1 from link_horarios(p_slug, s.id, (p_inicio at time zone e.fuso)::date, a.id) t where t = p_inicio) then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end if;
  begin
    update agendamentos set inicio = p_inicio, fim = p_inicio + (a.fim - a.inicio), status = 'agendado', aviso_pendente = 'remarcado'
    where id = a.id;
  exception when exclusion_violation then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end;
  return jsonb_build_object('ok', true, 'id', a.id, 'inicio', p_inicio, 'servico', a.servico_nome);
end $$;

create or replace function cliente_cancelar(p_slug text, p_token text, p_agendamento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; a agendamentos;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  select * into a from agendamentos where id = p_agendamento and cliente_id = c.id;
  if not found or a.status not in ('agendado', 'confirmado') then return jsonb_build_object('erro', 'Agendamento não encontrado.'); end if;
  if a.inicio <= now() + _limite_mexer(e) then
    return jsonb_build_object('erro', 'Está muito perto do horário. Para cancelar, fale com o studio pelo WhatsApp.');
  end if;
  update agendamentos set status = 'cancelado', cancelado_por = 'cliente', aviso_pendente = 'cancelado' where id = a.id;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  PAINEL: senha provisória da cliente · avisos no celular
-- =====================================================================
create or replace function studio_senha_cliente(p_cliente uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c clientes; senha text := lpad(floor(random() * 1000000)::int::text, 6, '0');
begin
  select * into c from clientes where id = p_cliente;
  if not found or not acesso_empresa(c.empresa_id) then raise exception 'Sem acesso'; end if;
  update clientes set senha_hash = crypt(senha, gen_salt('bf')), tentativas = 0, bloqueado_ate = null where id = c.id;
  delete from cliente_sessoes where cliente_id = c.id;
  return senha;
end $$;

create or replace function registrar_push(p_empresa uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not acesso_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
  delete from push_inscricoes where endpoint = p_endpoint;
  insert into push_inscricoes (empresa_id, perfil_id, endpoint, p256dh, auth) values (p_empresa, auth.uid(), p_endpoint, p_p256dh, p_auth);
end $$;

create or replace function remover_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_inscricoes where endpoint = p_endpoint and perfil_id = auth.uid();
$$;

-- =====================================================================
--  GATILHO: data da última alteração
-- =====================================================================
create or replace function fn_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists trg_agendamento_atualizado on agendamentos;
create trigger trg_agendamento_atualizado before update on agendamentos
for each row execute function fn_atualizado_em();

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _fone(text), _hoje(text), _empresa_link(text), _cliente_token(uuid, text),
  _nova_sessao(uuid, uuid), _limite_mexer(empresas) from public, anon, authenticated;

revoke execute on function link_studio(text), link_horarios(text, uuid, date, uuid), link_dias(text, uuid, date, int),
  cliente_cadastrar(text, text, text, text, date), cliente_entrar(text, text, text), cliente_sair(text),
  cliente_trocar_senha(text, text, text, text), cliente_eu(text, text),
  link_agendar(text, text, uuid, timestamptz, text), cliente_remarcar(text, text, uuid, timestamptz),
  cliente_cancelar(text, text, uuid), studio_senha_cliente(uuid), registrar_push(uuid, text, text, text),
  remover_push(text) from public;

grant execute on function link_studio(text), link_horarios(text, uuid, date, uuid), link_dias(text, uuid, date, int),
  cliente_cadastrar(text, text, text, text, date), cliente_entrar(text, text, text), cliente_sair(text),
  cliente_trocar_senha(text, text, text, text), cliente_eu(text, text),
  link_agendar(text, text, uuid, timestamptz, text), cliente_remarcar(text, text, uuid, timestamptz),
  cliente_cancelar(text, text, uuid) to anon, authenticated;

revoke execute on function studio_senha_cliente(uuid), registrar_push(uuid, text, text, text), remover_push(text) from anon;
grant execute on function studio_senha_cliente(uuid), registrar_push(uuid, text, text, text), remover_push(text) to authenticated;

-- =====================================================================
--  TEMPO REAL: o painel atualiza sozinho quando chega agendamento
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table agendamentos;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- FIM da atualização 1.2
