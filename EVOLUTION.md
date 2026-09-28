# DuoTech Beauty — Evolution API: guia completo (WhatsApp automático + Assistente IA)

Versão 2 · 27/09/2026 · Faça quando tiver o cartão de crédito e a primeira cliente para o Pro.

---

## 0. Visão geral

```
Studio Pro (painel) ── "Conectar meu WhatsApp" ──► função whatsapp (Supabase) ──► Evolution (servidor Oracle)
                                                          ▲                                 │
     despertador (pg_cron, a cada 15 min) ────────────────┘                                 ▼
                                                                      WhatsApp do studio envia lembretes, parabéns...
Cliente manda mensagem no WhatsApp do studio ──► Evolution ──webhook──► função whatsapp-ia ──► responde (Assistente IA)
```

- **Um servidor só** para todos os studios **e** para a TJ Marmitaria (cada número é uma "instância").
- O sistema **cria a instância sozinho** quando a profissional toca em "Conectar meu WhatsApp". Nos studios o nome é `beauty-` + endereço do link (ex.: `beauty-studio-ana-rosa`), para nunca misturar com as lojas da marmitaria.
- O celular da profissional continua funcionando normal: a Evolution entra como um **aparelho conectado**, igual ao WhatsApp Web.

### Quanto custa
| Peça | Custo |
|---|---|
| Oracle Cloud (servidor) | **Grátis** dentro do "Always Free" (o cartão é só verificação) |
| Evolution API | **Grátis** (código aberto) |
| Supabase (funções e despertador) | **Grátis** no plano atual |
| Assistente IA (opcional) | **Pago por uso** na Anthropic (você coloca crédito). O sistema limita o volume |

### Checklist antes de começar (≈ 1h30)
- [ ] Cartão de **crédito** físico no seu nome (débito, virtual e pré-pago costumam ser recusados)
- [ ] Computador (o Cloud Shell da Oracle roda no navegador, não precisa instalar nada)
- [ ] Acesso ao Supabase do **DuoTech Beauty** e ao `js/config.js` (para ver o endereço do projeto)
- [ ] Um celular com WhatsApp **Business** para testar (pode ser o seu ou o do primeiro studio Pro)

> Se você já criou o `duotech-server` para a TJ Marmitaria (guia `tj-comida-caseira/WHATSAPP.md`), **pule as Partes 1 a 3** e vá direto para a Parte 4: é o mesmo servidor.

---

## PARTE 1 — Conta na Oracle Cloud

1. Acesse **oracle.com/br/cloud/free** → **Comece gratuitamente**.
2. País **Brasil**, nome e e-mail → confirme o e-mail.
3. **Home Region: `Brazil East (Sao Paulo)`** (ou `Brazil Southeast (Vinhedo)`). ⚠️ **Não dá para trocar depois.**
4. Endereço, telefone e **cartão de crédito**. A Oracle faz uma cobrança pequena de verificação e estorna.
5. Aguarde o e-mail **"Your account is ready"** (de minutos a algumas horas).

### 1.1 Recomendado: virar "Pay As You Go" (continua grátis)
Na conta gratuita pura, a Oracle **pode desligar e apagar sozinha** um servidor "parado" (quando, por 7 dias, CPU, rede e memória ficam abaixo de 20%). O nosso servidor gasta pouco, então **corre esse risco**. Contas **Pay As You Go** não sofrem essa regra e **continuam sem pagar** tudo o que está dentro do Always Free.

1. Menu ☰ → **Billing & Cost Management** → **Upgrade and Manage Payment** → **Upgrade to Pay As You Go** → confirme com o mesmo cartão.
2. **Trave o gasto** (alerta de orçamento): ☰ → **Billing & Cost Management** → **Budgets** → **Create Budget** → valor **1** (US$) → alerta em **1%** para o seu e-mail → **Create**. Se algum dia aparecer cobrança, você fica sabendo na hora.
3. Regra de ouro: **só crie o que está marcado "Always Free-eligible"** (a máquina da Parte 2 é).

> Em junho/2026 a Oracle reduziu o grátis das máquinas Ampere para **2 OCPU e 12 GB no total** por conta. A máquina deste guia (1 OCPU / 6 GB) cabe com folga e ainda sobra metade.

