# DuoTech Beauty — Lote 5 (v1.7.0)

27/09/2026 · Avaliações · Galeria · Vale-presente online · Clube de assinatura · Horário relâmpago · Estoque · Google Agenda · Assistente IA

## O que chegou

### No link da cliente
| Onde | O que aparece |
|---|---|
| Capa | Nota média (★ 4,9 · 37 avaliações) e botões **Vale-presente** e **Clube** |
| Topo | **Horários relâmpago**: vagas com desconto. Um toque e vai direto para confirmar, já com o preço riscado |
| Embaixo dos serviços | **Nossos trabalhos** (galeria com antes e depois; toque na foto → "Agendar este serviço") e **O que dizem** (comentários) |
| `#presente` | Escolhe valor ou serviço, escreve para quem é e a mensagem, paga pelo **Pix** e recebe um **cartão de vale-presente** para mandar |
| `#clube` | Planos do clube com preço por mês. "Quero assinar" → Pix da 1ª mensalidade |
| Minha conta | **Avaliar** os últimos atendimentos (estrelas + comentário; 4 ou 5 estrelas → convite para avaliar no Google) · **Clube**: situação, créditos do mês e botão para pagar a mensalidade |

A mensagem de **pós-atendimento** do WhatsApp agora leva o link para avaliar (`...#avaliar`). Se você personalizou esse modelo, acrescente `{link}#avaliar` nele.

### No painel do studio (menu novo)
| Página | O que faz |
|---|---|
| **Vitrine do link → Galeria** | Subir fotos (resultado + antes opcional), legenda, ligar a um serviço, colocar em primeiro, apagar |
| **Vitrine do link → Avaliações** | Nota média, estrelas por nível, comentários (ocultar do link), **link do Google** e onde encontrá-lo |
| **Vitrine do link → Relâmpago** | Escolhe dia, serviço e desconto, marca os horários livres → **Criar**. Botão **Divulgar** gera o texto para status, stories e grupos |
| **Vendas online → Vale-presente** | Ligar no link, valores, validade. Lista de vendidos: **Recebi o Pix** (entra no financeiro), **Mandar o vale**, cancelar |
| **Vendas online → Clube** | Criar planos (ex.: 2 designs/mês por R$ 79,90, mostra quanto a cliente economiza). Assinantes: **Recebi a mensalidade** (+1 mês e entra no financeiro), **Cobrar**, cancelar. Receita fixa do mês |
| **Estoque** | Produtos com quantidade, mínimo, custo e preço de venda. **Movimentar**: entrada (compra → saída no financeiro), venda (→ entrada no financeiro), saída/perda, contagem. **Baixa automática**: quanto cada serviço gasta; ao concluir o atendimento, desconta sozinho. Histórico com desfazer |
| **Agenda → Concluir** | Campo **Código de vale-presente** (desconta o valor) e botão **Usar crédito do clube** (não cobra e não duplica no financeiro) |
| **Configurações → Google Agenda** | Gera um link secreto para ver a agenda no Google Agenda ou no iPhone |
| **WhatsApp → Assistente IA** (Pro) | Ligar, horário (sempre ou só fora do expediente), instruções, **Testar como cliente** e conversas recentes |
| **Início → Precisa da sua atenção** | Vales e mensalidades pagas para conferir, clientes que pediram para falar com você e produtos para repor |

---

## Passo a passo

### 1. Banco
Supabase → **SQL Editor** → rode, na ordem, as que ainda não rodou: `atualizacao-1.4.sql`, `1.5`, `1.6` e **`atualizacao-1.7.sql`** → **Success**.

### 2. Site
GitHub → **Add file → Upload files** → arraste as pastas `app`, `studio`, `css`, `js` e os arquivos `sw.js` e `404.html` → **Commit changes**.
Reabra o painel: no rodapé do menu, **1.7.0 (Lote 5)**.

> ⚠️ Não substitua o `js/config.js` (ele não vem no pacote).

### 3. Google Agenda (função nova `agenda-ics`)
1. Supabase → **Edge Functions → Deploy a new function → Via Editor** → nome **`agenda-ics`** → cole `supabase/functions/agenda-ics/index.ts` → **Deploy**.
2. **Details → Verify JWT: DESLIGADO** → Save (o Google não faz login).
3. Painel → **Configurações → Gerar meu link do Google Agenda** → copie.
4. No **computador**: calendar.google.com → **Outras agendas → + → Do URL** → cole → **Adicionar agenda**. Aparece no celular também.
   - iPhone: Ajustes → Calendário → Contas → Adicionar conta → Outra → **Calendário assinado**.
   - O Google atualiza sozinho algumas vezes por dia (não é na hora). Só leitura.

### 4. Assistente IA — só quando a Evolution estiver no ar (junto com o Pro)
1. Crie a chave da IA: **console.anthropic.com** → crie a conta → **Billing** (coloque crédito) → **API Keys → Create Key** → copie (`sk-ant-...`).
   A cobrança é por uso: veja os preços em anthropic.com/pricing. O sistema limita a 30 respostas por cliente e 400 por studio por dia.
