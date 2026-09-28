# DuoTech Beauty — Atualização 1.5: plano Pro "Em breve"

27/09/2026

Enquanto a Evolution (WhatsApp automático) não estiver no ar, o plano Pro fica como **Em breve**:

| Onde | O que muda |
|---|---|
| Studio → **Minha assinatura** | O Pro aparece com o selo "Em breve" e o botão "Chega em breve · a DuoTech te avisa". Não dá para escolher nem pagar |
| Studio → **WhatsApp → Automático** | Mensagem "WhatsApp automático: em breve", indicando a aba **Para enviar hoje** (1 toque) |
| Banco | Mesmo se alguém tentar pelo navegador, o sistema recusa: "O plano Pro chega em breve" |
| Seu `/super` → **Meu Pix e planos** | Chave **"Plano Pro liberado"**. Ligou, os studios passam a poder escolher o Pro na hora (sem atualização nova) |

## Passo a passo

1. **Banco:** se ainda não rodou a 1.4 (sinal), rode ela antes. Depois: Supabase → **SQL Editor** → cole o `sql/atualizacao-1.5.sql` → **Run** → **Success**.
2. **Site:** GitHub → **Add file → Upload files** → arraste as pastas `app`, `super`, `css`, `js` e o `sw.js` → **Commit changes**.
3. Reabra o painel: no rodapé do menu, **1.5.0**.
4. Confira no `/super` → **Studios** se algum studio ficou no plano **Pro**. Se ficou, toque em **Editar** e mude para **Básico** (ele continua com tudo, menos o automático).

> ⚠️ Não substitua o `js/config.js` (ele não vem no pacote).

## Quando a Evolution estiver pronta

1. Siga o guia `EVOLUTION.md` (servidor + função `whatsapp` + despertador).
2. `/super` → **Meu Pix e planos** → ligue **"Plano Pro liberado"**.
3. Avise as assinantes (as fundadoras primeiro).

## Teste

| Onde | Faça | Esperado |
|---|---|---|
| Studio → Minha assinatura | Olhe o card do Pro | "Em breve", sem botão de escolher |
| Studio → WhatsApp → Automático | Abra a aba | "WhatsApp automático: em breve" |
| `/super` → Meu Pix e planos | Ligue "Plano Pro liberado" | Aviso "Plano Pro liberado"; no studio o botão "Mudar para o Pro" volta |
| `/super` | Desligue de novo | Pro volta para "Em breve" |

## Se der erro

| O que aparece | Solução |
|---|---|
| Continua o botão "Mudar para o Pro" | O site não atualizou: confira o rodapé (1.5.0), feche e abra o app |
| Ao ligar a chave no `/super`: erro de coluna "pro_liberado" | Rode o `atualizacao-1.5.sql` |
