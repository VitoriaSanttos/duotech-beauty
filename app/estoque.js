// =====================================================================
//  Estoque — produtos, entradas, vendas, baixa automática por serviço   (Lote 5)
// =====================================================================
/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO
 * =====================================================================
 *  Desenha a tela "Estoque" do painel. Nela a dona do studio:
 *    - cadastra produtos (henna, cera, máscara, luvas, cosméticos...);
 *    - registra compras, vendas, perdas e contagens;
 *    - diz quanto cada SERVIÇO gasta de cada produto (ex.: "Hidratação"
 *      gasta 5 g da máscara), para o estoque baixar sozinho;
 *    - recebe aviso quando um produto chega no MÍNIMO ("Hora de repor!").
 *
 *  TABELAS DO BANCO QUE ELE USA:
 *    - produtos         -> cadastro e SALDO atual de cada produto
 *    - estoque_mov      -> cada movimento (entrada, venda, saída, ajuste,
 *                          consumo). É o "extrato" do produto.
 *    - servico_produtos -> quanto cada serviço gasta de cada produto
 *    - servicos         -> lista de serviços (para escolher no cadastro)
 *
 *  QUEM FAZ AS CONTAS É O BANCO (gatilhos / triggers):
 *    - Ao gravar uma linha em estoque_mov, um gatilho do banco atualiza
 *      o saldo do produto e, se for compra ou venda, lança no Financeiro.
 *    - Ao CONCLUIR um atendimento na Agenda, outro gatilho baixa do
 *      estoque o que aquele serviço gasta (tipo "consumo").
 *    Este arquivo NÃO soma nem subtrai o saldo: ele só grava o movimento.
 *    Por quê? Porque assim a conta fica certa num lugar só, mesmo que
 *    duas pessoas mexam ao mesmo tempo em celulares diferentes.
 *
 *  ESTOQUE POR EMBALAGEM (g / ml):
 *    Você COMPRA em potes, mas GASTA em gramas. Por isso o produto tem:
 *      unidade  = medida do gasto ('g', 'ml', 'un'...)
 *      embalagem = quanto vem em cada pote (ex.: 1000 g)
 *    O saldo é sempre guardado na medida (g/ml). A tela converte para
 *    potes só para mostrar: 2500 g = "2,5 potes".
 *
 *  COMO SE REGISTRA:
 *    - window.PAGINAS_APP.estoque -> a tela do menu.
 *    - window.ESTOQUE.avisarBaixo -> usado pela Agenda depois de concluir
 *      um atendimento, para avisar se algum produto ficou baixo.
 *
 *  MAPA DAS SEÇÕES:
 *    1. Ajudantes de formatação (num, emb, embNome, qtdTxt, gastoPadrao...)
 *    2. avisarBaixo()  -> aviso de estoque mínimo após atendimento
 *    3. modal()        -> cria janelas do Bootstrap
 *    4. linha()        -> HTML de um produto na lista
 *    5. pagina()       -> tela principal (cartões, filtros, busca, grupos)
 *    6. editar()       -> cadastro/edição de produto e baixa automática
 *    7. movimentar()   -> entrada, vários atendimentos, venda, saída, contagem
 *    8. historico()    -> extrato do produto, com "Desfazer"
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.estoque = { titulo: 'Estoque', fn: pagina };

  // filtro = 'todos' | 'baixo' | 'inativos'; busca = texto digitado;
  // SP = lista "serviço gasta X do produto" (servico_produtos), guardada
  // aqui para os ajudantes abaixo consultarem.
  // Os pequenos ajudantes a seguir são "funções-flecha" (=>): funções
  // curtinhas escritas numa linha só. Exemplos do que devolvem:
  //   num(2.5)               -> "2,5"
  //   emb(pote de 1000 g)    -> 1000      (0 se não tem embalagem)
  //   embNome(p, 2)          -> "potes"   (plural quando é mais de 1)
  //   emEmb(p, 2500)         -> "2,5 potes"
  //   qtdTxt(p, 2500)        -> "2.500 g (2,5 potes)"
  //   custoUnit(p)           -> custo do pote ÷ tamanho = custo por grama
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
  // gastoPadrao(p) acha o gasto que MAIS se repete entre os serviços que
  // usam o produto (a "moda"). Ex.: serviços gastam 5, 5 e 8 g -> devolve 5.
  // Serve para já preencher o campo "Gasto em cada um" no lançamento.
  // nomeCompleto junta nome · marca · variação; chaveGrupo junta nome|marca
  // para agrupar as variações (tons/cores) do mesmo produto.
  const gastoPadrao = (p) => { const l = (SP || []).filter(x => x.produto_id === p.id).map(x => Number(x.qtd)).filter(Boolean); return l.length ? l.sort((a, b) => l.filter(v => v === b).length - l.filter(v => v === a).length)[0] : 0; };
  const nomeCompleto = (p) => [p.nome, p.marca, p.variacao].filter(Boolean).join(' · ');
  const chaveGrupo = (p) => `${String(p.nome || '').trim().toLowerCase()}|${String(p.marca || '').trim().toLowerCase()}`;
  const custoUnit = (p) => (emb(p) ? Number(p.custo || 0) / emb(p) : Number(p.custo || 0));

  // depois de concluir um atendimento: avisa se algum produto usado chegou no mínimo
  /*
   * avisarBaixo(empresaId, servicoIds)
   *   Recebe: o id do studio e a lista de serviços do atendimento concluído.
   *   Devolve: nada; só mostra um aviso se algum produto ficou no mínimo.
   *   Exemplo de aviso: "Estoque acabando: Máscara · Wella (restam 80 g).
   *   Hora de repor!"
   * Passo a passo: serviços -> produtos que eles usam -> quais estão com
   * saldo <= mínimo. new Set(...) remove repetidos da lista.
   * .in('coluna', lista) é o filtro "está dentro desta lista".
   * Está dentro de try/catch: se algo der errado, o aviso simplesmente não
   * aparece, sem atrapalhar a conclusão do atendimento.
   */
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
  // Deixa avisarBaixo disponível para outros arquivos (a Agenda chama).
  window.ESTOQUE = { avisarBaixo };
  // TIPOS: para cada tipo de movimento -> [nome, ícone, cor] usados na tela.
  const TIPOS = { entrada: ['Entrada (compra)', 'bi-box-arrow-in-down', 'var(--ok)'], venda: ['Venda', 'bi-bag-check', 'var(--gold)'],
    saida: ['Saída / perda', 'bi-box-arrow-up', 'var(--bad)'], consumo: ['Usado em atendimento', 'bi-magic', 'var(--rose)'], ajuste: ['Contagem (ajuste)', 'bi-arrow-repeat', '#7E8A97'],
    uso: ['Atendimentos', 'bi-scissors', 'var(--rose)'] };   // "uso": lança N atendimentos × gasto (grava como saída)

  /*
   * modal(id, titulo, corpo, rodape) — cria e ABRE uma janela do Bootstrap.
   *   Recebe: um id, o título, o HTML do meio e o HTML dos botões de baixo.
   *   Devolve: o "controle" do modal (m.hide() fecha).
   * Se já existia uma janela com esse id, ela é apagada antes, para não
   * ficarem duas iguais escondidas na página.
   */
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

  /*
   * linha(p, emGrupo) — devolve o HTML de UM produto na lista.
   *   p = o produto; emGrupo = true quando aparece dentro de um grupo de
   *   variações (aí só mostra a variação, ex.: "7.0", e não o nome todo).
   * Se saldo <= mínimo, o número fica vermelho com o selo "repor".
   * Produtos com embalagem ganham uma barrinha mostrando quanto resta do pote.
   */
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

  /*
   * pagina(box, app) — tela principal do Estoque.
   * Busca no banco, ao mesmo tempo (Promise.all): produtos, serviços
   * ativos e a tabela de gasto por serviço. Depois calcula os cartões:
   *   - Produtos ativos;  - Para repor (saldo <= mínimo);
   *   - Valor em estoque = soma de (saldo × custo por grama/unidade).
   */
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
    // Aplica o filtro escolhido E a busca por texto (procura em nome,
    // marca, variação, código e categoria, sem diferenciar maiúsculas).
    const lista = prods.filter(p => (filtro === 'todos' ? p.ativo : filtro === 'baixo' ? p.ativo && Number(p.saldo) <= Number(p.minimo) : !p.ativo)
      && (!busca || [p.nome, p.marca, p.variacao, p.codigo, p.categoria].filter(Boolean).join(' ').toLowerCase().includes(busca.toLowerCase())));
    // variações do mesmo produto (mesmo nome + marca) ficam juntas
    const grupos = [];
    lista.forEach(p => { const k = chaveGrupo(p); let g = grupos.find(x => x.k === k); if (!g) grupos.push(g = { k, itens: [] }); g.itens.push(p); });
    grupos.forEach(g => g.itens.sort((a, b) => String(a.variacao || '').localeCompare(String(b.variacao || ''), 'pt-BR', { numeric: true })));
    // Desenha a tela: cartões, filtros, busca e a lista. Grupo com um só
    // produto vira uma linha simples; com vários, ganha um cabeçalho com o
    // total e o botão "+ Variação".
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
    // Busca com "espera" (debounce): só pesquisa 350 milésimos de segundo
    // depois que a pessoa PARA de digitar, em vez de a cada letra.
    // Depois de redesenhar, devolve o cursor para o fim do campo de busca.
    let t; $('#esBusca').oninput = (ev) => { clearTimeout(t); t = setTimeout(() => { busca = ev.target.value; APP.recarregarPagina(); setTimeout(() => { const i = $('#esBusca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 350); };
    $('#esNovo').onclick = () => editar(null, servs, sp);
    $$('[data-var]').forEach(b => b.onclick = () => editar(null, servs, sp, prods.find(p => p.id === b.dataset.var)));
    $$('[data-edit]').forEach(b => b.onclick = () => editar(prods.find(p => p.id === b.dataset.edit), servs, sp));
    $$('[data-mov]').forEach(b => b.onclick = () => movimentar(prods.find(p => p.id === b.dataset.mov)));
    $$('[data-hist]').forEach(b => b.onclick = () => historico(prods.find(p => p.id === b.dataset.hist)));
  }

  /*
   * editar(p, servs, sp, base) — janela de cadastro/edição de produto.
   *   p     = produto a editar (ou null para novo)
   *   servs = lista de serviços; sp = gastos por serviço
   *   base  = quando é "nova variação", o produto que serve de modelo
   *   Exemplo: editar(null, servs, sp, coloracao70) abre "Nova variação"
   *   já com nome "Coloração", marca "Igora", pote etc., faltando só o tom.
   * usos = lista de { servico_id, qtd } -> "este serviço gasta qtd".
   */
  function editar(p, servs, sp, base) {
    let usos = sp.filter(x => p && x.produto_id === p.id).map(x => ({ servico_id: x.servico_id, qtd: Number(x.qtd) }));
    // nova variação: já vem com nome, marca, medida, embalagem, aviso e preços da outra
    const f = p || (base ? { nome: base.nome, marca: base.marca, categoria: base.categoria, unidade: base.unidade, embalagem: base.embalagem,
      embalagem_nome: base.embalagem_nome, minimo: base.minimo, custo: base.custo, preco_venda: base.preco_venda } : null);
    // Formulário do produto. Destaques:
    //   - "Como você compra": pote/frasco DE 1000 g (embalagem + medida);
    //   - "Quanto você tem hoje" (só no cadastro novo), em potes ou em g;
    //   - "Avisar quando chegar em": o estoque mínimo, com atalhos
    //     (10%, ¼, metade, 1 pote) para não precisar fazer conta;
    //   - "Baixa automática": quais serviços usam o produto e quanto.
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
    // desenhar() redesenha as linhas "serviço + quanto gasta" e liga os
    // campos à lista usos (mudou na tela -> muda na lista; "x" remove).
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
    // Atalhos: clicar em "metade" com pote de 1000 g põe 500 no mínimo;
    // clicar em "1 kg = 1000 g" preenche tamanho e medida de uma vez.
    // Se a pessoa digita um tamanho de pote, a medida vira 'g' sozinha,
    // porque pote "de 1000 unidades" não faz sentido para gastar 5 g.
    $('#pMinRap').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; $('#pMin').value = Math.round(Number($('#pEmb').value) * Number(b.dataset.f) * 100) / 100; atualizar(); };
    $('#pEmbRap').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; $('#pEmb').value = b.dataset.v; $('#pUn').value = b.dataset.u; atualizar(); };
        ['pUn', 'pEmbNome'].forEach(id => $('#' + id).onchange = atualizar);
    $('#pEmb').oninput = () => { if (Number($('#pEmb').value) > 0 && !['g', 'ml'].includes($('#pUn').value)) $('#pUn').value = 'g'; atualizar(); };
    $('#pMin').oninput = atualizar;
    desenhar();
    if (base) setTimeout(() => $('#pVar') && $('#pVar').focus(), 400);
    if ($('#pOutraVar')) $('#pOutraVar').onclick = () => { m.hide(); setTimeout(() => editar(null, servs, sp, p), 350); };
    $('#pUsoMais').onclick = () => { if (!servs.length) return toast('Cadastre serviços primeiro.', 'info'); usos.push({ servico_id: servs[0].id, qtd: ['g', 'ml'].includes($('#pUn').value) ? 5 : 1 }); desenhar(); };
    /*
     * Salvar o produto, em 3 passos:
     *   1) grava o produto (.update se editando; .insert se novo).
     *      .insert(...).select('id').single() pede ao banco para devolver
     *      o id da linha recém-criada (precisamos dele nos passos seguintes).
     *   2) se é novo e já tem quantidade, grava um movimento "ajuste" com a
     *      quantidade inicial (convertendo potes em g: 2 potes de 1000 = 2000).
     *      O saldo NÃO é gravado direto: o gatilho do banco calcula a partir
     *      do movimento, para o extrato sempre bater com o saldo.
     *   3) apaga os gastos antigos do produto e grava os novos (o "vistos"
     *      impede o mesmo serviço duas vezes).
     * try/catch: se qualquer passo falhar, cai no catch e mostra o erro.
     */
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

  /*
   * movimentar(p) — janela para registrar um movimento do produto p.
   * Tipos de movimento e POR QUE existem:
   *   entrada -> comprou: soma no estoque e lança DESPESA no Financeiro.
   *   uso     -> "Atendimentos": para atendimentos que NÃO passaram pela
   *              Agenda. Ex.: 5 atendimentos × 5 g = tira 25 g de uma vez.
   *              É gravado como 'saida' (os da Agenda já baixam sozinhos).
   *   venda   -> vendeu para cliente: tira do estoque e lança ENTRADA.
   *   saida   -> perdeu, quebrou, venceu: só tira do estoque.
   *   ajuste  -> contou a prateleira: informa o número real e o saldo é
   *              corrigido para ele (não soma nem subtrai).
   * Os lançamentos no Financeiro são feitos pelo gatilho do banco.
   */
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
    // marcar() mostra/esconde campos conforme o tipo escolhido (ex.: o valor
    // em R$ só aparece em compra e venda) e troca o texto de dica.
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
    // qtdMedida() acima converte o que foi digitado para g/ml/un:
    //   uso: atendimentos × gasto  (5 × 5 g = 25 g)
    //   outros: quantidade × tamanho do pote se escolheu "potes" (2 × 1000 = 2000 g)
    // totalUso() mostra a conta ao vivo e avisa se vai chegar no mínimo.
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
    // Ao digitar a quantidade numa venda, sugere o valor (qtd × preço),
    // a não ser que a pessoa já tenha mexido no valor à mão ("mexeu").
    //
    // Salvar: arredonda para 2 casas, confere se faz sentido (tirar mais
    // do que tem pede confirmação), grava UMA linha em estoque_mov e
    // calcula quanto vai restar só para decidir qual aviso mostrar.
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

  /*
   * historico(p) — mostra os últimos 40 movimentos do produto (o "extrato").
   *   Sinal: + entrada, = ajuste (contagem), − os demais.
   *   .limit(40) pede só 40 linhas ao banco, para abrir rápido.
   * "Desfazer" apaga o movimento; o gatilho do banco então devolve o saldo
   * e remove o lançamento do financeiro ligado a ele. Movimentos de
   * "consumo" (vindos de atendimento) não têm Desfazer aqui: para mexer
   * neles, edita-se o atendimento na Agenda.
   */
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