2. Supabase → **Edge Functions → Secrets**:

| Nome | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | a chave `sk-ant-...` |
| `IA_TOKEN` | uma senha inventada (só letras e números), ex.: `iaduotech2026` |
| `SITE_URL` | (opcional) `https://seusite.netlify.app` |

3. **Deploy a new function** → nome **`whatsapp-ia`** → cole `supabase/functions/whatsapp-ia/index.ts` → Deploy → **Verify JWT: DESLIGADO**.
4. Função **`whatsapp`** → **Code** → cole o novo `supabase/functions/whatsapp/index.ts` → **Deploy** (ela passa a ligar o aviso de mensagens na Evolution).
5. Painel do studio Pro → **WhatsApp → Assistente IA** → **Testar como cliente** (funciona antes mesmo de conectar o WhatsApp) → ligar **Assistente ligada** → **Salvar**.

Como ela se comporta:
- Responde preço, duração, sinal, endereço, horários livres (consulta a agenda de verdade) e manda o **link direto do serviço** (`...#s=ID`) para a cliente confirmar. **Não marca horário sozinha.**
- Espera 7 segundos para juntar mensagens seguidas em uma resposta só. Áudio: pede para escrever.
- Se **você** responder na conversa pelo celular, ela fica quieta por **3 horas** naquela conversa.
- Saúde, alergia, gestação, reclamação, desconto ou "quero falar com a Ana" → ela avisa que você vai responder, **para por 12 horas** e aparece no seu **Início**.

---

## Teste do Lote 5

| Onde | Faça | Esperado |
|---|---|---|
| Vitrine → Galeria | Suba 1 foto com "antes" e ligue a um serviço | No link: "Nossos trabalhos"; toque na foto → antes/depois + "Agendar" |
| Agenda | Conclua um atendimento de uma cliente com conta no link | Em Minha conta dela aparece "Como foi seu atendimento?" |
| Link → Minha conta | Dê 5 estrelas | "Avaliar no Google" (se você colocou o link) · Vitrine → Avaliações mostra |
| Vitrine → Relâmpago | Amanhã, 20%, marque 2 horários → Criar | No topo do link: "Horários relâmpago" com preço riscado |
| Link | Toque num relâmpago e confirme | Agendamento com desconto; o relâmpago some do link e aparece "pego por..." |
| Vendas → Vale-presente | Ligue, valores 50, 100 → Salvar | No link: botão "Vale-presente" |
| Link → Vale-presente | Compre R$ 100 → Já paguei | Início: "vale(s)-presente para conferir" |
| Vendas → Vale-presente | **Recebi o Pix** | Financeiro: entrada "Vale-presente" R$ 100 · abre o WhatsApp para mandar o cartão |
| Agenda → Concluir | Digite o código do vale → Aplicar | Desconto aplicado; o vale vira "Usado" |
| Vendas → Clube | Crie um plano e ligue "Mostrar o clube" | No link: botão "Clube" |
| Link → Clube | Assine → Já paguei | Vendas → Clube: "disse que pagou" → **Recebi a mensalidade** → "Em dia até..." |
| Agenda → Concluir | Atendimento de assinante, serviço do plano | Botão "Usar crédito do clube" · crédito do mês diminui |
| Estoque | Produto "Henna" 10 frascos, "Design com henna" gasta 0,1 | Concluir um Design com henna → henna 9,9 |
| Estoque → Movimentar | Venda de 2 un. por R$ 49,80 | Financeiro: entrada "Venda de produto" |
| Configurações | Gerar link do Google Agenda | Abrir o link no navegador baixa/mostra o calendário (.ics) |

## Se der erro

| O que aparece | Solução |
|---|---|
| "Could not find the function link_agendar(... p_relampago)" ou "clube_da_cliente" | Rode o `atualizacao-1.7.sql` |
| Foto da galeria não sobe | Mesmo motivo da logo: confira o bucket `fotos` (PERSONALIZAR.md) |
| Botões Vale-presente/Clube não aparecem no link | Ligue em Vendas online **e** cadastre o Pix (Serviços e horários → Sinal e Pix) |
| Relâmpago não aparece no link | O horário já foi ocupado, passou, ou o serviço não está "Aparece no link" |
| Google Agenda: "Link inválido" | Gere o link de novo em Configurações · confira se a função `agenda-ics` está com **Verify JWT desligado** |
| Google Agenda não mostra o atendimento novo | O Google atualiza sozinho de tempos em tempos (pode levar horas). É normal |
| Assistente IA → Testar: "Falta o segredo ANTHROPIC_API_KEY" | Passo 4.2 |
| Testar: "IA: credit balance is too low" | Coloque crédito em console.anthropic.com → Billing |
| IA não responde no WhatsApp | Assistente ligada? WhatsApp conectado (aba Automático)? Salve de novo em Assistente IA (liga o aviso na Evolution) · a cliente pode estar "pausada" (você respondeu há menos de 3h) |
| IA respondeu algo errado | Escreva a regra em "O que ela precisa saber" e teste de novo |
