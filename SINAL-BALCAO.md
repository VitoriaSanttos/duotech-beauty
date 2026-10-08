# DuoTech Beauty · Sinal pelo Pix no agendamento do balcão (1.26)

08/10/2026 · **não mexe no banco** (só arquivos do site)

## O que mudou
Agora, quando **você** marca um horário pelo painel (botão **+** da Agenda), dá para cobrar o sinal pelo Pix na hora:

| Onde | O que faz |
|---|---|
| **Novo agendamento → Cobrar sinal pelo Pix** | Liga/desliga o sinal. O valor já vem calculado (valor fixo do serviço ou a % do studio) e você pode mudar |
| **Prazo para pagar** | Sem prazo, 30 min, 1 h, 2 h, 6 h, 12 h ou 24 h. Com prazo, se a cliente não pagar, o horário é cancelado sozinho e volta a ficar livre (igual ao link) |
| **Janela do sinal** (abre depois de agendar) | **QR Code** na tela (se a cliente estiver com você) · **1. Enviar mensagem do sinal** (WhatsApp com serviço, dia, horário, valor e prazo) · **2. Enviar o código Pix** (numa mensagem separada, para a cliente copiar só o código) · **Copiar código Pix** |
| **Detalhes do atendimento** | Sinal pendente: botão **Enviar Pix** (manda de novo) e **Recebi**. Sem sinal: botão **Cobrar sinal** |

O sinal fica no atendimento: quando você toca em **Recebi**, o horário vira **Confirmado** e, ao concluir, o sistema mostra só o que falta receber.

> Para aparecer, a chave Pix precisa estar cadastrada em **Serviços e horários → Sinal e Pix**.
> Se o studio está com o sinal **obrigatório**, a opção já vem ligada, com o prazo configurado. Nos outros casos, vem desligada e com "Sem prazo".

## Vários serviços e horário fixo
Quando o agendamento tem **vários serviços** ou é **horário fixo**, o sinal vai no primeiro horário e fica **sem prazo** (nada é cancelado sozinho).
Com vários serviços, o sinal sugerido é a **soma** do sinal de cada serviço, e o limite é o valor total.

## Mensagem de confirmação (1.26.1)
A confirmação no WhatsApp virou uma ficha, com o valor dos serviços somado:

```
Oi, Laira! ✨ Seu horário está agendado:

*Nome:* Laira Souza
*Data:* 10/10/2026 (sábado)
*Hora:* 09:00
*Profissional:* Kelly Morini
*Serviços:*
• Corte · R$ 80,00
• Mechas morena iluminada · R$ 350,00
*Total:* R$ 430,00
*Endereço:* Rua ...

Você *confirma*? 💖
```
Sai ao agendar (Enviar confirmação), em **Mensagem → Confirmação do horário** nos detalhes e na mensagem do sinal. O nome da profissional vem de Configurações (campo Profissional).

## Como subir
Já está no GitHub: o Cloudflare publica sozinho. No rodapé do menu deve aparecer **1.26.0** (feche e abra o app, ou Ctrl+Shift+R). Não precisa rodar SQL.

## Teste
| Faça | Esperado |
|---|---|
| Agenda → **+** → cliente → serviço com sinal | "Cobrar sinal pelo Pix" com o valor certo |
| Agendar | Abre a janela com QR Code e os botões do WhatsApp |
| **1. Enviar mensagem do sinal** | WhatsApp da cliente com serviço, dia, horário, valor e prazo |
| **2. Enviar o código Pix** | WhatsApp só com o código copia e cola |
| Quer conferir a conta? | Em Sinal e Pix, **Gerar QR de teste** (R$ 1,00) mostra se o Pix cai na conta certa |
| Abrir o atendimento → **Recebi** | Vira Confirmado |
| Prazo de 30 min e não pagar | Depois do prazo, ao abrir a Agenda, o horário aparece cancelado e livre |
