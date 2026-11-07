-- =====================================================================
--  DuoTech Beauty 1.57 · Equipe no link (escolher profissional)
--  - O link passa a mandar as profissionais (link_studio) e a cliente
--    escolhe com quem agendar.
--  - Os horários livres (link_horarios / link_dias) e o agendamento
--    (link_agendar) passam a considerar a profissional: em "salas
--    separadas" cada uma tem a própria agenda; na "mesma sala" o horário
--    ocupado por uma bloqueia para a outra (como hoje).
--  - A trava de conflito do banco (agendamento_sem_conflito) passa a ser
--    por profissional (sem profissional = por studio, igual a hoje).
--  NÃO apaga dados. Pode rodar mais de uma vez. (Rode a 1.56 antes.)
-- =====================================================================
set client_min_messages = warning;

-- -------- trava de conflito por profissional ------------------------
-- coalesce(profissional_id, empresa_id): sem profissional, o "balde" é o
-- studio (bloqueia qualquer sobreposição, como hoje); com profissional,
-- o balde é a profissional (só bloqueia a MESMA). A regra da mesma sala é
-- garantida pelo app e pela link_horarios.
alter table agendamentos drop constraint if exists agendamento_sem_conflito;
alter table agendamentos add constraint agendamento_sem_conflito
  exclude using gist (empresa_id with =, coalesce(profissional_id, empresa_id) with =, tstzrange(inicio, fim) with &&)
  where (status <> all (array['cancelado','faltou']) and not encaixe);

-- -------- horários livres (agora com a profissional) ----------------
drop function if exists public.link_horarios(text, uuid, date, uuid);
create or replace function public.link_horarios(p_slug text, p_servico uuid, p_data date, p_ignorar uuid default null, p_profissional uuid default null)
 returns setof timestamptz language plpgsql stable security definer set search_path to 'public'
as $function$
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
                          and (e.mesma_sala or p_profissional is null or a.profissional_id = p_profissional)
                          and not (coalesce(a.sinal_valor, 0) > 0 and not a.sinal_pago
                                   and a.sinal_ate is not null and a.sinal_ate < now())
                          and a.inicio < t + make_interval(mins => s.duracao_min) and a.fim > t)
        and not exists (select 1 from bloqueios b
                        where b.empresa_id = e.id
                          and b.inicio < t + make_interval(mins => s.duracao_min) and b.fim > t);
  end loop;
end $function$;

-- -------- dias com vaga (passa a profissional adiante) --------------
drop function if exists public.link_dias(text, uuid, date, integer);
create or replace function public.link_dias(p_slug text, p_servico uuid, p_de date, p_qtd integer default 14, p_profissional uuid default null)
 returns table(dia date, livres integer) language plpgsql stable security definer set search_path to 'public'
as $function$
declare d date; n int;
begin
  for d in select generate_series(p_de, p_de + least(greatest(p_qtd, 1), 62) - 1, interval '1 day')::date loop
    select count(*) into n from link_horarios(p_slug, p_servico, d, null, p_profissional);
    dia := d; livres := n; return next;
  end loop;
end $function$;

-- -------- agendar pelo link (valida e guarda a profissional) --------
drop function if exists public.link_agendar(text, text, uuid, timestamptz, text, boolean, uuid);
create or replace function public.link_agendar(p_slug text, p_token text, p_servico uuid, p_inicio timestamptz, p_obs text default null, p_pagar_sinal boolean default null, p_relampago uuid default null, p_profissional uuid default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare e empresas; c clientes; s servicos; qtd int; novo agendamentos; modo text; v_sinal numeric := 0; v_ate timestamptz;
        r relampago; v_desc numeric := 0;
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta para agendar.', 'sair', true); end if;
  select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
  if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;

  -- a profissional escolhida precisa ser do studio, ativa e visível no link; senão ignora
  if p_profissional is not null and not exists (
      select 1 from profissionais pr where pr.id = p_profissional and pr.empresa_id = e.id and pr.ativo and pr.aparece_no_link)
  then p_profissional := null; end if;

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

  if not exists (select 1 from link_horarios(p_slug, p_servico, (p_inicio at time zone e.fuso)::date, null, p_profissional) t where t = p_inicio) then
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
    insert into agendamentos (empresa_id, cliente_id, servico_id, servico_nome, profissional_id, inicio, fim, preco, desconto, status, origem,
                              observacoes, aviso_pendente, sinal_valor, sinal_ate)
    values (e.id, c.id, s.id, s.nome, p_profissional, p_inicio, p_inicio + make_interval(mins => s.duracao_min), s.preco, v_desc, 'agendado', 'link',
            nullif(trim(concat_ws(' · ', case when r.id is not null then case when r.desconto_pct > 0 then '⚡ Relâmpago -' || r.desconto_pct || '%' else '⚡ Horário vago' end end,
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
end $function$;

-- permissões iguais às originais (link público = anon)
grant execute on function public.link_horarios(text, uuid, date, uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.link_dias(text, uuid, date, integer, uuid) to anon, authenticated, service_role;
grant execute on function public.link_agendar(text, text, uuid, timestamptz, text, boolean, uuid, uuid) to anon, authenticated, service_role;

-- -------- link_studio passa a mandar as profissionais + mesma_sala --
do $$
declare d text;
begin
  d := pg_get_functiondef('public.link_studio(text)'::regprocedure);
  if position('''profissionais''' in d) = 0 then
    d := replace(d, '''servicos'', case when aberto',
      '''mesma_sala'', e.mesma_sala, ''profissionais'', coalesce((select jsonb_agg(jsonb_build_object(''id'', pr.id, ''nome'', pr.nome, ''cor'', pr.cor) order by pr.ordem, pr.nome) from profissionais pr where pr.empresa_id = e.id and pr.ativo and pr.aparece_no_link), ''[]''::jsonb), ''servicos'', case when aberto');
    if position('''profissionais''' in d) = 0 then raise exception 'link_studio: ponto de insercao nao encontrado'; end if;
    execute d;
  end if;
end $$;
