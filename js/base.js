/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a "caixa de ferramentas" comum do sistema. Aqui ficam as funções que
 * TODAS as telas logadas usam: conexão com o banco (Supabase), formatar
 * dinheiro, datas e telefones, mostrar avisos (toasts), checar login,
 * chamar funções do servidor, aplicar as cores do studio, registrar o
 * service worker e os modelos de mensagem de WhatsApp.
 *
 * Onde é carregado: /app (painel da profissional), /entrar (login),
 * /studio (página pública de agendamento), /super (painel da DuoTech) e 404.
 * Ordem no HTML: primeiro a biblioteca do Supabase, depois js/config.js,
 * depois ESTE arquivo, e só então os arquivos de cada tela (app/app.js etc.).
 *
 * Tudo que está aqui é publicado em window.DB (veja o final do arquivo).
 * Nas outras telas você verá:  const { sb, $, esc, moeda } = window.DB;
 * Isso é "desestruturação": tirar do objeto DB só as ferramentas que vão usar.
 *
 * Conceitos que você aprende lendo este arquivo:
 * - IIFE (function () { ... })(): função que roda sozinha na hora, criando um
 *   "cômodo fechado" para as variáveis não se misturarem com as de outros
 *   arquivos.
 * - Arrow function: (x) => x * 2 é uma função curta.
 * - Template literal: textos entre crases `...` em que ${algo} é trocado
 *   pelo valor de "algo". Ex.: `Olá, ${nome}` vira "Olá, Ana".
 * - async/await: "async" marca uma função que espera coisas demoradas (como
 *   buscar no banco). "await" significa "espere esta resposta chegar antes de
 *   ir para a próxima linha".
 * - ?? (coalescência nula): a ?? b usa "b" só se "a" for null/undefined.
 * - addEventListener: "quando acontecer tal evento, rode esta função".
 * - localStorage: uma "gavetinha" do navegador que guarda textos mesmo
 *   depois de fechar o app.
 */

