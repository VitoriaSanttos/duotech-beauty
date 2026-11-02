/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Cuida dos PACOTES DE SESSÕES vendidos para uma cliente. Exemplo: "4 sessões
 * de Escova" por R$ 200. A cliente compra adiantado e cada atendimento
 * concluído na agenda desconta 1 sessão. Para a profissional, o pacote
 * garante que a cliente volte; para a cliente, sai mais barato que avulso.
 *
 * Este arquivo NÃO é uma tela própria (não está em PAGINAS_APP). Ele é um
 * "ajudante" publicado em window.PACOTES (veja o final do arquivo), usado por:
 *   - app/clientes.js: aba "Pacotes" da ficha da cliente (cartoes,
 *     ligarCartoes) e o botão "Vender pacote" (vender).
 *   - app/agenda.js: ao Concluir um atendimento, procura um pacote com saldo
 *     (paraAtendimento), desconta a sessão (usar) e, na última sessão de um
 *     pacote "no fim", pergunta se ela pagou (receberFim).
 * Usa também window.PAC_MODELOS (pacmodelos.js: modelos prontos de pacote),
 * window.CALC_PACOTES (calcpacotes.js: sugere sessões e preço) e
 * window.RECIBO (recibo.js).
 *
 * Tabelas: pacotes, financeiro, agendamentos, bloqueios, servicos.
 * Função do banco (rpc): pacote_usar — desconta 1 sessão lá no servidor,
 * conferindo saldo e validade. Já o dinheiro do pacote "a cada sessão" é
 * lançado por um gatilho (trigger) do banco quando o atendimento é concluído
 * (arquivo sql/atualizacao-1.16.sql).
 *
 * QUANDO A PROFISSIONAL RECEBE (campo "pagamento" do pacote):
 *   inicio -> ela paga ao fechar o pacote; entra no financeiro hoje.
 *   fim    -> fica em Financeiro -> "A receber" com vencimento na data da
 *             última sessão; quando a última sessão é concluída o sistema
 *             pergunta "ela pagou?" (receberFim).
 *   sessao -> nada entra na venda; a cada sessão concluída entra
 *             valor ÷ sessões (ex.: R$ 200 ÷ 4 = R$ 50 por sessão).
 *
 * Mapa das seções:
 *   - pequenas contas: vencido, restam, emUso, aReceber
 *   - daCliente() ....... busca os pacotes de uma cliente
 *   - cartoes() / ligarCartoes() . aba "Pacotes" da ficha
 *   - dataSessao() / vender() .... janela de vender (e marcar as sessões)
 *   - receberFim() ...... receber o pacote pago no fim
 *   - paraAtendimento() / usar() . usados pela agenda
 */
