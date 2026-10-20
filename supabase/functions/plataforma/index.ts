// =====================================================================
//  DuoTech Beauty — função "plataforma"  (Verify JWT: LIGADO)
//  Só a dona da plataforma (tipo super) consegue usar.
//  Ações: criar_studio · trocar_senha · excluir_studio
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Esta é uma "Edge Function": um programa pequeno que roda no SERVIDOR do
// Supabase (e não no navegador). É a "sala da gerência" da DuoTech: faz as
// coisas que só a dona da plataforma (Vitória, tipo "super") pode fazer.
//
// QUEM CHAMA: o painel super (super/super.js), quando a Vitória clica em
// "Criar studio", "Trocar senha" ou "Excluir studio".
// Exemplo real: Vitória preenche "Studio Bella", link "studio-bella",
// e-mail ana@email.com e senha → o painel manda
//   { acao: 'criar_studio', nome: 'Studio Bella', slug: 'studio-bella', ... }
// → esta função cria o login da Ana, o studio, o perfil e serviços de
// exemplo, e devolve { ok: true, empresa: {...} }.
//
// POR QUE PRECISA SER NO SERVIDOR: criar login de OUTRA pessoa, trocar a
// senha de alguém e apagar um studio inteiro exigem a SERVICE ROLE KEY (a
// chave mestra do banco). Essa chave nunca pode ir para o navegador: lá
// qualquer um consegue ver o código da página, e com ela daria para apagar
// todos os studios. Também nunca deve ser colada num chat ou print.
//
// SEGREDOS (Edge Functions > Secrets):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (o Supabase preenche sozinho)
//   EVOLUTION_URL, EVOLUTION_APIKEY  servidor de WhatsApp (Evolution API),
//                                    usado para desligar o WhatsApp do studio
//                                    quando ele é excluído.
// "Verify JWT: LIGADO" = só entra quem manda um crachá de login válido.
// E, além disso, o código confere se esse login é do tipo "super".
// ---------------------------------------------------------------------

// Biblioteca do Supabase (para falar com o banco e com os logins).
import { createClient } from 'npm:@supabase/supabase-js@2';

// CORS: cabeçalhos que dizem ao navegador "pode chamar esta função de outro
// endereço". O navegador primeiro manda um pedido OPTIONS ("posso?") e só
// depois o POST de verdade; por isso o OPTIONS é respondido com "ok".
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// "resp" (acima) devolve um JSON com o status: 200 ok, 400 dado errado,
// 401 sem login, 403 sem permissão, 404 não achou, 500 erro interno.
//
// Configurações lidas dos Secrets e algumas ajudinhas:
//   COR       confere se uma cor está no formato #RRGGBB (ex.: #B76E79).
//   aleatorio gera letras sorteadas de forma segura (crypto). Ex.: 'k7m2xq9a'.
//             Tiramos letras que confundem (l, o, 0, 1).
const EVO = (Deno.env.get('EVOLUTION_URL') || '').replace(/\/+$/, '');
const EVO_KEY = Deno.env.get('EVOLUTION_APIKEY') || '';
const COR = /^#[0-9a-fA-F]{6}$/;
const aleatorio = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(v => 'abcdefghijkmnpqrstuvwxyz23456789'[v % 32]).join('');

// Palavras que não podem virar endereço de studio, porque já são páginas
// do próprio sistema. Ex.: um studio "super" ficaria em cima do painel super.
const RESERVADOS = ['entrar', 'super', 'app', 'api', 'css', 'js', 'icons', 'admin', 'login', 'studio',
  'sw', 'manifest', 'duotech', 'suporte', 'assinatura', 'planos', 'www', 'cliente', 'agendar'];

