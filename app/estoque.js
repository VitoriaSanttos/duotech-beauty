// =====================================================================
//  Estoque — produtos, entradas, vendas, baixa automática por serviço   (Lote 5)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.estoque = { titulo: 'Estoque', fn: pagina };

  let APP, filtro = 'todos', busca = '', SP = [];
  const num = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const UNIDADES = [['g', 'grama (g)'], ['ml', 'ml'], ['un', 'unidade'], ['cx', 'caixa'], ['pct', 'pacote'], ['fr', 'frasco']];
  const EMBALAGENS = ['pote', 'frasco', 'bisnaga', 'tubo', 'caixa', 'pacote', 'galão', 'refil', 'lata'];
  const PLURAL = { galão: 'galões', refil: 'refis' };
  // produto com embalagem: compra em potes, gasta e avisa em g/ml
  const emb = (p) => (Number(p && p.embalagem) > 0 ? Number(p.embalagem) : 0);
  const embNome = (p, n = 1) => { const e = (p && p.embalagem_nome) || 'embalagem'; return Math.abs(n) > 1 ? (PLURAL[e] || e + 's') : e; };
  const un = (p) => ({ fr: 'frasco', cx: 'cx', pct: 'pct' }[p.unidade] || p.unidade);
  const num1 = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const emEmb = (p, q) => (emb(p) ? `${num1(q / emb(p))} ${embNome(p, q / emb(p))}` : '');
  const qtdTxt = (p, q) => `${num(q)} ${esc(un(p))}${emb(p) ? ` <span class="muted">(${emEmb(p, q)})</span>` : ''}`;
  // "Coloração · Igora · 7.0"
  // gasto mais comum do produto nos serviços (ex.: 5 g de máscara por atendimento)
  const gastoPadrao = (p) => { const l = (SP || []).filter(x => x.produto_id === p.id).map(x => Number(x.qtd)).filter(Boolean); return l.length ? l.sort((a, b) => l.filter(v => v === b).length - l.filter(v => v === a).length)[0] : 0; };
  const nomeCompleto = (p) => [p.nome, p.marca, p.variacao].filter(Boolean).join(' · ');
  const chaveGrupo = (p) => `${String(p.nome || '').trim().toLowerCase()}|${String(p.marca || '').trim().toLowerCase()}`;
  const custoUnit = (p) => (emb(p) ? Number(p.custo || 0) / emb(p) : Number(p.custo || 0));

  // depois de concluir um atendimento: avisa se algum produto usado chegou no mínimo
  async function avisarBaixo(empresaId, servicoIds) {
    try {
      const ids = [...new Set((servicoIds || []).filter(Boolean))]; if (!ids.length) return;
      const { data: sp } = await sb.from('servico_produtos').select('produto_id').eq('empresa_id', empresaId).in('servico_id', ids);
      const pids = [...new Set((sp || []).map(x => x.produto_id))]; if (!pids.length) return;
      const { data: ps } = await sb.from('produtos').select('nome, marca, variacao, saldo, minimo, unidade, embalagem, embalagem_nome, ativo').in('id', pids);
      const baixos = (ps || []).filter(p => p.ativo && Number(p.saldo) <= Number(p.minimo));
      if (baixos.length) toast(`Estoque acabando: ${baixos.map(p => `${nomeCompleto(p)} (restam ${num(p.saldo)} ${un(p)})`).join(', ')}. Hora de repor!`, 'info');
    } catch (e) { /* aviso é só um extra */ }
  }
  window.ESTOQUE = { avisarBaixo };
  const TIPOS = { entrada: ['Entrada (compra)', 'bi-box-arrow-in-down', 'var(--ok)'], venda: ['Venda', 'bi-bag-check', 'var(--gold)'],
    saida: ['Saída / perda', 'bi-box-arrow-up', 'var(--bad)'], consumo: ['Usado em atendimento', 'bi-magic', 'var(--rose)'], ajuste: ['Contagem (ajuste)', 'bi-arrow-repeat', '#7E8A97'],
    uso: ['Atendimentos', 'bi-scissors', 'var(--rose)'] };   // "uso": lança N atendimentos × gasto (grava como saída)

  function modal(id, titulo, corpo, rodape) {
    let el = document.getElementById(id);
    if (el) { bootstrap.Modal.getInstance(el)?.dispose(); el.remove(); }
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">${titulo}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">${corpo}</div>
        ${rodape ? `<div class="modal-footer">${rodape}</div>` : ''}
      </div></div></div>`);
    const m = new bootstrap.Modal(document.getElementById(id)); m.show();
    return m;
  }

  function linha(p, emGrupo) {
    const baixo = Number(p.saldo) <= Number(p.minimo); const usos = SP.filter(x => x.produto_id === p.id);
          return `<div class="item">
            <div class="hora ${baixo ? 'text-danger' : ''}" style="min-width:64px"><b style="font-size:1.05rem">${num(p.saldo)}</b><div class="muted" style="font-size:.66rem">${esc(un(p))}</div></div>
            <div class="corpo"><div class="t">${emGrupo ? esc(p.variacao || 'sem variação') : esc(nomeCompleto(p))} ${baixo && p.ativo ? '<span class="selo atrasada ms-1">repor</span>' : ''}</div>
              ${emb(p) ? `<div class="estoque-barra ${baixo ? 'baixo' : ''}" title="${esc(emEmb(p, Number(p.saldo)))}"><span style="width:${Math.max(0, Math.min(100, Number(p.saldo) / emb(p) * 100))}%"></span></div>` : ''}
              <div class="s">${p.categoria ? esc(p.categoria) + ' · ' : ''}${emb(p) ? `${esc(emEmb(p, Number(p.saldo)))} · ${esc(embNome(p))} de ${num(emb(p))} ${esc(un(p))} · ` : ''}avisa em ${num(p.minimo)} ${esc(un(p))}${p.custo ? ` · custo ${moeda(p.custo)}${emb(p) ? '/' + esc(embNome(p)) : ''}` : ''}${p.preco_venda ? ` · venda ${moeda(p.preco_venda)}` : ''}
                ${usos.length ? ` · <i class="bi bi-magic"></i> baixa em ${usos.length} serviço(s)` : ''}</div></div>
            <div class="d-flex gap-1 acoes">
              <button class="btn btn-soft btn-sm" data-mov="${p.id}"><i class="bi bi-arrow-left-right me-1"></i><span class="d-none d-sm-inline">Movimentar</span></button>
              <button class="btn btn-ghost btn-icon btn-sm" data-hist="${p.id}" title="Histórico"><i class="bi bi-clock-history"></i></button>
              <button class="btn btn-ghost btn-icon btn-sm" data-edit="${p.id}" title="Editar"><i class="bi bi-pencil"></i></button>
            </div>
          </div>`;
  }

  async function pagina(box, app) {
    APP = app;
    const [rp, rs, rsp] = await Promise.all([
      sb.from('produtos').select('*').eq('empresa_id', APP.empresa.id).order('nome'),
      sb.from('servicos').select('id, nome').eq('empresa_id', APP.empresa.id).eq('ativo', true).order('nome'),
      sb.from('servico_produtos').select('*').eq('empresa_id', APP.empresa.id),
    ]);
    if (rp.error) throw rp.error;
    const prods = rp.data || [], servs = rs.data || [], sp = rsp.data || []; SP = sp;
    const ativos = prods.filter(p => p.ativo);
    const baixos = ativos.filter(p => Number(p.saldo) <= Number(p.minimo));
    const valor = ativos.reduce((s, p) => s + Math.max(0, Number(p.saldo)) * custoUnit(p), 0);
    const lista = prods.filter(p => (filtro === 'todos' ? p.ativo : filtro === 'baixo' ? p.ativo && Number(p.saldo) <= Number(p.minimo) : !p.ativo)
      && (!busca || [p.nome, p.marca, p.variacao, p.codigo, p.categoria].filter(Boolean).join(' ').toLowerCase().includes(busca.toLowerCase())));
    // variações do mesmo produto (mesmo nome + marca) ficam juntas
    const grupos = [];
    lista.forEach(p => { const k = chaveGrupo(p); let g = grupos.find(x => x.k === k); if (!g) grupos.push(g = { k, itens: [] }); g.itens.push(p); });
    grupos.forEach(g => g.itens.sort((a, b) => String(a.variacao || '').localeCompare(String(b.variacao || ''), 'pt-BR', { numeric: true })));
    box.innerHTML = `
      <div class="row g-3 mb-1">
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-box-seam"></i></div><div class="valor">${ativos.length}</div><div class="rotulo">Produtos</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi ${baixos.length ? 'bad' : 'ok'}"><div class="ic"><i class="bi bi-exclamation-triangle"></i></div><div class="valor">${baixos.length}</div><div class="rotulo">Para repor</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi gold"><div class="ic"><i class="bi bi-cash-stack"></i></div><div class="valor">${moeda(valor)}</div><div class="rotulo">Valor em estoque (custo)</div></div></div>
        <div class="col-6 col-lg-3 d-flex align-items-stretch"><button class="btn btn-rose w-100" id="esNovo"><i class="bi bi-plus-lg me-1"></i>Novo produto</button></div>
      </div>
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <div class="filtros" id="esFiltro"><button data-f="todos">Todos</button><button data-f="baixo">Para repor ${baixos.length ? `(${baixos.length})` : ''}</button><button data-f="inativos">Desativados</button></div>
        <input class="form-control ms-auto" style="max-width:260px" id="esBusca" placeholder="Buscar produto" value="${esc(busca)}">
      </div>
      <div class="card-db">
        <div class="lista estoque-lista">${grupos.map(g => {
          if (g.itens.length === 1) return linha(g.itens[0], false);   // uma só: mostra "Shampoo · Wella · Fusion 1L"
          const p0 = g.itens[0], mesmaUn = g.itens.every(x => x.unidade === p0.unidade);
          const total = g.itens.reduce((t, x) => t + Number(x.saldo || 0), 0), nb = g.itens.filter(x => Number(x.saldo) <= Number(x.minimo)).length;
          return `<div class="estoque-grupo">
            <div class="estoque-grupo-cab"><div class="flex-grow-1"><b>${esc(p0.nome)}</b>${p0.marca ? ` <span class="muted">· ${esc(p0.marca)}</span>` : ''}
              <div class="muted small">${g.itens.length} variações${mesmaUn ? ` · total ${num(total)} ${esc(un(p0))}` : ''}${nb ? ` · <span class="text-danger">${nb} para repor</span>` : ''}</div></div>
              <button class="btn btn-soft btn-sm text-nowrap" data-var="${p0.id}"><i class="bi bi-plus-lg me-1"></i>Variação</button></div>
            ${g.itens.map(x => linha(x, true)).join('')}</div>`;
        }).join('') || `<div class="vazio py-4"><i class="bi bi-box-seam"></i>${filtro === 'baixo' ? 'Nada para repor. 🎉' : 'Cadastre seus produtos: henna, cera, gel, descartáveis, cosméticos para vender...'}</div>`}</div>
      </div>
      <p class="muted small"><i class="bi bi-magic me-1"></i><b>Baixa automática:</b> no produto, diga quanto cada serviço gasta. Ao <b>Concluir</b> o atendimento, o estoque desconta sozinho.
        Compras e vendas lançadas aqui entram no <b>Financeiro</b>.</p>`;
    $$('#esFiltro button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtro));
    $('#esFiltro').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { filtro = b.dataset.f; APP.recarregarPagina(); } };
    let t; $('#esBusca').oninput = (ev) => { clearTimeout(t); t = setTimeout(() => { busca = ev.target.value; APP.recarregarPagina(); setTimeout(() => { const i = $('#esBusca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 350); };
    $('#esNovo').onclick = () => editar(null, servs, sp);
    $$('[data-var]').forEach(b => b.onclick = () => editar(null, servs, sp, prods.find(p => p.id === b.dataset.var)));
    $$('[data-edit]').forEach(b => b.onclick = () => editar(prods.find(p => p.id === b.dataset.edit), servs, sp));
    $$('[data-mov]').forEach(b => b.onclick = () => movimentar(prods.find(p => p.id === b.dataset.mov)));
    $$('[data-hist]').forEach(b => b.onclick = () => historico(prods.find(p => p.id === b.dataset.hist)));
  }

  function editar(p, servs, sp, base) {
    let usos = sp.filter(x => p && x.produto_id === p.id).map(x => ({ servico_id: x.servico_id, qtd: Number(x.qtd) }));
    // nova variação: já vem com nome, marca, medida, embalagem, aviso e preços da outra
    const f = p || (base ? { nome: base.nome, marca: base.marca, categoria: base.categoria, unidade: base.unidade, embalagem: base.embalagem,
      embalagem_nome: base.embalagem_nome, minimo: base.minimo, custo: base.custo, preco_venda: base.preco_venda } : null);
    const m = modal('mProd', p ? 'Editar produto' : base ? 'Nova variação' : 'Novo produto', `
      <div class="row g-2">
        <div class="col-12"><label class="form-label" for="pNome">Nome *</label><input class="form-control" id="pNome" maxlength="80" value="${esc(f?.nome || '')}" placeholder="Ex.: Coloração, Shampoo, Henna"></div>
        <div class="col-6"><label class="form-label" for="pMarca">Marca / linha</label><input class="form-control" id="pMarca" maxlength="60" value="${esc(f?.marca || '')}" placeholder="Ex.: Igora"></div>
        <div class="col-6"><label class="form-label" for="pVar">Variação</label><input class="form-control" id="pVar" maxlength="60" value="${esc(p?.variacao || '')}" placeholder="Tom, cor, fragrância…"></div>
        <div class="col-12 muted small" style="margin-top:-.2rem">Cada tom ou cor é cadastrado como uma variação, com a própria quantidade. Ex.: Coloração · Igora · <b>7.0</b>.</div>
        <div class="col-12"><label class="form-label">Categoria</label><input class="form-control" id="pCat" maxlength="40" value="${esc(f?.categoria || '')}" placeholder="Ex.: Sobrancelha" list="catsProd">
          <datalist id="catsProd"><option>Sobrancelha</option><option>Unhas</option><option>Cílios</option><option>Laser</option><option>Descartáveis</option><option>Para vender</option></datalist></div>
        <div class="col-12"><label class="form-label" for="pEmb">Como você compra</label>
          <div class="input-group">
            <select class="form-select" id="pEmbNome" style="max-width:30%">${EMBALAGENS.map(e => `<option ${(f?.embalagem_nome || 'pote') === e ? 'selected' : ''}>${e}</option>`).join('')}</select>
            <span class="input-group-text">de</span>
            <input class="form-control" type="number" step="0.01" min="0" id="pEmb" value="${emb(f) || ''}" placeholder="1000" inputmode="decimal">
            <select class="form-select" id="pUn" style="max-width:30%" aria-label="Medida">${UNIDADES.map(([k, n]) => `<option value="${k}" ${(f?.unidade || 'un') === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </div>
          <div class="filtros flex-wrap mt-1" id="pEmbRap">${[[250, 'g', '250 g'], [500, 'g', '500 g'], [1000, 'g', '1 kg = 1000 g'], [500, 'ml', '500 ml'], [1000, 'ml', '1 litro = 1000 ml']]
            .map(([v, u, t]) => `<button type="button" data-v="${v}" data-u="${u}">${t}</button>`).join('')}</div>
          <div class="small mt-1 d-none" id="pEmbAviso" style="color:var(--bad)"></div>
          <div class="muted small mt-1">Ex.: máscara = <b>pote de 1000 g</b>; cada serviço gasta 5 g. Conta por unidade (luva, lixa, esmalte)? Deixe o tamanho vazio e escolha <b>unidade</b>.</div></div>
        ${p ? '' : `<div class="col-12"><label class="form-label" for="pSaldo">Quanto você tem hoje</label>
          <div class="input-group"><input class="form-control" type="number" step="0.01" min="0" id="pSaldo" value="0" inputmode="decimal">
            <select class="form-select" id="pSaldoEm" style="max-width:45%"></select></div></div>`}
        <div class="col-12"><label class="form-label" for="pMin">Avisar quando chegar em</label>
          <div class="input-group"><input class="form-control" type="number" step="0.01" min="0" id="pMin" value="${f?.minimo ?? 1}" inputmode="decimal"><span class="input-group-text" data-un></span></div>
          <div class="filtros flex-wrap mt-1" id="pMinRap"></div>
          <div class="muted small" id="pMinDica"></div></div>
        <div class="col-6"><label class="form-label" for="pCusto" id="pCustoL">Custo (por unidade)</label><input class="form-control" type="number" step="0.01" min="0" id="pCusto" value="${f?.custo ?? ''}" inputmode="decimal"></div>
        <div class="col-6"><label class="form-label" for="pVenda" id="pVendaL">Preço de venda (se vende)</label><input class="form-control" type="number" step="0.01" min="0" id="pVenda" value="${f?.preco_venda ?? ''}" inputmode="decimal"></div>
      </div>
      <hr>
      <label class="form-label"><i class="bi bi-magic me-1"></i>Baixa automática: quanto cada serviço gasta</label>
      <div id="pUsos"></div>
      <button type="button" class="btn btn-link btn-sm px-0 text-decoration-none" id="pUsoMais"><i class="bi bi-plus-circle me-1"></i>Serviço que usa este produto</button>
      <div class="mt-3"><label class="form-label" for="pCod">Código / referência <span class="muted fw-normal">(opcional)</span></label><input class="form-control" id="pCod" maxlength="40" value="${esc(p?.codigo || '')}" placeholder="Ex.: código de barras"></div>
      ${p ? `<div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="pAtivo" ${p.ativo ? 'checked' : ''}><label class="form-check-label" for="pAtivo">Produto ativo</label></div>
        <button type="button" class="btn btn-link btn-sm px-0 mt-2 text-decoration-none" id="pOutraVar"><i class="bi bi-plus-circle me-1"></i>Cadastrar outra variação deste produto (outro tom, cor…)</button>` : ''}`,
      '<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="pSalvar">Salvar</button>');
    const desenhar = () => {
      $('#pUsos').innerHTML = usos.map((u, k) => `<div class="d-flex gap-2 mb-2 align-items-center">
        <select class="form-select" data-s="${k}">${servs.map(s => `<option value="${s.id}" ${s.id === u.servico_id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
        <input class="form-control" style="width:90px" type="number" step="0.001" min="0.001" value="${u.qtd}" data-q="${k}" title="quanto gasta em cada atendimento" inputmode="decimal"><span class="muted small text-nowrap"><span data-un></span> cada</span>
        <button type="button" class="btn btn-ghost btn-icon" data-x="${k}"><i class="bi bi-x-lg"></i></button></div>`).join('')
        || '<div class="muted small mb-1">Nenhum. Ex.: "Hidratação" gasta 5 g da máscara em cada atendimento.</div>';
      atualizar();
      $$('#pUsos [data-s]').forEach(x => x.onchange = () => { usos[x.dataset.s].servico_id = x.value; });
      $$('#pUsos [data-q]').forEach(x => x.oninput = () => { usos[x.dataset.q].qtd = Number(x.value); });
      $$('#pUsos [data-x]').forEach(x => x.onclick = () => { usos.splice(+x.dataset.x, 1); desenhar(); });
    };
    // rótulos e atalhos acompanham a medida e a embalagem escolhidas
    function atualizar() {
      const ff = { unidade: $('#pUn').value, embalagem: Number($('#pEmb').value || 0), embalagem_nome: $('#pEmbNome').value };
      // pote/frasco precisa de peso ou volume: "pote de 1 unidade" não deixa gastar 5 g
      const pesoVol = ['g', 'ml'].includes(ff.unidade);
      $('#pEmbAviso').classList.toggle('d-none', !(ff.embalagem > 0 && (!pesoVol || ff.embalagem < 10)));
      $('#pEmbAviso').innerHTML = !pesoVol && ff.embalagem > 0 ? `Escolha <b>g</b> ou <b>ml</b> ao lado do tamanho, para o gasto de cada serviço ficar em gramas.`
        : ff.embalagem > 0 && ff.embalagem < 10 ? `Um ${esc(ff.embalagem_nome)} de só ${num(ff.embalagem)} ${esc(un(ff))}? Se for 1 kg, coloque <b>1000</b>.` : '';
      const u = un(ff), e = emb(ff);
      $$('#mProd [data-un]').forEach(x => { x.textContent = u; });
      $('#pCustoL').textContent = e ? `Custo do ${embNome(ff)}` : 'Custo (por unidade)';
      $('#pVendaL').textContent = e ? `Venda do ${embNome(ff)} (se vende)` : 'Preço de venda (se vende)';
      if ($('#pSaldoEm')) {
        const atual = $('#pSaldoEm').value;
        $('#pSaldoEm').innerHTML = (e ? `<option value="emb">${embNome(ff, 2)}</option>` : '') + `<option value="med">${u}</option>`;
        if ($('#pSaldoEm').dataset.mexeu && [...$('#pSaldoEm').options].some(o => o.value === atual)) $('#pSaldoEm').value = atual;
        $('#pSaldoEm').onchange = () => { $('#pSaldoEm').dataset.mexeu = '1'; };
      }
      $('#pMinRap').innerHTML = e ? [[0.1, '10%'], [0.25, '¼'], [0.5, 'metade'], [1, '1 ' + embNome(ff)]]
        .map(([f, t]) => `<button type="button" data-f="${f}">${t}${f < 1 ? ` · ${num(e * f)} ${u}` : ''}</button>`).join('') : '';
      const mn = Number($('#pMin').value || 0);
      $('#pMinDica').textContent = e && mn ? `O aviso aparece quando restar ${num(mn)} ${u} (${emEmb(ff, mn)}).` : '';
    }
    $('#pMinRap').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; $('#pMin').value = Math.round(Number($('#pEmb').value) * Number(b.dataset.f) * 100) / 100; atualizar(); };
    $('#pEmbRap').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; $('#pEmb').value = b.dataset.v; $('#pUn').value = b.dataset.u; atualizar(); };
        ['pUn', 'pEmbNome'].forEach(id => $('#' + id).onchange = atualizar);
    $('#pEmb').oninput = () => { if (Number($('#pEmb').value) > 0 && !['g', 'ml'].includes($('#pUn').value)) $('#pUn').value = 'g'; atualizar(); };
    $('#pMin').oninput = atualizar;
    desenhar();
    if (base) setTimeout(() => $('#pVar') && $('#pVar').focus(), 400);
    if ($('#pOutraVar')) $('#pOutraVar').onclick = () => { m.hide(); setTimeout(() => editar(null, servs, sp, p), 350); };
    $('#pUsoMais').onclick = () => { if (!servs.length) return toast('Cadastre serviços primeiro.', 'info'); usos.push({ servico_id: servs[0].id, qtd: ['g', 'ml'].includes($('#pUn').value) ? 5 : 1 }); desenhar(); };
    $('#pSalvar').onclick = async () => {
      const nome = $('#pNome').value.trim(); if (!nome) return toast('Informe o nome.', 'erro');
      const b = $('#pSalvar'); carregando(b, true, 'Salvando...');
      try {
        const embV = Number($('#pEmb').value || 0);
        const dados = { empresa_id: APP.empresa.id, nome, categoria: $('#pCat').value.trim() || null, unidade: $('#pUn').value,
          marca: $('#pMarca').value.trim() || null, variacao: $('#pVar').value.trim() || null, codigo: $('#pCod').value.trim() || null,
          embalagem: embV > 0 ? embV : null, embalagem_nome: embV > 0 ? $('#pEmbNome').value : null,
          minimo: Number($('#pMin').value || 0), custo: $('#pCusto').value === '' ? null : Number($('#pCusto').value),
          preco_venda: $('#pVenda').value === '' ? null : Number($('#pVenda').value) };
        if (p) dados.ativo = $('#pAtivo').checked;
        let id = p?.id;
        if (p) { const r = await sb.from('produtos').update(dados).eq('id', p.id); if (r.error) throw r.error; }
        else {
          const r = await sb.from('produtos').insert(dados).select('id').single(); if (r.error) throw r.error; id = r.data.id;
          const ini = Number($('#pSaldo').value || 0) * ($('#pSaldoEm').value === 'emb' && embV > 0 ? embV : 1);
          if (ini > 0) { const r2 = await sb.from('estoque_mov').insert({ empresa_id: APP.empresa.id, produto_id: id, tipo: 'ajuste', qtd: ini, obs: 'Quantidade inicial' }); if (r2.error) throw r2.error; }
        }
        const d = await sb.from('servico_produtos').delete().eq('produto_id', id); if (d.error) throw d.error;
        const vistos = new Set();
        const linhas = usos.filter(u => u.servico_id && u.qtd > 0 && !vistos.has(u.servico_id) && vistos.add(u.servico_id))
          .map(u => ({ empresa_id: APP.empresa.id, servico_id: u.servico_id, produto_id: id, qtd: u.qtd }));
        if (linhas.length) { const r3 = await sb.from('servico_produtos').insert(linhas); if (r3.error) throw r3.error; }
        toast('Produto salvo!', 'ok'); m.hide(); APP.recarregarPagina();
      } catch (e) { toast(erroPt(e), 'erro'); carregando(b, false); }
    };
  }

  function movimentar(p) {
    let tipo = 'entrada';
    const m = modal('mMov', esc(nomeCompleto(p)), `
      <div class="muted small mb-2">Agora: <b>${qtdTxt(p, Number(p.saldo))}</b></div>
      <div class="formas mb-3" id="mvTipos">${['entrada', 'uso', 'venda', 'saida', 'ajuste'].map(t => `<button type="button" data-t="${t}"><i class="bi ${TIPOS[t][1]}"></i>${TIPOS[t][0].split(' (')[0]}</button>`).join('')}</div>
      <div class="row g-2">
        <div class="col-6"><label class="form-label" id="mvQtdL" for="mvQtd">Quantidade</label>
          <div class="input-group"><input class="form-control" type="number" step="0.01" min="0" id="mvQtd" inputmode="decimal">
            ${emb(p) ? `<select class="form-select" id="mvEm" style="max-width:52%"><option value="emb">${esc(embNome(p, 2))}</option><option value="med">${esc(un(p))}</option></select>`
              : `<span class="input-group-text">${esc(un(p))}</span>`}</div></div>
        <div class="col-12 d-none" id="mvUsoBox"><div class="row g-2">
          <div class="col-6"><label class="form-label" for="mvUsoN">Quantos atendimentos</label>
            <input class="form-control" type="number" step="1" min="1" id="mvUsoN" inputmode="numeric" placeholder="Ex.: 5"></div>
          <div class="col-6"><label class="form-label" for="mvUsoG">Gasto em cada um</label>
            <div class="input-group"><input class="form-control" type="number" step="0.01" min="0" id="mvUsoG" inputmode="decimal" value="${gastoPadrao(p) || ''}">
              <span class="input-group-text">${esc(un(p))}</span></div></div>
          <div class="col-12"><div class="muted small" id="mvUsoTotal"></div></div></div></div>
        <div class="col-6" id="mvValorBox"><label class="form-label" id="mvValorL">Quanto pagou (total)</label><input class="form-control" type="number" step="0.01" min="0" id="mvValor"></div>
        <div class="col-12"><label class="form-label">Observação</label><input class="form-control" id="mvObs" maxlength="120" placeholder="opcional"></div>
      </div>
      <div class="muted small mt-2" id="mvDica"></div>`,
      '<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="mvSalvar">Salvar</button>');
    const marcar = () => {
      $$('#mvTipos button').forEach(b => b.classList.toggle('ativo', b.dataset.t === tipo));
      $('#mvValorBox').classList.toggle('d-none', !['entrada', 'venda'].includes(tipo));
      $('#mvUsoBox').classList.toggle('d-none', tipo !== 'uso');
      $('#mvQtd').closest('.col-6').classList.toggle('d-none', tipo === 'uso');
      $('#mvValorL').textContent = tipo === 'venda' ? 'Valor da venda (total)' : 'Quanto pagou (total)';
      $('#mvQtdL').textContent = tipo === 'ajuste' ? 'Quantidade contada' : 'Quantidade';
      $('#mvDica').innerHTML = { entrada: 'Soma no estoque. O valor entra como saída no Financeiro ("Produtos e material").',
        venda: 'Tira do estoque. O valor entra como entrada no Financeiro ("Venda de produto").',
        uso: 'Atendimentos que não passaram pela Agenda: o sistema multiplica e tira do estoque. (Os concluídos na Agenda já descontam sozinhos.)',
        saida: 'Tira do estoque (uso fora de atendimento, quebrou, venceu...).', ajuste: 'Contou o estoque? Informe a quantidade real e o sistema corrige.' }[tipo];
      if (tipo === 'venda' && p.preco_venda) $('#mvValor').placeholder = moeda(p.preco_venda) + (emb(p) ? ' o ' + embNome(p) : ' cada');
      if ($('#mvEm') && !$('#mvEm').dataset.mexeu) $('#mvEm').value = tipo === 'saida' ? 'med' : 'emb';
    };
    // quantidade sempre gravada na medida (g, ml, un)
    const qtdMedida = () => tipo === 'uso' ? Number($('#mvUsoN').value || 0) * Number($('#mvUsoG').value || 0)
      : Number($('#mvQtd').value) * ($('#mvEm') && $('#mvEm').value === 'emb' ? emb(p) : 1);
    const totalUso = () => {
      const n = Number($('#mvUsoN').value || 0), g = Number($('#mvUsoG').value || 0), t = n * g, resta = Number(p.saldo) - t;
      $('#mvUsoTotal').innerHTML = n && g ? `${num(n)} × ${num(g)} ${esc(un(p))} = <b>${num(t)} ${esc(un(p))}</b> · fica com ${qtdTxt(p, Math.max(0, resta))}`
        + (resta <= Number(p.minimo) && Number(p.minimo) > 0 ? ' · <b class="text-danger">vai chegar no aviso</b>' : '') : '';
    };
    $('#mvUsoN').oninput = totalUso; $('#mvUsoG').oninput = totalUso; totalUso();
    if ($('#mvEm')) $('#mvEm').onchange = () => { $('#mvEm').dataset.mexeu = '1'; $('#mvQtd').oninput(); };
    marcar();
    $('#mvTipos').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { tipo = b.dataset.t; marcar(); } };
    $('#mvQtd').oninput = () => { if (tipo === 'venda' && p.preco_venda && !$('#mvValor').dataset.mexeu) $('#mvValor').value = ((qtdMedida() || 0) / (emb(p) || 1) * Number(p.preco_venda)).toFixed(2); };
    $('#mvValor').oninput = () => { $('#mvValor').dataset.mexeu = '1'; };
    $('#mvSalvar').onclick = async () => {
      const qtd = Math.round(qtdMedida() * 100) / 100;
      if (!(qtd > 0) && !(tipo === 'ajuste' && qtd === 0 && $('#mvQtd').value !== '')) return toast('Informe a quantidade.', 'erro');
      if (tipo !== 'ajuste' && tipo !== 'entrada' && qtd > Number(p.saldo) && !confirm('A quantidade é maior que o estoque. Continuar mesmo assim?')) return;
      const b = $('#mvSalvar'); carregando(b, true, 'Salvando...');
      const obsUso = tipo === 'uso' ? `${num(Number($('#mvUsoN').value))} atendimento(s) × ${num(Number($('#mvUsoG').value))} ${un(p)}` : '';
      const obs = [obsUso, $('#mvObs').value.trim()].filter(Boolean).join(' · ') || null;
      const { error } = await sb.from('estoque_mov').insert({ empresa_id: APP.empresa.id, produto_id: p.id, tipo: tipo === 'uso' ? 'saida' : tipo, qtd,
        valor: ['entrada', 'venda'].includes(tipo) && $('#mvValor').value ? Number($('#mvValor').value) : null, obs });
      if (error) { carregando(b, false); return toast(erroPt(error), 'erro'); }
      const resta = tipo === 'ajuste' ? qtd : tipo === 'entrada' ? Number(p.saldo) + qtd : Number(p.saldo) - qtd;
      if (tipo !== 'entrada' && Number(p.minimo) > 0 && resta <= Number(p.minimo)) toast(`Estoque acabando: ${nomeCompleto(p)} (restam ${num(Math.max(0, resta))} ${un(p)}). Hora de repor!`, 'erro');
      else toast('Estoque atualizado!', 'ok');
      m.hide(); APP.recarregarPagina();
    };
  }

  async function historico(p) {
    const { data, error } = await sb.from('estoque_mov').select('*').eq('produto_id', p.id).order('criado_em', { ascending: false }).limit(40);
    if (error) return toast(erroPt(error), 'erro');
    const m = modal('mHist', 'Histórico · ' + esc(nomeCompleto(p)), `<div class="lista">${(data || []).map(x => {
      const [n, ic, cor] = TIPOS[x.tipo];
      const sinal = x.tipo === 'entrada' ? '+' : x.tipo === 'ajuste' ? '=' : '−';
      return `<div class="item"><div class="hora" style="color:${cor}"><i class="bi ${ic}"></i></div>
        <div class="corpo"><div class="t">${sinal} ${qtdTxt(p, Number(x.qtd))} · <span class="fw-normal">${n}</span></div>
          <div class="s">${dataBR(x.criado_em)} ${D.horaBR(x.criado_em)}${x.valor ? ' · ' + moeda(x.valor) : ''}${x.obs ? ' · ' + esc(x.obs) : ''}</div></div>
        ${x.tipo !== 'consumo' ? `<button class="btn btn-ghost btn-icon btn-sm" data-desfazer="${x.id}" title="Desfazer"><i class="bi bi-arrow-counterclockwise"></i></button>` : ''}</div>`;
    }).join('') || '<div class="vazio py-3">Sem movimentos.</div>'}</div>`);
    $$('[data-desfazer]').forEach(b => b.onclick = async () => {
      if (!confirm('Desfazer este movimento? (O estoque e o financeiro voltam como estavam.)')) return;
      const { error: er } = await sb.from('estoque_mov').delete().eq('id', b.dataset.desfazer);
      if (er) return toast(erroPt(er), 'erro');
      toast('Desfeito.', 'ok'); m.hide(); APP.recarregarPagina();
    });
  }
})();
