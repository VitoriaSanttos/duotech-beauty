-- =====================================================================
--  DuoTech Beauty — atualização 1.3 (Lote 4)
--  Planos novos · pagamento por Pix · clientes · pontos e vales · ranking
--  relatórios · fila de WhatsApp (1 toque e automático)
--  NÃO apaga nada. Pode rodar mais de uma vez.  (Rode antes a 1.2.)
-- =====================================================================
set client_min_messages = warning;

-- =====================================================================
--  PLANOS: Básico 89,90 (tudo) · Pro 129,90 (tudo + WhatsApp automático)
-- =====================================================================
update planos set preco = 89.90, preco_anual = 899.00, recursos =
 '{"agenda":true,"link":true,"whatsapp":true,"clientes":true,"financeiro":true,"relatorio_diario":true,
   "relatorio_semanal":true,"relatorio_mensal":true,"anti_falta":true,"retorno":true,"pacotes":true,
   "anamnese":true,"fidelidade":true,"lista_espera":true,"estoque":true,"vale_presente":true}'
where id = 'basico';
update planos set preco = 129.90, preco_anual = 1299.00, recursos =
 '{"agenda":true,"link":true,"whatsapp":true,"clientes":true,"financeiro":true,"relatorio_diario":true,
   "relatorio_semanal":true,"relatorio_mensal":true,"anti_falta":true,"retorno":true,"pacotes":true,
   "anamnese":true,"fidelidade":true,"lista_espera":true,"estoque":true,"vale_presente":true,
   "whatsapp_auto":true}'
where id = 'pro';

-- =====================================================================
--  COLUNAS NOVAS
-- =====================================================================
alter table empresas add column if not exists analise_ate date;                         -- "Já paguei": libera enquanto você confere
alter table empresas add column if not exists pontos_ativo boolean not null default true;
alter table empresas add column if not exists pontos_por_real numeric(6,2) not null default 1;
alter table empresas add column if not exists pontos_aniversario int not null default 0;
alter table empresas add column if not exists mensagens jsonb not null default '{}'::jsonb;   -- modelos de mensagem
alter table empresas add column if not exists whatsapp_auto boolean not null default false;
alter table empresas add column if not exists vale_aniversario jsonb not null default
  '{"ativo":true,"titulo":"10% de desconto no próximo atendimento","tipo":"percentual","valor":10,"validade":30}'::jsonb;

alter table faturas add column if not exists ciclo text not null default 'mensal';
alter table faturas add column if not exists plano_id text references planos(id);
alter table faturas drop constraint if exists faturas_status_check;
alter table faturas add constraint faturas_status_check
  check (status in ('pendente','em_analise','paga','atrasada','recusada','cancelada','estornada'));

alter table whatsapp_log add column if not exists chave text;
alter table whatsapp_log add column if not exists modo text;          -- manual | auto | ignorado
create unique index if not exists whatsapp_log_chave on whatsapp_log (empresa_id, chave) where chave is not null;

-- =====================================================================
--  CONFIGURAÇÃO DA PLATAFORMA (seu Pix e regras)  — uma linha só
-- =====================================================================
create table if not exists plataforma_config (
  id            int primary key default 1 check (id = 1),
  pix_tipo      text,               -- cpf | cnpj | email | telefone | aleatoria
  pix_chave     text,
  pix_nome      text,
  pix_cidade    text,
  whatsapp      text,
  site_url      text,
  tolerancia_dias int not null default 5,
  analise_dias    int not null default 3,
  atualizado_em timestamptz not null default now()
);
insert into plataforma_config (id) values (1) on conflict (id) do nothing;
alter table plataforma_config enable row level security;
drop policy if exists plataforma_ler on plataforma_config;
drop policy if exists plataforma_super on plataforma_config;
create policy plataforma_ler on plataforma_config for select to authenticated using (true);
create policy plataforma_super on plataforma_config for all to authenticated using (sou_super()) with check (sou_super());

