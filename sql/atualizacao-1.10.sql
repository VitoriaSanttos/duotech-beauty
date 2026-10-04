-- =====================================================================
--  DuoTech Beauty — atualização 1.10
--  Pacotes de sessões + ficha de anamnese (as tabelas já existem desde o schema).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.9.)
-- =====================================================================
set client_min_messages = warning;

create index if not exists pacotes_cliente_idx on pacotes (cliente_id) where ativo;
create index if not exists anamneses_cliente_idx on anamneses (cliente_id);
create unique index if not exists pacote_usos_agendamento_uk on pacote_usos (agendamento_id) where agendamento_id is not null;

-- ---------------------------------------------------------------------
--  Usar uma sessão do pacote num atendimento (chamado ao concluir)
-- ---------------------------------------------------------------------
create or replace function pacote_usar(p_pacote uuid, p_agendamento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p pacotes; ag agendamentos;
begin
  select * into p from pacotes where id = p_pacote for update;
  if not found or not acesso_empresa(p.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into ag from agendamentos where id = p_agendamento and empresa_id = p.empresa_id;
  if not found then return jsonb_build_object('erro', 'Atendimento não encontrado.'); end if;
  if ag.cliente_id is distinct from p.cliente_id then return jsonb_build_object('erro', 'Esse pacote é de outra cliente.'); end if;
  if p.servico_id is not null and p.servico_id is distinct from ag.servico_id then
    return jsonb_build_object('erro', 'Esse pacote é de outro serviço.');
  end if;
  if exists (select 1 from pacote_usos where agendamento_id = ag.id) then return jsonb_build_object('ok', true); end if;
  if not p.ativo or p.sessoes_usadas >= p.sessoes_total then return jsonb_build_object('erro', 'O pacote não tem mais sessões.'); end if;
  if p.validade is not null and p.validade < (now() at time zone 'America/Sao_Paulo')::date then
    return jsonb_build_object('erro', 'O pacote venceu em ' || to_char(p.validade, 'DD/MM/YYYY') || '.');
  end if;
  insert into pacote_usos (empresa_id, pacote_id, agendamento_id) values (p.empresa_id, p.id, ag.id);
  update pacotes set sessoes_usadas = sessoes_usadas + 1 where id = p.id;
  update agendamentos set pacote_id = p.id where id = ag.id;
  return jsonb_build_object('ok', true, 'restam', p.sessoes_total - p.sessoes_usadas - 1);
end $$;

-- Desfez o "concluído" ou excluiu o atendimento: devolve a sessão ao pacote
create or replace function fn_agendamento_pacote() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or (old.status = 'concluido' and new.status <> 'concluido') then
    with apagados as (delete from pacote_usos where agendamento_id = old.id returning pacote_id)
    update pacotes p set sessoes_usadas = greatest(0, p.sessoes_usadas - 1) from apagados a where p.id = a.pacote_id;
    if tg_op = 'DELETE' then return old; end if;
    new.pacote_id := null;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists trg_agendamento_pacote on agendamentos;
create trigger trg_agendamento_pacote before update of status or delete on agendamentos
  for each row execute function fn_agendamento_pacote();

revoke execute on function pacote_usar(uuid, uuid) from public, anon;
grant execute on function pacote_usar(uuid, uuid) to authenticated;
