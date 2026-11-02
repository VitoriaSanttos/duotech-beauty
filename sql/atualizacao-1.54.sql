-- =====================================================================
--  DuoTech Beauty 1.54 · Corrigir o histórico da cliente e o pacote
-- =====================================================================
-- Antes, o histórico da ficha era só leitura e o pacote só tinha "Encerrar".
-- Quando acontecia uma intercorrência (ex.: a cliente começou o pacote num
-- atendimento que foi lançado como avulso), não dava para arrumar.
-- Agora a profissional consegue, pela ficha da cliente:
--   • EDITAR qualquer atendimento do histórico: data e hora, serviço, valor,
--     desconto, situação, se foi pago e como, observações e se ele CONTA COMO
--     SESSÃO DE UM PACOTE (ligar ou desligar);
--   • REGISTRAR um atendimento que já aconteceu e não foi lançado;
--   • EDITAR o pacote: nome, data de início, total de sessões, sessões já
--     usadas, validade, valor, forma e momento de pagamento, reabrir encerrado.
-- O financeiro, o estoque e a contagem de sessões continuam certos sozinhos.
-- Pode rodar de novo sem problema.
-- =====================================================================

-- 1) A ficha passa a trazer o que falta para editar cada atendimento
do $$
declare d text;
begin
  d := pg_get_functiondef('public.cliente_ficha(uuid)'::regprocedure);
  if position('''pacote_id'', pacote_id' in d) = 0 then
    d := replace(d, '''ficha_tecnica'', ficha_tecnica)',
      '''ficha_tecnica'', ficha_tecnica, ''pacote_id'', pacote_id, ''preco'', preco, ''desconto'', desconto, ''fim'', fim, ''observacoes'', observacoes)');
    if position('''pacote_id'', pacote_id' in d) = 0 then raise exception 'cliente_ficha: ponto de inserção não encontrado'; end if;
    execute d;
  end if;
end $$;

