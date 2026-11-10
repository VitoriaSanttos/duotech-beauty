-- =====================================================================
-- DuoTech Beauty · atualização 1.60 · Painel separado para cada profissional
-- Rode no Supabase → SQL Editor. Pode rodar mais de uma vez. NÃO apaga dados.
--
-- Plano com equipe (Pro + Equipe): a dona cria, na tela Equipe, um LOGIN para
-- a outra profissional. Esse login (perfis.profissional_id preenchido) vê só
-- o que é dela:
--   - agenda: só os horários dela;
--   - clientes: só as que ela atendeu ou cadastrou;
--   - caixa: só os lançamentos dos atendimentos dela;
--   - não mexe em configurações do studio, serviços, equipe nem assinatura.
-- A dona (login sem profissional_id) continua vendo tudo.
-- Link de cada uma: seusite/studio/apelido (profissionais.slug).
-- =====================================================================
set client_min_messages = warning;

-- -------- colunas novas --------------------------------------------------
alter table perfis        add column if not exists profissional_id uuid references profissionais(id) on delete cascade;
alter table profissionais add column if not exists slug text;
create unique index if not exists profissionais_slug on profissionais(empresa_id, slug) where slug is not null;
alter table bloqueios     add column if not exists profissional_id uuid references profissionais(id) on delete cascade;
alter table clientes      add column if not exists profissional_id uuid references profissionais(id) on delete set null;

-- -------- quem está logado é uma profissional da equipe? -------------------
create or replace function public.minha_profissional() returns uuid
 language sql stable security definer set search_path to 'public'
as $$ select profissional_id from perfis where id = auth.uid() and ativo $$;

create or replace function public.sou_membro() returns boolean
 language sql stable security definer set search_path to 'public'
as $$ select minha_profissional() is not null $$;

-- quem a profissional cadastra fica marcado como dela
alter table clientes alter column profissional_id set default minha_profissional();

-- -------- a profissional só grava coisas dela (o banco garante) ------------
create or replace function public._membro_carimba() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if sou_membro() then new.profissional_id := minha_profissional(); end if;
  return new;
end $$;
drop trigger if exists agendamentos_membro on agendamentos;
create trigger agendamentos_membro before insert or update on agendamentos for each row execute function _membro_carimba();
drop trigger if exists bloqueios_membro on bloqueios;
create trigger bloqueios_membro before insert or update on bloqueios for each row execute function _membro_carimba();

-- -------- "mesma sala": o banco também barra horário ocupado pela outra ------
-- (a profissional não enxerga a agenda da outra, então o banco confere)
create or replace function public._mesma_sala_livre() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.profissional_id is null or new.encaixe or new.status in ('cancelado', 'faltou') then return new; end if;
  if not coalesce((select mesma_sala from empresas where id = new.empresa_id), true) then return new; end if;
  if exists (select 1 from agendamentos a
             where a.empresa_id = new.empresa_id and a.id <> new.id
               and a.profissional_id is distinct from new.profissional_id
               and a.status not in ('cancelado', 'faltou') and not a.encaixe
               and a.inicio < new.fim and a.fim > new.inicio) then
    raise exception 'Esse horário já está ocupado: vocês dividem a sala.';
  end if;
  return new;
end $$;
drop trigger if exists agendamentos_mesma_sala on agendamentos;
create trigger agendamentos_mesma_sala before insert or update of inicio, fim, status, profissional_id, encaixe on agendamentos
  for each row execute function _mesma_sala_livre();

-- -------- regras de leitura/escrita para a profissional (RESTRICTIVE) -------
-- RESTRICTIVE = "e também": somam com as regras que já existem. Para a dona
-- (sou_membro() = false) não muda nada.
drop policy if exists agendamentos_membro on agendamentos;
create policy agendamentos_membro on agendamentos as restrictive for all to authenticated
  using (not sou_membro() or profissional_id = minha_profissional())
  with check (not sou_membro() or profissional_id = minha_profissional());

