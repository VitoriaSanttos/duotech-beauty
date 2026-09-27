-- =====================================================================
--  DuoTech Beauty — atualização 1.4
--  Sinal pelo Pix no link de agendamento
--  NÃO apaga nada. Pode rodar mais de uma vez.  (Rode antes a 1.2 e a 1.3.)
-- =====================================================================
set client_min_messages = warning;

-- =====================================================================
--  COLUNAS NOVAS
-- =====================================================================
-- Pix do studio (a cliente paga o sinal direto para a profissional)
alter table empresas add column if not exists pix_tipo   text;
alter table empresas add column if not exists pix_chave  text;
alter table empresas add column if not exists pix_nome   text;
alter table empresas add column if not exists pix_cidade text;
-- regras do sinal
alter table empresas add column if not exists sinal_modo text not null default 'desligado';   -- desligado | opcional | obrigatorio
alter table empresas add column if not exists sinal_percentual int not null default 30;       -- % do valor quando o serviço não tem valor próprio
alter table empresas add column if not exists sinal_prazo_min int not null default 60;        -- tempo para pagar (obrigatório)
alter table empresas add column if not exists sinal_regras text;                              -- texto que a cliente lê antes de confirmar
alter table empresas drop constraint if exists empresas_sinal_modo_check;
alter table empresas add constraint empresas_sinal_modo_check check (sinal_modo in ('desligado', 'opcional', 'obrigatorio'));
alter table empresas drop constraint if exists empresas_sinal_percentual_check;
alter table empresas add constraint empresas_sinal_percentual_check check (sinal_percentual between 0 and 100);
alter table empresas drop constraint if exists empresas_sinal_prazo_check;
alter table empresas add constraint empresas_sinal_prazo_check check (sinal_prazo_min between 10 and 2880);

-- serviços: sinal_valor  nulo = usa o % do studio · 0 = sem sinal · > 0 = valor fixo
comment on column servicos.sinal_valor is 'nulo = % padrão do studio · 0 = sem sinal · >0 = valor fixo';

-- agendamentos: prazo, "já paguei" da cliente e confirmação da profissional
alter table agendamentos add column if not exists sinal_ate          timestamptz;   -- se não pagar até aqui, o horário é liberado
alter table agendamentos add column if not exists sinal_informado_em timestamptz;   -- a cliente tocou em "Já paguei"
alter table agendamentos add column if not exists sinal_pago_em      timestamptz;   -- a profissional confirmou
create index if not exists agendamentos_sinal_pendente on agendamentos (empresa_id)
  where coalesce(sinal_valor, 0) > 0 and not sinal_pago;

-- =====================================================================
--  FUNÇÕES DE APOIO
-- =====================================================================
-- modo que vale de verdade (sem chave Pix não tem como cobrar sinal)
create or replace function _sinal_modo(e empresas) returns text
language sql stable as $$
  select case when coalesce(trim(e.pix_chave), '') = '' then 'desligado' else coalesce(e.sinal_modo, 'desligado') end
$$;

-- quanto é o sinal de um serviço
create or replace function _sinal_do_servico(e empresas, s servicos) returns numeric
language sql stable as $$
  select case
    when _sinal_modo(e) = 'desligado' then 0
    when s.sinal_valor is not null then greatest(0, least(s.sinal_valor, s.preco))
    else greatest(0, round(s.preco * e.sinal_percentual / 100.0, 2)) end
$$;

