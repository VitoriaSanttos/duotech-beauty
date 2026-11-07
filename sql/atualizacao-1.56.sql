-- =====================================================================
--  DuoTech Beauty 1.56 · Mais de uma profissional (equipe) + plano Dupla
--  O studio pode cadastrar uma 2ª profissional (plano Dupla, R$ 89,90).
--  Cada agendamento pode ser de uma profissional. Se o studio marcar
--  "mesma sala", um horário ocupado por uma bloqueia para a outra (como
--  hoje); se não, cada uma tem a própria agenda livre.
--  NÃO apaga dados. Pode rodar mais de uma vez. (Rode as anteriores antes.)
-- =====================================================================
set client_min_messages = warning;

-- PLANO DUPLA: mesmos recursos do Pro + equipe (até 2 profissionais), R$ 89,90.
insert into planos (id, nome, preco, preco_anual, recursos, ordem)
select 'dupla', 'Dupla', 89.90, 899.00,
       coalesce((select recursos from planos where id = 'pro'), '{}'::jsonb)
         || '{"equipe":true,"max_profissionais":2}'::jsonb, 3
on conflict (id) do update set
  nome = excluded.nome, preco = excluded.preco, preco_anual = excluded.preco_anual,
  recursos = excluded.recursos, ordem = excluded.ordem;

-- Básico e Pro continuam com 1 profissional (deixa o limite explícito).
update planos set recursos = recursos || '{"max_profissionais":1}'::jsonb where id in ('basico', 'pro');

-- EQUIPE: as profissionais do studio. Um studio SEM linhas aqui funciona
-- igual a hoje (uma profissional só, a própria dona).
create table if not exists profissionais (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  cor         text,                                   -- cor da profissional no calendário
  aparece_no_link boolean not null default true,      -- a cliente pode escolher esta profissional no link
  ativo       boolean not null default true,
  ordem       int not null default 0,
  criado_em   timestamptz not null default now()
);
create index if not exists profissionais_empresa on profissionais(empresa_id);

alter table profissionais enable row level security;
drop policy if exists profissionais_ler on profissionais;
create policy profissionais_ler on profissionais for select to authenticated using (acesso_empresa(empresa_id));
drop policy if exists profissionais_mexer on profissionais;
create policy profissionais_mexer on profissionais for all to authenticated
  using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id));

-- MESMA SALA: ligado (padrão) = as profissionais dividem a sala, então um
-- horário ocupado por uma não pode ser marcado para a outra (igual a hoje,
-- porque o livre já é calculado para o studio inteiro). Desligado = cada
-- profissional tem a própria disponibilidade.
alter table empresas add column if not exists mesma_sala boolean not null default true;

-- Cada agendamento pode apontar para uma profissional (null = a dona /
-- studio sem equipe). on delete set null: apagar a profissional não apaga o histórico.
alter table agendamentos add column if not exists profissional_id uuid references profissionais(id) on delete set null;
create index if not exists agendamentos_prof on agendamentos(profissional_id) where profissional_id is not null;