-- =====================================================================
--  PONTOS, RECOMPENSAS E VALES-PRESENTE
-- =====================================================================
create table if not exists pontos_mov (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  pontos      int not null,
  tipo        text not null check (tipo in ('atendimento','resgate','ajuste','aniversario')),
  descricao   text,
  agendamento_id uuid references agendamentos(id) on delete cascade,
  criado_em   timestamptz not null default now()
);
create index if not exists pontos_mov_cliente on pontos_mov (cliente_id);

create table if not exists recompensas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  descricao   text,
  pontos      int not null check (pontos > 0),
  ativo       boolean not null default true,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);

create table if not exists vales (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cliente_id  uuid references clientes(id) on delete cascade,
  codigo      text not null,
  titulo      text not null,
  tipo        text not null default 'mimo' check (tipo in ('valor','percentual','servico','mimo')),
  valor       numeric(10,2),
  validade    date,
  status      text not null default 'ativo' check (status in ('ativo','usado','cancelado')),
  motivo      text not null default 'presente' check (motivo in ('aniversario','presente','resgate','outro')),
  agendamento_id uuid references agendamentos(id) on delete set null,
  criado_em   timestamptz not null default now(),
  usado_em    timestamptz,
  unique (empresa_id, codigo)
);

do $$
declare t text;
begin
  foreach t in array array['pontos_mov','recompensas','vales'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %1$s_studio on %1$I', t);
    execute format('create policy %1$s_studio on %1$I for all to authenticated
                    using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id))', t);
  end loop;
end $$;

-- pontos por atendimento concluído e pago (e tira se voltar atrás)
create or replace function fn_agendamento_pontos() returns trigger
language plpgsql security definer set search_path = public as $$
declare e empresas; pts int;
begin
  delete from pontos_mov where agendamento_id = new.id and tipo = 'atendimento';
  if new.status = 'concluido' and new.pago and new.cliente_id is not null
     and coalesce(new.forma_pagamento, '') <> 'cortesia' then
    select * into e from empresas where id = new.empresa_id;
    if e.pontos_ativo then
      pts := floor(greatest(new.preco - new.desconto, 0) * e.pontos_por_real);
      if pts > 0 then
        insert into pontos_mov (empresa_id, cliente_id, pontos, tipo, descricao, agendamento_id)
        values (new.empresa_id, new.cliente_id, pts, 'atendimento', new.servico_nome, new.id);
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_agendamento_pontos on agendamentos;
create trigger trg_agendamento_pontos
after insert or update of status, pago, preco, desconto, forma_pagamento, cliente_id
on agendamentos for each row execute function fn_agendamento_pontos();

create or replace function saldo_pontos(p_cliente uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(pontos), 0)::int from pontos_mov where cliente_id = p_cliente;
$$;

-- código curto e fácil de ditar (sem 0/O/1/I)
create or replace function _codigo_vale() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6);
$$;

create or replace function criar_vale(p_cliente uuid, p_titulo text, p_tipo text default 'mimo', p_valor numeric default null,
                                      p_validade_dias int default 30, p_motivo text default 'presente')
returns vales
language plpgsql security definer set search_path = public as $$
declare c clientes; v vales; cod text; n int := 0;
begin
  select * into c from clientes where id = p_cliente;
  if not found or not (auth.uid() is null or acesso_empresa(c.empresa_id)) then raise exception 'Sem acesso'; end if;
  loop
    cod := _codigo_vale(); n := n + 1;
    exit when not exists (select 1 from vales where empresa_id = c.empresa_id and codigo = cod) or n > 20;
  end loop;
  insert into vales (empresa_id, cliente_id, codigo, titulo, tipo, valor, validade, motivo)
  values (c.empresa_id, c.id, cod, left(trim(p_titulo), 120), coalesce(p_tipo, 'mimo'), p_valor,
          case when coalesce(p_validade_dias, 0) > 0 then current_date + p_validade_dias end, coalesce(p_motivo, 'presente'))
  returning * into v;
  return v;
