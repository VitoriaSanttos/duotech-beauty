// =====================================================================
//  Ficha técnica do atendimento   (1.20)
//  Técnica (mechas, balayage...), produtos com quantidade, fórmula,
//  tempo de pausa e observações. É só anotação: não mexe no estoque.
//  Fica em agendamentos.ficha (jsonb) + um resumo em texto (ficha_tecnica).
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, dataBR, isoLocal } = D;
  const pn = (n) => (n || '').split(' ')[0];

  const TECNICAS = ['Mechas', 'Balayage', 'Luzes', 'Morena iluminada', 'Ombré', 'Coloração global', 'Retoque de raiz',
    'Tonalização', 'Descoloração', 'Progressiva', 'Botox', 'Selagem', 'Hidratação', 'Corte', 'Escova'];
  const UNIDADES = ['g', 'ml', 'un', 'gotas'];

  const vazia = (f) => !f || (!(f.tecnicas || []).length && !(f.produtos || []).length && !f.formula && !f.pausa && !f.obs);
  // registros antigos só tinham o texto da fórmula
  const daAg = (a) => a.ficha && typeof a.ficha === 'object' ? a.ficha : (a.ficha_tecnica ? { formula: a.ficha_tecnica } : null);

  function resumoTexto(f) {
    if (vazia(f)) return null;
    return [
      (f.tecnicas || []).length ? `Técnica: ${f.tecnicas.join(', ')}` : null,
      (f.produtos || []).length ? `Produtos: ${f.produtos.map(p => `${p.nome}${p.qtd ? ` ${p.qtd} ${p.un || ''}`.trimEnd() : ''}`).join(' · ')}` : null,
      f.formula ? `Fórmula: ${f.formula}` : null,
      f.pausa ? `Pausa: ${f.pausa}` : null,
      f.obs ? `Obs.: ${f.obs}` : null,
    ].filter(Boolean).join('\n').slice(0, 3000);
  }

  // bloco para mostrar no histórico / na agenda
  function resumoHtml(a) {
    const f = daAg(a);
    if (vazia(f)) return '';
    return `<div class="ficha-tec">
      ${(f.tecnicas || []).length ? `<div class="ft-tags">${f.tecnicas.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${(f.produtos || []).length ? `<div><i class="bi bi-droplet-half me-1"></i>${f.produtos.map(p => `${esc(p.nome)}${p.qtd ? ` <b>${esc(p.qtd)} ${esc(p.un || '')}</b>` : ''}`).join(' · ')}</div>` : ''}
      ${f.formula ? `<div class="ft-formula"><i class="bi bi-eyedropper me-1"></i>${esc(f.formula)}</div>` : ''}
      ${f.pausa ? `<div><i class="bi bi-hourglass-split me-1"></i>Pausa: ${esc(f.pausa)}</div>` : ''}
      ${f.obs ? `<div class="muted"><i class="bi bi-chat-left-text me-1"></i>${esc(f.obs)}</div>` : ''}
    </div>`;
  }

  // última ficha da cliente (para "Repetir a última" e para ver na agenda)
  async function ultima(clienteId, exceto) {
    if (!clienteId) return null;
    let q = sb.from('agendamentos').select('id, inicio, servico_nome, ficha, ficha_tecnica').eq('cliente_id', clienteId)
      .or('ficha.not.is.null,ficha_tecnica.not.is.null').order('inicio', { ascending: false }).limit(1);
    if (exceto) q = q.neq('id', exceto);
    const { data } = await q;
    return data && data[0] || null;
  }

  let produtosCache = null;
  async function nomesProdutos(app) {
    if (produtosCache) return produtosCache;
    const { data } = await sb.from('produtos').select('nome').eq('empresa_id', app.empresa.id).order('nome').limit(300);
    produtosCache = (data || []).map(p => p.nome);
    return produtosCache;
  }

  // a = { id, inicio, servico_nome, cliente_id, ficha, ficha_tecnica }, cliente = { nome }
  // devolve uma promessa que termina quando o modal fecha (true se salvou)
  async function editar(app, a, cliente, depois) {
    const f0 = daAg(a) || {};
    const produtos = await nomesProdutos(app).catch(() => []);
    if (!$('#mFichaTec')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mFichaTec" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mFichaTec .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><div><h5 class="modal-title mb-0"><i class="bi bi-clipboard2-pulse me-1" style="color:var(--rose)"></i>Ficha técnica · ${esc(pn(cliente?.nome) || 'Cliente')}</h5>
        <div class="small muted">${esc(a.servico_nome || '')} · ${dataBR(isoLocal(new Date(a.inicio)))}</div></div>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <button type="button" class="btn btn-ghost btn-sm mb-3 d-none" id="ftRepetir"><i class="bi bi-arrow-repeat me-1"></i>Repetir a última ficha</button>
        <label class="form-label">Técnica</label>
        <div class="pk-sug mb-2" id="ftTec">${TECNICAS.map(t => `<button type="button" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <input class="form-control mb-3" id="ftTecOutra" maxlength="80" placeholder="Outra técnica (ex.: mechas no papel, mecha fina)">

        <label class="form-label mb-1">Produtos usados</label>
        <div class="form-text mt-0 mb-2">Só anotação: não mexe no estoque.</div>
        <datalist id="ftProdLista">${produtos.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <div id="ftProds"></div>
        <button type="button" class="btn btn-ghost btn-sm mb-3 d-block" id="ftAddProd"><i class="bi bi-plus-lg me-1"></i>Adicionar produto</button>

        <label class="form-label d-block">Fórmula / tom</label>
        <textarea class="form-control mb-3" id="ftFormula" rows="3" maxlength="800" placeholder="Ex.: Raiz 6.0 + 7.1 (1:1) · OX 20 vol"></textarea>
        <div class="row g-2">
          <div class="col-5"><label class="form-label">Tempo de pausa</label><input class="form-control" id="ftPausa" maxlength="60" placeholder="40 min"></div>
          <div class="col-7"><label class="form-label">Observações</label><input class="form-control" id="ftObs" maxlength="300" placeholder="Ex.: couro cabeludo sensível"></div>
        </div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
        <button type="button" class="btn btn-rose" id="ftSalvar"><i class="bi bi-check2 me-1"></i>Salvar ficha</button></div></div>`;

    const linhaProd = (p = {}) => `<div class="ft-prod row g-2 mb-2">
      <div class="col-6"><input class="form-control" data-pn list="ftProdLista" maxlength="60" placeholder="Pó descolorante" value="${esc(p.nome || '')}"></div>
      <div class="col-3"><input class="form-control" data-pq maxlength="10" inputmode="decimal" placeholder="30" value="${esc(p.qtd || '')}"></div>
      <div class="col-2 px-0"><select class="form-select" data-pu>${UNIDADES.map(u => `<option ${u === (p.un || 'g') ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="col-1 d-flex align-items-center"><button type="button" class="btn btn-link text-danger p-0" data-rm title="Tirar"><i class="bi bi-x-lg"></i></button></div></div>`;

    const preencher = (f) => {
      const tecs = f.tecnicas || [];
      $$('#ftTec button').forEach(b => b.classList.toggle('ativo', tecs.includes(b.dataset.t)));
      $('#ftTecOutra').value = tecs.filter(t => !TECNICAS.includes(t)).join(', ');
      $('#ftProds').innerHTML = ((f.produtos || []).length ? f.produtos : [{}]).map(linhaProd).join('');
      $('#ftFormula').value = f.formula || ''; $('#ftPausa').value = f.pausa || ''; $('#ftObs').value = f.obs || '';
    };
    const ler = () => {
      const tecnicas = $$('#ftTec button.ativo').map(b => b.dataset.t)
        .concat($('#ftTecOutra').value.split(',').map(s => s.trim()).filter(Boolean)).slice(0, 12);
      const produtos = $$('.ft-prod').map(r => ({ nome: $('[data-pn]', r).value.trim(), qtd: $('[data-pq]', r).value.trim(), un: $('[data-pu]', r).value }))
        .filter(p => p.nome).slice(0, 20);
      return { tecnicas, produtos, formula: $('#ftFormula').value.trim(), pausa: $('#ftPausa').value.trim(), obs: $('#ftObs').value.trim() };
    };
    preencher(f0);

    $('#ftTec').onclick = (e) => { const b = e.target.closest('button'); if (b) b.classList.toggle('ativo'); };
    $('#ftAddProd').onclick = () => { $('#ftProds').insertAdjacentHTML('beforeend', linhaProd()); $$('[data-pn]', $('#ftProds')).pop().focus(); };
    $('#ftProds').onclick = (e) => { if (e.target.closest('[data-rm]')) { const r = e.target.closest('.ft-prod'); if ($$('.ft-prod').length > 1) r.remove(); else $$('input', r).forEach(i => { i.value = ''; }); } };

    // "Repetir a última": copia a ficha do atendimento anterior dessa cliente
    if (a.cliente_id) ultima(a.cliente_id, a.id).then(u => {
      if (!u || vazia(daAg(u))) return;
      const b = $('#ftRepetir'); if (!b) return;
      b.innerHTML = `<i class="bi bi-arrow-repeat me-1"></i>Repetir a última ficha (${dataBR(isoLocal(new Date(u.inicio)))} · ${esc(u.servico_nome)})`;
      b.classList.remove('d-none');
      b.onclick = () => { if (vazia(ler()) || confirm('Trocar o que está escrito pela última ficha?')) { preencher(daAg(u)); toast('Ficha copiada. Ajuste o que mudou e salve. 💖', 'info'); } };
    }).catch(() => {});

    const el = $('#mFichaTec'), m = bootstrap.Modal.getOrCreateInstance(el);
    let salvou = false;
    $('#ftSalvar').onclick = async () => {
      const f = ler(), btn = $('#ftSalvar');
      carregando(btn, true, 'Salvando...');
      const { error } = await sb.from('agendamentos').update({ ficha: vazia(f) ? null : f, ficha_tecnica: resumoTexto(f) }).eq('id', a.id);
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      salvou = true; toast('Ficha técnica salva! 📋', 'ok'); m.hide();
    };
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => { ok(salvou); depois && depois(salvou); }, { once: true }); m.show(); });
  }

  window.FICHA_TEC = { editar, resumoHtml, resumoTexto, ultima, daAg, vazia };
})();
