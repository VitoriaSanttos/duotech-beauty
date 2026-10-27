-- =====================================================================
--  DuoTech Beauty 1.52 · Gerar stories: de onde veio o agendamento
-- =====================================================================
-- O "Copiar link para a figurinha" (Mais → Gerar stories) entrega o link
-- com ?origem=story. O link de agendamento guarda essa origem e, depois que
-- a cliente marca, grava em agendamentos.canal. Assim a tela de stories
-- mostra quantos agendamentos vieram do story no mês.
-- Pode rodar de novo sem problema.
-- =====================================================================

alter table agendamentos add column if not exists canal text;
do $$ begin
  alter table agendamentos add constraint agendamentos_canal_ok check (canal is null or canal ~ '^[a-z0-9_-]{1,20}$');
exception when duplicate_object then null; end $$;

-- link_canal: chamado pelo link logo depois de marcar. Só grava no horário
-- da própria cliente (conta logada), feito pelo link nos últimos 30 minutos
-- e que ainda não tem canal.
create or replace function link_canal(p_slug text, p_token text, p_agendamento uuid, p_canal text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e empresas; c clientes;
begin
  if p_canal is null or p_canal !~ '^[a-z0-9_-]{1,20}$' then return jsonb_build_object('erro', 'Origem inválida.'); end if;
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre na sua conta.'); end if;
  update agendamentos set canal = p_canal
   where id = p_agendamento and empresa_id = e.id and cliente_id = c.id and origem = 'link'
     and canal is null and criado_em > now() - interval '30 minutes';
  return jsonb_build_object('ok', found);
end $$;
revoke execute on function link_canal(text, text, uuid, text) from public;
grant execute on function link_canal(text, text, uuid, text) to anon, authenticated;
