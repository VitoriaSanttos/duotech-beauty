// =====================================================================
//  DuoTech Beauty — função "whatsapp-ia"  (Verify JWT: DESLIGADO)
//  Assistente IA que responde as clientes no WhatsApp do studio (plano Pro).
//
//  1) Evolution → webhook MESSAGES_UPSERT → POST ?i=INSTANCIA&k=ASSINATURA (HMAC do IA_TOKEN, por studio)
//     A IA responde com base nos serviços, preços, horários livres e regras do studio.
//     Com "Assistente marca horário" ligado (empresas.ia_agenda), ela MARCA na agenda
//     depois que a cliente confirma o resumo (função SQL ia_agendar, mesma regra do link).
//     Desligado: não marca, manda o link para a cliente confirmar.
//     Se a profissional responder na conversa, a IA fica quieta por 3 horas.
//     Se a cliente pedir para falar com a profissional, a IA avisa e para por 12 horas.
//  2) Painel (login da profissional): { acao: 'simular', historico: [...], instrucoes? } → { resposta }
//
//  Segredos: OPENAI_API_KEY (ChatGPT) ou ANTHROPIC_API_KEY (Claude), IA_TOKEN, EVOLUTION_URL, EVOLUTION_APIKEY
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// É uma Edge Function (código no SERVIDOR do Supabase; a ideia geral está
// em cobranca/index.ts). Ela é a "recepcionista virtual" do WhatsApp do
// studio: quando uma cliente manda mensagem, a IA responde sozinha, com os
// preços, serviços e horários livres daquele studio. Ela só funciona para
// studios cujo plano tem o recurso "whatsapp_auto" e com a IA ligada.
//
// QUEM CHAMA (dois caminhos):
//  1) A EVOLUTION (o serviço que conecta o número de WhatsApp do studio ao
//     sistema). A cada mensagem nova, ela "avisa" esta função mandando os
//     dados da mensagem. Esse aviso automático se chama WEBHOOK. Exemplo:
//       a cliente Júlia escreve "oi, tem horário sábado pra sobrancelha?"
//       → a Evolution chama esta função → a função pergunta à IA → a IA
//       consulta os horários livres → responde "Oi, Júlia! Sábado tenho
//       9h, 10h30 e 14h 💖 Para garantir, agende aqui: (link)".
//  2) O PAINEL da profissional, no botão de testar ("simular"): ela digita
//     como se fosse a cliente e vê o que a IA responderia, sem mandar nada
//     para ninguém.
//
// "Verify JWT: DESLIGADO": a Evolution não tem login no app, então o
// Supabase deixa a chamada entrar. Por isso a PRÓPRIA função confere quem
// está chamando: no webhook, pela assinatura "k" no endereço (veja
// "assinar" abaixo); no simulador, pelo login da profissional.
//
// SEGREDOS (Edge Functions > Secrets):
//   OPENAI_API_KEY    → chave da API do ChatGPT (platform.openai.com). Se existir,
//                       a assistente usa o ChatGPT (modelo padrão gpt-4o-mini);
//   ANTHROPIC_API_KEY → chave do Claude, usada só se NÃO houver a do ChatGPT
//                       (cada resposta custa um pouquinho, nas duas);
//   IA_TOKEN          → senha usada para criar a assinatura de cada studio;
//   EVOLUTION_URL / EVOLUTION_APIKEY → endereço e chave da Evolution
//                       (com elas dá para mandar mensagem de QUALQUER número
//                       conectado);
//   IA_MODELO e SITE_URL (opcionais), SUPABASE_URL e SERVICE_ROLE (automáticos).
// Por que só no servidor? Com essas chaves alguém poderia usar a IA às custas
// da DuoTech ou mandar mensagens pelo WhatsApp dos studios. No navegador,
// qualquer um veria; nos Secrets, ninguém vê.
// ---------------------------------------------------------------------
//
import { createClient } from 'npm:@supabase/supabase-js@2';

