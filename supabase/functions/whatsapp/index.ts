// =====================================================================
//  DuoTech Beauty — função "whatsapp"  (Verify JWT: DESLIGADO)
//  WhatsApp automático do plano Pro, pela Evolution API (v2) no duotech-server.
//
//  Painel (com login da profissional ou da DuoTech):
//    { acao: 'status' }       → conectado? (open / close / nao_criada)
//    { acao: 'conectar' }     → cria a instância (se precisar) e devolve o QR Code
//    { acao: 'desconectar' }  → desliga o WhatsApp do sistema
//    { acao: 'teste' }        → manda uma mensagem de teste para o WhatsApp do studio
//  Agendador (pg_cron, a cada 15 min), header x-cron-token:
//    { acao: 'rodar' }        → envia a fila de cada studio Pro com o automático ligado
//
//  Segredos: EVOLUTION_URL (sem barra no final), EVOLUTION_APIKEY, CRON_TOKEN
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const EVO = (Deno.env.get('EVOLUTION_URL') || '').replace(/\/+$/, '');
const KEY = Deno.env.get('EVOLUTION_APIKEY') || '';
const CRON = Deno.env.get('CRON_TOKEN') || '';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const MAX_POR_STUDIO = 15;           // por rodada (a cada 15 min)
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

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

async function estado(inst: string) {
  const r = await evo(`/instance/connectionState/${encodeURIComponent(inst)}`);
  if (r.status === 404) return 'nao_criada';
  return r.j?.instance?.state || r.j?.state || 'close';
}

const numero = (tel: string) => { let n = String(tel || '').replace(/\D/g, ''); if (n.length <= 11) n = '55' + n; return n; };

async function enviarTexto(inst: string, tel: string, texto: string) {
  const r = await evo(`/message/sendText/${encodeURIComponent(inst)}`, 'POST', { number: numero(tel), text: texto });
  if (!r.ok) throw new Error(r.j?.response?.message?.[0]?.exists === false ? 'número sem WhatsApp' : `Evolution ${r.status}`);
}

// monta o texto do vale de aniversário (cria o vale de verdade)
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const b = await req.json().catch(() => ({}));

    // =============================================================
    //  AGENDADOR: envia a fila de todos os studios com automático ligado
    // =============================================================
    if (b.acao === 'rodar') {
      if (!CRON || req.headers.get('x-cron-token') !== CRON) return resp({ erro: 'token inválido' }, 401);
      const { data: lista } = await admin.from('empresas').select('*, planos(recursos)').eq('whatsapp_auto', true);
      const resumo: Record<string, unknown> = {};
      for (const e of lista || []) {
        if (!e.planos?.recursos?.whatsapp_auto) continue;
        const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
        if (!liberada) continue;
        const hora = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: e.fuso || 'America/Sao_Paulo' }));
        if (hora < 8 || hora >= 20) { resumo[e.slug] = 'fora do horário (8h às 20h)'; continue; }
        const inst = e.instancia_whatsapp || e.slug;
        if (await estado(inst).catch(() => 'erro') !== 'open') { resumo[e.slug] = 'WhatsApp desconectado'; continue; }

        const { data: fila, error } = await admin.rpc('mensagens_pendentes', { eid: e.id, p_auto: true });
        if (error) { resumo[e.slug] = error.message; continue; }
        let enviados = 0;
        for (const item of (fila || []).slice(0, MAX_POR_STUDIO)) {
          let ok = true, erro: string | null = null;
          try {
            const texto = item.tipo === 'aniversario' ? await textoVale(e, item) : item.texto;
            await enviarTexto(inst, item.telefone, texto);
            enviados++;
          } catch (err) { ok = false; erro = (err as Error).message; }
          await admin.rpc('registrar_envio', { eid: e.id, p_chave: item.chave, p_tipo: item.tipo, p_telefone: item.telefone,
            p_ok: ok, p_modo: 'auto', p_erro: erro });
          await espera(4000 + Math.random() * 4000);    // intervalo humano entre mensagens
        }
        resumo[e.slug] = `${enviados} enviada(s)`;
      }
      return resp({ ok: true, resumo });
    }

    // =============================================================
    //  AÇÕES DO PAINEL
    // =============================================================
    const e = await studioDoLogin(req, b.empresa_id);
    if (!e) return resp({ erro: 'Faça login de novo.' }, 401);
    const inst = e.instancia_whatsapp || e.slug;

    if (b.acao === 'status') {
      if (!EVO || !KEY) return resp({ estado: 'sem_servidor' });
      return resp({ estado: await estado(inst), instancia: inst, pro: !!e.planos?.recursos?.whatsapp_auto });
    }

    if (!e.planos?.recursos?.whatsapp_auto) return resp({ erro: 'O WhatsApp automático é do plano Pro.' }, 403);

    if (b.acao === 'conectar') {
      let st = await estado(inst);
      if (st === 'nao_criada') {
        const c = await evo('/instance/create', 'POST', { instanceName: inst, qrcode: true, integration: 'WHATSAPP-BAILEYS' });
        if (!c.ok) return resp({ erro: 'Não consegui criar a conexão na Evolution (' + c.status + ').' }, 500);
        if (!e.instancia_whatsapp) await admin.from('empresas').update({ instancia_whatsapp: inst }).eq('id', e.id);
        const qr = c.j?.qrcode?.base64;
        if (qr) return resp({ estado: 'connecting', qr });
        st = 'close';
      }
      if (st === 'open') return resp({ estado: 'open' });
      const r = await evo(`/instance/connect/${encodeURIComponent(inst)}`);
      return resp({ estado: 'connecting', qr: r.j?.base64 || null, codigo: r.j?.pairingCode || null });
    }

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
  } catch (err) {
    return resp({ erro: (err as Error).message || String(err) }, 500);
  }
});
