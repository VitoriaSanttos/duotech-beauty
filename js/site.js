/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É o "cérebro" do SITE DE VENDAS do DuoTech Beauty (a página que quem ainda
 * não é cliente vê): a página inicial (index.html) e as páginas por nicho
 * (/cabeleireiras e /lash). Ele:
 * - busca no banco os preços dos planos e a oferta de Fundadora "ao vivo";
 * - faz a calculadora "quanto as faltas te custam";
 * - anima a página ao rolar (topo com sombra, barra fixa no celular);
 * - envia o formulário "Quero meu teste grátis" (vira um "lead" no banco,
 *   que a equipe DuoTech vê no painel /super).
 *
 * Diferente do painel, esta página NÃO carrega o js/base.js (para ficar leve),
 * por isso recria aqui algumas ferramentas pequenas ($, moeda, linkWa...).
 * Usa só o js/config.js e a biblioteca do Supabase.
 *
 * Conceitos que você aprende aqui:
 * - IIFE (function () { ... })(): bloco que roda sozinho e protege as variáveis.
 * - async/await dentro de uma IIFE assíncrona: (async () => { ... })().
 * - sb.rpc('funcao', {...}): chama uma função SQL do banco. É o jeito seguro
 *   de deixar um VISITANTE (sem login) fazer algo controlado, como ler os
 *   preços ou se cadastrar, sem dar acesso direto às tabelas.
 * - URLSearchParams: lê os "?algo=valor" do endereço da página.
 * - IntersectionObserver: avisa quando um elemento aparece na tela.
 * - Desestruturação de array: const [r, c] = '49.90'.split('.') -> r='49', c='90'.
 */

