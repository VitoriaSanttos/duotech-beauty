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
  // (as vagas de fundadora esgotaram em 07/10: teste de 15 dias)
  const TESTE_DIAS = 15;

  const C = window.CONFIG || {};
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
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
  ['#cAt', '#cVal', '#cFal'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', calcular); });
  calcular();

  $('#ano').textContent = new Date().getFullYear();
  const q = new URLSearchParams(location.search);
  // indicação de outra profissional (?indica=endereco-do-studio): guarda para o formulário, mesmo se ela voltar depois
  let indica = (q.get('indica') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 50);
  try { if (indica) localStorage.setItem('duo_indica', indica); else indica = localStorage.getItem('duo_indica') || ''; } catch (e) {}
  const pagina = document.body.dataset.pagina || '';   // páginas por nicho: /cabeleireiras, /lash
  const origem = indica ? 'indica:' + indica : (q.get('origem') || q.get('utm_source') || (pagina ? 'pagina-' + pagina : '') || (document.referrer.includes('instagram') ? 'instagram' : '') || null);

  // ---------- oferta, preços e contato (ao vivo do sistema) ----------
  let WA = C.SUPORTE_WHATSAPP || '';
  (async () => {
    try {
      const { data: d, error } = await sb.rpc('pagina_publica');
      if (error || !d) throw error;
      if (d.whatsapp) WA = d.whatsapp;
      if (d.basico) $('#precoBasico').innerHTML = `${precoHtml(d.basico.preco)}<span>/mês</span>`;
      if (d.pro) $('#precoPro').innerHTML = `${precoHtml(d.pro.preco)}<span>/mês</span>`;
      if (d.diamante) {
        $('#precoDiamante').innerHTML = `${precoHtml(d.diamante.preco)}<span>/mês</span>`;
        if (d.diamante.liberado) { $('#proSelo').textContent = 'Tudo no automático'; $('#proSelo').classList.remove('cinza'); $('#proBtn').textContent = `Testar ${TESTE_DIAS} dias grátis`; }
      }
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
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } }), { threshold: .12 });
    $$('.dor, .rec, .passos li, .plano, .difer, .faq details, .form-cap').forEach(el => { el.classList.add('anima'); io.observe(el); });
  }

  // ---------- formulário ----------
  const escolha = {};
  // página de nicho: a área já vem marcada no formulário
  const areaPg = document.body.dataset.area;
  if (areaPg) { const b = document.querySelector(`#lArea button[data-v="${areaPg}"]`); if (b) { b.classList.add('on'); escolha['#lArea'] = areaPg; } }
  ['#lArea', '#lComo'].forEach(sel => $(sel).addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b));
    escolha[sel] = b.dataset.v;
  }));
  $('#lWa').addEventListener('input', (ev) => {
    const n = soNum(ev.target.value).slice(0, 11);
    ev.target.value = n.length > 6 ? `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : n.length > 2 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : n;
  });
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
