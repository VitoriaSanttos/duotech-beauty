# Guia do código · DuoTech Beauty

> Este guia é para você, Vitória, aprender como o sistema funciona por dentro.
> Leia com calma, na ordem. Depois abra os arquivos: cada um tem, no topo,
> um bloco **"PARA QUE SERVE ESTE ARQUIVO"** e comentários explicando cada parte.
>
> Arquivos `.md` (como este) **não vão para o site**: ficam só no GitHub, para estudo.

---

## 1. A ideia geral em 1 minuto

O DuoTech Beauty tem **3 peças**:

```
  ┌────────────────────┐        ┌──────────────────────┐        ┌────────────────────┐
  │  NAVEGADOR          │  ───►  │  SUPABASE             │  ◄───  │  SERVIÇOS DE FORA   │
  │  (celular/computador)│ ◄───  │  banco de dados +      │  ───►  │  Asaas, WhatsApp,   │
  │  HTML + CSS + JS     │        │  login + funções       │        │  IA, avisos (push)  │
  └────────────────────┘        └──────────────────────┘        └────────────────────┘
          ▲
          │ os arquivos (HTML, CSS, JS) são entregues pela
  ┌────────────────────┐
  │  CLOUDFLARE          │  ← publica sozinho tudo que entra no GitHub (branch main)
  └────────────────────┘
```

1. **O site (front-end):** arquivos `.html`, `.css` e `.js`. Eles rodam **no celular da pessoa**.
   Não existe um "servidor nosso" montando as páginas: o navegador baixa os arquivos e o
   JavaScript desenha as telas.
2. **O Supabase (back-end):** guarda os dados (tabelas), faz o login e tem as **regras de
   segurança**. É ele quem decide quem pode ver e mudar cada dado.
3. **Serviços de fora:** Asaas (cobrança), WhatsApp, IA e notificações. Quem fala com eles
   são as **Edge Functions** (pequenos programas que rodam no servidor do Supabase), porque
   precisam de **chaves secretas** que nunca podem ir para o navegador.

---

## 2. Mapa das pastas

| Pasta / arquivo | O que é | Quem usa |
|---|---|---|
| `index.html` | **Página de vendas** (duotech…/) | Profissionais interessadas |
| `cabeleireiras/`, `lash/` | Páginas de venda por nicho. **Geradas** pelo `gerar-nichos.py` a partir do `index.html`: não edite à mão | Interessadas |
| `entrar/` | **Tela de login** do painel | Profissionais |
| `app/` | **Painel da profissional** (agenda, clientes, financeiro…). Um arquivo `.js` por tela | Profissionais |
| `studio/` | **Link de agendamento** (o "link da bio") | Clientes das profissionais |
| `404.html` | Cópia do `studio/index.html`. Quando o endereço não existe (ex.: `/kellymorinistudio`), a Cloudflare mostra este arquivo, e ele abre o agendamento daquele studio | Clientes |
| `super/` | **Seu painel da DuoTech** (criar studios, planos, pagamentos) | Só você |
| `js/` | Código **compartilhado**: `config.js` (endereço do Supabase), `base.js` (ferramentas usadas em todo lugar), `site.js` (página de vendas), `pix.js` (QR Code do Pix) | Todas as páginas |
| `css/` | Visual: `beauty.css` (painel), `studio.css` (link), `site.css` (página de vendas) | Todas |
| `sw.js` | **Service worker**: deixa o app instalável e funcionando com internet fraca | Painel |
| `sql/` | Todas as **mudanças no banco**, em ordem (`schema.sql` e depois `atualizacao-1.x.sql`) | Banco (Supabase) |
| `supabase/functions/` | **Edge Functions** (servidor) | Supabase |
| `wrangler.jsonc`, `.assetsignore`, `_headers` | Configuração da Cloudflare: o que publicar, o que **não** publicar, cabeçalhos de segurança | Cloudflare |
| `*.md` | Documentação (como este guia) | Você |

---

## 3. Como uma página do painel funciona (o "esqueleto")

Abra `app/index.html`: ele é quase vazio. No fim ele carrega vários `<script>`:

```
js/config.js   → diz onde está o Supabase
js/base.js     → cria window.DB (ferramentas: sb, $, esc, moeda, toast…)
app/agenda.js  → registra a tela "agenda" em window.PAGINAS_APP
app/clientes.js→ registra a tela "clientes"
...            → (uma por tela)
app/app.js     → o "maestro": faz o login, carrega o studio e mostra a tela certa
```

**Por que assim?** Cada tela é um arquivo separado e se "inscreve" numa lista
(`window.PAGINAS_APP.agenda = { titulo, fn }`). O `app.js` olha o endereço
(`#agenda`, `#clientes`…) e chama a função daquela tela. Esse endereço depois do `#`
se chama **hash**: mudar o hash troca de tela sem recarregar a página.

### O objeto `APP` (dado a todas as telas)
O `app.js` monta um objeto `APP` com tudo que as telas precisam:
- `APP.empresa`: os dados do studio (nome, slug, plano, cores…);
- `APP.temRecurso('estoque')`: o plano dela tem essa tela?;
- `APP.temArea('cabelo')`: o studio é da área cabelo? (você marca no /super);
- `APP.linkAgendamento()`: o link da bio do studio.

### As ferramentas do `window.DB` (em `js/base.js`)
| Nome | Para quê |
|---|---|
| `sb` | O "telefone" para o Supabase (ver seção 4) |
| `$('#id')` / `$$('.classe')` | Achar elementos na tela (atalho de `document.querySelector`) |
| `esc(texto)` | **Segurança:** transforma `<` em `&lt;` etc. antes de pôr texto na tela, para ninguém conseguir injetar código pelo nome de uma cliente |
| `moeda(50)` | `R$ 50,00` |
| `toast('Salvo!')` | O aviso que aparece embaixo |
| `linkWa(fone, texto)` | Monta o link `wa.me` para abrir o WhatsApp com a mensagem pronta |
| `dataBR`, `horaBR`, `hojeISO` | Datas no formato brasileiro |

---

## 4. Como o JavaScript conversa com o banco

Tudo passa pelo `sb` (cliente do Supabase). Três jeitos:

```js
// 1) Ler uma tabela
const { data, error } = await sb.from('clientes').select('*').eq('empresa_id', APP.empresa.id);

// 2) Gravar
await sb.from('servicos').update({ preco: 75 }).eq('id', idDoServico);

// 3) Chamar uma função do banco (RPC)
const { data } = await sb.rpc('link_horarios', { p_slug: 'studio-ana', p_servico: id, p_data: '2026-10-20' });
```

- **`await`**: "espere a resposta antes de seguir". Pedir algo ao banco leva alguns
  milissegundos; sem o `await`, o código seguiria sem os dados.
- **`{ data, error }`**: toda resposta vem assim. Se `error` vier preenchido, algo falhou.

### Quem impede um studio de ver os dados do outro? (RLS)
O banco tem **RLS (Row Level Security)**: regras do tipo *"só pode ver a linha se
`empresa_id` for a empresa de quem está logada"*. Isso fica **no banco**, não no
JavaScript. Mesmo que alguém mexa no código do navegador, o banco recusa.
As funções `acesso_empresa()`, `minha_empresa()` e `sou_super()` aparecem nessas regras.

### E a página pública (link da bio), que não tem login?
Ela **não lê tabelas diretamente**. Só chama **funções RPC** preparadas
(`link_studio`, `link_horarios`, `link_agendar`…). Essas funções são `security definer`:
rodam com permissão do banco, mas só fazem exatamente o que foram programadas para fazer
(por exemplo, devolver só os horários livres, nunca o nome de outras clientes).

### Coisas que o BANCO faz sozinho (gatilhos / triggers)
Alguns comportamentos não estão no JavaScript, estão no banco:
- ao **concluir** um atendimento pago → lança a **entrada no Financeiro**;
- ao concluir → **baixa o estoque** dos produtos que o serviço usa;
- impede **dois horários ao mesmo tempo** (restrição `agendamento_sem_conflito`),
  a não ser que um deles seja **encaixe**.