end $$;

create or replace function resgatar_pontos(p_cliente uuid, p_recompensa uuid) returns vales
language plpgsql security definer set search_path = public as $$
declare c clientes; r recompensas; v vales;
begin
  select * into c from clientes where id = p_cliente;
  if not found or not acesso_empresa(c.empresa_id) then raise exception 'Sem acesso'; end if;
  select * into r from recompensas where id = p_recompensa and empresa_id = c.empresa_id and ativo;
  if not found then raise exception 'Recompensa não encontrada'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text));
  if saldo_pontos(c.id) < r.pontos then raise exception 'Pontos insuficientes'; end if;
  v := criar_vale(c.id, r.nome, 'servico', null, 60, 'resgate');
  insert into pontos_mov (empresa_id, cliente_id, pontos, tipo, descricao)
  values (c.empresa_id, c.id, -r.pontos, 'resgate', 'Resgate: ' || r.nome || ' (vale ' || v.codigo || ')');
  return v;
end $$;

-- usa o vale; se for de valor/percentual e tiver atendimento, vira desconto nele
create or replace function usar_vale(p_vale uuid, p_agendamento uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v vales; a agendamentos; desc_ numeric := 0;
begin
  select * into v from vales where id = p_vale;
  if not found or not acesso_empresa(v.empresa_id) then raise exception 'Sem acesso'; end if;
  if v.status <> 'ativo' then raise exception 'Este vale já foi usado ou cancelado'; end if;
  if v.validade is not null and v.validade < current_date then raise exception 'Vale vencido em %', to_char(v.validade, 'DD/MM/YYYY'); end if;
  if p_agendamento is not null then
    select * into a from agendamentos where id = p_agendamento and empresa_id = v.empresa_id;
    if found and v.tipo in ('valor', 'percentual') then
      desc_ := case when v.tipo = 'valor' then coalesce(v.valor, 0) else round(a.preco * coalesce(v.valor, 0) / 100, 2) end;
      update agendamentos set desconto = least(a.preco, a.desconto + desc_),
        observacoes = trim(both ' ' from coalesce(observacoes, '') || ' [vale ' || v.codigo || ']')
      where id = a.id;
    end if;
  end if;
  update vales set status = 'usado', usado_em = now(), agendamento_id = p_agendamento where id = v.id;
  return jsonb_build_object('ok', true, 'desconto', desc_);
end $$;

-- =====================================================================
--  CLIENTES: lista com números · ficha completa · ranking
-- =====================================================================
create or replace function clientes_resumo(eid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'nome', c.nome, 'whatsapp', c.whatsapp, 'nascimento', c.nascimento, 'origem', c.origem,
      'criado_em', c.criado_em, 'tem_conta', c.senha_hash is not null,
      'visitas', coalesce(a.visitas, 0), 'gasto', coalesce(a.gasto, 0), 'ultima', a.ultima, 'faltas', coalesce(a.faltas, 0),
      'proxima', a.proxima, 'pontos', coalesce(p.pontos, 0), 'vales', coalesce(v.vales, 0)) order by c.nome)
    from clientes c
    left join (select cliente_id,
                 count(*) filter (where status = 'concluido') visitas,
                 sum(preco - desconto) filter (where status = 'concluido') gasto,
                 max(inicio) filter (where status = 'concluido') ultima,
                 count(*) filter (where status = 'faltou') faltas,
                 min(inicio) filter (where status in ('agendado','confirmado') and inicio > now()) proxima
               from agendamentos where empresa_id = eid group by cliente_id) a on a.cliente_id = c.id
    left join (select cliente_id, sum(pontos) pontos from pontos_mov where empresa_id = eid group by cliente_id) p on p.cliente_id = c.id
    left join (select cliente_id, count(*) vales from vales where empresa_id = eid and status = 'ativo'
                 and (validade is null or validade >= current_date) group by cliente_id) v on v.cliente_id = c.id
    where c.empresa_id = eid), '[]'::jsonb);
