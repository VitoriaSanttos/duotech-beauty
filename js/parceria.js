// =====================================================================
//  DuoTech Beauty — página da parceria (/parceria/)
// =====================================================================
// - lê o endereço para personalizar: ?nome=Camila&c=5&b=30 dias grátis
//   (o link pronto sai do /super → Parcerias);
// - busca os preços dos planos ao vivo (pagina_publica), com reserva fixa;
// - calculadora: alunas × preço do plano × comissão = quanto ela ganha.
(function () {
  const $ = (s) => document.querySelector(s);
  const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const q = new URLSearchParams(location.search);
  const nome = (q.get('nome') || '').trim().slice(0, 60);
  const pct = Math.min(50, Math.max(1, Number(q.get('c')) || 5));
  const beneficio = (q.get('b') || '').trim().slice(0, 80);
  const primeiro = nome.split(/\s+/)[0];

  // textContent (e não innerHTML): o nome vem do endereço, então nunca vira código.
  if (nome) $('#pcPara').textContent = `Proposta de parceria para ${nome}`;
  document.querySelectorAll('.pc-pct').forEach(e => { e.textContent = pct + '%'; });
  if (beneficio) {
    const li = $('#pcBeneficio'); li.textContent = 'Benefício exclusivo por terem feito o seu curso: ';
    const b = document.createElement('b'); b.textContent = beneficio; li.appendChild(b);
  }

  // preços: reserva fixa até o banco responder (ou se ele não responder)
  const precos = { basico: 24.9, pro: 49.9, diamante: 79.9 };
  let plano = 'pro';
  const calcular = () => {
    const n = Number($('#pcQtd').value), mes = n * precos[plano] * pct / 100;
    $('#pcQtdTxt').textContent = n;
    $('#pcMes').textContent = moeda(mes);
    $('#pcAno').textContent = moeda(mes * 12);
    $('#pcConta').textContent = `${n} ${n === 1 ? 'aluna' : 'alunas'} × ${moeda(precos[plano])} × ${pct}% = ${moeda(mes)} por mês.`;
  };
  $('#pcQtd').addEventListener('input', calcular);
  document.querySelectorAll('[data-plano]').forEach(b => b.addEventListener('click', () => {
    plano = b.dataset.plano;
    document.querySelectorAll('[data-plano]').forEach(x => { x.classList.toggle('ativo', x === b); x.setAttribute('aria-checked', x === b); });
    calcular();
  }));
  const mostrarPrecos = () => {
    $('#pcPrBasico').textContent = moeda(precos.basico);
    $('#pcPrPro').textContent = moeda(precos.pro);
    $('#pcPrDiamante').textContent = moeda(precos.diamante);
    calcular();
  };
  mostrarPrecos();

  const C = window.CONFIG || {};
  let wa = C.SUPORTE_WHATSAPP || '5516992908583';
  const montarWa = () => {
    const txt = `Oi, Vitória! Vi a proposta de parceria do DuoTech Beauty${primeiro ? ` (sou a ${primeiro})` : ''} e quero ser parceira 💖`;
    $('#pcWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(txt)}`;
  };
  montarWa();

  try {
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    sb.rpc('pagina_publica').then(({ data: d }) => {
      if (!d) return;
      ['basico', 'pro', 'diamante'].forEach(k => { if (d[k] && Number(d[k].preco) > 0) precos[k] = Number(d[k].preco); });
      if (d.whatsapp) { wa = String(d.whatsapp).replace(/\D/g, ''); montarWa(); }
      mostrarPrecos();
    });
  } catch (e) { /* sem conexão: fica com os preços de reserva */ }
})();