Por isso, ao procurar "onde o sistema lança o financeiro", procure nos arquivos `sql/`.

---

## 5. Uma história do começo ao fim: a cliente agenda pelo link

1. A cliente abre `seusite/kellymorinistudio`. Esse endereço não existe como arquivo, então
   a Cloudflare entrega o **`404.html`** (cópia do link de agendamento).
2. `studio/studio.js` lê o nome no endereço (`kellymorinistudio`) e chama
   **`rpc('link_studio')`**: vêm o nome, a logo, os serviços, as promoções e os horários relâmpago.
3. Ela toca num serviço → o hash vira `#horario` → o código chama **`rpc('link_horarios')`**
   para aquele dia, e o banco devolve só os horários livres.
4. Ela escolhe o horário → `#confirmar` → preenche nome e WhatsApp → **`rpc('link_agendar')`**.
5. No banco, `link_agendar` confere de novo se o horário está livre, cria a cliente (se for
   nova) e o **agendamento**, e calcula o **sinal** se houver.
6. Logo depois, o próprio `studio.js` chama a **Edge Function `notificar`**
   (`funcao('notificar', { agendamento_id })`), que manda o **aviso no celular** da profissional.
   O banco marca o que precisa ser avisado (`aviso_pendente`), e a função só envia isso.
7. A profissional abre a **Agenda** (`app/agenda.js`) e o horário aparece no calendário.

Tente seguir essa história abrindo os arquivos. Os comentários vão te guiar.

---

## 6. Do código ao ar: como uma mudança é publicada

```
você (ou o Claude) muda um arquivo
      ↓  commit no branch de trabalho (claude/…)
GitHub → Pull Request (PR) → você aprova "pode fazer o merge"
      ↓  merge no branch main
Cloudflare percebe o main novo → publica em ~1 minuto
      ↓
celulares: o service worker (sw.js) busca a versão nova sozinho
```

- **Branch:** uma "cópia de trabalho" do código. O `main` é o que está no ar.
- **Commit:** uma "foto" das mudanças, com uma mensagem explicando.
- **Pull Request (PR):** o pedido "posso juntar essas mudanças no main?". É onde você lê
  o que mudou antes de aprovar.
- **Versão:** a cada atualização sobe o número em `js/base.js` (`VERSAO`) e em `sw.js`
  (`beauty-v…`). É isso que aparece no rodapé do menu e faz o celular perceber a versão nova.
- **Novidades:** a lista `NOVIDADES` em `app/app.js` alimenta o card do Início.

### Mudanças no banco
Ficam em `sql/atualizacao-1.xx.sql`. Elas **não** são aplicadas pelo GitHub: são executadas
no Supabase (o Claude aplica direto). Elas são escritas para poder rodar mais de uma vez
sem estragar nada (`if not exists`, `create or replace`).

---

## 7. Glossário rápido

| Palavra | Significado |
|---|---|
| **HTML** | A estrutura da página (títulos, botões, campos) |
| **CSS** | O visual (cores, tamanhos, espaçamentos) |
| **JavaScript (JS)** | O comportamento (o que acontece ao tocar, buscar dados, calcular) |
| **Função** | Um bloco de código com nome que faz uma tarefa: `function moeda(v) { ... }` |
| **Variável** | Um nome que guarda um valor: `const preco = 75` (`const` não muda; `let` pode mudar) |
| **Objeto** | Um "pacote" de informações: `{ nome: 'Ana', preco: 75 }` |
| **Array** | Uma lista: `[1, 2, 3]`. `map` transforma cada item, `filter` filtra, `reduce` soma |
| **Template literal** | Texto entre crases que aceita `${variavel}`: é assim que o HTML das telas é montado |
| **async / await** | Esperar algo demorado (banco, internet) sem travar a tela |
| **Promise.all** | Pedir várias coisas ao banco **ao mesmo tempo** e esperar todas |
| **IIFE** `(function(){ ... })()` | Um "cercadinho": as variáveis de um arquivo não se misturam com as de outro |
| **Evento** | Algo que acontece (toque, digitação). `botao.onclick = () => {...}` |
| **Tabela** | Onde o banco guarda dados, como uma planilha (agendamentos, clientes…) |
| **RPC** | Chamar uma função que mora no banco |
| **RLS** | Regras do banco sobre quem pode ver e mudar cada linha |
| **Trigger** | Código do banco que roda sozinho quando algo muda numa tabela |
| **Edge Function** | Programa que roda no servidor do Supabase (para chaves secretas e serviços de fora) |
| **Secret** | Senha ou chave guardada **só** no servidor (Supabase → Edge Functions → Secrets) |
| **Anon / publishable key** | A chave que aparece em `js/config.js`. **Pode ser pública**: sozinha ela não dá acesso a nada, quem protege é o RLS |
| **Service worker** | Script que fica no celular, guarda arquivos e deixa o app funcionar com internet fraca |
| **Slug** | O "nome no endereço": `kellymorinistudio` |
| **Hash** | A parte do endereço depois do `#` (`#agenda`): troca a tela sem recarregar |

