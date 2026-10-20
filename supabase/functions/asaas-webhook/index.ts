// =====================================================================
//  DuoTech Beauty — função "asaas-webhook"  (Verify JWT: DESLIGADO)
//  O Asaas avisa aqui quando um pagamento é confirmado/recebido.
//  O sistema confirma a fatura sozinho (libera o mês e o prêmio da indicação).
//
//  No Asaas: Integrações → Webhooks → URL desta função, eventos de cobrança,
//  e o "Token de autenticação" igual ao segredo abaixo.
//  Segredo (Edge Functions > Secrets): ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres)
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Este arquivo é uma "Edge Function": um pedacinho de programa que NÃO roda
// no celular nem no computador da cliente, e sim no servidor do Supabase.
// Ele fica "de plantão" esperando alguém bater na porta (uma URL).
//
// QUEM CHAMA: o Asaas (a empresa que cobra as assinaturas). Isso se chama
// WEBHOOK: em vez de o nosso sistema ficar perguntando "já pagou? já pagou?",
// o Asaas mesmo nos avisa quando algo acontece com um pagamento.
// Exemplo real: o Studio Bella paga o Pix de R$ 49,90 às 14h03; segundos
// depois o Asaas manda para esta URL um aviso dizendo "PAYMENT_RECEIVED".
//
// O QUE RECEBE: um JSON (texto organizado em pares "nome": valor) parecido com
//   { "event": "PAYMENT_RECEIVED", "payment": { "id": "pay_123...", ... } }
// O QUE DEVOLVE: sempre uma resposta curta { ok: true } para o Asaas saber
// que recebemos. Se não respondermos, ele fica tentando de novo e pode até
// pausar a fila de avisos.
//
// POR QUE "Verify JWT: DESLIGADO": normalmente o Supabase só deixa entrar
// quem está logado no sistema (JWT é o "crachá" de login). O Asaas não tem
// login no nosso sistema, então desligamos essa trava e colocamos OUTRA no
// lugar: um token secreto combinado (ASAAS_WEBHOOK_TOKEN). Sem ele, qualquer
// pessoa na internet poderia mandar um "pagamento recebido" falso e ganhar
// o mês de graça. Por isso conferimos o token logo no começo.
//
// SEGREDOS USADOS (ficam em Edge Functions > Secrets, nunca no código):
//   ASAAS_WEBHOOK_TOKEN       senha combinada com o Asaas
//   SUPABASE_URL              endereço do nosso banco (o Supabase preenche)
//   SUPABASE_SERVICE_ROLE_KEY chave "mestra" do banco (o Supabase preenche)
// Essas chaves ficam SÓ no servidor porque quem tem a chave mestra consegue
// ler e mudar QUALQUER dado de QUALQUER studio. Se ela fosse para o navegador
// (onde qualquer um pode abrir o código da página) ou fosse colada num chat,
// seria como deixar a chave do cofre pendurada na porta.
// ---------------------------------------------------------------------

// "import" traz uma biblioteca pronta: aqui, a do Supabase, que sabe
// conversar com o banco de dados.
import { createClient } from 'npm:@supabase/supabase-js@2';

// Lemos o token secreto e criamos o cliente "admin" do banco.
// Deno.env.get('NOME') busca um Secret pelo nome.
// A SERVICE ROLE KEY é a chave de serviço: ela passa por cima das regras de
// segurança (RLS) do banco. Já a "anon key" (chave pública, usada no app) só
// enxerga o que as regras permitem. Aqui precisamos da de serviço porque o
// Asaas não é um usuário logado e mesmo assim precisamos atualizar a fatura.
// persistSession/autoRefreshToken: false = "não guarde login", pois no
// servidor não existe uma pessoa logada.
const TOKEN = Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// "ok" é um atalho: monta uma resposta (Response) com status 200 = "deu certo"
// e o conteúdo em JSON. JSON.stringify transforma um objeto em texto JSON.
// Exemplo: ok({ ok: true }) responde o texto {"ok":true}.
const ok = (obj: unknown = { ok: true }) => new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });

// comparação sem vazar o tempo
// Explicando: um "a === b" comum para de comparar na primeira letra diferente.
// Um espertinho poderia medir esse tempo (microssegundos) e ir adivinhando o
// token letra por letra. Esta função sempre compara TODAS as letras, então o
// tempo é o mesmo, acertando ou errando. Devolve true se forem iguais.
function igual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Deno.serve liga o "atendente" da função. Cada vez que alguém chama a URL,
// ele roda o código abaixo recebendo "req" (Request = o pedido que chegou:
// método, cabeçalhos e corpo) e precisa devolver uma Response (a resposta).
// "async" e "await": algumas tarefas demoram (ir ao banco, ler o corpo);
// "await" quer dizer "espere isso terminar antes de seguir".
Deno.serve(async (req) => {
  // O Asaas sempre manda POST (envio de dados). Qualquer outra coisa
  // (ex.: abrir a URL no navegador, que é GET) só recebe "ok" e nada acontece.
  if (req.method !== 'POST') return new Response('ok');
  // Portaria: o Asaas manda o token combinado no cabeçalho
  // "asaas-access-token". Se não bater, respondemos 401 = "sem acesso".
  if (!TOKEN || !igual(req.headers.get('asaas-access-token') || '', TOKEN)) return new Response('sem acesso', { status: 401 });
  // Lemos o corpo como JSON. O ".catch(() => null)" diz: se o texto vier
  // estragado, não quebre, apenas considere vazio (null).
  // "ev?.event": o "?." evita erro se "ev" for vazio (lê "se existir").
  const ev = await req.json().catch(() => null);
  const tipo = ev?.event, pg = ev?.payment;
  // pago no Pix/boleto (RECEIVED) ou no cartão (CONFIRMED): libera
  if (pg?.id && ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED_IN_CASH'].includes(tipo)) {
    // "rpc" chama uma função que mora DENTRO do banco (asaas_confirmar).
    // Ela acha a fatura pelo id do pagamento, marca como paga, estende o
    // plano do studio e libera o prêmio de indicação.
    // IDEMPOTÊNCIA: o Asaas pode avisar DUAS vezes o mesmo pagamento (por
    // exemplo RECEIVED e depois CONFIRMED, ou repetir se a rede falhou).
    // "Idempotente" quer dizer: rodar 1 ou 10 vezes dá o mesmo resultado.
    // A função do banco confere se a fatura já está paga antes de mexer,
    // então ninguém ganha dois meses por um pagamento só.
    const { data, error } = await admin.rpc('asaas_confirmar', { p_payment: pg.id });
    if (error) console.error('asaas_confirmar', error.message);
    return ok(data || { ok: false });
  }
  // outros eventos (criada, vencida...) só respondem ok para o Asaas não parar a fila
  return ok({ ok: true, ignorado: tipo });
});
