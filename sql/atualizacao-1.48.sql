-- =====================================================================
--  DuoTech Beauty — atualização 1.48
--  Confirmação pelo link: quando a profissional marca o horário, a
--  mensagem do WhatsApp leva um link. A cliente abre, toca em "Confirmar"
--  e o horário fica Confirmado na agenda sozinho (sem confirmar à mão).
--  Liga/desliga em Horários → "Pedir para a cliente confirmar pelo link".
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.47.)
-- =====================================================================
set client_min_messages = warning;

-- o studio escolhe se pede a confirmação pelo link
alter table empresas add column if not exists pedir_confirmacao boolean not null default false;

-- cada atendimento tem um código secreto para o link de confirmação
alter table agendamentos add column if not exists confirmar_token text;
update agendamentos set confirmar_token = encode(extensions.gen_random_bytes(9), 'hex') where confirmar_token is null;
alter table agendamentos alter column confirmar_token set default encode(extensions.gen_random_bytes(9), 'hex');
-- quem confirmou ('cliente' = pelo link) e quando
alter table agendamentos add column if not exists confirmado_por text;
alter table agendamentos add column if not exists confirmado_em timestamptz;

-- o que a tela de confirmação mostra (sem login: só com o código do link)
create or replace function confirmar_ver(p_slug text, p_agendamento uuid, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; a agendamentos; nome text; servs text;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into a from agendamentos where id = p_agendamento and empresa_id = e.id
    and confirmar_token is not null and confirmar_token = p_token;
  if not found then return jsonb_build_object('erro', 'Link de confirmação inválido.'); end if;
  select split_part(coalesce(c.nome, ''), ' ', 1) into nome from clientes c where c.id = a.cliente_id;
  -- vários serviços na mesma visita: mostra todos juntos
  select string_agg(x.servico_nome, ' + ' order by x.inicio) into servs from agendamentos x
   where x.empresa_id = e.id and x.status not in ('cancelado', 'faltou')
     and (x.id = a.id or (a.grupo_id is not null and x.grupo_id = a.grupo_id));
  return jsonb_build_object('ok', true, 'nome', nullif(nome, ''), 'servico', coalesce(servs, a.servico_nome), 'inicio', a.inicio,
    'status', a.status, 'passou', a.inicio < now(), 'endereco', e.endereco);
end $$;

-- a cliente confirmou pelo link (o grupo inteiro da visita é confirmado junto)
create or replace function confirmar_por_link(p_slug text, p_agendamento uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; a agendamentos;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into a from agendamentos where id = p_agendamento and empresa_id = e.id
    and confirmar_token is not null and confirmar_token = p_token;
  if not found then return jsonb_build_object('erro', 'Link de confirmação inválido.'); end if;
  if a.status = 'confirmado' then return jsonb_build_object('ok', true); end if;
  if a.status <> 'agendado' then return jsonb_build_object('erro', 'Esse horário não está mais marcado. Fale com o studio.'); end if;
  if a.inicio < now() then return jsonb_build_object('erro', 'Esse horário já passou.'); end if;
  update agendamentos set status = 'confirmado', confirmado_por = 'cliente', confirmado_em = now()
   where empresa_id = e.id and status = 'agendado'
     and (id = a.id or (a.grupo_id is not null and grupo_id = a.grupo_id));
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function confirmar_ver(text, uuid, text), confirmar_por_link(text, uuid, text) from public;
grant execute on function confirmar_ver(text, uuid, text), confirmar_por_link(text, uuid, text) to anon, authenticated;

-- lacuna nova nos modelos do WhatsApp: {confirmar} vira o link de confirmação
-- (só enquanto o horário está "agendado"; depois de confirmado fica vazia)
create or replace function _preencher(t text, e empresas, c clientes, a agendamentos, p_link text) returns text
language sql stable set search_path = public, extensions as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(t,
    '{nome}', split_part(coalesce(c.nome, ''), ' ', 1)),
    '{servico}', coalesce(a.servico_nome, '')),
    '{data}', coalesce(to_char(a.inicio at time zone e.fuso, 'DD/MM'), '')),
    '{hora}', coalesce(to_char(a.inicio at time zone e.fuso, 'HH24:MI'), '')),
    '{dia}', coalesce(case (a.inicio at time zone e.fuso)::date - (now() at time zone e.fuso)::date
                       when 0 then 'hoje' when 1 then 'amanhã'
                       else to_char(a.inicio at time zone e.fuso, 'DD/MM') end, '')),
    '{studio}', e.nome),
    '{instagram}', case when e.instagram is not null then '@' || e.instagram else '' end),
    '{endereco}', coalesce(e.endereco, '')),
    '{confirmar}', case when a.id is not null and a.status = 'agendado' and a.confirmar_token is not null
                        then coalesce(p_link, '') || '#cf/' || a.id || '/' || a.confirmar_token else '' end),
    '{link}', coalesce(p_link, ''));
$$;