---

## 8. Ordem de estudo sugerida

Comece pelos arquivos pequenos e vá subindo:

1. **`js/config.js`** (15 linhas): onde fica o endereço do banco.
2. **`js/base.js`**: as ferramentas usadas em todo lugar. **É o mais importante de entender.**
3. **`app/espera.js`** (cerca de 90 linhas): uma tela pequena e completa. Ótima para ver o padrão
   "buscar dados → montar HTML → ligar os botões".
4. **`app/cupons.js`**: outra tela pequena, agora com formulário e gravação.
5. **`app/app.js`**: o maestro (login, menu, troca de telas, novidades).
6. **`studio/studio.js`**: o link de agendamento, seguindo a história da seção 5.
7. **`app/agenda.js`**: a maior e mais completa. Leia por partes, guiada pelo mapa no topo.
8. **`sql/atualizacao-1.30.sql`**: uma atualização de banco curta (avaliação em 1 toque),
   para ver como uma função do banco é escrita.
9. **`supabase/functions/cobranca/index.ts`**: uma Edge Function falando com o Asaas.

### Como estudar um arquivo
1. Leia o bloco do topo ("PARA QUE SERVE").
2. Abra a tela correspondente no app (de preferência na **conta de demonstração da Fernanda**)
   e compare: "este botão é aquele `$('#...')`".
3. Procure as palavras do glossário.
4. No GitHub, abra um **PR antigo** sobre aquela tela e veja o que foi mudado e por quê.

---

## 9. Exercícios para praticar (sem risco)

Use o GitHub no navegador e **nunca no `main`**: crie um branch seu (ex.: `estudo-vitoria`).
Nada vai para o ar sem um PR aprovado.

1. **Texto:** em `app/cupons.js`, ache a frase *"Nenhum cupom ainda."* e mude no seu branch.
   Veja no PR exatamente a linha alterada.
2. **Cor:** em `css/studio.css`, ache `.promo-box` e mude a cor da borda.
3. **Lógica:** em `js/site.js`, ache a calculadora (`function calcular`) e descubra de onde vem
   o `52 / 12` (semanas por mês).
4. **Banco (só leitura):** no Supabase, em **SQL Editor**, rode
   `select nome, preco from servicos where empresa_id = (select id from empresas where slug = 'studio-fernanda-campos');`.
   Só `select`: ele **lê**, não muda nada.
5. **Desafio:** siga a história da seção 5 e anote o nome de cada função chamada, do toque
   da cliente até o aviso no celular.

---

## 10. Cuidados de segurança (para sempre)

- **Nunca** coloque senha, chave secreta (`sb_secret…`, `$aact_…`) ou token em arquivo do
  projeto, no chat ou no WhatsApp. Chave secreta mora **só** em *Supabase → Edge Functions → Secrets*.
- A chave de `js/config.js` é a **pública** (publishable): pode ficar ali.
- Dados de clientes das profissionais (nomes, telefones) são **dados pessoais (LGPD)**:
  não mande listas pelo chat. Use as telas de importação do próprio sistema.
- No SQL Editor do Supabase, cuidado com `update` e `delete`: eles mudam dados **de verdade**.
  Para estudar, use só `select`.
