// =====================================================================
//  DuoTech Beauty — função "whatsapp-ia"  (Verify JWT: DESLIGADO)
//  Assistente IA que responde as clientes no WhatsApp do studio (plano Pro).
//
//  1) Evolution → webhook MESSAGES_UPSERT → POST ?i=INSTANCIA&k=ASSINATURA (HMAC do IA_TOKEN, por studio)
//     A IA responde com base nos serviços, preços, horários livres e regras do studio.
//     Ela NÃO marca horário: manda o link para a cliente confirmar.
//     Se a profissional responder na conversa, a IA fica quieta por 3 horas.
//     Se a cliente pedir para falar com a profissional, a IA avisa e para por 12 horas.
//  2) Painel (login da profissional): { acao: 'simular', historico: [...], instrucoes? } → { resposta }
//
//  Segredos: ANTHROPIC_API_KEY, IA_TOKEN, EVOLUTION_URL, EVOLUTION_APIKEY
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const EVO = (Deno.env.get('EVOLUTION_URL') || '').replace(/\/+$/, '');
const EVO_KEY = Deno.env.get('EVOLUTION_APIKEY') || '';
const IA_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const IA_TOKEN = Deno.env.get('IA_TOKEN') || '';
const MODELO = Deno.env.get('IA_MODELO') || 'claude-haiku-4-5';
const SITE = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- segurança: comparação em tempo constante e assinatura por studio ----------
const iguais = (a: string, b: string) => {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
};
async function assinar(segredo: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('beauty-ia:' + texto)));
  return [...s].map(v => v.toString(16).padStart(2, '0')).join('');
}
const LIMITE_SIMULADOR_HORA = 30;
const LIMITE_DIA_CONTATO = 30;
const LIMITE_DIA_STUDIO = 400;
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// ---------------------------------------------------------------------
//  Dados do studio para a IA
// ---------------------------------------------------------------------
async function linkDoStudio(e: any) {
  let base = SITE;
  if (!base) {
    const { data: cfg } = await admin.from('plataforma_config').select('site_url').eq('id', 1).maybeSingle();
    base = (cfg?.site_url || '').replace(/\/+$/, '');
  }
  return base ? `${base}/${e.slug}` : '';
}