end $$;

create or replace function cliente_ficha(p_cliente uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c clientes;
begin
  select * into c from clientes where id = p_cliente;
  if not found or not acesso_empresa(c.empresa_id) then raise exception 'Sem acesso'; end if;
  return jsonb_build_object(
    'cliente', to_jsonb(c) - 'senha_hash' - 'sessao_token' - 'tentativas' - 'bloqueado_ate' - 'sessao_ate',
    'tem_conta', c.senha_hash is not null,
    'pontos', saldo_pontos(c.id),
    'visitas', (select count(*) from agendamentos where cliente_id = c.id and status = 'concluido'),
    'gasto', (select coalesce(sum(preco - desconto), 0) from agendamentos where cliente_id = c.id and status = 'concluido'),
    'faltas', (select count(*) from agendamentos where cliente_id = c.id and status = 'faltou'),
    'preferido', (select servico_nome from agendamentos where cliente_id = c.id and status = 'concluido'
                   group by servico_nome order by count(*) desc limit 1),
    'historico', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'inicio', inicio, 'servico', servico_nome, 'status', status,
               'valor', preco - desconto, 'forma', forma_pagamento, 'pago', pago) x
        from agendamentos where cliente_id = c.id order by inicio desc limit 100) q), '[]'::jsonb),
    'extrato', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('pontos', pontos, 'tipo', tipo, 'descricao', descricao, 'em', criado_em) x
        from pontos_mov where cliente_id = c.id order by criado_em desc limit 50) q), '[]'::jsonb),
    'vales', coalesce((select jsonb_agg(to_jsonb(v) order by v.criado_em desc) from vales v where v.cliente_id = c.id), '[]'::jsonb)
  );
end $$;

create or replace function ranking_clientes(eid uuid, p_de date default null, p_ate date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare de timestamptz := coalesce(p_de, '2000-01-01')::timestamptz; ate timestamptz := (coalesce(p_ate, current_date) + 1)::timestamptz;
begin
  if not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
  return jsonb_build_object(
    'fieis', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', c.id, 'nome', c.nome, 'whatsapp', c.whatsapp, 'valor', count(*)) x
        from agendamentos a join clientes c on c.id = a.cliente_id
        where a.empresa_id = eid and a.status = 'concluido' and a.inicio >= de and a.inicio < ate
        group by c.id order by count(*) desc, max(a.inicio) desc limit 5) q), '[]'::jsonb),
    'gastos', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', c.id, 'nome', c.nome, 'whatsapp', c.whatsapp, 'valor', sum(a.preco - a.desconto)) x
        from agendamentos a join clientes c on c.id = a.cliente_id
        where a.empresa_id = eid and a.status = 'concluido' and a.inicio >= de and a.inicio < ate
        group by c.id order by sum(a.preco - a.desconto) desc limit 5) q), '[]'::jsonb),
    'pontos', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', c.id, 'nome', c.nome, 'whatsapp', c.whatsapp, 'valor', sum(p.pontos)) x
        from pontos_mov p join clientes c on c.id = p.cliente_id
        where p.empresa_id = eid group by c.id having sum(p.pontos) > 0 order by sum(p.pontos) desc limit 5) q), '[]'::jsonb)
  );
end $$;

