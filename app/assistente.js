// =====================================================================
//  Assistente IA (plano Diamante) — resumo do mês, legendas para posts,
//  respostas para as clientes e ideias de promoção.            (1.13)
//  A IA roda na função "assistente" (Supabase); aqui é só a tela.
// =====================================================================
(function () {
  const D = window.DB;
  const { $, $$, esc, toast, carregando, funcao } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.assistente = { titulo: 'Assistente IA', fn: pagina };

  const ABAS = [
    ['ajuda', 'bi-question-circle', 'Tirar dúvida'],
    ['resumo', 'bi-graph-up-arrow', 'Resumo do mês'],
    ['legenda', 'bi-instagram', 'Legenda para post'],
    ['resposta', 'bi-chat-heart', 'Responder cliente'],
    ['promocao', 'bi-megaphone', 'Ideia de promoção'],
  ];
  let aba = 'resumo';
  let conversa = [];   // Tirar dúvida: [{ papel: 'eu' | 'ia', texto }]
  const SUGESTOES = ['Como bloqueio um dia de folga?', 'Como cobro o sinal pelo Pix?', 'Como vendo um pacote de sessões?',
    'Como lanço uma despesa?', 'Como ligo a tolerância de atraso?', 'Por que meu celular não toca?'];

  async function pagina(box, app) {
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    if (q.get('aba') && ABAS.some(a => a[0] === q.get('aba'))) aba = q.get('aba');
    if (!app.temRecurso('ia') && app.eu.tipo !== 'super') {
      box.innerHTML = app.travado('ia');
      return;
    }
    box.innerHTML = `
      <div class="card-db ia-topo">
        <div class="d-flex align-items-center gap-3">
          <div class="ia-ic"><i class="bi bi-stars"></i></div>
          <div><b style="color:var(--plum)">Sua assistente de negócios</b>
            <div class="muted small">Ela conhece seus serviços, preços e números, e tira suas dúvidas sobre o sistema 💖</div></div>
        </div>
      </div>
      <div class="filtros mb-3" id="iaAbas">${ABAS.map(([k, ic, n]) => `<button data-a="${k}"><i class="bi ${ic} me-1"></i>${n}</button>`).join('')}</div>
      <div id="iaForm"></div>
      <div id="iaSaida"></div>`;
    $('#iaAbas').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { aba = b.dataset.a; desenhar(app); } };
    desenhar(app);
  }

  function desenhar(app) {
    $$('#iaAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    $('#iaSaida').innerHTML = '';
    const f = $('#iaForm');
    if (aba === 'ajuda') return desenharAjuda(app, f);
    const botao = (txt) => `<button class="btn btn-rose" id="iaIr"><i class="bi bi-stars me-1"></i>${txt}</button>`;
    if (aba === 'resumo') {
      f.innerHTML = `<div class="card-db"><p class="mb-3">Um resumo de como está o seu mês: faturamento, serviços que mais saíram, comparação com o mês passado e 3 ações para esta semana.</p>${botao('Gerar resumo do mês')}</div>`;
    } else if (aba === 'legenda') {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">Sobre o que é o post?</label>
        <textarea class="form-control mb-3" id="iaTema" rows="2" maxlength="400" placeholder="Ex.: antes e depois de brow lamination; vagas abertas para sábado; cuidados depois do alongamento de cílios"></textarea>
        <label class="form-label">Formato</label>
        <div class="filtros mb-3" id="iaFormato">${['post', 'carrossel', 'reels', 'story'].map((k, i) => `<button type="button" data-f="${k}" class="${i ? '' : 'ativo'}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
        ${botao('Criar legenda')}</div>`;
      $('#iaFormato').onclick = (ev) => { const b = ev.target.closest('button'); if (b) $$('#iaFormato button').forEach(x => x.classList.toggle('ativo', x === b)); };
    } else if (aba === 'resposta') {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">Cole a mensagem da cliente</label>
        <textarea class="form-control mb-3" id="iaMsg" rows="3" maxlength="1200" placeholder="Ex.: Oi! Quanto tá a sobrancelha com henna? Tem horário sábado?"></textarea>
        ${botao('Sugerir resposta')}</div>`;
    } else {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">O que você quer com a promoção?</label>
        <input class="form-control mb-3" id="iaObj" maxlength="300" placeholder="Ex.: encher as terças e quartas; trazer clientes novas; vender pacotes">
        ${botao('Pedir ideias')}</div>`;
    }
    $('#iaIr').onclick = () => gerar(app);
  }

  // ---------- Tirar dúvida (1.37): chat que conhece o manual do sistema ----------
  const SUPORTE = () => (window.CONFIG && window.CONFIG.SUPORTE_WHATSAPP) || '';
  function formatarAjuda(txt) {
    // [[#rota|Nome]] vira botão para a tela; [[suporte]] vira botão do WhatsApp da DuoTech
    const atalhos = [];
    let s = String(txt || '').replace(/\[\[(#[a-z_]+(?:\?aba=[a-z_]+)?)\|([^\]\n]{1,40})\]\]/g, (_, rota, nome) => { atalhos.push([rota, nome]); return ''; });
    let suporte = false;
    s = s.replace(/\[\[suporte\]\]/gi, () => { suporte = true; return ''; }).trim();
    const html = esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
    const ult = [...conversa].reverse().find(m => m.papel === 'eu');
    const bts = atalhos.slice(0, 2).map(([r, n]) => `<a class="btn btn-soft btn-sm" href="${esc(r)}"><i class="bi bi-arrow-right-circle me-1"></i>${esc(n)}</a>`).join('')
      + (suporte && SUPORTE() ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${D.linkWa(SUPORTE(), `Olá! Tenho uma dúvida no DuoTech Beauty: ${ult ? ult.texto : ''}`)}"><i class="bi bi-whatsapp me-1"></i>Falar com o suporte</a>` : '');
    return html + (bts ? `<div class="d-flex flex-wrap gap-2 mt-2">${bts}</div>` : '');
  }
  function desenharAjuda(app, f) {
    f.innerHTML = `<div class="card-db">
      <div class="ia-chat ajuda-chat" id="ajChat"></div>
      <div class="d-flex flex-wrap gap-2 mt-2" id="ajSug">${SUGESTOES.map(s => `<button type="button" class="chip-sug">${esc(s)}</button>`).join('')}</div>
      <form class="d-flex gap-2 mt-2" id="ajForm">
        <input class="form-control" id="ajTxt" maxlength="600" placeholder="Escreva sua dúvida sobre o sistema" autocomplete="off">
        <button class="btn btn-rose" id="ajEnviar" aria-label="Enviar"><i class="bi bi-send"></i></button>
      </form>
      <div class="d-flex justify-content-between align-items-center mt-2">
        <span class="muted small" id="ajRestam"></span>
        <button type="button" class="btn btn-link btn-sm text-decoration-none p-0" id="ajLimpar">Nova conversa</button>
      </div></div>`;
    const chat = $('#ajChat');
    const pintar = () => {
      chat.innerHTML = conversa.length ? conversa.map(m => `<div class="ia-msg ${m.papel === 'eu' ? 'cliente' : 'ia'}">${m.papel === 'eu' ? esc(m.texto) : formatarAjuda(m.texto)}</div>`).join('')
        : `<div class="ia-msg ia">Oi! 💖 Sou a ajuda do DuoTech Beauty. Pergunte do seu jeito como fazer qualquer coisa no sistema, que eu te mostro o caminho.</div>`;
      $('#ajSug').classList.toggle('d-none', conversa.length > 0);
      chat.scrollTop = chat.scrollHeight;
    };
    const enviar = async (texto) => {
      texto = String(texto || '').trim(); if (!texto) return;
      const historico = conversa.slice(-10);
      conversa.push({ papel: 'eu', texto }); $('#ajTxt').value = ''; pintar();
      chat.insertAdjacentHTML('beforeend', '<div class="ia-msg ia" id="ajPensando"><span class="spinner-border spinner-border-sm me-1"></span>Pensando...</div>');
      chat.scrollTop = chat.scrollHeight;
      const btn = $('#ajEnviar'); carregando(btn, true, '');
      try {
        const corpo = { acao: 'ajuda', pergunta: texto, historico };
        if (app.eu.tipo === 'super') corpo.empresa_id = app.empresa.id;
        const r = await funcao('assistente', corpo);
        conversa.push({ papel: 'ia', texto: r.texto });
        if (r.restam != null) $('#ajRestam').textContent = `${r.restam} pergunta(s) restantes hoje`;
      } catch (e) {
        conversa.push({ papel: 'ia', texto: `${e.message || 'Não consegui responder agora.'}\n[[suporte]]` });
      }
      carregando(btn, false); pintar(); $('#ajTxt').focus();
    };
    $('#ajForm').onsubmit = (ev) => { ev.preventDefault(); enviar($('#ajTxt').value); };
    $('#ajSug').onclick = (ev) => { const b = ev.target.closest('button'); if (b) enviar(b.textContent); };
    $('#ajLimpar').onclick = () => { conversa = []; pintar(); };
    chat.onclick = (ev) => { if (ev.target.closest('a[href^="#"]')) window.scrollTo(0, 0); };
    pintar();
  }

  async function gerar(app) {
    const corpo = { acao: aba };
    if (aba === 'legenda') { corpo.tema = $('#iaTema').value; corpo.formato = $('#iaFormato .ativo')?.dataset.f; if (!corpo.tema.trim()) return toast('Conte o tema do post.', 'info'); }
    if (aba === 'resposta') { corpo.mensagem = $('#iaMsg').value; if (!corpo.mensagem.trim()) return toast('Cole a mensagem da cliente.', 'info'); }
    if (aba === 'promocao') corpo.objetivo = $('#iaObj').value;
    if (app.eu.tipo === 'super') corpo.empresa_id = app.empresa.id;
    const btn = $('#iaIr'); carregando(btn, true, 'Pensando...');
    $('#iaSaida').innerHTML = '<div class="card-db"><div class="esqueleto" style="height:140px"></div></div>';
    try {
      const r = await funcao('assistente', corpo);
      $('#iaSaida').innerHTML = `<div class="card-db ia-resposta">
        <div class="ia-texto">${esc(r.texto).replace(/\*([^*\n]+)\*/g, '<b>$1</b>')}</div>
        <div class="d-flex flex-wrap gap-2 align-items-center mt-3">
          <button class="btn btn-rose btn-sm" id="iaCopiar"><i class="bi bi-clipboard me-1"></i>Copiar</button>
          <button class="btn btn-ghost btn-sm" id="iaDeNovo"><i class="bi bi-arrow-repeat me-1"></i>Gerar outra</button>
          <span class="muted small ms-auto">${r.restam} pedido(s) restantes hoje</span>
        </div></div>`;
      $('#iaCopiar').onclick = async () => {
        try { await navigator.clipboard.writeText(r.texto); toast('Copiado! 💖', 'ok'); } catch (e) { prompt('Copie o texto:', r.texto); }
      };
      $('#iaDeNovo').onclick = () => gerar(app);
    } catch (e) {
      $('#iaSaida').innerHTML = `<div class="card-db vazio"><i class="bi bi-emoji-frown"></i>${esc(e.message)}</div>`;
    }
    carregando(btn, false);
  }
})();