-- libera os horários de quem não pagou o sinal no prazo
create or replace function _expirar_sinais(eid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update agendamentos set status = 'cancelado', cancelado_por = 'sinal', aviso_pendente = null
   where empresa_id = eid and status in ('agendado', 'confirmado')
     and coalesce(sinal_valor, 0) > 0 and not sinal_pago
     and sinal_ate is not null and sinal_ate < now();
  get diagnostics n = row_count;
  return n;
end $$;

-- o painel chama ao abrir a agenda / início
create or replace function expirar_sinais(eid uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not acesso_empresa(eid) then return 0; end if;
  return _expirar_sinais(eid);
end $$;

-- =====================================================================
--  LINK: dados do studio (agora com sinal e Pix)
-- =====================================================================
create or replace function link_studio(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; aberto boolean; modo text;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'nao_encontrado'); end if;
  aberto := e.link_ativo and empresa_liberada(e.id);
  modo := _sinal_modo(e);
  return jsonb_build_object(
    'nome', e.nome, 'profissional', e.profissional, 'slug', e.slug, 'logo_url', e.logo_url, 'foto_url', e.foto_url,
    'cor_principal', e.cor_principal, 'cor_destaque', e.cor_destaque, 'whatsapp', e.whatsapp,
    'instagram', e.instagram, 'endereco', e.endereco, 'cidade', e.cidade,
    'aberto', aberto, 'intervalo', e.intervalo_agenda, 'antecedencia_min', e.antecedencia_min,
    'dias_abertos', e.dias_abertos_link, 'hoje', _hoje(e.fuso), 'fuso', e.fuso,
    'horarios', e.horarios,
    'sinal_modo', modo, 'sinal_prazo_min', e.sinal_prazo_min, 'sinal_regras', e.sinal_regras,
    'pix', case when modo <> 'desligado' then jsonb_build_object('tipo', e.pix_tipo, 'chave', e.pix_chave,
             'nome', e.pix_nome, 'cidade', e.pix_cidade) else null end,
    'servicos', case when aberto then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'categoria', s.categoria, 'descricao', s.descricao,
        'duracao_min', s.duracao_min, 'preco', s.preco, 'foto_url', s.foto_url,
        'sinal', _sinal_do_servico(e, s)) order by s.ordem, s.nome)
      from servicos s where s.empresa_id = e.id and s.ativo and s.aparece_no_link), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

-- =====================================================================
--  LINK: horários livres (horário com sinal vencido conta como livre)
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
                          and not (coalesce(a.sinal_valor, 0) > 0 and not a.sinal_pago
                                   and a.sinal_ate is not null and a.sinal_ate < now())
                          and a.inicio < t + make_interval(mins => s.duracao_min) and a.fim > t)
        and not exists (select 1 from bloqueios b
                        where b.empresa_id = e.id
                          and b.inicio < t + make_interval(mins => s.duracao_min) and b.fim > t);
  end loop;
end $$;

-- =====================================================================
--  LINK: agendar (com sinal)
-- =====================================================================
drop function if exists link_agendar(text, text, uuid, timestamptz, text);

