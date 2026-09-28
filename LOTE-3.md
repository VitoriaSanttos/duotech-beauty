# DuoTech Beauty — Lote 3 (Link de agendamento + avisos no celular)

Versão 1.2.0 · 26/09/2026

## O que tem de novo

| Onde | O que faz |
|---|---|
| **Link do studio** (`seusite.com/nome-do-studio`) | Capa com logo, cores, WhatsApp, Instagram e "Como chegar". 3 passos: **serviço → dia e horário → confirmar** |
| **Horários livres** | Calculados sozinhos pela agenda: respeitam horário de trabalho, pausa, folgas, atendimentos marcados, duração do serviço, antecedência mínima e "até quantos dias à frente". Dias lotados aparecem apagados |
| **Conta da cliente** | Primeira vez: nome + WhatsApp + senha (+ aniversário opcional). Depois só WhatsApp + senha. Se ela já era sua cliente do balcão, a conta junta com o cadastro dela |
| **Depois de agendar** | Tela "Agendado! ✨", botões **Google Agenda** e **iPhone/outros** (lembrete 2h antes no celular dela) e "Avisar o studio no WhatsApp" |
| **Minha conta (cliente)** | Próximos horários com **Remarcar** e **Cancelar** (até 1 hora antes, ou a sua antecedência mínima se for maior), histórico e trocar senha |
| **Segurança** | Cliente só vê e mexe nos próprios horários; 5 senhas erradas = espera 15 min; máximo de 3 horários futuros por cliente; dois agendamentos no mesmo horário são impossíveis (mesmo se duas clientes tocarem juntas) |
| **Avisos no celular** (menu **Avisos no celular**) | Seu celular **toca** a cada agendamento, remarcação ou cancelamento pelo link — mesmo com o app fechado. Botões Ligar, Testar e **Verificar** (mostra o que corrigir) |
| **Painel ao vivo** | Com o sistema aberto, chega o aviso na tela com som e a Agenda/Início atualizam sozinhos |
| **Senha da cliente** | Esqueceu a senha? Na Agenda, toque no atendimento dela → **Senha do link** → abre o WhatsApp com a senha nova |

## Arquivos deste lote

| Arquivo | O que fazer |
|---|---|
| `sql/atualizacao-1.2.sql` | **rodar no Supabase** (não apaga nada) |
| `supabase/functions/notificar/index.ts` | **nova função** |
| `studio/index.html`, `studio/studio.js` | **novos** (página da cliente) |
| `css/studio.css` | **novo** |
| `app/avisos.js` | **novo** |
| `app/index.html`, `app/app.js`, `app/agenda.js` | substituir |
| `css/beauty.css`, `js/base.js`, `sw.js`, `_redirects` | substituir |

> ⚠️ **Não substitua o `js/config.js`.** O arquivo `CHAVES-VAPID.txt` vai separado — **não suba para o GitHub**.

---

## Passo a passo

### 1. Banco
Supabase → **SQL Editor** → New query → cole o `sql/atualizacao-1.2.sql` → **Run** → deve aparecer **Success**.

### 2. Função `notificar`
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Nome: `notificar` (exatamente assim).
3. Cole o conteúdo de `supabase/functions/notificar/index.ts` → **Deploy**.
4. Abra a função → **Details/Settings** → **Verify JWT** = **DESLIGADO** → Save.
   (A página da cliente precisa chamar essa função sem login. Ela só manda aviso do que o banco marcou, então não dá para usar para spam.)

### 3. Segredos dos avisos
**Edge Functions → Secrets → Add new secret** — crie os 3 com os valores do arquivo `CHAVES-VAPID.txt`:

| Nome | Valor |
|---|---|
| `VAPID_PUBLIC_KEY` | a chave pública do arquivo |
| `VAPID_PRIVATE_KEY` | a chave privada do arquivo |
| `VAPID_SUBJECT` | `mailto:` + seu e-mail |

Não precisa colocar nada no `config.js`: o painel pega a chave pública direto da função.

### 4. Tempo real (confirmar)
**Database → Publications → supabase_realtime** → confira se **agendamentos** está marcado.
(O `atualizacao-1.2.sql` já liga; é só conferir.)

### 5. Site
GitHub → **Add file → Upload files** → arraste as pastas `app`, `css`, `js`, `studio` e os arquivos `sw.js` e `_redirects` → **Commit**.
O Netlify publica em ~1 minuto. No rodapé do menu deve aparecer **1.2.0 (Lote 3)**.

### 6. Ligar os avisos no celular
No celular (Chrome no Android; no iPhone, **adicione à Tela de Início** e abra pelo ícone):
**Mais → Avisos → Ligar avisos → Permitir**. Deve chegar "Tudo certo! 🔔".
Faça isso em **cada aparelho** que você usa.

---

## Teste do Lote 3

| Onde | Faça | Esperado |
|---|---|---|
| Aba anônima → `seusite.com/nome-do-studio` | Abrir | Capa com logo e cores do studio, lista de serviços |
| Link | Escolher serviço | Aparecem os dias; os lotados/fechados ficam apagados |
| Link | Escolher horário → Primeira vez → nome, WhatsApp, senha → Continuar | "Agendado! ✨" |
| Celular da profissional | — | Toca: "Novo agendamento ✨ · Mariana · Brow lamination · dom 27/09 14:00" |
| Painel aberto na Agenda | — | Aviso na tela com som e o horário aparece com 🔗 |
| Link | Voltar e tentar o mesmo horário | O horário não aparece mais |
| Link → Entrar (topo) → Minha conta | Remarcar para outro horário | Celular toca "Horário remarcado 🔁" |
| Link → Minha conta | Cancelar | Celular toca "Horário cancelado ❌"; na agenda some (ou aparece riscado com "Mostrar cancelados") |
| `/super` → Editar → Situação **Bloqueada** | Abrir o link | "Agenda online pausada" |
| Serviços → Horários | Desligar "Link de agendamento ligado" | O link mostra "Agenda online pausada" |
| Agenda → atendimento → **Senha do link** | — | Abre o WhatsApp com a senha nova; a senha antiga para de funcionar |

## Se der erro

| O que aparece | Causa | Solução |
|---|---|---|
| Link abre "Page not found" do Netlify | `_redirects` não subiu | Suba o `_redirects` (no Windows pode aparecer sem nome) |
| "Studio não encontrado" | Endereço diferente do cadastrado | Confira o endereço em `/super` → Editar |
| "Could not find the function link_studio" | Faltou o passo 1 | Rode o `atualizacao-1.2.sql` |
| Não aparece nenhum horário | Serviço fora do link, dia fechado ou antecedência grande | Serviços → "Aparece no link"; Horários → dias abertos |
| Celular não toca | Algum passo dos avisos | **Avisos → Verificar**: mostra em vermelho o que corrigir |
| "chaves VAPID diferentes" | Trocou as chaves depois de ligar | Avisos → Desligar → Ligar |

---

## Próximo: Lote 4
**WhatsApp automático** pela Evolution API (no seu `duotech-server`): confirmação na hora em que a cliente agenda, lembrete 24h e 2h antes com "responda 1 para confirmar", aviso de cancelamento e mensagem de pós-atendimento — sem ninguém precisar tocar em enviar.
