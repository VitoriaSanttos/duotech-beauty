-- =====================================================================
--  DuoTech Beauty 1.53 · Orientações do procedimento
-- =====================================================================
-- Cada serviço pode ter as ORIENTAÇÕES para a cliente (ex.: alisamento
-- científico: "Não lave o cabelo por 72 horas", "Não prenda o cabelo"...).
-- A profissional escreve em Serviços ou no Painel Cabelo e pode mudar quando
-- quiser. Elas aparecem:
--   • no link de agendamento, assim que a cliente escolhe o procedimento
--     (ela marca "Li as orientações" antes de confirmar);
--   • na tela "Agendado!" e no evento salvo na agenda do celular;
--   • nas mensagens de confirmação e lembrete (manuais e automáticas).
-- Pode rodar de novo sem problema.
-- =====================================================================

alter table servicos add column if not exists orientacoes text;
alter table servicos drop constraint if exists servicos_orientacoes_check;
alter table servicos add constraint servicos_orientacoes_check check (orientacoes is null or length(orientacoes) <= 1500);

-- link de agendamento: cada serviço passa a levar as orientações
do $$
declare d text;
begin
  d := pg_get_functiondef('public.link_studio(text)'::regprocedure);
  if position('''orientacoes''' in d) = 0 then
    d := replace(d, '''foto_url'', s.foto_url,', '''foto_url'', s.foto_url, ''orientacoes'', nullif(trim(s.orientacoes), ''''),');
    if position('''orientacoes''' in d) = 0 then raise exception 'link_studio: ponto de inserção não encontrado'; end if;
    execute d;
  end if;
end $$;

-- texto das orientações para as mensagens automáticas (confirmação e lembrete da véspera)
create or replace function _orientacoes_msg(p_tipo text, p_ag agendamentos)
returns text language sql stable set search_path = public as $$
  select case when p_tipo in ('confirmacao', 'lembrete') then coalesce((
    select E'\n\n📋 *Orientações para o seu ' || s.nome || E':*\n' || trim(s.orientacoes)
    from servicos s where s.id = p_ag.servico_id and nullif(trim(s.orientacoes), '') is not null), '') else '' end
$$;
revoke all on function _orientacoes_msg(text, agendamentos) from public, anon, authenticated;
grant execute on function _orientacoes_msg(text, agendamentos) to service_role;

-- mensagens automáticas: acrescenta as orientações ao texto da confirmação e do lembrete
do $$
declare d text;
begin
  d := pg_get_functiondef('public.mensagens_pendentes(uuid, boolean, text)'::regprocedure);
  if position('_orientacoes_msg' in d) = 0 then
    d := replace(d, 'x.ga, link)) order by i.ordem', 'x.ga, link) || _orientacoes_msg(i.tipo, x.ga)) order by i.ordem');
    if position('_orientacoes_msg' in d) = 0 then raise exception 'mensagens_pendentes: ponto de inserção não encontrado'; end if;
    execute d;
  end if;
end $$;
