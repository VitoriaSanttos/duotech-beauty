-- =====================================================================
--  DuoTech Beauty — atualização 1.25
--  Cobrança automática da assinatura pelo Asaas: o studio paga o Pix (ou
--  boleto/cartão) e o Asaas avisa o sistema, que libera sozinho.
--  O "Já paguei" (conferência manual) continua existindo.
--  NÃO apaga dados. Pode rodar mais de uma vez.  (Rode antes até a 1.24.)
-- =====================================================================
set client_min_messages = warning;

-- CPF ou CNPJ de quem paga (o Asaas exige para gerar a cobrança)
alter table empresas add column if not exists cpf_cnpj text;
do $$ begin
  alter table empresas add constraint empresas_cpf_cnpj_ck check (cpf_cnpj is null or cpf_cnpj ~ '^([0-9]{11}|[0-9]{14})$');
exception when duplicate_object then null; end $$;

-- a DuoTech liga a cobrança automática no /super depois de cadastrar as chaves do Asaas
alter table plataforma_config add column if not exists asaas_ativo boolean not null default false;

-- ---------------------------------------------------------------------
--  Confirmação do pagamento (a mesma regra de antes, agora num lugar só):
--  libera o mês/ano, tira da análise e dá o mês grátis de quem indicou.
--  Se a fatura já está paga, não faz nada (o Asaas pode avisar 2 vezes).
-- ---------------------------------------------------------------------
create or replace function _confirmar_fatura(p_fatura uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f faturas; e empresas; base date; ind indicacoes; q empresas; premio text;
begin
  select * into f from faturas where id = p_fatura for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if f.status = 'paga' then return jsonb_build_object('ok', true, 'ja_estava', true); end if;
  select * into e from empresas where id = f.empresa_id;
  base := greatest(coalesce(e.pago_ate, current_date), current_date);
  if e.situacao = 'teste' then base := greatest(e.teste_ate, current_date); end if;
  update faturas set status = 'paga', pago_em = now() where id = f.id;
  update empresas set situacao = 'ativa', analise_ate = null, plano_id = coalesce(f.plano_id, plano_id),
    pago_ate = base + case when f.ciclo = 'anual' then interval '1 year' else interval '1 month' end
  where id = e.id;
  select * into ind from indicacoes where indicada_id = e.id and status = 'aguardando' for update;
  if found then
    select * into q from empresas where id = ind.empresa_id;
    if q.situacao = 'teste' then
      update empresas set teste_ate = greatest(teste_ate, current_date) + interval '1 month' where id = q.id;
    else
      update empresas set pago_ate = greatest(coalesce(pago_ate, current_date), current_date) + interval '1 month' where id = q.id;
    end if;
    update indicacoes set status = 'ganhou', premiado_em = now() where id = ind.id;
    premio := q.nome;
  end if;
  return jsonb_build_object('ok', true, 'premio_para', premio);
end $$;

-- conferência manual pela DuoTech (/super) usa a mesma regra
create or replace function confirmar_pagamento(p_fatura uuid, p_recebido boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f faturas;
begin
  if not sou_super() then raise exception 'Sem acesso'; end if;
  select * into f from faturas where id = p_fatura;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if p_recebido then return _confirmar_fatura(p_fatura); end if;
  update faturas set status = 'recusada' where id = f.id;
  update empresas set analise_ate = null where id = f.empresa_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
--  Fatura para cobrar no Asaas (usada só pela função "cobranca")
--  Reaproveita a que já está pendente (mesmo ciclo e valor) para não
--  gerar duas cobranças.
-- ---------------------------------------------------------------------
create or replace function cobranca_fatura(p_empresa uuid, p_ciclo text) returns faturas
language plpgsql security definer set search_path = public as $$
declare e empresas; p planos; f faturas; pm jsonb; anual boolean := p_ciclo = 'anual'; v numeric;
begin
  select * into e from empresas where id = p_empresa;
  if not found then raise exception 'Studio não encontrado'; end if;
  select * into p from planos where id = e.plano_id;
  pm := _preco_mensal(e);
  v := case when anual then coalesce(p.preco_anual, p.preco * 12) else (pm ->> 'valor')::numeric end;
  select * into f from faturas where empresa_id = e.id and status = 'pendente' and forma = 'asaas'
    and ciclo = case when anual then 'anual' else 'mensal' end and valor = v and plano_id = p.id
    and criado_em > now() - interval '5 days' order by criado_em desc limit 1;
  if found then return f; end if;
  -- cobranças antigas que ninguém pagou deixam de valer
  update faturas set status = 'cancelada' where empresa_id = e.id and status = 'pendente' and forma = 'asaas';
  insert into faturas (empresa_id, plano_id, ciclo, valor, vencimento, forma, status, lancamento)
  values (e.id, p.id, case when anual then 'anual' else 'mensal' end, v,
          greatest(coalesce(e.pago_ate, e.teste_ate, current_date), current_date), 'asaas', 'pendente',
          not anual and (pm ->> 'lancamento')::boolean)
  returning * into f;
  return f;
end $$;

-- o Asaas avisou que pagou (usada só pela função "asaas-webhook")
create or replace function asaas_confirmar(p_payment text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f faturas;
begin
  select * into f from faturas where asaas_payment_id = p_payment;
  if not found then return jsonb_build_object('ok', false, 'erro', 'cobrança não encontrada'); end if;
  return _confirmar_fatura(f.id);
end $$;

revoke execute on function _confirmar_fatura(uuid), cobranca_fatura(uuid, text), asaas_confirmar(text) from public, anon, authenticated;
grant execute on function _confirmar_fatura(uuid), cobranca_fatura(uuid, text), asaas_confirmar(text) to service_role;
revoke execute on function confirmar_pagamento(uuid, boolean) from public, anon;
grant execute on function confirmar_pagamento(uuid, boolean) to authenticated;