---

## PARTE 2 — Criar o servidor

1. **cloud.oracle.com** → ☰ → **Compute** → **Instances** → **Create instance**.
2. **Name:** `duotech-server`.
3. **Image and shape → Edit:**
   - Image: **Canonical Ubuntu 22.04** (ou 24.04).
   - Shape: **Ampere** → **VM.Standard.A1.Flex** → **1 OCPU** e **6 GB** (selo "Always Free-eligible").
4. **Add SSH keys** → **Generate a key pair for me** → **Save private key** (guarde esse `.key` em lugar seguro, sem ele não se entra no servidor).
5. **Create**. Quando ficar **Running**, anote o **Public IP address**.

### 2.1 Abrir a porta 8080
1. Na página da instância → link da **Subnet** → **Security Lists** → **Default Security List**.
2. **Add Ingress Rules**: Source CIDR `0.0.0.0/0` · IP Protocol **TCP** · Destination Port Range `8080` → **Add Ingress Rules**.

> "Out of capacity" ao criar? É falta de máquina na região naquele momento: tente de novo mais tarde (madrugada costuma funcionar) ou troque o "Availability domain". **Não** use a VM.Standard.E2.1.Micro (1 GB): é fraca para a Evolution.

---

## PARTE 3 — Instalar a Evolution

### 3.1 Entrar no servidor
Painel da Oracle → ícone **`>_` (Cloud Shell)** no topo → menu ⚙ do Cloud Shell → **Upload** → envie o arquivo `.key`. Depois:
```bash
chmod 400 ssh-key-*.key
ssh -i ssh-key-*.key ubuntu@SEU_IP
```
Responda `yes` na primeira vez.

### 3.2 Firewall do Ubuntu e Docker (um bloco por vez)
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 8080 -j ACCEPT
sudo netfilter-persistent save
```
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit
```
Entre de novo com o mesmo `ssh` do 3.1.

### 3.3 Arquivos da Evolution
```bash
mkdir -p ~/evolution && cd ~/evolution
nano docker-compose.yml
```
Cole, depois **Ctrl+O**, **Enter**, **Ctrl+X**:
```yaml
services:
  api:
    container_name: evolution_api
    image: evoapicloud/evolution-api:latest
    restart: always
    depends_on: [redis, evolution-postgres]
    ports:
      - "8080:8080"
    volumes:
      - evolution_instances:/evolution/instances
    env_file: .env
    logging: { driver: json-file, options: { max-size: "20m", max-file: "3" } }

  redis:
    container_name: evolution_redis
    image: redis:7
    restart: always
    command: redis-server --port 6379 --appendonly yes
    volumes:
      - evolution_redis:/data

  evolution-postgres:
    container_name: evolution_postgres
    image: postgres:15
    restart: always
    environment:
      - POSTGRES_DB=evolution
      - POSTGRES_USER=evolution
      - POSTGRES_PASSWORD=TROQUE_SENHA_DO_BANCO
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  evolution_instances:
  evolution_redis:
  postgres_data:
```
```bash
nano .env
```
```ini
SERVER_URL=http://SEU_IP:8080
AUTHENTICATION_API_KEY=TROQUE_POR_UMA_SENHA_GRANDE_E_DIFICIL

DATABASE_ENABLED=true
DATABASE_PROVIDER=postgresql
DATABASE_CONNECTION_URI=postgresql://evolution:TROQUE_SENHA_DO_BANCO@evolution-postgres:5432/evolution?schema=public
DATABASE_CONNECTION_CLIENT_NAME=evolution
DATABASE_SAVE_DATA_INSTANCE=true
DATABASE_SAVE_DATA_NEW_MESSAGE=false
DATABASE_SAVE_MESSAGE_UPDATE=false
DATABASE_SAVE_DATA_CONTACTS=false
DATABASE_SAVE_DATA_CHATS=false

CACHE_REDIS_ENABLED=true
CACHE_REDIS_URI=redis://redis:6379/6
CACHE_REDIS_PREFIX_KEY=evolution
CACHE_LOCAL_ENABLED=false

CONFIG_SESSION_PHONE_CLIENT=DuoTech
CONFIG_SESSION_PHONE_NAME=Chrome
DEL_INSTANCE=false
```
- `TROQUE_SENHA_DO_BANCO`: a **mesma** senha nos dois arquivos (só letras e números).
- `AUTHENTICATION_API_KEY`: a **senha mestra** da Evolution. Use 30+ letras e números (ex.: gere em um gerador de senhas). **Anote**: vai para o Supabase. Quem tiver essa senha controla os WhatsApps conectados, então não mande por WhatsApp nem coloque no site.

