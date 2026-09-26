# DuoTech Beauty — Lote 2 (Serviços, horários e Agenda)

Versão 1.1.0 · 26/09/2026 · **não precisa mexer no banco** (as tabelas já vieram no Lote 1)

## O que tem de novo

| Onde | O que faz |
|---|---|
| **Serviços** (menu Serviços → aba Serviços) | Cadastro com foto, categoria, preço, duração (botões rápidos 15 min a 3h), descrição, "lembrar de voltar em X dias", sinal (Pro), "aparece no link" e "ativo". Filtro por categoria |
| **Horários** (aba Horários) | Liga/desliga cada dia, horário de entrada e saída, **pausa para almoço**, "Copiar segunda para todos". Configura o link: de quantos em quantos minutos oferecer horário, antecedência mínima, até quantos dias à frente, ligar/desligar o link |
| **Folgas e bloqueios** (aba Folgas) | Dia inteiro, vários dias (férias) ou só um horário, com motivo. Avisa se já tem cliente marcada no período |
| **Agenda** | Visões **Dia, Semana, Mês e Lista** (lembra a última escolhida). Cores por categoria, ícone do status, 🔗 quando a cliente agendou pelo link. Horários fora do expediente e folgas aparecem sombreados. Total de atendimentos e valor previsto do período |
| **Agendar pelo balcão** | Botão **+**, ou clicar/arrastar num horário vazio. Busca a cliente por nome ou WhatsApp, ou cadastra na hora. O serviço preenche duração e valor. Avisa se está fora do horário, em folga ou **chocando com outra cliente** (esse último não deixa salvar). Abre o WhatsApp com a confirmação pronta |
| **Remarcar arrastando** | Arraste o atendimento para outro horário (no celular: segure e arraste). Puxe a borda de baixo para mudar a duração. Depois aparece o botão **Avisar** a cliente |
| **Detalhes do atendimento** | Confirmar → Iniciar → **Concluir** (forma de pagamento Pix/Dinheiro/Crédito/Débito/Cortesia, desconto, "já recebi"). Faltou, Cancelar (oferece avisar a cliente), Reativar, Desfazer conclusão, Excluir. Mensagens prontas no WhatsApp: confirmação, lembrete, remarcação e agradecimento |
| **Financeiro automático** | Atendimento concluído e recebido já entra no financeiro (aparece no Início em "Recebido hoje" e "No mês") |
| **Celular** | Deslize o dedo para o lado na agenda para trocar de dia/semana |

## Arquivos deste lote

| Arquivo | O que fazer |
|---|---|
| `app/index.html` | substituir |
| `app/app.js` | substituir |
| `app/agenda.js` | **novo** |
| `app/servicos.js` | **novo** |
| `css/beauty.css` | substituir |
| `js/base.js` | substituir |
| `super/super.js` | substituir |
| `sw.js` | substituir |

> ⚠️ **Não substitua o `js/config.js`** — ele tem as suas chaves do Supabase e não mudou.

## Passo a passo

1. Baixe o `duotech-beauty-lote2.zip` e descompacte.
2. No GitHub, abra o repositório `duotech-beauty` → **Add file → Upload files**.
3. Arraste as pastas **`app`**, **`css`**, **`js`**, **`super`** e o arquivo **`sw.js`** de dentro da pasta descompactada.
   (O GitHub substitui os arquivos com o mesmo nome e mantém o `config.js`, porque ele não está no zip.)
4. **Commit changes**. O Netlify publica em cerca de 1 minuto.
5. No celular/computador, feche e abra o sistema de novo (ou puxe a tela para baixo) para pegar a versão nova.
   No rodapé do menu deve aparecer **1.1.0 (Lote 2)**.

## Teste do Lote 2

| Onde | Faça | Esperado |
|---|---|---|
| Serviços | Editar um serviço de exemplo, pôr foto e preço | Foto aparece no cartão |
| Serviços → Horários | Ligar pausa 12:00–13:30 na segunda, "Copiar segunda para todos", **Salvar** | "Salvo!"; na Agenda, o almoço aparece sombreado |
| Serviços → Folgas | Bloquear amanhã, "Só um horário", 15:00–16:00, motivo Curso | Aparece na lista e listrado na Agenda |
| Agenda | Botão **+** → digitar um nome novo → "Cadastrar…" → WhatsApp → serviço → Agendar | Atendimento aparece na cor da categoria; abre o WhatsApp com a confirmação |
| Agenda | Tentar agendar outra cliente no mesmo horário | Aviso vermelho "Choca com…" e não salva |
| Agenda | Arrastar o atendimento para outro horário | Pergunta, remarca e mostra o botão "Avisar" |
| Agenda | Tocar no atendimento → Concluir → Pix → Concluir | Fica clarinho com ✓✓; no **Início**, "Recebido hoje" soma o valor |
| Agenda | Tocar num concluído → Desfazer conclusão | Valor sai do "Recebido hoje" |
| Celular | Visão Dia e deslizar o dedo para a esquerda | Vai para o dia seguinte |

## Se der erro

| O que aparece | Causa | Solução |
|---|---|---|
| Agenda em branco / "FullCalendar is not defined" | `app/index.html` antigo | Suba o `app/index.html` deste lote |
| Menu mostra ainda 1.0.0 | Versão antiga guardada no aparelho | Feche o app/aba e abra de novo; no computador, Ctrl+Shift+R |
| "Já existe um atendimento nesse horário" | Horário ocupado (o banco não deixa encaixar por cima) | Escolha outro horário ou mude a duração |
| Foto do serviço não sobe | Bucket `fotos` não criado | Rode de novo só o final do `schema.sql` (parte "FOTOS") — ou me mande print |

## Próximo: Lote 3
Link de agendamento da cliente (`seusite/nome-do-studio`): escolhe o serviço, vê os horários livres calculados pela sua agenda, cria conta com WhatsApp + senha, remarca/cancela, e o seu celular **apita** a cada agendamento novo.