create or replace function link_agendar(p_slug text, p_token text, p_servico uuid, p_inicio timestamptz,
                                        p_obs text default null, p_pagar_sinal boolean default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; s servicos; qtd int; novo agendamentos; modo text; v_sinal numeric := 0; v_ate timestamptz;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para agendar.', 'sair', true); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;

  perform _expirar_sinais(e.id);   -- libera quem não pagou o sinal a tempo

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
    v_sinal := _sinal_do_servico(e, s);
  end if;
  if v_sinal > 0 and modo = 'obrigatorio' then
    v_ate := least(now() + make_interval(mins => e.sinal_prazo_min), p_inicio);
  end if;

  begin
    insert into agendamentos (empresa_id, cliente_id, servico_id, servico_nome, inicio, fim, preco, status, origem,
                              observacoes, aviso_pendente, sinal_valor, sinal_ate)
    values (e.id, c.id, s.id, s.nome, p_inicio, p_inicio + make_interval(mins => s.duracao_min), s.preco, 'agendado', 'link',
            nullif(left(trim(coalesce(p_obs, '')), 200), ''), 'novo', nullif(v_sinal, 0), v_ate)
    returning * into novo;
  exception when exclusion_violation then
    return jsonb_build_object('erro', 'Esse horário acabou de ser preenchido. Escolha outro, por favor.', 'ocupado', true);
  end;

  return jsonb_build_object('ok', true, 'id', novo.id, 'inicio', novo.inicio, 'fim', novo.fim,
                            'servico', novo.servico_nome, 'preco', novo.preco,
                            'sinal', coalesce(novo.sinal_valor, 0), 'sinal_ate', novo.sinal_ate);
end $$;

-- a cliente avisa que pagou o sinal (o horário não é mais liberado sozinho)
create or replace function cliente_informar_sinal(p_slug text, p_token text, p_agendamento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes; a agendamentos;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  select * into a from agendamentos where id = p_agendamento and cliente_id = c.id;
  if not found or a.status not in ('agendado', 'confirmado') or coalesce(a.sinal_valor, 0) = 0 then
    return jsonb_build_object('erro', 'Agendamento não encontrado.');
  end if;
  if a.sinal_pago then return jsonb_build_object('ok', true, 'ja_pago', true); end if;
  if a.sinal_ate is not null and a.sinal_ate < now() then
    return jsonb_build_object('erro', 'O prazo para pagar o sinal acabou e o horário foi liberado. Fale com o studio pelo WhatsApp.');
  end if;
  update agendamentos set sinal_informado_em = now(), sinal_ate = null, aviso_pendente = 'sinal' where id = a.id;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  MINHA CONTA: mostra o sinal de cada horário
-- =====================================================================
create or replace function cliente_eu(p_slug text, p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  perform _expirar_sinais(e.id);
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
        order by a.inicio desc limit 12) q), '[]'::jsonb)
  );
end $$;

-- =====================================================================
--  FINANCEIRO: sinal de quem faltou fica como entrada ("Sinal retido")
--  (se ela vier, o valor todo entra quando você concluir o atendimento)
-- =====================================================================
create or replace function fn_agendamento_financeiro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from financeiro where agendamento_id = new.id and categoria in ('Atendimento', 'Sinal retido');
  if new.status = 'concluido' and new.pago
     and coalesce(new.forma_pagamento,'') not in ('pacote','cortesia')
     and (new.preco - new.desconto) > 0 then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id)
    values (new.empresa_id, 'entrada', 'Atendimento', new.servico_nome,
            new.preco - new.desconto, new.forma_pagamento,
            (new.inicio at time zone 'America/Sao_Paulo')::date, new.id);
  elsif new.status = 'faltou' and new.sinal_pago and coalesce(new.sinal_valor, 0) > 0 then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id)
    values (new.empresa_id, 'entrada', 'Sinal retido', 'Sinal (falta) · ' || new.servico_nome,
            new.sinal_valor, 'pix', (new.inicio at time zone 'America/Sao_Paulo')::date, new.id);
  end if;
  return new;
end $$;

drop trigger if exists trg_agendamento_financeiro on agendamentos;
create trigger trg_agendamento_financeiro
after insert or update of status, pago, preco, desconto, forma_pagamento, inicio, sinal_pago, sinal_valor
on agendamentos for each row execute function fn_agendamento_financeiro();

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _sinal_modo(empresas), _sinal_do_servico(empresas, servicos), _expirar_sinais(uuid)
  from public, anon, authenticated;

revoke execute on function link_agendar(text, text, uuid, timestamptz, text, boolean),
  cliente_informar_sinal(text, text, uuid), cliente_eu(text, text), expirar_sinais(uuid) from public;
grant execute on function link_studio(text), link_horarios(text, uuid, date, uuid),
  link_agendar(text, text, uuid, timestamptz, text, boolean),
  cliente_informar_sinal(text, text, uuid), cliente_eu(text, text) to anon, authenticated;
revoke execute on function expirar_sinais(uuid) from anon;
grant execute on function expirar_sinais(uuid) to authenticated;

-- FIM da atualização 1.4
