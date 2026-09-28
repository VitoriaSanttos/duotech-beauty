# DuoTech Beauty · Segurança (versão 1.9)

Fiz uma auditoria completa do sistema: banco de dados, páginas, link de agendamento, funções do Supabase e configuração do site.
Cada ataque encontrado foi **testado antes e depois** da correção. Este guia explica o que mudou e o que **você** precisa fazer (tem coisas que só você consegue ligar, nos painéis).

---

## 1. Como instalar (nesta ordem)

1. **Banco de dados**: Supabase → *SQL Editor* → cole o arquivo `sql/atualizacao-1.9.sql` → **Run**.
   Pode rodar mais de uma vez sem problema.
2. **Arquivos do site**: suba a pasta toda no GitHub/Netlify como sempre.
   O pacote **não traz** o `js/config.js` (é o arquivo com as suas chaves). O seu continua valendo, **não apague**.
3. **Funções do Supabase**: atualize as 5 funções, colando o código novo de cada uma (*Edge Functions → função → Code → Deploy*):
   `plataforma`, `whatsapp`, `whatsapp-ia`, `agenda-ics`, `notificar`.
4. **Configurações do Supabase Auth** (seção 3 abaixo).
5. **Teste** (seção 5 abaixo).

> Se algum dia você já tiver ligado o **Assistente IA** de algum studio: depois de atualizar, abra o painel do studio → *WhatsApp* → aba *Assistente IA* → desligue e ligue de novo. Isso cria a chave nova, que é única de cada studio.

---

## 2. O que foi corrigido

### Contas das clientes (link de agendamento)
| Problema encontrado | Como ficou |
|---|---|
| Alguém podia **criar senha para uma cliente que já existia** (cadastrada pelo studio) só sabendo o WhatsApp dela, e ver os horários dela | Agora aparece "Você já é cliente do studio 💖" e um botão **Pedir minha senha** pelo WhatsApp do studio. A senha só é entregue pelo studio |
| Dava para **chutar senhas** sem limite | Depois de 5 erros, o login trava por 15 min (depois 30, 60… até 4 h) |
| A mensagem de erro dizia se o WhatsApp tinha conta ou não | Mensagem única: "WhatsApp ou senha incorretos" |
| Senha mínima de 4 caracteres | Mínimo de **6** para senhas novas (as antigas continuam entrando) |
| Senhas geradas pelo studio eram previsíveis | Geradas com sorteio criptográfico (10 caracteres) |
| Trocar a senha não derrubava outros celulares | Trocar a senha desconecta os outros aparelhos |

### Dados entre studios (um studio mexendo no de outro)
- Um studio conseguia **ligar dados de outro studio** (cliente, serviço, produto, pacote…) nos próprios registros. Agora o banco confere **em 17 tabelas** que tudo pertence ao mesmo studio.
- Estoque e pontos de fidelidade agora filtram sempre pelo studio certo.

### Assinatura (dinheiro)
- Um studio pagando o Básico podia **mudar para o Pro sem pagar a diferença**. Agora a mudança para um plano mais caro fica **"pedida"** e só vale quando você confirma o pagamento.
  Na tela *Minha assinatura* aparece o aviso, e o Pix já vem com o valor do plano novo.
- Pagamento recusado: o studio só pode informar de novo depois de 3 dias (evita ficar liberando acesso com "já paguei" falso).
- Assistente IA e WhatsApp automático só ficam ligados no plano Pro, mesmo se alguém tentar ligar "por fora".
- Suas **anotações internas** sobre cada studio (campo Observações no Super) ficavam visíveis para o próprio studio. Agora ficam numa tabela que só você enxerga.

### Links, fotos e cores (ataques pela tela)
- Um studio mal-intencionado podia colocar **código escondido** no link da logo, da foto, das cores ou do Google, e esse código rodaria no celular das clientes (roubo de sessão).
  Agora existem **duas travas**: o banco só aceita fotos do seu próprio Storage, cores no formato `#RRGGBB` e links `https://`; e as páginas limpam tudo antes de mostrar.
- Nomes de clientes são sempre mostrados como texto (nunca como código).
- As fotos do Storage agora só podem ser listadas por quem é do studio.
- Vale-presente: códigos de 10 caracteres (antes eram curtos e dava para adivinhar) e limite de 30 vales por hora por studio.

### Funções do Supabase
- **Assistente IA**: cada studio tem a própria chave assinada. Antes existia uma chave única para todos: quem descobrisse, podia gastar sua conta da IA fingindo ser qualquer studio.
- **Simulador da IA**: limite de 30 testes por hora e só funciona com assinatura em dia (protege seu custo na Anthropic).
- **WhatsApp**: studio com assinatura vencida não conecta nem envia. A senha do agendador (`CRON_TOKEN`) é comparada de forma segura.
- **Criar studio**: senha mínima de **8** caracteres; o nome da conexão na Evolution agora é único e difícil de adivinhar (`beauty-nome-xxxxxxxx`); cores validadas.
- **Excluir studio**: agora também **apaga o WhatsApp** do studio na Evolution (antes a conexão ficava ligada no servidor).
- **Google Agenda (.ics)**: não mostra mais as observações das clientes, para de funcionar se a assinatura vencer e não é indexado pelo Google.
- Nenhuma função devolve mais mensagens técnicas de erro (elas iam para a tela e ajudavam quem ataca). Os detalhes ficam só nos *Logs* do Supabase.