-- 2) Corrigir (ou registrar) um atendimento
--    p_id = null → cria um atendimento novo (registro de algo que já aconteceu).
--    p = { cliente_id, inicio, duracao_min, servico_id, servico_nome, preco, desconto,
--          status, pago, forma_pagamento, observacoes, pacote_id }
--    Campos que não vierem continuam como estão.
create or replace function agendamento_corrigir(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ag agendamentos; novo_pac uuid; antigo_pac uuid; pk pacotes; dur interval; v_inicio timestamptz;
  eid uuid; cli uuid; v_serv uuid; v_nome text;
begin
  if p_id is null then
    -- registro novo: precisa da cliente
    cli := nullif(p->>'cliente_id', '')::uuid;
    select empresa_id into eid from clientes where id = cli;
    if eid is null or not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
    v_inicio := coalesce((p->>'inicio')::timestamptz, now());
    v_serv := nullif(p->>'servico_id', '')::uuid;
    v_nome := coalesce(nullif(trim(p->>'servico_nome'), ''), (select nome from servicos where id = v_serv and empresa_id = eid), 'Atendimento');
    dur := make_interval(mins => greatest(5, coalesce((p->>'duracao_min')::int, (select duracao_min from servicos where id = v_serv), 60)));
    insert into agendamentos (empresa_id, cliente_id, servico_id, servico_nome, inicio, fim, preco, desconto, status, origem, pago, forma_pagamento, observacoes)
    values (eid, cli, v_serv, v_nome, v_inicio, v_inicio + dur, coalesce((p->>'preco')::numeric, 0), coalesce((p->>'desconto')::numeric, 0),
            coalesce(nullif(p->>'status', ''), 'concluido'), 'balcao', coalesce((p->>'pago')::boolean, false),
            nullif(p->>'forma_pagamento', ''), nullif(trim(p->>'observacoes'), ''))
    returning * into ag;
  else
    select * into ag from agendamentos where id = p_id for update;
    if not found or not acesso_empresa(ag.empresa_id) then raise exception 'Sem acesso'; end if;
    dur := ag.fim - ag.inicio;
    if p ? 'duracao_min' and (p->>'duracao_min') ~ '^\d+$' then dur := make_interval(mins => greatest(5, (p->>'duracao_min')::int)); end if;
    v_inicio := coalesce((p->>'inicio')::timestamptz, ag.inicio);
    v_serv := case when p ? 'servico_id' then nullif(p->>'servico_id', '')::uuid else ag.servico_id end;
    v_nome := case when p ? 'servico_nome' and trim(p->>'servico_nome') <> '' then trim(p->>'servico_nome')
                   when v_serv is distinct from ag.servico_id then coalesce((select nome from servicos where id = v_serv and empresa_id = ag.empresa_id), ag.servico_nome)
                   else ag.servico_nome end;
    update agendamentos set
      inicio = v_inicio, fim = v_inicio + dur,
      servico_id = v_serv, servico_nome = v_nome,
      preco = coalesce((p->>'preco')::numeric, preco),
      desconto = coalesce((p->>'desconto')::numeric, desconto),
      status = coalesce(nullif(p->>'status', ''), status),
      pago = coalesce((p->>'pago')::boolean, pago),
      forma_pagamento = case when p ? 'forma_pagamento' then nullif(p->>'forma_pagamento', '') else forma_pagamento end,
      observacoes = case when p ? 'observacoes' then nullif(trim(p->>'observacoes'), '') else observacoes end
    where id = ag.id returning * into ag;
  end if;

  -- pacote: ligar, trocar ou desligar
  if p ? 'pacote_id' then
    novo_pac := nullif(p->>'pacote_id', '')::uuid;
    select pacote_id into antigo_pac from pacote_usos where agendamento_id = ag.id;
    if antigo_pac is distinct from novo_pac then
      if antigo_pac is not null then
        delete from pacote_usos where agendamento_id = ag.id;
        update pacotes set sessoes_usadas = greatest(0, sessoes_usadas - 1) where id = antigo_pac;
      end if;
      if novo_pac is not null then
        select * into pk from pacotes where id = novo_pac for update;
        if not found or pk.empresa_id <> ag.empresa_id then raise exception 'Pacote não encontrado.'; end if;
        if pk.cliente_id is distinct from ag.cliente_id then raise exception 'Esse pacote é de outra cliente.'; end if;
        if ag.status <> 'concluido' then raise exception 'Para contar como sessão do pacote, o atendimento precisa estar como Concluído.'; end if;
        if pk.sessoes_usadas >= pk.sessoes_total then
          raise exception 'Esse pacote já está com todas as % sessões usadas. Edite o pacote e aumente o total ou diminua as usadas.', pk.sessoes_total;
        end if;
        insert into pacote_usos (empresa_id, pacote_id, agendamento_id, usado_em) values (ag.empresa_id, pk.id, ag.id, ag.inicio);
        update pacotes set sessoes_usadas = sessoes_usadas + 1, ativo = true where id = pk.id;
      end if;
    end if;
    -- forma "pacote" sem pacote não faz sentido: volta para "a definir"
    update agendamentos set pacote_id = novo_pac,
      forma_pagamento = case when novo_pac is null and forma_pagamento = 'pacote' then null else forma_pagamento end
    where id = ag.id returning * into ag;
  end if;

  return jsonb_build_object('ok', true, 'id', ag.id);
exception
  when exclusion_violation then raise exception 'Já existe outro atendimento nesse dia e horário. Mude a hora ou cancele o outro.';
end $$;

-- 3) Corrigir um pacote
--    p = { descricao, inicio (AAAA-MM-DD), sessoes_total, sessoes_usadas, validade, valor,
--          forma_pagamento, pagamento ('inicio'|'fim'|'sessao'), ativo, servico_id }
create or replace function pacote_corrigir(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pk pacotes; ligados int; n_lanc int; v_total int; v_usadas int; v_valor numeric;
begin
  select * into pk from pacotes where id = p_id for update;
  if not found or not acesso_empresa(pk.empresa_id) then raise exception 'Sem acesso'; end if;
  select count(*) into ligados from pacote_usos where pacote_id = pk.id and agendamento_id is not null;
  v_total := coalesce((p->>'sessoes_total')::int, pk.sessoes_total);
  v_usadas := coalesce((p->>'sessoes_usadas')::int, pk.sessoes_usadas);
  v_valor := coalesce((p->>'valor')::numeric, pk.valor);
  if v_total < 1 or v_total > 200 then raise exception 'O total de sessões precisa ficar entre 1 e 200.'; end if;
  if v_usadas < 0 then raise exception 'Sessões usadas não pode ser negativo.'; end if;
  if v_usadas < ligados then
    raise exception 'Há % atendimento(s) no histórico contando como sessão deste pacote. Para usar menos, desligue o pacote nesses atendimentos.', ligados;
  end if;
  if v_usadas > v_total then raise exception 'As sessões usadas (%) passam do total (%).', v_usadas, v_total; end if;
  if v_valor < 0 then raise exception 'Valor inválido.'; end if;

  update pacotes set
    descricao = coalesce(nullif(trim(p->>'descricao'), ''), descricao),
    criado_em = case when (p->>'inicio') ~ '^\d{4}-\d{2}-\d{2}$' then ((p->>'inicio')::date + time '12:00') at time zone 'America/Sao_Paulo' else criado_em end,
    sessoes_total = v_total, sessoes_usadas = v_usadas, valor = v_valor,
    validade = case when p ? 'validade' then nullif(p->>'validade', '')::date else validade end,
    forma_pagamento = coalesce(nullif(p->>'forma_pagamento', ''), forma_pagamento),
    pagamento = coalesce(nullif(p->>'pagamento', ''), pagamento),
    servico_id = case when p ? 'servico_id' then nullif(p->>'servico_id', '')::uuid else servico_id end,
    ativo = coalesce((p->>'ativo')::boolean, ativo)
  where id = pk.id returning * into pk;

  -- valor mudou: acerta o lançamento único do pacote (pago no início ou no fim)
  select count(*) into n_lanc from financeiro where pacote_id = pk.id and agendamento_id is null and tipo = 'entrada';
  if n_lanc = 1 then
    update financeiro set valor = pk.valor, forma = coalesce(pk.forma_pagamento, forma) where pacote_id = pk.id and agendamento_id is null and tipo = 'entrada';
  end if;
  -- recalcula as sessões "a cada sessão" já lançadas (valor ÷ sessões)
  update agendamentos set forma_pagamento = forma_pagamento where pacote_id = pk.id and status = 'concluido';

  return jsonb_build_object('ok', true, 'lancamentos', n_lanc);
end $$;

-- 4) Lista dos atendimentos que contam em cada pacote (para mostrar no cartão)
create or replace function pacote_sessoes(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pk pacotes;
begin
  select * into pk from pacotes where id = p_id;
  if not found or not acesso_empresa(pk.empresa_id) then raise exception 'Sem acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'servico', a.servico_nome) order by a.inicio)
    from pacote_usos u join agendamentos a on a.id = u.agendamento_id where u.pacote_id = pk.id), '[]'::jsonb);
end $$;

revoke execute on function agendamento_corrigir(uuid, jsonb) from public, anon;
revoke execute on function pacote_corrigir(uuid, jsonb) from public, anon;
revoke execute on function pacote_sessoes(uuid) from public, anon;
grant execute on function agendamento_corrigir(uuid, jsonb) to authenticated;
grant execute on function pacote_corrigir(uuid, jsonb) to authenticated;
grant execute on function pacote_sessoes(uuid) to authenticated;