-- =====================================================================
--  RELATÓRIO (dia, semana, mês ou datas escolhidas) com comparação
-- =====================================================================
create or replace function _numeros(eid uuid, de date, ate date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'faturamento', (select coalesce(sum(valor), 0) from financeiro where empresa_id = eid and tipo = 'entrada' and pago and data between de and ate),
    'despesas',    (select coalesce(sum(valor), 0) from financeiro where empresa_id = eid and tipo = 'saida' and pago and data between de and ate),
    'atendimentos',(select count(*) from agendamentos a join empresas e on e.id = a.empresa_id where a.empresa_id = eid and a.status = 'concluido'
                      and (a.inicio at time zone e.fuso)::date between de and ate),
    'faltas',      (select count(*) from agendamentos a join empresas e on e.id = a.empresa_id where a.empresa_id = eid and a.status = 'faltou'
                      and (a.inicio at time zone e.fuso)::date between de and ate),
    'cancelados',  (select count(*) from agendamentos a join empresas e on e.id = a.empresa_id where a.empresa_id = eid and a.status = 'cancelado'
                      and (a.inicio at time zone e.fuso)::date between de and ate),
    'novas',       (select count(*) from clientes where empresa_id = eid and criado_em::date between de and ate),
    'atendidas',   (select count(distinct cliente_id) from agendamentos a join empresas e on e.id = a.empresa_id where a.empresa_id = eid
                      and a.status = 'concluido' and (a.inicio at time zone e.fuso)::date between de and ate)
  );
$$;

create or replace function relatorio(eid uuid, p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare dias int := p_ate - p_de + 1; fz text;
begin
  if not acesso_empresa(eid) then raise exception 'Sem acesso'; end if;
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
--  ASSINATURA: escolher plano · "Já paguei" · confirmar (DuoTech)
-- =====================================================================
create or replace function empresa_liberada(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when e.situacao in ('bloqueada','cancelada') then false
      when e.analise_ate is not null and e.analise_ate >= (now() at time zone 'America/Sao_Paulo')::date then true
      when e.situacao = 'teste' then e.teste_ate >= (now() at time zone 'America/Sao_Paulo')::date
      else coalesce(e.pago_ate, e.teste_ate) + (select tolerancia_dias from plataforma_config where id = 1)
           >= (now() at time zone 'America/Sao_Paulo')::date
    end
    from empresas e where e.id = eid), false);
$$;

-- a dona do studio não troca: link, plano, situação, datas, anotações, WhatsApp automático fora do Pro
create or replace function fn_empresas_protege() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not sou_super() and coalesce(current_setting('duotech.liberar', true), '') <> '1' then
    new.slug := old.slug; new.plano_id := old.plano_id; new.situacao := old.situacao;
    new.teste_ate := old.teste_ate; new.pago_ate := old.pago_ate; new.analise_ate := old.analise_ate;
    new.obs_duotech := old.obs_duotech; new.asaas_customer_id := old.asaas_customer_id;
    new.instancia_whatsapp := old.instancia_whatsapp;
  end if;
  if new.whatsapp_auto and not coalesce((select (recursos ->> 'whatsapp_auto')::boolean from planos where id = new.plano_id), false) then
    new.whatsapp_auto := false;
  end if;
  return new;
end $$;