// 1.40 · domínio próprio: quem abrir pelo endereço antigo (…workers.dev) vai para o novo, mesma página
(function () {
  const NOVO = 'beauty.duotechsistem.com.br';
  if (location.hostname.endsWith('.workers.dev') && location.hostname !== NOVO) {
    location.replace('https://' + NOVO + location.pathname + location.search + location.hash);
  }
})();
// =====================================================================
//  DuoTech Beauty — página de lançamento: oferta ao vivo + formulário
// =====================================================================
(function () {
  // Dias de teste grátis mostrados nos textos montados por este script.
  // (as vagas de fundadora esgotaram em 07/10; desde 17/11/2026 o teste é de 7 dias)
  const TESTE_DIAS = 7;

  // Conexão com o banco. persistSession: false porque aqui ninguém faz login:
  // é só uma visitante olhando a página.
  const C = window.CONFIG || {};
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  // Ferramentas pequenas (versões simples das que existem no js/base.js).
  // precoHtml(49.9) monta "R$ 49,90" com o "R$" pequenininho (tag <small>).
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const soNum = (s) => String(s || '').replace(/\D/g, '');
  const precoHtml = (v) => { const [r, c] = Number(v).toFixed(2).split('.'); return `<small>R$</small>${Number(r).toLocaleString('pt-BR')},${c}`; };
  const linkWa = (tel, txt) => { let n = soNum(tel); if (n.length <= 11) n = '55' + n; return `https://wa.me/${n}?text=${encodeURIComponent(txt)}`; };
  const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('ver'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('ver'), 3500); };

  // calculadora "quanto as faltas te custam" (conta ilustrativa, só na tela)
  const PRECO_PRO = 49.90;
  const reais = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  // calcular(): lê os 3 controles (atendimentos por semana, valor médio, faltas
  // por semana) e mostra quanto ela perde por mês com faltas.
  // Conta: faltas x valor x 52 semanas / 12 meses = perda mensal.
  // Supõe (de forma ilustrativa) que lembretes evitam metade das faltas.
  // Se o "ganho" passar do preço do Pro, a frase diz que o plano "se paga".
  function calcular() {
    if (!$('#cAt')) return;
    const at = Number($('#cAt').value), val = Number($('#cVal').value);
    const fal = Math.min(Number($('#cFal').value), at);
    const perde = fal * val * 52 / 12, ganha = perde / 2;
    $('#cAtV').textContent = at; $('#cValV').textContent = reais(val); $('#cFalV').textContent = fal;
    $('#cPerde').textContent = reais(perde); $('#cAno').textContent = `${reais(perde * 12)} em um ano`;
    $('#cGanha').textContent = reais(ganha);
    $('#cPaga').innerHTML = ganha >= PRECO_PRO
      ? `O Pro custa ${moeda(PRECO_PRO)}. <b>Ele se paga ${ganha >= PRECO_PRO * 2 ? `${Math.floor(ganha / PRECO_PRO)} vezes` : 'sozinho'}.</b>`
      : `Uma falta evitada por mês já paga quase todo o Pro (${moeda(PRECO_PRO)}).`;
  }
  // Recalcula a cada movimento dos controles ('input'), e uma vez ao abrir.
  ['#cAt', '#cVal', '#cFal'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', calcular); });
  calcular();

  $('#ano').textContent = new Date().getFullYear();
  const q = new URLSearchParams(location.search);
  // indicação de outra profissional (?indica=endereco-do-studio): guarda para o formulário, mesmo se ela voltar depois
  let indica = (q.get('indica') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 50);
  // localStorage guarda a indicação no navegador: se a pessoa abrir o link da
  // amiga hoje e só se cadastrar semana que vem, a indicação não se perde.
  try { if (indica) localStorage.setItem('duo_indica', indica); else indica = localStorage.getItem('duo_indica') || ''; } catch (e) {}
  const pagina = document.body.dataset.pagina || '';   // páginas por nicho: /cabeleireiras, /lash
  // origem: de onde a pessoa veio (indicação, campanha ?origem=, página de
  // nicho ou Instagram). Vai junto com o cadastro para saber qual divulgação
  // está trazendo mais clientes. O || vai tentando a próxima opção.
  const origem = indica ? 'indica:' + indica : (q.get('origem') || q.get('utm_source') || (pagina ? 'pagina-' + pagina : '') || (document.referrer.includes('instagram') ? 'instagram' : '') || null);

  // 1.62 · botões "Testar grátis" levam ao cadastro automático (/comecar), levando junto a origem do anúncio
  $$('a[data-comecar]').forEach(a => { const u = new URLSearchParams(location.search); if (origem && !u.get('origem') && !u.get('indica')) u.set('origem', origem); const t = u.toString(); a.href = '/comecar/' + (t ? '?' + t : ''); });

  // ---------- oferta, preços e contato (ao vivo do sistema) ----------
  // Por que buscar preços "ao vivo" em vez de escrever no HTML? Para a equipe
  // DuoTech mudar preço ou oferta no painel /super e a página atualizar na
  // hora, sem precisar publicar o site de novo.
  let WA = C.SUPORTE_WHATSAPP || '';
  // (async () => { ... })(): função assíncrona que roda na hora, para poder
  // usar "await" sem travar o resto da página enquanto o banco responde.
  (async () => {
    try {
      // pagina_publica: função SQL que devolve preços dos planos (basico, pro,
      // diamante), a oferta de Fundadora, o WhatsApp e o studio de demonstração.
      // { data: d } = pega "data" e chama de "d" (renomear na desestruturação).
      const { data: d, error } = await sb.rpc('pagina_publica');
      if (error || !d) throw error;
      if (d.whatsapp) WA = d.whatsapp;
      if (d.basico) $('#precoBasico').innerHTML = `${precoHtml(d.basico.preco)}<span>/mês</span>`;
      if (d.pro) $('#precoPro').innerHTML = `${precoHtml(d.pro.preco)}<span>/mês</span>`;
      if (d.diamante) {
        $('#precoDiamante').innerHTML = `${precoHtml(d.diamante.preco)}<span>/mês</span>`;
        if (d.diamante.liberado) { $('#proSelo').textContent = 'Tudo no automático'; $('#proSelo').classList.remove('cinza'); $('#proBtn').textContent = `Testar ${TESTE_DIAS} dias grátis`; }
      }
      // Pro + Equipe (id "dupla"): preço vem do banco, se a função já mandar
      if (d.dupla && $('#precoDupla')) $('#precoDupla').innerHTML = `${precoHtml(d.dupla.preco)}<span>/mês</span>`;
      // OFERTA DE FUNDADORA (regra de negócio): as primeiras clientes ganham
      // o Pro com preço especial, por alguns meses (o.meses) ou "travado para
      // sempre" (quando não há meses). Há um número limitado de vagas
      // (o.vagas_restantes). Se o preço da oferta for menor que o normal
      // ("desconto"), o preço normal aparece riscado (<s>). Quando as vagas
      // acabam, o banco para de mandar "oferta" e cai no "else" lá embaixo.
      const o = d.oferta;
      if (o && d.pro) {
        const vagas = o.vagas_restantes === 1 ? 'resta 1 vaga' : `restam ${o.vagas_restantes} vagas`;
        const quando = o.meses ? `nos ${o.meses} primeiros meses` : 'para sempre';
        const desconto = Number(o.preco) < Number(d.pro.preco);
        $('#seloLanc').innerHTML = `<i class="bi bi-gem"></i> Fundadora: Pro por ${moeda(o.preco)}/mês ${desconto ? quando : 'travado para sempre'} · ${vagas}`;
        if (desconto) $('#precoPro').innerHTML = `<s>${moeda(d.pro.preco)}</s>${precoHtml(o.preco)}<span>/mês</span>`;
        $('#ofertaTxt').innerHTML = `<b>Fundadora:</b> ${moeda(o.preco)}/mês ${desconto ? quando : 'travado para sempre'}${o.preco_diamante && d.diamante ? ` + Diamante por ${moeda(o.preco_diamante)} quando lançar` : ''}. <b>${vagas}.</b>`;
        $('#ofertaTxt').classList.remove('d-none');
        if (o.preco_diamante && d.diamante && Number(o.preco_diamante) < Number(d.diamante.preco)) {
          $('#ofertaDiam').innerHTML = `<b>Fundadora:</b> ${moeda(o.preco_diamante)}/mês ${quando}`; $('#ofertaDiam').classList.remove('d-none');
        }
        $('#planoSelo').textContent = `Fundadora · ${vagas}`; $('#planoSelo').classList.add('ouro');
        $('#capOferta').textContent = `e a vaga de Fundadora`;
        $('#barraPreco').textContent = `Pro por ${moeda(o.preco)}/mês ${desconto ? quando : 'travado'}`; $('#barraSub').textContent = `${vagas} · ${TESTE_DIAS} dias grátis`;
      } else {
        if (!pagina) $('#seloLanc').innerHTML = `<i class="bi bi-stars"></i> Teste ${TESTE_DIAS} dias grátis, sem cartão`;
      }
      if (indica) $('#seloLanc').innerHTML = `<i class="bi bi-gift"></i> Uma amiga te indicou 💖 Teste ${TESTE_DIAS} dias grátis`;
      if (d.demo_slug) { const b = $('#btnDemo'); b.href = '/' + encodeURIComponent(d.demo_slug); b.classList.remove('d-none'); }
    } catch (e) { /* sem conexão: a página continua com os textos padrão */ }
    // Com ou sem internet, liga os botões de WhatsApp (com a mensagem pronta).
    if (WA) {
      const txt = `Olá! Vi a página do DuoTech Beauty e quero testar ${TESTE_DIAS} dias grátis 💖`;
      [['#btnWaDireto', txt], ['#rodWa', txt]].forEach(([s, t]) => { const a = $(s); a.href = linkWa(WA, t); a.classList.remove('d-none'); });
    }
  })();

  // ---------- topo com sombra, barra fixa no celular, animação ao rolar ----------
  const aoRolar = () => {
    $('#topo').classList.toggle('rolou', scrollY > 10);
    const form = $('#quero').getBoundingClientRect();
    $('#barraCta').classList.toggle('ver', scrollY > 500 && (form.top > innerHeight || form.bottom < 0));
  };
  addEventListener('scroll', aoRolar, { passive: true }); aoRolar();
  // { passive: true } avisa o navegador que não vamos travar a rolagem
  // (deixa o scroll mais suave no celular).
  // Animação ao rolar: cada bloco começa "escondido" (classe anima) e, quando
  // 12% dele aparece na tela (threshold .12), ganha a classe "visto" e surge.
  // unobserve: depois de aparecer uma vez, para de vigiar aquele bloco.
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } }), { threshold: .12 });
    $$('.dor, .rec, .passos li, .plano, .difer, .faq details, .form-cap').forEach(el => { el.classList.add('anima'); io.observe(el); });
  }

  // ---------- formulário ----------
  // escolha: guarda os botões marcados no formulário ("Sua área" e "Como
  // agenda hoje"). Ex.: { '#lArea': 'cilios', '#lComo': 'caderno' }.
  const escolha = {};
  // página de nicho: a área já vem marcada no formulário
  const areaPg = document.body.dataset.area;
  if (areaPg) { const b = document.querySelector(`#lArea button[data-v="${areaPg}"]`); if (b) { b.classList.add('on'); escolha['#lArea'] = areaPg; } }
  // Um único "ouvinte" de clique no grupo inteiro: closest('button') descobre
  // qual botão foi tocado; ele fica "on" e os outros do grupo apagam.
  ['#lArea', '#lComo'].forEach(sel => $(sel).addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b));
    escolha[sel] = b.dataset.v;
  }));
  // Máscara do WhatsApp: enquanto ela digita, formata como (16) 99290-8583.
  $('#lWa').addEventListener('input', (ev) => {
    const n = soNum(ev.target.value).slice(0, 11);
    ev.target.value = n.length > 6 ? `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : n.length > 2 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : n;
  });
  // Envio do formulário "Quero meu teste grátis".
  // ev.preventDefault() impede o navegador de recarregar a página (o padrão
  // de um formulário); nós mesmos enviamos os dados pelo Supabase.
  // Passos: valida nome e WhatsApp -> desativa o botão -> chama a função SQL
  // registrar_lead (os parâmetros começam com p_) -> mostra a mensagem de
  // sucesso e o botão para continuar a conversa no WhatsApp.
  $('#formLead').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nome = $('#lNome').value.trim(), wa = soNum($('#lWa').value);
    $('#lNome').classList.toggle('erro', nome.length < 2); $('#lWa').classList.toggle('erro', wa.length < 10);
    if (nome.length < 2) return toast('Conte seu nome, por favor 💖');
    if (wa.length < 10) return toast('Informe seu WhatsApp com DDD.');
    const b = $('#lEnviar'); b.disabled = true; b.innerHTML = 'Enviando...';
    try {
      const { data, error } = await sb.rpc('registrar_lead', { p_nome: nome, p_whatsapp: wa, p_instagram: $('#lInsta').value || null,
        p_cidade: $('#lCidade').value || null, p_area: escolha['#lArea'] || null, p_como_agenda: escolha['#lComo'] || null,
        p_mensagem: $('#lMsg').value || null, p_origem: origem });
      if (error) throw error;
      if (data && data.erro) throw new Error(data.erro);
      $('#formCorpo').classList.add('d-none'); $('#formOk').classList.remove('d-none');
      if (WA) {
        const a = $('#btnWaOk'); a.classList.remove('d-none');
        a.href = linkWa(WA, `Olá! Sou a ${nome.split(' ')[0]}${$('#lInsta').value ? ` (${$('#lInsta').value})` : ''} e acabei de me cadastrar para testar o DuoTech Beauty 💖`);
      }
      $('#formOk').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) {
      toast(/fetch/i.test(e.message || '') ? 'Sem conexão. Tente de novo.' : (e.message || 'Não consegui enviar. Tente de novo.'));
      b.disabled = false; b.innerHTML = '<i class="bi bi-send"></i> Quero meu teste grátis';
    }
  });
})();
