-- =====================================================================
-- DuoTech Beauty · atualização 1.63 · Lista de espera de Portugal (/pt)
-- Rode no Supabase → SQL Editor. Pode rodar mais de uma vez. NÃO apaga dados.
--
-- A página /pt guarda as interessadas de Portugal em "Interessadas" (leads),
-- com origem "portugal". O telemóvel de Portugal tem 9 dígitos e é guardado
-- com o 351 na frente (ex.: 351912345678), assim o botão do WhatsApp no
-- /super já abre a conversa certa. Os números do Brasil continuam iguais.
-- =====================================================================

create or replace function public.registrar_lead(p_nome text, p_whatsapp text, p_instagram text default null, p_cidade text default null,
  p_area text default null, p_como_agenda text default null, p_mensagem text default null, p_origem text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare tel text := _fone(p_whatsapp);
begin
  if length(coalesce(trim(p_nome), '')) < 2 then return jsonb_build_object('erro', 'Conte seu nome, por favor.'); end if;
  -- Brasil: DDD + número (10 ou 11 dígitos). Portugal: 351 + 9 dígitos começando por 9 (telemóvel) ou 2 (fixo).
  if not (length(tel) between 10 and 11 or tel ~ '^351[29][0-9]{8}$') then
    return jsonb_build_object('erro', case when coalesce(p_origem, '') like 'portugal%'
      then 'Indique o seu telemóvel com 9 dígitos.' else 'Informe seu WhatsApp com DDD.' end);
  end if;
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
    mensagem = coalesce(excluded.mensagem, leads.mensagem), origem = coalesce(leads.origem, excluded.origem), atualizado_em = now(),
    status = case when leads.status in ('perdida') then 'nova' else leads.status end;
  return jsonb_build_object('ok', true);
end $function$;

-- ---------------------------------------------------------------------
-- Studio de Portugal (fuso Europe/Lisbon): a cliente cria a conta no link
-- com o telemóvel de Portugal (351 + 9 dígitos). Só ACRESCENTA esse formato;
-- os números do Brasil (DDD + número) continuam iguais.
-- ---------------------------------------------------------------------
create or replace function public.cliente_cadastrar(p_slug text, p_nome text, p_whatsapp text, p_senha text, p_nascimento date default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare e empresas; c clientes; wa text := _fone(p_whatsapp);
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then return jsonb_build_object('erro', 'Digite seu nome.'); end if;
  if not (length(wa) in (10, 11) or wa ~ '^351[29][0-9]{8}$') then
    return jsonb_build_object('erro', case when e.fuso in ('Europe/Lisbon', 'Atlantic/Madeira', 'Atlantic/Azores')
      then 'Telemóvel inválido. Use os 9 dígitos.' else 'WhatsApp inválido. Use DDD + número.' end);
  end if;
  if length(coalesce(p_senha, '')) < 4 then return jsonb_build_object('erro', 'A senha precisa ter pelo menos 4 caracteres.'); end if;

  select * into c from clientes where empresa_id = e.id and whatsapp = wa;
  if found and c.senha_hash is not null then
    return jsonb_build_object('erro', 'Esse WhatsApp já tem conta. Toque em "Já tenho conta" e entre com sua senha.', 'tem_conta', true);
  end if;
  if found then
    update clientes set senha_hash = crypt(p_senha, gen_salt('bf')),
      nome = case when length(trim(nome)) < 2 then trim(p_nome) else nome end,
      nascimento = coalesce(nascimento, p_nascimento), tentativas = 0, bloqueado_ate = null
    where id = c.id returning * into c;
  else
    insert into clientes (empresa_id, nome, whatsapp, nascimento, origem, senha_hash)
    values (e.id, trim(p_nome), wa, p_nascimento, 'link', crypt(p_senha, gen_salt('bf'))) returning * into c;
  end if;
  return jsonb_build_object('token', _nova_sessao(e.id, c.id), 'nome', c.nome, 'whatsapp', c.whatsapp);
end $function$;

-- ---------------------------------------------------------------------
-- CRM de Portugal (/super → Portugal): data do próximo contacto de cada
-- interessada e o investimento em anúncios (para o custo por inscrita).
-- Só ACRESCENTA colunas; não apaga nem muda dados.
-- ---------------------------------------------------------------------
alter table public.leads add column if not exists proximo_contato date;
alter table public.plataforma_config add column if not exists pt_investimento numeric not null default 0;
alter table public.plataforma_config add column if not exists pt_meta_pilotos integer not null default 10;

-- ---------------------------------------------------------------------
-- Studio de exemplo de Portugal: a página /pt mostra o botão "Ver um exemplo"
-- quando o endereço está preenchido em /super → Meu Pix e planos.
-- ---------------------------------------------------------------------
alter table public.plataforma_config add column if not exists pt_demo_slug text;
-- pagina_publica() passa a devolver também 'demo_slug_pt' (mesma função de antes + esse campo).