### Site (Netlify)
- Arquivo `_headers` novo, com **Política de Segurança de Conteúdo (CSP)**: o navegador só executa código do seu site e do CDN oficial. Mesmo que algum texto malicioso passe, ele não roda.
- Bibliotecas (Bootstrap, Supabase, gráficos, calendário, QR Code) agora com **versão travada e selo de integridade (SRI)**: se o CDN for invadido e o arquivo mudar, o navegador recusa.
- HTTPS obrigatório (HSTS), bloqueio de câmera/microfone/localização, proteção contra o site ser aberto dentro de outro site.
- O app (service worker) não guarda mais páginas de erro no celular, e as notificações só abrem páginas do seu próprio site.

---

## 3. O que só você pode ligar (faça hoje) ✅

### Supabase → *Authentication*
- [ ] **Sign In / Providers → Email → "Allow new users to sign up": DESLIGADO.**
  Quem cria os logins é você, pelo Super. Com isso ligado, qualquer pessoa cria conta no seu Supabase.
- [ ] **Password → Minimum length: 8** e marque letras + números.
- [ ] **Leaked password protection: LIGADO** (bloqueia senhas que já vazaram na internet; se o seu plano do Supabase não tiver, tudo bem, pule).
- [ ] **URL Configuration → Site URL**: o endereço do seu site (ex.: `https://duotechbeauty.com.br`).
  **Redirect URLs**: só `https://SEU-SITE/entrar/`. Apague endereços antigos de teste.

### Contas (ative a verificação em 2 etapas: código no celular)
- [ ] Supabase · [ ] GitHub · [ ] Netlify · [ ] Oracle Cloud · [ ] Anthropic · [ ] o Gmail que recebe tudo isso.
  Quem entra em qualquer uma dessas contas tem acesso aos dados de **todos** os studios.

### Chaves
- [ ] O repositório do GitHub deve estar **Privado**.
- [ ] A chave `service_role` (secret) **nunca** vai no `config.js`, no GitHub ou no WhatsApp. No `config.js` só vai a chave **anon/publishable**.
- [ ] A chave privada do `CHAVES-VAPID.txt` fica só nos *Secrets* do Supabase.
- [ ] Anthropic → *Limits*: coloque um **limite de gasto mensal** (ex.: US$ 20). Se algo der errado, o prejuízo tem teto.
- [ ] Se desconfiar que alguma chave vazou: gere outra no painel (Supabase → *API Keys*, Anthropic, Evolution), troque nos *Secrets* e no `config.js`.

### Servidor Oracle (Evolution)
- [ ] Confirme que a `AUTHENTICATION_API_KEY` da Evolution é longa e aleatória (não use a de exemplo).
- [ ] Deixe aberta no firewall só a porta que o Supabase usa para falar com a Evolution (e a 22 do SSH, de preferência só com chave).

### Cópia de segurança
- [ ] Uma vez por semana: Supabase → *Database → Backups* (planos pagos fazem sozinhos). No plano grátis, exporte as tabelas principais em CSV pelo *Table Editor*.

---

## 4. O que continua como risco (e está tudo bem por enquanto)

- **Studio com assinatura vencida**: o bloqueio das telas é feito pelo app. Alguém com conhecimento técnico e login de um studio vencido ainda conseguiria ler e editar os **próprios** dados pelo Supabase direto (nunca os de outro studio). O link de agendamento, o WhatsApp, a IA e o Google Agenda já param de verdade. Quando tiver muitos studios, dá para travar isso no banco também.
- **Chave anon no site**: ela é pública por natureza, e está tudo certo. Quem protege os dados são as regras do banco (RLS), e elas foram testadas.
- **Senha das clientes guardada no celular** (fica logada por 90 dias): se a cliente perder o celular, o studio gera uma senha nova e as sessões antigas caem.

---

## 5. Como testar depois de subir

1. Abra o site no computador, aperte **F12 → Console**. Não pode aparecer erro vermelho com as palavras **"Content Security Policy"** ou **"integrity"**.
   Se a página ficar **em branco**, me mande um print do Console.
2. Entre no painel de um studio: agenda, relatórios (gráficos) e Minha assinatura (QR do Pix) precisam aparecer normalmente.
3. No link de agendamento, em uma janela anônima, tente "Primeira vez" com o WhatsApp de uma cliente que o studio já cadastrou: deve aparecer **"Você já é cliente do studio"** com o botão **Pedir minha senha**.
4. Erre a senha de uma cliente 5 vezes: na 6ª deve pedir para esperar 15 minutos.

**Testes que eu já rodei aqui**: 9 tipos de ataque no banco (todos bloqueados), regressão completa das funções, todas as páginas carregando com a CSP ligada sem nenhum bloqueio indevido, ataque de código malicioso no link do studio (não executou) e as funções do WhatsApp, da IA e do Google Agenda com chaves falsas e de outros studios (todas recusadas).
