// =====================================================================
//  DuoTech Beauty — função "equipe"  (Verify JWT: LIGADO)            (1.60)
//  A dona do studio (plano com equipe) cria o LOGIN de cada profissional.
//
//  Ações (com o login da dona, ou da DuoTech pelo /super com empresa_id):
//   { acao: 'listar' }                                         → { acessos: [{ profissional_id, email, ativo }] }
//   { acao: 'criar_acesso', profissional_id, email, senha }   → cria o login dela
//   { acao: 'trocar_senha', profissional_id, senha }          → nova senha
//   { acao: 'remover_acesso', profissional_id }               → apaga o login (a agenda dela continua)
//
//  O login da profissional é um perfil "admin" com perfis.profissional_id
//  preenchido. As regras do banco (sql/atualizacao-1.60.sql) fazem esse
//  login ver só a agenda, as clientes e o caixa dela.
//
//  POR QUE uma função no servidor? Criar login (auth.users) precisa da chave
//  service_role, que nunca pode ir para o navegador.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const b = await req.json().catch(() => ({}));
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resp({ erro: 'Faça login de novo.' }, 401);

    // Quem chama: a dona do studio (perfil sem profissional_id) ou a DuoTech (super).
    const { data: eu } = await admin.from('perfis').select('tipo, empresa_id, ativo, profissional_id').eq('id', u.user.id).maybeSingle();
    if (!eu?.ativo) return resp({ erro: 'Sem acesso.' }, 403);
    if (eu.profissional_id) return resp({ erro: 'Só a dona do studio cria os acessos da equipe.' }, 403);
    const eid = eu.tipo === 'super' ? b.empresa_id : eu.empresa_id;
    if (!eid) return resp({ erro: 'Studio não encontrado.' }, 400);

    const { data: e } = await admin.from('empresas').select('id, nome, planos(recursos)').eq('id', eid).maybeSingle();
    if (!e) return resp({ erro: 'Studio não encontrado.' }, 404);
    // deno-lint-ignore no-explicit-any
    if (!(e as any).planos?.recursos?.equipe) return resp({ erro: 'Os acessos da equipe são do plano Pro + Equipe.' }, 403);

    if (b.acao === 'listar') {
      const { data: ps } = await admin.from('perfis').select('profissional_id, email, ativo').eq('empresa_id', eid).not('profissional_id', 'is', null);
      return resp({ acessos: ps || [] });
    }

    // a profissional precisa ser deste studio
    const { data: prof } = await admin.from('profissionais').select('id, nome').eq('id', b.profissional_id || '').eq('empresa_id', eid).maybeSingle();
    if (!prof) return resp({ erro: 'Profissional não encontrada.' }, 404);
    const { data: atual } = await admin.from('perfis').select('id, email').eq('profissional_id', prof.id).maybeSingle();

    if (b.acao === 'criar_acesso') {
      const email = String(b.email || '').trim().toLowerCase();
      const senha = String(b.senha || '');
      if (atual) return resp({ erro: `${prof.nome} já tem acesso (${atual.email}).` }, 400);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resp({ erro: 'E-mail inválido.' }, 400);
      if (senha.length < 8 || senha.length > 72) return resp({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
      const { data: novo, error: e1 } = await admin.auth.admin.createUser({
        email, password: senha, email_confirm: true, user_metadata: { nome: prof.nome },
      });
      if (e1) {
        const ja = /already|registered|exists/i.test(e1.message);
        if (!ja) console.error('createUser', e1.message);
        return resp({ erro: ja ? 'Já existe um login com esse e-mail. Use outro e-mail.' : /password|weak|pwned/i.test(e1.message) ? 'Senha fraca. Gere outra.' : 'Não consegui criar o login.' }, 400);
      }
      const { error: e2 } = await admin.from('perfis').insert({
        id: novo.user.id, empresa_id: eid, tipo: 'admin', nome: prof.nome, email, ativo: true, profissional_id: prof.id,
      });
      if (e2) { console.error('perfil', e2.message); await admin.auth.admin.deleteUser(novo.user.id); return resp({ erro: 'Não consegui criar o acesso.' }, 400); }
      return resp({ ok: true, email });
    }

    if (b.acao === 'trocar_senha') {
      const senha = String(b.senha || '');
      if (!atual) return resp({ erro: `${prof.nome} ainda não tem acesso.` }, 400);
      if (senha.length < 8 || senha.length > 72) return resp({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
      const { error } = await admin.auth.admin.updateUserById(atual.id, { password: senha });
      if (error) { console.error('senha', error.message); return resp({ erro: 'Não consegui trocar a senha.' }, 400); }
      return resp({ ok: true });
    }

    if (b.acao === 'remover_acesso') {
      if (!atual) return resp({ ok: true });
      const { error } = await admin.auth.admin.deleteUser(atual.id);   // o perfil sai junto (on delete cascade)
      if (error) { console.error('remover', error.message); return resp({ erro: 'Não consegui remover o acesso.' }, 400); }
      return resp({ ok: true });
    }

    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (err) {
    console.error(err);
    return resp({ erro: 'Erro interno. Tente de novo.' }, 500);
  }
});
