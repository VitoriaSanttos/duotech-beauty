// =====================================================================
//  DuoTech Beauty — função "asaas-webhook"  (Verify JWT: DESLIGADO)
//  O Asaas avisa aqui quando um pagamento é confirmado/recebido.
//  O sistema confirma a fatura sozinho (libera o mês e o prêmio da indicação).
//
//  No Asaas: Integrações → Webhooks → URL desta função, eventos de cobrança,
//  e o "Token de autenticação" igual ao segredo abaixo.
//  Segredo (Edge Functions > Secrets): ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const TOKEN = Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ok = (obj: unknown = { ok: true }) => new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });

// comparação sem vazar o tempo
function igual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (!TOKEN || !igual(req.headers.get('asaas-access-token') || '', TOKEN)) return new Response('sem acesso', { status: 401 });
  const ev = await req.json().catch(() => null);
  const tipo = ev?.event, pg = ev?.payment;
  // pago no Pix/boleto (RECEIVED) ou no cartão (CONFIRMED): libera
  if (pg?.id && ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED_IN_CASH'].includes(tipo)) {
    const { data, error } = await admin.rpc('asaas_confirmar', { p_payment: pg.id });
    if (error) console.error('asaas_confirmar', error.message);
    return ok(data || { ok: false });
  }
  // outros eventos (criada, vencida...) só respondem ok para o Asaas não parar a fila
  return ok({ ok: true, ignorado: tipo });
});