// 1.40 · domínio próprio: quem abrir pelo endereço antigo (…workers.dev) vai para o novo, mesma página
// Este primeiro bloco é uma IIFE independente: se a pessoa abriu o endereço
// antigo do Cloudflare, location.replace a manda para o domínio novo, mantendo
// o mesmo caminho (pathname), filtros (search) e âncora (hash). Usamos
// "replace" (e não "href") para o endereço antigo não ficar no botão Voltar.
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
  // C = atalho para as configurações do js/config.js.
  const C = window.CONFIG;
  // sb = a "conexão" com o Supabase, usada no sistema inteiro.
  // Com ela você vai ver, nos outros arquivos:
  //   sb.from('clientes').select('*')  -> "da tabela clientes, traga todas as colunas"
  //   .eq('id', x)                      -> "onde id é igual a x" (um filtro)
  //   .insert({...}) / .update({...}) / .delete() -> criar, alterar, apagar
  //   sb.rpc('nome_da_funcao', {...})  -> chama uma função escrita em SQL no banco
  //   sb.auth...                       -> tudo de login (entrar, sair, sessão)
  // Toda resposta vem como { data, error }: data = resultado, error = problema.
  // persistSession: lembra o login (não precisa entrar toda vez);
  // autoRefreshToken: renova o "crachá" de acesso antes de vencer.
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    // o login por link (recuperar senha) só é lido na tela /entrar
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: location.pathname.startsWith('/entrar') }
  });

  // $ e $$: atalhos para achar elementos na tela usando seletores CSS.
  //   $('#salvar')      -> o PRIMEIRO elemento com id="salvar" (ou null)
  //   $$('.cartao')     -> uma LISTA com todos os elementos de classe "cartao"
  // O "el = document" é um valor padrão: se não disser onde procurar, procura
  // na página toda. [...lista] transforma a lista do navegador em array comum,
  // para poder usar .map, .filter, .forEach.
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  // esc(texto): "escapa" o texto antes de colocá-lo dentro de HTML.
  // Troca < > & " ' por códigos seguros. Por quê? Se uma cliente se cadastrar
  // com o nome "<script>...", sem o esc esse texto viraria código rodando no
  // app da profissional (ataque chamado XSS). REGRA: todo dado vindo do banco
  // ou digitado por alguém passa por esc() antes de ir para innerHTML.
  // s ?? '' : se s for null/undefined, usa texto vazio.
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // moeda(45.5) -> "R$ 45,50". toLocaleString formata no padrão brasileiro.
  // Portugal (1.63): o studio de Portugal tem fuso Europe/Lisbon (ou Madeira/Açores).
  // Aí o dinheiro sai em euro ("45,50 €"), o telemóvel com +351 e as palavras do
  // ecrã no português de lá (veja PALAVRAS_PT mais abaixo). Studio do Brasil: nada muda.
  let PAIS = 'BR';
  const paisDoFuso = (fuso) => /^(Europe\/Lisbon|Atlantic\/Madeira|Atlantic\/Azores)$/.test(String(fuso || '')) ? 'PT' : 'BR';
  const pais = () => PAIS;
  const moeda = (v) => PAIS === 'PT'
    ? Number(v || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })
    : Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // soNumeros('(16) 99290-8583') -> '16992908583'. \D = "tudo que não é dígito".
  const soNumeros = (s) => String(s || '').replace(/\D/g, '');

  // WhatsApp brasileiro: garante 55 na frente
  const foneWa = (s) => {
    let n = soNumeros(s);
    if (!n) return '';
    if (/^[29]\d{8}$/.test(n) && PAIS === 'PT') return '351' + n;   // telemóvel de Portugal sem o 351
    if (n.length <= 11) n = '55' + n;
    return n;
  };

  // foneBonito: mostra o telefone formatado na tela.
  // '16992908583' -> '(16) 99290-8583' (celular, 11 dígitos);
  // com 10 dígitos (fixo) -> '(17) 3333-4444'.
  const foneBonito = (s) => {
    let n = soNumeros(s);
    if (n.startsWith('351') && n.length === 12) n = n.slice(3);
    if (/^[29]\d{8}$/.test(n) && (PAIS === 'PT' || soNumeros(s).startsWith('351'))) return `+351 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
    if (n.startsWith('55') && n.length > 11) n = n.slice(2);
    if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
    return String(s || '').replace(/[^\d ()+-]/g, '');
  };

  // links e imagens vindos do banco: só http(s); dentro de CSS, sem caracteres que quebrem o atributo
  // urlSegura: só aceita links que começam com http:// ou https://.
  // Bloqueia, por exemplo, "javascript:..." (que rodaria código ao clicar).
  // cssUrl: prepara um link de imagem para usar em CSS (background-image).
  // corSegura: só aceita cor no formato #RRGGBB; senão usa a cor padrão.
  const urlSegura = (u) => { try { const x = new URL(String(u || ''), location.href); return ['https:', 'http:'].includes(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  const cssUrl = (u) => { const s = String(u || '').startsWith('blob:' + location.origin + '/') ? String(u) : urlSegura(u);   // blob: = prévia de foto escolhida agora
  return s ? `url('${s.replace(/["'()\\\s<>&]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))}')` : 'none'; };
  const corSegura = (c, padrao) => /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : padrao;

  // WhatsApp guardado sempre do mesmo jeito: DDD + número (sem o 55)
  // Também entende os jeitos antigos de salvar número no celular:
  //   0 21 16 98128-8712  -> 0 + operadora (21, 15, 41...) + DDD + número  -> 16981288712
  //   0 16 98128-8712     -> 0 + DDD + número                              -> 16981288712
  //   00 55 16 98128-8712 / +55 16 98128-8712                            -> 16981288712
  // Nenhum DDD começa com 0, então o 0 na frente nunca faz parte do número.
  const foneLimpo = (s) => {
    let n = soNumeros(s);
    if (n.startsWith('00')) n = n.slice(2);                       // 00 = discagem internacional
    if (n.length === 12 && /^351[29]/.test(n)) return n;           // Portugal: guardado com o 351 na frente
    if (PAIS === 'PT' && /^[29]\d{8}$/.test(n)) return '351' + n;  // telemóvel de Portugal digitado sem o 351
    if (n.length > 11 && n.startsWith('55')) n = n.slice(2);      // 55 = Brasil
    if (n.startsWith('0')) n = n.length >= 13 ? n.slice(3) : n.slice(1);   // 0 + operadora + DDD... ou só 0 + DDD
    return n;
  };

  // ---------------------------------------------------------------
  // Contatos do celular (Contact Picker): abre a agenda do celular para a
  // profissional escolher a cliente. Quem abre é o próprio celular: o sistema
  // só recebe o nome e o telefone dos contatos que ela tocar, nada mais.
  // Funciona no Chrome do Android. No iPhone o navegador ainda não permite,
  // então os botões nem aparecem lá (contatosSuportado() devolve false).
  // ---------------------------------------------------------------
  const contatosSuportado = () => !!(window.isSecureContext && navigator.contacts && navigator.contacts.select);
  // entre vários telefones do contato, prefere o celular (11 dígitos com 9 na frente do número)
  const melhorFone = (tels) => {
    const l = (tels || []).map(foneLimpo).filter(n => n.length >= 10);
    return l.find(n => n.length === 11 && n[2] === '9') || l[0] || '';
  };
  // escolherContatos(true) deixa marcar vários; devolve [{ nome, whatsapp }]
  async function escolherContatos(varios) {
    const l = await navigator.contacts.select(['name', 'tel'], { multiple: !!varios });
    return (l || []).map(c => ({ nome: String((c.name || [])[0] || '').trim(), whatsapp: melhorFone(c.tel) }))
      .filter(c => c.nome || c.whatsapp);
  }

  // linkWa: monta o link que abre o WhatsApp já com a mensagem escrita.
  // Ex.: linkWa('16992908583', 'Oi!') -> 'https://wa.me/5516992908583?text=Oi!'
  // encodeURIComponent troca espaços e acentos por códigos aceitos em links.
  const linkWa = (fone, texto) =>
    `https://wa.me/${foneWa(fone)}${texto ? '?text=' + encodeURIComponent(linkCliente() ? traduzirTexto(texto) : texto) : ''}`;
  // link de marcação da cliente (não o app da profissional): lá as mensagens prontas também vão no português de Portugal
  const linkCliente = () => PAIS === 'PT' && !/^\/(app|super)\b/.test(location.pathname);

  // datas no fuso do aparelho (a profissional e o studio estão no mesmo lugar)
  // isoLocal: transforma uma data no texto "AAAA-MM-DD" (formato do banco).
  // Por que não usar d.toISOString()? Porque ele usa o horário de Londres
  // (UTC): às 22h no Brasil já seria "amanhã" e a agenda mostraria o dia errado.
  // hojeISO() -> a data de hoje nesse formato, ex.: '2026-10-11'.
  const isoLocal = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const hojeISO = () => isoLocal(new Date());

  // dataBR('2026-10-11') -> '11/10/2026'. Quando vem só a data (10 letras),
  // colocamos meio-dia (T12:00) para o fuso horário nunca "voltar" um dia.
  const dataBR = (iso) => {
    if (!iso) return '';
    const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
    return d.toLocaleDateString('pt-BR');
  };

  const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  // diasAte('2026-10-20') -> quantos dias faltam (negativo = já passou).
  // Usado, por exemplo, para avisar "sua assinatura vence em 3 dias".
  // 86400000 = milissegundos em um dia (24 * 60 * 60 * 1000).
  const diasAte = (isoData) => {
    if (!isoData) return null;
    const a = new Date(hojeISO() + 'T12:00:00'), b = new Date(isoData + 'T12:00:00');
    return Math.round((b - a) / 86400000);
  };

  // slugify('Studio Ana Lú') -> 'studio-ana-lu': cria o "endereço" do link
  // público do studio (sem acento, minúsculo, com hífens, até 40 letras).
  // gerarSenha: senha aleatória de 10 caracteres (sem letras confusas como
  // l, I, 0, O), usando o sorteio seguro do navegador (crypto).
  const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  const gerarSenha = () => {           // 10 caracteres com gerador seguro do navegador
    const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const b = crypto.getRandomValues(new Uint8Array(10));
    return Array.from(b, x => a[x % a.length]).join('');
  };

  // ---------- avisos (toast) ----------
  // toast(mensagem, tipo): mostra o aviso que aparece no canto e some sozinho.
  // tipo pode ser 'ok' (verde), 'erro' (vermelho) ou 'info'.
  // Ex.: quando a profissional salva uma cliente -> DB.toast('Cliente salva!').
  // Erros ficam 6 segundos na tela; os outros, 3,2 segundos.
  // requestAnimationFrame espera o navegador desenhar o aviso antes de
  // adicionar a classe "show", para a animação de entrada funcionar.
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
  // erroPt(erro): recebe o erro (em inglês) do Supabase e devolve uma frase
  // em português que a profissional entende. Cada "if" testa um padrão com
  // uma expressão regular (/texto/i = procura "texto", sem ligar para
  // maiúsculas). Se não reconhecer, devolve a mensagem original.
  // Ex.: senha errada no login -> 'E-mail ou senha incorretos.'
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

  // carregando(botao, true/false, texto): liga/desliga o "rodando" no botão.
  // Com true: guarda o texto original, desativa o botão (evita clique duplo,
  // que criaria 2 agendamentos iguais) e mostra a rodinha + "Aguarde...".
  // Com false: reativa e devolve o texto original.
  function carregando(btn, on, texto) {
    if (!btn) return;
    if (on) { btn.dataset.txt = btn.innerHTML; btn.disabled = true;
      btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>${texto || 'Aguarde...'}`; }
    else { btn.disabled = false; if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt; }
  }

  // ---------- sessão ----------
  // sessaoAtual(): devolve a sessão (o "crachá" de quem está logado) ou null.
  // "async" + "await": a função espera o Supabase responder antes de seguir.
  // const { data } = ... é desestruturação: pega só o "data" da resposta.
  async function sessaoAtual() {
    const { data } = await sb.auth.getSession();
    return data.session;
  }

  // meuPerfil(): busca na tabela "perfis" a linha da pessoa logada
  // (nome, tipo: 'admin' = dona do studio ou 'super' = equipe DuoTech,
  // se está ativa, de qual empresa/studio é...).
  // .maybeSingle() = "espero 0 ou 1 linha": devolve o objeto ou null.
  // "throw error" lança o erro para quem chamou decidir o que fazer.
  async function meuPerfil() {
    const s = await sessaoAtual();
    if (!s) return null;
    const { data, error } = await sb.from('perfis').select('*').eq('id', s.user.id).maybeSingle();
    if (error) throw error;
    return data;
  }

  // protege a página: tipos permitidos; senão manda para o login
  // exigirLogin(['admin','profissional']): é o "porteiro" de cada página.
  // Recebe a lista de tipos que podem entrar. Devolve o perfil se a pessoa
  // pode ficar; senão redireciona e devolve null. Regras:
  // - não logada, desativada ou tipo não permitido -> vai para /entrar/;
  // - a dona da DuoTech (super) caiu no /app -> vai para /super/;
  // - um admin de studio caiu no /super -> vai para /app/.
  // .catch(() => null): se der erro ao buscar o perfil, trata como "sem login".
  // Ex.: o app/app.js começa com algo como: const p = await DB.exigirLogin([...]).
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

  // sair(): desloga, apaga do localStorage a empresa escolhida ('duo_empresa',
  // usada quando a equipe DuoTech abre o painel de um studio pelo /super)
  // e volta para a tela de login. O try { } catch { } vazio existe porque, em
  // modo anônimo, alguns celulares bloqueiam o localStorage e dariam erro.
  async function sair() {
    await sb.auth.signOut().catch(() => {});
    try { localStorage.removeItem('duo_empresa'); } catch (e) {}
    location.href = '/entrar/';
  }

  // chama uma Edge Function com o login atual
  // funcao(nome, dados): chama uma "Edge Function" (programa que roda no
  // servidor do Supabase, pasta supabase/functions). Usamos para coisas que o
  // navegador não pode fazer sozinho com segurança: criar login de
  // profissional, gerar cobrança, mandar WhatsApp etc.
  // Se o servidor responder com erro, pega a mensagem (j.erro) e "lança"
  // (throw) um Error, para a tela mostrar com toast(erroPt(e), 'erro').
  // Ex.: await DB.funcao('criar-profissional', { nome, email }).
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
  // aplicarCores('#B76E79', '#C9A45C'): troca as cores do tema pelas do studio.
  // O CSS usa "variáveis" (--rose e --gold); mudando o valor delas aqui, todos
  // os botões e detalhes mudam de cor de uma vez. corSegura evita valor inválido.
  function aplicarCores(principal, destaque) {
    const r = document.documentElement.style;
    if (principal) r.setProperty('--rose', corSegura(principal, '#B76E79'));
    if (destaque) r.setProperty('--gold', corSegura(destaque, '#C9A45C'));
  }

  // registra o app (PWA)
  // PWA = "Progressive Web App": um site que pode ser instalado como app.
  // Aqui instalamos o /sw.js (o service worker). Como funciona a atualização:
  // 1. Ao terminar de carregar a página ('load'), registramos o sw.js.
  //    updateViaCache: 'none' = sempre baixa o sw.js do servidor, nunca de cópia.
  // 2. Toda vez que a pessoa volta para o app (visibilitychange -> 'visible'),
  //    pedimos reg.update(): "confira se saiu versão nova".
  // 3. Quando o sw.js novo assume, o navegador dispara 'controllerchange' e
  //    recarregamos a página UMA vez para ela já usar os arquivos novos.
  // O "if (navigator.serviceWorker.controller)" evita recarregar na primeira
  // instalação (quando ainda não havia service worker nenhum).
  // A variável "recarregou" impede recarregar em looping.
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
  // A "chave" (sobrancelha, cilios...) é o que fica salvo no banco; o resto é
  // só aparência. Os ícones "bi-..." são da biblioteca Bootstrap Icons.
  // Ex.: CATEGORIAS.unhas.cor -> '#D46A92' (cor do bloco na agenda).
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

  // duracaoTxt(90) -> '1h30'; duracaoTxt(45) -> '45 min'; duracaoTxt(120) -> '2h'.
  const duracaoTxt = (min) => {
    min = Number(min || 0);
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
  };

  // campo de duração em horas + minutos (até 12h). O valor em minutos fica no input escondido #<id>.
  // DUR_MAX = 720 minutos = 12 horas (limite de duração de um serviço).
  // campoDuracao('durServ') devolve o HTML (texto) de 3 campos: horas, minutos
  // (de 5 em 5) e um campo escondido com o total em minutos. A tela coloca
  // esse HTML dentro de um formulário e depois chama ligarDuracao para dar vida.
  const DUR_MAX = 720;
  const campoDuracao = (id) => `<div class="dur-hm">
      <input class="form-control" id="${id}H" type="number" min="0" max="12" step="1" inputmode="numeric" placeholder="0" aria-label="Horas"><span>h</span>
      <select class="form-select" id="${id}M" aria-label="Minutos">${Array.from({ length: 12 }, (_, i) => i * 5).map(m => `<option value="${m}">${String(m).padStart(2, '0')}</option>`).join('')}</select><span>min</span>
      <input type="hidden" id="${id}"></div>`;
  // liga os campos: devolve set(minutos) / get(); aoMudar(minutos) roda quando ela mexe
  // Ex.: const dur = DB.ligarDuracao('durServ'); dur.set(90) mostra "1 h 30 min";
  // dur.get() devolve 90 na hora de salvar o serviço.
  // set arredonda para múltiplos de 5 e respeita o máximo de 12h.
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
  // As palavras entre chaves {nome}, {servico}, {hora}... são "lacunas":
  // antes de enviar, o sistema troca cada uma pelo dado real da cliente.
  // \n = quebra de linha; *texto* = negrito no WhatsApp; _texto_ = itálico.
  // Por que repetir aqui o que está no banco? Para o app ter um texto padrão
  // mesmo que o studio nunca tenha personalizado os modelos.
  const MODELOS = {
    confirmacao: 'Oi, {nome}! ✨ Seu horário está confirmado:\n\n💅 *{servico}*\n📅 {dia}, às {hora}\n\nQualquer imprevisto, me avise por aqui. Até lá! 💖\n_{studio}_',
    lembrete: 'Oi, {nome}! Passando para lembrar do seu horário de *{servico}* amanhã ({data}) às {hora}. Posso confirmar? É só me responder aqui 😊',
    lembrete_dia: 'Oi, {nome}! Te espero hoje às {hora} para o seu *{servico}* 💖',
    pos: 'Oi, {nome}! Obrigada pela visita hoje 💖 Espero que tenha amado o resultado! Se puder, me marca no Instagram {instagram} ✨',
    aniversario: 'Feliz aniversário, {nome}! 🎉🎂 Que seu novo ciclo seja lindo e cheio de coisas boas. Obrigada por fazer parte do {studio} 💖{vale}',
    retorno: 'Oi, {nome}! Já está na hora de renovar seu *{servico}* ✨ Quer que eu reserve um horário? Agende aqui: {link}',
  };
  // textoVale(vale): se a cliente ganhou um vale-presente de aniversário,
  // devolve o pedacinho de texto com título, validade (DD/MM) e código, que
  // entra no lugar de {vale} na mensagem. Sem vale, devolve ''.
  // idade('1990-05-20') -> idade em anos completos.
  // aniversarioHoje / aniversarioMes: true/false, usados na lista de
  // aniversariantes para o studio mandar parabéns.
  const textoVale = (v) => v ? `\n\n🎁 Seu presente: *${v.titulo}*${v.validade ? ` (válido até ${v.validade.split('-').reverse().slice(0, 2).join('/')})` : ''}\nCódigo: *${v.codigo}* — é só mostrar no atendimento 💕` : '';
  const idade = (nasc) => { if (!nasc) return null; const n = new Date(nasc + 'T12:00:00'), h = new Date();
    let i = h.getFullYear() - n.getFullYear(); if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--; return i; };
  const aniversarioHoje = (nasc) => { if (!nasc) return false; const h = new Date(); return +nasc.slice(5, 7) === h.getMonth() + 1 && +nasc.slice(8, 10) === h.getDate(); };
  const aniversarioMes = (nasc) => !!nasc && +nasc.slice(5, 7) === new Date().getMonth() + 1;

  // VERSAO do app mostrada na tela e usada para avisar "Novidades". Deve
  // andar junto com a VERSAO do sw.js ('beauty-v1.40'): quando publicar uma
  // atualização, suba os dois números.
  const VERSAO = '1.64';

  // ---------------------------------------------------------------
  // Português de Portugal (só nos studios de Portugal). Troca palavras do
  // ecrã depois de desenhado: celular → telemóvel, cadastro → registo, Pix →
  // MB WAY... Só palavras do mesmo género, para a frase continuar certa.
  // Não mexe no que a pessoa escreve (campos de texto) nem em [data-sem-traducao].
  // ---------------------------------------------------------------
  const PALAVRAS_PT = [
    // frases inteiras do link de marcação (vêm antes das palavras soltas)
    ['Agende seu horário', 'Faça a sua marcação'], ['e seu clube', 'e o seu clube'], ['vai conferir o Pix', 'vai verificar o pagamento'],
    ['Com quem você quer agendar?', 'Com quem quer marcar?'], ['Como você prefere pagar?', 'Como prefere pagar?'],
    ['Qual dia você quer?', 'Que dia prefere?'], ['Qual serviço você quer?', 'Que serviço pretende?'],
    ['Como foi seu atendimento?', 'Como correu o seu atendimento?'],
    ['Confira sua internet e tente de novo.', 'Verifique a sua ligação à internet e tente novamente.'],
    ['Confira se o endereço do link está certinho.', 'Verifique se o endereço do link está correto.'],
    ['Sem conexão com a internet.', 'Sem ligação à internet.'], ['Sem conexão', 'Sem ligação'],
    ['No momento não estamos recebendo agendamentos pelo link.', 'De momento, não estamos a receber marcações pelo link.'],
    ['Depois do pagamento o studio confirma e você recebe o vale para enviar.', 'Depois do pagamento, o studio confirma e recebe o vale para enviar.'],
    ['Elas também vão junto quando você salvar o horário na agenda do celular.', 'Também ficam guardadas quando guardar a marcação no calendário do telemóvel.'],
    ['se alguém desmarcar, o studio te chama.', 'se alguém desmarcar, o studio contacta-a.'], ['o studio te chama no WhatsApp', 'o studio contacta-a pelo WhatsApp'],
    ['para o studio saber quem chamar', 'para o studio saber quem contactar'],
    ['Entre para ver e mudar seus horários', 'Entre para ver e alterar as suas marcações'],
    ['Esqueci minha senha', 'Esqueci-me da palavra-passe'], ['Pedir minha senha', 'Pedir a minha palavra-passe'],
    ['Trocar minha senha', 'Alterar a minha palavra-passe'], ['preciso da minha senha', 'preciso da minha palavra-passe'],
    ['Meu WhatsApp é', 'O meu WhatsApp é'], ['Seu WhatsApp', 'O seu WhatsApp'], ['Seu nome', 'O seu nome'],
    ['Esse dia lotou.', 'Esse dia está cheio.'], ['Esse horário não está mais marcado.', 'Essa marcação já não existe.'],
    ['Não achou um horário bom?', 'Não encontrou um horário que lhe dê jeito?'],
    ['Pedir encaixe', 'Pedir uma vaga'], ['Tem algum encaixe?', 'Tem alguma vaga?'], ['Mais pedido', 'Mais procurado'],
    ['O studio confere e confirma', 'O studio verifica e confirma'], ['vai conferir', 'vai verificar'], ['está conferindo', 'está a verificar'],
    ['Acompanhe em Minha conta', 'Acompanhe em A minha conta'], ['Minha conta', 'A minha conta'],
    ['entre ou crie sua conta rapidinho', 'entre ou crie a sua conta num instante'], ['crie sua conta', 'crie a sua conta'],
    ['Para assinar,', 'Para subscrever,'], ['Quero assinar', 'Quero subscrever'],
    ['Assine e tenha seus serviços garantidos todo mês, pagando menos.', 'Subscreva e tenha os seus serviços garantidos todos os meses, a pagar menos.'],
    ['Segure o dedo no código acima para copiar.', 'Mantenha o dedo premido no código acima para copiar.'],
    ['Te espero lá!', 'Até já!'], ['Toque nas estrelas para dar sua nota.', 'Toque nas estrelas para dar a sua nota.'],
    ['para quem você ama', 'para quem mais gosta'], ['Dê um vale-presente', 'Ofereça um vale-presente'],
    ['Vagas de última hora com desconto. Corre!', 'Vagas de última hora com desconto. Aproveite!'],
    ['Quem pegar primeiro leva!', 'Quem marcar primeiro fica com a vaga!'],
    ['Você está na lista de espera!', 'Já está na lista de espera!'], ['Você já pode trocar por:', 'Já pode trocar por:'],
    ['Você já é cliente do studio', 'Já é cliente do studio'], ['você economiza', 'poupa'], ['Você ganhou um vale-presente', 'Recebeu um vale-presente'],
    ['o vale fica valendo', 'o vale fica válido'], ['precisa ser reagendado', 'tem de ser remarcado'],
    ['Cancelar este horário?', 'Cancelar esta marcação?'], ['Horário cancelado.', 'Marcação cancelada.'],
    ['Horário confirmado!', 'Marcação confirmada!'], ['Horário marcado, mas', 'Marcação feita, mas'],
    ['Nenhum horário marcado.', 'Nenhuma marcação.'], ['Ver meus horários', 'Ver as minhas marcações'],
    ['Sim, confirmo meu horário', 'Sim, confirmo a minha marcação'],
    ['do meu horário', 'da minha marcação'], ['o meu horário', 'a minha marcação'], ['o seu horário', 'a sua marcação'],
    ['meu horário', 'a minha marcação'], ['seu horário', 'a sua marcação'],
    ['Confirmar agendamento', 'Confirmar marcação'], ['link de agendamento', 'link de marcação'],
    ['Google Agenda', 'Google Calendar'],
    // palavras soltas do português de Portugal
    ['Aguardando', 'A aguardar'], ['aguardando', 'a aguardar'],
    ['senhas', 'palavras-passe'], ['senha', 'palavra-passe'], ['Senha', 'Palavra-passe'],
    ['Salvar', 'Guardar'], ['salvar', 'guardar'], ['comprovantes', 'comprovativos'], ['comprovante', 'comprovativo'],
    ['cupons', 'cupões'], ['cupom', 'cupão'], ['Cupom', 'Cupão'], ['Agende', 'Marque'], ['agende', 'marque'],
    ['sua chave Pix', 'o seu número MB WAY'], ['Sua chave Pix', 'O seu número MB WAY'], ['a chave Pix', 'o número MB WAY'],
    ['da chave Pix', 'do número MB WAY'], ['na chave Pix', 'no número MB WAY'], ['uma chave Pix', 'um número MB WAY'],
    ['chave Pix', 'número MB WAY'], ['Chave Pix', 'Número MB WAY'], ['chave do Pix', 'número MB WAY'],
    ['Pix copia e cola', 'MB WAY'], [' com DDD', ''], ['(com DDD)', ''], ['R$ ', '€ '], ['R$', '€'],
    ['celulares', 'telemóveis'], ['Celulares', 'Telemóveis'], ['celular', 'telemóvel'], ['Celular', 'Telemóvel'],
    ['cadastros', 'registos'], ['Cadastros', 'Registos'], ['cadastro', 'registo'], ['Cadastro', 'Registo'],
    ['cadastrar', 'registar'], ['Cadastrar', 'Registar'], ['cadastre', 'registe'], ['Cadastre', 'Registe'],
    ['cadastrada', 'registada'], ['cadastradas', 'registadas'], ['cadastrado', 'registado'], ['cadastrados', 'registados'],
    ['registros', 'registos'], ['Registros', 'Registos'], ['registro', 'registo'], ['Registro', 'Registo'],
    ['contatos', 'contactos'], ['Contatos', 'Contactos'], ['contato', 'contacto'], ['Contato', 'Contacto'],
    ['usuários', 'utilizadores'], ['usuário', 'utilizador'], ['Usuário', 'Utilizador'],
    ['equipe', 'equipa'], ['Equipe', 'Equipa'], ['estoque', 'stock'], ['Estoque', 'Stock'],
    ['arquivos', 'ficheiros'], ['arquivo', 'ficheiro'], ['Arquivo', 'Ficheiro'],
    ['planilhas', 'folhas de cálculo'], ['planilha', 'folha de cálculo'], ['Planilha', 'Folha de cálculo'],
    ['baixar', 'descarregar'], ['Baixar', 'Descarregar'],
    ['cílios', 'pestanas'], ['Cílios', 'Pestanas'], ['esmaltes', 'vernizes'], ['esmalte', 'verniz'], ['Esmalte', 'Verniz'],
    ['Oi!', 'Olá!'], ['Oi,', 'Olá,'], ['Agendar', 'Marcar'], ['agendar', 'marcar'], ['Agendado', 'Marcado'], ['agendado', 'marcado'], ['agendada', 'marcada'],
    ['CPF', 'NIF'], ['Pix', 'MB WAY'], ['PIX', 'MB WAY'],
  ];
  const RE_PT = PALAVRAS_PT.map(([de, para]) => [new RegExp(`${/^[\p{L}\d]/u.test(de) ? '(?<![\\p{L}\\d])' : ''}${de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/[\p{L}]$/u.test(de) ? '(?![\\p{L}])' : ''}`, 'gu'), para]);
  const traduzirTexto = (t) => { for (const [re, para] of RE_PT) t = t.replace(re, para); return t; };
  const PULAR = /^(TEXTAREA|INPUT|SCRIPT|STYLE|CODE|PRE)$/;
  function traduzirPT(raiz) {
    if (PAIS !== 'PT' || !raiz) return;
    const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = raiz; n; n = andar.nextNode()) {
      if (n.nodeType === 1) {
        if (PULAR.test(n.tagName) || n.closest('[data-sem-traducao]')) {
          if (n.tagName === 'INPUT' && n.placeholder) n.placeholder = traduzirTexto(n.placeholder);
          continue;
        }
        for (const a of ['placeholder', 'title', 'aria-label']) if (n.hasAttribute(a)) { const v = n.getAttribute(a), t = traduzirTexto(v); if (t !== v) n.setAttribute(a, t); }
        if (n.tagName === 'A' && linkCliente() && /wa\.me|whatsapp\.com/.test(n.href) && /[?&]text=/.test(n.href)) {   // mensagem pronta do WhatsApp
          try { const u = new URL(n.href), v = u.searchParams.get('text'), t = traduzirTexto(v || ''); if (v && t !== v) { u.searchParams.set('text', t); n.href = u.toString(); } } catch (e) {}
        }
      } else if (n.parentElement && !PULAR.test(n.parentElement.tagName) && !n.parentElement.closest('[data-sem-traducao]')) {
        const t = traduzirTexto(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t;
      }
    }
  }
  let observador = null;
  // definirPais(fuso): chamado quando o studio carrega (app e link de marcação).
  function definirPais(fuso) {
    PAIS = paisDoFuso(fuso);
    document.documentElement.lang = PAIS === 'PT' ? 'pt-PT' : 'pt-BR';
    if (PAIS !== 'PT') { if (observador) { observador.disconnect(); observador = null; } return PAIS; }
    Object.assign(MODELOS, MODELOS_PT);
    if (!window.__confirmPT) {   // janelinhas "Cancelar esta marcação?" também no português de lá
      window.__confirmPT = true;
      const c = window.confirm.bind(window), a = window.alert.bind(window);
      window.confirm = (m) => c(PAIS === 'PT' ? traduzirTexto(String(m ?? '')) : m);
      window.alert = (m) => a(PAIS === 'PT' ? traduzirTexto(String(m ?? '')) : m);
    }
    traduzirPT(document.body);
    if (!observador && window.MutationObserver) {
      observador = new MutationObserver(ms => { for (const m of ms) {
        if (m.type === 'characterData') traduzirPT(m.target.parentElement); else m.addedNodes.forEach(x => traduzirPT(x.nodeType === 3 ? x.parentElement : x));
      } });
      observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    return PAIS;
  }
  // mensagens padrão no português de Portugal (o studio pode editar em WhatsApp → Modelos)
  const MODELOS_PT = {
    confirmacao: 'Olá, {nome}! ✨ A sua marcação está confirmada:\n\n💅 *{servico}*\n📅 {dia}, às {hora}\n\nSe tiver algum imprevisto, avise-me por aqui. Até lá! 💖\n_{studio}_',
    lembrete: 'Olá, {nome}! Só para lembrar a sua marcação de *{servico}* amanhã ({data}) às {hora}. Posso confirmar? É só responder aqui 😊',
    lembrete_dia: 'Olá, {nome}! Espero por si hoje às {hora} para o seu *{servico}* 💖',
    pos: 'Olá, {nome}! Obrigada pela visita de hoje 💖 Espero que tenha adorado o resultado! Se puder, identifique-me no Instagram {instagram} ✨',
    aniversario: 'Feliz aniversário, {nome}! 🎉🎂 Que este novo ano seja lindo e cheio de coisas boas. Obrigada por fazer parte do {studio} 💖{vale}',
    retorno: 'Olá, {nome}! Está na altura de renovar o seu *{servico}* ✨ Quer que reserve um horário? Marque aqui: {link}',
  };

  // window.DB: "publica" a caixa de ferramentas para os outros arquivos.
  // Tudo que estiver nesta lista pode ser usado lá fora como DB.toast(...),
  // DB.moeda(...), DB.sb... Uma função criada aqui dentro, mas que não fosse
  // colocada nesta lista, continuaria "trancada" dentro da IIFE.
  window.DB = { pais, definirPais, traduzirPT, contatosSuportado, escolherContatos, campoDuracao, ligarDuracao, DUR_MAX, urlSegura, cssUrl, corSegura, MODELOS, textoVale, idade, aniversarioHoje, aniversarioMes, VERSAO, foneLimpo, isoLocal, CATEGORIAS, duracaoTxt, sb, $, $$, esc, moeda, soNumeros, foneWa, foneBonito, linkWa, hojeISO, dataBR, horaBR,
    diasAte, slugify, gerarSenha, toast, erroPt, carregando, sessaoAtual, meuPerfil, exigirLogin,
    sair, funcao, aplicarCores, C };
})();
