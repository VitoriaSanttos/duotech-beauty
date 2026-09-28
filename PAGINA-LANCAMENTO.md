# DuoTech Beauty — Página de lançamento e captura de interessadas (v1.8.0)

27/09/2026

## O que é
O endereço principal do seu site (`https://seusite.netlify.app/`) agora é uma **página de vendas** do DuoTech Beauty, e não mais a tela de login.
- O login continua em **`/entrar`** (e `/login` também leva para lá). O painel dos studios (`/app`) e os links das clientes (`/nome-do-studio`) não mudam.
- Quem preenche o formulário aparece no seu `/super` → **Interessadas**.

### Seções da página
1. **Topo:** logo, menu, **Entrar** e **Quero testar**.
2. **Abertura:** título, oferta de lançamento ao vivo ("R$ 49,90/mês nos 3 primeiros meses · restam X vagas"), botões **Testar 7 dias grátis** e **Ver um studio de exemplo**, celular ilustrando o link de agendamento.
3. **Para quem é:** sobrancelhas, unhas, cílios, laser, estética, maquiagem.
4. **Dores → soluções:** faltas, WhatsApp lotado, não saber o lucro.
5. **Recursos:** os 12 principais, todos no Básico.
6. **Como funciona:** 3 passos.
7. **Planos:** Básico com o preço de lançamento riscado; Pro "Em breve" (muda sozinho quando você liberar o Pro).
8. **Diferencial:** atendimento de gente de verdade.
9. **Dúvidas:** 8 perguntas (as objeções do plano de prospecção).
10. **Formulário:** nome, WhatsApp, Instagram, cidade, área, como agenda hoje e mensagem → "Recebi! 💖" + botão para chamar você no WhatsApp.
11. No celular, uma **barra fixa** "Quero testar" aparece ao rolar.

Tudo que é número vem do sistema: preço dos planos, oferta, vagas restantes, seu WhatsApp e o studio de exemplo. Mudou em `/super`, a página muda sozinha.

> Não coloquei depoimentos inventados. Quando as fundadoras derem depoimento, me mande que eu coloco uma seção com os reais.

## Seu painel `/super` → Interessadas
| O que tem | Para quê |
|---|---|
| Números | Cadastros, novas (chamar hoje), em teste, assinaram e % de conversão |
| Link da página | Com dica de `?origem=instagram` para saber de onde veio cada uma |
| Filtros | Em aberto, Nova, Contatada, Demonstração, Em teste, Assinou, Perdida |
| Cartão de cada interessada | WhatsApp, Instagram, cidade, área, como agenda, mensagem, de onde veio, anotações |
| **Chamar** | Abre o WhatsApp com a mensagem pronta e muda para "Contatada" |
| **Criar studio** | Abre o "Novo studio" já preenchido. Ao criar, ela vira "Em teste" |
| Situação | Mude a qualquer momento (ex.: Demonstração, Assinou, Perdida) |

A bolinha vermelha no menu mostra quantas **novas** estão esperando.

## Passo a passo
1. **Banco:** rode as atualizações que faltarem (1.4 a 1.7) e depois **`atualizacao-1.8.sql`** no SQL Editor → **Success**.
2. **Site:** GitHub → **Add file → Upload files** → arraste `index.html`, `_redirects`, `sw.js` e as pastas `css`, `js`, `super` → **Commit changes**.
   - ⚠️ O `_redirects` **precisa** ser substituído: o antigo mandava a página inicial para o login.
   - ⚠️ Não substitua o `js/config.js`.
3. `/super` → **Meu Pix e planos**:
   - **Seu WhatsApp**: é para onde vão os botões "Chamar no WhatsApp" da página.
   - **Studio de exemplo**: crie um studio só para demonstração (ex.: `studio-demo`) com serviços, fotos na galeria e avaliações, e coloque o endereço aqui. Aparece o botão "Ver um studio de exemplo".
   - Confira a **Oferta de lançamento** (preço, meses, vagas).
4. Abra `https://seusite.netlify.app/` no celular e no computador, preencha o formulário com um número seu e veja chegar em **Interessadas**.

## Como divulgar o link
| Onde | Link |
|---|---|
| Bio do Instagram @duotechbeauty | `https://seusite.netlify.app/?origem=instagram` |
| Stories / Reels | `?origem=stories` |
| Grupos de WhatsApp e Facebook | `?origem=grupo` |
| Cartão impresso / QR Code em distribuidora | `?origem=cartao` |
| Indicação de assinante | `?origem=indicacao` |

Na tela Interessadas aparece "veio de instagram", "veio de grupo"... Assim você sabe onde vale a pena divulgar mais.

> Dica: para ter um endereço bonito (ex.: `duotechbeauty.com.br`), registre o domínio no registro.br (cerca de R$ 40/ano) e ligue no Netlify em **Domain management → Add a domain**.

## Teste
| Onde | Faça | Esperado |
|---|---|---|
| `seusite/` | Abrir | Página de lançamento (não o login) |
| `seusite/entrar` | Abrir | Tela de login normal |
| `seusite/studio-demo` | Abrir | Link de agendamento do studio de exemplo |
| Página | Oferta ligada, 10 vagas, 3 usadas | "restam 7 vagas" no topo, no plano e na barra do celular |
| Página → formulário | Enviar só com nome | Pede o WhatsApp |
| Página → formulário | Enviar completo | "Recebi! 💖" + botão do WhatsApp |
| Mesmo WhatsApp de novo | Enviar | Atualiza o cadastro (não duplica) |
| `/super` → Interessadas | Chamar | Abre o WhatsApp e muda para "Contatada" |
| `/super` → Interessadas | Criar studio | Formulário preenchido; depois ela fica "Em teste" |

## Se der erro
| O que aparece | Solução |
|---|---|
| A página inicial ainda abre o login | O `_redirects` antigo continua no GitHub: suba o novo. Depois Ctrl+F5 |
| Formulário: "Could not find the function registrar_lead" | Rode o `atualizacao-1.8.sql` |
| Interessadas: "Rodou o atualizacao-1.8.sql?" | Idem |
| Oferta/vagas não aparecem | Oferta fechada ou sem vagas em `/super` → Meu Pix e planos (a página mostra "Teste 7 dias grátis") |
| Botão "Ver um studio de exemplo" não aparece | Preencha o "Studio de exemplo" em Meu Pix e planos |
| Botões de WhatsApp não aparecem | Preencha "Seu WhatsApp" em Meu Pix e planos |
