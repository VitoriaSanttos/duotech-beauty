# DuoTech Beauty — Atualização 1.4: link de agendamento + sinal pelo Pix

27/09/2026

## 1. Por que o link dava "Page not found"

A página de agendamento **já existia** (`studio/`). O erro é do Netlify: ele não encontrou a regra que manda `seusite.com/nome-do-studio` para a página do link. Essa regra fica no arquivo `_redirects`, e quando ele não sobe (ou fica numa subpasta) o Netlify mostra "Page not found".

**O que foi feito:** agora existe também o arquivo `404.html`, que é a própria página do link. Mesmo se o `_redirects` falhar, o endereço do studio abre o agendamento.

### Confira em 2 minutos
1. **GitHub** → abra o repositório. Na **primeira tela** (raiz) precisam aparecer: `_redirects`, `404.html`, `index.html` e as pastas `app`, `studio`, `js`, `css`.
   - Se tudo estiver dentro de uma pasta (ex.: `duotech-beauty/`): Netlify → **Site configuration → Build & deploy → Publish directory** → escreva o nome dessa pasta → **Save** → **Deploys → Trigger deploy**.
2. **Netlify** → **Deploys** → clique no deploy mais recente → em **Deploy summary** deve aparecer **"4 redirect rules processed"**. Se aparecer "No redirect rules", o `_redirects` não subiu: suba de novo (no Windows ele pode aparecer sem nome, é normal).
3. Use o link certo: no painel do studio, **Início → Seu link de agendamento → copiar** (formato `https://seusite.netlify.app/nome-do-studio`).

## 2. O que a cliente vê no link

| Etapa | O que aparece |
|---|---|
| **Serviço** | Só os serviços que você marcou "Aparece no link", com **foto, descrição, duração, preço** e o selo **Sinal R$ X** |
| **Horário** | Dias com vaga e horários livres, calculados pelo **seu horário de trabalho**, pela **duração do serviço**, pelos agendamentos e bloqueios |
| **Confirmar** | Resumo + **como pagar**: sinal obrigatório (valor e prazo) ou, no opcional, "Pagar o sinal agora" / "Pagar tudo no dia", e suas regras |
| **Pronto** | **QR Code Pix** com o valor do sinal + copia e cola + **"Já paguei o sinal"** + botão para mandar o comprovante no WhatsApp |
| **Minha conta** | Cada horário mostra: sinal pendente (com botão **Pagar sinal pelo Pix**), informado ou pago |

## 3. Como configurar (painel do studio)

**Serviços e horários → aba "Sinal e Pix"**

| Campo | O que é |
|---|---|
| Sem sinal / Sinal opcional / **Sinal obrigatório** | Obrigatório: se a cliente não pagar no prazo, o horário **volta a ficar livre sozinho** |
| Valor do sinal | % do preço do serviço (padrão 30%) |
| Prazo para pagar | 15 min até 24 h (só no obrigatório) |
| Regras | Texto que a cliente lê antes de confirmar (ex.: falta não devolve o sinal) |
| Seu Pix | Tipo, chave, **nome e cidade iguais aos do banco**. O dinheiro cai direto na conta da profissional |
| Gerar QR de teste | QR de R$ 1,00 para conferir se cai na conta certa |

**Em cada serviço** (Serviços → editar) → **Sinal no link**: *Padrão do studio* (usa o %), *Valor fixo* (ex.: R$ 50) ou *Sem sinal*.
Os serviços, preços, durações e horários continuam nas abas **Serviços** e **Horários**.

## 4. Como a profissional confere o sinal

- **Início → Sinais para conferir**: quem disse que pagou (sininho) e quem ainda vai pagar (ampulheta, com botão para lembrar no WhatsApp). Confira no app do banco e toque **Recebi**: o horário fica **Confirmado**.
- **Agenda**: o ícone de ampulheta no horário mostra sinal a conferir; o escudo mostra sinal pago. No detalhe tem **Recebi** e, se precisar, **Desfazer**.
- Ao **Concluir**, aparece "Sinal já recebido: cobre agora só R$ X". O valor todo do serviço entra no financeiro.
- Se a cliente **faltar** com o sinal pago, ele entra no financeiro como **"Sinal retido"**.
- Aviso no celular: "Sinal pago no Pix, confira" (depois de atualizar a função `notificar`, passo 4 abaixo).