async function contexto(e: any, instrucoesExtra?: string | null) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  const { data: servs } = await admin.from('servicos').select('id, nome, categoria, descricao, duracao_min, preco, sinal_valor')
    .eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome');
  const { data: est } = await admin.rpc('link_studio', { p_slug: e.slug });
  const link = await linkDoStudio(e);
  const agora = new Date().toLocaleString('pt-BR', { timeZone: fuso, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const hojeIso = new Date().toLocaleDateString('en-CA', { timeZone: fuso });
  const sinalDe = (s: any) => (est?.servicos || []).find((x: any) => x.id === s.id)?.sinal || 0;
  const horarios = Object.entries(e.horarios || {}).sort(([a], [b]) => Number(a) - Number(b))
    .map(([d, t]: [string, any]) => `${DIAS[Number(d)]}: ${(t as string[][]).map(x => `${x[0]} às ${x[1]}`).join(' e ')}`).join('; ') || 'não informado';
  const fechados = [0, 1, 2, 3, 4, 5, 6].filter(d => !(e.horarios || {})[String(d)]?.length).map(d => DIAS[d]);
  const relampagos = (est?.relampago || []).map((r: any) =>
    `- ${new Date(r.inicio).toLocaleString('pt-BR', { timeZone: fuso, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}: ${r.servico} por R$ ${Number(r.preco_final).toFixed(2)} (-${r.desconto_pct}%)`).join('\n');

  const texto = `Você é a assistente virtual do studio de beleza "${e.nome}"${e.profissional ? `, da profissional ${e.profissional}` : ''}.
Você conversa com clientes pelo WhatsApp do studio. Hoje é ${agora} (data ${hojeIso}, fuso ${fuso}).

SOBRE O STUDIO
- Endereço: ${[e.endereco, e.cidade].filter(Boolean).join(', ') || 'não informado (peça para a cliente aguardar a profissional)'}
- Instagram: ${e.instagram ? '@' + e.instagram : 'não informado'}
- Horário de atendimento: ${horarios}${fechados.length ? `. Fechado: ${fechados.join(', ')}` : ''}
- Link de agendamento: ${link || '(sem link)'}
${est?.aberto === false ? '- ATENÇÃO: a agenda online está pausada agora. Não mande o link; diga que a profissional vai responder.\n' : ''}
SERVIÇOS (id | nome | duração | preço | sinal para reservar)
${(servs || []).map((s: any) => `- ${s.id} | ${s.nome} | ${s.duracao_min} min | R$ ${Number(s.preco).toFixed(2)}${sinalDe(s) ? ` | sinal R$ ${Number(sinalDe(s)).toFixed(2)}` : ''}${s.descricao ? ` | ${s.descricao}` : ''}`).join('\n') || '- (nenhum serviço cadastrado)'}
${est?.sinal_modo === 'obrigatorio' ? '\nSINAL: para garantir o horário, a cliente paga o sinal pelo Pix logo depois de agendar no link.' : est?.sinal_modo === 'opcional' ? '\nSINAL: no link a cliente pode pagar um sinal pelo Pix ou pagar tudo no dia.' : ''}${est?.sinal_regras ? `\nRegras do sinal: ${est.sinal_regras}` : ''}
${relampagos ? `\nHORÁRIOS RELÂMPAGO (com desconto, agendar pelo link):\n${relampagos}` : ''}
${est?.presente ? '\nVende vale-presente pelo link (botão "Vale-presente").' : ''}${(est?.clube || []).length ? `\nTem clube de assinatura: ${(est.clube as any[]).map(p => `${p.nome} R$ ${Number(p.preco).toFixed(2)}/mês`).join('; ')} (botão "Clube" no link).` : ''}
${(instrucoesExtra ?? e.ia_instrucoes) ? `\nINSTRUÇÕES DA PROFISSIONAL (siga sempre):\n${instrucoesExtra ?? e.ia_instrucoes}` : ''}

COMO RESPONDER
- Português do Brasil, jeito carinhoso e profissional, mensagens CURTAS de WhatsApp (1 a 4 frases). Pode usar 1 emoji.
- Na primeira resposta da conversa, diga que é a assistente virtual do studio.
- Use SOMENTE as informações acima. Nunca invente preço, serviço, promoção, endereço ou horário.
- Para saber horários livres, use as ferramentas (nunca chute). Mostre no máximo 6 horários.
- Você NÃO marca, remarca nem cancela horários. Para agendar, mande o link direto do serviço: ${link || '(link)'}#s=ID_DO_SERVIÇO (troque pelo id). Para remarcar/cancelar: ${link || '(link)'}#conta
- Não dê orientação médica. Dúvidas de saúde, alergia, gestação, pele sensível, reclamação, pedido de desconto, pagamento, ou se a cliente pedir para falar com a profissional: use chamar_profissional e diga que ela vai responder em breve.
- Se não souber, use chamar_profissional. Não prometa nada que não está aqui.`;
  return { texto, servs: servs || [], link };
}

// ---------------------------------------------------------------------
//  Ferramentas que a IA pode usar
// ---------------------------------------------------------------------
const FERRAMENTAS = [
  { name: 'horarios_livres', description: 'Lista os horários livres de um serviço em uma data (YYYY-MM-DD).',
    input_schema: { type: 'object', properties: { servico_id: { type: 'string' }, data: { type: 'string', description: 'YYYY-MM-DD' } }, required: ['servico_id', 'data'] } },
  { name: 'proximos_dias_livres', description: 'Mostra os próximos dias (até 14) que têm horário livre para um serviço, com a quantidade de vagas.',
    input_schema: { type: 'object', properties: { servico_id: { type: 'string' } }, required: ['servico_id'] } },
  { name: 'chamar_profissional', description: 'Passa a conversa para a profissional (ela responde pessoalmente). A assistente para de responder esta cliente por 12 horas.',
    input_schema: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] } },
];

