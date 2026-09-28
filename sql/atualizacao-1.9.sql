-- =====================================================================
--  DuoTech Beauty — atualização 1.9 (SEGURANÇA)
--  Correções da auditoria de 27/09/2026. NÃO apaga dados de clientes.
--  Pode rodar mais de uma vez.  (Rode antes a 1.4 até a 1.8.)
-- =====================================================================
set client_min_messages = warning;

-- =====================================================================
--  1. CONTA DA CLIENTE NO LINK
-- =====================================================================
-- [ALTA] Ninguém mais "assume" a conta de uma cliente cadastrada no balcão só sabendo o WhatsApp dela.
--        Quem já é cliente sem senha precisa pedir a senha ao studio (botão "Senha do link" na agenda/ficha).
create or replace function cliente_cadastrar(p_slug text, p_nome text, p_whatsapp text, p_senha text, p_nascimento date default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes; wa text := _fone(p_whatsapp);
begin
  e := _empresa_link(p_slug);
  if e.id is null then return jsonb_build_object('erro', 'Agenda online indisponível no momento.'); end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then return jsonb_build_object('erro', 'Digite seu nome.'); end if;
  if length(wa) not in (10, 11) then return jsonb_build_object('erro', 'WhatsApp inválido. Use DDD + número.'); end if;
  if length(coalesce(p_senha, '')) < 6 then return jsonb_build_object('erro', 'A senha precisa ter pelo menos 6 caracteres.'); end if;

  select * into c from clientes where empresa_id = e.id and whatsapp = wa;
  if found and c.senha_hash is not null then
    return jsonb_build_object('erro', 'Esse WhatsApp já tem conta. Toque em "Já tenho conta" e entre com sua senha.', 'tem_conta', true);
  end if;
  if found then
    return jsonb_build_object('erro', 'Você já é cliente do studio! 💖 Para sua segurança, peça sua senha de acesso pelo WhatsApp do studio.',
                              'pedir_senha', true);
  end if;
  insert into clientes (empresa_id, nome, whatsapp, nascimento, origem, senha_hash)
  values (e.id, left(trim(p_nome), 80), wa, p_nascimento, 'link', crypt(p_senha, gen_salt('bf'))) returning * into c;
  return jsonb_build_object('token', _nova_sessao(e.id, c.id), 'nome', c.nome, 'whatsapp', c.whatsapp);
end $$;

-- [MÉDIA] Entrar: mesma mensagem para "não existe" e "senha errada"; bloqueio que cresce a cada 5 erros (15 min → até 4 h)
create or replace function cliente_entrar(p_slug text, p_whatsapp text, p_senha text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes; wa text := _fone(p_whatsapp); n int;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  select * into c from clientes where empresa_id = e.id and whatsapp = wa;
  if not found or c.senha_hash is null then
    perform crypt(coalesce(p_senha, ''), gen_salt('bf'));          -- mesmo tempo de resposta
    return jsonb_build_object('erro', 'WhatsApp ou senha incorretos. Primeira vez? Toque em "Primeira vez".');
  end if;
  if c.bloqueado_ate is not null and c.bloqueado_ate > now() then
    return jsonb_build_object('erro', 'Muitas tentativas. Aguarde um pouco ou peça uma senha nova ao studio.');
  end if;
  if c.senha_hash <> crypt(coalesce(p_senha, ''), c.senha_hash) then
    n := c.tentativas + 1;
    update clientes set tentativas = n,
      bloqueado_ate = case when n % 5 = 0 then now() + make_interval(mins => least(15 * power(2, n / 5 - 1)::int, 240)) else bloqueado_ate end
    where id = c.id;
    return jsonb_build_object('erro', 'WhatsApp ou senha incorretos. Esqueceu? Peça uma senha nova ao studio.');
  end if;
  update clientes set tentativas = 0, bloqueado_ate = null where id = c.id;
  return jsonb_build_object('token', _nova_sessao(e.id, c.id), 'nome', c.nome, 'whatsapp', c.whatsapp);
end $$;

-- trocar senha: mínimo 6 e derruba as outras sessões abertas
create or replace function cliente_trocar_senha(p_slug text, p_token text, p_atual text, p_nova text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  if c.senha_hash <> crypt(coalesce(p_atual, ''), c.senha_hash) then return jsonb_build_object('erro', 'Senha atual incorreta.'); end if;
  if length(coalesce(p_nova, '')) < 6 then return jsonb_build_object('erro', 'A senha nova precisa ter pelo menos 6 caracteres.'); end if;
  update clientes set senha_hash = crypt(p_nova, gen_salt('bf')) where id = c.id;
  delete from cliente_sessoes where cliente_id = c.id and token_hash <> encode(digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end $$;

-- senha provisória que o studio manda: aleatório de verdade (antes era random())
create or replace function studio_senha_cliente(p_cliente uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c clientes; senha text := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  select * into c from clientes where id = p_cliente;
  if not found or not acesso_empresa(c.empresa_id) then raise exception 'Sem acesso'; end if;
  update clientes set senha_hash = crypt(senha, gen_salt('bf')), tentativas = 0, bloqueado_ate = null where id = c.id;
  delete from cliente_sessoes where cliente_id = c.id;
  return senha;
end $$;

-- sessões da cliente: 90 dias (antes 180)
alter table cliente_sessoes alter column expira set default now() + interval '90 days';
update cliente_sessoes set expira = least(expira, now() + interval '90 days');

-- =====================================================================
--  2. CÓDIGOS (vales e vale-presente) com gerador seguro
-- =====================================================================
create or replace function _codigo(n int) returns text
language sql volatile set search_path = public, extensions as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '' order by i)
  from (select gen_random_bytes(n) b) x, generate_series(0, n - 1) i;
$$;
create or replace function _codigo_vale() returns text
language sql volatile set search_path = public, extensions as $$ select _codigo(6) $$;

-- [BAIXA] vale-presente: código de 10 caracteres (impossível de adivinhar) e limite por studio
create or replace function link_presente_criar(p_slug text, p_tipo text, p_valor numeric, p_servico uuid,
  p_de_nome text, p_de_whatsapp text, p_para_nome text, p_mensagem text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e empresas; s servicos; v numeric; cod text; novo presentes; tel text := _fone(p_de_whatsapp);
begin
  e := _empresa_link(p_slug);
  if e.id is null or not e.presente_ativo or coalesce(trim(e.pix_chave), '') = '' then
    return jsonb_build_object('erro', 'Vale-presente indisponível no momento.');
  end if;
  if length(tel) < 10 then return jsonb_build_object('erro', 'Informe seu WhatsApp com DDD.'); end if;
  if coalesce(trim(p_de_nome), '') = '' or coalesce(trim(p_para_nome), '') = '' then
    return jsonb_build_object('erro', 'Preencha o seu nome e o nome de quem vai ganhar.');
  end if;
  if (select count(*) from presentes where empresa_id = e.id and de_whatsapp = tel and status = 'aguardando'
       and criado_em > now() - interval '1 day') >= 5
     or (select count(*) from presentes where empresa_id = e.id and status = 'aguardando' and criado_em > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('erro', 'Muitos pedidos agora. Tente mais tarde ou fale com o studio.');
  end if;
  if p_tipo = 'servico' then
    select * into s from servicos where id = p_servico and empresa_id = e.id and ativo and aparece_no_link;
    if not found then return jsonb_build_object('erro', 'Serviço indisponível.'); end if;
    v := s.preco;
  else
    if not exists (select 1 from jsonb_array_elements_text(e.presente_valores) x where x::numeric = p_valor) then
      return jsonb_build_object('erro', 'Escolha um dos valores do vale.');
    end if;
    v := p_valor;
  end if;
  loop
    cod := _codigo(10);
    exit when not exists (select 1 from presentes where empresa_id = e.id and codigo = cod);
  end loop;
  insert into presentes (empresa_id, codigo, tipo, valor, servico_id, servico_nome, de_nome, de_whatsapp, para_nome, mensagem, validade)
  values (e.id, cod, case when p_tipo = 'servico' then 'servico' else 'valor' end, v, s.id, s.nome,
          left(trim(p_de_nome), 80), tel, left(trim(p_para_nome), 80), nullif(left(trim(coalesce(p_mensagem, '')), 300), ''),
          _hoje(e.fuso) + e.presente_validade_dias)
  returning * into novo;
  return jsonb_build_object('ok', true, 'codigo', novo.codigo, 'valor', novo.valor, 'id', novo.id);
end $$;
alter table presentes drop constraint if exists presentes_codigo_check;
alter table presentes add constraint presentes_codigo_check check (codigo ~ '^[A-Z0-9]{6,12}$');

-- =====================================================================
--  3. UM STUDIO NÃO MEXE NOS DADOS DO OUTRO (referências cruzadas)
-- =====================================================================
-- [MÉDIA] Toda linha que aponta para cliente/serviço/agendamento/produto/plano precisa ser do MESMO studio.
create or replace function fn_mesmo_studio() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); par text[]; ok int;
begin
  foreach par slice 1 in array array[
    ['servico_id', 'servicos'], ['cliente_id', 'clientes'], ['agendamento_id', 'agendamentos'], ['produto_id', 'produtos'],
    ['assinatura_id', 'clube_assinaturas'], ['pacote_id', 'pacotes'], ['recompensa_id', 'recompensas'],
    ['clube_assinatura_id', 'clube_assinaturas'], ['presente_id', 'presentes'], ['estoque_mov_id', 'estoque_mov']]
  loop
    if j ? par[1] and j ->> par[1] is not null then
      ok := null;
      execute format('select 1 from %I where id = $1 and empresa_id = $2', par[2]) into ok using (j ->> par[1])::uuid, new.empresa_id;
      if ok is null then raise exception 'Registro de outro studio (%).', par[1]; end if;
    end if;
  end loop;
  if tg_table_name = 'clube_assinaturas'
     and not exists (select 1 from clube_planos where id = (j ->> 'plano_id')::uuid and empresa_id = new.empresa_id) then
    raise exception 'Plano de outro studio.';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['servico_produtos','pontos_mov','vales','clube_assinaturas','clube_usos','avaliacoes','estoque_mov',
                           'relampago','galeria','presentes','cliente_fotos','anamneses','pacotes','pacote_usos','lista_espera',
                           'fidelidade','financeiro'] loop
    execute format('drop trigger if exists trg_mesmo_studio on %I', t);
    execute format('create trigger trg_mesmo_studio before insert or update on %I for each row execute function fn_mesmo_studio()', t);
  end loop;
end $$;

-- baixa no estoque só com produtos do próprio studio
create or replace function fn_agendamento_estoque() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status is distinct from 'concluido') and new.servico_id is not null then
    insert into estoque_mov (empresa_id, produto_id, tipo, qtd, obs, agendamento_id)
    select new.empresa_id, sp.produto_id, 'consumo', sp.qtd, new.servico_nome, new.id
      from servico_produtos sp join produtos p on p.id = sp.produto_id and p.ativo and p.empresa_id = new.empresa_id
     where sp.servico_id = new.servico_id and sp.empresa_id = new.empresa_id;
  elsif tg_op = 'UPDATE' and old.status = 'concluido' and new.status <> 'concluido' then
    delete from estoque_mov where agendamento_id = new.id and tipo = 'consumo';
    delete from clube_usos where agendamento_id = new.id;
  end if;
  return new;
end $$;

-- saldo de pontos só conta movimentos do studio da cliente
create or replace function saldo_pontos(p_cliente uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(m.pontos), 0)::int from pontos_mov m join clientes c on c.id = m.cliente_id and c.empresa_id = m.empresa_id
  where m.cliente_id = p_cliente;
$$;

-- =====================================================================
--  4. PLANO E PAGAMENTO
-- =====================================================================
-- [MÉDIA] Subir para o Pro só depois do pagamento confirmado (no teste grátis continua livre)
alter table empresas add column if not exists plano_desejado text references planos(id);

create or replace function escolher_plano(p_plano text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; atual planos; novo planos; em_teste boolean;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into novo from planos where id = p_plano and ativo;
  if not found then raise exception 'Plano inválido'; end if;
  if p_plano = 'pro' and not coalesce((select pro_liberado from plataforma_config where id = 1), false) then
    raise exception 'O plano Pro chega em breve. Por enquanto, escolha o Básico.';
  end if;
  select * into e from empresas where id = eid;
  select * into atual from planos where id = e.plano_id;
  em_teste := e.situacao = 'teste' and e.teste_ate >= (now() at time zone 'America/Sao_Paulo')::date;
  perform set_config('duotech.liberar', '1', true);
  if em_teste or novo.preco <= atual.preco then          -- teste grátis ou plano mais barato: troca na hora
    update empresas set plano_id = p_plano, plano_desejado = null where id = eid;
    return jsonb_build_object('ok', true, 'plano', p_plano);
  end if;
  update empresas set plano_desejado = p_plano where id = eid;   -- mais caro: vale quando o pagamento for confirmado
  return jsonb_build_object('ok', true, 'plano', e.plano_id, 'pendente', p_plano);
end $$;

create or replace function _preco_mensal(e empresas) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg plataforma_config; p planos; pagos int := 0; alvo text := coalesce(e.plano_desejado, e.plano_id);
begin
  select * into cfg from plataforma_config where id = 1;
  select * into p from planos where id = alvo;
  if e.lancamento and alvo = 'basico' then
    select count(*) into pagos from faturas where empresa_id = e.id and lancamento and status = 'paga';
    if pagos < cfg.lanc_meses then
      return jsonb_build_object('valor', cfg.lanc_preco, 'lancamento', true, 'restantes', cfg.lanc_meses - pagos, 'normal', p.preco);
    end if;
  end if;
  return jsonb_build_object('valor', p.preco, 'lancamento', false, 'restantes', 0, 'normal', p.preco);
end $$;

-- [BAIXA] "Já paguei" não pode ser repetido logo depois de um pagamento recusado (liberava mais dias sem pagar)
create or replace function informar_pagamento(p_ciclo text default 'mensal') returns faturas
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; p planos; f faturas; cfg plataforma_config; pm jsonb; anual boolean;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into p from planos where id = coalesce(e.plano_desejado, e.plano_id);
  select * into cfg from plataforma_config where id = 1;
  select * into f from faturas where empresa_id = eid and status = 'em_analise' order by criado_em desc limit 1;
  if found then return f; end if;
  if exists (select 1 from faturas where empresa_id = eid and status = 'recusada' and criado_em > now() - interval '3 days') then
    raise exception 'Seu último pagamento não foi confirmado. Fale com a DuoTech pelo WhatsApp.';
  end if;
  anual := p_ciclo = 'anual';
  pm := _preco_mensal(e);
  insert into faturas (empresa_id, plano_id, ciclo, valor, vencimento, forma, status, lancamento)
  values (eid, p.id, case when anual then 'anual' else 'mensal' end,
          case when anual then coalesce(p.preco_anual, p.preco * 12) else (pm ->> 'valor')::numeric end,
          coalesce(e.pago_ate, e.teste_ate, current_date), 'pix', 'em_analise',
          not anual and (pm ->> 'lancamento')::boolean)
  returning * into f;
  perform set_config('duotech.liberar', '1', true);
  update empresas set analise_ate = current_date + cfg.analise_dias where id = eid;
  return f;
end $$;

create or replace function confirmar_pagamento(p_fatura uuid, p_recebido boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f faturas; e empresas; base date;
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  select * into f from faturas where id = p_fatura;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  select * into e from empresas where id = f.empresa_id;
  if p_recebido then
    base := greatest(coalesce(e.pago_ate, current_date), current_date);
    if e.situacao = 'teste' then base := greatest(e.teste_ate, current_date); end if;
    update faturas set status = 'paga', pago_em = now() where id = f.id;
    update empresas set situacao = 'ativa', analise_ate = null, plano_id = coalesce(f.plano_id, plano_id),
      plano_desejado = case when plano_desejado = f.plano_id then null else plano_desejado end,
      pago_ate = base + case when f.ciclo = 'anual' then interval '1 year' else interval '1 month' end
    where id = e.id;
  else
    update faturas set status = 'recusada' where id = f.id;
    update empresas set analise_ate = null where id = e.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  5. PROTEÇÃO DOS CAMPOS DO STUDIO + validação de links, cores e fotos
-- =====================================================================
create or replace function fn_empresas_protege() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
    new.lancamento := old.lancamento; new.lancamento_em := old.lancamento_em;
    new.agenda_token := old.agenda_token; new.plano_desejado := old.plano_desejado;
  end if;
  if not coalesce((select (recursos ->> 'whatsapp_auto')::boolean from planos where id = new.plano_id), false) then
    new.whatsapp_auto := false; new.ia_ativo := false;
  end if;
  return new;
end $$;

-- suas anotações sobre o studio saem da tabela que a dona do studio consegue ler
create table if not exists empresas_notas (
  empresa_id  uuid primary key references empresas(id) on delete cascade,
  obs         text,
  atualizado_em timestamptz not null default now()
);
alter table empresas_notas enable row level security;
drop policy if exists empresas_notas_super on empresas_notas;
create policy empresas_notas_super on empresas_notas for all to authenticated using (sou_super()) with check (sou_super());
insert into empresas_notas (empresa_id, obs) select id, obs_duotech from empresas where coalesce(obs_duotech, '') <> ''
  on conflict (empresa_id) do update set obs = excluded.obs;
create or replace function fn_empresas_nota() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.obs_duotech, '') <> '' then
    insert into empresas_notas (empresa_id, obs) values (new.id, new.obs_duotech)
      on conflict (empresa_id) do update set obs = excluded.obs, atualizado_em = now();
    update empresas set obs_duotech = null where id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists trg_empresas_nota on empresas;
create trigger trg_empresas_nota after insert or update of obs_duotech on empresas for each row execute function fn_empresas_nota();
update empresas set obs_duotech = null where obs_duotech is not null;

-- limpa valores fora do padrão antes de travar
update empresas set logo_url = null where logo_url is not null and logo_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$';
update empresas set foto_url = null where foto_url is not null and foto_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$';
update empresas set cor_principal = '#B76E79' where cor_principal !~ '^#[0-9A-Fa-f]{6}$';
update empresas set cor_destaque = '#C9A45C' where cor_destaque !~ '^#[0-9A-Fa-f]{6}$';
update empresas set google_avaliacao_url = null where google_avaliacao_url is not null and google_avaliacao_url !~* '^https://[^\s"''<>]+$';
update empresas set instagram = nullif(regexp_replace(instagram, '[^A-Za-z0-9._]', '', 'g'), '') where instagram is not null and instagram !~ '^[A-Za-z0-9._]{1,30}$';
update servicos set foto_url = null where foto_url is not null and foto_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$';
delete from galeria where foto_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$';
update galeria set antes_url = null where antes_url is not null and antes_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$';

alter table empresas drop constraint if exists empresas_urls_check;
alter table empresas add constraint empresas_urls_check check (
  (logo_url is null or logo_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$') and
  (foto_url is null or foto_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$') and
  cor_principal ~ '^#[0-9A-Fa-f]{6}$' and cor_destaque ~ '^#[0-9A-Fa-f]{6}$' and
  (google_avaliacao_url is null or google_avaliacao_url ~* '^https://[^\s"''<>]+$') and
  (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'));
alter table servicos drop constraint if exists servicos_foto_check;
alter table servicos add constraint servicos_foto_check check (foto_url is null or foto_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$');
alter table galeria drop constraint if exists galeria_urls_check;
alter table galeria add constraint galeria_urls_check check (
  foto_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$' and
  (antes_url is null or antes_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/fotos/[A-Za-z0-9/_.-]+$'));
alter table clientes drop constraint if exists clientes_nome_tamanho;
alter table clientes add constraint clientes_nome_tamanho check (char_length(nome) <= 120) not valid;

-- =====================================================================
--  6. FOTOS (Storage): ninguém lista os arquivos dos outros studios
--     (as fotos públicas continuam abrindo pelo link direto: logo, galeria, serviços)
-- =====================================================================
drop policy if exists beauty_fotos_ler on storage.objects;
create policy beauty_fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and acesso_empresa(((storage.foldername(name))[1])::uuid));

-- =====================================================================
--  7. OUTROS AJUSTES
-- =====================================================================
-- página de lançamento: não sobrescreve dados de quem já se cadastrou
create or replace function registrar_lead(p_nome text, p_whatsapp text, p_instagram text default null, p_cidade text default null,
  p_area text default null, p_como_agenda text default null, p_mensagem text default null, p_origem text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := _fone(p_whatsapp);
begin
  if length(coalesce(trim(p_nome), '')) < 2 then return jsonb_build_object('erro', 'Conte seu nome, por favor.'); end if;
  if length(tel) not between 10 and 11 then return jsonb_build_object('erro', 'Informe seu WhatsApp com DDD.'); end if;
  if (select count(*) from leads where criado_em > now() - interval '1 hour') > 300 then
    return jsonb_build_object('erro', 'Muitos cadastros agora. Tente de novo em alguns minutos ou chame no WhatsApp.');
  end if;
  insert into leads (nome, whatsapp, instagram, cidade, area, como_agenda, mensagem, origem)
  values (left(trim(p_nome), 80), tel, nullif(left(regexp_replace(coalesce(p_instagram, ''), '[^A-Za-z0-9._]', '', 'g'), 30), ''),
          nullif(left(trim(coalesce(p_cidade, '')), 80), ''), nullif(left(p_area, 40), ''), nullif(left(p_como_agenda, 40), ''),
          nullif(left(trim(coalesce(p_mensagem, '')), 500), ''), nullif(left(p_origem, 60), ''))
  on conflict (whatsapp) do update set          -- só completa o que estava vazio
    instagram = coalesce(leads.instagram, excluded.instagram), cidade = coalesce(leads.cidade, excluded.cidade),
    area = coalesce(leads.area, excluded.area), como_agenda = coalesce(leads.como_agenda, excluded.como_agenda),
    mensagem = coalesce(leads.mensagem, excluded.mensagem), atualizado_em = now();
  return jsonb_build_object('ok', true);
end $$;

-- avisos no celular: só serviços de notificação conhecidos
create or replace function registrar_push(p_empresa uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not acesso_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com)/' then
    raise exception 'Serviço de notificação não reconhecido';
  end if;
  delete from push_inscricoes where endpoint = p_endpoint and (perfil_id = auth.uid() or acesso_empresa(empresa_id));
  insert into push_inscricoes (empresa_id, perfil_id, endpoint, p256dh, auth) values (p_empresa, auth.uid(), p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set empresa_id = excluded.empresa_id, perfil_id = excluded.perfil_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- relatório: no máximo 400 dias por consulta (evita travar o banco)
create or replace function relatorio(eid uuid, p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare dias int := p_ate - p_de + 1; fz text;
begin
  if not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or dias > 400 then raise exception 'Escolha um período de até 400 dias.'; end if;
  select fuso into fz from empresas where id = eid;
  return jsonb_build_object(
    'de', p_de, 'ate', p_ate,
    'atual', _numeros(eid, p_de, p_ate),
    'anterior', _numeros(eid, p_de - dias, p_de - 1),
    'por_dia', (select jsonb_agg(jsonb_build_object('dia', d::date,
        'valor', (select coalesce(sum(valor), 0) from financeiro where empresa_id = eid and tipo = 'entrada' and pago and data = d::date),
        'atend', (select count(*) from agendamentos where empresa_id = eid and status = 'concluido' and (inicio at time zone fz)::date = d::date)) order by d)
      from generate_series(p_de, p_ate, interval '1 day') d),
    'por_forma', coalesce((select jsonb_agg(jsonb_build_object('forma', coalesce(forma, 'outro'), 'valor', v) order by v desc)
      from (select forma, sum(valor) v from financeiro where empresa_id = eid and tipo = 'entrada' and pago and data between p_de and p_ate group by forma) q), '[]'::jsonb),
    'por_servico', coalesce((select jsonb_agg(jsonb_build_object('servico', servico_nome, 'qtd', n, 'valor', v) order by v desc)
      from (select servico_nome, count(*) n, sum(preco - desconto) v from agendamentos
            where empresa_id = eid and status = 'concluido' and (inicio at time zone fz)::date between p_de and p_ate
            group by servico_nome order by 3 desc limit 10) q), '[]'::jsonb),
    'por_despesa', coalesce((select jsonb_agg(jsonb_build_object('categoria', categoria, 'valor', v) order by v desc)
      from (select categoria, sum(valor) v from financeiro where empresa_id = eid and tipo = 'saida' and pago and data between p_de and p_ate group by categoria) q), '[]'::jsonb),
    'top_clientes', coalesce((select jsonb_agg(jsonb_build_object('nome', c.nome, 'valor', q.v, 'qtd', q.n) order by q.v desc)
      from (select cliente_id, sum(preco - desconto) v, count(*) n from agendamentos
            where empresa_id = eid and status = 'concluido' and cliente_id is not null and (inicio at time zone fz)::date between p_de and p_ate
            group by cliente_id order by 2 desc limit 5) q join clientes c on c.id = q.cliente_id), '[]'::jsonb),
    'a_receber', (select coalesce(sum(preco - desconto), 0) from agendamentos where empresa_id = eid and status = 'concluido' and not pago
                    and forma_pagamento is distinct from 'cortesia')
  );
end $$;

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _codigo(int), _codigo_vale(), _preco_mensal(empresas), fn_mesmo_studio(), fn_empresas_nota()
  from public, anon, authenticated;
revoke execute on function studio_senha_cliente(uuid), registrar_push(uuid, text, text, text), escolher_plano(text),
  informar_pagamento(text), confirmar_pagamento(uuid, boolean), relatorio(uuid, date, date), saldo_pontos(uuid) from public, anon;
grant execute on function studio_senha_cliente(uuid), registrar_push(uuid, text, text, text), escolher_plano(text),
  informar_pagamento(text), confirmar_pagamento(uuid, boolean), relatorio(uuid, date, date) to authenticated;
revoke execute on function saldo_pontos(uuid) from authenticated;   -- só usada por dentro do banco
revoke execute on function cliente_cadastrar(text, text, text, text, date), cliente_entrar(text, text, text),
  cliente_trocar_senha(text, text, text, text), link_presente_criar(text, text, numeric, uuid, text, text, text, text),
  registrar_lead(text, text, text, text, text, text, text, text) from public;
grant execute on function cliente_cadastrar(text, text, text, text, date), cliente_entrar(text, text, text),
  cliente_trocar_senha(text, text, text, text), link_presente_criar(text, text, numeric, uuid, text, text, text, text),
  registrar_lead(text, text, text, text, text, text, text, text) to anon, authenticated;

-- FIM da atualização 1.9
