// =====================================================================
//  DuoTech Beauty — função "whatsapp"  (Verify JWT: DESLIGADO)
//  WhatsApp automático do plano Pro, pela Evolution API (v2) no duotech-server.
//
//  Painel (com login da profissional ou da DuoTech):
//    { acao: 'status' }       → conectado? (open / close / nao_criada)
//    { acao: 'conectar' }     → cria a instância (se precisar) e devolve o QR Code
//    { acao: 'desconectar' }  → desliga o WhatsApp do sistema
//    { acao: 'teste' }        → manda uma mensagem de teste para o WhatsApp do studio
//    { acao: 'ia_webhook' }   → liga o aviso de mensagens recebidas para o Assistente IA (função whatsapp-ia)
//  Agendador (pg_cron, a cada 15 min), header x-cron-token:
//    { acao: 'rodar' }        → envia a fila de cada studio Pro com o automático ligado
//
//  Segredos: EVOLUTION_URL (sem barra no final), EVOLUTION_APIKEY, CRON_TOKEN, IA_TOKEN (assistente IA)
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Edge Function = programa que roda no SERVIDOR do Supabase. Esta cuida do
// WhatsApp automático (plano Pro): conectar o número do studio lendo um QR
// Code, mandar lembretes, aniversários e mensagens de retorno sozinho.
// Quem fala de fato com o WhatsApp é a Evolution API, um programa instalado
// no nosso servidor (duotech-server). Esta função é a "ponte" até ela.
//
// QUEM CHAMA (duas portas diferentes):
//   1) O painel do studio, com login (status, conectar, desconectar, teste,
//      ia_webhook). Ex.: a Ana toca em "Conectar WhatsApp" → recebe um QR
//      Code → lê com o celular → pronto.
//   2) Um AGENDAMENTO AUTOMÁTICO (pg_cron, um "despertador" dentro do banco)
//      a cada 15 minutos manda { acao: 'rodar' } com o cabeçalho secreto
//      x-cron-token. Ex.: às 9h15 ele envia "Oi Júlia, lembrando do seu
//      horário amanhã às 14h 💕" para as clientes da fila.
//
// "Verify JWT: DESLIGADO" porque o despertador do banco não tem login de
// pessoa. Em troca, conferimos à mão: o CRON_TOKEN no "rodar" e o login
// (Bearer token) nas ações do painel.
//
// SEGREDOS: EVOLUTION_URL, EVOLUTION_APIKEY (a chave que manda na Evolution
// e, portanto, em TODOS os WhatsApps conectados), CRON_TOKEN, IA_TOKEN, e a
// SUPABASE_SERVICE_ROLE_KEY. Ficam só no servidor: no navegador qualquer um
// veria e poderia mandar mensagens pelo WhatsApp dos studios ou ler o banco.
// Num chat, ficariam gravadas no histórico. Se uma vazar, troque nos Secrets.
// ---------------------------------------------------------------------

// Biblioteca do Supabase (banco de dados).
import { createClient } from 'npm:@supabase/supabase-js@2';

