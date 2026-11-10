// =====================================================================
//  Financeiro — lançamentos do mês, contas a pagar e a receber
// =====================================================================
/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO
 * =====================================================================
 *  Este arquivo desenha a tela "Financeiro" do painel do studio
 *  (menu lateral > Financeiro). Ali a dona do studio vê:
 *    - quanto ENTROU e quanto SAIU de dinheiro no mês;
 *    - o LUCRO do mês (entradas - saídas);
 *    - as CONTAS A PAGAR (despesas que ainda não foram pagas);
 *    - o que está A RECEBER (atendimentos e pacotes ainda não pagos).
 *
 *  TABELAS DO BANCO (Supabase) QUE ELE USA:
 *    - financeiro   -> cada linha é um lançamento (entrada ou saída).
 *    - agendamentos -> os atendimentos da agenda (para o "A receber").
 *
 *  IMPORTANTE: quando um atendimento é marcado como CONCLUÍDO e PAGO,
 *  quem cria a entrada no financeiro é o próprio BANCO, através de um
 *  "gatilho" (trigger). Trigger é uma regrinha guardada dentro do banco
 *  que roda sozinha sempre que uma linha muda. Por isso este arquivo
 *  NÃO cria a entrada do atendimento: ele só marca "pago = true" no
 *  agendamento, e o banco faz o resto. Assim nunca há lançamento
 *  duplicado, mesmo que a tela seja aberta em dois celulares.
 *
 *  COMO A TELA SE REGISTRA:
 *    O painel tem um "catálogo de páginas" chamado window.PAGINAS_APP.
 *    Este arquivo coloca nele a chave "financeiro" com o título e a
 *    função que desenha a tela (pagina). O painel chama essa função
 *    quando a pessoa clica no menu.
 *
 *  MAPA DAS SEÇÕES:
 *    1. Constantes (categorias e formas de pagamento)
 *    2. pagina()       -> busca os dados e desenha os cartões e as abas
 *         2a. aba Lançamentos
 *         2b. aba Contas a pagar
 *         2c. aba A receber
 *    3. lancamento()   -> janela (modal) para criar/editar/excluir
 * =====================================================================
 */

