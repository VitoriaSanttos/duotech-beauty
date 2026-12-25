// =====================================================================
//  DuoTech Beauty — função "cadastro"  (Verify JWT: DESLIGADO)
//  Página /comecar: a profissional cria o próprio studio, em teste de 7 dias.
// =====================================================================
//
// PARA QUE SERVE ESTE ARQUIVO
// Antes, a Vitória criava cada studio à mão no /super. Agora a própria
// profissional preenche a página /comecar e esta função faz o mesmo que o
// botão "Criar studio" do /super: cria o login, o studio (teste de 7 dias),
// o perfil de dona e os serviços de exemplo da área dela. Também registra
// em "Interessadas" (leads) com a origem (anúncio, parceira, indicação).
//
// POR QUE "Verify JWT: DESLIGADO": quem chama ainda não tem login.
// Por isso a função se protege sozinha:
//   - campo escondido (robôs preenchem, pessoas não);
//   - no máximo 3 cadastros por internet por dia e 40 por hora no total;
//   - confere todos os dados e nunca devolve nada além do necessário.
//
// SEGREDOS: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (o Supabase preenche).
// ---------------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const DIAS_TESTE = 7;
const PLANO_TESTE = 'pro';
const aleatorio = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(v => 'abcdefghijkmnpqrstuvwxyz23456789'[v % 32]).join('');
const RESERVADOS = ['entrar', 'super', 'app', 'api', 'css', 'js', 'icons', 'img', 'admin', 'login', 'studio', 'sw', 'manifest',
  'duotech', 'suporte', 'assinatura', 'planos', 'www', 'cliente', 'agendar', 'comecar', 'parceria', 'cabeleireiras', 'cabeleireiro',
  'cabelo', 'lash', 'cilios', 'sobrancelha', 'unhas', 'nail', 'estetica', 'privacidade', 'termos', 'demo'];
const AREAS = ['cabelo', 'sobrancelha', 'cilios', 'unhas', 'estetica', 'laser', 'maquiagem', 'outros'];
type Ex = [string, string, number, number, number | null];
const EXEMPLOS: Record<string, Ex[]> = {
  sobrancelha: [['Design de sobrancelha', 'sobrancelha', 40, 50, 25], ['Design com henna', 'sobrancelha', 50, 65, 25], ['Brow lamination', 'sobrancelha', 60, 150, 45]],
  unhas: [['Manicure', 'unhas', 45, 35, 10], ['Pedicure', 'unhas', 50, 40, 15], ['Alongamento em gel', 'unhas', 150, 180, 21], ['Manutenção do alongamento', 'unhas', 120, 120, 21]],
  laser: [['Depilação a laser — axilas', 'laser', 20, 90, 30], ['Depilação a laser — virilha', 'laser', 30, 150, 30], ['Depilação a laser — pernas', 'laser', 60, 280, 30]],
  cilios: [['Extensão de cílios fio a fio', 'cilios', 120, 150, 20], ['Manutenção de cílios', 'cilios', 80, 100, 20], ['Lash lifting', 'cilios', 60, 120, 45]],
  cabelo: [['Corte feminino', 'cabelo', 60, 80, 45], ['Escova', 'cabelo', 45, 60, 7], ['Coloração', 'cabelo', 120, 180, 35], ['Hidratação', 'cabelo', 45, 70, 15]],
  estetica: [['Limpeza de pele', 'estetica', 90, 150, 30], ['Drenagem linfática', 'estetica', 60, 120, 7]],
  maquiagem: [['Maquiagem social', 'maquiagem', 60, 150, null], ['Maquiagem para noiva', 'maquiagem', 120, 450, null]],
};

