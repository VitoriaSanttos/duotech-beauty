// =====================================================================
//  DuoTech Beauty — função "assistente"  (Verify JWT: LIGADO)
//  Assistente IA da profissional (plano Diamante · recurso "ia").     (1.13)
//
//  Ações (com o login da profissional):
//   { acao: 'resumo' }                              → resumo do mês + 3 sugestões práticas
//   { acao: 'legenda', tema, formato }              → legenda pronta para post/carrossel/reels/story
//   { acao: 'resposta', mensagem }                  → sugestão de resposta para a cliente no WhatsApp
//   { acao: 'promocao', objetivo }                  → ideia de promoção com texto pronto para divulgar
//   { acao: 'ajuda', pergunta, historico }          → tira dúvidas de como usar o sistema (manual.ts)   (1.37)
//   (super: pode mandar empresa_id para testar em qualquer studio)
//
//  Segredos: ANTHROPIC_API_KEY  (opcional: ASSISTENTE_MODELO, SITE_URL)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MANUAL } from './manual.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const IA_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const MODELO = Deno.env.get('ASSISTENTE_MODELO') || 'claude-haiku-4-5';
const SITE = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
const LIMITE_DIA = 40;

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const moeda = (v: number) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
const corta = (t: unknown, n: number) => String(t ?? '').slice(0, n);

// ---------------------------------------------------------------------
//  Dados do studio que a IA pode usar
// ---------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
async function perfilStudio(e: any) {
  const { data: servs } = await admin.from('servicos').select('nome, preco, duracao_min, dias_retorno, categoria')
    .eq('empresa_id', e.id).eq('ativo', true).order('ordem').limit(40);
  let base = SITE;
  if (!base) {
    const { data: cfg } = await admin.from('plataforma_config').select('site_url').eq('id', 1).maybeSingle();
    base = String(cfg?.site_url || '').replace(/\/+$/, '');
  }
  return [
    `Studio: ${e.nome}${e.profissional ? ` (profissional: ${e.profissional})` : ''}${e.cidade ? ` · ${e.cidade}` : ''}`,
    e.instagram ? `Instagram: @${String(e.instagram).replace(/^@/, '')}` : '',
    base ? `Link de agendamento: ${base}/${e.slug}` : '',
    'Serviços: ' + (servs || []).map(s => `${s.nome} (${moeda(s.preco)}, ${s.duracao_min} min${s.dias_retorno ? `, volta em ${s.dias_retorno} dias` : ''})`).join('; '),
  ].filter(Boolean).join('\n');
}

// números do mês atual e do anterior (fuso de São Paulo)
// deno-lint-ignore no-explicit-any
async function numerosDoMes(e: any) {
  const agora = new Date(new Date().toLocaleString('en-US', { timeZone: e.fuso || 'America/Sao_Paulo' }));
  const ini = new Date(agora.getFullYear(), agora.getMonth(), 1), iniAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const { data: ags } = await admin.from('agendamentos').select('inicio, status, preco, desconto, servico_nome, cliente_id, origem, clientes(nome)')
    .eq('empresa_id', e.id).gte('inicio', iso(iniAnt)).lt('inicio', iso(new Date(agora.getFullYear(), agora.getMonth() + 1, 1)));
  // deno-lint-ignore no-explicit-any
  const resumir = (lista: any[]) => {
    const feitos = lista.filter(a => a.status === 'concluido');
    const fat = feitos.reduce((t, a) => t + Number(a.preco) - Number(a.desconto || 0), 0);
    const porServ: Record<string, number> = {}, porCli: Record<string, { nome: string; v: number; n: number }> = {};
    feitos.forEach(a => {
      porServ[a.servico_nome] = (porServ[a.servico_nome] || 0) + 1;
      if (a.cliente_id) {
        const c = porCli[a.cliente_id] ||= { nome: a.clientes?.nome || 'Cliente', v: 0, n: 0 };
        c.v += Number(a.preco) - Number(a.desconto || 0); c.n++;
      }
    });
    return {
      atendimentos: feitos.length, faturamento: Math.round(fat * 100) / 100,
      ticket_medio: feitos.length ? Math.round(fat / feitos.length * 100) / 100 : 0,
      cancelados: lista.filter(a => a.status === 'cancelado').length, faltas: lista.filter(a => a.status === 'faltou').length,
      pelo_link: lista.filter(a => a.origem === 'link').length,
      servicos_top: Object.entries(porServ).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, q]) => `${n} (${q})`),
      clientes_top: Object.values(porCli).sort((a, b) => b.v - a.v).slice(0, 3).map(c => `${c.nome.split(' ')[0]} (${c.n}x, ${moeda(c.v)})`),
    };
  };
  const doMes = (ags || []).filter(a => new Date(a.inicio) >= ini), anterior = (ags || []).filter(a => new Date(a.inicio) < ini);
  const { count: novas } = await admin.from('clientes').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).gte('criado_em', iso(ini));
  const { data: sumidas } = await admin.rpc('clientes_sumidas', { p_empresa: e.id });
  const futuros = (ags || []).filter(a => new Date(a.inicio) > new Date() && ['agendado', 'confirmado'].includes(a.status)).length;
  return {
    mes: agora.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }), dia_do_mes: agora.getDate(),
    dias_no_mes: new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate(),
    meta_do_mes: e.meta_mensal ? Number(e.meta_mensal) : null,
    este_mes: resumir(doMes), mes_passado: resumir(anterior),
    clientes_novas_no_mes: novas || 0, horarios_ja_marcados_no_resto_do_mes: futuros,
    clientes_na_hora_de_voltar: (sumidas || []).length,
  };
}