drop policy if exists financeiro_membro on financeiro;
create policy financeiro_membro on financeiro as restrictive for all to authenticated
  using (not sou_membro() or exists (select 1 from agendamentos a where a.id = financeiro.agendamento_id and a.profissional_id = minha_profissional()))
  with check (not sou_membro() or exists (select 1 from agendamentos a where a.id = financeiro.agendamento_id and a.profissional_id = minha_profissional()));

drop policy if exists clientes_membro on clientes;
create policy clientes_membro on clientes as restrictive for all to authenticated
  using (not sou_membro() or profissional_id = minha_profissional()
         or exists (select 1 from agendamentos a where a.cliente_id = clientes.id and a.profissional_id = minha_profissional()))
  with check (true);

drop policy if exists bloqueios_membro_ler on bloqueios;
create policy bloqueios_membro_ler on bloqueios as restrictive for select to authenticated
  using (not sou_membro() or profissional_id is null or profissional_id = minha_profissional());
drop policy if exists bloqueios_membro_ins on bloqueios;
create policy bloqueios_membro_ins on bloqueios as restrictive for insert to authenticated
  with check (not sou_membro() or profissional_id = minha_profissional());
drop policy if exists bloqueios_membro_upd on bloqueios;
create policy bloqueios_membro_upd on bloqueios as restrictive for update to authenticated
  using (not sou_membro() or profissional_id = minha_profissional());
drop policy if exists bloqueios_membro_del on bloqueios;
create policy bloqueios_membro_del on bloqueios as restrictive for delete to authenticated
  using (not sou_membro() or profissional_id = minha_profissional());

-- configurações do studio, serviços, equipe e cobrança: só a dona mexe
drop policy if exists empresas_membro on empresas;
create policy empresas_membro on empresas as restrictive for update to authenticated using (not sou_membro());
do $$ declare t text; c text; begin
  foreach t in array array['servicos', 'profissionais'] loop
    foreach c in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on %I', t || '_membro_' || c, t);
      if c = 'insert' then
        execute format('create policy %I on %I as restrictive for insert to authenticated with check (not sou_membro())', t || '_membro_' || c, t);
      else
        execute format('create policy %I on %I as restrictive for %s to authenticated using (not sou_membro())', t || '_membro_' || c, t, c);
      end if;
    end loop;
  end loop;
end $$;
drop policy if exists faturas_membro on faturas;
create policy faturas_membro on faturas as restrictive for all to authenticated using (not sou_membro()) with check (not sou_membro());

-- a dona enxerga os logins da equipe do studio dela
drop policy if exists perfis_equipe on perfis;
create policy perfis_equipe on perfis for select to authenticated
  using (empresa_id is not null and acesso_empresa(empresa_id) and not sou_membro());

-- -------- link de cada profissional ----------------------------------------
-- link_studio passa a mandar o apelido (slug) de cada profissional
do $$ declare d text; begin
  select pg_get_functiondef(oid) into d from pg_proc where proname = 'link_studio' and pronamespace = 'public'::regnamespace;
  if d is not null and position('''slug'', pr.slug' in d) = 0 then
    d := replace(d, '''cor'', pr.cor)', '''cor'', pr.cor, ''slug'', pr.slug)');
    execute d;
  end if;
end $$;
-- folga/bloqueio de UMA profissional não fecha a agenda da outra
do $$ declare d text; begin
  select pg_get_functiondef(oid) into d from pg_proc where proname = 'link_horarios' and pronamespace = 'public'::regnamespace;
  if d is not null and position('b.profissional_id' in d) = 0 then
    d := replace(d, 'where b.empresa_id = e.id', 'where b.empresa_id = e.id and (p_profissional is null or b.profissional_id is null or b.profissional_id = p_profissional)');
    execute d;
  end if;
end $$;

-- apelido automático para quem ainda não tem (ex.: "Maria Clara" → maria-clara)
update profissionais set slug = lower(regexp_replace(regexp_replace(translate(nome,
  'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'),
  '[^A-Za-z0-9]+', '-', 'g'), '(^-|-$)', '', 'g'))
  where slug is null;
