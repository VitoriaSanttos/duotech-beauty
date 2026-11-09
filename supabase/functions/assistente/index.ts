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
//  Segredos: OPENAI_API_KEY (ChatGPT) ou ANTHROPIC_API_KEY (Claude)  (opcional: ASSISTENTE_MODELO, SITE_URL)
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// É uma Edge Function (código que roda no SERVIDOR do Supabase; a ideia
// geral está explicada em cobranca/index.ts). Esta é a "ponte" entre o
// painel da profissional e a INTELIGÊNCIA ARTIFICIAL (o Claude, da empresa
// Anthropic). É o recurso "Assistente IA", só do plano Diamante.
//
// QUEM CHAMA: a tela "Assistente IA" do painel (app/). Cada botão da tela
// manda uma "acao" diferente (lista lá em cima). Exemplo real:
//   a Ana do Studio Bella escreve o tema "promoção de dia das mães" e toca
//   em "Gerar legenda" → o app chama esta função com
//   { acao: 'legenda', tema: 'promoção de dia das mães', formato: 'post' }
//   → a função junta os serviços e preços do studio, pede para a IA escrever
//   e devolve { texto: 'Mãe merece... 💖 ...', restam: 37 }.
//
// COMO FUNCIONA UMA CHAMADA À IA (conceito novo):
//   1) a função monta um PEDIDO em texto (o "prompt");
//   2) envia esse texto pela internet para a API da Anthropic, junto com a
//      CHAVE SECRETA (ANTHROPIC_API_KEY), que é o "cartão de crédito" da
//      DuoTech na IA: cada pergunta respondida custa um pouquinho;
//   3) a IA responde com um texto, e a função devolve esse texto para o app.
//
// SEGREDOS: ANTHROPIC_API_KEY (obrigatório), ASSISTENTE_MODELO e SITE_URL
// (opcionais), mais SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (o Supabase
// preenche sozinho). Por que a chave da IA fica só no servidor? Se ela fosse
// para o navegador, qualquer pessoa que abrisse o código da página poderia
// copiá-la e usar a IA de graça, com a DuoTech pagando a conta. Por isso o
// navegador nunca fala direto com a IA: ele fala com esta função, e só ela
// conhece a chave.
// ---------------------------------------------------------------------
//
// Bibliotecas: o cliente do Supabase (banco de dados) e o texto do manual
// do sistema (manual.ts, na mesma pasta), usado na ação "ajuda".
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MANUAL } from './manual.ts';

// CORS e "resp": as mesmas de cobranca/index.ts (permitem o app chamar a
// função e montam a resposta em JSON com o código de status).
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Configurações lidas dos Secrets:
//   IA_KEY     → a chave secreta da IA (vazia = assistente desligado);
//   MODELO     → qual "cérebro" da IA usar. Se não configurar, usa o
//                claude-haiku-4-5, que é rápido e barato (bom para textos curtos);
//   SITE       → endereço do site, para montar o link de agendamento;
//   LIMITE_DIA → quantas perguntas cada studio pode fazer por dia (40).
const OPENAI_KEY = Deno.env.get('OPENAI_API_KEY') || '';
const IA_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const USA_OPENAI = !!OPENAI_KEY;   // com a chave do ChatGPT, ela tem preferência
const MODELO = Deno.env.get('ASSISTENTE_MODELO') || (USA_OPENAI ? 'gpt-4o-mini' : 'claude-haiku-4-5');
const SITE = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
const LIMITE_DIA = 40;

// "admin" é o acesso ao banco com a SERVICE ROLE (a chave-mestra que ignora
// as regras de segurança). Por isso esta função mesma confere, lá embaixo,
// quem está pedindo e de qual studio, antes de ler qualquer dado.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Ajudantes pequenos:
//   moeda(49.9)        → "R$ 49,90"
//   corta(texto, 400)  → no máximo 400 letras (evita textos gigantes, que
//                        deixariam a IA mais cara e mais lenta).
const moeda = (v: number) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
const corta = (t: unknown, n: number) => String(t ?? '').slice(0, n);