// Tudo fica dentro de uma "função que se chama sozinha" (function(){...})();
// Isso cria uma caixinha fechada: as variáveis daqui de dentro não se
// misturam com as variáveis dos outros arquivos do sistema.
(function () {
  // window.DB é a "caixa de ferramentas" compartilhada do sistema.
  // A linha de baixo "desembrulha" as ferramentas que vamos usar:
  //   sb       -> conexão com o banco Supabase
  //   $ / $$   -> atalhos para achar elementos na tela (um / vários)
  //   esc      -> limpa texto antes de pôr no HTML (evita código malicioso)
  //   moeda    -> formata número como dinheiro: 1234.5 vira "R$ 1.234,50"
  //   toast    -> mostra aquele aviso rapidinho no canto da tela
  //   erroPt   -> traduz mensagens de erro do banco para português
  //   carregando -> põe o botão em modo "Salvando..."
  //   dataBR   -> transforma "2026-10-11" em "11/10/2026"
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.financeiro = { titulo: 'Financeiro', fn: pagina };

  // Listas fixas usadas nos menus do formulário de lançamento.
  // CAT_ENT = categorias de ENTRADA, CAT_SAI = categorias de SAÍDA.
  // FORMAS é um "dicionário": a chave (pix, cartao_credito...) é o que
  // fica gravado no banco; o valor ('Pix', 'Crédito'...) é o que aparece na tela.
  const CAT_ENT = ['Atendimento avulso', 'Venda de produto', 'Pacote', 'Curso/mentoria', 'Outros'];
  const CAT_SAI = ['Material', 'Aluguel', 'Energia/Água', 'Internet/Telefone', 'Marketing', 'Cursos', 'Impostos', 'Taxas de cartão', 'Equipamentos', 'Salários', 'Pró-labore', 'Outros'];
  const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Crédito', cartao_debito: 'Débito', boleto: 'Boleto', transferencia: 'Transferência' };

  // Variáveis que "lembram" o estado da tela enquanto ela está aberta:
  //   APP    -> informações do studio logado (APP.empresa.id etc.)
  //   mes    -> o dia 1º do mês que está sendo mostrado (começa no mês atual)
  //   aba    -> qual aba está aberta ('lanc', 'pagar' ou 'receber')
  //   filtro -> na aba Lançamentos: 'todos', 'entrada' ou 'saida'
  let APP, mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1), aba = 'lanc', filtro = 'todos';

  // limites() devolve o primeiro e o último dia do mês escolhido, no
  // formato que o banco entende ("AAAA-MM-DD").
  // Exemplo: se mes = outubro/2026, devolve ['2026-10-01', '2026-10-31'].
  // Truque: new Date(ano, mês + 1, 0) = "dia zero do mês seguinte" = último
  // dia deste mês. D.isoLocal usa o fuso do Brasil (horário local) para a
  // data não "pular" um dia, como acontece quando se usa o horário de Londres (UTC).
  const limites = () => [D.isoLocal(mes), D.isoLocal(new Date(mes.getFullYear(), mes.getMonth() + 1, 0))];

  /*
   * pagina(box, app) — desenha a tela inteira do Financeiro.
   *   Recebe: box = o pedaço da tela onde vamos desenhar;
   *           app = dados do studio logado.
   *   Devolve: nada (ela "pinta" o HTML dentro de box).
   * É "async" porque precisa ESPERAR (await) o banco responder.
   */
  async function pagina(box, app) {
    APP = app;
    const [de, ate] = limites();

    // Promise.all faz as 4 consultas ao banco AO MESMO TEMPO e espera
    // todas terminarem (mais rápido do que uma depois da outra).
    // Cada consulta segue o padrão do Supabase:
    //   sb.from('tabela')   -> escolhe a tabela
    //   .select('*')        -> quais colunas trazer (* = todas)
    //   .eq('coluna', v)    -> filtro "igual a" (equal)
    //   .gte / .lte         -> "maior ou igual" / "menor ou igual" (para datas)
    //   .not(...), .or(...) -> filtros de "não" e de "ou"
    //   .order('coluna')    -> ordenação
    // O filtro empresa_id garante que cada studio só vê os próprios dados.
    const [rl, rp, rr, re] = await Promise.all([
      // Lançamentos do mês
      sb.from('financeiro')
        .select('*')
        .eq('empresa_id', APP.empresa.id)
        .gte('data', de)
        .lte('data', ate)
        .order('data', { ascending: false })
        .order('criado_em', { ascending: false }),

      // Contas a pagar (saídas pendentes)
      sb.from('financeiro')
        .select('*')
        .eq('empresa_id', APP.empresa.id)
        .eq('tipo', 'saida')
        .eq('pago', false)
        .order('vencimento'),

      // A receber (agendamentos ainda não pagos)
      sb.from('agendamentos')
        .select(`
          id,
          inicio,
          status,
          servico_nome,
          preco,
          desconto,
          forma_pagamento,
          pago,
          sinal_valor,
          sinal_pago,
          sinal_ate,
          clientes(nome, whatsapp)
        `)
        .eq('empresa_id', APP.empresa.id)
        .not('status', 'in', '("cancelado","faltou")')
        .eq('pago', false)
        .or('forma_pagamento.is.null,forma_pagamento.not.in.(cortesia,pacote)')
        .order('inicio', { ascending: true }),

      // A receber (entradas lançadas e ainda não recebidas — ex.: pacote pago no fim)
      sb.from('financeiro')
        .select('*')
        .eq('empresa_id', APP.empresa.id)
        .eq('tipo', 'entrada')
        .eq('pago', false)
        .order('vencimento', { ascending: true, nullsFirst: false })
    ]);

    // Cada resposta vem como { data, error }. Se alguma deu erro, paramos
    // aqui ("throw") e o painel mostra a mensagem de erro.
    // "|| []" significa: se não veio nada, use uma lista vazia.
    if (rl.error) throw rl.error;
    if (rp.error) throw rp.error;
    if (rr.error) throw rr.error;
    if (re.error) throw re.error;
    const entPend = re.data || [];

    const lanc = rl.data || [];
    const pagar = rp.data || [];

    /*
     * A receber:
     *   valor do serviço
     *   - desconto
     *   - sinal já recebido
     *   = saldo restante
     */
    // .map() passa por cada atendimento e devolve uma versão "turbinada"
    // dele, com 3 campos calculados. Depois, .filter() joga fora quem já
    // não deve nada (saldo 0).
    // Exemplo: preço 150, desconto 10, sinal pago 40 -> saldo 100.
    // Math.max(..., 0) evita valor negativo se o desconto for maior que o preço.
    const receber = (rr.data || [])
      .map(a => {
        const valor = Math.max(Number(a.preco || 0) - Number(a.desconto || 0), 0);
        const sinal = a.sinal_pago ? Math.min(Number(a.sinal_valor || 0), valor) : 0;
        const saldo = Math.max(valor - sinal, 0);
        return { ...a, valorTotal: valor, sinalRecebido: sinal, saldoReceber: saldo };
      })
      .filter(a => a.saldoReceber > 0);

    // soma(lista) soma o campo "valor" de todos os itens da lista.
    // .reduce() "acumula": começa em 0 e vai somando item por item.
    // Exemplo: soma([{valor: 50}, {valor: 30}]) = 80.
    // Repare que entradas e saídas só contam se pago = true: o lucro do
    // mês considera só o dinheiro que realmente entrou/saiu (regime de caixa).
    const soma = (l) => l.reduce((s, x) => s + Number(x.valor || 0), 0);

    const ent = soma(lanc.filter(x => x.tipo === 'entrada' && x.pago));
    const sai = soma(lanc.filter(x => x.tipo === 'saida' && x.pago));
    const totPagar = soma(pagar);
    const totReceber = receber.reduce((s, a) => s + Number(a.saldoReceber || 0), 0) + soma(entPend);
    const nReceber = receber.length + entPend.length;

    // Nome do mês por extenso em português, com a 1ª letra maiúscula.
    // Exemplo: "outubro de 2026" vira "Outubro de 2026".
    const nomeMes = mes
      .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
      .replace(/^./, c => c.toUpperCase());

    // Agora desenhamos a tela. O texto entre crases (`...`) é um
    // "template literal": um texto que pode ter várias linhas e onde
    // ${ ... } é trocado pelo valor de uma variável. Ex.: ${moeda(ent)}
    // vira "R$ 2.300,00". Aqui ele monta: setas de mês, os 4 cartões
    // (Entradas, Saídas, Lucro, A receber) e os botões das 3 abas.
    box.innerHTML = `
      <div class="d-flex align-items-center gap-2 mb-3">
        <button class="btn btn-ghost btn-icon" id="mesAnt"><i class="bi bi-chevron-left"></i></button>
        <div class="fw-600 text-center" style="color:var(--plum);min-width:150px">${nomeMes}</div>
        <button class="btn btn-ghost btn-icon" id="mesProx"><i class="bi bi-chevron-right"></i></button>
        ${APP.membro ? '' : '<button class="btn btn-rose ms-auto" id="btnLanc"><i class="bi bi-plus-lg me-1"></i>Lançamento</button>'}
      </div>
      <div class="row g-3 mb-3">
        <div class="col-6 col-xl-3"><div class="kpi ok"><div class="ic"><i class="bi bi-arrow-down-circle"></i></div><div class="valor">${moeda(ent)}</div><div class="rotulo">Entradas</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi bad"><div class="ic"><i class="bi bi-arrow-up-circle"></i></div><div class="valor">${moeda(sai)}</div><div class="rotulo">Saídas</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi gold"><div class="ic"><i class="bi bi-piggy-bank"></i></div><div class="valor" style="color:${ent - sai < 0 ? 'var(--bad)' : ''}">${moeda(ent - sai)}</div><div class="rotulo">Lucro do mês</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div class="valor">${moeda(totReceber)}</div><div class="rotulo">A receber · a pagar ${moeda(totPagar)}</div></div></div>
      </div>
      <div class="abas" id="finAbas">
        <button data-a="lanc">Lançamentos</button>
        <button data-a="pagar">Contas a pagar${pagar.length ? ` (${pagar.length})` : ''}</button>
        <button data-a="receber">A receber${nReceber ? ` (${nReceber})` : ''}</button>
      </div>
      <div id="finConteudo"></div>`;

    // Liga os botões: "onclick" diz o que fazer quando a pessoa clica.
    // As setas trocam o mês e mandam o painel redesenhar a página.
    $('#mesAnt').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() - 1, 1); APP.recarregarPagina(); };
    $('#mesProx').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1); APP.recarregarPagina(); };
    if ($('#btnLanc')) $('#btnLanc').onclick = () => lancamento(null);
    $('#finAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; mostrar(); } };

    // mostrar() desenha só o CONTEÚDO da aba escolhida (embaixo dos
    // botões das abas). Ela não busca nada no banco de novo: reaproveita
    // as listas já carregadas acima, por isso trocar de aba é instantâneo.
    function mostrar() {
      $$('#finAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
      const c = $('#finConteudo');

      // ---------------------------------------------------------------
      //  LANÇAMENTOS
      // ---------------------------------------------------------------
      if (aba === 'lanc') {
        // Aplica o filtro Todos/Entradas/Saídas. Lançamentos que vieram de
        // um atendimento (têm agendamento_id) não abrem para edição aqui,
        // porque foram criados pelo gatilho do banco: para mudá-los, a
        // pessoa deve editar o atendimento na Agenda.
        const l = lanc.filter(x => filtro === 'todos' || x.tipo === filtro);
        c.innerHTML = `
          <div class="filtros mb-2" id="finFiltro"><button data-f="todos">Todos</button><button data-f="entrada">Entradas</button><button data-f="saida">Saídas</button></div>
          <div class="card-db p-2"><div class="lista">${l.map(x => `
            <div class="item" ${x.agendamento_id ? '' : `data-ed="${x.id}" style="cursor:pointer"`}>
              <span class="mais-ic" style="width:36px;height:36px;background:${x.tipo === 'entrada' ? 'var(--ok)' : 'var(--bad)'}"><i class="bi ${x.agendamento_id ? 'bi-calendar-check' : x.tipo === 'entrada' ? 'bi-arrow-down' : 'bi-arrow-up'}"></i></span>
              <div class="corpo"><div class="t">${esc(x.descricao || x.categoria)}</div>
                <div class="s">${dataBR(x.data)} · ${esc(x.categoria)}${x.forma ? ' · ' + (FORMAS[x.forma] || x.forma) : ''}${x.pago ? '' : ' · <b class="text-danger">pendente</b>'}</div></div>
              <b style="color:${x.tipo === 'entrada' ? 'var(--ok)' : 'var(--bad)'};white-space:nowrap">${x.tipo === 'entrada' ? '+' : '−'} ${moeda(x.valor)}</b>
            </div>`).join('') || '<div class="vazio"><i class="bi bi-wallet2"></i>Nenhum lançamento neste mês.</div>'}</div></div>
          <p class="muted small mt-2"><i class="bi bi-calendar-check me-1"></i>Atendimentos concluídos e recebidos entram sozinhos. Para mudar, abra o atendimento na Agenda.</p>`;
        $$('#finFiltro button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtro));
        $('#finFiltro').onclick = (e) => { const b = e.target.closest('button'); if (b) { filtro = b.dataset.f; mostrar(); } };
        $$('[data-ed]', c).forEach(el => el.onclick = () => lancamento(lanc.find(x => x.id === el.dataset.ed)));
      }

      // ---------------------------------------------------------------
      //  CONTAS A PAGAR
      // ---------------------------------------------------------------
      if (aba === 'pagar') {
        // Lista as despesas não pagas. Se a data de vencimento já passou
        // (é "menor" que hoje), a data fica vermelha e aparece "vencida".
        // Datas no formato "AAAA-MM-DD" podem ser comparadas como texto.
        const hoje = D.hojeISO();
        c.innerHTML = `<div class="card-db p-2"><div class="lista">${pagar.map(x => {
          const venc = x.vencimento && x.vencimento < hoje;
          return `<div class="item">
            <div class="hora" style="min-width:60px;font-size:.78rem;${venc ? 'color:var(--bad)' : ''}">${x.vencimento ? dataBR(x.vencimento).slice(0, 5) : '—'}</div>
            <div class="corpo" data-ed="${x.id}" style="cursor:pointer"><div class="t">${esc(x.descricao || x.categoria)}</div><div class="s">${esc(x.categoria)}${venc ? ' · <b class="text-danger">vencida</b>' : ''}</div></div>
            <b style="white-space:nowrap">${moeda(x.valor)}</b>
            <button class="btn btn-soft btn-sm" data-pg="${x.id}">Paguei</button></div>`; }).join('') || '<div class="vazio"><i class="bi bi-emoji-smile"></i>Nenhuma conta pendente.</div>'}</div></div>`;
        // Botão "Paguei": .update() muda colunas de uma linha que já existe.
        // Marcamos pago = true e a data vira hoje (o dia em que o dinheiro saiu).
        $$('[data-pg]', c).forEach(b => b.onclick = async () => {
          const { error } = await sb.from('financeiro').update({ pago: true, data: D.hojeISO() }).eq('id', b.dataset.pg);
          if (error) return toast(erroPt(error), 'erro'); toast('Conta paga!', 'ok'); APP.recarregarPagina();
        });
        $$('[data-ed]', c).forEach(el => el.onclick = () => lancamento(pagar.find(x => x.id === el.dataset.ed)));
      }

      // ---------------------------------------------------------------
      //  A RECEBER
      //  Só atendimentos CONCLUÍDOS têm o botão "Recebi" (é o trigger do
      //  banco que lança a entrada quando status = concluido e pago).
      //  Os futuros aparecem apenas como previsão ("Agendado").
      // ---------------------------------------------------------------
      if (aba === 'receber') {
        // Esta aba tem duas partes:
        //   1) "Pacotes e outros valores combinados": entradas do financeiro
        //      ainda não recebidas (ex.: pacote que a cliente paga no fim).
        //   2) "Atendimentos": agendamentos com saldo a receber.
        const hoje = D.hojeISO();
        c.innerHTML = `
          ${entPend.length ? `<div class="card-db p-2 mb-3">
            <div class="small fw-600 px-2 pt-1" style="color:var(--plum)"><i class="bi bi-box2-heart me-1"></i>Pacotes e outros valores combinados</div>
            <div class="lista">${entPend.map(x => {
              const venc = x.vencimento || x.data, atras = venc && venc < hoje;
              return `<div class="item">
                <div class="hora" style="min-width:60px;font-size:.78rem;${atras ? 'color:var(--bad)' : ''}">${venc ? dataBR(venc).slice(0, 5) : '—'}</div>
                <div class="corpo"><div class="t">${esc(x.descricao || x.categoria)}</div><div class="s">${esc(x.categoria)}${atras ? ' · <b class="text-danger">atrasado</b>' : ''}</div></div>
                <b style="white-space:nowrap">${moeda(x.valor)}</b>
                <select class="form-select form-select-sm" style="width:auto" data-fforma="${x.id}">${Object.entries(FORMAS).slice(0, 4)
                  .map(([k, n]) => `<option value="${k}" ${x.forma === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
                <button class="btn btn-soft btn-sm" data-frec="${x.id}">Recebi</button></div>`; }).join('')}</div></div>` : ''}
          <div class="card-db p-2">
            ${entPend.length ? '<div class="small fw-600 px-2 pt-1" style="color:var(--plum)"><i class="bi bi-calendar-check me-1"></i>Atendimentos</div>' : ''}
            <div class="lista">
              ${receber.map(a => `
                <div class="item">

                  <div class="hora" style="min-width:60px;font-size:.78rem">
                    ${dataBR(a.inicio).slice(0, 5)}
                  </div>

                  <div class="corpo">
                    <div class="t">${esc(a.clientes?.nome || 'Cliente')}</div>
                    <div class="s">
                      ${esc(a.servico_nome)}
                      · Total ${moeda(a.valorTotal)}
                      ${a.sinalRecebido > 0 ? ` · Sinal ${moeda(a.sinalRecebido)}` : ''}
                    </div>
                  </div>

                  <b style="white-space:nowrap">${moeda(a.saldoReceber)}</b>

                  ${a.status === 'concluido' ? `
                    <select
                      class="form-select form-select-sm"
                      style="width:auto"
                      data-forma="${a.id}">
                      ${Object.entries(FORMAS)
                        .slice(0, 4)
                        .map(([k, n]) => `
                          <option value="${k}" ${a.forma_pagamento === k ? 'selected' : ''}>${n}</option>
                        `)
                        .join('')}
                    </select>

                    <button class="btn btn-soft btn-sm" data-rec="${a.id}">Recebi</button>
                  ` : `
                    <span class="badge text-bg-secondary">Agendado</span>
                  `}

                </div>
              `).join('') || `
                <div class="vazio">
                  <i class="bi bi-emoji-smile"></i>
                  ${entPend.length ? 'Nenhum atendimento a receber.' : 'Nada para receber. Tudo em dia!'}
                </div>
              `}
            </div>
          </div>`;

        // Botão "Recebi" de um ATENDIMENTO: só marcamos o agendamento como
        // pago, com a forma escolhida. NÃO criamos lançamento aqui — o
        // gatilho do banco percebe a mudança e lança a entrada sozinho.
        $$('[data-rec]', c).forEach(b => b.onclick = async () => {
          const forma = $(`[data-forma="${b.dataset.rec}"]`).value;

          const { error } = await sb
            .from('agendamentos')
            .update({ pago: true, forma_pagamento: forma })
            .eq('id', b.dataset.rec);

          if (error) return toast(erroPt(error), 'erro');

          toast('Recebido! Entrou no financeiro.', 'ok');
          APP.recarregarPagina();
        });

        // valor combinado (pacote no fim etc.): entra no caixa na data de hoje
        $$('[data-frec]', c).forEach(b => b.onclick = async () => {
          const forma = $(`[data-fforma="${b.dataset.frec}"]`).value;
          const { error } = await sb.from('financeiro').update({ pago: true, forma, data: D.hojeISO() }).eq('id', b.dataset.frec);
          if (error) return toast(erroPt(error), 'erro');
          toast('Recebido! Entrou no caixa de hoje. 💰', 'ok');
          APP.recarregarPagina();
        });
      }
    }
    mostrar();
  }

  // =================================================================
  //  MODAL DE LANÇAMENTO (entrada / saída)
  // =================================================================
  /*
   * lancamento(x) — abre a janela (modal) para lançar ou editar.
   *   Recebe: x = o lançamento a editar, ou null para criar um novo.
   *   Devolve: nada; ao salvar, grava no banco e recarrega a página.
   *   Exemplo: lancamento(null) abre o formulário vazio de "Novo lançamento".
   *
   * "Modal" é aquela janelinha que aparece por cima da tela, escurecendo o
   * fundo. Quem cuida dela é o Bootstrap (biblioteca de visual). Criamos a
   * "moldura" do modal uma única vez no fim da página (insertAdjacentHTML)
   * e, a cada abertura, só trocamos o conteúdo de dentro.
   */
  function lancamento(x) {
    if (!$('#mLanc')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mLanc" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    let tipo = x?.tipo || 'saida';
    $('#mLanc .modal-dialog').innerHTML = `
      <form class="modal-content" id="fLanc">
        <div class="modal-header"><h5 class="modal-title">${x ? 'Editar lançamento' : 'Novo lançamento'}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <div class="abas" id="lTipo"><button type="button" data-t="entrada"><i class="bi bi-arrow-down me-1"></i>Entrada</button><button type="button" data-t="saida"><i class="bi bi-arrow-up me-1"></i>Saída / despesa</button></div>
          <div class="row g-3">
            <div class="col-7"><label class="form-label">Categoria</label><select class="form-select" id="lCat"></select></div>
            <div class="col-5"><label class="form-label">Valor (R$)</label><input class="form-control" id="lValor" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${x ? Number(x.valor).toFixed(2) : ''}"></div>
            <div class="col-12"><label class="form-label">Descrição</label><input class="form-control" id="lDesc" maxlength="120" value="${esc(x?.descricao || '')}" placeholder="Ex.: Pinças novas, aluguel da sala"></div>
            <div class="col-6"><label class="form-label">Forma</label><select class="form-select" id="lForma"><option value="">—</option>${Object.entries(FORMAS).map(([k, n]) => `<option value="${k}" ${x?.forma === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="col-6"><label class="form-label">Data</label><input class="form-control" id="lData" type="date" required value="${x?.data || D.hojeISO()}"></div>
            <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="lPago" ${x ? (x.pago ? 'checked' : '') : 'checked'}><label class="form-check-label" for="lPago" id="lPagoLbl">Já paguei</label></div></div>
            <div class="col-6 d-none" id="lVencBox"><label class="form-label">Vence em</label><input class="form-control" id="lVenc" type="date" value="${x?.vencimento || ''}"></div>
            ${x ? '' : `<div class="col-6" id="lRepBox"><label class="form-label">Repetir</label><select class="form-select" id="lRep"><option value="1">Só este mês</option>${[2, 3, 6, 12].map(n => `<option value="${n}">${n} meses</option>`).join('')}</select></div>`}
          </div>
        </div>
        <div class="modal-footer justify-content-between">
          ${x ? '<button type="button" class="btn btn-link text-danger text-decoration-none px-0" id="lExcluir"><i class="bi bi-trash me-1"></i>Excluir</button>' : '<span></span>'}
          <div class="d-flex gap-2"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="lSalvar">Salvar</button></div>
        </div>
      </form>`;
    // ajustar() deixa o formulário coerente com o tipo escolhido:
    // troca a lista de categorias (entrada x saída), muda o texto
    // "Já recebi"/"Já paguei" e só mostra "Vence em" quando NÃO está pago
    // (uma conta já paga não tem vencimento a vigiar).
    const ajustar = () => {
      $$('#lTipo button').forEach(b => b.classList.toggle('ativo', b.dataset.t === tipo));
      const cats = tipo === 'entrada' ? CAT_ENT : CAT_SAI;
      const atual = $('#lCat').value || x?.categoria;
      $('#lCat').innerHTML = cats.map(c => `<option ${c === atual ? 'selected' : ''}>${c}</option>`).join('') + (atual && !cats.includes(atual) ? `<option selected>${esc(atual)}</option>` : '');
      $('#lPagoLbl').textContent = tipo === 'entrada' ? 'Já recebi' : 'Já paguei';
      $('#lVencBox').classList.toggle('d-none', $('#lPago').checked);
    };
    $('#lTipo').onclick = (e) => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.t; $('#lCat').value = ''; ajustar(); } };
    $('#lPago').onchange = ajustar;
    ajustar();
    // Pega o "controle remoto" do modal do Bootstrap (m.show() abre, m.hide() fecha).
    const m = bootstrap.Modal.getOrCreateInstance('#mLanc');
    // onsubmit = o que acontece ao clicar em Salvar.
    // ev.preventDefault() impede o navegador de recarregar a página
    // (comportamento padrão de formulário), pois nós mesmos vamos salvar.
    $('#fLanc').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#lSalvar'); carregando(btn, true, 'Salvando...');
      const base = { empresa_id: APP.empresa.id, tipo, categoria: $('#lCat').value, descricao: $('#lDesc').value.trim() || null,
        valor: Number($('#lValor').value), forma: $('#lForma').value || null, data: $('#lData').value, pago: $('#lPago').checked,
        vencimento: $('#lPago').checked ? null : ($('#lVenc').value || $('#lData').value) };
      // Se estamos EDITANDO (x existe): .update() na linha existente.
      // Se é NOVO: montamos uma lista de linhas e usamos .insert().
      // Por que uma lista? Por causa do "Repetir": uma despesa fixa como o
      // aluguel pode ser lançada para 2, 3, 6 ou 12 meses de uma vez.
      // Exemplo: Aluguel R$ 800 repetido 3x em 05/10 cria
      //   "Aluguel (1/3)" em 05/10, "(2/3)" em 05/11 e "(3/3)" em 05/12.
      // Só a 1ª parcela pode já estar paga; as próximas nascem pendentes
      // e aparecem em "Contas a pagar". O horário T12:00 evita que a troca
      // de fuso faça a data cair no dia anterior.
      let r;
      if (x) r = await sb.from('financeiro').update(base).eq('id', x.id);
      else {
        const n = Number(($('#lRep') || {}).value || 1), linhas = [];
        for (let i = 0; i < n; i++) {
          const d = new Date(base.data + 'T12:00:00'); d.setMonth(d.getMonth() + i);
          const v = base.vencimento ? new Date(base.vencimento + 'T12:00:00') : null; if (v) v.setMonth(v.getMonth() + i);
          linhas.push({ ...base, data: D.isoLocal(d), vencimento: v ? D.isoLocal(v) : (i > 0 ? D.isoLocal(d) : base.vencimento),
            pago: i === 0 ? base.pago : false, descricao: n > 1 ? `${base.descricao || base.categoria} (${i + 1}/${n})` : base.descricao });
        }
        r = await sb.from('financeiro').insert(linhas);
      }
      carregando(btn, false);
      if (r.error) return toast(erroPt(r.error), 'erro');
      m.hide(); toast('Lançamento salvo!', 'ok'); APP.recarregarPagina();
    };
    // Botão Excluir (só existe ao editar): pede confirmação e usa .delete().
    const ex = $('#lExcluir'); if (ex) ex.onclick = async () => {
      if (!confirm('Excluir este lançamento?')) return;
      const { error } = await sb.from('financeiro').delete().eq('id', x.id);
      if (error) return toast(erroPt(error), 'erro'); m.hide(); APP.recarregarPagina();
    };
    m.show();
  }
})();