// ---------------------------------------------------------------------
//  Claude
// ---------------------------------------------------------------------
const TOM = `Você é a assistente de negócios do DuoTech Beauty, um app para profissionais de beleza que atendem sozinhas
(designers de sobrancelha, lash, nail, depiladoras, cabeleireiras). Escreva em português do Brasil, com carinho e
linguagem simples, sem jargão de marketing. Seja prática e específica para este studio. Nunca invente números,
depoimentos, prêmios ou resultados: use só os dados fornecidos. Não use markdown com # (títulos); pode usar *negrito*
do WhatsApp, listas com • e emojis com moderação.`;

async function perguntar(sistema: string, pedido: string | { role: string; content: string }[], max = 700) {
  if (!IA_KEY) throw new Error('O assistente ainda não foi ligado (falta a chave da IA). Fale com a DuoTech.');
  const messages = typeof pedido === 'string' ? [{ role: 'user', content: pedido }] : pedido;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': IA_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELO, max_tokens: max, system: sistema, messages }),
  });
  const j = await r.json();
  if (!r.ok) { console.error('anthropic', r.status, j?.error?.message); throw new Error('A IA está indisponível agora. Tente de novo em instantes.'); }
  // deno-lint-ignore no-explicit-any
  return (j.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Faça login de novo.' }, 401);
    const { data: p } = await admin.from('perfis').select('tipo, empresa_id, ativo').eq('id', u.user.id).maybeSingle();
    const souSuper = p?.tipo === 'super';
    const eid = souSuper && b.empresa_id ? b.empresa_id : p?.empresa_id;
    if (!p?.ativo || !eid) return resp({ erro: 'Sem acesso.' }, 403);
    const { data: e } = await admin.from('empresas').select('*, planos(nome, recursos)').eq('id', eid).maybeSingle();
    if (!e) return resp({ erro: 'Studio não encontrado.' }, 404);
    if (!e.planos?.recursos?.ia && !souSuper) return resp({ erro: 'O Assistente IA é do plano Diamante.' }, 403);
    const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
    if (!liberada && !souSuper) return resp({ erro: 'Seu acesso está pausado. Regularize a assinatura para usar o assistente.' }, 403);

    // limite por dia (protege o custo da IA)
    const hoje = new Date().toISOString().slice(0, 10);
    const { data: uso } = await admin.from('assistente_uso').select('qtd').eq('empresa_id', e.id).eq('dia', hoje).maybeSingle();
    if ((uso?.qtd || 0) >= LIMITE_DIA) return resp({ erro: `Você usou as ${LIMITE_DIA} perguntas de hoje. Amanhã tem mais 💖` }, 429);

    let texto = '';
    if (b.acao === 'ajuda') {
      const pergunta = corta(b.pergunta, 600).trim();
      if (!pergunta) return resp({ erro: 'Escreva sua dúvida.' }, 400);
      // conversa: até 6 trocas anteriores, alternando você / ajuda
      const msgs: { role: string; content: string }[] = [];
      // deno-lint-ignore no-explicit-any
      for (const h of (Array.isArray(b.historico) ? b.historico : []).slice(-12) as any[]) {
        const role = h?.papel === 'ia' ? 'assistant' : 'user';
        const content = corta(h?.texto, 1500).trim();
        if (!content) continue;
        if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + content;
        else if (msgs.length || role === 'user') msgs.push({ role, content });
      }
      if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs.pop();
      msgs.push({ role: 'user', content: pergunta });
      const recursos = Object.entries(e.planos?.recursos || {}).filter(([, v]) => v).map(([k]) => k).join(', ');
      texto = await perguntar(`Você é a "Ajuda" do DuoTech Beauty: tira dúvidas de COMO USAR o sistema para a profissional dona do studio.
Escreva em português do Brasil, com carinho, frases curtas e linguagem simples (ela usa pelo celular).

Regras:
- Responda SOMENTE com base no MANUAL abaixo. Use os nomes de telas, abas e botões exatamente como aparecem no manual, entre aspas.
- Formato: no máximo 6 passos numerados (1., 2., 3.) ou 2 a 4 frases curtas. Até 130 palavras. Pode usar *negrito* e no máximo 1 emoji. Nada de títulos com #.
- No fim, se existir uma tela relacionada, coloque em linhas separadas até 2 atalhos no formato [[#rota|Nome da tela]] usando rotas do manual (ex.: [[#servicos?aba=horarios|Horários]], [[#agenda|Agenda]]).
- Se a função depende de um plano que este studio não tem, diga qual plano libera (Essencial, Pro ou Diamante).
- Se a resposta não estiver no manual, se for erro, problema de pagamento/assinatura, ou algo que só a DuoTech resolve: diga com honestidade que não tem certeza e termine com a linha [[suporte]]. NUNCA invente telas, botões ou funções.
- Fora do assunto do sistema (ex.: técnica de procedimento, saúde da cliente, assuntos pessoais): explique gentilmente que você ajuda só com o sistema.

Studio: ${e.nome} · plano ${e.planos?.nome || e.plano_id} · recursos liberados: ${recursos || 'nenhum'}${(e.areas || []).length ? ` · áreas: ${(e.areas || []).join(', ')}` : ''}

MANUAL:
${MANUAL}`, msgs, 600);
    } else if (b.acao === 'resumo') {
      const perfil = await perfilStudio(e);
      const n = await numerosDoMes(e);
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `Escreva o resumo do mês para a profissional, com base nestes números (JSON):\n${JSON.stringify(n)}\n\n` +
        `Formato: 1) uma frase de abertura calorosa; 2) • 3 a 5 destaques com números (compare com o mês passado quando fizer sentido; ` +
        `se tiver meta, diga quanto falta e quanto precisa por dia); 3) *3 ações para esta semana*, bem concretas ` +
        `(ex.: chamar as clientes na hora de voltar, vender pacote do serviço mais procurado, divulgar o link). Máximo 220 palavras.`, 900);
    } else if (b.acao === 'legenda') {
      const perfil = await perfilStudio(e);
      const formato = ['post', 'carrossel', 'reels', 'story'].includes(b.formato) ? b.formato : 'post';
      const tema = corta(b.tema, 400).trim();
      if (!tema) return resp({ erro: 'Conte o tema do post.' }, 400);
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `Crie uma legenda de Instagram para um ${formato} sobre: "${tema}".\n` +
        `Comece com um gancho forte na primeira linha, depois 2 a 4 linhas curtas, e termine com uma chamada para agendar pelo link da bio ` +
        `ou chamar no direct. Depois, numa linha separada, 6 a 10 hashtags em português relevantes para a cidade e o serviço. ` +
        (formato === 'reels' || formato === 'story' ? 'Antes da legenda, dê também uma ideia de roteiro em 3 cenas curtas (• Cena 1, • Cena 2, • Cena 3). ' : '') +
        'Não invente depoimentos nem resultados.', 700);
    } else if (b.acao === 'resposta') {
      const perfil = await perfilStudio(e);
      const msg = corta(b.mensagem, 1200).trim();
      if (!msg) return resp({ erro: 'Cole a mensagem da cliente.' }, 400);
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `A cliente mandou esta mensagem no WhatsApp:\n"""${msg}"""\n\n` +
        `Escreva a resposta que a profissional pode mandar: curta (até 5 linhas), simpática, no tom de conversa de WhatsApp, ` +
        `usando os preços e serviços acima quando fizer sentido e convidando a agendar pelo link. Se a mensagem pedir algo que ` +
        `você não sabe (ex.: horário específico, contraindicação de saúde), diga que a profissional vai confirmar. Responda só com o texto da mensagem.`, 400);
    } else if (b.acao === 'promocao') {
      const perfil = await perfilStudio(e);
      const obj = corta(b.objetivo, 300).trim() || 'encher a agenda nos dias mais vazios';
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `A profissional quer uma promoção para: "${obj}".\nSugira 2 ideias diferentes (ex.: cupom no link, pacote, combo, horário relâmpago, indicação). ` +
        `Para cada uma: *nome*, como funciona em 1 linha, o desconto sugerido (sem dar prejuízo; no máximo 20%), e um texto pronto ` +
        `para o status do WhatsApp/story. Máximo 200 palavras.`, 700);
    } else {
      return resp({ erro: 'Ação desconhecida.' }, 400);
    }

    await admin.from('assistente_uso').upsert({ empresa_id: e.id, dia: hoje, qtd: (uso?.qtd || 0) + 1 });
    return resp({ texto, restam: LIMITE_DIA - (uso?.qtd || 0) - 1 });
  } catch (err) {
    console.error(err);
    return resp({ erro: err instanceof Error ? err.message : 'Erro interno. Tente de novo.' }, 500);
  }
});
