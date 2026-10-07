# Cobrança automática pelo Asaas — passo a passo

Com isso ligado, o studio entra em **Minha assinatura**, toca em **Gerar Pix** e paga.
O Asaas avisa o sistema e o acesso é **liberado sozinho**: você não precisa conferir.
Também dá para pagar com **cartão ou boleto** (link do Asaas).
O "Já paguei" (Pix direto para você + conferência manual) continua como opção.

> ⚠️ Nunca cole chaves ou tokens no chat, no WhatsApp ou em arquivos do projeto.
> Elas vão **só** nos Secrets do Supabase e no painel do Asaas.

---

## 1. Testar primeiro no ambiente de teste (sandbox)

1. Crie uma conta de teste em **sandbox.asaas.com** (é separada da conta de verdade).
2. Lá dentro: **Integrações → Chaves de API → Gerar chave**. Ela começa com `$aact_hmlg_`.
3. No **Supabase → Edge Functions → Secrets**, crie:
   - `ASAAS_API_KEY` = a chave de teste
   - `ASAAS_URL` = `https://api-sandbox.asaas.com/v3`
   - `ASAAS_WEBHOOK_TOKEN` = uma senha inventada por você, **com 32 a 255 caracteres**, sem espaços
     (ex.: junte letras e números aleatórios; guarde num lugar seguro).
4. No **Asaas (sandbox) → Integrações → Webhooks → Adicionar**:
   - **URL:** `https://xntnkgupfmcilqsnjewk.supabase.co/functions/v1/asaas-webhook`
   - **Token de autenticação:** o mesmo `ASAAS_WEBHOOK_TOKEN`
   - **Versão da API:** v3 · **Envio:** sequencial · **Ativo:** sim
   - **Eventos:** os de **Cobranças** (pelo menos *Cobrança recebida* e *Cobrança confirmada*)
5. No **/super → Meu Pix e planos**, ligue **Cobrança automática (Asaas)** e salve.
6. Entre num studio de teste → **Minha assinatura** → **Gerar Pix** (vai pedir CPF/CNPJ na 1ª vez).
7. No painel do Asaas sandbox, abra a cobrança e use a opção de **confirmar pagamento** (só existe no teste).
   Em poucos segundos a tela do studio mostra **"Pagamento confirmado!"** e o vencimento avança 1 mês.

## 2. Ligar de verdade (produção)

1. Na sua conta **asaas.com** (com documentos aprovados): **Integrações → Chaves de API** (começa com `$aact_prod_`).
2. No Supabase, troque os Secrets:
   - `ASAAS_API_KEY` = a chave de produção
   - `ASAAS_URL` = `https://api.asaas.com/v3`
3. Na conta de produção do Asaas, crie o **mesmo webhook** do passo 1.4 (mesma URL e mesmo token).
4. Pronto. Confira as **taxas por cobrança** na tabela do Asaas antes de ligar.

## Como funciona por dentro

- Função **`cobranca`**: cria a cliente no Asaas (uma vez, com o CPF/CNPJ), gera a cobrança do
  valor certo (preço de fundadora, mensal ou anual) e devolve o QR Code do Pix e o link de pagamento.
  Se a cobrança da semana ainda está aberta, reaproveita (não gera duas).
- Função **`asaas-webhook`**: o Asaas avisa "recebido/confirmado" → o sistema marca a fatura como paga,
  libera o mês (ou o ano), tira da análise e dá o mês grátis de quem indicou.
  Se o Asaas avisar duas vezes, a segunda não faz nada.
- Banco: `sql/atualizacao-1.25.sql`.

## Se algo der errado

- **"A cobrança automática ainda não foi configurada"** → falta o `ASAAS_API_KEY` nos Secrets.
- **"CPF ou CNPJ inválido"** → conferir os números.
- **Pagou e não liberou** → confira no Asaas se o webhook está **ativo** e sem fila pausada
  (Integrações → Webhooks). Você também pode confirmar na mão pelo /super, como antes.
