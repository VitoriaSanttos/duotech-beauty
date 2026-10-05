-- =====================================================================
--  DuoTech Beauty — atualização 1.15
--  Horário fixo (série de agendamentos) · Painel de saúde dos studios (/super)
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.14.)
-- =====================================================================
set client_min_messages = warning;

-- horário fixo: os agendamentos repetidos ficam ligados pela mesma série
alter table agendamentos add column if not exists serie_id uuid;
create index if not exists agendamentos_serie_idx on agendamentos (serie_id) where serie_id is not null;

-- ---------------------------------------------------------------------
--  Painel de saúde: como cada studio está usando o sistema (só a DuoTech vê)
-- ---------------------------------------------------------------------
create or replace function saude_plataforma() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'nome', e.nome, 'slug', e.slug, 'profissional', e.profissional, 'whatsapp', e.whatsapp,
      'plano', e.plano_id, 'situacao', e.situacao, 'teste_ate', e.teste_ate, 'pago_ate', e.pago_ate,
      'criado_em', e.criado_em, 'lancamento', e.lancamento,
      'ultimo_login', (select max(u.last_sign_in_at) from perfis p join auth.users u on u.id = p.id where p.empresa_id = e.id),
      'ag_7d', (select count(*) from agendamentos a where a.empresa_id = e.id and a.criado_em > now() - interval '7 days'),
      'ag_30d', (select count(*) from agendamentos a where a.empresa_id = e.id and a.criado_em > now() - interval '30 days'),
      'link_30d', (select count(*) from agendamentos a where a.empresa_id = e.id and a.origem = 'link' and a.criado_em > now() - interval '30 days'),
      'link_total', (select count(*) from agendamentos a where a.empresa_id = e.id and a.origem = 'link'),
      'ultimo_ag', (select max(a.criado_em) from agendamentos a where a.empresa_id = e.id),
      'feitos_30d', (select count(*) from agendamentos a where a.empresa_id = e.id and a.status = 'concluido' and a.inicio > now() - interval '30 days'),
      'clientes', (select count(*) from clientes c where c.empresa_id = e.id),
      'servicos', (select count(*) from servicos s where s.empresa_id = e.id and s.ativo),
      'tem_pix', coalesce(trim(e.pix_chave), '') <> '',
      'tem_logo', e.logo_url is not null or e.foto_url is not null,
      'avisos', (select count(*) from push_inscricoes pi where pi.empresa_id = e.id)
    ) order by e.criado_em desc)
    from empresas e), '[]'::jsonb);
end $$;
revoke execute on function saude_plataforma() from public, anon;
grant execute on function saude_plataforma() to authenticated;
