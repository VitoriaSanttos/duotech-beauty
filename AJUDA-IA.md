# DuoTech Beauty · 1.37 · Tirar dúvida (Ajuda com IA)

09/10/2026 · plano **Diamante**

## O que é
Um chat dentro do painel em que a profissional pergunta do jeito dela como fazer algo no sistema
("como bloqueio um dia de folga?", "como vendo um pacote?") e recebe o passo a passo com os nomes
exatos dos botões, mais um botão que leva direto para a tela certa.
Se a IA não souber, ela não inventa: mostra o botão **Falar com o suporte** (abre o seu WhatsApp com a dúvida escrita).

## Onde fica
- **Mais → Tirar dúvida**, ou **Assistente IA → aba "Tirar dúvida"** (`#assistente?aba=ajuda`).
- Fora do Diamante, a tela mostra o cadeado convidando para o plano.

## Como funciona por dentro
- Função `assistente` (Supabase), ação `ajuda`. Usa o manual em `supabase/functions/assistente/manual.ts`.
- Leva em conta o plano do studio (diz qual plano libera uma função que ela não tem).
- Guarda as últimas trocas da conversa para entender perguntas como "e para tirar?".
- Divide o limite de **40 pedidos por dia** com o resto do Assistente IA. Modelo: Claude Haiku (menos de 1 centavo de dólar por resposta).

## Para funcionar
Precisa do segredo `ANTHROPIC_API_KEY` no Supabase (Edge Functions → Secrets). Sem ele, a resposta é
"O assistente ainda não foi ligado (falta a chave da IA)".

## Manutenção
A cada versão nova do sistema, atualize o `manual.ts` (e publique a função `assistente` de novo), senão a ajuda não conhece a novidade.