// =====================================================================
//  Pacotes de sessões — vender na ficha da cliente, usar ao concluir
//  o atendimento na agenda (a sessão é descontada no banco).   (1.10)
// =====================================================================
(function () {
  // D = window.DB (js/base.js). pn("Ana Paula") devolve "Ana".
  // FORMAS = formas de pagamento: [código salvo no banco, nome na tela, ícone].
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, linkWa } = D;
  const pn = (n) => (n || '').split(' ')[0];
  const FORMAS = [['pix', 'Pix', 'bi-qr-code'], ['dinheiro', 'Dinheiro', 'bi-cash'], ['cartao_credito', 'Crédito', 'bi-credit-card'],
    ['cartao_debito', 'Débito', 'bi-credit-card-2-front']];

  // Pequenas contas sobre um pacote p (usadas no arquivo todo e em outros):
  // - vencido(p): tem validade e ela já passou? (datas '2026-10-20' comparam
  //   como texto). Ex.: validade '2026-09-30' e hoje '2026-10-20' -> true.
  // - restam(p): sessões que sobram. Ex.: 4 no total, 1 usada -> 3. O Math.max
  //   impede número negativo.
  // - emUso(p): ainda pode ser usado = ativo, com sessões e dentro da validade.
  // - aReceber(p): soma dos lançamentos de ENTRADA do pacote no financeiro que
  //   ainda não foram pagos. É o "A receber" do pacote pago no fim.
  const vencido = (p) => p.validade && p.validade < D.hojeISO();
  const restam = (p) => Math.max(0, p.sessoes_total - p.sessoes_usadas);
  const emUso = (p) => p.ativo && restam(p) > 0 && !vencido(p);
  const aReceber = (p) => (p.financeiro || []).filter(f => f.tipo === 'entrada' && !f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);

  // garantirModal(id, html): cria a "casca" de uma janela só na primeira vez
  // e, em todas as vezes, troca o miolo pelo html novo.
  function garantirModal(id, html) {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
  }

  // daCliente(clienteId): devolve a lista de pacotes da cliente, do mais novo
  // para o mais antigo, já com o nome do serviço e os lançamentos do
  // financeiro de cada pacote (para calcular o "A receber").
  async function daCliente(clienteId) {
    const { data, error } = await sb.from('pacotes').select('*, servicos(nome), financeiro(valor, pago, tipo)').eq('cliente_id', clienteId).order('criado_em', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  // ---------- aba "Pacotes" da ficha ----------
  // cartoes(lista): devolve o HTML (texto) dos cartões da aba Pacotes.
  // Não desenha nada sozinho: quem chama (clientes.js) coloca na tela.
  // Lista vazia -> uma mensagem convidando a vender o primeiro pacote.
  let ultimaLista = [];
  function cartoes(lista) {
    ultimaLista = lista;
    if (!lista.length) return '<div class="vazio py-2"><i class="bi bi-box2-heart"></i>Nenhum pacote ainda. Venda sessões adiantadas e garanta o retorno dela.</div>';
    // Para cada pacote: r = sessões que restam; pct = % já usada (barrinha).
    // situacao = Encerrado / Venceu em ... / Todas usadas / vale até ... / sem validade.
    // Se há valor "A receber" (pago no fim), mostra em vermelho com o botão
    // "Receber"; se é "por sessão", mostra quanto entra a cada sessão.
    // O botão "Encerrar pacote" só aparece enquanto ele está em uso.
    return `<div class="d-flex flex-column gap-2">${lista.map(p => {
      const r = restam(p), pct = Math.round(p.sessoes_usadas / p.sessoes_total * 100);
      const situacao = !p.ativo ? 'Encerrado' : vencido(p) ? `<b class="text-danger">Venceu em ${D.dataBR(p.validade)}</b>`
        : r === 0 ? 'Todas as sessões usadas' : p.validade ? `vale até ${D.dataBR(p.validade)}` : 'sem validade';
      return `<div class="pacote-card ${emUso(p) ? '' : 'usado'}">
        <div class="d-flex align-items-start gap-2">
          <i class="bi bi-box2-heart fs-3" style="color:var(--rose)"></i>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">${esc(p.descricao)}</div>
            <div class="small muted">${moeda(p.valor)} · ${situacao}</div>
            ${aReceber(p) > 0 ? `<div class="small" style="color:var(--bad)"><i class="bi bi-hourglass-split me-1"></i>A receber no fim: <b>${moeda(aReceber(p))}</b></div>`
              : p.pagamento === 'sessao' ? `<div class="small muted"><i class="bi bi-arrow-repeat me-1"></i>Recebe ${moeda(p.valor / p.sessoes_total)} por sessão</div>` : ''}
          </div>
          <div class="text-end"><b style="color:var(--plum);font-size:1.1rem">${r}</b><div class="small muted">de ${p.sessoes_total}</div></div>
        </div>
        <div class="pacote-barra"><span style="width:${pct}%"></span></div>
        <div class="d-flex justify-content-end align-items-center gap-3 mt-1">
          ${window.CORRIGIR ? `<button class="btn btn-link btn-sm text-decoration-none p-0 me-auto" data-editar-pac="${p.id}"><i class="bi bi-pencil me-1"></i>Editar pacote</button>` : ''}
          ${aReceber(p) > 0 ? `<button class="btn btn-soft btn-sm" data-receber="${p.id}"><i class="bi bi-cash-coin me-1"></i>Receber</button>` : ''}
          ${emUso(p) ? `<button class="btn btn-link btn-sm text-decoration-none text-danger p-0" data-encerrar="${p.id}">Encerrar pacote</button>` : ''}</div>
      </div>`; }).join('')}</div>`;
  }

  // ligarCartoes(box, depois, app): liga os botões dos cartões já na tela.
  // - depois = função para redesenhar a ficha quando algo mudar.
  // "Receber" abre receberFim; "Encerrar" marca ativo = false (as sessões que
  // sobraram deixam de valer, mas o pacote continua no histórico).
  function ligarCartoes(box, depois, app) {
    $$('[data-editar-pac]', box).forEach(b => b.onclick = () => {
      const p = ultimaLista.find(x => x.id === b.dataset.editarPac);
      if (p) CORRIGIR.pacote(app || window.APP, p, () => depois && depois());
    });
    $$('[data-receber]', box).forEach(b => b.onclick = async () => { if (await receberFim(app || window.APP, b.dataset.receber)) depois && depois(); });
    $$('[data-encerrar]', box).forEach(b => b.onclick = async () => {
      if (!confirm('Encerrar este pacote? As sessões que sobraram não poderão mais ser usadas.')) return;
      const { error } = await sb.from('pacotes').update({ ativo: false }).eq('id', b.dataset.encerrar);
      if (error) return toast(erroPt(error), 'erro');
      toast('Pacote encerrado.', 'ok'); depois && depois();
    });
  }

  // ---------- vender ----------
  // RECEBE_CURTO = os 3 jeitos de receber (veja o topo do arquivo), com ícone
  // e nome curto para os botões. VALIDADES = opções de "Vale por" em dias.
  const RECEBE_CURTO = { inicio: ['bi-cash-coin', 'No início'], fim: ['bi-flag', 'No fim'], sessao: ['bi-arrow-repeat', 'A cada sessão'] };
  const VALIDADES = [30, 60, 90, 120, 180, 365];
  // dataSessao(ini, dias, k): devolve a data da sessão número k (k começa
  // em 0 = a primeira). Exemplos com início em 10/11:
  //   toda semana (dias 7):  k=2 -> 24/11
  //   todo mês   (dias 30):  k=1 -> 10/12 (mesmo dia do mês, não "+30 dias")
  // Se o dia não existe no mês (31 em novembro), usa o último dia (30/11).
  // data da k-ésima sessão: a cada N dias, ou todo mês no mesmo dia (31 vira o último dia do mês)
  function dataSessao(ini, dias, k) {
    const d = new Date(ini);
    if (dias !== 30) { d.setDate(d.getDate() + dias * k); return d; }
    const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + k);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }

  // vender(app, c, depois): abre a janela "Pacote para Fulana" e vende.
  // - app = objeto do painel; c = a cliente; depois = redesenhar a ficha.
  // Busca juntos os serviços ativos e os modelos de pacote ativos (se o
  // arquivo pacmodelos.js estiver carregado; se falhar, segue sem modelos).
  async function vender(app, c, depois) {
    const [{ data: servs }, modelos] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, dias_retorno, duracao_min').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
      window.PAC_MODELOS ? PAC_MODELOS.lista(app, true).catch(() => []) : [],
    ]);
    if (!servs || !servs.length) return toast('Cadastre seus serviços primeiro.', 'info');
    const amanha = D.isoLocal(new Date(Date.now() + 864e5));
    // Monta a janela. Se existem modelos, aparece primeiro "Qual pacote?"
    // (e, se o modelo tem vários valores, "Tipo / tamanho", ex.: Cabelo curto /
    // médio / longo). Depois: serviço, sugestões da calculadora, sessões, valor,
    // quando recebe, forma de pagamento, validade, "Já recebi", frequência e a
    // chave "Já marcar todas as sessões na agenda".
    garantirModal('mPacote', `
      <form class="modal-content" id="fPacote">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-box2-heart me-1" style="color:var(--rose)"></i>Pacote para ${esc(pn(c.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          ${modelos.length ? `<div class="col-12"><label class="form-label">Qual pacote?</label>
            <div class="pk-sug" id="pkModelos">${modelos.map(m => `<button type="button" data-m="${m.id}">${esc(m.nome)}</button>`).join('')}<button type="button" data-m="">Montar outro</button></div></div>
          <div class="col-12 d-none" id="pkVarBox"><label class="form-label">Tipo / tamanho</label><div class="pk-sug" id="pkVars"></div></div>` : ''}
          <div class="col-12"><label class="form-label">Serviço</label>
            <select class="form-select" id="pkServ">${servs.map(s => `<option value="${s.id}" data-preco="${s.preco}">${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select></div>
          <div class="col-12" id="pkSugBox"><div class="small muted mb-1"><i class="bi bi-calculator me-1"></i>Sugestões da calculadora (toque para usar)</div><div class="pk-sug" id="pkSug"></div></div>
          <div class="col-6"><label class="form-label">Sessões</label><input class="form-control" type="number" id="pkSess" min="2" max="60" value="4" required></div>
          <div class="col-6"><label class="form-label">Valor do pacote</label><input class="form-control" type="number" id="pkValor" min="0" step="0.01" required></div>
          <div class="col-12 small" id="pkEconomia"></div>
          <div class="col-12"><label class="form-label">Quando você recebe</label>
            <div class="formas" id="pkRecebe" style="grid-template-columns:repeat(3,1fr)">${Object.entries(RECEBE_CURTO).map(([k, [ic, n]]) =>
              `<button type="button" data-p="${k}" class="${k === 'inicio' ? 'ativo' : ''}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div>
            <div class="small muted mt-1" id="pkRecebeTxt"></div></div>
          <div class="col-12"><label class="form-label" id="pkFormaTit">Forma de pagamento</label><div class="formas" id="pkFormas" style="grid-template-columns:repeat(4,1fr)">${FORMAS.map(([k, n, ic], i) =>
            `<button type="button" data-f="${k}" class="${i === 0 ? 'ativo' : ''}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div></div>
          <div class="col-6"><label class="form-label">Vale por</label><select class="form-select" id="pkValid">
            ${VALIDADES.map(d => `<option value="${d}" ${d === 120 ? 'selected' : ''}>${d >= 365 ? '1 ano' : d + ' dias'}</option>`).join('')}<option value="0">Sem validade</option></select></div>
          <div class="col-6 d-flex align-items-end" id="pkPagoBox"><div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="pkPago" checked><label class="form-check-label" for="pkPago">Já recebi</label></div></div>
          <div class="col-12"><label class="form-label">Frequência das sessões</label>
            <select class="form-select" id="pkFreq">${(window.PAC_MODELOS ? PAC_MODELOS.FREQ : [['', 'Livre']]).map(([v, n]) => `<option value="${v}" ${v === '' ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="col-12 d-none" id="pkAgBox">
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="pkAgendar"><label class="form-check-label" for="pkAgendar">Já marcar todas as sessões na agenda</label></div>
            <div class="row g-2 mt-1 d-none" id="pkAgCampos">
              <div class="col-7"><label class="form-label small mb-1">1ª sessão</label><input class="form-control" type="date" id="pkAgData" value="${amanha}"></div>
              <div class="col-5"><label class="form-label small mb-1">Horário</label><input class="form-control" type="time" id="pkAgHora" value="09:00" step="300"></div>
              <div class="col-12 small muted" id="pkAgDatas"></div>
            </div></div>
        </div></div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="pkSalvar"><i class="bi bi-check2 me-1"></i>Vender pacote</button></div>
      </form>`);
    // Estado da janela (o que está escolhido agora):
    // forma = forma de pagamento; valorMexido = ela digitou o valor à mão (aí
    // paramos de sugerir); pagamento = inicio/fim/sessao; modelo e variacao =
    // modelo e tipo/tamanho escolhidos; duracao = duração de cada sessão do modelo.
    // Logo abaixo, atalhos: preco() do serviço escolhido, serv() o serviço,
    // C = a calculadora, freq() = intervalo em dias (0 = livre).
    // validadePara(n, f): validade que cabe n sessões a cada f dias + 30 dias de
    // folga. Ex.: 4 semanais -> 3*7+30 = 51 -> escolhe 60 dias.
    let forma = 'pix', valorMexido = false, pagamento = 'inicio', modelo = null, variacao = null, duracao = null;
    const preco = () => Number($('#pkServ').selectedOptions[0].dataset.preco || 0);
    const serv = () => servs.find(s => s.id === $('#pkServ').value);
    const C = window.CALC_PACOTES;
    const freq = () => Number($('#pkFreq').value || 0);
    const validadePara = (n, f) => { const precisa = (n - 1) * f + 30; return VALIDADES.find(d => d >= precisa) || 0; };
    // datas(): lista das datas de TODAS as sessões, só quando ela ligou "Já
    // marcar na agenda", escolheu uma frequência e preencheu 1ª sessão e horário.
    const datas = () => {
      const n = Number($('#pkSess').value || 0), f = freq();
      if (!$('#pkAgendar').checked || !f || n < 2 || !$('#pkAgData').value || !$('#pkAgHora').value) return [];
      const ini = new Date(`${$('#pkAgData').value}T${$('#pkAgHora').value}`);
      return Array.from({ length: n }, (_, k) => dataSessao(ini, f, k));
    };
    // fimPrevisto(): data da última sessão (vira o vencimento do "A receber"
    // no pacote pago no fim). Usa as datas marcadas; senão calcula pela
    // frequência; se for livre, chuta 28 dias a partir de hoje.
    const fimPrevisto = () => {   // dia em que o pacote termina (para o "receber no fim")
      const ds = datas(); if (ds.length) return D.isoLocal(ds[ds.length - 1]);
      const n = Number($('#pkSess').value || 0), f = freq();
      if (f) return D.isoLocal(dataSessao(new Date(), f, n - 1));
      return D.isoLocal(new Date(Date.now() + 28 * 864e5));
    };
    // escolher(n): usa a sugestão da calculadora (sessões, preço, validade).
    const escolher = (n) => {   // aplica a sugestão da calculadora: sessões, valor e validade
      $('#pkSess').value = n; valorMexido = false;
      $('#pkValid').value = String(C.validade(n, serv()?.dias_retorno));
      atualizar();
    };
    // atualizar(): redesenha tudo que depende das escolhas. É chamada a cada
    // mudança. Primeiro: se não há modelo e ela não mexeu no valor, preenche o
    // valor sugerido; desenha os botões de sugestão (⭐ = quantidade indicada
    // para o tempo de retorno do serviço).
    const atualizar = () => {
      const n = Number($('#pkSess').value || 0), cheio = preco() * n;
      if (!modelo && !valorMexido && n > 0) $('#pkValor').value = C.sugerir(preco(), n).total.toFixed(2);
      const ind = C.indicado(serv()?.dias_retorno);
      $('#pkSugBox').classList.toggle('d-none', !!modelo);
      $('#pkSug').innerHTML = preco() > 0 ? C.SESSOES.map(k => `<button type="button" data-n="${k}" class="${k === n ? 'ativo' : ''}">${k === ind ? '⭐ ' : ''}${k}× ${moeda(C.sugerir(preco(), k).total)}</button>`).join('') : '';
      const v = Number($('#pkValor').value || 0);
      // Mostra a economia da cliente. Ex.: avulso R$ 60 x 4 = R$ 240; pacote
      // R$ 200 -> "Ela economiza R$ 40 · R$ 50 por sessão".
      $('#pkEconomia').innerHTML = !modelo && n > 0 && cheio > v
        ? `<span style="color:var(--ok)"><i class="bi bi-piggy-bank me-1"></i>Ela economiza ${moeda(cheio - v)} (avulso sairia ${moeda(cheio)}) · ${moeda(v / n)} por sessão</span>`
        : n > 1 && v > 0 ? `<span class="muted">${moeda(v / n)} por sessão</span>` : '';
      // Parte do recebimento: "Já recebi" só faz sentido quando paga no início.
      // O texto explicativo muda: no fim -> vai para Financeiro -> A receber na
      // data da última sessão; a cada sessão -> quanto entra por atendimento.
      // recebimento
      $$('#pkRecebe button').forEach(x => x.classList.toggle('ativo', x.dataset.p === pagamento));
      $('#pkPagoBox').classList.toggle('invisible', pagamento !== 'inicio');
      $('#pkFormaTit').textContent = pagamento === 'inicio' ? 'Forma de pagamento' : 'Como ela vai pagar (dá para mudar depois)';
      $('#pkRecebeTxt').innerHTML = pagamento === 'fim' ? `<i class="bi bi-hourglass-split me-1"></i>${moeda(v)} fica em <b>Financeiro → A receber</b> para ${D.dataBR(fimPrevisto())}. Na última sessão o sistema pergunta se ela pagou.`
        : pagamento === 'sessao' ? `<i class="bi bi-arrow-repeat me-1"></i>A cada sessão concluída entra ${moeda(n > 0 ? v / n : 0)} no seu caixa.`
        : 'Entra no financeiro hoje.';
      // Parte da agenda: a opção de marcar as sessões só aparece com frequência
      // definida (no "livre" não dá para saber as datas). Mostra a prévia das datas.
      // agendar
      $('#pkAgBox').classList.toggle('d-none', !freq());
      $('#pkAgCampos').classList.toggle('d-none', !$('#pkAgendar').checked);
      const ds = datas();
      $('#pkAgDatas').innerHTML = ds.length ? '<i class="bi bi-calendar-heart me-1"></i>' + ds.map(d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })).join(' · ')
        + ` às ${$('#pkAgHora').value} · ${D.duracaoTxt(duracao || serv()?.duracao_min || 60)} cada` : '';
    };
    // usarVariacao(i): escolhe o tipo/tamanho i do modelo e coloca o valor
    // dele (ex.: Cabelo longo R$ 640). valorMexido = true para a calculadora
    // não trocar esse valor.
    const usarVariacao = (i) => {
      variacao = modelo.variacoes[i] || null;
      $$('#pkVars button').forEach((b, k) => b.classList.toggle('ativo', k === i));
      if (variacao) { $('#pkValor').value = Number(variacao.valor).toFixed(2); valorMexido = true; }
      atualizar();
    };
    // usarModelo(id): escolhe um modelo pronto (ou "Montar outro" = id vazio).
    // O modelo preenche serviço, sessões, jeito de receber, duração, frequência
    // e validade. Por que valores por tipo/tamanho? Uma escova em cabelo longo
    // dá mais trabalho que em cabelo curto, então o mesmo pacote tem preços
    // diferentes. Com 1 valor só, já é escolhido; com vários, ela precisa tocar.
    const usarModelo = (id) => {
      modelo = modelos.find(m => m.id === id) || null; variacao = null;
      $$('#pkModelos button').forEach(b => b.classList.toggle('ativo', b.dataset.m === (id || '')));
      if (!modelo) { duracao = null; $('#pkVarBox').classList.add('d-none'); valorMexido = false; return escolher(C.indicado(serv()?.dias_retorno)); }
      if (modelo.servico_id && servs.some(s => s.id === modelo.servico_id)) $('#pkServ').value = modelo.servico_id;
      $('#pkSess').value = modelo.sessoes; pagamento = modelo.pagamento; duracao = modelo.duracao_min;
      $('#pkFreq').value = modelo.intervalo_dias ? String(modelo.intervalo_dias) : '';
      $('#pkValid').value = String(modelo.intervalo_dias ? validadePara(modelo.sessoes, modelo.intervalo_dias) : 120);
      const vs = modelo.variacoes || [];
      $('#pkVarBox').classList.toggle('d-none', vs.length < 2);
      $('#pkVars').innerHTML = vs.map((v, i) => `<button type="button" data-v="${i}">${esc(v.nome || 'Valor')} · ${moeda(v.valor)}</button>`).join('');
      if (vs.length === 1) usarVariacao(0); else { $('#pkValor').value = ''; atualizar(); }
    };
    // Ligando os campos: cada mudança chama atualizar() (ou escolher()).
    // Digitar o valor marca valorMexido. Trocar a frequência recalcula a validade.
    $('#pkServ').onchange = () => modelo ? atualizar() : escolher(C.indicado(serv()?.dias_retorno));
    $('#pkSug').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) escolher(Number(b.dataset.n)); };
    if ($('#pkModelos')) $('#pkModelos').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) usarModelo(b.dataset.m); };
    if ($('#pkVars')) $('#pkVars').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) usarVariacao(Number(b.dataset.v)); };
    $('#pkSess').oninput = atualizar;
    $('#pkValor').oninput = () => { valorMexido = true; atualizar(); };
    $('#pkRecebe').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; pagamento = b.dataset.p; atualizar(); };
    $('#pkFormas').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; forma = b.dataset.f; $$('#pkFormas button').forEach(x => x.classList.toggle('ativo', x === b)); };
    $('#pkFreq').onchange = () => { const f = freq(); if (f) $('#pkValid').value = String(validadePara(Number($('#pkSess').value || 2), f)); atualizar(); };
    ['pkAgendar', 'pkAgData', 'pkAgHora'].forEach(i => $('#' + i).addEventListener('input', atualizar));
    $('#pkAgendar').onchange = atualizar;
    // Começo: se só existe 1 modelo, já vem escolhido; senão, a sugestão
    // indicada pela calculadora.
    if (modelos.length === 1) usarModelo(modelos[0].id); else escolher(C.indicado(serv()?.dias_retorno));
    const m = bootstrap.Modal.getOrCreateInstance('#mPacote');
    // Vender (enviar o formulário). ev.preventDefault() impede o navegador de
    // recarregar a página. Primeiro as conferências: 2 a 60 sessões, tipo/tamanho
    // escolhido quando o modelo tem vários, e valor quando não é pago no início.
    $('#fPacote').onsubmit = async (ev) => {
      ev.preventDefault();
      const n = parseInt($('#pkSess').value, 10), valor = Number($('#pkValor').value || 0), dias = Number($('#pkValid').value);
      if (!(n >= 2 && n <= 60)) return toast('O pacote precisa ter de 2 a 60 sessões.', 'erro');
      if (modelo && (modelo.variacoes || []).length > 1 && !variacao) return toast('Escolha o tipo / tamanho.', 'erro');
      if (pagamento !== 'inicio' && !(valor > 0)) return toast('Coloque o valor do pacote.', 'erro');
      const s = serv(), ds = datas();
      const fim = fimPrevisto();
      // descricao = nome que aparece no cartão. Ex.: "Pacote de escova · Cabelo
      // longo (4 sessões)" ou "4 sessões de Escova".
      // validade = hoje + dias escolhidos (ou null = sem validade).
      const descricao = modelo ? `${modelo.nome}${variacao && variacao.nome ? ' · ' + variacao.nome : ''} (${n} sessões)` : `${n} sessões de ${s.nome}`;
      let validade = dias ? D.isoLocal(new Date(Date.now() + dias * 864e5)) : null;
      if (validade && ds.length && validade < fim) validade = fim;   // a validade nunca acaba antes da última sessão marcada
      const btn = $('#pkSalvar'); carregando(btn, true, 'Salvando...');
      // Grava o pacote. .select().single() pede de volta a linha criada (p), para
      // termos o id dele nos próximos passos.
      const { data: p, error } = await sb.from('pacotes').insert({
        empresa_id: app.empresa.id, cliente_id: c.id, servico_id: s.id, descricao, sessoes_total: n, valor, forma_pagamento: forma, validade,
        modelo_id: modelo ? modelo.id : null, pagamento, intervalo_dias: freq() || null,
      }).select().single();
      if (error) { carregando(btn, false); return toast(erroPt(error), 'erro'); }
      // Financeiro: no início -> lançamento de hoje (pago se "Já recebi" está
      // ligado); no fim -> lançamento NÃO pago com vencimento na última sessão (é
      // ele que aparece em "A receber"); por sessão -> nada agora (o banco lança a
      // cada sessão concluída). O pacote_id liga o lançamento ao pacote.
      const pagoAgora = pagamento === 'inicio' && $('#pkPago').checked;
      if (valor > 0 && pagamento !== 'sessao') {
        const lanc = pagamento === 'fim'
          ? { descricao: `${p.descricao} · ${c.nome} (receber no fim)`, data: fim, vencimento: fim, pago: false }
          : { descricao: `${p.descricao} · ${c.nome}`, data: D.hojeISO(), pago: pagoAgora };
        const { error: e2 } = await sb.from('financeiro').insert({ empresa_id: app.empresa.id, tipo: 'entrada', categoria: 'Pacote', valor, forma, pacote_id: p.id, ...lanc });
        if (e2) toast('Pacote criado, mas não entrou no financeiro: ' + erroPt(e2), 'erro');
      }
      // "Já marcar todas as sessões": para cada data, confere se o horário está
      // livre (sem bloqueio e sem outro agendamento que não esteja cancelado/faltou
      // encostando nesse intervalo). Ocupado -> vai para "puladas"; livre -> cria o
      // agendamento já ligado ao pacote, com o preço de 1 sessão (valor ÷ n).
      // serie_id junta todas as sessões numa "série" (crypto.randomUUID gera um
      // código único). A duração é a do modelo, ou do serviço, ou 60 min.
      // marca as sessões na agenda (pula os horários ocupados)
      const marcadas = [], puladas = [];
      if (ds.length) {
        const dur = (duracao || s.duracao_min || 60) * 60000, serie = crypto.randomUUID ? crypto.randomUUID() : null;
        for (const d of ds) {
          const f = new Date(d.getTime() + dur);
          const [rb, ra] = await Promise.all([
            sb.from('bloqueios').select('id').eq('empresa_id', app.empresa.id).lt('inicio', f.toISOString()).gt('fim', d.toISOString()).limit(1),
            sb.from('agendamentos').select('id').eq('empresa_id', app.empresa.id).not('status', 'in', '(cancelado,faltou)').lt('inicio', f.toISOString()).gt('fim', d.toISOString()).limit(1),
          ]);
          if ((rb.data || []).length || (ra.data || []).length) { puladas.push(d); continue; }
          const { error: e3 } = await sb.from('agendamentos').insert({ empresa_id: app.empresa.id, cliente_id: c.id, servico_id: s.id, servico_nome: s.nome,
            inicio: d.toISOString(), fim: f.toISOString(), preco: Math.round(valor / n * 100) / 100, forma_pagamento: 'pacote',
            status: 'agendado', origem: 'balcao', serie_id: serie, pacote_id: p.id, observacoes: descricao });
          if (e3) puladas.push(d); else marcadas.push(d);
        }
      }
      // Fim: fecha a janela e avisa. Os horários pulados aparecem num alerta para
      // ela marcar à mão. Se marcou sessões, oferece mandar as datas no WhatsApp;
      // senão, oferece o recibo (RECIBO.abrir, arquivo recibo.js).
      carregando(btn, false); m.hide();
      toast(marcadas.length ? `Pacote vendido e ${marcadas.length} sessões marcadas! 📦` : 'Pacote vendido! 📦', 'ok');
      const diaTxt = (d) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '') + ' às ' + D.horaBR(d);
      if (puladas.length) alert(`Estes horários já estavam ocupados e ficaram de fora (marque na agenda):\n\n${puladas.map(d => '• ' + diaTxt(d)).join('\n')}`);
      if (marcadas.length && c.whatsapp && confirm('Quer mandar as datas das sessões para a cliente no WhatsApp?')) {
        window.open(linkWa(c.whatsapp, `Oi, ${pn(c.nome)}! ✨ Seu *${p.descricao}* está marcado:\n\n${marcadas.map((d, i) => `${i + 1}ª 📅 ${diaTxt(d)}`).join('\n')}${app.empresa.endereco ? `\n📍 ${app.empresa.endereco}` : ''}\n\nQualquer imprevisto, me avise por aqui. 💖\n_${app.empresa.nome}_`), '_blank');
      } else if (confirm('Pacote vendido! Quer enviar o recibo para a cliente?')) {
        RECIBO.abrir(app, { numero: String(p.id).slice(0, 6).toUpperCase(), data: D.hojeISO(), cliente: c.nome, whatsapp: c.whatsapp,
          itens: [{ nome: p.descricao + (p.validade ? ` (vale até ${D.dataBR(p.validade)})` : ''), valor }], desconto: 0, total: valor,
          forma, pago: pagoAgora, pacote: { descricao: p.descricao, total: n, restam: n } });
      }
      depois && depois();
    };
    m.show();
  }

  // receberFim(app, pacoteId): janela "Receber o pacote" (pacote pago no fim).
  // - Devolve: uma Promise (promessa) que termina com true se ela recebeu ou
  //   false se fechou sem receber. Quem chama pode esperar com await.
  // Busca os lançamentos não pagos do pacote; se não há nada, devolve false.
  // total = soma deles; forma começa com a que foi combinada na venda.
  // ---------- receber o pacote "no fim" ----------
  // Abre a confirmação do recebimento; devolve uma promessa que termina quando o modal fecha.
  async function receberFim(app, pacoteId) {
    const { data: lancs } = await sb.from('financeiro').select('id, valor, forma, descricao').eq('pacote_id', pacoteId).eq('tipo', 'entrada').eq('pago', false);
    if (!lancs || !lancs.length) return false;
    const total = lancs.reduce((s, x) => s + Number(x.valor || 0), 0);
    let forma = lancs[0].forma && FORMAS.some(f => f[0] === lancs[0].forma) ? lancs[0].forma : 'pix';
    garantirModal('mPkReceber', `<div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-flag me-1" style="color:var(--rose)"></i>Receber o pacote</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <p class="mb-1">${esc(lancs[0].descricao || 'Pacote')}</p>
        <div class="fs-3 fw-600 mb-3" style="color:var(--plum)">${moeda(total)}</div>
        <label class="form-label">Como ela pagou?</label>
        <div class="formas" id="pkrFormas" style="grid-template-columns:repeat(4,1fr)">${FORMAS.map(([k, n, ic]) =>
          `<button type="button" data-f="${k}" class="${k === forma ? 'ativo' : ''}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Ainda não pagou</button>
        <button type="button" class="btn btn-rose" id="pkrOk"><i class="bi bi-check2 me-1"></i>Recebi agora</button></div></div>`);
    // Escolher a forma. "Recebi agora": marca os lançamentos como pagos, com a
    // data de HOJE (o dinheiro entra no caixa do dia em que chegou de verdade).
    $('#pkrFormas').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; forma = b.dataset.f; $$('#pkrFormas button').forEach(x => x.classList.toggle('ativo', x === b)); };
    const el = $('#mPkReceber'), m = bootstrap.Modal.getOrCreateInstance(el);
    let recebeu = false;
    $('#pkrOk').onclick = async () => {
      const btn = $('#pkrOk'); carregando(btn, true, 'Salvando...');
      const { error } = await sb.from('financeiro').update({ pago: true, forma, data: D.hojeISO() }).in('id', lancs.map(x => x.id));
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      recebeu = true; toast(`Recebido! ${moeda(total)} entrou no caixa de hoje. 💰`, 'ok'); m.hide();
    };
    // A promessa só "termina" quando a janela fecha (evento hidden.bs.modal),
    // devolvendo se recebeu ou não.
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => ok(recebeu), { once: true }); m.show(); });
  }

  // paraAtendimento(a): dado um atendimento a da agenda, devolve o pacote da
  // cliente que serve para ele, ou null. Serve = em uso e do mesmo serviço
  // (ou pacote de "qualquer serviço"). Se a sessão já foi marcada pelo pacote
  // (a.pacote_id), esse vem primeiro.
  // ---------- agenda: pacote que serve para este atendimento ----------
  async function paraAtendimento(a) {
    if (!a.cliente_id) return null;
    const lista = await daCliente(a.cliente_id).catch(() => []);
    const serve = (p) => emUso(p) && (!p.servico_id || p.servico_id === a.servico_id);
    return lista.find(p => p.id === a.pacote_id && serve(p)) || lista.find(serve) || null;   // o pacote já ligado à sessão vem primeiro
  }

  // usar(pacoteId, agendamentoId): desconta 1 sessão chamando a função do
  // banco pacote_usar. Se o banco devolver { erro: '...' } (ex.: sem saldo),
  // vira um erro para a agenda mostrar. Devolve o resultado (com "restam").
  async function usar(pacoteId, agendamentoId) {
    const { data, error } = await sb.rpc('pacote_usar', { p_pacote: pacoteId, p_agendamento: agendamentoId });
    if (error) throw error;
    if (data && data.erro) throw new Error(data.erro);
    return data;
  }

  // Publica as funções para os outros arquivos (clientes.js, agenda.js)
  // usarem como PACOTES.vender(...), PACOTES.usar(...) etc.
  window.PACOTES = { daCliente, cartoes, ligarCartoes, vender, paraAtendimento, usar, emUso, restam, receberFim };
})();
