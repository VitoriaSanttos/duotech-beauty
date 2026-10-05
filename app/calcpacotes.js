// =====================================================================
//  Calculadora de pacotes — a profissional informa o preço avulso e
//  recebe a sugestão de preço para pacotes de 3 a 10 sessões.   (1.12)
//  Aberta em todos os planos; vender o pacote na ficha é do Pro.
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast } = D;

  const SESSOES = [3, 4, 6, 8, 10];
  // desconto (%) por quantidade de sessões em cada estilo
  const ESTILOS = {
    leve:        { nome: 'Leve',        dica: 'Desconto pequeno: bom para quem tem a agenda cheia.', d: { 3: 5, 4: 8, 6: 12, 8: 15, 10: 18 } },
    equilibrado: { nome: 'Equilibrado', dica: 'O mais usado: a cliente sente a economia e você não perde margem.', d: { 3: 8, 4: 10, 6: 15, 8: 18, 10: 20 } },
    forte:       { nome: 'Forte',       dica: 'Desconto alto: bom para encher a agenda ou lançar um serviço novo.', d: { 3: 10, 4: 15, 6: 20, 8: 25, 10: 30 } },
  };
  const VALIDADES = [60, 90, 120, 180, 365];

  const ler = (k, padrao) => { try { return localStorage.getItem(k) || padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const estiloAtual = () => (ESTILOS[ler('duo_calc_estilo', '')] ? ler('duo_calc_estilo', '') : 'equilibrado');

  // arredonda o total do pacote para um valor "bonito" (de 5 em 5; de 1 em 1 nos serviços baratos)
  function redondo(v, avulso) {
    const passo = avulso >= 40 ? 5 : 1;
    return Math.max(passo, Math.round(v / passo) * passo);
  }

  // sugestão para n sessões: { n, desconto, total, porSessao, economia }
  function sugerir(avulso, n, estilo = estiloAtual()) {
    const pct = ESTILOS[estilo].d[n] ?? ESTILOS[estilo].d[SESSOES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))];
    const cheio = avulso * n;
    const total = redondo(cheio * (1 - pct / 100), avulso);
    return { n, desconto: Math.round((1 - total / cheio) * 100), total, porSessao: total / n, economia: cheio - total };
  }

  // quantas sessões indicar: o pacote que cobre uns 6 meses de retorno (ou 4 se o serviço não tem retorno)
  function indicado(diasRetorno) {
    if (!diasRetorno) return 4;
    const alvo = Math.round(180 / diasRetorno);
    return SESSOES.reduce((a, b) => (Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a));
  }

  // validade sugerida: tempo das sessões com folga de 50%
  function validade(n, diasRetorno) {
    const dias = (diasRetorno || 30) * n * 1.5;
    return VALIDADES.find(v => v >= dias) || 365;
  }

  function textoTabela(nome, avulso, linhas) {
    return `💖 *Pacotes de ${nome}*\n\nAvulso: ${moeda(avulso)}\n\n` +
      linhas.map(l => `📦 *${l.n} sessões: ${moeda(l.total)}*\n    ${moeda(l.porSessao)} cada · você economiza ${moeda(l.economia)}`).join('\n') +
      `\n\n✨ Pague uma vez e garanta seus horários.\nMe chama para garantir o seu! 💕`;
  }

  // ---------- modal ----------
  async function abrir(app, servicoId) {
    const { data: servs } = await sb.from('servicos').select('id, nome, preco, dias_retorno').eq('empresa_id', app.empresa.id)
      .eq('ativo', true).order('ordem').order('nome');
    const lista = servs || [];
    if (!$('#mCalcPac')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mCalcPac" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mCalcPac .modal-dialog').innerHTML = `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-calculator me-1" style="color:var(--rose)"></i>Calculadora de pacotes</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <p class="muted small mb-3">Coloque o preço avulso e veja quanto cobrar em cada pacote. A cliente economiza, e você recebe adiantado e garante o retorno dela.</p>
          <div class="row g-3">
            ${lista.length ? `<div class="col-12"><label class="form-label">Serviço</label>
              <select class="form-select" id="cpServ"><option value="">Outro (digitar o preço)</option>${lista.map(s =>
                `<option value="${s.id}" ${s.id === servicoId ? 'selected' : ''}>${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select></div>` : ''}
            <div class="col-6"><label class="form-label">Preço avulso (R$)</label><input class="form-control" type="number" id="cpAvulso" min="1" step="0.01" inputmode="decimal" placeholder="Ex.: 60"></div>
            <div class="col-6"><label class="form-label">Material por sessão <span class="muted">(opcional)</span></label><input class="form-control" type="number" id="cpMaterial" min="0" step="0.01" inputmode="decimal" placeholder="Ex.: 8"></div>
            <div class="col-12"><label class="form-label mb-1">Estilo do desconto</label>
              <div class="filtros" id="cpEstilo">${Object.entries(ESTILOS).map(([k, e]) => `<button type="button" data-e="${k}">${e.nome}</button>`).join('')}</div>
              <div class="small muted mt-1" id="cpDica"></div></div>
          </div>
          <div id="cpResultado" class="mt-3"></div>
        </div>
        <div class="modal-footer flex-wrap">
          ${app.temRecurso('pacotes') ? '<div class="small muted me-auto">Para vender: abra a ficha da cliente → Pacotes.</div>'
            : '<a href="#assinatura" class="small me-auto text-decoration-none" data-bs-dismiss="modal"><i class="bi bi-gem me-1"></i>Vender e controlar as sessões é do plano Pro</a>'}
          <button type="button" class="btn btn-rose" id="cpCopiar"><i class="bi bi-clipboard me-1"></i>Copiar tabela</button>
        </div>
      </div>`;

    let estilo = estiloAtual();
    const serv = () => lista.find(s => s.id === ($('#cpServ')?.value || ''));
    const desenhar = () => {
      $$('#cpEstilo button').forEach(b => b.classList.toggle('ativo', b.dataset.e === estilo));
      $('#cpDica').textContent = ESTILOS[estilo].dica;
      const avulso = Number($('#cpAvulso').value || 0), mat = Number($('#cpMaterial').value || 0);
      const r = $('#cpResultado');
      if (!(avulso > 0)) { r.innerHTML = '<div class="vazio py-3"><i class="bi bi-calculator"></i>Digite o preço avulso para ver as sugestões.</div>'; return; }
      const s = serv(), ind = indicado(s?.dias_retorno);
      r.innerHTML = `<div class="d-flex flex-column gap-2">${SESSOES.map(n => {
        const l = sugerir(avulso, n, estilo), lucro = l.porSessao - mat;
        return `<div class="calc-linha ${n === ind ? 'indicado' : ''}">
          <div class="calc-n"><b>${n}</b><span>sessões</span></div>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">${moeda(l.total)} ${n === ind ? '<span class="selo confirmado ms-1">⭐ Indicado</span>' : ''}</div>
            <div class="small muted">${moeda(l.porSessao)} cada · ${l.desconto}% off · ela economiza ${moeda(l.economia)}</div>
            ${mat > 0 ? `<div class="small" style="color:${lucro > 0 ? 'var(--ok)' : 'var(--bs-danger)'}"><i class="bi ${lucro > 0 ? 'bi-piggy-bank' : 'bi-exclamation-triangle'} me-1"></i>${lucro > 0 ? 'Sobra' : 'Prejuízo de'} ${moeda(Math.abs(lucro))} por sessão depois do material</div>` : ''}
          </div></div>`;
      }).join('')}</div>
      ${s?.dias_retorno ? `<div class="small muted mt-2"><i class="bi bi-info-circle me-1"></i>⭐ Indicado: cobre uns 6 meses de retorno (a cada ${s.dias_retorno} dias). Validade sugerida: ${validade(ind, s.dias_retorno)} dias.</div>` : ''}`;
    };

    if ($('#cpServ')) $('#cpServ').onchange = () => { const s = serv(); if (s) $('#cpAvulso').value = Number(s.preco).toFixed(2); desenhar(); };
    $('#cpAvulso').oninput = desenhar;
    $('#cpMaterial').oninput = desenhar;
    $('#cpEstilo').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; estilo = b.dataset.e; gravar('duo_calc_estilo', estilo); desenhar(); };
    $('#cpCopiar').onclick = async () => {
      const avulso = Number($('#cpAvulso').value || 0);
      if (!(avulso > 0)) return toast('Digite o preço avulso primeiro.', 'info');
      const s = serv(), linhas = [4, 6, 10].map(n => sugerir(avulso, n, estilo));
      const txt = textoTabela(s ? s.nome : 'sessões', avulso, linhas);
      try { await navigator.clipboard.writeText(txt); toast('Tabela copiada! Cole no WhatsApp ou no Instagram 💖', 'ok'); }
      catch (e) { prompt('Copie a tabela:', txt); }
    };
    if (serv()) $('#cpAvulso').value = Number(serv().preco).toFixed(2);
    desenhar();
    bootstrap.Modal.getOrCreateInstance('#mCalcPac').show();
  }

  window.CALC_PACOTES = { abrir, sugerir, indicado, validade, SESSOES };
})();
