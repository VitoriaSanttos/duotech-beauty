# DuoTech Beauty em Portugal (versão 1.63)

## O que já está pronto
- **Página de vendas de Portugal:** `/pt` (português de Portugal, preços em euro e lista de espera).
  - Quem preenche aparece em **/super → Interessadas**, com origem `portugal`.
  - O telemóvel fica guardado com +351, então o botão do WhatsApp já abre a conversa certa.
  - Link para anúncio: `https://beauty.duotechsistem.com.br/pt/?origem=meta-ads`
- **Studio de Portugal no app:** em /super → editar studio → **País do studio: Portugal**. Com isso:
  - o dinheiro aparece em euro (ex.: 45,50 €);
  - os telemóveis aparecem com +351 (ex.: +351 912 345 678), e os números do Brasil continuam funcionando;
  - as palavras mudam para as de Portugal: telemóvel, registo, equipa, stock, pestanas, marcar, contacto, NIF, MB WAY;
  - as mensagens padrão do WhatsApp mudam ("Olá, ... A sua marcação está confirmada");
  - no link de marcação, o sinal é pago por **MB WAY** para o número cadastrado no lugar da chave Pix, sem QR Code. A cliente toca em "Já paguei" e a profissional confere;
  - a cliente cria a conta no link com o telemóvel de 9 dígitos.
- Os studios do Brasil não mudam em nada.

## Preços de lançamento (página /pt)
| Plano | Preço | Para quem |
|---|---|---|
| Essencial | 9,90 €/mês | começar a organizar |
| Pro | 14,90 €/mês | 1 profissional |
| Diamante | 19,90 €/mês | WhatsApp automático e assistente |
| Pro + Equipa | 27,90 €/mês | 2 profissionais |

Concorrentes pesquisados em dezembro de 2026: Fresha (14,95 a 19,95 € + IVA), Zappy (a partir de 20 €) e Booksy (cerca de 29 €).

## Ainda falta (antes de cobrar em Portugal)
1. **Cobrança em euro:** o Asaas é só do Brasil. O caminho é o Stripe (cartão, MB WAY e Multibanco).
2. **Contador:** nota de exportação de serviço, IVA e se compensa abrir empresa em Portugal.
3. **RGPD:** termos e privacidade no português de Portugal. Para mais segurança, um banco na Europa só para Portugal.
4. **Cadastro automático (/comecar) para Portugal:** hoje ele cria só studios do Brasil. As primeiras de Portugal são criadas por você em /super, depois é só trocar o país.
5. **WhatsApp automático** com números +351: testar quando a Evolution estiver no ar.
