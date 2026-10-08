-- =====================================================================
--  DuoTech Beauty — atualização 1.30
--  Avaliação em 1 toque: depois do atendimento a profissional manda um
--  link no WhatsApp e a cliente avalia sem entrar na conta. A avaliação
--  aparece no link de agendamento (Vitrine → Avaliações controla).
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.29.)
-- =====================================================================
set client_min_messages = warning;

-- cada atendimento tem um código secreto para o link de avaliação
alter table agendamentos add column if not exists avaliar_token text;
update agendamentos set avaliar_token = encode(extensions.gen_random_bytes(9), 'hex') where avaliar_token is null;
alter table agendamentos alter column avaliar_token set default encode(extensions.gen_random_bytes(9), 'hex');

-- o que a tela de avaliação mostra (sem login: só com o código do link)
create or replace function avaliacao_ver(p_slug text, p_agendamento uuid, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; a agendamentos; v avaliacoes; nome text;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into a from agendamentos where id = p_agendamento and empresa_id = e.id
    and avaliar_token is not null and avaliar_token = p_token;
  if not found then return jsonb_build_object('erro', 'Link de avaliação inválido.'); end if;
  if a.status <> 'concluido' then return jsonb_build_object('erro', 'Esse atendimento ainda não foi concluído.'); end if;
  select split_part(coalesce(c.nome, ''), ' ', 1) into nome from clientes c where c.id = a.cliente_id;
  select * into v from avaliacoes where agendamento_id = a.id;
  return jsonb_build_object('ok', true, 'nome', nullif(nome, ''), 'servico', a.servico_nome, 'inicio', a.inicio,
    'nota', v.nota, 'comentario', v.comentario);
end $$;

-- a cliente avaliou pelo link (pode corrigir a nota depois pelo mesmo link)
create or replace function avaliar_por_link(p_slug text, p_agendamento uuid, p_token text, p_nota int, p_comentario text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; a agendamentos; nome text;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into a from agendamentos where id = p_agendamento and empresa_id = e.id
    and avaliar_token is not null and avaliar_token = p_token and status = 'concluido';
  if not found then return jsonb_build_object('erro', 'Link de avaliação inválido.'); end if;
  if p_nota is null or p_nota not between 1 and 5 then return jsonb_build_object('erro', 'Escolha de 1 a 5 estrelas.'); end if;
  select c.nome into nome from clientes c where c.id = a.cliente_id;
  insert into avaliacoes (empresa_id, agendamento_id, cliente_id, nome, servico, nota, comentario)
  values (e.id, a.id, a.cliente_id, nome, a.servico_nome, p_nota, nullif(left(trim(coalesce(p_comentario, '')), 500), ''))
  on conflict (agendamento_id) do update set nota = excluded.nota, comentario = excluded.comentario, criado_em = now();
  return jsonb_build_object('ok', true, 'google_url', case when p_nota >= 4 then e.google_avaliacao_url end);
end $$;

revoke execute on function avaliacao_ver(text, uuid, text), avaliar_por_link(text, uuid, text, int, text) from public;
grant execute on function avaliacao_ver(text, uuid, text), avaliar_por_link(text, uuid, text, int, text) to anon, authenticated;
