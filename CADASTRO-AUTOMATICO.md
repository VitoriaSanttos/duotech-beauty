# Cadastro automático · teste grátis de 7 dias (versão 1.62)

A profissional abre **beauty.duotechsistem.com.br/comecar**, preenche o formulário
e o studio dela fica pronto na hora. Não é mais preciso criar studio por studio no /super.

## O que a página faz
1. Ela preenche: nome e sobrenome, nome do studio, WhatsApp, áreas, e-mail, senha e o aceite dos termos.
2. A função `cadastro` cria:
   - o login;
   - o studio em **teste por 7 dias** (plano Pro, para ela experimentar tudo);
   - o perfil de dona;
   - os serviços de exemplo das áreas que ela marcou.
3. Ela entra sozinha no painel `/app/`.
4. O studio aparece no /super como sempre. Em **Interessadas** aparece com situação "teste" e a origem.

## De onde ela veio (para os anúncios)
O link leva a origem junto, e ela aparece em Interessadas e na observação do studio:
- anúncio Meta: `beauty.duotechsistem.com.br/comecar/?origem=meta-ads-geral`
- parceira de cursos: `beauty.duotechsistem.com.br/comecar/?parceira=nome-da-parceira`
- indicação: `?indica=endereco-do-studio` (continua funcionando)

## Proteção contra abuso
- campo escondido que só robô preenche;
- no máximo 3 studios por internet por dia, e 40 por hora no total;
- e-mail repetido não cria outra conta.

## Como colocar no ar (nesta ordem)
1. **SQL:** Supabase → SQL Editor → cole `sql/atualizacao-1.62.sql` → Run.
   Confira no topo se o projeto é o do **Beauty**.
2. **Função:** Supabase → Edge Functions → nova função `cadastro`, com o código de
   `supabase/functions/cadastro/index.ts` e **Verify JWT desligado**.
3. **Site:** junte este ramo no `main`. A Cloudflare publica sozinha.

Se o site subir antes da função, o botão mostra "Não consegui criar agora" e nada é criado.

## Para mudar
- Dias de teste: `DIAS_TESTE` em `supabase/functions/cadastro/index.ts`.
- Plano do teste: `PLANO_TESTE` no mesmo arquivo (`'pro'` ou `'basico'`).