// Deno.serve: liga o "atendente". Cada chamada chega como um Request (req)
// e precisamos devolver um Response. Tudo que vem depois roda por pedido.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  if (req.method !== 'POST') return resp({ erro: 'Use POST' }, 405);

  // Cliente "admin" com a SERVICE ROLE (chave mestra). Ao contrário da
  // "anon key" que o app usa (e que obedece às regras de segurança do banco),
  // esta passa por cima de tudo. Por isso só existe aqui no servidor.
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // try/catch: se algo inesperado der errado em qualquer ponto, o código
  // pula para o "catch" no fim e responde "Erro interno" sem travar.
  try {
    // ---------- quem está chamando? ----------
    // O painel manda "Authorization: Bearer <token>". O token é o crachá
    // de login. Perguntamos ao Supabase de quem é (getUser) e conferimos na
    // tabela "perfis" se é a super e se está ativa. Se não for: 403.
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u, error: eu } = await admin.auth.getUser(token);
    if (eu || !u?.user) return resp({ erro: 'Faça login de novo.' }, 401);
    const { data: eu2 } = await admin.from('perfis').select('tipo, ativo').eq('id', u.user.id).maybeSingle();
    if (!eu2 || eu2.tipo !== 'super' || !eu2.ativo) return resp({ erro: 'Apenas a DuoTech pode fazer isso.' }, 403);

    const b = await req.json();

    // =================================================================
    // AÇÃO criar_studio
    // Primeiro limpamos e conferimos cada dado (trim tira espaços, toLowerCase
    // deixa minúsculo). dias_teste fica entre 0 e 90 (padrão 7).
    // As linhas com /.../.test(...) são "expressões regulares": moldes que
    // dizem se um texto tem o formato certo. Ex.: o slug "studio-bella" passa;
    // "Studio Bella!" não passa.
    if (b.acao === 'criar_studio') {
      const nome = String(b.nome || '').trim();
      const slug = String(b.slug || '').trim().toLowerCase();
      const email = String(b.email || '').trim().toLowerCase();
      const senha = String(b.senha || '');
      const dias = Math.max(0, Math.min(90, Number(b.dias_teste ?? 7)));

      if (!nome) return resp({ erro: 'Informe o nome do studio.' }, 400);
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 3)
        return resp({ erro: 'Endereço do link inválido (use letras, números e hífen, mínimo 3).' }, 400);
      if (RESERVADOS.includes(slug)) return resp({ erro: 'Esse endereço é reservado do sistema. Escolha outro.' }, 400);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resp({ erro: 'E-mail inválido.' }, 400);
      if (senha.length < 8 || senha.length > 72) return resp({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
      if (nome.length > 80) return resp({ erro: 'Nome muito longo.' }, 400);
      if (b.cor_principal && !COR.test(b.cor_principal)) return resp({ erro: 'Cor inválida.' }, 400);
      if (b.cor_destaque && !COR.test(b.cor_destaque)) return resp({ erro: 'Cor inválida.' }, 400);

      const { data: existe } = await admin.from('empresas').select('id').eq('slug', slug).maybeSingle();
      if (existe) return resp({ erro: 'Esse endereço de link já está em uso.' }, 400);

      // A criação acontece em 4 passos. Se um passo falhar, desfazemos os
      // anteriores (apagamos o login/studio criado) para não sobrar "lixo"
      // pela metade no banco.
      // 1) login da dona
      //    email_confirm: true = já nasce confirmado (não precisa clicar em
      //    link no e-mail). Se o Supabase recusar, traduzimos a mensagem.
      const { data: novo, error: e1 } = await admin.auth.admin.createUser({
        email, password: senha, email_confirm: true, user_metadata: { nome: b.profissional || nome },
      });
      if (e1) {
        const msg = /already|registered|exists/i.test(e1.message) ? 'Já existe um login com esse e-mail.' : /password|weak|pwned/i.test(e1.message) ? 'Senha fraca ou já vazada na internet. Gere outra.' : 'Não consegui criar o login.';
        if (!/already|registered|exists/i.test(e1.message)) console.error('createUser', e1);
        return resp({ erro: msg }, 400);
      }

      // 2) studio
      //    Calcula o último dia do teste grátis no horário de Brasília
      //    (UTC menos 3 horas). Ex.: criado em 10/10 com 7 dias → teste_ate 17/10.
      const teste = new Date(Date.now() - 3 * 3600e3);          // horário de Brasília
      teste.setUTCDate(teste.getUTCDate() + dias);
      const { data: emp, error: e2 } = await admin.from('empresas').insert({
        nome, slug,
        profissional: b.profissional ? String(b.profissional).slice(0, 80) : null,
        plano_id: b.plano_id === 'pro' ? 'pro' : 'basico',
        situacao: 'teste',
        teste_ate: teste.toISOString().slice(0, 10),
        whatsapp: b.whatsapp || null,
        email,
        cidade: b.cidade || null,
        instagram: b.instagram || null,
        cor_principal: b.cor_principal || '#B76E79',
        cor_destaque: b.cor_destaque || '#C9A45C',
        instancia_whatsapp: `beauty-${slug}-${aleatorio(8)}`,   // nome único e difícil de adivinhar na Evolution
        obs_duotech: b.obs_duotech || null,
      }).select().single();
      if (e2) { console.error('empresa', e2); await admin.auth.admin.deleteUser(novo.user.id); return resp({ erro: 'Não consegui criar o studio. Confira os dados (WhatsApp, Instagram, cores).' }, 400); }

      // 3) perfil
      //    Liga o login ao studio: este usuário é "admin" (dona) desta empresa.
      const { error: e3 } = await admin.from('perfis').insert({
        id: novo.user.id, empresa_id: emp.id, tipo: 'admin', nome: b.profissional || nome, email,
      });
      if (e3) {
        await admin.from('empresas').delete().eq('id', emp.id);
        await admin.auth.admin.deleteUser(novo.user.id);
        console.error('perfil', e3);
        return resp({ erro: 'Não consegui criar o perfil do studio.' }, 400);
      }

      // 4) serviços de exemplo (a dona edita depois)
      if (b.servicos_exemplo !== false) {
        // Uma lista de serviços prontos por área. Cada item é:
        //   [nome, categoria, duração em minutos, preço, dias para retorno]
        // Ex.: ['Manicure', 'unhas', 45, 35, 10] = 45 min, R$ 35, voltar em 10 dias.
        // A Vitória marca as áreas (b.areas) e só essas entram no studio.
        const exemplos: Record<string, Array<[string, string, number, number, number | null]>> = {
          sobrancelha: [['Design de sobrancelha', 'sobrancelha', 40, 50, 25], ['Design com henna', 'sobrancelha', 50, 65, 25],
                        ['Brow lamination', 'sobrancelha', 60, 150, 45]],
          unhas:       [['Manicure', 'unhas', 45, 35, 10], ['Pedicure', 'unhas', 50, 40, 15],
                        ['Alongamento em gel', 'unhas', 150, 180, 21], ['Manutenção do alongamento', 'unhas', 120, 120, 21]],
          laser:       [['Depilação a laser — axilas', 'laser', 20, 90, 30], ['Depilação a laser — virilha', 'laser', 30, 150, 30],
                        ['Depilação a laser — pernas', 'laser', 60, 280, 30]],
          cilios:      [['Extensão de cílios fio a fio', 'cilios', 120, 150, 20], ['Manutenção de cílios', 'cilios', 80, 100, 20],
                        ['Lash lifting', 'cilios', 60, 120, 45]],
        };
        type Ex = [string, string, number, number, number | null];
        const linhas = (Array.isArray(b.areas) ? b.areas : []).flatMap((a: string): Ex[] => exemplos[a] || [])
          .map(([n, c, d, p, r]: Ex, i: number) => ({ empresa_id: emp.id, nome: n, categoria: c, duracao_min: d, preco: p, dias_retorno: r, ordem: i }));
        if (linhas.length) await admin.from('servicos').insert(linhas);
      }

      return resp({ ok: true, empresa: emp });
    }

    // =================================================================
    // AÇÃO trocar_senha
    // Quando a dona de um studio esquece a senha, a Vitória define uma nova.
    // Achamos o login "admin" mais antigo do studio e trocamos a senha dele.
    // Devolvemos o e-mail para a Vitória saber qual login informar à cliente.
    if (b.acao === 'trocar_senha') {
      const senha = String(b.senha || '');
      if (senha.length < 8 || senha.length > 72) return resp({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
      const { data: p } = await admin.from('perfis').select('id, email').eq('empresa_id', b.empresa_id)
        .eq('tipo', 'admin').order('criado_em').limit(1).maybeSingle();
      if (!p) return resp({ erro: 'Login deste studio não encontrado.' }, 404);
      const { error } = await admin.auth.admin.updateUserById(p.id, { password: senha });
      if (error) { console.error('senha', error); return resp({ erro: /weak|pwned|password/i.test(error.message) ? 'Senha fraca ou já vazada na internet. Gere outra.' : 'Não consegui trocar a senha.' }, 400); }
      return resp({ ok: true, email: p.email });
    }

    // =================================================================
    // AÇÃO excluir_studio (não tem volta!)
    // Para evitar acidente, a Vitória precisa digitar o endereço do link do
    // studio (ex.: "studio-bella") como confirmação. Depois: desliga o
    // WhatsApp na Evolution, apaga o studio (o banco apaga junto os dados
    // ligados a ele) e por último apaga os logins das pessoas do studio.
    if (b.acao === 'excluir_studio') {
      const { data: emp } = await admin.from('empresas').select('id, slug, instancia_whatsapp').eq('id', b.empresa_id).maybeSingle();
      if (!emp) return resp({ erro: 'Studio não encontrado.' }, 404);
      if (String(b.confirmar || '').trim().toLowerCase() !== emp.slug)
        return resp({ erro: 'Digite o endereço do link exatamente para confirmar.' }, 400);
      const { data: ps } = await admin.from('perfis').select('id').eq('empresa_id', emp.id).neq('tipo', 'super');
      // desliga e apaga o WhatsApp do studio na Evolution (se existir)
      if (EVO && EVO_KEY && emp.instancia_whatsapp) {
        // fetch = chamada pela internet a outra API (a Evolution). O
        // ".catch(() => null)" ignora falhas: se a Evolution estiver fora do
        // ar, a exclusão do studio continua mesmo assim.
        const inst = encodeURIComponent(emp.instancia_whatsapp);
        await fetch(`${EVO}/instance/logout/${inst}`, { method: 'DELETE', headers: { apikey: EVO_KEY } }).catch(() => null);
        await fetch(`${EVO}/instance/delete/${inst}`, { method: 'DELETE', headers: { apikey: EVO_KEY } }).catch(() => null);
      }
      const { error } = await admin.from('empresas').delete().eq('id', emp.id);
      if (error) { console.error('excluir', error); return resp({ erro: 'Não consegui excluir o studio.' }, 400); }
      for (const p of ps || []) await admin.auth.admin.deleteUser(p.id);
      return resp({ ok: true });
    }

    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error(e);
    return resp({ erro: 'Erro interno. Tente de novo.' }, 500);
  }
});