### 3.4 Ligar e conferir
```bash
docker compose up -d
docker compose ps                  # os 3 devem estar "running"
docker logs --tail 50 evolution_api
```
No navegador: `http://SEU_IP:8080` → mensagem de boas-vindas da Evolution ✅
Painel da Evolution: `http://SEU_IP:8080/manager` (entra com a `AUTHENTICATION_API_KEY`).

---

## PARTE 4 — Ligar no Supabase (projeto do DuoTech Beauty)

### 4.1 Funções
| Função | Onde está o código | Verify JWT |
|---|---|---|
| `whatsapp` | `supabase/functions/whatsapp/index.ts` (**use a versão deste pacote**: limites novos) | **DESLIGADO** |
| `whatsapp-ia` (opcional, Assistente IA) | `supabase/functions/whatsapp-ia/index.ts` | **DESLIGADO** |

Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor** → nome exato → cole o código → **Deploy** → **Details** → **Verify JWT: desligado** → **Save**. Se a função já existe: abra → **Code** → cole → **Deploy**.

### 4.2 Secrets (Edge Functions → Secrets → Add new secret)
| Nome | Valor | Obrigatório |
|---|---|---|
| `EVOLUTION_URL` | `http://SEU_IP:8080` (sem barra no final) | sim |
| `EVOLUTION_APIKEY` | a `AUTHENTICATION_API_KEY` do `.env` | sim |
| `CRON_TOKEN` | senha inventada, ex.: `beautyRobo2026` | sim |
| `IA_TOKEN` | outra senha inventada, ex.: `iaDuotech2026` | só com IA |
| `ANTHROPIC_API_KEY` | chave `sk-ant-...` (Parte 7) | só com IA |
| `SITE_URL` | `https://seusite.netlify.app` | opcional |
| `WA_LIMITE_DIA` / `WA_MAX_RODADA` / `WA_PAUSA_MIN` / `WA_PAUSA_MAX` | só se quiser mudar os limites (Parte 9) | não |

### 4.3 Despertador (a cada 15 minutos)
1. **Database → Extensions** → ligue **`pg_cron`** e **`pg_net`**.
2. Abra `sql/agendar-whatsapp.sql` e troque **duas coisas**:
   - `SEU-PROJETO` → o código do seu projeto. Ele está no `js/config.js`, na linha `SUPABASE_URL`.
     Ex.: se lá está `https://abcdxyz123.supabase.co`, a linha fica `https://abcdxyz123.supabase.co/functions/v1/whatsapp`.
   - `SEU_CRON_TOKEN` → a **mesma** senha que você colocou no Secret `CRON_TOKEN`.
3. **SQL Editor** → cole → **Run** → no resultado deve aparecer `beauty-whatsapp | */15 * * * * | true`.

---

## PARTE 5 — Liberar o Pro para vender

1. Seu `/super` → **Meu Pix e planos** → ligue **"Plano Pro liberado"**.
2. Studio que vai usar: ela escolhe o Pro em **Minha assinatura** (ou você muda em `/super` → Editar studio → Plano).

## PARTE 6 — Conectar o WhatsApp de um studio

No painel do studio (ou `/super` → Entrar no studio):
1. **WhatsApp → Automático → Conectar meu WhatsApp** → aparece o QR Code.
2. No celular do studio: WhatsApp → **⋮** (ou Configurações) → **Aparelhos conectados** → **Conectar aparelho** → leia o QR.
3. Status **Conectado** ✅ → **Mandar teste** → chegou? → ligue **Envio automático**.

A partir daí, **entre 8h e 20h**, saem sozinhos: confirmação de quem agendou, lembrete da véspera e do dia, parabéns com vale, pós-atendimento (com pedido de avaliação) e "hora de voltar".

