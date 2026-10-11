# DuoTech Beauty · 1.36 · Tolerância de atraso

09/10/2026 · pedido da Érica (ericasanthos lash)

## O que faz
- **Configurações → Serviços → aba Horários → "Tolerância de atraso"**: 5, 10, 15, 20 ou 30 minutos (padrão: não usa).
- A regra aparece para a cliente:
  - no **link de agendamento**, antes de confirmar e na tela "Agendado!";
  - na **mensagem de confirmação** e no **lembrete** do WhatsApp: "⏰ Tolerância de 10 min de atraso. Depois disso, o horário precisa ser reagendado."
- Na **agenda**, quando passa da tolerância e a cliente não chegou (horário Agendado ou Confirmado), o horário ganha um selo vermelho com os minutos de atraso.
- Ao abrir o horário: faixa "Fulana está X min atrasada" com o botão **Cancelar por atraso**:
  - cancela o horário (e os outros serviços do mesmo atendimento);
  - abre o WhatsApp com a mensagem pronta para reagendar, com o link de agendamento;
  - se tiver lista de espera naquele dia, avisa que abriu vaga.
- Se a cliente chegou, é só tocar em **Iniciar** normalmente: nada é cancelado sozinho.

## Banco
`sql/atualizacao-1.36.sql`: coluna `empresas.tolerancia_atraso` (0 a 60) e o link do studio passa a informar a tolerância. Cancelamentos por atraso ficam com `cancelado_por = 'atraso'`.
