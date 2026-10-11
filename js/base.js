// 1.40 · domínio próprio: quem abrir pelo endereço antigo (…workers.dev) vai para o novo, mesma página
(function () {
  const NOVO = 'beauty.duotechsistem.com.br';
  if (location.hostname.endsWith('.workers.dev') && location.hostname !== NOVO) {
    location.replace('https://' + NOVO + location.pathname + location.search + location.hash);
  }
})();
// =====================================================================
//  DuoTech Beauty — funções usadas em todas as telas
// =====================================================================
(function () {
  const C = window.CONFIG;
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    // o login por link (recuperar senha) só é lido na tela /entrar
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: location.pathname.startsWith('/entrar') }
  });

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const soNumeros = (s) => String(s || '').replace(/\D/g, '');

  // WhatsApp brasileiro: garante 55 na frente
  const foneWa = (s) => {
    let n = soNumeros(s);
    if (!n) return '';
    if (n.length <= 11) n = '55' + n;
    return n;
  };

  const foneBonito = (s) => {
    let n = soNumeros(s);
    if (n.startsWith('55') && n.length > 11) n = n.slice(2);
    if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
    return String(s || '').replace(/[^\d ()+-]/g, '');
  };

  // links e imagens vindos do banco: só http(s); dentro de CSS, sem caracteres que quebrem o atributo
  const urlSegura = (u) => { try { const x = new URL(String(u || ''), location.href); return ['https:', 'http:'].includes(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  const cssUrl = (u) => { const s = String(u || '').startsWith('blob:' + location.origin + '/') ? String(u) : urlSegura(u);   // blob: = prévia de foto escolhida agora
  return s ? `url('${s.replace(/["'()\\\s<>&]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))}')` : 'none'; };
  const corSegura = (c, padrao) => /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : padrao;

  // WhatsApp guardado sempre do mesmo jeito: DDD + número (sem o 55)
  const foneLimpo = (s) => { let n = soNumeros(s); if (n.length > 11 && n.startsWith('55')) n = n.slice(2); return n; };

  const linkWa = (fone, texto) =>
    `https://wa.me/${foneWa(fone)}${texto ? '?text=' + encodeURIComponent(texto) : ''}`;

  // datas no fuso do aparelho (a profissional e o studio estão no mesmo lugar)
  const isoLocal = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const hojeISO = () => isoLocal(new Date());

  const dataBR = (iso) => {
    if (!iso) return '';
    const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
    return d.toLocaleDateString('pt-BR');
  };

  const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const diasAte = (isoData) => {
    if (!isoData) return null;
    const a = new Date(hojeISO() + 'T12:00:00'), b = new Date(isoData + 'T12:00:00');
    return Math.round((b - a) / 86400000);
  };

  const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  const gerarSenha = () => {           // 10 caracteres com gerador seguro do navegador
    const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const b = crypto.getRandomValues(new Uint8Array(10));
    return Array.from(b, x => a[x % a.length]).join('');
  };

  // ---------- avisos (toast) ----------
  function toast(msg, tipo = 'ok') {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = `toast-db ${tipo}`;
    const ic = { ok: 'check-circle-fill', erro: 'exclamation-octagon-fill', info: 'info-circle-fill' }[tipo] || 'info-circle-fill';
    el.innerHTML = `<i class="bi bi-${ic}"></i><span>${esc(msg)}</span>`;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, tipo === 'erro' ? 6000 : 3200);
  }

  // mensagens de erro do Supabase em português
  function erroPt(e) {
    const m = (e && (e.message || e.error_description || e.error)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'E-mail ainda não confirmado.';
    if (/row-level security/i.test(m)) return 'Sem permissão para esta ação.';
    if (/duplicate key.*slug/i.test(m)) return 'Esse endereço de link já está em uso.';
    if (/agendamento_sem_conflito/i.test(m)) return 'Já existe um atendimento nesse horário.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com a internet.';
    if (/Password should be/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres (e não pode ser uma senha fraca ou vazada).';
    if (/check constraint|violates|permission denied|row-level security/i.test(m)) return 'Não foi possível salvar: algum dado está fora do padrão (link, cor ou texto muito longo) ou você não tem permissão.';
    return m;
  }

  function carregando(btn, on, texto) {
    if (!btn) return;
    if (on) { btn.dataset.txt = btn.innerHTML; btn.disabled = true;
      btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>${texto || 'Aguarde...'}`; }
    else { btn.disabled = false; if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt; }
  }

  // ---------- sessão ----------
  async function sessaoAtual() {
    const { data } = await sb.auth.getSession();
    return data.session;
  }

  async function meuPerfil() {
    const s = await sessaoAtual();
    if (!s) return null;
    const { data, error } = await sb.from('perfis').select('*').eq('id', s.user.id).maybeSingle();
    if (error) throw error;
    return data;
  }

  // protege a página: tipos permitidos; senão manda para o login
  async function exigirLogin(tipos) {
    const p = await meuPerfil().catch(() => null);
    if (!p || !p.ativo || (tipos && !tipos.includes(p.tipo))) {
      if (p && p.tipo === 'super' && !tipos.includes('super')) { location.href = '/super/'; return null; }
      if (p && p.tipo === 'admin' && !tipos.includes('admin')) { location.href = '/app/'; return null; }
      await sb.auth.signOut().catch(() => {});
      location.href = '/entrar/';
      return null;
    }
    return p;
  }

  async function sair() {
    await sb.auth.signOut().catch(() => {});
    try { localStorage.removeItem('duo_empresa'); } catch (e) {}
    location.href = '/entrar/';
  }

  // chama uma Edge Function com o login atual
  async function funcao(nome, corpo) {
    const { data, error } = await sb.functions.invoke(nome, { body: corpo });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.erro || j.error || msg; } catch (e) {}
      throw new Error(msg);
    }
    if (data && data.erro) throw new Error(data.erro);
    return data;
  }

  // cores do studio no tema
  function aplicarCores(principal, destaque) {
    const r = document.documentElement.style;
    if (principal) r.setProperty('--rose', corSegura(principal, '#B76E79'));
    if (destaque) r.setProperty('--gold', corSegura(destaque, '#C9A45C'));
  }

  // registra o app (PWA)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
      // versão nova publicada: procura ao voltar para o app e recarrega uma vez quando ela assume
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {}));
    let recarregou = false;
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recarregou) return; recarregou = true;
      // não recarrega no meio de um formulário aberto: espera fechar
      if (document.querySelector('.modal.show')) document.addEventListener('hidden.bs.modal', () => location.reload(), { once: true });
      else location.reload();
    });
  }

  // categorias de serviço: nome, ícone e cor na agenda
  const CATEGORIAS = {
    sobrancelha: { nome: 'Sobrancelhas', icone: 'bi-eye', cor: '#B76E79' },
    cilios:      { nome: 'Cílios', icone: 'bi-stars', cor: '#8E6C8A' },
    unhas:       { nome: 'Unhas', icone: 'bi-brush', cor: '#D46A92' },
    laser:       { nome: 'Laser', icone: 'bi-lightning-charge', cor: '#C07B5E' },
    estetica:    { nome: 'Estética', icone: 'bi-flower1', cor: '#6B8F71' },
    cabelo:      { nome: 'Cabelo', icone: 'bi-scissors', cor: '#9C6B53' },
    maquiagem:   { nome: 'Maquiagem', icone: 'bi-palette', cor: '#C9A45C' },
    outros:      { nome: 'Outros', icone: 'bi-heart', cor: '#7E8A97' },
  };

  const duracaoTxt = (min) => {
    min = Number(min || 0);
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
  };

  // campo de duração em horas + minutos (até 12h). O valor em minutos fica no input escondido #<id>.
  const DUR_MAX = 720;
  const campoDuracao = (id) => `<div class="dur-hm">
      <input class="form-control" id="${id}H" type="number" min="0" max="12" step="1" inputmode="numeric" placeholder="0" aria-label="Horas"><span>h</span>
      <select class="form-select" id="${id}M" aria-label="Minutos">${Array.from({ length: 12 }, (_, i) => i * 5).map(m => `<option value="${m}">${String(m).padStart(2, '0')}</option>`).join('')}</select><span>min</span>
      <input type="hidden" id="${id}"></div>`;
  // liga os campos: devolve set(minutos) / get(); aoMudar(minutos) roda quando ela mexe
  function ligarDuracao(id, aoMudar) {
    const h = $('#' + id + 'H'), m = $('#' + id + 'M'), x = $('#' + id);
    const get = () => Number(x.value || 0);
    const set = (min) => {
      min = Math.max(0, Math.min(DUR_MAX, Math.round(Number(min || 0) / 5) * 5));
      x.value = min; h.value = Math.floor(min / 60); m.value = String(min % 60);
    };
    const mexeu = () => {
      let hh = Math.max(0, Math.min(12, parseInt(h.value || '0', 10) || 0)), mm = Number(m.value || 0);
      if (hh === 12) { mm = 0; m.value = '0'; }
      x.value = hh * 60 + mm;
      aoMudar && aoMudar(get());
    };
    h.oninput = mexeu; h.onchange = () => { if (h.value !== '' && Number(h.value) > 12) h.value = 12; mexeu(); }; m.onchange = mexeu;
    return { set, get };
  }

  // modelos de mensagem (iguais aos do banco); o studio pode editar em WhatsApp → Modelos
  const MODELOS = {
    confirmacao: 'Oi, {nome}! ✨ Seu horário está confirmado:\n\n💅 *{servico}*\n📅 {dia}, às {hora}\n\nQualquer imprevisto, me avise por aqui. Até lá! 💖\n_{studio}_',
    lembrete: 'Oi, {nome}! Passando para lembrar do seu horário de *{servico}* amanhã ({data}) às {hora}. Posso confirmar? É só me responder aqui 😊',
    lembrete_dia: 'Oi, {nome}! Te espero hoje às {hora} para o seu *{servico}* 💖',
    pos: 'Oi, {nome}! Obrigada pela visita hoje 💖 Espero que tenha amado o resultado! Se puder, me marca no Instagram {instagram} ✨',
    aniversario: 'Feliz aniversário, {nome}! 🎉🎂 Que seu novo ciclo seja lindo e cheio de coisas boas. Obrigada por fazer parte do {studio} 💖{vale}',
    retorno: 'Oi, {nome}! Já está na hora de renovar seu *{servico}* ✨ Quer que eu reserve um horário? Agende aqui: {link}',
  };
  const textoVale = (v) => v ? `\n\n🎁 Seu presente: *${v.titulo}*${v.validade ? ` (válido até ${v.validade.split('-').reverse().slice(0, 2).join('/')})` : ''}\nCódigo: *${v.codigo}* — é só mostrar no atendimento 💕` : '';
  const idade = (nasc) => { if (!nasc) return null; const n = new Date(nasc + 'T12:00:00'), h = new Date();
    let i = h.getFullYear() - n.getFullYear(); if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--; return i; };
  const aniversarioHoje = (nasc) => { if (!nasc) return false; const h = new Date(); return +nasc.slice(5, 7) === h.getMonth() + 1 && +nasc.slice(8, 10) === h.getDate(); };
  const aniversarioMes = (nasc) => !!nasc && +nasc.slice(5, 7) === new Date().getMonth() + 1;

  const VERSAO = '1.40';

  window.DB = { campoDuracao, ligarDuracao, DUR_MAX, urlSegura, cssUrl, corSegura, MODELOS, textoVale, idade, aniversarioHoje, aniversarioMes, VERSAO, foneLimpo, isoLocal, CATEGORIAS, duracaoTxt, sb, $, $$, esc, moeda, soNumeros, foneWa, foneBonito, linkWa, hojeISO, dataBR, horaBR,
    diasAte, slugify, gerarSenha, toast, erroPt, carregando, sessaoAtual, meuPerfil, exigirLogin,
    sair, funcao, aplicarCores, C };
})();
