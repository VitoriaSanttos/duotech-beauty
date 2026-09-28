-- =====================================================================
--  DuoTech Beauty — atualização 1.8
--  Página de lançamento (seusite.com) + captura de interessadas
--  NÃO apaga nada. Pode rodar mais de uma vez.  (Rode antes a 1.4 a 1.7.)
-- =====================================================================
set client_min_messages = warning;

-- studio de exemplo que aparece no botão "Ver um studio de exemplo"
alter table plataforma_config add column if not exists demo_slug text;

create table if not exists leads (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  whatsapp    text not null,
  instagram   text,
  cidade      text,
  area        text,                 -- sobrancelha, unhas, cílios, laser, estética, outro
  como_agenda text,                 -- whatsapp, caderno, outro app, ...
  mensagem    text,
  origem      text,                 -- ?origem=instagram / utm_source
  status      text not null default 'nova'
              check (status in ('nova', 'contatada', 'demonstracao', 'teste', 'assinou', 'perdida')),
  obs         text,
  empresa_id  uuid references empresas(id) on delete set null,   -- quando virou studio
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists leads_whatsapp on leads (whatsapp);
alter table leads enable row level security;
drop policy if exists leads_super on leads;
create policy leads_super on leads for all to authenticated using (sou_super()) with check (sou_super());

-- o que a página pública precisa (sem login)
create or replace function pagina_publica() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; usadas int; b planos; p planos;
begin
  select * into cfg from plataforma_config where id = 1;
  select count(*) into usadas from empresas where lancamento;
  select * into b from planos where id = 'basico';
  select * into p from planos where id = 'pro';
  return jsonb_build_object(
    'whatsapp', cfg.whatsapp, 'demo_slug', cfg.demo_slug,
    'basico', jsonb_build_object('preco', b.preco, 'preco_anual', b.preco_anual),
    'pro', jsonb_build_object('preco', p.preco, 'liberado', coalesce(cfg.pro_liberado, false)),
    'oferta', case when coalesce(cfg.lanc_ativo, false) and cfg.lanc_vagas > usadas then jsonb_build_object(
      'preco', cfg.lanc_preco, 'meses', cfg.lanc_meses, 'vagas_restantes', cfg.lanc_vagas - usadas, 'vagas', cfg.lanc_vagas) else null end
  );
end $$;

-- formulário da página: grava (ou atualiza, se o WhatsApp já existe)
create or replace function registrar_lead(p_nome text, p_whatsapp text, p_instagram text default null, p_cidade text default null,
  p_area text default null, p_como_agenda text default null, p_mensagem text default null, p_origem text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := _fone(p_whatsapp);
begin
  if length(coalesce(trim(p_nome), '')) < 2 then return jsonb_build_object('erro', 'Conte seu nome, por favor.'); end if;
  if length(tel) not between 10 and 11 then return jsonb_build_object('erro', 'Informe seu WhatsApp com DDD.'); end if;
  if (select count(*) from leads where criado_em > now() - interval '1 hour') > 60 then   -- proteção contra robôs
    return jsonb_build_object('erro', 'Muitos cadastros agora. Tente de novo em alguns minutos ou chame no WhatsApp.');
  end if;
  insert into leads (nome, whatsapp, instagram, cidade, area, como_agenda, mensagem, origem)
  values (left(trim(p_nome), 80), tel, nullif(left(replace(trim(coalesce(p_instagram, '')), '@', ''), 60), ''),
          nullif(left(trim(coalesce(p_cidade, '')), 80), ''), nullif(left(p_area, 40), ''), nullif(left(p_como_agenda, 40), ''),
          nullif(left(trim(coalesce(p_mensagem, '')), 500), ''), nullif(left(p_origem, 60), ''))
  on conflict (whatsapp) do update set
    nome = excluded.nome, instagram = coalesce(excluded.instagram, leads.instagram), cidade = coalesce(excluded.cidade, leads.cidade),
    area = coalesce(excluded.area, leads.area), como_agenda = coalesce(excluded.como_agenda, leads.como_agenda),
    mensagem = coalesce(excluded.mensagem, leads.mensagem), atualizado_em = now(),
    status = case when leads.status in ('perdida') then 'nova' else leads.status end;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function pagina_publica(), registrar_lead(text, text, text, text, text, text, text, text) from public;
grant execute on function pagina_publica(), registrar_lead(text, text, text, text, text, text, text, text) to anon, authenticated;

-- FIM da atualização 1.8