create or replace function escolher_plano(p_plano text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa();
begin
  if eid is null or not exists (select 1 from planos where id = p_plano and ativo) then raise exception 'Plano inválido'; end if;
  perform set_config('duotech.liberar', '1', true);
  update empresas set plano_id = p_plano where id = eid;
  return jsonb_build_object('ok', true, 'plano', p_plano);
end $$;

create or replace function informar_pagamento(p_ciclo text default 'mensal') returns faturas
language plpgsql security definer set search_path = public as $$
declare eid uuid := minha_empresa(); e empresas; p planos; f faturas; cfg plataforma_config;
begin
  if eid is null then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  select * into p from planos where id = e.plano_id;
  select * into cfg from plataforma_config where id = 1;
  select * into f from faturas where empresa_id = eid and status = 'em_analise' order by criado_em desc limit 1;
  if found then return f; end if;
  insert into faturas (empresa_id, plano_id, ciclo, valor, vencimento, forma, status)
  values (eid, p.id, case when p_ciclo = 'anual' then 'anual' else 'mensal' end,
          case when p_ciclo = 'anual' then coalesce(p.preco_anual, p.preco * 12) else p.preco end,
          coalesce(e.pago_ate, e.teste_ate, current_date), 'pix', 'em_analise')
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
      pago_ate = base + case when f.ciclo = 'anual' then interval '1 year' else interval '1 month' end
    where id = e.id;
  else
    update faturas set status = 'recusada' where id = f.id;
    update empresas set analise_ate = null where id = e.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
--  WHATSAPP: fila de mensagens (1 toque e automático)
-- =====================================================================
create or replace function _modelo(e empresas, p_tipo text) returns text
language sql immutable as $$
  select coalesce(nullif(e.mensagens ->> p_tipo, ''), case p_tipo
    when 'confirmacao' then 'Oi, {nome}! ✨ Seu horário está confirmado:' || chr(10) || chr(10) || '💅 *{servico}*' || chr(10) || '📅 {dia}, às {hora}' || chr(10) || chr(10) || 'Qualquer imprevisto, me avise por aqui. Até lá! 💖' || chr(10) || '_{studio}_'
    when 'lembrete'    then 'Oi, {nome}! Passando para lembrar do seu horário de *{servico}* amanhã ({data}) às {hora}. Posso confirmar? É só me responder aqui 😊'
    when 'lembrete_dia' then 'Oi, {nome}! Te espero hoje às {hora} para o seu *{servico}* 💖'
    when 'pos'         then 'Oi, {nome}! Obrigada pela visita hoje 💖 Espero que tenha amado o resultado! Se puder, me marca no Instagram {instagram} ✨'
    when 'aniversario' then 'Feliz aniversário, {nome}! 🎉🎂 Que seu novo ciclo seja lindo e cheio de coisas boas. Obrigada por fazer parte do {studio} 💖{vale}'
    when 'retorno'     then 'Oi, {nome}! Já está na hora de renovar seu *{servico}* ✨ Quer que eu reserve um horário? Agende aqui: {link}'
    else '' end);
$$;

create or replace function _preencher(t text, e empresas, c clientes, a agendamentos, p_link text) returns text
language sql stable as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(t,
    '{nome}', split_part(coalesce(c.nome, ''), ' ', 1)),
    '{servico}', coalesce(a.servico_nome, '')),
    '{data}', coalesce(to_char(a.inicio at time zone e.fuso, 'DD/MM'), '')),
    '{hora}', coalesce(to_char(a.inicio at time zone e.fuso, 'HH24:MI'), '')),
    '{dia}', coalesce(case (a.inicio at time zone e.fuso)::date - (now() at time zone e.fuso)::date
                       when 0 then 'hoje' when 1 then 'amanhã'
                       else to_char(a.inicio at time zone e.fuso, 'DD/MM') end, '')),
    '{studio}', e.nome),
    '{instagram}', case when e.instagram is not null then '@' || e.instagram else '' end),
    '{endereco}', coalesce(e.endereco, '')),
    '{link}', coalesce(p_link, ''));
$$;