## PARTE 7 — Assistente IA (opcional, por studio)

1. Crie a conta em **console.anthropic.com** → **Billing** → coloque crédito → **API Keys → Create Key** → copie `sk-ant-...` → Secret `ANTHROPIC_API_KEY` (4.2). Crie também o Secret `IA_TOKEN`.
2. Faça o deploy da função `whatsapp-ia` (4.1) e atualize a `whatsapp`.
3. Studio Pro → **WhatsApp → Assistente IA** → **Testar como cliente** (funciona mesmo sem WhatsApp conectado).
4. Ligue **Assistente ligada** → **Salvar** (o sistema liga sozinho o aviso de mensagens na Evolution).
5. Teste com outro celular: mande "quanto custa a henna?" para o WhatsApp do studio.

## PARTE 8 — Teste final

| Teste | Esperado |
|---|---|
| `http://SEU_IP:8080` | Boas-vindas da Evolution |
| Painel → WhatsApp → Automático | Conectado ✅ · "Mandar teste" chega no celular |
| Agende pelo link (outro celular) e espere até 15 min | Chega a confirmação no WhatsApp da cliente |
| Supabase → **Table Editor → whatsapp_log** | Linha com `modo = auto` e `ok = true` |
| Supabase → Edge Functions → whatsapp → **Logs** | A cada 15 min: resumo "1 enviada(s) · 1/80 hoje" |
| Mande mensagem para o studio (com IA ligada) | Resposta em ~10 segundos |
| Responda você mesma a cliente pelo celular do studio | A IA para de responder essa cliente por 3 h |

---

## PARTE 9 — Limites (o que aguenta)

| Onde | Limite | Na prática |
|---|---|---|
| **Oracle** (grátis) | 2 OCPU + 12 GB no total · 200 GB de disco · 10 TB/mês de saída | A máquina de 1 OCPU/6 GB aguenta dezenas de números conectados (estimativa: cada número usa pouca memória). Se ficar lenta, suba para 2 OCPU/12 GB (ainda grátis) |
| **Evolution** | Sem limite de instâncias no programa | O limite é a memória do servidor. Confira com `docker stats` |
| **WhatsApp** | Até **4 aparelhos conectados** por número · se o **celular principal ficar 14 dias sem uso**, os aparelhos conectados caem | A Evolution ocupa 1 dos 4. O celular do studio precisa ser usado e ter internet |
| **Envio automático** (este sistema) | Só entre **8h e 20h** · no máximo **6 por rodada** (a cada 15 min) · **80 por dia** por studio · **8 a 20 s** entre mensagens · para se der 2 erros seguidos | Um studio de uma profissional manda de 5 a 30 por dia: sobra muito. Mude pelos Secrets `WA_*` se precisar |
| **Assistente IA** | **30 respostas por cliente/dia** · **400 por studio/dia** · espera 7 s para juntar mensagens | Evita conta alta e conversa infinita |
| **Supabase** (grátis) | 500 mil chamadas de função/mês · cada função roda até ~150 s | Despertador = ~3 mil/mês. Cada mensagem recebida (IA) = 1 chamada |
| **Anthropic** | Cobra por uso; sem crédito, para de responder | Acompanhe em console.anthropic.com → Usage. Coloque alerta de gasto |

---

## PARTE 10 — Risco de bloqueio do WhatsApp (leia com calma)

**A verdade:** a Evolution conecta pelo mesmo caminho do WhatsApp Web, que **não é a API oficial** da Meta. A Meta pode bloquear números que usam automação não oficial, principalmente quando parecem **disparo em massa**. O risco **não é zero**.

**Por que o nosso risco é baixo:**
- Só mandamos mensagens **para clientes da própria profissional**, sobre **horários marcados** (confirmação, lembrete, pós, aniversário), nunca propaganda em massa.
- Volume pequeno, horário comercial, intervalos humanos, textos personalizados com o nome da cliente.
- A IA só **responde** quem escreveu primeiro.