async function usarFerramenta(e: any, nome: string, inp: any, ctx: { telefone?: string; simulando: boolean }) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  if (nome === 'horarios_livres') {
    const { data, error } = await admin.rpc('link_horarios', { p_slug: e.slug, p_servico: inp.servico_id, p_data: inp.data, p_ignorar: null });
    if (error) return 'Não consegui consultar agora.';
    const h = (data || []).map((t: string) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso }));
    return h.length ? `Livres em ${inp.data}: ${h.join(', ')}` : `Nenhum horário livre em ${inp.data}.`;
  }
  if (nome === 'proximos_dias_livres') {
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: fuso });
    const { data, error } = await admin.rpc('link_dias', { p_slug: e.slug, p_servico: inp.servico_id, p_de: hoje, p_qtd: 14 });
    if (error) return 'Não consegui consultar agora.';
    const l = (data || []).filter((d: any) => d.livres > 0).map((d: any) => `${d.dia} (${DIAS[new Date(d.dia + 'T12:00:00').getDay()]}): ${d.livres} vaga(s)`);
    return l.length ? l.join('\n') : 'Sem vagas nos próximos 14 dias.';
  }
  if (nome === 'chamar_profissional') {
    if (!ctx.simulando && ctx.telefone) {
      await admin.from('ia_pausas').upsert({ empresa_id: e.id, telefone: ctx.telefone, ate: new Date(Date.now() + 12 * 3600e3).toISOString(),
        motivo: String(inp.motivo || 'pediu atendimento').slice(0, 200) });
    }
    return 'Ok. A profissional foi avisada e vai responder. Despeça-se dizendo isso.';
  }
  return 'Ferramenta desconhecida.';
}

// ---------------------------------------------------------------------
//  Conversa com a IA (Claude)
// ---------------------------------------------------------------------
async function responder(e: any, historico: { papel: string; texto: string }[], ctx: { telefone?: string; simulando: boolean; instrucoes?: string | null }) {
  if (!IA_KEY) throw new Error('Falta o segredo ANTHROPIC_API_KEY na função whatsapp-ia.');
  const { texto: sistema } = await contexto(e, ctx.instrucoes);
  // junta mensagens seguidas do mesmo lado (a API pede alternância)
  const msgs: any[] = [];
  for (const m of historico) {
    const role = m.papel === 'cliente' ? 'user' : 'assistant';
    const txt = m.papel === 'studio' ? `[a profissional respondeu]: ${m.texto}` : m.texto;
    if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + txt;
    else msgs.push({ role, content: txt });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length) return null;

  for (let volta = 0; volta < 5; volta++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': IA_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 600, system: sistema, tools: FERRAMENTAS, messages: msgs }),
    });
    const j = await r.json();
    if (!r.ok) { console.error('anthropic', r.status, j?.error?.message); throw new Error('IA indisponível agora.'); }
    msgs.push({ role: 'assistant', content: j.content });
    if (j.stop_reason !== 'tool_use') {
      return (j.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim() || null;
    }
    const resultados = [];
    for (const c of j.content) {
      if (c.type !== 'tool_use') continue;
      resultados.push({ type: 'tool_result', tool_use_id: c.id, content: await usarFerramenta(e, c.name, c.input || {}, ctx) });
    }
    msgs.push({ role: 'user', content: resultados });
  }
  return null;
}

// ---------------------------------------------------------------------
//  Evolution
// ---------------------------------------------------------------------
async function enviarTexto(inst: string, numero: string, texto: string) {
  const r = await fetch(`${EVO}/message/sendText/${encodeURIComponent(inst)}`, {
    method: 'POST', headers: { apikey: EVO_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: numero, text: texto }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Evolution ' + r.status);
  return j?.key?.id || null;
}

function dentroDoHorario(e: any) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  const agora = new Date();
  const dia = Number(new Intl.DateTimeFormat('en-US', { timeZone: fuso, weekday: 'short' }).formatToParts(agora)
    .map(p => p.value).map(v => ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as any)[v]).find(v => v !== undefined));
  const hm = agora.toLocaleTimeString('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' });
  return ((e.horarios || {})[String(dia)] || []).some((t: string[]) => hm >= t[0] && hm < t[1]);
}

