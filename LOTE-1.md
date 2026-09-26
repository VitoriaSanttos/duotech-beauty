# DuoTech Beauty — Lote 1 (base)

Versão 1.0.0 · 26/09/2026

## O que tem neste lote

| Parte | O que faz |
|---|---|
| **Banco** (`sql/schema.sql`) | 21 tabelas, cada studio separado dos outros; não deixa marcar dois atendimentos no mesmo horário; atendimento concluído e pago vira entrada no financeiro sozinho |
| **Login** (`/entrar`) | Entrar, "esqueci minha senha" por e-mail, mostrar senha |
| **Seu painel DuoTech** (`/super`) | Números da plataforma, lista de studios com filtros, **+ Novo studio** (cria o login da profissional e serviços de exemplo), mensagem pronta com os acessos para mandar no WhatsApp, editar plano/situação/datas, "Recebi: +30 dias", trocar senha, excluir, **Entrar** no painel da cliente |
| **Painel do studio** (`/app`) | Início com resumo do dia, próximos atendimentos, gráfico dos 7 dias, aniversariantes, link de agendamento e primeiros passos; Configurações (dados, logo, cores ao vivo); Minha assinatura; Minha conta (trocar senha); aviso de teste e bloqueio automático quando vence |
| **App instalável** | Funciona no Android, iPhone e computador ("Adicionar à tela inicial") |

Agenda, Serviços, Clientes, Financeiro e Relatórios aparecem como **"Em construção"** até os próximos lotes.

## Estrutura

```
duotech-beauty/
├── index.html            → manda para /entrar
├── entrar/               → login (index.html + entrar.js)
├── super/                → seu painel DuoTech (index.html + super.js)
├── app/                  → painel do studio (index.html + app.js)
├── css/beauty.css        → todo o visual
├── js/config.js          → ⚠️ o único arquivo que você edita
├── js/base.js            → funções comuns
├── icons/                → ícones do app
├── manifest.webmanifest  → app instalável
├── sw.js                 → funciona com internet fraca + notificações
├── _redirects, _headers  → endereços e segurança no Netlify
├── sql/schema.sql        → banco completo
├── sql/tornar-super.sql  → transforma o seu login em dona da plataforma
└── supabase/functions/plataforma/index.ts → criar studio, trocar senha, excluir
```

---

## Passo a passo

### 1. Criar o banco
1. Supabase → abra o projeto **duotech-beauty** → **SQL Editor** → **New query**.
2. Abra o arquivo `sql/schema.sql`, copie **tudo**, cole e clique **Run**.
3. Deve aparecer **Success. No rows returned**.

> ⚠️ O `schema.sql` é para instalação do zero: se rodar de novo, **apaga os dados**. Nos próximos lotes eu mando arquivos de atualização que não apagam nada.

### 2. Criar o seu login
1. **Authentication → Users → Add user → Create new user**.
2. Seu e-mail + uma senha forte, marque **Auto Confirm User** → **Create user**.

### 3. Virar dona da plataforma
1. **SQL Editor → New query** → cole o conteúdo de `sql/tornar-super.sql`.
2. Troque `SEU-EMAIL@gmail.com` pelo e-mail do passo 2 → **Run**.
3. Deve aparecer 1 linha com **tipo = super**.

### 4. Desligar cadastro aberto (segurança)
**Authentication → Sign In / Providers → Email** → desligue **Allow new users to sign up** → **Save**.
(Só você cria logins, pelo painel.)

### 5. Criar a função "plataforma"
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Nome: `plataforma` (exatamente assim).
3. Apague o código de exemplo, cole o conteúdo de `supabase/functions/plataforma/index.ts`.
4. Em **Details/Settings** da função, deixe **Verify JWT** = **LIGADO**.
5. **Deploy**.

Não precisa criar segredos: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já vêm prontos no Supabase.

### 6. Endereço de recuperação de senha
**Authentication → URL Configuration**:
- **Site URL**: o endereço do Netlify (ex.: `https://duotech-beauty.netlify.app`)
- **Redirect URLs** → **Add URL**: `https://duotech-beauty.netlify.app/**`

### 7. Configurar o site
Abra `js/config.js` e preencha:
- `SUPABASE_URL` → **Project Settings → API → Project URL**
- `SUPABASE_ANON_KEY` → **Project Settings → API Keys** → chave **anon** ou **publishable**
- `SUPORTE_WHATSAPP` → seu WhatsApp com 55 + DDD (ex.: `5544999999999`)

> Nunca coloque a chave **service_role / secret** nesse arquivo.

### 8. Publicar
1. Suba **todos os arquivos e pastas** para o repositório `duotech-beauty` no GitHub
   (inclusive `_redirects` e `_headers` — no Windows eles podem parecer "sem nome", é normal).
2. O Netlify publica sozinho em cerca de 1 minuto (**Deploys → Published**).

---

## Teste do Lote 1

| Onde | Faça | Esperado |
|---|---|---|
| `/entrar` | Entrar com o seu login | Cai no painel **Studios** |
| `/super` | **+ Novo studio** → nome "Studio Teste", marque Sobrancelhas, e-mail de teste | Aparece "Studio criado!" e a mensagem com os acessos |
| `/super` | Botão **Enviar pelo WhatsApp** | Abre o WhatsApp com a mensagem pronta |
| `/super` | **Entrar** no Studio Teste | Abre o painel da cliente com a faixa "Você está no painel de… como DuoTech" |
| `/app` → Configurações | Enviar logo e trocar para "Lavanda" | Cores mudam na hora; logo aparece no menu |
| Aba anônima → `/entrar` | Entrar com o login do Studio Teste | Cai no **Início** do studio, com "Faltam 7 dias do seu teste" |
| `/super` → Editar | Situação **Bloqueada** → Salvar; recarregar o painel da cliente | Aparece a tela "Assinatura pendente" |
| `/super` → Editar | **Recebi: +30 dias** → Salvar | Situação vira **Pagando**; cliente volta a usar |
| Celular | Abrir `/entrar` → Adicionar à tela inicial | Ícone "D✦" na tela, abre sem barra do navegador |

## Se der erro

| Mensagem | Causa | Solução |
|---|---|---|
| "E-mail ou senha incorretos" | Senha errada ou usuário não confirmado | Authentication → Users → confira se o usuário está **Confirmed** |
| Entra e volta para o login | Falta o perfil | Rode de novo o `tornar-super.sql` com o e-mail certo |
| "Apenas a DuoTech pode fazer isso" | Seu perfil não é super | Passo 3 |
| "Failed to send a request to the Edge Function" | Função não criada ou com outro nome | Passo 5 (nome `plataforma`) |
| Tela branca | `config.js` errado | Confira a URL e a chave (sem espaços, entre aspas) |

Mande print se aparecer algo diferente.

---

## Próximo: Lote 2
Serviços (foto, preço, duração), horários de trabalho, folgas e bloqueios, e a **Agenda** (dia/semana/mês, arrastar para remarcar, agendamento pelo balcão).