### O que causa bloqueio
| Causa | O sistema já protege? | O que a profissional deve fazer |
|---|---|---|
| Muitas mensagens em pouco tempo | ✅ limites da Parte 9 | Não aumentar os limites sem necessidade |
| Número **novo** ou parado há meses | ❌ | Usar o número que ela já usa com as clientes. Número novo: **aquecer 1 a 2 semanas** conversando normal antes de ligar o automático |
| Mensagem igual para muita gente | ✅ textos com nome, serviço e horário | Não copiar e colar promoção para a lista inteira |
| Clientes **bloqueando/denunciando** | ❌ | Mandar só para quem é cliente; pedir para salvar o contato; tirar quem pedir para parar |
| Promoção em massa pelo número | ❌ | Promoções: **Status do WhatsApp** e Instagram (o relâmpago já gera o texto) |
| Celular sem internet por dias | ❌ | Manter o celular do studio ligado e com internet |

### Boas práticas (mande para cada studio Pro)
1. Use **WhatsApp Business** com nome, foto, endereço e horário preenchidos.
2. Peça às clientes para **salvar o contato** do studio (no pós-atendimento e no link).
3. Nas primeiras 2 semanas, deixe o **Envio automático** ligado, mas acompanhe as respostas.
4. **Responda** as clientes que respondem os lembretes (conversa de mão dupla é sinal de uso normal).
5. Nunca use o número para lista de transmissão de promoção para centenas de pessoas.

### Se o número for bloqueado (passo a passo)
1. **No painel:** WhatsApp → Automático → **Desconectar** e desligue o **Envio automático** (o 1 toque continua funcionando pelo WhatsApp do próprio celular).
2. **No celular:** abra o WhatsApp → aparece o aviso de conta banida/restrita → toque em **Solicitar análise** (ou "Suporte") e explique: "uso o WhatsApp para confirmar horários das minhas clientes do salão".
3. Aguarde a resposta (de horas a alguns dias). Bloqueio **temporário** costuma voltar sozinho.
4. Voltou? Espere **3 a 7 dias** usando só manual antes de reconectar o automático.
5. Banimento **definitivo**: a profissional precisa de outro número. Os dados do sistema (clientes, agenda) não se perdem. Aqueça o número novo 1 a 2 semanas antes de conectar.
6. Se isso acontecer com mais de um studio, pare e avalie migrar para a **API oficial (WhatsApp Cloud API)**: sem risco de banimento por automação, mas **cobra por conversa** e tem aprovação de modelos de mensagem. Dá para trocar só a função `whatsapp` no futuro, sem mudar o painel.

---

## PARTE 11 — Erros e soluções

### Oracle
| Sintoma | Solução |
|---|---|
| Cartão recusado | Crédito físico no seu nome; tente outro banco; confira se o cartão aceita compras internacionais |
| Conta não ativa depois de horas | Veja o spam; a Oracle às vezes pede documento: responda o e-mail deles |
| "Out of capacity" | Tente mais tarde (madrugada) ou outro Availability domain; 1 OCPU/6 GB é mais fácil que 4/24 |
| Servidor sumiu / parado | Conta gratuita + servidor ocioso = recolhido. Faça a **Parte 1.1** (Pay As You Go) e recrie com este guia; depois reconecte os QR Codes |
| Perdi o arquivo `.key` | Instância → **Console connection** (acesso de emergência) ou crie outra instância |

### Servidor / Evolution
| Sintoma | Solução |
|---|---|
| `http://SEU_IP:8080` não abre | Refaça a porta (2.1) **e** o `iptables` (3.2). Confira `docker compose ps` |
| `evolution_api` reiniciando sem parar | `docker logs --tail 100 evolution_api`. Quase sempre: senha do banco diferente entre `docker-compose.yml` e `.env` |
| Depois de reiniciar o servidor nada volta | `cd ~/evolution && docker compose up -d` |
| Atualizei (`pull`) e parou de funcionar | Volte para a versão anterior: no `docker-compose.yml` troque `latest` pela versão que funcionava (ex.: `v2.3.x`, veja nos logs) e `docker compose up -d`. Só atualize quando precisar de correção |
| Disco cheio | `docker system prune -f` (limpa imagens velhas; não apaga as conexões) |