const textoDa = (m: any) => m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || '';

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const url = new URL(req.url);
    const b = await req.json().catch(() => ({}));

    // ===================== PAINEL: simular =====================
    if (b.acao === 'simular') {
      const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
      const { data: u } = await admin.auth.getUser(token);
      if (!u?.user) return resp({ erro: 'Faça login de novo.' }, 401);
      const { data: p } = await admin.from('perfis').select('tipo, empresa_id, ativo').eq('id', u.user.id).maybeSingle();
      const eid = p?.tipo === 'super' ? b.empresa_id : p?.empresa_id;
      if (!p?.ativo || !eid) return resp({ erro: 'Sem acesso.' }, 403);
      const { data: e } = await admin.from('empresas').select('*, planos(recursos)').eq('id', eid).maybeSingle();
      if (!e?.planos?.recursos?.whatsapp_auto) return resp({ erro: 'O assistente IA é do plano Pro.' }, 403);
      const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
      if (!liberada) return resp({ erro: 'Seu acesso está pausado. Regularize a assinatura para usar o assistente.' }, 403);
      // limite de testes por hora (protege o custo da IA)
      const { count: nSim } = await admin.from('ia_conversas').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id)
        .eq('telefone', 'simulador').gte('criado_em', new Date(Date.now() - 3600e3).toISOString());
      if ((nSim || 0) >= LIMITE_SIMULADOR_HORA) return resp({ erro: `Limite de ${LIMITE_SIMULADOR_HORA} testes por hora. Tente daqui a pouco.` }, 429);
      await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone: 'simulador', papel: 'cliente', texto: '(teste no painel)' });
      const hist = (Array.isArray(b.historico) ? b.historico : []).slice(-12)
        .map((m: any) => ({ papel: m.papel === 'ia' ? 'ia' : 'cliente', texto: String(m.texto || '').slice(0, 1000) }));
      const r = await responder(e, hist, { simulando: true, instrucoes: typeof b.instrucoes === 'string' ? b.instrucoes.slice(0, 1500) : null });
      return resp({ resposta: r || '(sem resposta)' });
    }

    // ===================== WEBHOOK da Evolution =====================
    const instUrl = url.searchParams.get('i') || '';
    if (!IA_TOKEN || !instUrl || !iguais(url.searchParams.get('k') || '', await assinar(IA_TOKEN, instUrl))) return resp({ erro: 'token inválido' }, 401);
    if (String(b.instance || '') !== instUrl) return resp({ erro: 'instância não confere' }, 401);
    const evento = String(b.event || '').toLowerCase().replace('_', '.');
    if (evento !== 'messages.upsert') return resp({ ok: true, ignorado: 'evento' });
    const d = Array.isArray(b.data) ? b.data[0] : b.data;
    const jid: string = d?.key?.remoteJid || '';
    if (!jid.endsWith('@s.whatsapp.net')) return resp({ ok: true, ignorado: 'grupo/status' });
    const telefone = jid.split('@')[0];
    const texto = String(textoDa(d?.message) || '').trim().slice(0, 2000);

    const { data: e } = await admin.from('empresas').select('*, planos(recursos)').eq('instancia_whatsapp', b.instance).maybeSingle();
    if (!e) return resp({ ok: true, ignorado: 'studio' });

    // a própria profissional respondeu pelo celular → IA fica quieta 3h nessa conversa
    if (d?.key?.fromMe) {
      if (!texto) return resp({ ok: true });
      const { data: minha } = await admin.from('ia_conversas').select('id').eq('empresa_id', e.id).eq('telefone', telefone)
        .eq('papel', 'ia').eq('texto', texto).gte('criado_em', new Date(Date.now() - 5 * 60e3).toISOString()).limit(1);
      if (minha?.length) return resp({ ok: true, ignorado: 'mensagem da IA' });
      await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, papel: 'studio', texto: texto.slice(0, 2000), msg_id: d?.key?.id });
      await admin.from('ia_pausas').upsert({ empresa_id: e.id, telefone, ate: new Date(Date.now() + 3 * 3600e3).toISOString(), motivo: null });
      return resp({ ok: true, pausado: true });
    }

    if (!e.ia_ativo || !e.planos?.recursos?.whatsapp_auto) return resp({ ok: true, ignorado: 'ia desligada' });
    const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
    if (!liberada) return resp({ ok: true, ignorado: 'studio sem acesso' });
    if (e.ia_modo === 'fora_horario' && dentroDoHorario(e)) return resp({ ok: true, ignorado: 'no horário de atendimento' });

    const { data: pausa } = await admin.from('ia_pausas').select('ate').eq('empresa_id', e.id).eq('telefone', telefone).maybeSingle();
    if (pausa && new Date(pausa.ate) > new Date()) return resp({ ok: true, ignorado: 'pausado' });

    const inst = e.instancia_whatsapp;
    if (!texto) {
      if (d?.message?.audioMessage) {
        const aviso = 'Oi! Sou a assistente virtual do studio 💖 Ainda não consigo ouvir áudios. Pode me escrever? Se preferir, a profissional te responde assim que puder.';
        const { data: ja } = await admin.from('ia_conversas').select('id').eq('empresa_id', e.id).eq('telefone', telefone).eq('texto', aviso)
          .gte('criado_em', new Date(Date.now() - 3600e3).toISOString()).limit(1);
        if (!ja?.length) { await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, papel: 'ia', texto: aviso }); await enviarTexto(inst, telefone, aviso); }
      }
      return resp({ ok: true, ignorado: 'sem texto' });
    }

    // limites de segurança (custo e bloqueio)
    const umDia = new Date(Date.now() - 86400e3).toISOString();
    const [{ count: nContato }, { count: nStudio }] = await Promise.all([
      admin.from('ia_conversas').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).eq('telefone', telefone).eq('papel', 'ia').gte('criado_em', umDia),
      admin.from('ia_conversas').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).eq('papel', 'ia').gte('criado_em', umDia),
    ]);
    if ((nContato || 0) >= LIMITE_DIA_CONTATO || (nStudio || 0) >= LIMITE_DIA_STUDIO) return resp({ ok: true, ignorado: 'limite' });
    const { data: nova } = await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, nome: d?.pushName ? String(d.pushName).slice(0, 80) : null, papel: 'cliente',
      texto, msg_id: d?.key?.id ? String(d.key.id).slice(0, 100) : null }).select('id, criado_em').single();

    // espera a cliente terminar de digitar (várias mensagens seguidas = 1 resposta)
    await espera(7000);
    const { data: depois } = await admin.from('ia_conversas').select('id').eq('empresa_id', e.id).eq('telefone', telefone)
      .eq('papel', 'cliente').gt('criado_em', nova!.criado_em).limit(1);
    if (depois?.length) return resp({ ok: true, ignorado: 'chegou mensagem mais nova' });
    const { data: pausa2 } = await admin.from('ia_pausas').select('ate').eq('empresa_id', e.id).eq('telefone', telefone).maybeSingle();
    if (pausa2 && new Date(pausa2.ate) > new Date()) return resp({ ok: true, ignorado: 'pausado' });

    const { data: hist } = await admin.from('ia_conversas').select('papel, texto').eq('empresa_id', e.id).eq('telefone', telefone)
      .gte('criado_em', umDia).order('criado_em', { ascending: false }).limit(14);
    const resposta = await responder(e, (hist || []).reverse(), { telefone, simulando: false });
    if (!resposta) return resp({ ok: true, ignorado: 'sem resposta' });
    await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, papel: 'ia', texto: resposta.slice(0, 2000) });
    await espera(1500 + Math.random() * 2000);
    await enviarTexto(inst, telefone, resposta);
    return resp({ ok: true });
  } catch (err) {
    console.error(err);
    const m = (err as Error).message || '';
    return resp({ erro: /^IA indisponível|^Falta o segredo/.test(m) ? m : 'Erro interno. Tente de novo.' }, 500);
  }
});