// CORS: deixa o navegador chamar esta função a partir do app. Antes do POST,
// o navegador manda um OPTIONS ("posso?"), que respondemos com "ok".
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Lemos os Secrets e criamos o cliente "admin" do banco com a SERVICE ROLE
// (chave de serviço, que passa por cima das regras de segurança; diferente
// da "anon key" do app, que só vê o que a pessoa logada pode ver).
const EVO = (Deno.env.get('EVOLUTION_URL') || '').replace(/\/+$/, '');
const KEY = Deno.env.get('EVOLUTION_APIKEY') || '';
const CRON = Deno.env.get('CRON_TOKEN') || '';
const IA_TOKEN = Deno.env.get('IA_TOKEN') || '';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Limites de segurança contra bloqueio do WhatsApp (dá para mudar pelos Secrets, sem mexer no código)
const MAX_POR_RODADA = Number(Deno.env.get('WA_MAX_RODADA') || 6);      // por studio, a cada 15 min
const LIMITE_DIA = Number(Deno.env.get('WA_LIMITE_DIA') || 80);         // por studio, por dia
const PAUSA_MIN = Number(Deno.env.get('WA_PAUSA_MIN') || 8);            // segundos entre mensagens
const PAUSA_MAX = Number(Deno.env.get('WA_PAUSA_MAX') || 20);
const TEMPO_RODADA = 120_000;                                          // a função tem ~150 s para terminar
// Por que esses limites? O WhatsApp bloqueia números que mandam muitas
// mensagens iguais, rápido demais. Então mandamos poucas por vez, com
// pausas sorteadas entre 8 e 20 segundos, parecendo uma pessoa digitando.
// espera(ms): "dorme" por alguns milissegundos. Ex.: espera(10000) = 10 s.
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- segurança: comparação em tempo constante e assinatura por studio ----------
// iguais(): compara dois textos SEMPRE olhando todas as letras, para que o
// tempo da resposta não dê pistas a quem tenta adivinhar o token.
// assinar(): cria uma "assinatura" (HMAC) a partir do IA_TOKEN + nome do
// studio. Ex.: assinar(IA_TOKEN, 'beauty-studio-bella-k7m2') → 'a3f9...'.
// Assim cada studio ganha uma chave própria, derivada da principal.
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