// "Studio Bella Ana" -> "studio-bella-ana"
const slugDe = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
async function hash(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('duotech-beauty:' + t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  if (req.method !== 'POST') return resp({ erro: 'Use POST' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const b = await req.json().catch(() => ({}));
    // robô: o campo escondido "site" vem preenchido. Responde como se desse certo, sem criar nada.
    if (b.site) return resp({ ok: true, robo: true });

    const profissional = String(b.profissional || '').trim().replace(/\s+/g, ' ');
    const nome = String(b.studio || '').trim().replace(/\s+/g, ' ');
    const email = String(b.email || '').trim().toLowerCase();
    const senha = String(b.senha || '');
    const whatsapp = String(b.whatsapp || '').replace(/\D/g, '');
    const cidade = String(b.cidade || '').trim().slice(0, 80) || null;
    const areas = (Array.isArray(b.areas) ? b.areas : []).map(String).filter((a: string) => AREAS.includes(a)).slice(0, 8);
    const origem = String(b.origem || '').replace(/[^\w:.\-]/g, '').slice(0, 60) || null;

    if (profissional.split(' ').length < 2 || profissional.length > 80) return resp({ erro: 'Escreva seu nome e sobrenome.' }, 400);
    if (nome.length < 3 || nome.length > 60) return resp({ erro: 'Escreva o nome do seu studio (de 3 a 60 letras).' }, 400);
    if (whatsapp.length < 10 || whatsapp.length > 11) return resp({ erro: 'Informe seu WhatsApp com DDD.' }, 400);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 120) return resp({ erro: 'Confira o seu e-mail.' }, 400);
    if (senha.length < 8 || senha.length > 72) return resp({ erro: 'A senha precisa ter pelo menos 8 caracteres.' }, 400);
    if (!areas.length) return resp({ erro: 'Escolha pelo menos uma área em que você atende.' }, 400);
    if (b.aceite !== true) return resp({ erro: 'Para continuar, aceite os termos de uso e a política de privacidade.' }, 400);

    // limite: 3 por internet por dia, 40 por hora no total
    const ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip';
    const ipHash = await hash(ip);
    const dia = new Date(Date.now() - 864e5).toISOString(), hora = new Date(Date.now() - 36e5).toISOString();
    const [{ count: nIp }, { count: nHora }] = await Promise.all([
      admin.from('cadastro_tentativas').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).eq('ok', true).gte('criado', dia),
      admin.from('cadastro_tentativas').select('id', { count: 'exact', head: true }).eq('ok', true).gte('criado', hora),
    ]);
    if ((nIp || 0) >= 3) return resp({ erro: 'Já foram criados vários studios desta internet hoje. Fale com a gente no WhatsApp que liberamos para você.' }, 429);
    if ((nHora || 0) >= 40) return resp({ erro: 'Muitos cadastros agora. Tente de novo em alguns minutos.' }, 429);

    // endereço do link: nome do studio; se já existe, tenta -2, -3... e por fim algo sorteado
    let base = slugDe(nome); if (base.length < 3) base = 'studio-' + base;
    if (RESERVADOS.includes(base)) base = base + '-studio';
    let slug = '';
    for (const s of [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => `${base}-${n}`), `${base}-${aleatorio(4)}`]) {
      const { data: existe } = await admin.from('empresas').select('id').eq('slug', s).maybeSingle();
      if (!existe) { slug = s; break; }
    }
    if (!slug) return resp({ erro: 'Não consegui criar o endereço do link. Tente outro nome para o studio.' }, 400);

    // 1) login
    const { data: novo, error: e1 } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true, user_metadata: { nome: profissional, origem: 'cadastro-automatico' },
    });
    if (e1) {
      if (/already|registered|exists/i.test(e1.message)) return resp({ erro: 'Já existe uma conta com esse e-mail. Toque em "Já tenho conta" para entrar.', existe: true }, 400);
      if (/password|weak|pwned/i.test(e1.message)) return resp({ erro: 'Essa senha é fácil demais ou já vazou na internet. Escolha outra.' }, 400);
      console.error('createUser', e1); return resp({ erro: 'Não consegui criar sua conta agora. Tente de novo.' }, 500);
    }
    // 2) studio em teste
    const teste = new Date(Date.now() - 3 * 3600e3); teste.setUTCDate(teste.getUTCDate() + DIAS_TESTE);
    const { data: emp, error: e2 } = await admin.from('empresas').insert({
      nome, slug, profissional, plano_id: PLANO_TESTE, situacao: 'teste', teste_ate: teste.toISOString().slice(0, 10),
      whatsapp, email, cidade, areas, cor_principal: '#B76E79', cor_destaque: '#C9A45C',
      instancia_whatsapp: `beauty-${slug}-${aleatorio(8)}`, obs_duotech: 'Cadastro automático' + (origem ? ' · ' + origem : ''),
    }).select('id, nome, slug, teste_ate').single();
    if (e2) { console.error('empresa', e2); await admin.auth.admin.deleteUser(novo.user.id); return resp({ erro: 'Não consegui criar o studio. Confira os dados e tente de novo.' }, 400); }
    // 3) perfil de dona
    const { error: e3 } = await admin.from('perfis').insert({ id: novo.user.id, empresa_id: emp.id, tipo: 'admin', nome: profissional, email });
    if (e3) {
      console.error('perfil', e3);
      await admin.from('empresas').delete().eq('id', emp.id); await admin.auth.admin.deleteUser(novo.user.id);
      return resp({ erro: 'Não consegui criar o studio. Tente de novo.' }, 500);
    }
    // 4) serviços de exemplo (ela edita depois)
    const linhas = areas.flatMap((a: string) => EXEMPLOS[a] || [])
      .map(([n, c, d, p, r]: Ex, i: number) => ({ empresa_id: emp.id, nome: n, categoria: c, duracao_min: d, preco: p, dias_retorno: r, ordem: i }));
    if (linhas.length) { const { error: e4 } = await admin.from('servicos').insert(linhas); if (e4) console.error('servicos', e4); }
    // 5) aparece em Interessadas (já em teste) e conta no limite
    const { error: e5 } = await admin.from('leads').insert({ nome: profissional, whatsapp, cidade, area: areas.join(', '), origem: origem || 'cadastro-automatico', status: 'teste', empresa_id: emp.id, mensagem: 'Criou o studio sozinha pela página /comecar.' });
    if (e5) console.error('lead', e5);
    await admin.from('cadastro_tentativas').insert({ ip_hash: ipHash, email, ok: true });

    return resp({ ok: true, studio: { nome: emp.nome, slug: emp.slug, teste_ate: emp.teste_ate } });
  } catch (e) {
    console.error('cadastro', e);
    return resp({ erro: 'Algo deu errado. Tente de novo em instantes.' }, 500);
  }
});