// CORS e "resp": iguais aos de cobranca/index.ts.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Lê as configurações dos Secrets (veja a lista no topo). O ".replace(...)"
// tira uma barra "/" sobrando no fim do endereço, para não ficar "//" depois.
const EVO = (Deno.env.get('EVOLUTION_URL') || '').replace(/\/+$/, '');
const EVO_KEY = Deno.env.get('EVOLUTION_APIKEY') || '';
const OPENAI_KEY = Deno.env.get('OPENAI_API_KEY') || '';
const IA_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const USA_OPENAI = !!OPENAI_KEY;
const IA_TOKEN = Deno.env.get('IA_TOKEN') || '';
const MODELO = Deno.env.get('IA_MODELO') || (USA_OPENAI ? 'gpt-4o-mini' : 'claude-haiku-4-5');
const SITE = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');

// "admin": acesso ao banco com a chave-mestra (SERVICE ROLE). Por isso a
// função mesma confere permissões antes de mexer nos dados.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// espera(7000) = "aguarde 7 segundos". Usado para dar tempo de a cliente
// terminar de digitar e para a resposta não sair "rápida demais" (robótica).
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- segurança: comparação em tempo constante e assinatura por studio ----------
// iguais: compara dois textos (ex.: duas assinaturas) SEMPRE no mesmo tempo,
// letra por letra até o fim, mesmo quando a diferença está na 1ª letra. Uma
// comparação comum pararia na primeira diferença, e um invasor poderia medir
// esse tempo para ir "adivinhando" a assinatura aos pouquinhos.
const iguais = (a: string, b: string) => {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
};
// assinar: cria a ASSINATURA de um studio. HMAC é como um "carimbo" feito
// com a senha IA_TOKEN: assinar(IA_TOKEN, 'studiobella') sempre dá o mesmo
// código comprido (ex.: "9f2c...a1"), mas sem a senha ninguém consegue
// fabricar esse código. O endereço do webhook de cada studio leva
// ?i=studiobella&k=9f2c...a1. Assim, só quem recebeu o endereço certo
// consegue chamar a função em nome daquele studio.
async function assinar(segredo: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('beauty-ia:' + texto)));
  return [...s].map(v => v.toString(16).padStart(2, '0')).join('');
}
// LIMITES DE USO (protegem o custo da IA e evitam o número ser bloqueado
// pelo WhatsApp por mandar mensagens demais):
//   30 testes por hora no simulador do painel;
//   30 respostas por dia para a mesma cliente;
//   400 respostas por dia no studio inteiro.
// DIAS: os nomes dos dias, na ordem que o JavaScript usa (0 = domingo).
const LIMITE_SIMULADOR_HORA = 30;
const LIMITE_DIA_CONTATO = 30;
const LIMITE_DIA_STUDIO = 400;
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// ---------------------------------------------------------------------
//  Dados do studio para a IA
// ---------------------------------------------------------------------
// linkDoStudio: monta o link de agendamento do studio.
// Ex.: "https://duotech.../studiobella". Se o SITE_URL não estiver nos
// Secrets, pega o endereço salvo na tabela plataforma_config.
async function linkDoStudio(e: any) {
  let base = SITE;
  if (!base) {
    const { data: cfg } = await admin.from('plataforma_config').select('site_url').eq('id', 1).maybeSingle();
    base = (cfg?.site_url || '').replace(/\/+$/, '');
  }
  return base ? `${base}/${e.slug}` : '';
}

