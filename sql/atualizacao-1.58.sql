-- =====================================================================
-- DuoTech Beauty · atualização 1.58 · Assistente IA que AGENDA pelo WhatsApp
-- Rode no Supabase → SQL Editor. Pode rodar mais de uma vez (idempotente).
--
-- O que muda:
--  1) empresas.ia_agenda: quando ligado (no painel → WhatsApp → Assistente IA),
--     a assistente marca o horário direto na agenda, depois de a cliente
--     confirmar serviço, dia e horário. Desligado = continua mandando o link.
--  2) ia_agendar(): usada SÓ pela função whatsapp-ia (chave service_role).
--     Acha a cliente pelo WhatsApp (ou cadastra), e chama a MESMA regra do
--     link de agendamento (link_agendar): conflito de horário, limite de
--     horários por cliente, sinal, equipe/mesma sala. Nada de regra duplicada.
-- =====================================================================

alter table empresas add column if not exists ia_agenda boolean not null default false;

create or replace function ia_agendar(p_empresa uuid, p_telefone text, p_nome text, p_servico uuid,
                                      p_inicio timestamptz, p_profissional uuid default null, p_obs text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes; wa text := _fone(p_telefone); wa9 text; t text; r jsonb;
begin
  select * into e from empresas where id = p_empresa;
  if e.id is null then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  if length(wa) < 10 then return jsonb_build_object('erro', 'Telefone inválido.'); end if;
  -- celulares antigos chegam sem o 9 (ex.: 16 9999-0000): procura nas duas formas
  wa9 := case when length(wa) = 10 then substr(wa, 1, 2) || '9' || substr(wa, 3) else wa end;

  select * into c from clientes where empresa_id = e.id and whatsapp in (wa, wa9) order by criado_em limit 1;
  if c.id is null then
    insert into clientes (empresa_id, nome, whatsapp, origem)
    values (e.id, coalesce(nullif(left(trim(coalesce(p_nome, '')), 80), ''), 'Cliente do WhatsApp'), wa9, 'link')
    returning * into c;
  end if;

  -- sessão de uso único: a mesma regra do link de agendamento decide tudo
  t := _nova_sessao(e.id, c.id);
  begin
    r := link_agendar(e.slug, t, p_servico, p_inicio, p_obs, null, null, p_profissional);
  exception when others then
    delete from cliente_sessoes where token_hash = encode(digest(t, 'sha256'), 'hex');
    raise;
  end;
  delete from cliente_sessoes where token_hash = encode(digest(t, 'sha256'), 'hex');

  if r ? 'id' then
    update agendamentos set origem = 'whatsapp', canal = 'ia' where id = (r->>'id')::uuid;
    r := r || jsonb_build_object('cliente', c.nome,
      'pix', case when coalesce((r->>'sinal')::numeric, 0) > 0 and e.pix_chave is not null
                  then jsonb_build_object('chave', e.pix_chave, 'nome', e.pix_nome) end);
  end if;
  return r;
end $$;

revoke all on function ia_agendar(uuid, text, text, uuid, timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function ia_agendar(uuid, text, text, uuid, timestamptz, uuid, text) to service_role;