// evo(): "telefone" para a Evolution API usando fetch (chamada pela internet
// a outro sistema). A chave vai no cabeçalho "apikey".
// Ex.: evo('/instance/connectionState/beauty-studio-bella') →
//   { ok: true, status: 200, j: { instance: { state: 'open' } } }
// Se a resposta não for JSON, guardamos o texto cru em { raw: ... }.
async function evo(caminho: string, metodo = 'GET', corpo?: unknown) {
  if (!EVO || !KEY) throw new Error('Faltam os segredos EVOLUTION_URL e EVOLUTION_APIKEY na função whatsapp.');
  const r = await fetch(EVO + caminho, {
    method: metodo,
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const txt = await r.text();
  let j: any = null; try { j = JSON.parse(txt); } catch { j = { raw: txt }; }
  return { ok: r.ok, status: r.status, j };
}

// estado(): o WhatsApp do studio está ligado? Respostas possíveis:
//   'open' = conectado · 'close' = desconectado · 'nao_criada' = nunca conectou.
// ("instância" = uma conexão de WhatsApp dentro da Evolution, uma por studio.)
async function estado(inst: string) {
  const r = await evo(`/instance/connectionState/${encodeURIComponent(inst)}`);
  if (r.status === 404) return 'nao_criada';
  return r.j?.instance?.state || r.j?.state || 'close';
}

// numero(): deixa só os dígitos e coloca o 55 do Brasil se faltar.
// Ex.: '(11) 98765-4321' → '5511987654321'.
// enviarTexto(): manda uma mensagem. Se o número não tiver WhatsApp, avisa
// com o erro 'número sem WhatsApp' (tratado de forma especial lá embaixo).
const numero = (tel: string) => { let n = String(tel || '').replace(/\D/g, ''); if (n.length <= 11) n = '55' + n; return n; };

async function enviarTexto(inst: string, tel: string, texto: string) {
  const r = await evo(`/message/sendText/${encodeURIComponent(inst)}`, 'POST', { number: numero(tel), text: texto });
  if (!r.ok) throw new Error(r.j?.response?.message?.[0]?.exists === false ? 'número sem WhatsApp' : `Evolution ${r.status}`);
}

// monta o texto do vale de aniversário (cria o vale de verdade)
// Se a mensagem tiver a marcação {vale} e o studio ligou o "vale de
// aniversário", criamos um vale de verdade no banco (criar_vale) e trocamos
// {vale} pelo presente e código. Ex.: "🎁 Seu presente: *Esmaltação grátis*
// (válido até 15/11) Código: *ANIV7K2*". Se estiver desligado, some o {vale}.
async function textoVale(e: any, item: any) {
  const cfg = e.vale_aniversario || {};
  if (!item.texto.includes('{vale}')) return item.texto;
  if (!cfg.ativo) return item.texto.replace('{vale}', '');
  const { data: v, error } = await admin.rpc('criar_vale', {
    p_cliente: item.cliente_id, p_titulo: cfg.titulo || 'Presente de aniversário', p_tipo: cfg.tipo || 'mimo',
    p_valor: cfg.valor ?? null, p_validade_dias: cfg.validade ?? 30, p_motivo: 'aniversario',
  });
  if (error || !v) return item.texto.replace('{vale}', '');
  const ate = v.validade ? ` (válido até ${v.validade.split('-').reverse().slice(0, 2).join('/')})` : '';
  return item.texto.replace('{vale}', `\n\n🎁 Seu presente: *${v.titulo}*${ate}\nCódigo: *${v.codigo}* — é só mostrar no atendimento 💕`);
}

// Evolution avisa a função whatsapp-ia a cada mensagem recebida
// Isso é configurar um WEBHOOK: dizemos à Evolution "quando chegar mensagem
// nova, chame ESTE endereço". O endereço leva o nome do studio (i=) e a
// assinatura (k=), para a whatsapp-ia conferir que o aviso é legítimo.
async function ligarWebhookIA(inst: string) {
  if (!IA_TOKEN) return { ok: false, erro: 'Falta o segredo IA_TOKEN.' };
  // cada studio tem a própria chave (se vazar a de um, não serve para os outros)
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/whatsapp-ia?i=${encodeURIComponent(inst)}&k=${await assinar(IA_TOKEN, inst)}`;
  const r = await evo(`/webhook/set/${encodeURIComponent(inst)}`, 'POST',
    { webhook: { enabled: true, url, byEvents: false, base64: false, events: ['MESSAGES_UPSERT'] } });
  return { ok: r.ok, status: r.status };
}

// studioDoLogin(): descobre de qual studio é quem está chamando.
// Lê "Authorization: Bearer <token>" (o crachá de login), acha a pessoa e
// o perfil dela. Se for a super (Vitória), usa o studio que ela escolheu no
// painel; senão, sempre o studio da própria pessoa. Devolve o studio
// com os recursos do plano, ou null se não estiver logada/ativa.
async function studioDoLogin(req: Request, empresaPedida?: string) {
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return null;
  const { data: p } = await admin.from('perfis').select('tipo, empresa_id, ativo').eq('id', u.user.id).maybeSingle();
  if (!p || !p.ativo) return null;
  const eid = p.tipo === 'super' ? empresaPedida : p.empresa_id;
  if (!eid) return null;
  const { data: e } = await admin.from('empresas').select('*, planos(recursos)').eq('id', eid).maybeSingle();
  return e;
}

// Deno.serve: o "atendente" que recebe cada pedido (Request) e devolve uma
// resposta (Response). Tudo dentro de try/catch: se algo quebrar, o catch
// do final responde uma mensagem de erro em vez de a função cair.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const b = await req.json().catch(() => ({}));

    // =============================================================
    //  AGENDADOR: envia a fila de todos os studios com automático ligado
    // =============================================================
    if (b.acao === 'rodar') {
      // Portaria do despertador: sem o CRON_TOKEN certo, ninguém dispara
      // envios em massa. Depois pegamos todos os studios com o automático ligado.
      if (!CRON || !iguais(req.headers.get('x-cron-token') || '', CRON)) return resp({ erro: 'token inválido' }, 401);
      const inicio = Date.now();
      const { data: lista } = await admin.from('empresas').select('*, planos(recursos)').eq('whatsapp_auto', true);
      const resumo: Record<string, unknown> = {};
      // cada studio em paralelo (cada um com o próprio número), respeitando o tempo da função
      await Promise.all((lista || []).map(async (e: any) => {
        try {
          // Para cada studio, várias conferências antes de enviar:
          // é plano Pro? assinatura em dia? está entre 8h e 20h no fuso dele?
          // o WhatsApp está conectado? Se algo falhar, anota o motivo no resumo.
          if (!e.planos?.recursos?.whatsapp_auto) return;
          const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
          if (!liberada) return;
          const fuso = e.fuso || 'America/Sao_Paulo';
          const hora = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: fuso }));
          if (hora < 8 || hora >= 20) { resumo[e.slug] = 'fora do horário (8h às 20h)'; return; }
          const inst = e.instancia_whatsapp || ('beauty-' + e.slug);
          if (await estado(inst).catch(() => 'erro') !== 'open') { resumo[e.slug] = 'WhatsApp desconectado'; return; }

          // limite do dia
          const hojeLocal = new Date().toLocaleDateString('en-CA', { timeZone: fuso });
          const { count: hoje } = await admin.from('whatsapp_log').select('id', { count: 'exact', head: true })
            .eq('empresa_id', e.id).eq('modo', 'auto').eq('ok', true).gte('criado_em', new Date(hojeLocal + 'T00:00:00-03:00').toISOString());
          const restam = Math.min(MAX_POR_RODADA, LIMITE_DIA - (hoje || 0));
          if (restam <= 0) { resumo[e.slug] = `limite do dia (${LIMITE_DIA}) atingido`; return; }

          // A fila vem de uma função do banco (mensagens_pendentes): lembretes,
          // aniversários, retornos... só o que ainda não foi enviado.
          // Cada envio é registrado (registrar_envio) com uma "chave" única;
          // é isso que impede mandar a mesma mensagem duas vezes na próxima
          // rodada (idempotência). Se falhar 2 vezes seguidas, paramos esse
          // studio e tentamos de novo daqui a 15 min.
          const { data: fila, error } = await admin.rpc('mensagens_pendentes', { eid: e.id, p_auto: true });
          if (error) { resumo[e.slug] = error.message; return; }
          let enviados = 0, falhasSeguidas = 0;
          for (const item of (fila || []).slice(0, restam)) {
            if (Date.now() - inicio > TEMPO_RODADA) break;                 // o resto vai na próxima rodada
            try {
              const texto = item.tipo === 'aniversario' ? await textoVale(e, item) : item.texto;
              await enviarTexto(inst, item.telefone, texto);
              enviados++; falhasSeguidas = 0;
              await admin.rpc('registrar_envio', { eid: e.id, p_chave: item.chave, p_tipo: item.tipo, p_telefone: item.telefone, p_ok: true, p_modo: 'auto', p_erro: null });
            } catch (err) {
              const msg = (err as Error).message;
              if (msg === 'número sem WhatsApp') {   // não adianta tentar de novo
                await admin.rpc('registrar_envio', { eid: e.id, p_chave: item.chave, p_tipo: item.tipo, p_telefone: item.telefone, p_ok: false, p_modo: 'auto', p_erro: msg });
              } else if (++falhasSeguidas >= 2) { resumo[e.slug] = 'parou: ' + msg; break; }   // provável queda: tenta na próxima rodada
            }
            await espera((PAUSA_MIN + Math.random() * (PAUSA_MAX - PAUSA_MIN)) * 1000);   // intervalo "humano"
          }
          if (!resumo[e.slug]) resumo[e.slug] = `${enviados} enviada(s) · ${(hoje || 0) + enviados}/${LIMITE_DIA} hoje`;
        } catch (err) { console.error(e.slug, err); resumo[e.slug] = 'erro: ' + (err as Error).message; }
      }));
      return resp({ ok: true, resumo });
    }

    // =============================================================
    //  AÇÕES DO PAINEL
    // =============================================================
    // Daqui para baixo, só com login. "e" é o studio de quem chamou.
    const e = await studioDoLogin(req, b.empresa_id);
    if (!e) return resp({ erro: 'Faça login de novo.' }, 401);
    const inst = e.instancia_whatsapp || ('beauty-' + e.slug);

    if (b.acao === 'status') {
      if (!EVO || !KEY) return resp({ estado: 'sem_servidor' });
      return resp({ estado: await estado(inst), instancia: inst, pro: !!e.planos?.recursos?.whatsapp_auto });
    }

    if (!e.planos?.recursos?.whatsapp_auto) return resp({ erro: 'O WhatsApp automático é do plano Pro.' }, 403);
    if (b.acao !== 'desconectar') {   // assinatura vencida não conecta nem envia
      const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
      if (!liberada) return resp({ erro: 'Seu acesso está pausado. Regularize a assinatura para usar o WhatsApp.' }, 403);
    }

    // conectar: se a instância ainda não existe na Evolution, cria e já
    // devolve o QR Code (imagem em base64, que o app mostra na tela). Se já
    // existe, pede um QR novo (ou um código de pareamento).
    if (b.acao === 'conectar') {
      let st = await estado(inst);
      if (st === 'nao_criada') {
        const c = await evo('/instance/create', 'POST', { instanceName: inst, qrcode: true, integration: 'WHATSAPP-BAILEYS' });
        if (!c.ok) return resp({ erro: 'Não consegui criar a conexão na Evolution (' + c.status + ').' }, 500);
        if (!e.instancia_whatsapp) await admin.from('empresas').update({ instancia_whatsapp: inst }).eq('id', e.id);
        if (e.ia_ativo) await ligarWebhookIA(inst).catch(() => null);
        const qr = c.j?.qrcode?.base64;
        if (qr) return resp({ estado: 'connecting', qr });
        st = 'close';
      }
      if (st === 'open') return resp({ estado: 'open' });
      const r = await evo(`/instance/connect/${encodeURIComponent(inst)}`);
      return resp({ estado: 'connecting', qr: r.j?.base64 || null, codigo: r.j?.pairingCode || null });
    }

    if (b.acao === 'ia_webhook') {
      if (!e.instancia_whatsapp) await admin.from('empresas').update({ instancia_whatsapp: inst }).eq('id', e.id);
      const r = await ligarWebhookIA(inst);
      return r.ok ? resp({ ok: true }) : resp({ erro: r.erro || `Evolution ${r.status}` }, 500);
    }

    // desconectar: desloga o WhatsApp na Evolution e desliga o automático.
    // teste: manda uma mensagem para o próprio número do studio.
    if (b.acao === 'desconectar') {
      await evo(`/instance/logout/${encodeURIComponent(inst)}`, 'DELETE');
      await admin.from('empresas').update({ whatsapp_auto: false }).eq('id', e.id);
      return resp({ ok: true });
    }

    if (b.acao === 'teste') {
      if (!e.whatsapp) return resp({ erro: 'Cadastre o WhatsApp do studio em Configurações.' }, 400);
      if (await estado(inst) !== 'open') return resp({ erro: 'O WhatsApp não está conectado.' }, 400);
      await enviarTexto(inst, e.whatsapp, `✅ Teste do DuoTech Beauty: o WhatsApp automático do ${e.nome} está funcionando!`);
      return resp({ ok: true });
    }

    return resp({ erro: 'Ação desconhecida.' }, 400);
  // catch: só mostramos à pessoa mensagens de erro "conhecidas" e seguras;
  // qualquer outra vira "Erro interno" (os detalhes ficam no log do servidor).
  } catch (err) {
    console.error(err);
    const m = (err as Error).message || '';
    return resp({ erro: /^Faltam os segredos|^número sem WhatsApp|^Evolution \d+$/.test(m) ? m : 'Erro interno. Tente de novo.' }, 500);
  }
});