// contexto: monta o PROMPT DE SISTEMA (conceito novo): o texto fixo de
// instruções que a IA lê ANTES da conversa, como um "manual da
// recepcionista". Tem tudo o que ela pode saber: data e hora de agora,
// endereço, horário de atendimento, serviços com preço e sinal, horários
// relâmpago, vale-presente, clube, as instruções que a profissional escreveu
// no painel, e as regras de como responder.
// Primeiro busca os serviços que aparecem no link e as informações públicas
// do link (rpc link_studio: sinal, relâmpago, clube...).
async function contexto(e: any, instrucoesExtra?: string | null) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  const { data: servs } = await admin.from('servicos').select('id, nome, categoria, descricao, duracao_min, preco, sinal_valor')
    .eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome');
  const { data: est } = await admin.rpc('link_studio', { p_slug: e.slug });
  const link = await linkDoStudio(e);
  // Equipe (plano Dupla): as profissionais que aparecem no link. Com 2 ou mais,
  // a IA pergunta com quem a cliente quer marcar.
  const { data: profs } = await admin.from('profissionais').select('id, nome').eq('empresa_id', e.id)
    .eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome');
  const equipe = (profs || []).length > 1 ? profs! : [];
  const agenda = !!e.ia_agenda && est?.aberto !== false;
  const agora = new Date().toLocaleString('pt-BR', { timeZone: fuso, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const hojeIso = new Date().toLocaleDateString('en-CA', { timeZone: fuso });
  const sinalDe = (s: any) => (est?.servicos || []).find((x: any) => x.id === s.id)?.sinal || 0;
  // Transforma os horários do studio em texto. Ex.: o banco guarda
  // { "1": [["09:00","18:00"]] } e vira "segunda: 09:00 às 18:00".
  // "fechados" = dias sem nenhum horário (ex.: domingo).
  const horarios = Object.entries(e.horarios || {}).sort(([a], [b]) => Number(a) - Number(b))
    .map(([d, t]: [string, any]) => `${DIAS[Number(d)]}: ${(t as string[][]).map(x => `${x[0]} às ${x[1]}`).join(' e ')}`).join('; ') || 'não informado';
  const fechados = [0, 1, 2, 3, 4, 5, 6].filter(d => !(e.horarios || {})[String(d)]?.length).map(d => DIAS[d]);
  // Os horários relâmpago (com desconto), um por linha.
  // Ex.: "- sáb., 25/10, 14:00: Design por R$ 40.00 (-20%)".
  const relampagos = (est?.relampago || []).map((r: any) =>
    `- ${new Date(r.inicio).toLocaleString('pt-BR', { timeZone: fuso, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}: ${r.servico} por R$ ${Number(r.preco_final).toFixed(2)} (-${r.desconto_pct}%)`).join('\n');

  // O texto entre crases logo abaixo é o prompt de sistema inteiro. Os
  // pedaços ${...} são trocados pelos dados do studio na hora. Repare nas
  // regras do fim ("COMO RESPONDER"): a IA NÃO marca horário (só manda o
  // link), nunca inventa preço, e chama a profissional em caso de saúde,
  // reclamação, desconto ou pagamento.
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
${equipe.length ? `\nPROFISSIONAIS (id | nome) — pergunte com quem a cliente prefere e use o id nas ferramentas:\n${equipe.map((p: any) => `- ${p.id} | ${p.nome}`).join('\n')}${e.mesma_sala ? '\n(Atendem na mesma sala: o horário livre já considera as duas.)' : ''}\n` : ''}${est?.sinal_modo === 'obrigatorio' ? '\nSINAL: para garantir o horário, a cliente paga o sinal pelo Pix logo depois de agendar no link.' : est?.sinal_modo === 'opcional' ? '\nSINAL: no link a cliente pode pagar um sinal pelo Pix ou pagar tudo no dia.' : ''}${est?.sinal_regras ? `\nRegras do sinal: ${est.sinal_regras}` : ''}
${relampagos ? `\nHORÁRIOS RELÂMPAGO (com desconto, agendar pelo link):\n${relampagos}` : ''}
${est?.presente ? '\nVende vale-presente pelo link (botão "Vale-presente").' : ''}${(est?.clube || []).length ? `\nTem clube de assinatura: ${(est.clube as any[]).map(p => `${p.nome} R$ ${Number(p.preco).toFixed(2)}/mês`).join('; ')} (botão "Clube" no link).` : ''}
${(instrucoesExtra ?? e.ia_instrucoes) ? `\nINSTRUÇÕES DA PROFISSIONAL (siga sempre):\n${instrucoesExtra ?? e.ia_instrucoes}` : ''}

COMO RESPONDER
- Português do Brasil, jeito carinhoso e profissional, mensagens CURTAS de WhatsApp (1 a 4 frases). Pode usar 1 emoji.
- Na primeira resposta da conversa, diga que é a assistente virtual do studio.
- Use SOMENTE as informações acima. Nunca invente preço, serviço, promoção, endereço ou horário.
- Para saber horários livres, use as ferramentas (nunca chute). Mostre no máximo 6 horários.
${agenda ? `- Você PODE MARCAR horário com a ferramenta agendar. Antes, descubra o serviço, o dia e o horário${equipe.length ? ', a profissional' : ''} e o nome da cliente. Use só horários que vieram de horarios_livres. Mande um resumo (serviço, dia da semana e data, horário, valor) e pergunte "Posso confirmar?". Só chame agendar depois que a cliente disser que sim.
- Depois de marcar, confirme em 1 ou 2 frases. Se o resultado tiver sinal, diga o valor e passe a chave Pix que veio no resultado, avisando o prazo para pagar.
- Você não remarca nem cancela: para isso mande ${link || '(link)'}#conta` : `- Você NÃO marca, remarca nem cancela horários. Para agendar, mande o link direto do serviço: ${link || '(link)'}#s=ID_DO_SERVIÇO (troque pelo id). Para remarcar/cancelar: ${link || '(link)'}#conta`}
- Não dê orientação médica. Dúvidas de saúde, alergia, gestação, pele sensível, reclamação, pedido de desconto, pagamento, ou se a cliente pedir para falar com a profissional: use chamar_profissional e diga que ela vai responder em breve.
- Se não souber, use chamar_profissional. Não prometa nada que não está aqui.`;
  return { texto, servs: servs || [], link, agenda };
}

// FERRAMENTAS (conceito novo, "tools"): são botões que a IA pode "apertar"
// no meio da conversa para buscar informação de verdade, em vez de chutar.
// Aqui ela tem 3:
//   horarios_livres       → horários livres de um serviço num dia;
//   proximos_dias_livres  → quais dos próximos 14 dias têm vaga;
//   chamar_profissional   → passa a conversa para a profissional.
// Para cada uma dizemos o nome, para que serve (a IA lê essa descrição para
// decidir quando usar) e quais informações ela precisa mandar (input_schema).
// ---------------------------------------------------------------------
//  Ferramentas que a IA pode usar
// ---------------------------------------------------------------------
const FERRAMENTAS = [
  { name: 'horarios_livres', description: 'Lista os horários livres de um serviço em uma data (YYYY-MM-DD). Com equipe, informe profissional_id.',
    input_schema: { type: 'object', properties: { servico_id: { type: 'string' }, data: { type: 'string', description: 'YYYY-MM-DD' },
      profissional_id: { type: 'string', description: 'id da profissional (só quando o studio tem equipe)' } }, required: ['servico_id', 'data'] } },
  { name: 'proximos_dias_livres', description: 'Mostra os próximos dias (até 14) que têm horário livre para um serviço, com a quantidade de vagas.',
    input_schema: { type: 'object', properties: { servico_id: { type: 'string' },
      profissional_id: { type: 'string', description: 'id da profissional (só quando o studio tem equipe)' } }, required: ['servico_id'] } },
  { name: 'chamar_profissional', description: 'Passa a conversa para a profissional (ela responde pessoalmente). A assistente para de responder esta cliente por 12 horas.',
    input_schema: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] } },
];

// AGENDAR: só entra na lista quando o studio liga "Assistente marca horário".
// "hora" vem como HH:MM no fuso do studio; a função confere de novo se o
// horário está livre antes de marcar (a IA nunca escolhe um horário sozinha).
const FERRAMENTA_AGENDAR = { name: 'agendar',
  description: 'Marca o horário na agenda do studio. Use SOMENTE depois que a cliente confirmou o resumo (serviço, data, horário). O horário precisa ter vindo de horarios_livres.',
  input_schema: { type: 'object', properties: {
    servico_id: { type: 'string' }, data: { type: 'string', description: 'YYYY-MM-DD' }, hora: { type: 'string', description: 'HH:MM, ex.: 14:30' },
    nome_cliente: { type: 'string', description: 'Nome que a cliente informou' },
    profissional_id: { type: 'string', description: 'id da profissional (só quando o studio tem equipe)' },
    observacao: { type: 'string', description: 'Observação curta da cliente (opcional)' } },
    required: ['servico_id', 'data', 'hora', 'nome_cliente'] } };

// usarFerramenta: quando a IA "aperta" uma ferramenta, é este código que
// faz o trabalho de verdade e devolve a resposta em texto para a IA.
// Ex.: a IA pede horarios_livres { servico_id: 'abc', data: '2026-10-25' }
// → consulta o banco (rpc link_horarios, a mesma do link de agendamento)
// → devolve "Livres em 2026-10-25: 09:00, 10:30, 14:00".
const uuidOk = (v: unknown) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
const dataOk = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

async function usarFerramenta(e: any, nome: string, inp: any, ctx: { telefone?: string; nome?: string | null; simulando: boolean }) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  const prof = uuidOk(inp.profissional_id);
  if ((nome === 'horarios_livres' || nome === 'proximos_dias_livres' || nome === 'agendar') && !uuidOk(inp.servico_id)) return 'servico_id inválido: use o id da lista de serviços.';
  if ((nome === 'horarios_livres' || nome === 'agendar') && !dataOk(inp.data)) return 'data inválida: use YYYY-MM-DD.';
  if (nome === 'horarios_livres') {
    const { data, error } = await admin.rpc('link_horarios', { p_slug: e.slug, p_servico: inp.servico_id, p_data: inp.data, p_ignorar: null, p_profissional: prof });
    if (error) return 'Não consegui consultar agora.';
    const h = (data || []).map((t: string) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso }));
    return h.length ? `Livres em ${inp.data}: ${h.join(', ')}` : `Nenhum horário livre em ${inp.data}.`;
  }
  // Próximos 14 dias com vaga. Ex.: "2026-10-24 (sexta): 3 vaga(s)".
  if (nome === 'proximos_dias_livres') {
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: fuso });
    const { data, error } = await admin.rpc('link_dias', { p_slug: e.slug, p_servico: inp.servico_id, p_de: hoje, p_qtd: 14, p_profissional: prof });
    if (error) return 'Não consegui consultar agora.';
    const l = (data || []).filter((d: any) => d.livres > 0).map((d: any) => `${d.dia} (${DIAS[new Date(d.dia + 'T12:00:00').getDay()]}): ${d.livres} vaga(s)`);
    return l.length ? l.join('\n') : 'Sem vagas nos próximos 14 dias.';
  }
  // Agendar: acha o horário livre exato (mesma consulta do link), e só então
  // chama ia_agendar no banco. No simulador não marca nada de verdade.
  if (nome === 'agendar') {
    if (!e.ia_agenda) return 'Agendamento pela assistente está desligado. Mande o link.';
    const hora = String(inp.hora || '').slice(0, 5);
    const { data, error } = await admin.rpc('link_horarios', { p_slug: e.slug, p_servico: inp.servico_id, p_data: inp.data, p_ignorar: null, p_profissional: prof });
    if (error) return 'Não consegui consultar a agenda agora. Peça desculpas e mande o link.';
    const slot = (data || []).find((t: string) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso }) === hora);
    if (!slot) return `O horário ${hora} de ${inp.data} não está livre. Consulte horarios_livres e ofereça outros.`;
    if (ctx.simulando) return `(SIMULAÇÃO — nada foi marcado) Agendamento ok: ${inp.data} às ${hora}. Confirme para a cliente.`;
    const { data: r, error: er } = await admin.rpc('ia_agendar', { p_empresa: e.id, p_telefone: ctx.telefone, p_nome: String(inp.nome_cliente || ctx.nome || '').slice(0, 80),
      p_servico: inp.servico_id, p_inicio: slot, p_profissional: prof, p_obs: inp.observacao ? String(inp.observacao).slice(0, 200) : null });
    if (er) { console.error('ia_agendar', er.message); return 'Não consegui marcar agora. Peça desculpas e chame a profissional (chamar_profissional).'; }
    if (r?.erro) return `Não marcou: ${r.erro}`;
    const quando = new Date(r.inicio).toLocaleString('pt-BR', { timeZone: fuso, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    let txt = `MARCADO: ${r.servico}, ${quando}, valor R$ ${Number(r.preco).toFixed(2)}, cliente ${r.cliente}.`;
    if (Number(r.sinal) > 0) txt += ` Sinal de R$ ${Number(r.sinal).toFixed(2)}${r.sinal_ate ? ` até ${new Date(r.sinal_ate).toLocaleString('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}` : ''}${r.pix ? `, Pix: ${r.pix.chave}${r.pix.nome ? ` (${r.pix.nome})` : ''}` : ', pagar pelo link #conta'}.`;
    return txt;
  }
  // Chamar a profissional: grava uma PAUSA de 12 horas para esta cliente
  // (tabela ia_pausas). Enquanto a pausa valer, a IA não responde mais ela.
  // No simulador ("simulando") não grava nada, porque é só teste.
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
//  Conversa com a IA (ChatGPT ou Claude)
// ---------------------------------------------------------------------
// responder: conduz a conversa com a IA e devolve o texto final da resposta.
// Primeiro monta o prompt de sistema (contexto) e arruma o histórico:
// mensagens da cliente viram "user"; da IA e da profissional, "assistant"
// (a da profissional ganha a etiqueta "[a profissional respondeu]").
// A API exige que as falas se alternem e que a 1ª seja da cliente ("user"),
// por isso falas seguidas do mesmo lado são juntadas e as do começo que não
// são da cliente são descartadas.
async function responder(e: any, historico: { papel: string; texto: string }[], ctx: { telefone?: string; nome?: string | null; simulando: boolean; instrucoes?: string | null }) {
  if (!OPENAI_KEY && !IA_KEY) throw new Error('Falta o segredo OPENAI_API_KEY (ChatGPT) na função whatsapp-ia.');
  const { texto: sistema, agenda } = await contexto(e, ctx.instrucoes);
  const ferramentas = agenda ? [...FERRAMENTAS, FERRAMENTA_AGENDAR] : FERRAMENTAS;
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
  if (USA_OPENAI) return responderOpenAI(e, sistema, ferramentas, msgs, ctx);

  // A CHAMADA À API DA IA, com a chave secreta no cabeçalho "x-api-key".
  // Pode dar até 6 "voltas": se a IA responder "quero usar uma ferramenta"
  // (stop_reason = 'tool_use'), a função executa a ferramenta, devolve o
  // resultado para a IA e pergunta de novo. Quando a IA responde com texto
  // normal, esse texto é a resposta final. O limite de 6 voltas evita ficar
  // num vaivém sem fim (e gastando). max_tokens: 800 = resposta curtinha.
  for (let volta = 0; volta < 6; volta++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': IA_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 800, system: sistema, tools: ferramentas, messages: msgs }),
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

// responderOpenAI: o mesmo vaivém, mas com o ChatGPT (API da OpenAI).
// As ferramentas viram "functions"; quando o ChatGPT pede uma (tool_calls),
// a função executa e devolve o resultado numa mensagem role "tool".
async function responderOpenAI(e: any, sistema: string, ferramentas: any[], msgs: any[], ctx: { telefone?: string; nome?: string | null; simulando: boolean }) {
  const tools = ferramentas.map(f => ({ type: 'function', function: { name: f.name, description: f.description, parameters: f.input_schema } }));
  const conversa: any[] = [{ role: 'system', content: sistema }, ...msgs];
  for (let volta = 0; volta < 6; volta++) {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 800, temperature: 0.4, tools, messages: conversa }),
    });
    const j = await r.json();
    if (!r.ok) {
      const m = String(j?.error?.message || ''); console.error('openai', r.status, m);
      if (r.status === 401) throw new Error('IA indisponível agora: a chave OPENAI_API_KEY não foi aceita.');
      if (r.status === 429 && /quota|billing|credit/i.test(m)) throw new Error('IA indisponível agora: acabaram os créditos da API da OpenAI.');
      throw new Error('IA indisponível agora.');
    }
    const msg = j.choices?.[0]?.message || {};
    conversa.push(msg);
    if (!msg.tool_calls?.length) return String(msg.content || '').trim() || null;
    for (const c of msg.tool_calls) {
      let args: any = {};
      try { args = JSON.parse(c.function?.arguments || '{}'); } catch { args = {}; }
      conversa.push({ role: 'tool', tool_call_id: c.id, content: await usarFerramenta(e, c.function?.name, args, ctx) });
    }
  }
  return null;
}

// ---- Evolution ----
// enviarTexto: manda uma mensagem de WhatsApp pelo número do studio, usando
// a Evolution. "inst" é a instância (o número conectado do studio).
// Ex.: enviarTexto('studiobella', '5519999998888', 'Oi! ...').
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

// dentroDoHorario: diz se AGORA está dentro do horário de atendimento do
// studio (no fuso dele). Serve para o modo "só fora do horário": nesse modo
// a IA só responde quando a profissional não está atendendo.
function dentroDoHorario(e: any) {
  const fuso = e.fuso || 'America/Sao_Paulo';
  const agora = new Date();
  const dia = Number(new Intl.DateTimeFormat('en-US', { timeZone: fuso, weekday: 'short' }).formatToParts(agora)
    .map(p => p.value).map(v => ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as any)[v]).find(v => v !== undefined));
  const hm = agora.toLocaleTimeString('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' });
  return ((e.horarios || {})[String(dia)] || []).some((t: string[]) => hm >= t[0] && hm < t[1]);
}

// textoDa: tira o texto de uma mensagem do WhatsApp. Ele pode vir em lugares
// diferentes: mensagem simples, mensagem com resposta/link, ou legenda de
// foto ou vídeo. Se não tiver texto (ex.: áudio, figurinha), devolve ''.
const textoDa = (m: any) => m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || '';

// ---------------------------------------------------------------------
// O "porteiro": tudo abaixo roda a cada chamada (do painel ou da Evolution).
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const url = new URL(req.url);
    const b = await req.json().catch(() => ({}));

    // Simulador do painel. Confere: login, perfil ativo (a super pode
    // escolher o studio com empresa_id), plano com whatsapp_auto e
    // assinatura em dia. Depois aplica o limite de 30 testes por hora (cada
    // teste fica registrado em ia_conversas com telefone 'simulador', só
    // para ser contado) e pede a resposta à IA com as últimas 12 mensagens.
    // As "instrucoes" que vêm do painel permitem testar um texto novo de
    // instruções antes de salvar.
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

    // Antes de tudo, confere a ASSINATURA: recalcula assinar(IA_TOKEN, i) e
    // compara com o "k" do endereço. Diferente → 401 (alguém tentando se
    // passar pela Evolution). Também confere se a instância do corpo é a
    // mesma do endereço. Depois só segue se o evento for "mensagem nova"
    // (messages.upsert) e de uma conversa individual (termina em
    // @s.whatsapp.net): grupos e status são ignorados.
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

    // Descobre de qual studio é esse número de WhatsApp.
    // Repare que, em vários casos, a resposta é { ok: true, ignorado: ... }:
    // é para a Evolution entender que recebemos o aviso e não ficar
    // reenviando, mesmo quando decidimos não responder.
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

    // Portões antes de a IA responder: a IA está ligada e o plano permite?
    // a assinatura está em dia? no modo "fora do horário", estamos fora do
    // horário? e esta cliente não está em pausa (profissional assumiu)?
    if (!e.ia_ativo || !e.planos?.recursos?.whatsapp_auto) return resp({ ok: true, ignorado: 'ia desligada' });
    const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
    if (!liberada) return resp({ ok: true, ignorado: 'studio sem acesso' });
    if (e.ia_modo === 'fora_horario' && dentroDoHorario(e)) return resp({ ok: true, ignorado: 'no horário de atendimento' });

    const { data: pausa } = await admin.from('ia_pausas').select('ate').eq('empresa_id', e.id).eq('telefone', telefone).maybeSingle();
    if (pausa && new Date(pausa.ate) > new Date()) return resp({ ok: true, ignorado: 'pausado' });

    // Mensagem sem texto: se for áudio, manda (no máximo 1 vez por hora) um
    // aviso pedindo para escrever. Outras (figurinha, foto sem legenda) são
    // ignoradas.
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

    // LIMITES DE SEGURANÇA: conta quantas respostas a IA já deu nas últimas
    // 24h para esta cliente e para o studio todo (as duas contas ao mesmo
    // tempo, com Promise.all). Passou do limite → não responde. Se não
    // passou, grava a mensagem da cliente na tabela ia_conversas.
    // limites de segurança (custo e bloqueio)
    const umDia = new Date(Date.now() - 86400e3).toISOString();
    const [{ count: nContato }, { count: nStudio }] = await Promise.all([
      admin.from('ia_conversas').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).eq('telefone', telefone).eq('papel', 'ia').gte('criado_em', umDia),
      admin.from('ia_conversas').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).eq('papel', 'ia').gte('criado_em', umDia),
    ]);
    if ((nContato || 0) >= LIMITE_DIA_CONTATO || (nStudio || 0) >= LIMITE_DIA_STUDIO) return resp({ ok: true, ignorado: 'limite' });
    const { data: nova } = await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, nome: d?.pushName ? String(d.pushName).slice(0, 80) : null, papel: 'cliente',
      texto, msg_id: d?.key?.id ? String(d.key.id).slice(0, 100) : null }).select('id, criado_em').single();

    // Depois de esperar 7 segundos, olha se chegou outra mensagem dessa
    // cliente. Se chegou, esta chamada desiste: quem responde é a chamada da
    // mensagem mais nova, que vai ler todas juntas. Ex.: "oi" + "tudo bem?" +
    // "quanto é a sobrancelha?" viram UMA resposta só. Confere a pausa de
    // novo, porque a profissional pode ter respondido nesse meio-tempo.
    // espera a cliente terminar de digitar (várias mensagens seguidas = 1 resposta)
    await espera(7000);
    const { data: depois } = await admin.from('ia_conversas').select('id').eq('empresa_id', e.id).eq('telefone', telefone)
      .eq('papel', 'cliente').gt('criado_em', nova!.criado_em).limit(1);
    if (depois?.length) return resp({ ok: true, ignorado: 'chegou mensagem mais nova' });
    const { data: pausa2 } = await admin.from('ia_pausas').select('ate').eq('empresa_id', e.id).eq('telefone', telefone).maybeSingle();
    if (pausa2 && new Date(pausa2.ate) > new Date()) return resp({ ok: true, ignorado: 'pausado' });

    // Pega as últimas 14 mensagens das últimas 24h (vêm da mais nova para a
    // mais velha, por isso o .reverse() põe em ordem), pede a resposta à IA,
    // grava a resposta, espera de 1,5 a 3,5 segundos (parece mais humano) e
    // envia pelo WhatsApp.
    const { data: hist } = await admin.from('ia_conversas').select('papel, texto').eq('empresa_id', e.id).eq('telefone', telefone)
      .gte('criado_em', umDia).order('criado_em', { ascending: false }).limit(14);
    const resposta = await responder(e, (hist || []).reverse(), { telefone, nome: d?.pushName ? String(d.pushName).slice(0, 80) : null, simulando: false });
    if (!resposta) return resp({ ok: true, ignorado: 'sem resposta' });
    await admin.from('ia_conversas').insert({ empresa_id: e.id, telefone, papel: 'ia', texto: resposta.slice(0, 2000) });
    await espera(1500 + Math.random() * 2000);
    await enviarTexto(inst, telefone, resposta);
    return resp({ ok: true });
  // Erro inesperado: vai para os Logs. Para quem chamou, só mostra a
  // mensagem se for uma das conhecidas (IA indisponível / falta segredo);
  // senão, "Erro interno", para não expor detalhes técnicos.
  } catch (err) {
    console.error(err);
    const m = (err as Error).message || '';
    return resp({ erro: /^IA indisponível|^Falta o segredo/.test(m) ? m : 'Erro interno. Tente de novo.' }, 500);
  }
});
