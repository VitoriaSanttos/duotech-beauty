// =====================================================================
//  Estoque — produtos, entradas, vendas, baixa automática por serviço   (Lote 5)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.estoque = { titulo: 'Estoque', fn: pagina };

  let APP, filtro = 'todos', busca = '';
  const num = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const UNIDADES = [['un', 'unidade'], ['cx', 'caixa'], ['pct', 'pacote'], ['ml', 'ml'], ['g', 'grama'], ['fr', 'frasco']];
  const TIPOS = { entrada: ['Entrada (compra)', 'bi-box-arrow-in-down', 'var(--ok)'], venda: ['Venda', 'bi-bag-check', 'var(--gold)'],
    saida: ['Saída / perda', 'bi-box-arrow-up', 'var(--bad)'], consumo: ['Usado em atendimento', 'bi-magic', 'var(--rose)'], ajuste: ['Contagem (ajuste)', 'bi-arrow-repeat', '#7E8A97'] };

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

  async function pagina(box, app) {
    APP = app;
    const [rp, rs, rsp] = await Promise.all([
      sb.from('produtos').select('*').eq('empresa_id', APP.empresa.id).order('nome'),
      sb.from('servicos').select('id, nome').eq('empresa_id', APP.empresa.id).eq('ativo', true).order('nome'),
      sb.from('servico_produtos').select('*').eq('empresa_id', APP.empresa.id),
    ]);
    if (rp.error) throw rp.error;
    const prods = rp.data || [], servs = rs.data || [], sp = rsp.data || [];
    const ativos = prods.filter(p => p.ativo);
    const baixos = ativos.filter(p => Number(p.saldo) <= Number(p.minimo));
    const valor = ativos.reduce((s, p) => s + Math.max(0, Number(p.saldo)) * Number(p.custo || 0), 0);
    const lista = prods.filter(p => (filtro === 'todos' ? p.ativo : filtro === 'baixo' ? p.ativo && Number(p.saldo) <= Number(p.minimo) : !p.ativo)
      && (!busca || p.nome.toLowerCase().includes(busca.toLowerCase())));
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
        <div class="lista">${lista.map(p => { const baixo = Number(p.saldo) <= Number(p.minimo); const usos = sp.filter(x => x.produto_id === p.id);
          return `<div class="item">
            <div class="hora ${baixo ? 'text-danger' : ''}" style="min-width:64px"><b style="font-size:1.05rem">${num(p.saldo)}</b><div class="muted" style="font-size:.66rem">${esc(p.unidade)}</div></div>
            <div class="corpo"><div class="t">${esc(p.nome)} ${baixo && p.ativo ? '<span class="selo atrasada ms-1">repor</span>' : ''}</div>
              <div class="s">${p.categoria ? esc(p.categoria) + ' · ' : ''}mínimo ${num(p.minimo)}${p.custo ? ` · custo ${moeda(p.custo)}` : ''}${p.preco_venda ? ` · venda ${moeda(p.preco_venda)}` : ''}
                ${usos.length ? ` · <i class="bi bi-magic"></i> baixa em ${usos.length} serviço(s)` : ''}</div></div>
            <div class="d-flex gap-1">
              <button class="btn btn-soft btn-sm" data-mov="${p.id}"><i class="bi bi-arrow-left-right me-1"></i><span class="d-none d-sm-inline">Movimentar</span></button>
              <button class="btn btn-ghost btn-icon btn-sm" data-hist="${p.id}" title="Histórico"><i class="bi bi-clock-history"></i></button>
              <button class="btn btn-ghost btn-icon btn-sm" data-edit="${p.id}" title="Editar"><i class="bi bi-pencil"></i></button>
            </div>
          </div>`; }).join('') || `<div class="vazio py-4"><i class="bi bi-box-seam"></i>${filtro === 'baixo' ? 'Nada para repor. 🎉' : 'Cadastre seus produtos: henna, cera, gel, descartáveis, cosméticos para vender...'}</div>`}</div>
      </div>
      <p class="muted small"><i class="bi bi-magic me-1"></i><b>Baixa automática:</b> no produto, diga quanto cada serviço gasta. Ao <b>Concluir</b> o atendimento, o estoque desconta sozinho.
        Compras e vendas lançadas aqui entram no <b>Financeiro</b>.</p>`;
    $$('#esFiltro button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtro));
    $('#esFiltro').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { filtro = b.dataset.f; APP.recarregarPagina(); } };
    let t; $('#esBusca').oninput = (ev) => { clearTimeout(t); t = setTimeout(() => { busca = ev.target.value; APP.recarregarPagina(); setTimeout(() => { const i = $('#esBusca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 350); };
    $('#esNovo').onclick = () => editar(null, servs, sp);
    $$('[data-edit]').forEach(b => b.onclick = () => editar(prods.find(p => p.id === b.dataset.edit), servs, sp));
    $$('[data-mov]').forEach(b => b.onclick = () => movimentar(prods.find(p => p.id === b.dataset.mov)));
    $$('[data-hist]').forEach(b => b.onclick = () => historico(prods.find(p => p.id === b.dataset.hist)));
  }

  function editar(p, servs, sp) {
    let usos = sp.filter(x => p && x.produto_id === p.id).map(x => ({ servico_id: x.servico_id, qtd: Number(x.qtd) }));
    const m = modal('mProd', p ? 'Editar produto' : 'Novo produto', `
      <div class="row g-2">
        <div class="col-12"><label class="form-label">Nome *</label><input class="form-control" id="pNome" maxlength="80" value="${esc(p?.nome || '')}" placeholder="Ex.: Henna castanho médio"></div>
        <div class="col-7"><label class="form-label">Categoria</label><input class="form-control" id="pCat" maxlength="40" value="${esc(p?.categoria || '')}" placeholder="Ex.: Sobrancelha" list="catsProd">
          <datalist id="catsProd"><option>Sobrancelha</option><option>Unhas</option><option>Cílios</option><option>Laser</option><option>Descartáveis</option><option>Para vender</option></datalist></div>
        <div class="col-5"><label class="form-label">Unidade</label><select class="form-select" id="pUn">${UNIDADES.map(([k, n]) => `<option value="${k}" ${(p?.unidade || 'un') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        ${p ? '' : '<div class="col-6"><label class="form-label">Quantidade atual</label><input class="form-control" type="number" step="0.01" min="0" id="pSaldo" value="0"></div>'}
        <div class="col-6"><label class="form-label">Avisar quando chegar em</label><input class="form-control" type="number" step="0.01" min="0" id="pMin" value="${p?.minimo ?? 1}"></div>
        <div class="col-6"><label class="form-label">Custo (por ${'unidade'})</label><input class="form-control" type="number" step="0.01" min="0" id="pCusto" value="${p?.custo ?? ''}"></div>
        <div class="col-6"><label class="form-label">Preço de venda (se vende)</label><input class="form-control" type="number" step="0.01" min="0" id="pVenda" value="${p?.preco_venda ?? ''}"></div>
      </div>
      <hr>
      <label class="form-label"><i class="bi bi-magic me-1"></i>Baixa automática: quanto cada serviço gasta</label>
      <div id="pUsos"></div>
      <button type="button" class="btn btn-link btn-sm px-0 text-decoration-none" id="pUsoMais"><i class="bi bi-plus-circle me-1"></i>Serviço que usa este produto</button>
      ${p ? `<div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="pAtivo" ${p.ativo ? 'checked' : ''}><label class="form-check-label" for="pAtivo">Produto ativo</label></div>` : ''}`,
      '<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="pSalvar">Salvar</button>');
    const desenhar = () => {
      $('#pUsos').innerHTML = usos.map((u, k) => `<div class="d-flex gap-2 mb-2 align-items-center">
        <select class="form-select" data-s="${k}">${servs.map(s => `<option value="${s.id}" ${s.id === u.servico_id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
        <input class="form-control" style="width:90px" type="number" step="0.001" min="0.001" value="${u.qtd}" data-q="${k}" title="quantidade por atendimento">
        <button type="button" class="btn btn-ghost btn-icon" data-x="${k}"><i class="bi bi-x-lg"></i></button></div>`).join('')
        || '<div class="muted small mb-1">Nenhum. Ex.: "Design com henna" gasta 0,1 frasco de henna.</div>';
      $$('#pUsos [data-s]').forEach(x => x.onchange = () => { usos[x.dataset.s].servico_id = x.value; });
      $$('#pUsos [data-q]').forEach(x => x.oninput = () => { usos[x.dataset.q].qtd = Number(x.value); });
      $$('#pUsos [data-x]').forEach(x => x.onclick = () => { usos.splice(+x.dataset.x, 1); desenhar(); });
    };
    desenhar();
    $('#pUsoMais').onclick = () => { if (!servs.length) return toast('Cadastre serviços primeiro.', 'info'); usos.push({ servico_id: servs[0].id, qtd: 1 }); desenhar(); };
    $('#pSalvar').onclick = async () => {
      const nome = $('#pNome').value.trim(); if (!nome) return toast('Informe o nome.', 'erro');
      const b = $('#pSalvar'); carregando(b, true, 'Salvando...');
      try {
        const dados = { empresa_id: APP.empresa.id, nome, categoria: $('#pCat').value.trim() || null, unidade: $('#pUn').value,
          minimo: Number($('#pMin').value || 0), custo: $('#pCusto').value === '' ? null : Number($('#pCusto').value),
          preco_venda: $('#pVenda').value === '' ? null : Number($('#pVenda').value) };
        if (p) dados.ativo = $('#pAtivo').checked;
        let id = p?.id;
        if (p) { const r = await sb.from('produtos').update(dados).eq('id', p.id); if (r.error) throw r.error; }
        else {
          const r = await sb.from('produtos').insert(dados).select('id').single(); if (r.error) throw r.error; id = r.data.id;
          const ini = Number($('#pSaldo').value || 0);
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
    const m = modal('mMov', esc(p.nome), `
      <div class="muted small mb-2">Agora: <b>${num(p.saldo)} ${esc(p.unidade)}</b></div>
      <div class="formas mb-3" id="mvTipos">${['entrada', 'venda', 'saida', 'ajuste'].map(t => `<button type="button" data-t="${t}"><i class="bi ${TIPOS[t][1]}"></i>${TIPOS[t][0].split(' (')[0]}</button>`).join('')}</div>
      <div class="row g-2">
        <div class="col-6"><label class="form-label" id="mvQtdL">Quantidade</label><input class="form-control" type="number" step="0.01" min="0" id="mvQtd"></div>
        <div class="col-6" id="mvValorBox"><label class="form-label" id="mvValorL">Quanto pagou (total)</label><input class="form-control" type="number" step="0.01" min="0" id="mvValor"></div>
        <div class="col-12"><label class="form-label">Observação</label><input class="form-control" id="mvObs" maxlength="120" placeholder="opcional"></div>
      </div>
      <div class="muted small mt-2" id="mvDica"></div>`,
      '<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="mvSalvar">Salvar</button>');
    const marcar = () => {
      $$('#mvTipos button').forEach(b => b.classList.toggle('ativo', b.dataset.t === tipo));
      $('#mvValorBox').classList.toggle('d-none', !['entrada', 'venda'].includes(tipo));
      $('#mvValorL').textContent = tipo === 'venda' ? 'Valor da venda (total)' : 'Quanto pagou (total)';
      $('#mvQtdL').textContent = tipo === 'ajuste' ? 'Quantidade contada' : 'Quantidade';
      $('#mvDica').innerHTML = { entrada: 'Soma no estoque. O valor entra como saída no Financeiro ("Produtos e material").',
        venda: 'Tira do estoque. O valor entra como entrada no Financeiro ("Venda de produto").',
        saida: 'Tira do estoque (uso fora de atendimento, quebrou, venceu...).', ajuste: 'Contou o estoque? Informe a quantidade real e o sistema corrige.' }[tipo];
      if (tipo === 'venda' && p.preco_venda) $('#mvValor').placeholder = moeda(p.preco_venda) + ' cada';
    };
    marcar();
    $('#mvTipos').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { tipo = b.dataset.t; marcar(); } };
    $('#mvQtd').oninput = () => { if (tipo === 'venda' && p.preco_venda && !$('#mvValor').dataset.mexeu) $('#mvValor').value = (Number($('#mvQtd').value || 0) * Number(p.preco_venda)).toFixed(2); };
    $('#mvValor').oninput = () => { $('#mvValor').dataset.mexeu = '1'; };
    $('#mvSalvar').onclick = async () => {
      const qtd = Number($('#mvQtd').value);
      if (!(qtd > 0) && !(tipo === 'ajuste' && qtd === 0 && $('#mvQtd').value !== '')) return toast('Informe a quantidade.', 'erro');
      if (tipo !== 'ajuste' && tipo !== 'entrada' && qtd > Number(p.saldo) && !confirm('A quantidade é maior que o estoque. Continuar mesmo assim?')) return;
      const b = $('#mvSalvar'); carregando(b, true, 'Salvando...');
      const { error } = await sb.from('estoque_mov').insert({ empresa_id: APP.empresa.id, produto_id: p.id, tipo, qtd,
        valor: ['entrada', 'venda'].includes(tipo) && $('#mvValor').value ? Number($('#mvValor').value) : null, obs: $('#mvObs').value.trim() || null });
      if (error) { carregando(b, false); return toast(erroPt(error), 'erro'); }
      toast('Estoque atualizado!', 'ok'); m.hide(); APP.recarregarPagina();
    };
  }

  async function historico(p) {
    const { data, error } = await sb.from('estoque_mov').select('*').eq('produto_id', p.id).order('criado_em', { ascending: false }).limit(40);
    if (error) return toast(erroPt(error), 'erro');
    const m = modal('mHist', 'Histórico · ' + esc(p.nome), `<div class="lista">${(data || []).map(x => {
      const [n, ic, cor] = TIPOS[x.tipo];
      const sinal = x.tipo === 'entrada' ? '+' : x.tipo === 'ajuste' ? '=' : '−';
      return `<div class="item"><div class="hora" style="color:${cor}"><i class="bi ${ic}"></i></div>
        <div class="corpo"><div class="t">${sinal} ${num(x.qtd)} ${esc(p.unidade)} · <span class="fw-normal">${n}</span></div>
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