## 5. Passo a passo da instalação

| Arquivo | O que fazer |
|---|---|
| `sql/atualizacao-1.4.sql` | **Rodar no Supabase** (não apaga nada) |
| `404.html`, `_redirects` | Subir na **raiz** do repositório |
| `app/app.js`, `app/agenda.js`, `app/servicos.js` | Substituir |
| `studio/index.html`, `studio/studio.js` | Substituir |
| `css/beauty.css`, `css/studio.css`, `js/base.js`, `js/pix.js`, `sw.js` | Substituir |
| `supabase/functions/notificar/index.ts` | Opcional: colar de novo na função `notificar` |

> ⚠️ Não substitua o `js/config.js` (ele não vem no pacote).

1. **Banco:** Supabase → **SQL Editor** → cole o `sql/atualizacao-1.4.sql` → **Run** → **Success**.
2. **Site:** GitHub → **Add file → Upload files** → arraste `404.html`, `_redirects`, `sw.js` e as pastas `app`, `studio`, `css`, `js` → **Commit changes**.
3. Aguarde o Netlify publicar (~1 min). No rodapé do menu do painel: **1.4.0 (sinal)**. Se não mudar, feche e abra o app (ou Ctrl+F5 no computador).
4. **(Opcional) Aviso no celular do sinal:** Supabase → **Edge Functions → notificar → Code** → cole o `supabase/functions/notificar/index.ts` → **Deploy**.

## 6. Teste

| Onde | Faça | Esperado |
|---|---|---|
| Navegador anônimo | Abra `seusite.netlify.app/nome-do-studio` | Abre o link do studio (nada de "Page not found") |
| Navegador anônimo | Abra `seusite.netlify.app/nao-existe` | "Studio não encontrado" (página do sistema, não do Netlify) |
| Painel → Sinal e Pix | Obrigatório, 30%, 1 hora, seu Pix → Salvar → QR de teste | O QR de R$ 1,00 mostra o seu nome no banco |
| Link | Agende um serviço de R$ 100 | Confirmar mostra "Sinal R$ 30,00"; Pronto mostra o QR de R$ 30,00 |
| Link | Toque "Já paguei o sinal" | Painel → Início → "Sinais para conferir" mostra "disse que pagou" |
| Painel | Toque **Recebi** | Horário vira **Confirmado**; Minha conta da cliente mostra "Sinal pago" |
| Link | Agende e **não** pague (prazo 15 min) | Depois do prazo o horário volta a aparecer livre no link |
| Painel → Serviços | Serviço com "Sem sinal" | No link não aparece selo nem Pix |

## Se der erro

| O que aparece | Solução |
|---|---|
| Link: "Page not found" do Netlify | Faça o **item 1** deste guia e suba o `404.html` |
| Link: "Studio não encontrado" | O endereço está diferente do studio: copie o link pelo painel |
| Link: "Ainda não há serviços disponíveis" | Cadastre serviços e ligue "Aparece no link" e "Serviço ativo" |
| Link: "Sem horários livres" | Confira a aba **Horários** (dias ligados) e se o link está ligado |
| Link: "Agenda online pausada" | Link desligado em Horários, ou teste/mensalidade vencidos |
| "Could not find the function link_agendar(...p_pagar_sinal)" | Rode o `atualizacao-1.4.sql` |
| Não aparece o sinal no link | Sinal está em "Sem sinal" **ou** falta a chave Pix (sem chave o sistema não cobra sinal) |
| Banco diz "chave inválida" no QR | Confira o tipo da chave (CPF só números, celular com DDD) e nome/cidade como no banco |
