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
    ['resumo', 'bi-graph-up-arrow', 'Resumo do mês'],
    ['legenda', 'bi-instagram', 'Legenda para post'],
    ['resposta', 'bi-chat-heart', 'Responder cliente'],
    ['promocao', 'bi-megaphone', 'Ideia de promoção'],
  ];
  let aba = 'resumo';

  async function pagina(box, app) {
    if (!app.temRecurso('ia') && app.eu.tipo !== 'super') {
      box.innerHTML = app.travado('ia');
      return;
    }
    box.innerHTML = `
      <div class="card-db ia-topo">
        <div class="d-flex align-items-center gap-3">
          <div class="ia-ic"><i class="bi bi-stars"></i></div>
          <div><b style="color:var(--plum)">Sua assistente de negócios</b>
            <div class="muted small">Ela conhece seus serviços, preços e números. Peça e copie o resultado 💖</div></div>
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