-- p_auto = true: lista do envio automático (inclui confirmação e lembrete do dia)
drop function if exists mensagens_pendentes(uuid, boolean);
create or replace function mensagens_pendentes(eid uuid, p_auto boolean default false, p_link text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; hoje date; agora timestamptz := now(); link text; r jsonb := '[]'::jsonb;
begin
  if not (auth.uid() is null or acesso_empresa(eid)) then raise exception 'Sem acesso'; end if;
  select * into e from empresas where id = eid;
  hoje := (agora at time zone e.fuso)::date;
  select coalesce(p_link, nullif(rtrim(site_url, '/'), '') || '/' || e.slug) into link from plataforma_config where id = 1;

  with ag as (
    select a.*, c.nome cnome, c.whatsapp cwa, c.id cid from agendamentos a join clientes c on c.id = a.cliente_id
    where a.empresa_id = eid and c.whatsapp is not null
  ),
  itens as (
    -- confirmação: agendou nas últimas 24h (no manual, só as do link)
    select 'conf:' || id chave, 'confirmacao' tipo, cid, cnome, cwa, id aid, inicio quando, 1 ordem from ag
     where status in ('agendado','confirmado') and inicio > agora and criado_em >= agora - interval '24 hours'
       and (p_auto or origem = 'link')
    union all
    -- lembrete: horários de amanhã
    select 'lemb:' || id, 'lembrete', cid, cnome, cwa, id, inicio, 2 from ag
     where status in ('agendado','confirmado') and (inicio at time zone e.fuso)::date = hoje + 1
    union all
    -- lembrete do dia (só automático): começa daqui a 1 a 3 horas
    select 'dia:' || id, 'lembrete_dia', cid, cnome, cwa, id, inicio, 3 from ag
     where p_auto and status in ('agendado','confirmado') and inicio between agora + interval '1 hour' and agora + interval '3 hours'
       and criado_em < agora - interval '3 hours'
    union all
    -- pós-atendimento: concluídos hoje
    select 'pos:' || id, 'pos', cid, cnome, cwa, id, inicio, 5 from ag
     where status = 'concluido' and (inicio at time zone e.fuso)::date = hoje and fim <= agora
    union all
    -- retorno: passou o prazo do serviço e não tem nada marcado
    select 'ret:' || u.id, 'retorno', u.cid, u.cnome, u.cwa, u.id, u.inicio, 6 from (
      select distinct on (ag.cid) ag.*, s.dias_retorno from ag join servicos s on s.id = ag.servico_id
       where ag.status = 'concluido' order by ag.cid, ag.inicio desc) u
     where u.dias_retorno is not null
       and (u.inicio at time zone e.fuso)::date + u.dias_retorno between hoje - 7 and hoje
       and not exists (select 1 from agendamentos f where f.cliente_id = u.cid and f.inicio > agora and f.status in ('agendado','confirmado'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('chave', i.chave, 'tipo', i.tipo, 'cliente_id', i.cid, 'nome', i.cnome,
           'telefone', i.cwa, 'agendamento_id', i.aid, 'quando', i.quando,
           'texto', _preencher(_modelo(e, i.tipo), e, (select c from clientes c where c.id = i.cid),
                               (select a from agendamentos a where a.id = i.aid), link)) order by i.ordem, i.quando), '[]'::jsonb)
    into r
  from itens i
  where not exists (select 1 from whatsapp_log l where l.empresa_id = eid and l.chave = i.chave);

  -- aniversariantes do dia
  r := r || coalesce((select jsonb_agg(jsonb_build_object('chave', 'aniv:' || c.id || ':' || extract(year from hoje), 'tipo', 'aniversario',
          'cliente_id', c.id, 'nome', c.nome, 'telefone', c.whatsapp, 'agendamento_id', null, 'quando', null,
          'texto', _preencher(_modelo(e, 'aniversario'), e, c, null::agendamentos, link)))
     from clientes c
     where c.empresa_id = eid and c.whatsapp is not null and c.nascimento is not null
       and extract(month from c.nascimento) = extract(month from hoje) and extract(day from c.nascimento) = extract(day from hoje)
       and not exists (select 1 from whatsapp_log l where l.empresa_id = eid and l.chave = 'aniv:' || c.id || ':' || extract(year from hoje))),
     '[]'::jsonb);
  return r;
end $$;

create or replace function registrar_envio(eid uuid, p_chave text, p_tipo text, p_telefone text, p_ok boolean,
                                           p_modo text default 'manual', p_erro text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (auth.uid() is null or acesso_empresa(eid)) then raise exception 'Sem acesso'; end if;
  insert into whatsapp_log (empresa_id, telefone, tipo, ok, erro, chave, modo)
  values (eid, p_telefone, p_tipo, p_ok, p_erro, p_chave, p_modo)
  on conflict (empresa_id, chave) where chave is not null
  do update set ok = excluded.ok, erro = excluded.erro, modo = excluded.modo, criado_em = now();
end $$;

-- =====================================================================
--  LINK DA CLIENTE: mostra pontos e vales em "Minha conta"
-- =====================================================================
create or replace function cliente_eu(p_slug text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e empresas; c clientes;
begin
  select * into e from empresas where slug = lower(trim(p_slug));
  if not found then return jsonb_build_object('erro', 'Studio não encontrado.'); end if;
  c := _cliente_token(e.id, p_token);
  if c.id is null then return jsonb_build_object('erro', 'Entre de novo na sua conta.', 'sair', true); end if;
  return jsonb_build_object(
    'nome', c.nome, 'whatsapp', c.whatsapp, 'nascimento', c.nascimento,
    'limite_min', (extract(epoch from _limite_mexer(e)) / 60)::int,
    'pontos_ativo', e.pontos_ativo, 'pontos', saldo_pontos(c.id),
    'recompensas', case when e.pontos_ativo then coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'pontos', pontos) order by pontos)
        from recompensas where empresa_id = e.id and ativo), '[]'::jsonb) else '[]'::jsonb end,
    'vales', coalesce((select jsonb_agg(jsonb_build_object('codigo', codigo, 'titulo', titulo, 'validade', validade) order by criado_em desc)
        from vales where cliente_id = c.id and status = 'ativo' and (validade is null or validade >= current_date)), '[]'::jsonb),
    'proximos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'inicio', a.inicio, 'fim', a.fim,
        'servico', a.servico_nome, 'servico_id', a.servico_id, 'preco', a.preco - a.desconto, 'status', a.status,
        'pode_mexer', a.inicio > now() + _limite_mexer(e) and a.status in ('agendado', 'confirmado')) order by a.inicio)
      from agendamentos a where a.cliente_id = c.id and a.fim >= now()
        and a.status in ('agendado', 'confirmado', 'em_atendimento')), '[]'::jsonb),
    'historico', coalesce((select jsonb_agg(x order by x->>'inicio' desc) from (
        select jsonb_build_object('id', a.id, 'inicio', a.inicio, 'servico', a.servico_nome, 'status', a.status) x
        from agendamentos a where a.cliente_id = c.id and (a.fim < now() or a.status in ('concluido', 'cancelado', 'faltou'))
        order by a.inicio desc limit 12) q), '[]'::jsonb)
  );
