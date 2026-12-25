-- =====================================================================
-- DuoTech Beauty · atualização 1.62 · Cadastro automático (teste de 7 dias)
-- Rode no Supabase → SQL Editor. Pode rodar mais de uma vez. NÃO apaga dados.
--
-- A página /comecar deixa a profissional criar o próprio studio sozinha:
-- ela preenche nome, studio, WhatsApp, e-mail e senha, e a função "cadastro"
-- (Edge Function) cria o login, o studio em teste por 7 dias e os serviços
-- de exemplo. Você não precisa mais criar studio por studio no /super.
--
-- Esta tabela só guarda as tentativas de cadastro para segurar abuso
-- (no máximo 3 cadastros por internet por dia). Ninguém do navegador lê ou
-- escreve nela: só a função, com a chave do servidor.
-- =====================================================================

create table if not exists cadastro_tentativas (
  id      bigint generated always as identity primary key,
  ip_hash text not null,                 -- o endereço da internet embaralhado (não guarda o IP de verdade)
  email   text,
  ok      boolean not null default false,
  criado  timestamptz not null default now()
);
create index if not exists cadastro_tentativas_ip_idx on cadastro_tentativas (ip_hash, criado);
alter table cadastro_tentativas enable row level security;   -- sem regras = ninguém do navegador acessa
revoke all on cadastro_tentativas from anon, authenticated;
grant all on cadastro_tentativas to service_role;

-- Conferência: deve aparecer "cadastro_tentativas".
select table_name from information_schema.tables where table_name = 'cadastro_tentativas';
