// =====================================================================
//  Ficha técnica do atendimento   (1.20 · lash na 1.22)
//  Cabelo: técnica (mechas, balayage...), produtos com quantidade,
//  fórmula, pausa e observações.
//  Cílios: técnica, efeito, curvatura, espessura, mapping, cola/produtos.
//  Sobrancelha (1.24): técnica, formato, cor/mistura, fixação.
//  Unhas (1.24): técnica, formato, tamanho, cores/esmaltes, cabine.
//  É só anotação: não mexe no estoque. Fica em agendamentos.ficha (jsonb)
//  + um resumo em texto (ficha_tecnica). Aparece para as áreas cabelo e cílios.
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, dataBR, isoLocal } = D;
  const pn = (n) => (n || '').split(' ')[0];
  const UNIDADES = ['g', 'ml', 'un', 'gotas'];

  const TIPOS = {
    cabelo: {
      grupos: [['tecnicas', 'Técnica', ['Mechas', 'Balayage', 'Luzes', 'Morena iluminada', 'Ombré', 'Coloração global', 'Retoque de raiz',
        'Tonalização', 'Descoloração', 'Progressiva', 'Botox', 'Selagem', 'Hidratação', 'Corte', 'Escova']]],
      outraPh: 'Outra técnica (ex.: mechas no papel, mecha fina)',
      produtoPh: 'Pó descolorante', qtdPh: '30', unPadrao: 'g',
      formula: ['Fórmula / tom', 'Ex.: Raiz 6.0 + 7.1 (1:1) · OX 20 vol', 'Fórmula'],
      pausa: ['Tempo de pausa', '40 min', 'Pausa'], obsPh: 'Ex.: couro cabeludo sensível',
    },
    cilios: {
      grupos: [
        ['tecnicas', 'Técnica', ['Fio a fio', 'Volume brasileiro', 'Volume russo', 'Mega volume', 'Híbrido', 'Wispy', 'Lash lifting', 'Manutenção', 'Remoção']],
        ['efeitos', 'Efeito', ['Natural', 'Boneca', 'Gatinho', 'Esquilo', 'Open eye']],
        ['curvaturas', 'Curvatura', ['B', 'C', 'CC', 'D', 'DD', 'L', 'M']],
        ['espessuras', 'Espessura (mm)', ['0.05', '0.07', '0.10', '0.12', '0.15', '0.20']],
      ],
      outraPh: 'Outra técnica (ex.: 4D, fio Y)',
      produtoPh: 'Cola', qtdPh: '1', unPadrao: 'gotas',
      formula: ['Mapping (tamanhos)', 'Ex.: 8 · 9 · 10 · 11 · 12 · 11 · 10', 'Mapping'],
      pausa: ['Tempo (lifting / tintura)', 'Ex.: 8 min + 6 min', 'Tempo'], obsPh: 'Ex.: olho sensível, alergia a cola',
    },
    sobrancelha: {
      grupos: [
        ['tecnicas', 'Técnica', ['Design simples', 'Design com henna', 'Brow lamination', 'Tintura', 'Micropigmentação', 'Nanoblading',
          'Shadow / esfumado', 'Depilação na linha', 'Depilação na cera', 'Retoque']],
        ['formatos', 'Formato', ['Natural', 'Arqueada', 'Reta', 'Ascendente', 'Arredondada']],
      ],
      outraPh: 'Outra técnica (ex.: fio a fio)',
      produtoPh: 'Henna', qtdPh: '1', unPadrao: 'g',
      formula: ['Cor / mistura', 'Ex.: Henna castanho médio + 1 gota de preto', 'Cor'],
      pausa: ['Tempo de fixação', 'Ex.: 15 min', 'Fixação'], obsPh: 'Ex.: pele oleosa, sensibilidade, falhas no lado esquerdo',
    },
    unhas: {
      grupos: [
        ['tecnicas', 'Técnica', ['Alongamento em gel', 'Fibra de vidro', 'Acrílico', 'Polygel', 'Banho de gel', 'Blindagem', 'Esmaltação em gel',
          'Manicure tradicional', 'Pedicure', 'Spa dos pés', 'Nail art', 'Manutenção', 'Remoção']],
        ['formatos', 'Formato', ['Quadrada', 'Square soft', 'Redonda', 'Amendoada', 'Bailarina', 'Stiletto']],
        ['tamanhos', 'Tamanho', ['Curta', 'Média', 'Longa']],
      ],
      outraPh: 'Outra técnica (ex.: francesinha reversa)',
      produtoPh: 'Gel construtor', qtdPh: '1', unPadrao: 'un',
      formula: ['Cores / esmaltes', 'Ex.: Nude 042 + francesinha branca', 'Cores'],
      pausa: ['Tempo de cabine', 'Ex.: 60 s por camada', 'Cabine'], obsPh: 'Ex.: unha fina, alergia, roe as unhas',
    },
  };
  const LISTAS = ['tecnicas', 'efeitos', 'curvaturas', 'espessuras', 'formatos', 'tamanhos'];

  const vazia = (f) => !f || (LISTAS.every(k => !(f[k] || []).length) && !(f.produtos || []).length && !f.formula && !f.pausa && !f.obs);
  // registros antigos só tinham o texto da fórmula (de cabelo)
  const daAg = (a) => a.ficha && typeof a.ficha === 'object' ? a.ficha : (a.ficha_tecnica ? { tipo: 'cabelo', formula: a.ficha_tecnica } : null);
  const T = (f) => TIPOS[(f && f.tipo) || 'cabelo'] || TIPOS.cabelo;

  // a ficha técnica aparece para os studios das áreas cabelo e cílios
  const disponivel = (app) => !!(app && app.temArea && Object.keys(TIPOS).some(k => app.temArea(k)));

  function resumoTexto(f) {
    if (vazia(f)) return null;
    const t = T(f);
    return [
      (f.tecnicas || []).length ? `Técnica: ${f.tecnicas.join(', ')}` : null,
      (f.efeitos || []).length ? `Efeito: ${f.efeitos.join(', ')}` : null,
      (f.curvaturas || []).length ? `Curvatura: ${f.curvaturas.join(', ')}` : null,
      (f.espessuras || []).length ? `Espessura: ${f.espessuras.join(', ')}` : null,
      (f.formatos || []).length ? `Formato: ${f.formatos.join(', ')}` : null,
      (f.tamanhos || []).length ? `Tamanho: ${f.tamanhos.join(', ')}` : null,
      f.formula ? `${t.formula[2]}: ${f.formula}` : null,
      (f.produtos || []).length ? `Produtos: ${f.produtos.map(p => `${p.nome}${p.qtd ? ` ${p.qtd} ${p.un || ''}`.trimEnd() : ''}`).join(' · ')}` : null,
      f.pausa ? `${t.pausa[2]}: ${f.pausa}` : null,
      f.obs ? `Obs.: ${f.obs}` : null,
    ].filter(Boolean).join('\n').slice(0, 3000);
  }

  // bloco para mostrar no histórico / na agenda
  function resumoHtml(a) {
    const f = daAg(a);
    if (vazia(f)) return '';
    const t = T(f), tags = [...(f.tecnicas || []), ...(f.efeitos || []), ...(f.formatos || []), ...(f.tamanhos || [])];
    const medidas = [(f.curvaturas || []).length ? `Curvatura <b>${f.curvaturas.map(esc).join(', ')}</b>` : '',
      (f.espessuras || []).length ? `Espessura <b>${f.espessuras.map(esc).join(', ')}</b>` : ''].filter(Boolean).join(' · ');
    return `<div class="ficha-tec">
      ${tags.length ? `<div class="ft-tags">${tags.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      ${medidas ? `<div><i class="bi bi-rulers me-1"></i>${medidas}</div>` : ''}
      ${f.formula ? `<div class="ft-formula"><i class="bi ${f.tipo === 'cilios' ? 'bi-sliders' : f.tipo === 'unhas' ? 'bi-palette' : 'bi-eyedropper'} me-1"></i>${f.tipo && f.tipo !== 'cabelo' ? esc(t.formula[2]) + ': ' : ''}${esc(f.formula)}</div>` : ''}
      ${(f.produtos || []).length ? `<div><i class="bi bi-droplet-half me-1"></i>${f.produtos.map(p => `${esc(p.nome)}${p.qtd ? ` <b>${esc(p.qtd)} ${esc(p.un || '')}</b>` : ''}`).join(' · ')}</div>` : ''}
      ${f.pausa ? `<div><i class="bi bi-hourglass-split me-1"></i>${esc(t.pausa[2])}: ${esc(f.pausa)}</div>` : ''}
      ${f.obs ? `<div class="muted"><i class="bi bi-chat-left-text me-1"></i>${esc(f.obs)}</div>` : ''}
    </div>`;
  }

  // última ficha da cliente (para "Repetir a última" e para ver na agenda); com tipo, só fichas daquele tipo
  async function ultima(clienteId, exceto, tipo) {
    if (!clienteId) return null;
    let q = sb.from('agendamentos').select('id, inicio, servico_nome, ficha, ficha_tecnica').eq('cliente_id', clienteId)
      .or('ficha.not.is.null,ficha_tecnica.not.is.null').order('inicio', { ascending: false }).limit(10);
    if (exceto) q = q.neq('id', exceto);
    const { data } = await q;
    return (data || []).find(u => !tipo || ((daAg(u) || {}).tipo || 'cabelo') === tipo) || null;
  }

  let produtosCache = null, servCache = null;
  async function nomesProdutos(app) {
    if (produtosCache) return produtosCache;
    const { data } = await sb.from('produtos').select('nome').eq('empresa_id', app.empresa.id).order('nome').limit(300);
    produtosCache = (data || []).map(p => p.nome);
    return produtosCache;
  }
  // tipo da ficha: o que já foi salvo > categoria do serviço > área do studio
  async function tipoPara(app, a) {
    const f = a.ficha && typeof a.ficha === 'object' ? a.ficha : null;
    if (f && TIPOS[f.tipo]) return f.tipo;
    if (a.servico_id) {
      if (!servCache) { const { data } = await sb.from('servicos').select('id, categoria').eq('empresa_id', app.empresa.id); servCache = data || []; }
      const cat = (servCache.find(s => s.id === a.servico_id) || {}).categoria;
      if (TIPOS[cat]) return cat;
    }
    // sem categoria conhecida: a área do studio (se tiver uma só das fichas)
    const areas = Object.keys(TIPOS).filter(k => app.temArea(k));
    return areas.length === 1 ? areas[0] : (areas[0] || 'cabelo');
  }

  // a = { id, inicio, servico_id, servico_nome, cliente_id, ficha, ficha_tecnica }, cliente = { nome }
  // devolve uma promessa que termina quando o modal fecha (true se salvou)
  async function editar(app, a, cliente, depois) {
    const tipo = await tipoPara(app, a).catch(() => 'cabelo'), t = TIPOS[tipo];
    const f0 = daAg(a) || {};
    const produtos = await nomesProdutos(app).catch(() => []);
    if (!$('#mFichaTec')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mFichaTec" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mFichaTec .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><div><h5 class="modal-title mb-0"><i class="bi ${{ cilios: 'bi-eye', sobrancelha: 'bi-brush', unhas: 'bi-palette' }[tipo] || 'bi-clipboard2-pulse'} me-1" style="color:var(--rose)"></i>Ficha ${{ cilios: 'lash', sobrancelha: 'de sobrancelha', unhas: 'de unhas' }[tipo] || 'técnica'} · ${esc(pn(cliente?.nome) || 'Cliente')}</h5>
        <div class="small muted">${esc(a.servico_nome || '')} · ${dataBR(isoLocal(new Date(a.inicio)))}</div></div>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <button type="button" class="btn btn-ghost btn-sm mb-3 d-none" id="ftRepetir"><i class="bi bi-arrow-repeat me-1"></i>Repetir a última ficha</button>
        ${t.grupos.map(([k, rot, ops], i) => `<label class="form-label">${rot}</label>
          <div class="pk-sug ${i === 0 ? 'mb-2' : 'mb-3'}" data-grupo="${k}">${ops.map(o => `<button type="button" data-t="${esc(o)}">${esc(o)}</button>`).join('')}</div>
          ${i === 0 ? `<input class="form-control mb-3" id="ftTecOutra" maxlength="80" placeholder="${esc(t.outraPh)}">` : ''}`).join('')}

        <label class="form-label d-block">${t.formula[0]}</label>
        <textarea class="form-control mb-3" id="ftFormula" rows="${tipo === 'cabelo' ? 3 : 2}" maxlength="800" placeholder="${esc(t.formula[1])}"></textarea>

        <label class="form-label mb-1">Produtos usados</label>
        <div class="form-text mt-0 mb-2">Só anotação: não mexe no estoque.</div>
        <datalist id="ftProdLista">${produtos.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <div id="ftProds"></div>
        <button type="button" class="btn btn-ghost btn-sm mb-3 d-block" id="ftAddProd"><i class="bi bi-plus-lg me-1"></i>Adicionar produto</button>

        <div class="row g-2">
          <div class="col-5"><label class="form-label">${t.pausa[0]}</label><input class="form-control" id="ftPausa" maxlength="60" placeholder="${esc(t.pausa[1])}"></div>
          <div class="col-7"><label class="form-label">Observações</label><input class="form-control" id="ftObs" maxlength="300" placeholder="${esc(t.obsPh)}"></div>
        </div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
        <button type="button" class="btn btn-rose" id="ftSalvar"><i class="bi bi-check2 me-1"></i>Salvar ficha</button></div></div>`;

    const linhaProd = (p = {}) => `<div class="ft-prod row g-2 mb-2">
      <div class="col-5"><input class="form-control" data-pn list="ftProdLista" maxlength="60" placeholder="${esc(t.produtoPh)}" value="${esc(p.nome || '')}"></div>
      <div class="col-3"><input class="form-control" data-pq maxlength="10" inputmode="decimal" placeholder="${esc(t.qtdPh)}" value="${esc(p.qtd || '')}"></div>
      <div class="col-3"><select class="form-select px-2" data-pu>${UNIDADES.map(u => `<option ${u === (p.un || t.unPadrao) ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <div class="col-1 d-flex align-items-center"><button type="button" class="btn btn-link text-danger p-0" data-rm title="Tirar"><i class="bi bi-x-lg"></i></button></div></div>`;

    const opcoesTec = t.grupos[0][2];
    const preencher = (f) => {
      t.grupos.forEach(([k]) => { const v = f[k] || []; $$(`[data-grupo="${k}"] button`).forEach(b => b.classList.toggle('ativo', v.includes(b.dataset.t))); });
      $('#ftTecOutra').value = (f.tecnicas || []).filter(x => !opcoesTec.includes(x)).join(', ');
      $('#ftProds').innerHTML = ((f.produtos || []).length ? f.produtos : [{}]).map(linhaProd).join('');
      $('#ftFormula').value = f.formula || ''; $('#ftPausa').value = f.pausa || ''; $('#ftObs').value = f.obs || '';
    };
    const ler = () => {
      const f = { tipo };
      t.grupos.forEach(([k]) => { f[k] = $$(`[data-grupo="${k}"] button.ativo`).map(b => b.dataset.t); });
      f.tecnicas = f.tecnicas.concat($('#ftTecOutra').value.split(',').map(s => s.trim()).filter(Boolean)).slice(0, 12);
      f.produtos = $$('.ft-prod').map(r => ({ nome: $('[data-pn]', r).value.trim(), qtd: $('[data-pq]', r).value.trim(), un: $('[data-pu]', r).value }))
        .filter(p => p.nome).slice(0, 20);
      f.formula = $('#ftFormula').value.trim(); f.pausa = $('#ftPausa').value.trim(); f.obs = $('#ftObs').value.trim();
      return f;
    };
    preencher(f0);

    $$('[data-grupo]').forEach(g => g.onclick = (e) => { const b = e.target.closest('button'); if (b) b.classList.toggle('ativo'); });
    $('#ftAddProd').onclick = () => { $('#ftProds').insertAdjacentHTML('beforeend', linhaProd()); $$('[data-pn]', $('#ftProds')).pop().focus(); };
    $('#ftProds').onclick = (e) => { if (e.target.closest('[data-rm]')) { const r = e.target.closest('.ft-prod'); if ($$('.ft-prod').length > 1) r.remove(); else $$('input', r).forEach(i => { i.value = ''; }); } };

    // "Repetir a última": copia a ficha anterior dessa cliente (do mesmo tipo)
    if (a.cliente_id) ultima(a.cliente_id, a.id, tipo).then(u => {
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
      salvou = true; toast('Ficha salva! 📋', 'ok'); m.hide();
    };
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => { ok(salvou); depois && depois(salvou); }, { once: true }); m.show(); });
  }

  window.FICHA_TEC = { editar, resumoHtml, resumoTexto, ultima, daAg, vazia, disponivel };
})();
