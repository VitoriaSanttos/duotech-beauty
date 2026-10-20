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
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// É uma Edge Function: código que roda no SERVIDOR do Supabase, não no
// aparelho da cliente. Ela é a "atendente do caixa" da assinatura.
//
// QUEM CHAMA: o próprio app DuoTech Beauty, quando a dona do studio toca em
// "Pagar assinatura" (ou a Vitória, como super, gerando para um studio).
// Exemplo real: a Ana do Studio Bella escolhe "mensal" → o app chama esta
// função com { acao: 'pagar', ciclo: 'mensal' } → a função pede ao Asaas um
// Pix de R$ 49,90 e devolve a imagem do QR Code e o "copia e cola".
// Depois o app fica chamando { acao: 'status' } para ver se já virou "paga"
// (quem marca como paga é a função asaas-webhook, quando o Asaas avisa).
//
// "Verify JWT: LIGADO": o Supabase só deixa a chamada entrar se vier com o
// crachá de login (JWT) de alguém logado no app. Quem não está logado é
// barrado antes mesmo de chegar neste código.
//
// SEGREDOS: ASAAS_API_KEY e ASAAS_URL (acima), mais SUPABASE_URL e
// SUPABASE_SERVICE_ROLE_KEY (o Supabase preenche sozinho).
// Por que só no servidor? Com a ASAAS_API_KEY dá para criar cobranças, ver
// clientes e mexer no dinheiro da conta Asaas da DuoTech. Com a SERVICE ROLE
// dá para mexer em todos os studios. O navegador é "terreno público": tudo
// que vai para lá pode ser visto por quem abrir o código da página. E chat
// fica salvo em históricos. Por isso essas chaves moram só nos Secrets.
// ---------------------------------------------------------------------

// Biblioteca do Supabase para falar com o banco de dados.
import { createClient } from 'npm:@supabase/supabase-js@2';

