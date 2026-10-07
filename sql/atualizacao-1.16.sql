-- =====================================================================
--  DuoTech Beauty — atualização 1.16
--  Modelos de pacote (ex.: "Pacote de escova" com variações por tamanho
--  de cabelo) e o momento de receber: no início, no fim ou a cada sessão.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.15.)
-- =====================================================================
set client_min_messages = warning;

create table if not exists pacote_modelos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references empresas(id) on delete cascade,
  nome           text not null check (length(trim(nome)) between 2 and 80),
  servico_id     uuid references servicos(id) on delete set null,   -- serviço que cada sessão usa
  sessoes        int not null check (sessoes between 2 and 60),
  intervalo_dias int check (intervalo_dias is null or intervalo_dias between 1 and 90),   -- 7 = semanal; nulo = livre
  duracao_min    int check (duracao_min is null or duracao_min between 5 and 600),
  pagamento      text not null default 'inicio' check (pagamento in ('inicio', 'fim', 'sessao')),
  variacoes      jsonb not null default '[]'::jsonb,   -- [{ "nome": "Cabelo médio", "valor": 560 }]
  ativo          boolean not null default true,
  ordem          int not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists pacote_modelos_empresa_idx on pacote_modelos (empresa_id);
alter table pacote_modelos enable row level security;
drop policy if exists pacote_modelos_studio on pacote_modelos;
create policy pacote_modelos_studio on pacote_modelos for all to authenticated
  using (acesso_empresa(empresa_id)) with check (acesso_empresa(empresa_id));

alter table pacotes add column if not exists modelo_id uuid references pacote_modelos(id) on delete set null;
alter table pacotes add column if not exists pagamento text not null default 'inicio';
do $$ begin
  alter table pacotes add constraint pacotes_pagamento_ck check (pagamento in ('inicio', 'fim', 'sessao'));
exception when duplicate_object then null; end $$;
alter table pacotes add column if not exists intervalo_dias int;

-- ---------------------------------------------------------------------
--  Financeiro do atendimento: sessão de pacote "a cada sessão" vira entrada
--  (valor do pacote ÷ sessões). Pacote pago no início ou no fim não lança de novo.
-- ---------------------------------------------------------------------
create or replace function fn_agendamento_financeiro() returns trigger
language plpgsql security definer set search_path = public as $$
declare p pacotes;
begin
  delete from financeiro where agendamento_id = new.id and categoria in ('Atendimento', 'Sinal retido', 'Pacote (sessão)');
  if new.status = 'concluido' and new.pago and coalesce(new.forma_pagamento, '') = 'pacote' and new.pacote_id is not null then
    select * into p from pacotes where id = new.pacote_id;
    if found and p.pagamento = 'sessao' and p.valor > 0 then
      insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id, pacote_id)
      values (new.empresa_id, 'entrada', 'Pacote (sessão)', 'Sessão · ' || p.descricao,
              round(p.valor / p.sessoes_total, 2), coalesce(p.forma_pagamento, 'pix'),
              (new.inicio at time zone 'America/Sao_Paulo')::date, new.id, p.id);
    end if;
  elsif new.status = 'concluido' and new.pago
     and coalesce(new.forma_pagamento, '') not in ('pacote', 'cortesia')
     and (new.preco - new.desconto) > 0 then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id)
    values (new.empresa_id, 'entrada', 'Atendimento', new.servico_nome,
            new.preco - new.desconto, new.forma_pagamento,
            (new.inicio at time zone 'America/Sao_Paulo')::date, new.id);
  elsif new.status = 'faltou' and new.sinal_pago and coalesce(new.sinal_valor, 0) > 0 then
    insert into financeiro (empresa_id, tipo, categoria, descricao, valor, forma, data, agendamento_id)
    values (new.empresa_id, 'entrada', 'Sinal retido', 'Sinal (falta) · ' || new.servico_nome,
            new.sinal_valor, 'pix', (new.inicio at time zone 'America/Sao_Paulo')::date, new.id);
  end if;
  return new;
end $$;
revoke execute on function fn_agendamento_financeiro() from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  "Faturado no mês" da tela inicial: só o que já foi recebido
--  (pacote a receber no fim não pode aparecer como dinheiro no bolso)
-- ---------------------------------------------------------------------
do $$
declare d text;
begin
  d := pg_get_functiondef('resumo_inicio(uuid)'::regprocedure);
  if position('and tipo = ''entrada'' and pago and date_trunc' in d) = 0 then
    d := replace(d, 'and tipo = ''entrada'' and date_trunc(''month'', data)', 'and tipo = ''entrada'' and pago and date_trunc(''month'', data)');   -- faturado no mês
    d := replace(d, 'and tipo = ''entrada'' and data = hoje', 'and tipo = ''entrada'' and pago and data = hoje');                                 -- recebido hoje
    d := replace(d, 'and tipo = ''entrada'' and data >= hoje - 6', 'and tipo = ''entrada'' and pago and data >= hoje - 6');                       -- gráfico de 7 dias
    if position('and tipo = ''entrada'' and pago and date_trunc' in d) = 0 then raise exception 'resumo_inicio: ponto de troca não encontrado'; end if;
    execute d;
  end if;
end $$;
