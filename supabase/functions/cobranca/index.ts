// =====================================================================
//  DuoTech Beauty — função "cobranca"  (Verify JWT: LIGADO)
//  Gera a cobrança da assinatura no Asaas (Pix com confirmação automática,
//  ou link para pagar com Pix, boleto ou cartão).
//
//  Ações (com login do studio ou da DuoTech):
//   { acao: 'pagar', ciclo: 'mensal'|'anual', cpf_cnpj?, p_empresa? }
//        → { fatura_id, valor, pix: { imagem, copia_cola, expira }, link }
//   { acao: 'status', fatura_id } → { status }
//
//  Segredos (Edge Functions > Secrets):
//   ASAAS_API_KEY  chave da API do Asaas (produção começa com $aact_prod_, teste com $aact_hmlg_)
//   ASAAS_URL      https://api.asaas.com/v3  (produção)  ou  https://api-sandbox.asaas.com/v3 (teste)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const KEY = Deno.env.get('ASAAS_API_KEY') || '';
const URL_ASAAS = (Deno.env.get('ASAAS_URL') || 'https://api-sandbox.asaas.com/v3').replace(/\/+$/, '');

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function asaas(caminho: string, metodo = 'GET', corpo?: unknown) {
  const r = await fetch(URL_ASAAS + caminho, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'DuoTechBeauty', access_token: KEY },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j?.errors || []).map((e: { description?: string }) => e.description).filter(Boolean).join(' · ');
    throw new Error(msg || `Asaas respondeu ${r.status}`);
  }
  return j;
}

// valida CPF (11) ou CNPJ (14) pelos dígitos verificadores
function docValido(d: string) {
  if (!/^(\d{11}|\d{14})$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const calc = (base: string, pesos: number[]) => { const s = pesos.reduce((t, p, i) => t + Number(base[i]) * p, 0) % 11; return s < 2 ? 0 : 11 - s; };
  if (d.length === 11) {
    const p1 = [10, 9, 8, 7, 6, 5, 4, 3, 2], p2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
    return calc(d, p1) === Number(d[9]) && calc(d, p2) === Number(d[10]);
  }
  const q1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], q2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return calc(d, q1) === Number(d[12]) && calc(d, q2) === Number(d[13]);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    if (!KEY) return resp({ erro: 'A cobrança automática ainda não foi configurada pela DuoTech.' }, 400);
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Entre de novo no sistema.' }, 401);
    const { data: perfil } = await admin.from('perfis').select('empresa_id, tipo, ativo').eq('id', u.user.id).maybeSingle();
    if (!perfil?.ativo) return resp({ erro: 'Sem acesso' }, 403);
    const b = await req.json().catch(() => ({}));
    // a DuoTech (super) pode gerar para o studio que está aberto
    const eid = perfil.tipo === 'super' && b.p_empresa ? b.p_empresa : perfil.empresa_id;
    if (!eid) return resp({ erro: 'Sem studio' }, 400);

    if (b.acao === 'status') {
      const { data: f } = await admin.from('faturas').select('status').eq('id', b.fatura_id).eq('empresa_id', eid).maybeSingle();
      return resp({ status: f?.status || null });
    }
    if (b.acao !== 'pagar') return resp({ erro: 'Ação desconhecida' }, 400);

    const { data: cfg } = await admin.from('plataforma_config').select('asaas_ativo').eq('id', 1).single();
    if (!cfg?.asaas_ativo && perfil.tipo !== 'super') return resp({ erro: 'A cobrança automática ainda não está ligada.' }, 400);

    const { data: e } = await admin.from('empresas').select('id, nome, profissional, email, whatsapp, cpf_cnpj, asaas_customer_id').eq('id', eid).single();
    const doc = String(b.cpf_cnpj || e.cpf_cnpj || '').replace(/\D/g, '');
    if (!doc) return resp({ precisa_documento: true });
    if (!docValido(doc)) return resp({ erro: 'CPF ou CNPJ inválido. Confira os números.' }, 400);
    if (doc !== e.cpf_cnpj) await admin.from('empresas').update({ cpf_cnpj: doc }).eq('id', eid);

    // cliente no Asaas (cria uma vez)
    let cliente = e.asaas_customer_id;
    if (!cliente) {
      const c = await asaas('/customers', 'POST', {
        name: e.profissional ? `${e.profissional} (${e.nome})` : e.nome, cpfCnpj: doc,
        email: e.email || undefined, mobilePhone: e.whatsapp || undefined, externalReference: e.id, notificationDisabled: true,
      });
      cliente = c.id;
      await admin.from('empresas').update({ asaas_customer_id: cliente }).eq('id', eid);
    }

    // fatura no banco (reaproveita a pendente) e cobrança no Asaas
    const { data: f, error: ef } = await admin.rpc('cobranca_fatura', { p_empresa: eid, p_ciclo: b.ciclo === 'anual' ? 'anual' : 'mensal' });
    if (ef) throw ef;
    let pagamento = f.asaas_payment_id, link = f.link_pagamento;
    if (!pagamento) {
      const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // horário de Brasília
      const p = await asaas('/payments', 'POST', {
        customer: cliente, billingType: 'UNDEFINED', value: Number(f.valor),
        dueDate: f.vencimento > hoje ? f.vencimento : hoje,
        description: `DuoTech Beauty · plano ${f.plano_id} ${f.ciclo} · ${e.nome}`, externalReference: f.id,
      });
      pagamento = p.id; link = p.invoiceUrl;
      await admin.from('faturas').update({ asaas_payment_id: pagamento, link_pagamento: link }).eq('id', f.id);
    }
    let pix = null;
    try { const q = await asaas(`/payments/${pagamento}/pixQrCode`); pix = { imagem: q.encodedImage, copia_cola: q.payload, expira: q.expirationDate }; }
    catch (_) { /* sem Pix: fica o link (boleto/cartão) */ }
    return resp({ fatura_id: f.id, valor: Number(f.valor), ciclo: f.ciclo, pix, link });
  } catch (e) {
    return resp({ erro: (e as Error).message || 'Não consegui gerar a cobrança.' }, 400);
  }
});
