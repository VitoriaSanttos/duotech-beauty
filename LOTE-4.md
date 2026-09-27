# DuoTech Beauty — Lote 4 (v1.3.0)

26/09/2026 · Clientes · Clube fidelidade · Financeiro · Relatórios · WhatsApp · Pagamento por Pix

## O que mudou

### Planos
| Plano | Preço | O que tem |
|---|---|---|
| **Básico** | R$ 89,90/mês (ou R$ 899/ano) | **Tudo**: agenda, link, clientes, clube fidelidade, ranking, aniversário com vale, financeiro, relatórios, personalizar, avisos no celular, WhatsApp de 1 toque |
| **Pro** | R$ 129,90/mês (ou R$ 1.299/ano) | Tudo do Básico **+ WhatsApp automático** (sai sozinho do WhatsApp do studio) |

Os dois começam com **7 dias grátis**. Durante o teste (ou depois), a profissional escolhe o plano em **Minha assinatura**.
Você muda os preços em `/super` → **Meu Pix e planos**.

### Painel do studio
| Tela | O que faz |
|---|---|
| **Clientes** | Lista com visitas, última visita, pontos e vales; filtros (aniversário no mês, mais fiéis, com vale, sumidas há +60 dias); nova cliente com **aniversário** |
| **Ficha da cliente** | Visitas, quanto gastou, ticket médio, faltas, serviço preferido, alergias e preferências; abas **Histórico**, **Pontos** (resgatar prêmio, ajustar), **Vales** (usar, reenviar) e **Dados** (editar, senha do link, excluir); botão **Agendar** já com a cliente |
| **Parabéns + vale** | Mensagem editável + vale-presente (desconto %, desconto R$, serviço grátis ou mimo) com código e validade; prévia de como ela recebe; abre o WhatsApp pronto |
| **Clube fidelidade** | **Ranking** Top 5 mais fiéis, que mais investiram e mais pontos (mês, ano, sempre), com botão de mandar um carinho; **Prêmios** (catálogo com sugestões); **Regras** (pontos por R$ e presente de aniversário) |
| **Financeiro** | Mês a mês: entradas, saídas, lucro, a receber; lançamentos (com repetir por meses), **contas a pagar** ("Paguei") e **a receber** ("Recebi") |
| **Relatórios** | Hoje, semana, mês, mês passado ou datas: faturamento, lucro, atendimentos, ticket, clientes novas, faltas — com **% comparado ao período anterior**, gráficos, top serviços e clientes, despesas; **resumo no WhatsApp, planilha e PDF** |
| **WhatsApp** | **Para enviar hoje**: lembretes de amanhã, pós-atendimento, aniversariantes (com vale), clientes na hora de voltar e quem agendou pelo link — **1 toque** cada. **Modelos** editáveis. **Automático** (Pro): conectar pelo QR Code e ligar |
| **Minha assinatura** | Escolher plano, mensal/anual, **QR Code Pix com o valor** + copia e cola, **"Já paguei"** (libera 3 dias enquanto você confere), histórico |
| **Agenda** | Aba **"Reservar para mim"** (ninguém pega o horário, nem pelo link); toque no bloqueio para liberar; ao **Concluir**, aparece o vale da cliente para usar (o desconto entra sozinho); atalho para a ficha |
| **Menu** | Botão <i>☰</i> no topo esconde o menu lateral (fica só com ícones); página **Mais** refeita no celular |
| **Link da cliente** | Em "Minha conta" ela vê pontos, quanto falta para o próximo prêmio e os vales |

### Seu painel `/super`
| Tela | O que faz |
|---|---|
| **Pagamentos** | Recebido no mês, receita mensal, **pagamentos para confirmar** (Recebi / Não caiu), vencimentos próximos com botão **Cobrar** no WhatsApp, histórico |
| **Meu Pix e planos** | Sua chave Pix (os studios veem o QR com o valor certo), tolerância, dias de liberação, QR de teste de R$ 1,00, preços dos planos |
| **Studios** | Situação real (pagando / atrasada / em análise) |

---

## Arquivos

| Arquivo | O que fazer |
|---|---|
| `sql/atualizacao-1.3.sql` | **rodar no Supabase** (não apaga nada; rode a 1.2 antes, se ainda não rodou) |
| `sql/agendar-whatsapp.sql` | rodar só quando for ligar o automático (Pro) |
| `supabase/functions/whatsapp/index.ts` | **nova função** (só para o automático) |
| `app/` (todos), `css/`, `js/base.js`, `js/pix.js`, `super/`, `studio/studio.js`, `sw.js` | substituir / novos |

