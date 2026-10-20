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
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Edge Function = programa que roda no SERVIDOR do Supabase. Esta é o
// "carteiro" das notificações que aparecem na tela do celular da
// profissional (aquele balãozinho, mesmo com o app fechado). Isso se chama
// Web Push.
//
// QUEM CHAMA:
//   - O app (painel do studio), para pegar a chave pública e ativar os
//     avisos no celular, e para mandar um aviso de teste.
//   - A página de agendamento online, logo depois que uma cliente marca,
//     remarca ou cancela pelo link: manda { agendamento_id }.
// Exemplo real: a cliente Júlia marca "Design de sobrancelha" sexta 14h →
// o celular da Ana vibra: "Novo agendamento ✨ — Júlia · Design de
// sobrancelha · sex 14:00".
//
// "Verify JWT: DESLIGADO": precisa ser assim porque a cliente que agenda
// pelo link NÃO tem login. Para não virar bagunça, a função só envia o que
// o próprio banco marcou como pendente (aviso_pendente). Ou seja: ninguém
// de fora consegue inventar um aviso; no máximo "lembra" a função de mandar
// um aviso que o banco já pediu. Ações "teste" e "verificar" conferem o
// login manualmente.
//
// SEGREDOS: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (acima), além
// de SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. VAPID é um par de chaves que
// prova aos servidores do Google/Apple que os avisos vêm mesmo da DuoTech.
// A pública pode ir ao celular (por isso a ação 'chave' a entrega); a
// PRIVADA nunca: quem a tiver pode mandar avisos falsos em nosso nome.
// A service role (chave mestra do banco) também fica só aqui: no navegador
// ou num chat ela seria vista e daria acesso a todos os studios.
// ---------------------------------------------------------------------

// Bibliotecas: a do Supabase (banco) e a "web-push" (sabe empacotar e
// assinar as notificações com as chaves VAPID).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

// CORS: libera o navegador para chamar esta função a partir do app. O
// navegador manda antes um OPTIONS ("posso?"), respondido com "ok" abaixo.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Lemos as chaves VAPID dos Secrets. "temChaves" vira true só se as duas
// existirem; aí entregamos as chaves para a biblioteca web-push usar.
const PUB = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const PRIV = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const SUBJ = Deno.env.get('VAPID_SUBJECT') || 'mailto:contato@duotech.com.br';
const temChaves = !!(PUB && PRIV);
if (temChaves) webpush.setVapidDetails(SUBJ, PUB, PRIV);

// Cliente do banco com a SERVICE ROLE (chave de serviço, que ignora as regras
// de segurança). A "anon key" do app não conseguiria, por exemplo, ler os
// celulares cadastrados de um studio a pedido de uma cliente sem login.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// "type" descreve o formato de um dado (só existe no TypeScript, para
// ajudar a não errar). Uma "inscrição" é um celular que aceitou receber
// avisos: endpoint (o endereço do celular no Google/Apple) + 2 chaves dele.
type Insc = { id: string; endpoint: string; p256dh: string; auth: string };

// enviar(): manda o mesmo aviso para cada celular da lista.
// Ex.: enviar([celularDaAna, tabletDaAna], { titulo: 'Oi', corpo: '...', url })
// → { ok: 2, total: 2, erros: [] }.
// TTL 3600 = se o celular estiver desligado, o aviso espera até 1 hora.
// Se o Google/Apple responder 404 ou 410, o celular não existe mais (app
// desinstalado) e apagamos a inscrição para não tentar de novo.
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

// hora(): escreve a data no jeito brasileiro e no fuso do studio.
// Ex.: hora('2026-10-16T17:00:00Z', 'America/Sao_Paulo') → 'sex, 16/10, 14:00'.
const hora = (iso: string, fuso: string) => new Date(iso).toLocaleString('pt-BR', {
  timeZone: fuso, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).replace('.', '');

// quemChamou(): lê o cabeçalho "Authorization: Bearer <token>" (o crachá de
// login que o app manda) e pergunta ao Supabase de quem é. Sem token ou
// token vencido → null (ninguém logado).
async function quemChamou(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data?.user || null;
}

// Deno.serve: o "atendente" que recebe cada pedido (Request) e devolve uma
// resposta (Response). O try/catch protege: qualquer erro inesperado cai no
// catch do fim e vira "Erro interno" em vez de derrubar a função.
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

      // IDEMPOTÊNCIA (não mandar o mesmo aviso duas vezes): a página pode
      // chamar esta função de novo (cliente clicou duas vezes, internet
      // repetiu). Por isso apagamos a marca "aviso_pendente" ANTES de enviar,
      // e só se ela ainda for a mesma. Se duas chamadas chegarem juntas,
      // apenas uma consegue apagar; a outra recebe lista vazia e para aqui.
      // marca como avisado antes de enviar (não repete)
      const { data: marcado } = await admin.from('agendamentos').update({ aviso_pendente: null })
        .eq('id', a.id).eq('aviso_pendente', a.aviso_pendente).select('id');
      if (!marcado || !marcado.length) return resp({ ok: true, enviado: 0 });

      // deno-lint-ignore no-explicit-any
      const fuso = (a as any).empresas?.fuso || 'America/Sao_Paulo';
      // deno-lint-ignore no-explicit-any
      const nome = ((a as any).clientes?.nome || 'Cliente').split(' ')[0];
      // Monta o texto do aviso: o título depende do tipo (novo, remarcado,
      // cancelado, sinal) e o corpo fica "Júlia · Manicure · sex, 16/10, 14:00".
      // Depois buscamos todos os celulares cadastrados do studio.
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
