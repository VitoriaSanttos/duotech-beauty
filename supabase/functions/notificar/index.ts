// =====================================================================
//  DuoTech Beauty — função "notificar"  (Verify JWT: DESLIGADO)
//  Avisos no celular da profissional (Web Push).
//
//  Ações:
//   { acao: 'chave' }                        → devolve a chave pública (o painel usa para ativar)
//   { agendamento_id }                       → avisa novo / remarcado / cancelado pelo link
//                                              (só envia o que o banco marcou em aviso_pendente)
//   { acao: 'teste' }       (com login)      → manda um aviso de teste para os celulares da pessoa
//   { acao: 'verificar' }   (com login)      → confere chaves e celulares cadastrados
//
//  Segredos (Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PUB = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const PRIV = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const SUBJ = Deno.env.get('VAPID_SUBJECT') || 'mailto:contato@duotech.com.br';
const temChaves = !!(PUB && PRIV);
if (temChaves) webpush.setVapidDetails(SUBJ, PUB, PRIV);

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Insc = { id: string; endpoint: string; p256dh: string; auth: string };

async function enviar(lista: Insc[], dados: Record<string, unknown>) {
  let ok = 0; const erros: string[] = [];
  for (const i of lista) {
    try {
      await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
        JSON.stringify(dados), { TTL: 3600, urgency: 'high' });
      ok++;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) await admin.from('push_inscricoes').delete().eq('id', i.id);  // celular desinstalou
      erros.push(st === 403 ? 'chaves VAPID diferentes das usadas ao ativar' : `${st || ''} ${(e as Error).message}`.trim());
    }
  }
  return { ok, total: lista.length, erros };
}

const hora = (iso: string, fuso: string) => new Date(iso).toLocaleString('pt-BR', {
  timeZone: fuso, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).replace('.', '');

async function quemChamou(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data?.user || null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const b = await req.json().catch(() => ({}));

    // ---------- chave pública ----------
    if (b.acao === 'chave') {
      if (!PUB) return resp({ erro: 'Falta o segredo VAPID_PUBLIC_KEY na função notificar.' }, 500);
      return resp({ chave: PUB });
    }

    // ---------- teste / verificar (precisa estar logada) ----------
    if (b.acao === 'teste' || b.acao === 'verificar') {
      const u = await quemChamou(req);
      if (!u) return resp({ erro: 'Faça login de novo.' }, 401);
      const { data: lista } = await admin.from('push_inscricoes').select('id, endpoint, p256dh, auth').eq('perfil_id', u.id);
      if (b.acao === 'verificar') return resp({ chaves: temChaves, publica: PUB, celulares: (lista || []).length });
      if (!temChaves) return resp({ erro: 'Faltam os segredos VAPID na função notificar.' }, 500);
      const r = await enviar(lista || [], { titulo: 'Tudo certo! 🔔', corpo: 'Você vai receber um aviso a cada agendamento novo.', url: '/app/#agenda' });
      return resp(r);
    }

    // ---------- aviso de agendamento pelo link ----------
    if (b.agendamento_id) {
      if (!temChaves) return resp({ ok: false, motivo: 'sem chaves' });
      const { data: a } = await admin.from('agendamentos')
        .select('id, empresa_id, inicio, servico_nome, aviso_pendente, clientes(nome), empresas(fuso)')
        .eq('id', b.agendamento_id).maybeSingle();
      if (!a || !a.aviso_pendente) return resp({ ok: true, enviado: 0 });

      // marca como avisado antes de enviar (não repete)
      const { data: marcado } = await admin.from('agendamentos').update({ aviso_pendente: null })
        .eq('id', a.id).eq('aviso_pendente', a.aviso_pendente).select('id');
      if (!marcado || !marcado.length) return resp({ ok: true, enviado: 0 });

      // deno-lint-ignore no-explicit-any
      const fuso = (a as any).empresas?.fuso || 'America/Sao_Paulo';
      // deno-lint-ignore no-explicit-any
      const nome = ((a as any).clientes?.nome || 'Cliente').split(' ')[0];
      const titulo = { novo: 'Novo agendamento ✨', remarcado: 'Horário remarcado 🔁', cancelado: 'Horário cancelado ❌', sinal: 'Sinal pago no Pix 💰 confira' }[a.aviso_pendente as string] || 'Agenda';
      const { data: lista } = await admin.from('push_inscricoes').select('id, endpoint, p256dh, auth').eq('empresa_id', a.empresa_id);
      let corpo = `${nome} · ${a.servico_nome} · ${hora(a.inicio, fuso)}`, url = '/app/#agenda';
      // cancelou e tem gente na lista de espera desse dia? avisa junto (1.13)
      if (a.aviso_pendente === 'cancelado') {
        const dia = new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(a.inicio));
        const { count } = await admin.from('lista_espera').select('id', { count: 'exact', head: true })
          .eq('empresa_id', a.empresa_id).eq('data_desejada', dia).in('status', ['aguardando', 'avisada']);
        if (count) { corpo += ` · ${count} na lista de espera 💖`; url = '/app/#agenda?espera=' + dia; }
      }
      const r = await enviar(lista || [], { titulo, corpo, url });
      return resp({ ok: true, enviado: r.ok });
    }

    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error(e);
    return resp({ erro: 'Erro interno. Tente de novo.' }, 500);
  }
});