// CORS ("compartilhamento entre origens"): o navegador, por segurança, não
// deixa uma página de um endereço (ex.: o site do app) chamar outro endereço
// (a URL desta função) a não ser que a função diga "pode". Estes cabeçalhos
// são esse "pode": qualquer origem (*), com estes cabeçalhos e métodos.
// Antes do pedido de verdade, o navegador manda um "OPTIONS" (uma pergunta
// prévia: "posso?"). Por isso, lá embaixo, respondemos o OPTIONS com "ok".
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// "resp" monta a resposta: transforma o objeto em JSON e junta os cabeçalhos
// de CORS. status 200 = deu certo; 400 = pedido errado; 401 = não logado;
// 403 = logado, mas sem permissão. Ex.: resp({ erro: 'Sem studio' }, 400).
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Lemos os Secrets. "|| ''" = se não existir, fica vazio (e avisamos lá
// embaixo que a cobrança ainda não foi configurada). Sem ASAAS_URL, usamos o
// sandbox (ambiente de TESTE do Asaas, onde o dinheiro não é de verdade).
// O ".replace(/\/+$/, '')" tira uma barra "/" sobrando no fim do endereço.
const KEY = Deno.env.get('ASAAS_API_KEY') || '';
const URL_ASAAS = (Deno.env.get('ASAAS_URL') || 'https://api-sandbox.asaas.com/v3').replace(/\/+$/, '');

// Cliente "admin" do banco usando a SERVICE ROLE KEY (chave de serviço).
// Diferença importante:
//   anon key     = chave pública que vai no app; só vê o que as regras de
//                  segurança (RLS) deixam aquela pessoa ver.
//   service role = chave mestra; ignora as regras. Só pode existir no servidor.
// Aqui usamos a mestra, mas COM CUIDADO: logo abaixo conferimos quem é a
// pessoa e só mexemos no studio dela.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// asaas(): "telefone" para a API do Asaas. API é a porta que um sistema abre
// para outros sistemas conversarem com ele. "fetch" é o comando que faz uma
// chamada pela internet para outra URL (aqui, a API do Asaas).
// Exemplo: asaas('/customers', 'POST', { name: 'Ana', cpfCnpj: '...' })
// cria uma cliente lá e devolve { id: 'cus_000...' }.
// A chave vai no cabeçalho "access_token" — por isso esta chamada só pode
// acontecer aqui no servidor. Se o Asaas responder erro, juntamos as
// mensagens dele e "lançamos" (throw) um erro, que cai no catch lá embaixo.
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
// Os 2 últimos números de um CPF/CNPJ são calculados a partir dos outros
// (uma "conta de conferência"). Refazemos a conta: se não bater, foi digitado
// errado. Também recusa sequências repetidas como 111.111.111-11.
// Exemplo: docValido('12345678909') → true; docValido('12345678900') → false.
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

// Deno.serve: liga a função. Para cada pedido (Request "req") que chega,
// roda o código abaixo e devolve uma resposta (Response).
Deno.serve(async (req) => {
  // A "pergunta prévia" do navegador (CORS): só respondemos que pode.
  if (req.method === 'OPTIONS') return resp('ok');
  // try/catch: "tente fazer tudo isto; se QUALQUER coisa der errado no meio,
  // pule para o catch" (lá no fim), que devolve uma mensagem amigável em vez
  // de a função simplesmente quebrar.
  try {
    if (!KEY) return resp({ erro: 'A cobrança automática ainda não foi configurada pela DuoTech.' }, 400);
    // QUEM ESTÁ PEDINDO? O app manda o cabeçalho
    //   Authorization: Bearer eyJhbGciOi...
    // "Bearer" quer dizer "portador": quem porta este token (o crachá de
    // login) é a pessoa logada. Tiramos o "Bearer " e perguntamos ao
    // Supabase de quem é esse crachá (getUser). Depois buscamos o perfil
    // dela (de qual studio é, se é "super", se está ativa).
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Entre de novo no sistema.' }, 401);
    const { data: perfil } = await admin.from('perfis').select('empresa_id, tipo, ativo').eq('id', u.user.id).maybeSingle();
    if (!perfil?.ativo) return resp({ erro: 'Sem acesso' }, 403);
    const b = await req.json().catch(() => ({}));
    // a DuoTech (super) pode gerar para o studio que está aberto
    const eid = perfil.tipo === 'super' && b.p_empresa ? b.p_empresa : perfil.empresa_id;
    if (!eid) return resp({ erro: 'Sem studio' }, 400);

    // AÇÃO "status": o app pergunta "a fatura X já foi paga?".
    // Note o .eq('empresa_id', eid): só responde sobre faturas do PRÓPRIO
    // studio, para ninguém espiar a fatura de outro.
    if (b.acao === 'status') {
      const { data: f } = await admin.from('faturas').select('status').eq('id', b.fatura_id).eq('empresa_id', eid).maybeSingle();
      return resp({ status: f?.status || null });
    }
    if (b.acao !== 'pagar') return resp({ erro: 'Ação desconhecida' }, 400);

    // AÇÃO "pagar". Primeiro: a chave geral "asaas_ativo" (ligada no painel
    // super) está ligada? Se não, só a super consegue gerar (para testar).
    const { data: cfg } = await admin.from('plataforma_config').select('asaas_ativo').eq('id', 1).single();
    if (!cfg?.asaas_ativo && perfil.tipo !== 'super') return resp({ erro: 'A cobrança automática ainda não está ligada.' }, 400);

    // Buscamos os dados do studio. O Asaas exige CPF ou CNPJ para cobrar.
    // Se o studio ainda não tem, devolvemos { precisa_documento: true } e o
    // app abre um campo pedindo o documento. O .replace(/\D/g, '') tira tudo
    // que não é número (pontos, traços, barras).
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

    // Repare no padrão "cria uma vez": guardamos o id do Asaas no banco
    // (asaas_customer_id) e, nas próximas vezes, reaproveitamos. Isso evita
    // clientes duplicadas lá.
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
    // Mesma ideia: se a fatura já tem cobrança no Asaas (asaas_payment_id),
    // não criamos outra. Assim, se a cliente tocar em "Pagar" três vezes,
    // continua existindo UMA cobrança só (isso é ser idempotente).
    // billingType 'UNDEFINED' = a cliente escolhe Pix, boleto ou cartão.
    //
    // Por fim, tentamos pegar o QR Code do Pix. Se não der (ex.: conta sem
    // Pix), o catch vazio ignora e a cliente usa o link de pagamento.
    let pix = null;
    try { const q = await asaas(`/payments/${pagamento}/pixQrCode`); pix = { imagem: q.encodedImage, copia_cola: q.payload, expira: q.expirationDate }; }
    catch (_) { /* sem Pix: fica o link (boleto/cartão) */ }
    return resp({ fatura_id: f.id, valor: Number(f.valor), ciclo: f.ciclo, pix, link });
  // O "catch" do try lá de cima: qualquer erro (do Asaas, do banco...) vem
  // parar aqui e vira uma resposta com a mensagem, para o app mostrar.
  } catch (e) {
    return resp({ erro: (e as Error).message || 'Não consegui gerar a cobrança.' }, 400);
  }
});