end $$;

-- =====================================================================
--  PERMISSÕES
-- =====================================================================
revoke execute on function _codigo_vale(), _modelo(empresas, text), _preencher(text, empresas, clientes, agendamentos, text),
  _numeros(uuid, date, date) from public, anon, authenticated;

revoke execute on function saldo_pontos(uuid), criar_vale(uuid, text, text, numeric, int, text), resgatar_pontos(uuid, uuid),
  usar_vale(uuid, uuid), clientes_resumo(uuid), cliente_ficha(uuid), ranking_clientes(uuid, date, date), relatorio(uuid, date, date),
  escolher_plano(text), informar_pagamento(text), confirmar_pagamento(uuid, boolean),
  mensagens_pendentes(uuid, boolean, text), registrar_envio(uuid, text, text, text, boolean, text, text) from public, anon;

grant execute on function saldo_pontos(uuid), criar_vale(uuid, text, text, numeric, int, text), resgatar_pontos(uuid, uuid),
  usar_vale(uuid, uuid), clientes_resumo(uuid), cliente_ficha(uuid), ranking_clientes(uuid, date, date), relatorio(uuid, date, date),
  escolher_plano(text), informar_pagamento(text), confirmar_pagamento(uuid, boolean),
  mensagens_pendentes(uuid, boolean, text), registrar_envio(uuid, text, text, text, boolean, text, text) to authenticated, service_role;

grant execute on function cliente_eu(text, text) to anon, authenticated;
grant execute on function empresa_liberada(uuid) to service_role;

-- FIM da atualização 1.3
