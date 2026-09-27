# DuoTech Beauty — Personalizar (v1.2.1)

26/09/2026 · **não precisa mexer no banco**

Cada studio personaliza o próprio visual em **menu → Personalizar** (no celular: **Mais → Personalizar**).

## O que a profissional consegue fazer

| Item | Como funciona |
|---|---|
| **Logo do studio** | Enviar, trocar ou remover. Mantém o formato original (PNG transparente fica perfeito) e é reduzida sozinha para carregar rápido |
| **Sua foto** | Enviar, trocar ou remover. É recortada quadrada no centro e aparece redonda |
| **Onde aparecem** | Link da cliente (logo com a foto no cantinho; só uma → mostra a que tiver), ícone da aba do link, menu do painel, avatar do topo e cartão do studio no seu `/super` |
| **Cores** | 12 combinações prontas, ou escolher/digitar o código da cor (principal + detalhe) |
| **Usar as cores da logo** | O sistema lê a logo e sugere combinações com as cores dela |
| **Proteção de leitura** | Se a cor principal for clara demais para texto branco, aparece o aviso e o botão **Escurecer um pouco** |
| **Prévia ao vivo** | Um celular ao lado mostra como a cliente vê o link enquanto ela mexe. **Desfazer** volta às cores salvas; sair sem salvar também volta |
| **Link da cliente** | Capa, botões, horários e o fundo dos serviços sem foto usam as cores do studio |

As **Configurações** ficaram só com os dados do studio (nome, WhatsApp, endereço...) e um atalho para Personalizar.

## Arquivos

| Arquivo | O que fazer |
|---|---|
| `app/aparencia.js` | **novo** |
| `app/index.html`, `app/app.js` | substituir |
| `css/beauty.css`, `css/studio.css` | substituir |
| `studio/studio.js`, `super/super.js`, `js/base.js`, `sw.js` | substituir |

> ⚠️ Não substitua o `js/config.js`.

## Passo a passo
1. GitHub → **Add file → Upload files** → arraste as pastas `app`, `css`, `js`, `studio`, `super` e o arquivo `sw.js` → **Commit**.
2. Aguarde ~1 minuto e reabra o sistema. No rodapé do menu: **1.2.1**.

## Teste

| Onde | Faça | Esperado |
|---|---|---|
| Personalizar | Enviar logo | Aparece no quadrado, no menu e na prévia; surgem as sugestões "Da logo" |
| Personalizar | Enviar foto | Aparece redonda; na prévia, no cantinho da logo |
| Personalizar | Tocar em "Da logo 1" → **Salvar cores** | Painel inteiro muda de cor; "Salvo!" |
| Personalizar | Digitar `#F4D8DE` na cor principal | Aviso de cor clara + botão Escurecer |
| Link da cliente | Abrir | Logo + foto na capa, tudo na cor escolhida |
| `/super` | Lista de studios | Cartão com a logo (ou a foto) |

## Se der erro

| O que aparece | Solução |
|---|---|
| "new row violates row-level security" ao enviar | Rode de novo só a parte **FOTOS** do final do `schema.sql` |
| "Não consegui ler as cores da logo" | A logo é muito pequena ou só preto e branco: escolha uma combinação pronta |
| Cores não mudaram no celular | Feche e abra o app (versão antiga guardada) |