// ---------------------------------------------------------------------
//  Dados do studio que a IA pode usar
// ---------------------------------------------------------------------
// perfilStudio: monta uma "ficha" curta do studio em texto, para a IA saber
// com quem está falando. Busca até 40 serviços ativos e o link do studio.
// Exemplo do que sai:
//   Studio: Studio Bella (profissional: Ana) · Campinas
//   Instagram: @studiobella
//   Link de agendamento: https://.../studiobella
//   Serviços: Design de sobrancelha (R$ 45,00, 40 min, volta em 20 dias); ...
// No fim, ".filter(Boolean)" tira as linhas vazias (ex.: sem Instagram) e
// ".join('\n')" junta tudo, uma informação por linha.
// deno-lint-ignore no-explicit-any
async function perfilStudio(e: any) {
  const { data: servs } = await admin.from('servicos').select('nome, preco, duracao_min, dias_retorno, categoria')
    .eq('empresa_id', e.id).eq('ativo', true).order('ordem').limit(40);
  // Se o SITE_URL não estiver nos Secrets, pega o endereço salvo na
  // configuração da plataforma (tabela plataforma_config, linha 1).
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
// numerosDoMes: calcula os números do mês atual e do mês passado, que a IA
// usa no "resumo do mês". A IA NÃO calcula nada: ela só recebe os números
// prontos daqui e escreve um texto bonito com eles (assim não inventa).
// Primeiro descobre "hoje" no fuso do studio e as datas de início do mês
// atual e do anterior; depois busca os agendamentos desse período.
// deno-lint-ignore no-explicit-any
async function numerosDoMes(e: any) {
  const agora = new Date(new Date().toLocaleString('en-US', { timeZone: e.fuso || 'America/Sao_Paulo' }));
  const ini = new Date(agora.getFullYear(), agora.getMonth(), 1), iniAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const { data: ags } = await admin.from('agendamentos').select('inicio, status, preco, desconto, servico_nome, cliente_id, origem, clientes(nome)')
    .eq('empresa_id', e.id).gte('inicio', iso(iniAnt)).lt('inicio', iso(new Date(agora.getFullYear(), agora.getMonth() + 1, 1)));
  // "resumir" recebe uma lista de agendamentos e devolve os totais:
  // atendimentos concluídos, faturamento (preço menos desconto), ticket
  // médio (faturamento ÷ atendimentos), cancelados, faltas, quantos vieram
  // pelo link, os 5 serviços mais feitos e as 3 clientes que mais gastaram.
  // Ex.: { atendimentos: 32, faturamento: 2350, ticket_medio: 73.44, ... }
  // Repare que só o primeiro nome da cliente vai para a IA ("Maria"), para
  // mandar o mínimo possível de dados pessoais para fora.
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
  // Separa os agendamentos em "deste mês" e "do mês passado"; conta clientes
  // novas; pergunta ao banco quem está "sumida" (rpc = chamar uma função do
  // banco, aqui a clientes_sumidas) e quantos horários ainda vêm pela frente.
  const doMes = (ags || []).filter(a => new Date(a.inicio) >= ini), anterior = (ags || []).filter(a => new Date(a.inicio) < ini);
  const { count: novas } = await admin.from('clientes').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).gte('criado_em', iso(ini));
  const { data: sumidas } = await admin.rpc('clientes_sumidas', { p_empresa: e.id });
  const futuros = (ags || []).filter(a => new Date(a.inicio) > new Date() && ['agendado', 'confirmado'].includes(a.status)).length;
  // O pacote final de números, que vira JSON e vai para a IA.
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
// TOM: o "jeito de ser" da assistente. Este texto entra no PROMPT DE SISTEMA
// (conceito novo): é a instrução fixa que a IA recebe ANTES do pedido, como
// o "crachá com as regras da casa". O pedido muda a cada vez (legenda,
// resposta, promoção...), mas o TOM é sempre o mesmo: português simples,
// carinho, e a regra mais importante: nunca inventar números ou depoimentos.
const TOM = `Você é a assistente de negócios do DuoTech Beauty, um app para profissionais de beleza que atendem sozinhas
(designers de sobrancelha, lash, nail, depiladoras, cabeleireiras). Escreva em português do Brasil, com carinho e
linguagem simples, sem jargão de marketing. Seja prática e específica para este studio. Nunca invente números,
depoimentos, prêmios ou resultados: use só os dados fornecidos. Não use markdown com # (títulos); pode usar *negrito*
do WhatsApp, listas com • e emojis com moderação.`;

// perguntar: a função que realmente CONVERSA com a IA.
//   sistema → o prompt de sistema (regras + dados do studio);
//   pedido  → o que queremos agora: um texto só, ou uma conversa inteira
//             (lista de mensagens "user" = profissional, "assistant" = IA);
//   max     → tamanho máximo da resposta, em "tokens" (pedacinhos de
//             palavra; 700 tokens ≈ 450 palavras). Limita o custo.
// Passo a passo: sem chave, avisa que o assistente não está ligado; envia
// o pedido (fetch = "buscar/enviar pela internet") para a API da Anthropic
// com a chave no cabeçalho "x-api-key"; se a IA der erro, registra no log e
// mostra uma mensagem amigável; se der certo, junta os pedaços de texto da
// resposta e devolve.
async function perguntar(sistema: string, pedido: string | { role: string; content: string }[], max = 700) {
  if (!OPENAI_KEY && !IA_KEY) throw new Error('O assistente ainda não foi ligado (falta a chave da IA). Fale com a DuoTech.');
  const messages = typeof pedido === 'string' ? [{ role: 'user', content: pedido }] : pedido;
  if (USA_OPENAI) {   // ChatGPT (API da OpenAI)
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: max, temperature: 0.6, messages: [{ role: 'system', content: sistema }, ...messages] }),
    });
    const j = await r.json();
    if (!r.ok) {
      const m = String(j?.error?.message || ''); console.error('openai', r.status, m);
      if (r.status === 429 && /quota|billing|credit/i.test(m)) throw new Error('A IA está sem créditos agora. Fale com a DuoTech.');
      throw new Error('A IA está indisponível agora. Tente de novo em instantes.');
    }
    return String(j.choices?.[0]?.message?.content || '').trim();
  }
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
// O "porteiro" da função: tudo abaixo roda a cada chamada do app.
// O OPTIONS é a pergunta prévia do navegador (veja cobranca/index.ts).
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // QUEM ESTÁ PEDINDO? Lê o corpo do pedido (b), pega o crachá de login
    // (token) e pergunta ao Supabase de quem ele é. Sem login → 401.
    const b = await req.json().catch(() => ({}));
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Faça login de novo.' }, 401);
    // Busca o perfil da pessoa. Se ela for a "super" (a Vitória), pode mandar
    // empresa_id para testar o assistente em qualquer studio; senão, vale
    // sempre o studio da própria pessoa (ninguém usa a IA com dados de outra).
    const { data: p } = await admin.from('perfis').select('tipo, empresa_id, ativo').eq('id', u.user.id).maybeSingle();
    const souSuper = p?.tipo === 'super';
    const eid = souSuper && b.empresa_id ? b.empresa_id : p?.empresa_id;
    if (!p?.ativo || !eid) return resp({ erro: 'Sem acesso.' }, 403);
    // Três portões antes de gastar com a IA:
    //   1) o studio existe? (404 se não);
    //   2) o plano tem o recurso "ia" (Diamante)? (403 se não);
    //   3) a assinatura está em dia? (empresa_liberada é uma função do banco
    //      que diz se o studio está pago ou no período de teste).
    // A super passa por todos, para conseguir testar.
    const { data: e } = await admin.from('empresas').select('*, planos(nome, recursos)').eq('id', eid).maybeSingle();
    if (!e) return resp({ erro: 'Studio não encontrado.' }, 404);
    if (!e.planos?.recursos?.ia && !souSuper) return resp({ erro: 'O Assistente IA é do plano Diamante.' }, 403);
    const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
    if (!liberada && !souSuper) return resp({ erro: 'Seu acesso está pausado. Regularize a assinatura para usar o assistente.' }, 403);

    // LIMITE DE USO (conceito novo): cada pergunta à IA custa dinheiro. Para
    // nenhum studio gastar sem fim (ou alguém ficar apertando o botão sem
    // parar), a tabela assistente_uso guarda quantas perguntas o studio fez
    // HOJE. Chegou a 40 → responde 429 ("muitos pedidos") com uma mensagem
    // carinhosa. Amanhã a contagem recomeça, porque o "dia" muda.
    // limite por dia (protege o custo da IA)
    const hoje = new Date().toISOString().slice(0, 10);
    const { data: uso } = await admin.from('assistente_uso').select('qtd').eq('empresa_id', e.id).eq('dia', hoje).maybeSingle();
    if ((uso?.qtd || 0) >= LIMITE_DIA) return resp({ erro: `Você usou as ${LIMITE_DIA} perguntas de hoje. Amanhã tem mais 💖` }, 429);

    let texto = '';
    // ===== AÇÃO "ajuda": tirar dúvida de como usar o sistema =====
    // Exemplo: pergunta "como bloqueio um horário?". A função manda para a
    // IA: as regras + os dados do plano do studio + o MANUAL inteiro
    // (manual.ts) + a conversa até aqui. A IA responde com base no manual.
    if (b.acao === 'ajuda') {
      const pergunta = corta(b.pergunta, 600).trim();
      if (!pergunta) return resp({ erro: 'Escreva sua dúvida.' }, 400);
      // Monta o histórico da conversa no formato que a IA entende. Pega as
      // últimas 12 mensagens; "papel: ia" vira "assistant" e o resto "user".
      // A IA exige que as falas se alternem (user, assistant, user...) e que
      // a primeira seja "user": por isso falas seguidas do mesmo lado são
      // juntadas numa só, e uma última fala "user" sobrando é descartada
      // (a pergunta nova entra logo depois, no lugar dela).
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
      // "recursos" = lista do que o plano do studio libera (ex.: "pro, ia"),
      // para a IA saber dizer "isso é do plano Pro" quando for o caso.
      // A seguir vem o PROMPT DE SISTEMA da ajuda: as regras de como
      // responder (só com base no manual, até 130 palavras, atalhos no formato
      // [[#rota|Nome]] que o app transforma em botões, e [[suporte]] quando a
      // IA não souber, para o app mostrar o botão de falar com a DuoTech).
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
    // ===== AÇÃO "resumo": resumo do mês + 3 sugestões =====
    // Junta a ficha do studio (perfilStudio) e os números (numerosDoMes) e
    // pede um texto de até 220 palavras. Os números vão como JSON (texto
    // organizado) e a IA só interpreta. Ex.: "Você já fez R$ 2.350 este mês,
    // faltam R$ 650 para a meta: dá uns R$ 54 por dia 💪".
    } else if (b.acao === 'resumo') {
      const perfil = await perfilStudio(e);
      const n = await numerosDoMes(e);
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `Escreva o resumo do mês para a profissional, com base nestes números (JSON):\n${JSON.stringify(n)}\n\n` +
        `Formato: 1) uma frase de abertura calorosa; 2) • 3 a 5 destaques com números (compare com o mês passado quando fizer sentido; ` +
        `se tiver meta, diga quanto falta e quanto precisa por dia); 3) *3 ações para esta semana*, bem concretas ` +
        `(ex.: chamar as clientes na hora de voltar, vender pacote do serviço mais procurado, divulgar o link). Máximo 220 palavras.`, 900);
    // ===== AÇÃO "legenda": legenda para Instagram =====
    // O formato só pode ser um dos 4 da lista (se vier outro, usa "post").
    // Para reels e story, pede também um roteiro de 3 cenas.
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
    // ===== AÇÃO "resposta": sugerir resposta para a cliente no WhatsApp =====
    // A profissional cola a mensagem da cliente (até 1200 letras). As aspas
    // triplas """...""" no pedido mostram à IA onde a mensagem começa e acaba.
    } else if (b.acao === 'resposta') {
      const perfil = await perfilStudio(e);
      const msg = corta(b.mensagem, 1200).trim();
      if (!msg) return resp({ erro: 'Cole a mensagem da cliente.' }, 400);
      texto = await perguntar(`${TOM}\n\nDados do studio:\n${perfil}`,
        `A cliente mandou esta mensagem no WhatsApp:\n"""${msg}"""\n\n` +
        `Escreva a resposta que a profissional pode mandar: curta (até 5 linhas), simpática, no tom de conversa de WhatsApp, ` +
        `usando os preços e serviços acima quando fizer sentido e convidando a agendar pelo link. Se a mensagem pedir algo que ` +
        `você não sabe (ex.: horário específico, contraindicação de saúde), diga que a profissional vai confirmar. Responda só com o texto da mensagem.`, 400);
    // ===== AÇÃO "promocao": 2 ideias de promoção com texto pronto =====
    // Se ela não escrever o objetivo, usa "encher a agenda nos dias mais vazios".
    // A regra "no máximo 20%" evita a IA sugerir desconto que dá prejuízo.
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

    // Deu certo: soma +1 no uso de hoje (upsert = "cria a linha se não existir,
    // ou atualiza se já existir") e devolve o texto e quantas perguntas restam.
    // Repare que só conta quando a IA respondeu: se deu erro, não gasta a cota.
    await admin.from('assistente_uso').upsert({ empresa_id: e.id, dia: hoje, qtd: (uso?.qtd || 0) + 1 });
    return resp({ texto, restam: LIMITE_DIA - (uso?.qtd || 0) - 1 });
  // Qualquer erro inesperado cai aqui: vai para o log (console.error, que você
  // vê em Edge Functions > Logs) e a profissional recebe uma mensagem simples.
  } catch (err) {
    console.error(err);
    return resp({ erro: err instanceof Error ? err.message : 'Erro interno. Tente de novo.' }, 500);
  }
});
