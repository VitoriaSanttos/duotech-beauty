# DuoTech Beauty · Termos do sinal no balcão + mensagem para as clientes do dia (1.61)

25/11/2026 · **não mexe no banco** (só arquivos do site)

## 1. Termos do sinal quando a profissional agenda
Quando ela marca o horário pelo painel (Agenda → **+**) e a opção **Cobrar sinal pelo Pix** está ligada:

| Onde | O que aparece |
|---|---|
| Novo agendamento | Logo abaixo do valor e do prazo, o quadro **Termos do sinal**, com o texto de **Serviços → Sinal e Pix → Regras** (o mesmo que a cliente lê no link) |
| Janela do sinal (depois de agendar) | O mesmo quadro, embaixo do código Pix |
| **1. Enviar mensagem do sinal** | A mensagem do WhatsApp leva os termos junto, em **\*Termos do sinal:\***, antes do aviso do código Pix |

Se o studio ainda não escreveu as regras, o quadro avisa e leva para **Serviços → Sinal e Pix**. Nada muda na mensagem até ela escrever.

## 2. Mensagem para as clientes do dia
Agenda → botão **Avisar clientes do dia** (no topo).

1. Escolha o **dia** (vem o dia que está aberto na agenda) e, no Pro + Equipe, a **profissional**.
2. Escolha o **modelo**: Lembrete do horário, Estou atrasada, Imprevisto (remarcar) ou Mensagem livre. O texto pode ser editado.
3. Lacunas: `{nome}` (primeiro nome), `{hora}`, `{servico}`, `{dia}` (hoje, amanhã ou o dia da semana) e `{studio}`.
4. Toque em **Enviar para a próxima**: o WhatsApp abre com a mensagem pronta para aquela cliente. Ela aperta a setinha, volta ao painel e toca de novo. A lista marca quem já recebeu.

- Entram só horários **agendados** ou **confirmados** (cancelados e faltas ficam fora).
- Cliente com mais de um horário no dia recebe **uma** mensagem, com o primeiro horário e os serviços somados.
- Cliente sem WhatsApp cadastrado aparece como "sem WhatsApp".
- A profissional da equipe (login próprio) vê só as clientes dela.
- O WhatsApp não deixa um link mandar para várias pessoas de uma vez: por isso é em sequência, um toque por cliente.

## Teste (feito na demonstração do painel)
| Faça | Esperado |
|---|---|
| Agenda → Avisar clientes do dia | Lista das clientes do dia e a prévia com o nome da primeira |
| Enviar para a próxima | Abre o WhatsApp da cliente e a lista marca "enviada" |
| Trocar o dia para um sem horários | "Nenhuma cliente marcada neste dia." |
| **+** → cliente → serviço → sinal ligado | Quadro "Termos do sinal" com as regras |
| Agendar | Janela do sinal com os termos; a mensagem 1 leva "*Termos do sinal:*" |
