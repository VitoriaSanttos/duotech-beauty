-- =====================================================================
-- DuoTech Beauty 1.47 · Meu protocolo de atendimento (PDF para as clientes)
-- =====================================================================
-- empresas.protocolo guarda o que a profissional editou no protocolo
-- (textos, páginas ligadas, dias fechados do calendário, mês e ano).
-- NULO = o recurso não está liberado para o studio (não aparece no "Mais").
-- Para liberar para um studio: update empresas set protocolo = '{}' where slug = '...';
-- Para liberar para todos:     update empresas set protocolo = '{}' where protocolo is null;
alter table empresas add column if not exists protocolo jsonb;

-- Primeiro studio com o recurso: Emília.
update empresas set protocolo = '{}'::jsonb where slug = 'emiliajesus32' and protocolo is null;

-- Proteção: o próprio studio não consegue se liberar (só a DuoTech troca de nulo para '{}').
create or replace function public.fn_empresas_protege()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r jsonb;
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
    new.lancamento := old.lancamento; new.lancamento_em := old.lancamento_em;
    new.agenda_token := old.agenda_token;
    new.areas := old.areas;
    if old.protocolo is null then new.protocolo := null; end if;
  end if;
  select recursos into r from planos where id = new.plano_id;
  r := coalesce(r, '{}'::jsonb);
  if not coalesce((r ->> 'whatsapp_auto')::boolean, false) then new.whatsapp_auto := false; new.ia_ativo := false; end if;
  if not coalesce((r ->> 'sinal')::boolean, false) then new.sinal_modo := 'desligado'; end if;
  if not coalesce((r ->> 'fidelidade')::boolean, false) then new.pontos_ativo := false; end if;
  if not coalesce((r ->> 'vendas')::boolean, false) then new.presente_ativo := false; new.clube_ativo := false; end if;
  if not coalesce((r ->> 'vitrine')::boolean, false) then new.avaliacoes_no_link := false; end if;
  if not coalesce((r ->> 'aparencia')::boolean, false) then new.tema_link := 'classico'; end if;
  return new;
end $function$;

-- Liberado para todos os studios (22/10/2026): os que existem e os novos.
alter table empresas alter column protocolo set default '{}'::jsonb;
update empresas set protocolo = '{}'::jsonb where protocolo is null;