### Supabase
| Sintoma | Solução |
|---|---|
| Painel: "Servidor não configurado" | Faltam os Secrets `EVOLUTION_URL` / `EVOLUTION_APIKEY` |
| "Não consegui criar a conexão na Evolution (401)" | `EVOLUTION_APIKEY` diferente da `AUTHENTICATION_API_KEY` |
| "O WhatsApp automático é do plano Pro" | Studio no Básico: mude o plano (Parte 5) |
| Conectado, mas nada sai sozinho | 1) Rodou o despertador (4.3)? 2) Está entre 8h e 20h? 3) "Envio automático" ligado? 4) Logs da função `whatsapp` mostram o motivo por studio |
| Logs: "token inválido" | `SEU_CRON_TOKEN` do SQL diferente do Secret `CRON_TOKEN`: rode o `agendar-whatsapp.sql` de novo |
| Logs: "limite do dia (80) atingido" | Normal: continua amanhã. Se o studio precisa de mais, Secret `WA_LIMITE_DIA` (com cuidado) |
| Logs: "parou: Evolution 500" | WhatsApp caiu no meio: veja o status no painel e reconecte; as mensagens não enviadas saem na próxima rodada |
| Mensagem saiu duas vezes | Não deve acontecer (cada mensagem tem uma chave). Se acontecer, veja se não há **dois** despertadores: `select * from cron.job;` e apague o repetido com `select cron.unschedule('nome');` |

### WhatsApp
| Sintoma | Solução |
|---|---|
| QR não aparece | `docker logs evolution_api`; toque de novo em Conectar (o QR expira em ~40 s) |
| "Não foi possível conectar o aparelho" | Celular já tem 4 aparelhos conectados: remova um em Aparelhos conectados |
| Desconecta sozinho | Celular ficou sem internet / sem uso por muitos dias, ou alguém removeu o aparelho. Reconecte pelo QR |
| Cliente não recebe e o log diz "número sem WhatsApp" | O número da cliente está errado no cadastro (confira DDD) |
| Número bloqueado | Parte 10 → "Se o número for bloqueado" |

### Assistente IA
| Sintoma | Solução |
|---|---|
| Testar: "Falta o segredo ANTHROPIC_API_KEY" | Parte 7, passo 1 |
| Testar: "credit balance is too low" | Coloque crédito em console.anthropic.com → Billing |
| Não responde no WhatsApp | Assistente ligada? WhatsApp conectado? Salve de novo na aba Assistente IA (religa o aviso). Veja se a cliente não está pausada (você respondeu há menos de 3 h ou ela pediu atendimento há menos de 12 h) |
| Painel da Evolution → instância → Webhook está vazio | Salve de novo a aba Assistente IA ou configure na mão: URL `https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-ia?k=SEU_IA_TOKEN`, **Webhook by Events** desligado, **Base64** desligado, evento **MESSAGES_UPSERT** |
| Resposta errada ou inventada | Escreva a regra em "O que ela precisa saber" e teste de novo; confira preços e serviços cadastrados |
| Conta da Anthropic alta | Veja Usage; reduza para "Só fora do meu horário"; os limites da Parte 9 já seguram excessos |

---

## PARTE 12 — Manutenção (5 minutos por mês)

```bash
ssh -i ssh-key-*.key ubuntu@SEU_IP
cd ~/evolution
docker compose ps                  # tudo "running"?
docker stats --no-stream           # memória e CPU
df -h /                            # disco
sudo apt update && sudo apt -y upgrade   # segurança do Ubuntu (uma vez por mês)
```
- **Supabase → Edge Functions → whatsapp → Logs**: confira se as rodadas estão enviando.
- **Oracle → Billing → Cost Analysis**: deve estar **0**.
- **Anthropic → Usage** (se usar a IA).
- Atualizar a Evolution só quando precisar: `docker compose pull && docker compose up -d` (e testar logo em seguida).

## Segurança
- A `AUTHENTICATION_API_KEY` é a chave de todos os WhatsApps: senha longa, só no `.env` e nos Secrets do Supabase.
- Nunca deixe a porta 5432 (banco) ou 6379 (redis) abertas na Oracle: só a **8080** (e a 22 do SSH, que já vem).
- Guarde o arquivo `.key` e as senhas num gerenciador de senhas.
