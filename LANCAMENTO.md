# DuoTech Beauty — Atualização 1.6: oferta de lançamento (R$ 49,90)

27/09/2026

## Como funciona

| Regra | Como ficou |
|---|---|
| Preço | **R$ 49,90/mês** no plano Básico (com tudo incluso) |
| Duração | **3 primeiros meses**. Da 4ª mensalidade em diante, o sistema cobra sozinho **R$ 89,90** |
| Vagas | Limitadas (começa com **10**). Quando acabam, a oferta some do app |
| Quem pode | Studio no plano Básico que **ainda não pagou nenhuma mensalidade** (em teste) |
| Anual | A oferta vale só para o **mensal**. O anual continua R$ 899 |
| Tudo editável | Preço, meses, vagas e abrir/fechar a oferta: `/super` → **Meu Pix e planos** → **Oferta de lançamento** |

## O que a profissional vê (Minha assinatura)

1. Um cartão dourado: "Oferta de lançamento: R$ 49,90/mês nos 3 primeiros meses · restam X vagas" com o botão **Garantir minha vaga**.
2. Depois de garantir: "Você tem o preço de lançamento: R$ 49,90/mês por mais 3 mensalidades" e o Básico aparece com ~~R$ 89,90~~ **R$ 49,90**.
3. O **QR Code Pix** já sai com R$ 49,90. Ela paga e toca em **Já paguei**, como sempre.
4. Você confirma em `/super` → **Pagamentos** → **Recebi**. Cada confirmação conta 1 dos 3 meses.

## O que você vê no `/super`

- **Meu Pix e planos → Oferta de lançamento:** oferta aberta sim/não, preço, meses, vagas e "X de 10 vagas usadas".
- **Studios:** quem está na oferta mostra "Básico · lançamento".
- **Editar studio → Preço de lançamento:** dá ou tira a oferta de um studio na mão (por exemplo, para uma indicação especial). Conta como uma vaga usada.
- **Receita mensal** já calcula R$ 49,90 para quem está na oferta.

## Passo a passo

1. **Banco:** se ainda não rodou a 1.4 (sinal) e a 1.5 (Pro em breve), rode primeiro. Depois: Supabase → **SQL Editor** → cole o `sql/atualizacao-1.6.sql` → **Run** → **Success**.
2. **Site:** GitHub → **Add file → Upload files** → arraste as pastas `app`, `super`, `css`, `js` e o `sw.js` → **Commit changes**.
3. Reabra o painel: no rodapé do menu, **1.6.0**.
4. `/super` → **Meu Pix e planos** → confira a **Oferta de lançamento** (R$ 49,90 · 3 meses · 10 vagas) → **Salvar oferta**.

> ⚠️ Não substitua o `js/config.js` (ele não vem no pacote).

## Teste

| Onde | Faça | Esperado |
|---|---|---|
| Studio em teste → Minha assinatura | Olhe o topo | Cartão dourado com "restam 10 vagas" |
| Mesmo studio | **Garantir minha vaga** | Básico mostra ~~R$ 89,90~~ R$ 49,90; QR Pix de R$ 49,90 |
| `/super` → Meu Pix e planos | Veja a oferta | "1 de 10 vagas usadas" |
| `/super` → Pagamentos | **Recebi** no pagamento dela 3 vezes (3 meses) | A 4ª cobrança sai com R$ 89,90 |
| `/super` | Vagas = 1 (já usada) | Outro studio em teste não vê mais o cartão |
| `/super` | Desligue "Oferta aberta" | O cartão some para quem não entrou; quem entrou mantém os 3 meses |

## Se der erro

| O que aparece | Solução |
|---|---|
| "Could not find the function minha_assinatura" | Rode o `atualizacao-1.6.sql` |
| Cartão da oferta não aparece | Oferta fechada, vagas esgotadas, studio no Pro ou studio que já pagou alguma mensalidade |
| "As vagas da oferta de lançamento acabaram" | Aumente as vagas no `/super` ou dê a oferta na mão em Editar studio |

---

## Combinado com as fundadoras (07/10/2026)

Fundadoras: **anasantoshair**, **natanacoimbranails** e **kellymorinistudio** (vagas esgotadas).

- **Pro:** R$ 39,90 nos **3 primeiros meses pagos**; do 4º mês em diante, R$ 49,90.
  (já configurado: /super → Meu Pix e planos → Oferta de lançamento, "meses" = 3)
- **Diamante, quando lançar:** só essas 3 fundadoras (se ainda forem clientes) ganham
  **7 dias grátis no Diamante** para testar e depois pagam **R$ 49,90 nos 3 primeiros meses do Diamante**;
  depois, R$ 69,90 (preço normal). Os 3 meses do Diamante contam a partir do lançamento, separados dos 3 meses do Pro
  (atualização 1.18: o sistema marca sozinho o dia em que o Diamante foi liberado).

### No dia de lançar o Diamante
1. Ligar o Diamante no /super → Meu Pix e planos.
2. Passar as fundadoras ativas para o plano Diamante com 7 dias grátis (peça ao Claude:
   "libera o Diamante com 7 dias grátis para as fundadoras").
3. Avisar cada uma no WhatsApp.