-- modelo da mensagem já pensando na confirmação pelo link:
-- se o studio pede confirmação e o horário ainda está "agendado", a
-- confirmação e o lembrete levam o link. Modelo padrão → texto próprio;
-- modelo personalizado sem {confirmar} → o link vai no fim.
create or replace function _modelo_ag(e empresas, p_tipo text, a agendamentos) returns text
language sql stable set search_path = public, extensions as $$
  select case
    when not coalesce(e.pedir_confirmacao, false) or a.id is null or a.status <> 'agendado'
      or p_tipo not in ('confirmacao', 'lembrete') then _modelo(e, p_tipo)
    when nullif(e.mensagens ->> p_tipo, '') is null then case p_tipo
      when 'confirmacao' then 'Oi, {nome}! ✨ Seu horário foi agendado:' || chr(10) || chr(10) || '💅 *{servico}*' || chr(10) || '📅 {dia}, às {hora}' || chr(10) || chr(10) || '👉 Toque para *confirmar*: {confirmar}' || chr(10) || chr(10) || 'Qualquer imprevisto, me avise por aqui. 💖' || chr(10) || '_{studio}_'
      else 'Oi, {nome}! Passando para lembrar do seu horário de *{servico}* amanhã ({data}) às {hora}. Toque aqui para *confirmar* 😊' || chr(10) || '{confirmar}' end
    when position('{confirmar}' in e.mensagens ->> p_tipo) > 0 then _modelo(e, p_tipo)
    else _modelo(e, p_tipo) || chr(10) || chr(10) || '👉 Toque para *confirmar*: {confirmar}' end;
$$;

create or replace function mensagens_pendentes(eid uuid, p_auto boolean default false, p_link text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; hoje date; agora timestamptz := now(); link text; r jsonb := '[]'::jsonb;
begin
  if not (auth.uid() is null or acesso_empresa(eid)) then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  hoje := (agora at time zone e.fuso)::date;
  select coalesce(p_link, nullif(rtrim(site_url, '/'), '') || '/' || e.slug) into link from plataforma_config where id = 1;

  with ag as (
    select a.*, c.nome cnome, c.whatsapp cwa, c.id cid from agendamentos a join clientes c on c.id = a.cliente_id
    where a.empresa_id = eid and c.whatsapp is not null
  ),
  itens as (
    -- confirmação: agendou nas últimas 24h (no manual, só as do link)
    select 'conf:' || id chave, 'confirmacao' tipo, cid, cnome, cwa, id aid, inicio quando, 1 ordem from ag
     where status in ('agendado','confirmado') and inicio > agora and criado_em >= agora - interval '24 hours'
       and (p_auto or origem = 'link')
    union all
    -- lembrete: horários de amanhã
    select 'lemb:' || id, 'lembrete', cid, cnome, cwa, id, inicio, 2 from ag
     where status in ('agendado','confirmado') and (inicio at time zone e.fuso)::date = hoje + 1
    union all
    -- lembrete do dia (só automático): começa daqui a 1 a 3 horas
    select 'dia:' || id, 'lembrete_dia', cid, cnome, cwa, id, inicio, 3 from ag
     where p_auto and status in ('agendado','confirmado') and inicio between agora + interval '1 hour' and agora + interval '3 hours'
       and criado_em < agora - interval '3 hours'
    union all
    -- pós-atendimento: concluídos hoje
    select 'pos:' || id, 'pos', cid, cnome, cwa, id, inicio, 5 from ag
     where status = 'concluido' and (inicio at time zone e.fuso)::date = hoje and fim <= agora
    union all
    -- retorno: passou o prazo do serviço e não tem nada marcado
    select 'ret:' || u.id, 'retorno', u.cid, u.cnome, u.cwa, u.id, u.inicio, 6 from (
      select distinct on (ag.cid) ag.*, s.dias_retorno from ag join servicos s on s.id = ag.servico_id
       where ag.status = 'concluido' order by ag.cid, ag.inicio desc) u
     where u.dias_retorno is not null
       and (u.inicio at time zone e.fuso)::date + u.dias_retorno between hoje - 7 and hoje
       and not exists (select 1 from agendamentos f where f.cliente_id = u.cid and f.inicio > agora and f.status in ('agendado','confirmado'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('chave', i.chave, 'tipo', i.tipo, 'cliente_id', i.cid, 'nome', i.cnome,
           'telefone', i.cwa, 'agendamento_id', i.aid, 'quando', i.quando,
           'texto', _preencher(_modelo_ag(e, i.tipo, x.ga), e, (select c from clientes c where c.id = i.cid), x.ga, link)) order by i.ordem, i.quando), '[]'::jsonb)
    into r
  from itens i
  cross join lateral (select a from agendamentos a where a.id = i.aid) x(ga)
  where not exists (select 1 from whatsapp_log l where l.empresa_id = eid and l.chave = i.chave);

  -- aniversariantes do dia
  r := r || coalesce((select jsonb_agg(jsonb_build_object('chave', 'aniv:' || c.id || ':' || extract(year from hoje), 'tipo', 'aniversario',
          'cliente_id', c.id, 'nome', c.nome, 'telefone', c.whatsapp, 'agendamento_id', null, 'quando', null,
          'texto', _preencher(_modelo(e, 'aniversario'), e, c, null::agendamentos, link)))
     from clientes c
     where c.empresa_id = eid and c.whatsapp is not null and c.nascimento is not null
       and extract(month from c.nascimento) = extract(month from hoje) and extract(day from c.nascimento) = extract(day from hoje)
       and not exists (select 1 from whatsapp_log l where l.empresa_id = eid and l.chave = 'aniv:' || c.id || ':' || extract(year from hoje))),
     '[]'::jsonb);
  return r;
end $$;