> ⚠️ Não substitua o `js/config.js`.

## Passo a passo

### 1. Banco
Supabase → **SQL Editor** → cole o `sql/atualizacao-1.3.sql` → **Run** → **Success**.

### 2. Site
GitHub → **Add file → Upload files** → arraste as pastas `app`, `css`, `js`, `super`, `studio` e o `sw.js` → **Commit**.
Reabra o sistema: no rodapé do menu, **1.3.0 (Lote 4)**.

### 3. Seu Pix
`/super` → **Meu Pix e planos** → tipo e chave, **nome e cidade iguais aos do banco**, seu WhatsApp → **Salvar**.
Pague o **QR de teste de R$ 1,00** com seu banco para ter certeza de que cai na sua conta.

### 4. (Pro) WhatsApp automático — quando tiver o primeiro cliente Pro
1. A Evolution no `duotech-server` precisa estar ligada (guia `tj-comida-caseira/WHATSAPP.md`, Parte 1 — é o mesmo servidor).
2. Supabase → **Edge Functions → Deploy a new function** → nome `whatsapp` → cole `supabase/functions/whatsapp/index.ts` → **Deploy** → **Verify JWT DESLIGADO**.
3. **Secrets**: `EVOLUTION_URL` (ex.: `http://SEU_IP:8080`, sem barra no final), `EVOLUTION_APIKEY` (a `AUTHENTICATION_API_KEY` do `.env`), `CRON_TOKEN` (uma senha inventada).
4. **Database → Extensions**: ligue `pg_cron` e `pg_net`. Abra `sql/agendar-whatsapp.sql`, troque `SEU-PROJETO` e `SEU_CRON_TOKEN` → **Run**.
5. No painel do studio Pro: **WhatsApp → Automático → Conectar meu WhatsApp** → ler o QR no celular do studio → ligar **Envio automático**.

Não precisa de webhook: o sistema só **envia** (não responde conversas).

---

## Teste do Lote 4

| Onde | Faça | Esperado |
|---|---|---|
| Clientes | Nova cliente com aniversário = hoje | Aparece com 🎂; no Início, "Parabéns + vale" |
| Ficha → Parabéns + vale | Desconto 10% → Enviar | Abre o WhatsApp com a mensagem e o código do vale; aba Vales mostra o vale |
| Agenda | Atendimento dessa cliente → Concluir | Aparece "tem vale-presente"; ao tocar, o desconto entra no total |
| Agenda | Concluir com Pix (R$ 100) | Ficha: +100 pontos; Clube → Ranking mostra a cliente |
| Clube → Prêmios | Adicionar sugestão; Ficha → Pontos → Resgatar | Pontos descontados e vale criado |
| Financeiro | Lançamento "Aluguel" não pago, vence dia 5, repetir 3 meses | Aparece em Contas a pagar (3) |
| Relatórios | Mês → Resumo | Abre o WhatsApp com o resumo do mês |
| WhatsApp → Para enviar hoje | Enviar um lembrete | Abre o WhatsApp; o cartão some e não volta |
| Agenda → + → Reservar para mim | 14:00, 1h, "Pessoal" | Aparece 🔒 na agenda; o link não oferece 14:00 |
| Minha assinatura | Escolher Básico → Já paguei | "Pagamento em análise"; no `/super` → Pagamentos aparece para confirmar |
| `/super` → Pagamentos | Recebi | Studio "Pagando", vencimento +1 mês |
| Computador | Botão ☰ no topo | Menu fica só com ícones (lembra na próxima vez) |

## Se der erro

| O que aparece | Solução |
|---|---|
| "Could not find the function clientes_resumo" (ou relatorio, ranking...) | Rode o `atualizacao-1.3.sql` |
| Minha assinatura sem QR Code | Cadastre o Pix em `/super` → Meu Pix e planos |
| QR paga mas o banco diz "chave inválida" | Confira o tipo da chave (CPF só números, celular com DDD) e o nome/cidade |
| WhatsApp → Automático: "Servidor não configurado" | Faltam os Secrets `EVOLUTION_URL`/`EVOLUTION_APIKEY` (passo 4.3) |
| Automático conectado mas não envia | Confira o `agendar-whatsapp.sql` (passo 4.4) e se está entre 8h e 20h |
