/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO (servicos.js)
 * =====================================================================
 *  Este arquivo desenha a tela "Serviços e horários" do painel
 *  (menu Serviços). Ela tem várias ABAS (botões no topo):
 *    - Serviços ........ o cardápio do studio (nome, preço, duração, foto,
 *                        sinal, promoção, retorno pós-química, cuidados lash)
 *    - Horários ........ dias/horas em que você atende + regras do link
 *    - Folgas e bloqueios  dias ou horários fechados na agenda
 *    - Sinal e Pix ..... se a cliente paga um "sinal" pelo Pix ao agendar
 *    - Pacotes ......... quem desenha é o arquivo pacmodelos.js (PAC_MODELOS)
 *    - Cupons .......... quem desenha é outro arquivo (CUPONS)
 *
 *  TABELAS DO BANCO (Supabase) que ele usa:
 *    - servicos      -> cada serviço do cardápio
 *    - bloqueios     -> folgas e horários bloqueados
 *    - agendamentos  -> só para CONSULTAR (ex.: avisar se tem cliente marcada)
 *    - empresas      -> horários, sinal e Pix são gravados na empresa,
 *                       através de APP.salvarEmpresa(...)
 *
 *  COMO ELE SE REGISTRA:
 *    Ele coloca a função "pagina" dentro de window.PAGINAS_APP.servicos.
 *    O arquivo principal do painel (app.js) olha essa lista e, quando você
 *    clica em "Serviços" no menu, chama pagina(box, app).
 *    "box" é a caixa da tela onde o conteúdo vai ser desenhado e
 *    "app" (guardado aqui como APP) é o objeto com dados da empresa logada
 *    e funções úteis (salvarEmpresa, enviarImagem, temRecurso, temArea...).
 *
 *  MAPA DAS SEÇÕES:
 *    1. Textos prontos de cuidados (pós-química e pós-cílios)
 *    2. Registro da página + troca de abas (pagina, abrirAba)
 *    3. SERVIÇOS: lista em cartões, filtro por categoria, modal de cadastro
 *    4. HORÁRIOS DE TRABALHO (abaHorarios)
 *    5. SINAL E PIX (abaSinal)
 *    6. FOLGAS E BLOQUEIOS (abaFolgas, textoBloqueio)
 * =====================================================================
 */
// =====================================================================
//  Serviços · Horários de trabalho · Folgas e bloqueios · Sinal e Pix
// =====================================================================
// O arquivo inteiro fica dentro de "(function () { ... })();".
// Isso se chama IIFE: uma função que é criada e executada na hora.
// Serve para que as variáveis daqui de dentro não "vazem" e não se
// misturem com as variáveis de outros arquivos do sistema.
(function () {
  // window.DB é uma "caixa de ferramentas" compartilhada (criada em outro
  // arquivo). Na linha de baixo pegamos só as ferramentas que vamos usar:
  //  sb = conexão com o banco Supabase; $ = acha UM elemento na tela;
  //  $$ = acha VÁRIOS; esc = limpa texto antes de pôr no HTML (segurança);
  //  moeda = formata R$; toast = mensagenzinha no canto da tela;
  //  erroPt = traduz erro para português; carregando = põe o botão em
  //  "Salvando..."; CATEGORIAS = lista de categorias (cílios, cabelo...).
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, horaBR, CATEGORIAS, duracaoTxt } = D;

  // CUIDADOS_PADRAO é uma função "seta" (=>): recebe h (horas) e devolve
  // um texto. O texto está entre crases `...` (template literal), que
  // permite pular linha e encaixar valores com ${...}.
  // Exemplo: CUIDADOS_PADRAO(48) -> "• Não lave o cabelo nas próximas 48 horas ..."
  // Se h vier vazio, "h || 72" usa 72 horas como padrão.
  // texto sugerido de cuidados pós-química (a profissional pode mudar)
  const CUIDADOS_PADRAO = (h) => `• Não lave o cabelo nas próximas ${h || 72} horas
• Não prenda: nada de elástico, piranha, grampo ou boné
• Não coloque o cabelo atrás da orelha
• Evite suor, chuva, piscina e mar nesse período
• Se puder, durma com fronha de cetim`;
  // Colocamos a função em "window" para que OUTROS arquivos também possam
  // usar o mesmo texto sugerido (ex.: a tela de Cabelo).
  window.CUIDADOS_PADRAO = CUIDADOS_PADRAO;
  // cuidados depois da extensão de cílios (a profissional pode mudar)
  const CUIDADOS_LASH = `• Não molhe os cílios nas primeiras 24 horas
• Evite sauna, vapor e piscina por 48 horas
• Não use rímel nem demaquilante oleoso
• Não esfregue nem puxe os fios
• Penteie com a escovinha todos os dias
• Se puder, durma de barriga para cima
• Manutenção a cada 15 a 21 dias`;

  // ORIENTAÇÕES DO PROCEDIMENTO (1.53): o "protocolo" que a cliente vê no link
  // ao escolher o serviço (e marca "Li as orientações" antes de confirmar).
  // Também vai no lembrete do WhatsApp. Modelos prontos, que a profissional edita:
  const ORIENT_QUIMICA = (h) => `ANTES DO PROCEDIMENTO
• Me avise se fez coloração, descoloração ou outra química nos últimos meses
• Venha com o cabelo seco, sem creme e sem óleo
• Reserve o tempo todo do atendimento

DEPOIS DO PROCEDIMENTO
• Não lave o cabelo por ${h || 72} horas
• Não prenda: nada de elástico, piranha, grampo ou boné
• Não coloque o cabelo atrás da orelha
• Evite suor, chuva, piscina e mar nesse período
• Use os produtos indicados na manutenção`;
  const ORIENT_LASH = `ANTES DO PROCEDIMENTO
• Venha sem maquiagem nos olhos
• Se usa lente de contato, traga o estojo

DEPOIS DO PROCEDIMENTO
` + CUIDADOS_LASH;
  const ORIENT_GERAL = `ANTES DO PROCEDIMENTO
• Chegue com 5 minutos de antecedência

DEPOIS DO PROCEDIMENTO
• `;
  window.ORIENT_MODELO = (cat, h) => cat === 'cilios' ? ORIENT_LASH : cat === 'cabelo' ? ORIENT_QUIMICA(h) : ORIENT_GERAL;

  // DIAS é um ARRAY (lista entre colchetes [ ]). Cada item é outro array
  // com [número do dia, nome]. No JavaScript domingo é 0, segunda é 1...
  // Colocamos domingo por último para a tela começar na segunda.
  const DIAS = [[1, 'Segunda'], [2, 'Terça'], [3, 'Quarta'], [4, 'Quinta'], [5, 'Sexta'], [6, 'Sábado'], [0, 'Domingo']];

  // REGISTRO DA PÁGINA: PAGINAS_APP é um OBJETO (chaves { }), tipo uma
  // agenda de "nome -> informação". "window.PAGINAS_APP || {}" quer dizer:
  // use a lista que já existe; se ainda não existir, crie uma vazia.
  // Depois guardamos a página "servicos" com seu título e a função que a desenha.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.servicos = { titulo: 'Serviços e horários', fn: pagina };

  // Variáveis que "lembram" o estado da tela enquanto ela está aberta:
  //  APP = o app recebido; aba = qual aba está aberta;
  //  filtroCat = categoria escolhida no filtro; servicos = lista vinda do banco.
  let APP, aba = 'servicos', filtroCat = 'todas', servicos = [];

  /*
   * pagina(box, app) — PORTA DE ENTRADA desta tela.
   * Recebe: box (a caixa da tela onde desenhar) e app (dados/funções do painel).
   * Faz: desenha os botões das abas e abre a aba certa.
   * "async" significa que dentro dela usamos "await" para ESPERAR
   * respostas demoradas (como o banco de dados) sem travar a tela.
   * Exemplo: o endereço "#servicos?aba=horarios" já abre direto em Horários,
   * porque lemos o "?aba=..." do endereço com URLSearchParams.
   */
  async function pagina(box, app) {
    APP = app;
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    aba = q.get('aba') || aba;
    // innerHTML troca o conteúdo da caixa por um HTML montado em texto.
    // O texto entre crases é um template literal (pode ter várias linhas).
    box.innerHTML = `
      <div class="filtros mb-3" id="abasServ">
        <button data-aba="servicos"><i class="bi bi-magic me-1"></i>Serviços</button>
        <button data-aba="horarios"><i class="bi bi-clock me-1"></i>Horários</button>
        <button data-aba="folgas"><i class="bi bi-calendar-x me-1"></i>Folgas e bloqueios</button>
        <button data-aba="sinal"><i class="bi bi-shield-check me-1"></i>Sinal e Pix</button>
        <button data-aba="pacotes"><i class="bi bi-box2-heart me-1"></i>Pacotes</button>
        <button data-aba="cupons"><i class="bi bi-ticket-perforated me-1"></i>Cupons</button>
      </div>
      <div id="conteudoAba"></div>`;
    // Um único "ouvinte" de clique para todas as abas: descobrimos qual botão
    // foi clicado com closest('button') e lemos o data-aba dele.
    // history.replaceState muda o endereço (#servicos?aba=...) sem recarregar,
    // assim, se você atualizar a página, volta na mesma aba.
    $('#abasServ').onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      aba = b.dataset.aba; history.replaceState(null, '', '#servicos?aba=' + aba); abrirAba();
    };
    await abrirAba();
  }

  /*
   * abrirAba() — mostra o conteúdo da aba escolhida.
   * Primeiro marca o botão ativo e põe um "esqueleto" (bloco cinza de
   * carregando). Depois decide qual função chamar.
   * APP.temRecurso('sinal') verifica se o PLANO da cliente inclui aquele
   * recurso; se não incluir, mostra a tela "travado" (convite para assinar).
   * Pacotes e Cupons são desenhados por outros arquivos (PAC_MODELOS, CUPONS).
   * O try/catch: se algo der errado (ex.: sem internet), em vez de quebrar
   * a tela, mostramos a mensagem de erro em português.
   */
  async function abrirAba() {
    $$('#abasServ button').forEach(b => b.classList.toggle('ativo', b.dataset.aba === aba));
    const c = $('#conteudoAba');
    c.innerHTML = '<div class="esqueleto" style="height:220px"></div>';
    try {
      if (aba === 'horarios') return abaHorarios(c);
      if (aba === 'folgas') return await abaFolgas(c);
      if (aba === 'pacotes') return APP.temRecurso('pacotes') ? await PAC_MODELOS.aba(c, APP) : (c.innerHTML = APP.travado('pacotes'));
      if (aba === 'cupons') return APP.temRecurso('cupons') ? await CUPONS.aba(c, APP) : (c.innerHTML = APP.travado('cupons'));
      if (aba === 'sinal') return APP.temRecurso('sinal') ? abaSinal(c) : (c.innerHTML = APP.travado('sinal'));
      return await abaServicos(c);
    } catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  SERVIÇOS
  // =================================================================
  /*
   * abaServicos(c) — busca os serviços no banco e desenha o topo da aba
   * (filtro de categorias + botões "Calcular pacotes" e "Novo serviço").
   * Recebe: c = a caixa onde desenhar.
   *
   * COMO LER DO BANCO (Supabase), a frase abaixo em português:
   *   sb.from('servicos')            -> "na tabela servicos..."
   *     .select('*')                 -> "...traga todas as colunas..."
   *     .eq('empresa_id', X)         -> "...só onde empresa_id é igual a X..."
   *     .order('ordem').order('nome')-> "...ordenado pela ordem e depois pelo nome".
   * A resposta vem como { data, error }: data = a lista, error = o problema
   * (se houver). Isso é "desestruturação": pegar pedaços de um objeto
   * direto em variáveis.
   * O filtro por empresa_id garante que cada studio veja só os seus serviços.
   */
  async function abaServicos(c) {
    const { data, error } = await sb.from('servicos').select('*').eq('empresa_id', APP.empresa.id)
      .order('ordem').order('nome');
    if (error) throw error;
    servicos = data || [];
    // map: transforma cada item da lista em outra coisa (aqui, cada serviço
    // vira só o nome da sua categoria). new Set(...) tira as repetidas e
    // [... ] transforma de volta em array. Resultado: ['cilios','cabelo',...]
    // Assim o filtro só mostra categorias que você realmente usa.
    const cats = [...new Set(servicos.map(s => s.categoria))];

    c.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <div class="filtros flex-grow-1" id="filtroCat">
          <button data-c="todas">Todas</button>
          ${cats.map(k => `<button data-c="${k}"><i class="bi ${CATEGORIAS[k]?.icone || 'bi-heart'} me-1"></i>${CATEGORIAS[k]?.nome || k}</button>`).join('')}
        </div>
        <button class="btn btn-soft" id="btnCalcPac"><i class="bi bi-calculator me-1"></i> Calcular pacotes</button>
        <button class="btn btn-rose" id="btnNovoServ"><i class="bi bi-plus-lg me-1"></i> Novo serviço</button>
      </div>
      <div class="row g-3" id="gradeServ"></div>`;

    // Se a categoria filtrada sumiu (ex.: você apagou o último serviço dela),
    // voltamos para "Todas". Depois ligamos os cliques dos botões.
    // CALC_PACOTES vem do arquivo calcpacotes.js.
    if (!cats.includes(filtroCat)) filtroCat = 'todas';
    $('#filtroCat').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; filtroCat = b.dataset.c; desenharServicos(); };
    $('#btnNovoServ').onclick = () => abrirServico(null);
    $('#btnCalcPac').onclick = () => CALC_PACOTES.abrir(APP);
    desenharServicos();
  }

  /*
   * desenharServicos() — desenha os CARTÕES de serviço na grade.
   * filter: fica só com os itens que passam no teste (aqui: todos, ou só
   * os da categoria escolhida).
   * Cada cartão mostra: foto (ou um degradê com a cor da categoria),
   * nome, duração, "volta em X dias", retorno pós-química, preço e selos
   * (Inativo / Só no balcão / Promoção até dd/mm).
   * A promoção só aparece se promo_ate for hoje ou depois — por isso ela
   * "sai do destaque sozinha" quando a data passa.
   */
  function desenharServicos() {
    $$('#filtroCat button').forEach(b => b.classList.toggle('ativo', b.dataset.c === filtroCat));
    const lista = servicos.filter(s => filtroCat === 'todas' || s.categoria === filtroCat);
    const g = $('#gradeServ');
    if (!lista.length) {
      g.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-magic"></i>Nenhum serviço cadastrado ainda.
        <div class="mt-3"><button class="btn btn-rose" id="btnPrimeiroServ"><i class="bi bi-plus-lg me-1"></i>Cadastrar o primeiro</button></div></div></div>`;
      $('#btnPrimeiroServ').onclick = () => $('#btnNovoServ').click();
      return;
    }
    // lista.map(...) gera um pedaço de HTML para cada serviço e .join('')
    // junta tudo num texto só, que vai para a grade.
    g.innerHTML = lista.map(s => {
      const cat = CATEGORIAS[s.categoria] || CATEGORIAS.outros;
      const capa = s.foto_url
        ? `background-image:${D.cssUrl(s.foto_url)}`
        : `background:linear-gradient(135deg, ${cat.cor}, color-mix(in srgb, ${cat.cor} 45%, white))`;
      return `
      <div class="col-sm-6 col-xl-4">
        <button class="servico ${s.ativo ? '' : 'inativo'}" data-serv="${s.id}">
          <div class="capa" style="${capa}">${s.foto_url ? '' : `<i class="bi ${cat.icone}"></i>`}</div>
          <div class="info">
            <div class="t">${esc(s.nome)}</div>
            <div class="s"><i class="bi bi-clock me-1"></i>${duracaoTxt(s.duracao_min)}
              ${s.dias_retorno ? `<span class="ms-2"><i class="bi bi-arrow-repeat me-1"></i>volta em ${s.dias_retorno} dias</span>` : ''}${s.retorno_horas ? `<span class="ms-2"><i class="bi bi-droplet me-1"></i>retorno ${s.retorno_horas}h</span>` : ''}</div>
            <div class="d-flex align-items-center gap-2 mt-1">
              <span class="preco">${moeda(s.preco)}</span>
              ${!s.ativo ? '<span class="selo cancelada">Inativo</span>' : !s.aparece_no_link ? '<span class="selo agendado">Só no balcão</span>' : ''}
              ${s.promo_ate && s.promo_ate >= D.hojeISO() ? `<span class="selo confirmado"><i class="bi bi-stars"></i>${esc(s.promo_titulo || 'Promoção')} até ${D.dataBR(s.promo_ate).slice(0, 5)}</span>` : ''}
            </div>
            ${Array.isArray(s.manutencao) && s.manutencao.length ? `<div class="s muted mt-1"><i class="bi bi-arrow-repeat me-1"></i>${s.manutencao.map(m => `${esc(m.rotulo)} <b>${moeda(m.preco)}</b>`).join(' · ')}</div>` : ''}
          </div>
          <i class="bi bi-chevron-right muted"></i>
        </button>
      </div>`;
    }).join('');
    // Cada cartão guarda o id do serviço em data-serv. Ao clicar, find()
    // procura na lista o serviço com aquele id e abre o modal de edição.
    $$('[data-serv]').forEach(b => b.onclick = () => abrirServico(servicos.find(s => s.id === b.dataset.serv)));
  }

  /*
   * modalServico() — cria (uma vez só) a janela de cadastro de serviço.
   * MODAL DO BOOTSTRAP: é aquela janela que abre por cima da tela, com
   * fundo escurecido. O Bootstrap (biblioteca de visual) cuida de abrir e
   * fechar; nós só escrevemos o HTML com as classes "modal", "modal-dialog"...
   * Se o modal já existe ($('#mServ') encontrou), não cria de novo.
   * insertAdjacentHTML('beforeend', ...) cola o HTML no fim da página.
   *
   * O formulário tem: foto, nome, categoria, preço, duração (atalhos de
   * 30min até 12h), descrição, "lembrar de voltar em X dias", sinal,
   * retorno pós-química (cabelo), cuidados pós-aplicação (cílios),
   * promoção em destaque, "aparece no link" e "serviço ativo".
   */
  function modalServico() {
    if ($('#mServ')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mServ" tabindex="-1">
      <div class="modal-dialog modal-dialog-scrollable">
        <form class="modal-content" id="fServ">
          <div class="modal-header"><h5 class="modal-title" id="sTitulo">Serviço</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
          <div class="modal-body">
            <div class="d-flex gap-3 align-items-center mb-3">
              <div class="capa-mini" id="sFotoPrev"><i class="bi bi-image"></i></div>
              <div>
                <label class="btn btn-soft btn-sm mb-1"><i class="bi bi-camera me-1"></i> Foto do serviço<input type="file" id="sFoto" accept="image/*" hidden></label>
                <button type="button" class="btn btn-link btn-sm text-decoration-none d-block px-0 d-none" id="sAjustarFoto"><i class="bi bi-crop me-1"></i>Ajustar enquadramento</button>
                <button type="button" class="btn btn-link btn-sm text-danger text-decoration-none d-block px-0 d-none" id="sTirarFoto">Remover foto</button>
                <div class="muted small">Aparece no seu link de agendamento.</div>
              </div>
            </div>
            <div class="row g-3">
              <div class="col-12"><label class="form-label">Nome *</label><input class="form-control" id="sNome" required maxlength="80" placeholder="Ex.: Design com henna"></div>
              <div class="col-6"><label class="form-label">Categoria</label>
                <select class="form-select" id="sCat">${Object.entries(CATEGORIAS).map(([k, v]) => `<option value="${k}">${v.nome}</option>`).join('')}</select></div>
              <div class="col-6"><label class="form-label">Preço (R$)</label><input class="form-control" id="sPreco" type="number" min="0" step="0.01" inputmode="decimal" required></div>
              <div class="col-12"><label class="form-label">Duração</label>
                <div class="filtros flex-wrap mb-2" id="sDurRap">${[30, 60, 90, 120, 180, 240, 360, 480, 600, 720].map(m => `<button type="button" data-m="${m}">${duracaoTxt(m)}</button>`).join('')}</div>
                ${D.campoDuracao('sDur')}
                <div class="form-text">Coloque o tempo que você realmente gasta, até 12 horas (ex.: mega hair, tranças, progressiva + corte).</div></div>
              <div class="col-12"><label class="form-label">Descrição (opcional)</label><textarea class="form-control" id="sDesc" rows="2" maxlength="300" placeholder="O que está incluso, cuidados..."></textarea></div>
              <div class="col-6"><label class="form-label">Lembrar de voltar em</label>
                <div class="input-group"><input class="form-control" id="sRetorno" type="number" min="0" max="365" placeholder="—" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">dias</span></div></div>
              <div class="col-6"><label class="form-label">Sinal no link</label>
                <select class="form-select" id="sSinalTipo"><option value="padrao">Padrão do studio</option><option value="valor">Valor fixo</option><option value="nao">Sem sinal</option></select>
                <input class="form-control mt-2 d-none" id="sSinal" type="number" min="0" step="0.01" inputmode="decimal" placeholder="R$ 0,00"></div>
              <div class="col-12" id="sRetQCol"><div class="ret-quimica">
                <div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" id="sRetQ">
                  <label class="form-check-label" for="sRetQ"><b>A cliente precisa voltar depois</b> <span class="muted small">(ex.: lavagem 72h após progressiva)</span></label></div>
                <div class="row g-2 mt-1 d-none" id="sRetQBox">
                  <div class="col-12"><div class="filtros flex-wrap" id="sRetHRap">${[24, 48, 72, 96].map(h => `<button type="button" data-h="${h}">${h}h</button>`).join('')}</div></div>
                  <div class="col-5"><label class="form-label small mb-1">Depois de</label>
                    <div class="input-group"><input class="form-control" id="sRetH" type="number" min="1" max="720" value="72"><span class="input-group-text">horas</span></div></div>
                  <div class="col-7"><label class="form-label small mb-1">Duração do retorno</label>
                    <div class="input-group"><input class="form-control" id="sRetMin" type="number" min="5" max="600" step="5" value="30"><span class="input-group-text">min</span></div></div>
                  <div class="col-12"><label class="form-label small mb-1">Nome do retorno</label><input class="form-control" id="sRetNome" maxlength="60" placeholder="Lavagem pós-química"></div>
                  <div class="col-12"><label class="form-label small mb-1">Cuidados que vão para a cliente no WhatsApp</label>
                    <textarea class="form-control" id="sCuidados" rows="5" maxlength="1000"></textarea>
                    <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="sCuidPadrao"><i class="bi bi-magic me-1"></i>Usar o texto sugerido</button></div>
                </div></div></div>
              <div class="col-12 d-none" id="sLashCol"><div class="ret-quimica">
                <label class="form-label mb-1" for="sCuidLash"><b>Cuidados pós-aplicação</b> <span class="muted small">(vão para a cliente no WhatsApp ao concluir)</span></label>
                <textarea class="form-control" id="sCuidLash" rows="6" maxlength="1000" placeholder="Deixe em branco para não mandar"></textarea>
                <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="sCuidLashPadrao"><i class="bi bi-magic me-1"></i>Usar o texto sugerido</button>
              </div></div>
              <div class="col-12 d-none" id="sManutCol"><div class="ret-quimica">
                <label class="form-label mb-1"><b><i class="bi bi-arrow-repeat me-1"></i>Valores de manutenção</b> <span class="muted small">(aparecem embaixo do preço, no link e na lista — ex.: Até 15 dias, Após 15 dias)</span></label>
                <datalist id="sManutRotulos"><option value="Até 15 dias"><option value="Após 15 dias"><option value="Até 30 dias"><option value="Manutenção"></datalist>
                <div id="sManutLista"></div>
                <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="sManutAdd"><i class="bi bi-plus-circle me-1"></i>Adicionar manutenção</button>
              </div></div>
              <div class="col-12"><div class="ret-quimica">
                <label class="form-label mb-1" for="sOrient"><b><i class="bi bi-clipboard2-heart me-1"></i>Orientações para a cliente</b> <span class="muted small">(aparecem no link quando ela escolhe este serviço e vão no lembrete)</span></label>
                <textarea class="form-control" id="sOrient" rows="6" maxlength="1500" placeholder="Ex.: Não lave o cabelo por 72 horas depois do procedimento. Deixe em branco para não mostrar."></textarea>
                <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="sOrientModelo"><i class="bi bi-magic me-1"></i>Usar um modelo pronto (você pode mudar tudo)</button>
              </div></div>
              <div class="col-12"><div class="ret-quimica">
                <div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" id="sPromo">
                  <label class="form-check-label" for="sPromo"><b>Promoção em destaque no link</b> <span class="muted small">(aparece no topo, com a foto)</span></label></div>
                <div class="row g-2 mt-1 d-none" id="sPromoBox">
                  <div class="col-12"><label class="form-label small mb-1" for="sPromoTit">Nome da promoção</label><input class="form-control" id="sPromoTit" maxlength="40" placeholder="Ex.: Outubro Rosa"></div>
                  <div class="col-6"><label class="form-label small mb-1" for="sPromoDe">Preço "de" <span class="muted">(opcional)</span></label>
                    <input class="form-control" id="sPromoDe" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Ex.: 120,00"></div>
                  <div class="col-6"><label class="form-label small mb-1" for="sPromoAte">Vale até</label><input class="form-control" id="sPromoAte" type="date"></div>
                  <div class="col-12 muted small">O preço da promoção é o <b>Preço</b> do serviço. Depois da data, sai do destaque sozinha.</div>
                </div></div></div>
              <div class="col-12">
                <div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="sLink"><label class="form-check-label" for="sLink">Aparece no link de agendamento</label></div>
                <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="sAtivo"><label class="form-check-label" for="sAtivo">Serviço ativo</label></div>
              </div>
            </div>
          </div>
          <div class="modal-footer justify-content-between">
            <button type="button" class="btn btn-link text-danger text-decoration-none px-0" id="sExcluir"><i class="bi bi-trash me-1"></i>Excluir</button>
            <div class="d-flex gap-2"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
              <button class="btn btn-rose" id="sSalvar">Salvar</button></div>
          </div>
        </form>
      </div>
    </div>`);
    // ligarDuracao liga o campo de duração (horas + minutos) e devolve um
    // objeto com .get() (ler minutos) e .set(minutos) (preencher).
    // Os botões rápidos (30min, 1h... 12h) só preenchem esse campo.
    durServ = D.ligarDuracao('sDur', marcarDur);
    $('#sDurRap').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { durServ.set(b.dataset.m); marcarDur(); } };
  }
  // marcarDur deixa "aceso" o botão rápido que bate com a duração digitada.
  let durServ = null;
  const marcarDur = () => $$('#sDurRap button').forEach(b => b.classList.toggle('ativo', b.dataset.m === String($('#sDur').value)));

  /*
   * abrirServico(s) — abre o modal para CRIAR ou EDITAR um serviço.
   * Recebe: s = o serviço (objeto vindo do banco) ou null para um novo.
   * Faz: preenche os campos, liga os botões e, ao salvar, grava no banco.
   * O "?." (ex.: s?.nome) significa: "se s existir, pegue nome; se não,
   * não dê erro". E "|| ''" usa texto vazio quando não há valor.
   * Exemplo: abrirServico(null) abre "Novo serviço" com 1h de duração,
   * aparecendo no link e ativo.
   */
  function abrirServico(s) {
    modalServico();
    const novo = !s;
    let fotoNova = null, fotoUrl = s?.foto_url || null;
    $('#sTitulo').textContent = novo ? 'Novo serviço' : 'Editar serviço';
    $('#sNome').value = s?.nome || '';
    $('#sCat').value = s?.categoria || (filtroCat !== 'todas' ? filtroCat : 'sobrancelha');
    $('#sPreco').value = s ? Number(s.preco).toFixed(2) : '';
    durServ.set(s?.duracao_min || 60); marcarDur();
    $('#sDesc').value = s?.descricao || '';
    $('#sRetorno').value = s?.dias_retorno || '';
    // retorno pós-química (área cabelo) e cuidados pós-aplicação (área cílios, serviço de cílios)
    // POR QUE: retorno pós-química só faz sentido para quem trabalha com
    // cabelo (ex.: lavar 72h depois da progressiva), e os cuidados lash só
    // para serviços de cílios. Então só mostramos o bloco que combina com
    // a ÁREA do studio (APP.temArea) e com a categoria escolhida.
    // Se a categoria mudar no formulário, verBlocos roda de novo.
    let cabelo = false, lash = false;
    const verBlocos = () => {
      const cat = $('#sCat').value;
      cabelo = APP.temArea('cabelo') && cat !== 'cilios';
      lash = APP.temArea('cilios') && cat === 'cilios';
      $('#sRetQCol').classList.toggle('d-none', !cabelo);
      $('#sLashCol').classList.toggle('d-none', !lash);
      $('#sManutCol').classList.toggle('d-none', !lash);
    };
    $('#sCat').onchange = verBlocos; verBlocos();
    // orientações do procedimento (1.53): o modelo usa a categoria e as horas do retorno
    $('#sOrient').value = s?.orientacoes || '';
    $('#sOrientModelo').onclick = () => {
      if ($('#sOrient').value.trim() && !confirm('Trocar o texto atual pelo modelo?')) return;
      $('#sOrient').value = window.ORIENT_MODELO($('#sCat').value, $('#sRetQ').checked ? $('#sRetH').value : 72);
    };
    $('#sCuidLash').value = s?.categoria === 'cilios' ? (s?.cuidados || '') : '';
    $('#sCuidLashPadrao').onclick = () => { $('#sCuidLash').value = CUIDADOS_LASH; };
    // VALORES DE MANUTENÇÃO (lash): uma lista de { rotulo, preco } que aparece
    // embaixo do preço no link e na lista (ex.: "Até 15 dias R$ 75"). Cada toque
    // em "Adicionar manutenção" cria uma linha; o X remove. Máximo 4 linhas.
    const manutLista = $('#sManutLista');
    const addManut = (rotulo = '', preco = '') => {
      if (manutLista.children.length >= 4) return;
      const row = document.createElement('div');
      row.className = 'row g-2 mb-2 align-items-center';
      row.innerHTML = `
        <div class="col-6"><input class="form-control form-control-sm" list="sManutRotulos" data-mrot maxlength="40" placeholder="Ex.: Até 15 dias" value="${esc(rotulo)}"></div>
        <div class="col-5"><div class="input-group input-group-sm"><span class="input-group-text">R$</span>
          <input class="form-control" data-mpreco type="number" min="0" step="0.01" inputmode="decimal" placeholder="0,00" value="${preco !== '' && preco != null ? Number(preco).toFixed(2) : ''}"></div></div>
        <div class="col-1 px-0 text-center"><button type="button" class="btn btn-link btn-sm text-danger p-0" data-mdel title="Remover"><i class="bi bi-x-lg"></i></button></div>`;
      manutLista.appendChild(row);
    };
    manutLista.innerHTML = '';
    (Array.isArray(s?.manutencao) ? s.manutencao : []).forEach(m => addManut(m?.rotulo || '', m?.preco));
    $('#sManutAdd').onclick = () => addManut();
    manutLista.onclick = (ev) => { const b = ev.target.closest('[data-mdel]'); if (b) b.closest('.row').remove(); };
    // RETORNO PÓS-QUÍMICA: se o serviço tem retorno_horas, a chave vem ligada.
    // "!!" transforma qualquer valor em verdadeiro/falso.
    // Ao ligar a chave com o texto vazio, já sugerimos os cuidados padrão,
    // usando as horas escolhidas (24h, 48h, 72h, 96h).
    $('#sRetQ').checked = !!s?.retorno_horas;
    $('#sRetH').value = s?.retorno_horas || 72; $('#sRetMin').value = s?.retorno_min || 30;
    $('#sRetNome').value = s?.retorno_nome || ''; $('#sCuidados').value = s?.cuidados || '';
    const marcarH = () => $$('#sRetHRap button').forEach(b => b.classList.toggle('ativo', b.dataset.h === String($('#sRetH').value)));
    const verRetQ = () => { $('#sRetQBox').classList.toggle('d-none', !$('#sRetQ').checked);
      if ($('#sRetQ').checked && !$('#sCuidados').value.trim()) $('#sCuidados').value = CUIDADOS_PADRAO($('#sRetH').value); };
    $('#sRetQ').onchange = verRetQ; $('#sRetH').oninput = marcarH;
    $('#sRetHRap').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { $('#sRetH').value = b.dataset.h; marcarH(); } };
    $('#sCuidPadrao').onclick = () => { $('#sCuidados').value = CUIDADOS_PADRAO($('#sRetH').value); };
    marcarH(); verRetQ();
    // SINAL POR SERVIÇO — três jeitos de guardar em sinal_valor:
    //   null  -> "Padrão do studio" (usa a % configurada na aba Sinal e Pix)
    //   0     -> "Sem sinal" para este serviço
    //   > 0   -> "Valor fixo" em reais
    // POR QUE: um serviço barato pode não precisar de sinal, e um serviço
    // longo e caro (ex.: mega hair) pode pedir um valor fixo maior.
    const e0 = APP.empresa;
    $('#sSinalTipo').options[0].textContent = e0.sinal_modo === 'desligado' ? 'Padrão do studio (desligado)' : `Padrão do studio (${Number(e0.sinal_fixo) > 0 ? D.moeda(e0.sinal_fixo) : e0.sinal_percentual + '%'})`;
    $('#sSinalTipo').value = s?.sinal_valor == null ? 'padrao' : Number(s.sinal_valor) > 0 ? 'valor' : 'nao';
    $('#sSinal').value = s?.sinal_valor > 0 ? Number(s.sinal_valor).toFixed(2) : '';
    const verSinal = () => $('#sSinal').classList.toggle('d-none', $('#sSinalTipo').value !== 'valor');
    $('#sSinalTipo').onchange = verSinal; verSinal();
    // promoção em destaque
    // Para um serviço sem promoção, a data sugerida é o último dia do mês
    // (new Date(ano, mês + 1, 0) = "dia 0 do mês seguinte" = último dia deste).
    // A promoção fica ligada quando o serviço já tem promo_ate gravado.
    const fimMes = (() => { const d = new Date(); return D.isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0)); })();
    const promoOn = !!(s && s.promo_ate);
    $('#sPromo').checked = promoOn;
    $('#sPromoTit').value = s?.promo_titulo || '';
    $('#sPromoDe').value = s?.promo_preco_de != null ? Number(s.promo_preco_de).toFixed(2) : '';
    $('#sPromoAte').value = s?.promo_ate || fimMes;
    const verPromo = () => $('#sPromoBox').classList.toggle('d-none', !$('#sPromo').checked);
    $('#sPromo').onchange = verPromo; verPromo();
    $('#sLink').checked = s ? s.aparece_no_link : true;
    $('#sAtivo').checked = s ? s.ativo : true;
    $('#sExcluir').classList.toggle('d-none', novo);
    // FOTO DO SERVIÇO: fotoUrl = foto já salva; fotoNova = foto escolhida
    // agora, que ainda não foi enviada. prev() mostra a miniatura.
    // URL.createObjectURL cria um endereço temporário para ver o arquivo
    // do celular/computador antes de enviar.
    const prev = () => {
      const url = fotoNova ? URL.createObjectURL(fotoNova) : fotoUrl;
      $('#sFotoPrev').style.backgroundImage = url ? `${D.cssUrl(url)}` : '';
      $('#sFotoPrev').innerHTML = url ? '' : '<i class="bi bi-image"></i>';
      $('#sTirarFoto').classList.toggle('d-none', !url);
      $('#sAjustarFoto').classList.toggle('d-none', !url);
    };
    // enquadrar abre a ferramenta de recorte (RECORTE, de outro arquivo).
    // Ela devolve a imagem recortada, que viramos um arquivo .webp
    // (formato leve, carrega rápido no link da cliente).
    const enquadrar = async (fonte) => {
      const b = await window.RECORTE.abrir(fonte, { titulo: 'Enquadrar a foto do serviço' });
      if (b) { fotoNova = new File([b], 'servico.webp', { type: 'image/webp' }); prev(); }
    };
    prev();
    // Quando a pessoa escolhe um arquivo no campo de foto, pegamos o
    // primeiro (files[0]) e mandamos para o recorte. Limpar o value permite
    // escolher a mesma foto de novo, se quiser.
    $('#sFoto').value = '';
    $('#sFoto').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) enquadrar(f); };
    $('#sAjustarFoto').onclick = () => enquadrar(fotoNova || fotoUrl);
    $('#sTirarFoto').onclick = () => { fotoNova = null; fotoUrl = null; prev(); };

    // Pegamos o "controle remoto" do modal do Bootstrap: m.show() abre, m.hide() fecha.
    const m = bootstrap.Modal.getOrCreateInstance('#mServ');
    // SALVAR: onsubmit roda quando o formulário é enviado (botão Salvar).
    // ev.preventDefault() impede o navegador de recarregar a página,
    // que é o comportamento normal de um formulário.
    $('#fServ').onsubmit = async (ev) => {
      ev.preventDefault();
      // REGRA DA DURAÇÃO: de 5 minutos até D.DUR_MAX (12 horas).
      // POR QUE 12h: há serviços longos de verdade (mega hair, tranças,
      // progressiva + corte), mas mais que isso provavelmente é erro de
      // digitação e bagunçaria a agenda do dia.
      const dur = durServ.get();
      if (dur < 5 || dur > D.DUR_MAX) return toast('Coloque a duração: de 5 minutos até 12 horas.', 'erro');
      const btn = $('#sSalvar'); carregando(btn, true, 'Salvando...');
      try {
        // UPLOAD DE IMAGEM: se há foto nova, primeiro enviamos o arquivo para
        // o armazenamento (APP.enviarImagem) e recebemos de volta o ENDEREÇO
        // (URL) dela. No banco guardamos só esse endereço, não a imagem.
        if (fotoNova) fotoUrl = await APP.enviarImagem(fotoNova, 'servico');
        // "dados" é um objeto: cada chave é o nome de uma COLUNA da tabela
        // servicos, e o valor é o que foi digitado. Number(...) converte o
        // texto do campo em número; .trim() tira espaços sobrando.
        // PROMOÇÃO: se a chave estiver ligada, grava promo_ate (até quando),
        // promo_titulo e promo_preco_de (o preço "riscado"). Se estiver
        // desligada, grava null nos três — e a promoção some do link.
        const dados = {
          empresa_id: APP.empresa.id,
          nome: $('#sNome').value.trim(),
          categoria: $('#sCat').value,
          preco: Number($('#sPreco').value || 0),
          duracao_min: dur,
          descricao: $('#sDesc').value.trim() || null,
          dias_retorno: Number($('#sRetorno').value) || null,
          sinal_valor: $('#sSinalTipo').value === 'padrao' ? null : $('#sSinalTipo').value === 'nao' ? 0 : (Number($('#sSinal').value) || null),
          aparece_no_link: $('#sLink').checked,
          ativo: $('#sAtivo').checked,
          foto_url: fotoUrl,
          promo_ate: $('#sPromo').checked ? ($('#sPromoAte').value || null) : null,
          promo_titulo: $('#sPromo').checked ? ($('#sPromoTit').value.trim() || null) : null,
          promo_preco_de: $('#sPromo').checked && $('#sPromoDe').value !== '' ? Number($('#sPromoDe').value) : null,
        };
        // "throw new Error" interrompe o salvamento e pula para o catch,
        // que mostra a mensagem. Promoção sem data nunca sairia do destaque.
        // Os cuidados só são gravados para o tipo de serviço que mostra o bloco
        // (lash ou cabelo). Object.assign "soma" campos novos ao objeto dados.
        if ($('#sPromo').checked && !dados.promo_ate) throw new Error('Escolha até quando vale a promoção.');
        // orientações (1.53): só manda o campo se tiver texto ou se o serviço já tinha
        // (assim um banco ainda sem a atualização 1.53 continua salvando o resto)
        const orient = $('#sOrient').value.trim();
        if (orient || (s && s.orientacoes)) dados.orientacoes = orient || null;
        if (lash) dados.cuidados = $('#sCuidLash').value.trim() || null;
        // VALORES DE MANUTENÇÃO (lash): monta a lista a partir das linhas. Guarda só
        // as que têm preço. Mesmo cuidado das orientações: só manda a coluna se tiver
        // algo ou se o serviço já tinha (um banco ainda sem a atualização 1.55 segue salvando o resto).
        if (lash) {
          const manut = $$('#sManutLista .row').map(r => ({
            rotulo: ($('[data-mrot]', r).value || '').trim() || 'Manutenção',
            preco: Number($('[data-mpreco]', r).value || 0),
          })).filter(m => m.preco > 0);
          if (manut.length || (s && s.manutencao)) dados.manutencao = manut.length ? manut : null;
        }
        if (cabelo) Object.assign(dados, {
          retorno_horas: $('#sRetQ').checked ? (Number($('#sRetH').value) || 72) : null,
          retorno_min: $('#sRetQ').checked ? (Number($('#sRetMin').value) || 30) : null,
          retorno_nome: $('#sRetQ').checked ? ($('#sRetNome').value.trim() || null) : null,
          cuidados: $('#sRetQ').checked ? ($('#sCuidados').value.trim() || null) : null,
        });
        // Serviço novo vai para o fim da lista (ordem = quantidade atual).
        // GRAVAR NO BANCO:
        //   .insert(dados)                 -> cria uma linha nova
        //   .update(dados).eq('id', s.id)  -> altera SÓ a linha com esse id
        // (o "? :" é um "se/senão" curto: se novo, insert; senão, update).
        if (novo) dados.ordem = servicos.length;
        const r = novo ? await sb.from('servicos').insert(dados) : await sb.from('servicos').update(dados).eq('id', s.id);
        if (r.error) throw r.error;
        toast(novo ? 'Serviço cadastrado!' : 'Serviço atualizado!', 'ok');
        m.hide(); abrirAba();
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(btn, false);
    };
    // EXCLUIR: antes, contamos quantos agendamentos usaram este serviço
    // ({ count: 'exact', head: true } = "só me diga quantos, sem trazer as linhas").
    // POR QUE avisar: o histórico continua, mas talvez seja melhor só
    // desligar "Serviço ativo" em vez de apagar.
    // .delete().eq('id', s.id) apaga só a linha deste serviço.
    $('#sExcluir').onclick = async () => {
      const { count } = await sb.from('agendamentos').select('id', { count: 'exact', head: true }).eq('servico_id', s.id);
      const msg = count
        ? `"${s.nome}" já foi usado em ${count} atendimento(s). O histórico continua guardado.\n\nDica: você pode só desligar "Serviço ativo".\n\nExcluir mesmo assim?`
        : `Excluir o serviço "${s.nome}"?`;
      if (!confirm(msg)) return;
      const { error } = await sb.from('servicos').delete().eq('id', s.id);
      if (error) return toast(erroPt(error), 'erro');
      toast('Serviço excluído.', 'ok'); m.hide(); abrirAba();
    };
    m.show();
  }

  // =================================================================
  //  HORÁRIOS DE TRABALHO
  // =================================================================
  /*
   * abaHorarios(c) — tela de dias e horários de atendimento + regras do link.
   * Os horários ficam guardados na empresa, na coluna "horarios", assim:
   *   { "1": [["09:00","12:00"], ["13:00","18:00"]], "2": [["09:00","18:00"]] }
   * Ou seja: para cada dia da semana (1 = segunda), uma lista de TURNOS
   * [início, fim]. Dois turnos = tem pausa para almoço. Dia que não aparece
   * = fechado.
   * Também configura: de quantos em quantos minutos oferecer horários,
   * antecedência mínima, tolerância de atraso, até quantos dias à frente
   * aceitar e se o link está ligado.
   */
  function abaHorarios(c) {
    const e = APP.empresa;
    const h = e.horarios || {};
    // "linha" monta o HTML de UM dia. Recebe [número, nome] e usa os turnos
    // salvos (ou 09:00–18:00 como sugestão quando o dia está fechado).
    const linha = ([d, nome]) => {
      const t = h[d] || [];
      const aberto = t.length > 0;
      const [a1, b1] = t[0] || ['09:00', '18:00'];
      const [a2, b2] = t[1] || ['13:00', '18:00'];
      return `
      <div class="dia-linha ${aberto ? '' : 'fechado'}" data-dia="${d}">
        <div class="form-check form-switch m-0 nome-dia">
          <input class="form-check-input" type="checkbox" id="ab${d}" ${aberto ? 'checked' : ''}>
          <label class="form-check-label fw-600" for="ab${d}">${nome}</label>
        </div>
        <div class="turnos">
          <div class="turno"><input type="time" class="form-control" data-t="a1" value="${a1}"><span>às</span><input type="time" class="form-control" data-t="b1" value="${t[1] ? b1 : (t[0] ? b1 : '18:00')}"></div>
          <div class="turno turno2 ${t[1] ? '' : 'd-none'}"><input type="time" class="form-control" data-t="a2" value="${a2}"><span>às</span><input type="time" class="form-control" data-t="b2" value="${b2}"></div>
          <button type="button" class="btn btn-link btn-sm text-decoration-none px-0 btnPausa">${t[1] ? '<i class="bi bi-x-circle me-1"></i>Tirar pausa' : '<i class="bi bi-cup-hot me-1"></i>Pausa para almoço'}</button>
          <span class="muted small txt-fechado">Fechado</span>
        </div>
      </div>`;
    };
    // quando só tem um turno, o "às" do turno 1 é o fim desse turno
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-8">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clock me-1" style="color:var(--rose)"></i> Dias e horários que você atende</h3>
              <button class="btn btn-soft btn-sm" id="btnCopiarSeg"><i class="bi bi-copy me-1"></i>Copiar segunda para todos</button></div>
            <div id="gradeDias">${DIAS.map(linha).join('')}</div>
          </div>
        </div>
        <div class="col-lg-4">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Link de agendamento</h3></div>
            <label class="form-label">Oferecer horários de</label>
            <select class="form-select mb-3" id="hInt">${[10, 15, 20, 30, 45, 60].map(m => `<option value="${m}" ${e.intervalo_agenda === m ? 'selected' : ''}>${m} em ${m} minutos</option>`).join('')}</select>
            <label class="form-label">Antecedência mínima para agendar</label>
            <select class="form-select mb-3" id="hAnt">${[[0, 'Sem mínimo'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [180, '3 horas'], [360, '6 horas'], [720, '12 horas'], [1440, '1 dia'], [2880, '2 dias']]
              .map(([v, t]) => `<option value="${v}" ${e.antecedencia_min === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <label class="form-label">Tolerância de atraso</label>
            <select class="form-select" id="hTol">${[[0, 'Não uso tolerância'], [5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [20, '20 minutos'], [30, '30 minutos']]
              .map(([v, t]) => `<option value="${v}" ${Number(e.tolerancia_atraso || 0) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <div class="muted small mt-1 mb-3">Quanto tempo você espera a cliente. A regra aparece no link e na confirmação; passou disso, a agenda oferece "Cancelar por atraso".</div>
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="hConf" ${e.pedir_confirmacao ? 'checked' : ''}>
              <label class="form-check-label" for="hConf">Pedir para a cliente confirmar pelo link</label></div>
            <div class="muted small mt-1 mb-3">Quando você marca o horário, a mensagem do WhatsApp leva um link. A cliente toca em "Confirmar" e a agenda fica <b>Confirmado</b> sozinha. O lembrete da véspera também leva o link.</div>
            <label class="form-label">Aceitar agendamentos até</label>
            <select class="form-select mb-3" id="hDias">${[7, 15, 30, 45, 60, 90].map(v => `<option value="${v}" ${e.dias_abertos_link === v ? 'selected' : ''}>${v} dias à frente</option>`).join('')}</select>
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="hLink" ${e.link_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="hLink">Link de agendamento ligado</label></div>
            <div class="muted small mt-1">Desligue quando estiver de férias ou com a agenda cheia.</div>
          </div>
          <button class="btn btn-rose w-100 mt-3 py-3" id="btnSalvarHor"><i class="bi bi-check2 me-1"></i> Salvar horários</button>
        </div>
      </div>`;

    // Para cada linha de dia: a chave liga/desliga o dia, e o botão de
    // pausa divide o dia em dois turnos (manhã até 12:00, tarde a partir das 13:00).
    $$('.dia-linha').forEach(l => {
      $('input[type=checkbox]', l).onchange = (ev) => l.classList.toggle('fechado', !ev.target.checked);
      $('.btnPausa', l).onclick = () => {
        const t2 = $('.turno2', l); const ligar = t2.classList.contains('d-none');
        t2.classList.toggle('d-none', !ligar);
        if (ligar) { // divide o dia: turno 1 termina no início da pausa
          $('[data-t=a2]', l).value = '13:00'; $('[data-t=b2]', l).value = $('[data-t=b1]', l).value || '18:00';
          $('[data-t=b1]', l).value = '12:00';
        } else { $('[data-t=b1]', l).value = $('[data-t=b2]', l).value; }
        $('.btnPausa', l).innerHTML = ligar ? '<i class="bi bi-x-circle me-1"></i>Tirar pausa' : '<i class="bi bi-cup-hot me-1"></i>Pausa para almoço';
      };
    });

    // "Copiar segunda para todos": repete os horários da segunda de terça a
    // sábado. Domingo fica de fora de propósito (a maioria não abre).
    // Só muda a tela; para valer precisa clicar em Salvar.
    $('#btnCopiarSeg').onclick = () => {
      const seg = $('.dia-linha[data-dia="1"]');
      const temPausa = !$('.turno2', seg).classList.contains('d-none');
      $$('.dia-linha').forEach(l => {
        if (l === seg || l.dataset.dia === '0') return;   // domingo continua como está
        $('input[type=checkbox]', l).checked = $('input[type=checkbox]', seg).checked;
        l.classList.toggle('fechado', !$('input[type=checkbox]', seg).checked);
        ['a1', 'b1', 'a2', 'b2'].forEach(k => $(`[data-t=${k}]`, l).value = $(`[data-t=${k}]`, seg).value);
        $('.turno2', l).classList.toggle('d-none', !temPausa);
        $('.btnPausa', l).innerHTML = temPausa ? '<i class="bi bi-x-circle me-1"></i>Tirar pausa' : '<i class="bi bi-cup-hot me-1"></i>Pausa para almoço';
      });
      toast('Copiado para terça a sábado. Confira e salve.', 'info');
    };

    // SALVAR HORÁRIOS: percorre os dias abertos, monta o objeto "novo" no
    // formato explicado acima e confere as regras:
    //  - início antes do fim em cada turno;
    //  - a volta da pausa depois do início da pausa;
    //  - pelo menos um dia aberto (senão ninguém conseguiria agendar).
    // Comparar "09:00" < "18:00" como texto funciona porque têm o mesmo formato.
    // No fim, APP.salvarEmpresa grava tudo na tabela da empresa.
    $('#btnSalvarHor').onclick = async () => {
      const novo = {};
      for (const l of $$('.dia-linha')) {
        if (!$('input[type=checkbox]', l).checked) continue;
        const v = (k) => $(`[data-t=${k}]`, l).value;
        const nome = $('label', l).textContent.trim();
        const t = [[v('a1'), v('b1')]];
        if (!$('.turno2', l).classList.contains('d-none')) t.push([v('a2'), v('b2')]);
        for (const [a, b] of t) if (!a || !b || a >= b) return toast(`${nome}: o horário de início precisa ser antes do fim.`, 'erro');
        if (t[1] && t[1][0] < t[0][1]) return toast(`${nome}: a volta da pausa precisa ser depois do início da pausa.`, 'erro');
        novo[l.dataset.dia] = t;
      }
      if (!Object.keys(novo).length) return toast('Deixe pelo menos um dia aberto.', 'erro');
      const btn = $('#btnSalvarHor'); carregando(btn, true, 'Salvando...');
      await APP.salvarEmpresa({
        horarios: novo, intervalo_agenda: Number($('#hInt').value), antecedencia_min: Number($('#hAnt').value), tolerancia_atraso: Number($('#hTol').value),
        pedir_confirmacao: $('#hConf').checked, dias_abertos_link: Number($('#hDias').value), link_ativo: $('#hLink').checked,
      });
      carregando(btn, false);
    };
  }

  // =================================================================
  //  SINAL E PIX
  // =================================================================
  /*
   * abaSinal(c) — configura o SINAL cobrado no link de agendamento e o Pix.
   * POR QUE existe o sinal: quem paga um pedacinho antes quase sempre
   * aparece, então as faltas diminuem. O dinheiro vai direto para a conta
   * da profissional (o sistema só gera o QR do Pix com a chave dela).
   * Três modos:
   *   desligado   -> não cobra nada antes;
   *   opcional    -> a cliente escolhe se paga o sinal agora;
   *   obrigatorio -> precisa pagar dentro do prazo, senão o horário é liberado.
   * Valor: uma % do preço do serviço (ou o valor fixo do próprio serviço).
   */
  function abaSinal(c) {
    const e = APP.empresa;
    // Cada modo: [código, ícone, título, explicação] — usados para montar os botões.
    const MODOS = [
      ['desligado', 'bi-x-circle', 'Sem sinal', 'A cliente agenda e paga tudo no dia.'],
      ['opcional', 'bi-hand-thumbs-up', 'Sinal opcional', 'A cliente escolhe: pagar o sinal agora pelo Pix ou tudo no dia.'],
      ['obrigatorio', 'bi-shield-check', 'Sinal obrigatório', 'Para garantir o horário, a cliente paga o sinal pelo Pix. Se não pagar no prazo, o horário volta a ficar livre.'],
    ];
    const TIPOS = [['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['telefone', 'Celular'], ['email', 'E-mail'], ['aleatoria', 'Chave aleatória']];
    let modo = e.sinal_modo || 'desligado';
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-shield-check me-1" style="color:var(--rose)"></i> Sinal no link de agendamento</h3></div>
            <p class="muted small">O sinal diminui as faltas: quem paga um pedacinho antes quase sempre aparece. O dinheiro cai direto na <b>sua</b> conta pelo Pix.</p>
            <div class="modos-sinal" id="modosSinal">${MODOS.map(([k, ic, t, d]) => `
              <button type="button" data-m="${k}"><i class="bi ${ic}"></i><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
            <div id="regrasSinal" class="mt-3">
              <div class="row g-3">
                <div class="col-12 col-md-6"><label class="form-label">Valor do sinal</label>
                  <select class="form-select mb-2" id="sgJeito" aria-label="Como calcular o sinal">
                    <option value="perc" ${Number(e.sinal_fixo) > 0 ? '' : 'selected'}>% do serviço</option>
                    <option value="fixo" ${Number(e.sinal_fixo) > 0 ? 'selected' : ''}>Valor fixo (R$)</option></select>
                  <div class="input-group" id="sgPercBox"><input class="form-control" id="sgPerc" type="number" min="1" max="100" value="${e.sinal_percentual ?? 30}" style="border-radius:14px 0 0 14px" aria-label="Porcentagem do sinal"><span class="input-group-text" style="border-radius:0 14px 14px 0">% do serviço</span></div>
                  <div class="input-group" id="sgFixoBox"><span class="input-group-text" style="border-radius:14px 0 0 14px">R$</span><input class="form-control" id="sgFixo" type="number" min="1" step="0.01" inputmode="decimal" value="${Number(e.sinal_fixo) > 0 ? Number(e.sinal_fixo).toFixed(2) : '30.00'}" style="border-radius:0 14px 14px 0" aria-label="Valor fixo do sinal"></div>
                  <div class="muted small mt-1" id="sgJeitoAjuda"></div></div>
                <div class="col-12 col-md-6 so-obrig"><label class="form-label">Prazo para pagar</label>
                  <select class="form-select" id="sgPrazo">${[[15, '15 minutos'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [360, '6 horas'], [720, '12 horas'], [1440, '24 horas']]
                    .map(([v, t]) => `<option value="${v}" ${Number(e.sinal_prazo_min) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
                  <div class="muted small mt-1">Vale para quem agenda pelo link: se não pagar nesse prazo, o horário é liberado. Os horários que você lança na agenda não somem sozinhos.</div></div>
                <div class="col-12"><label class="form-label">Regras que a cliente lê antes de confirmar (opcional)</label>
                  <textarea class="form-control" id="sgRegras" rows="2" maxlength="300" placeholder="Ex.: O sinal é descontado do valor do serviço. Em caso de falta ou cancelamento com menos de 24h, o sinal não é devolvido.">${esc(e.sinal_regras || '')}</textarea></div>
              </div>
            </div>
          </div>
        </div>
        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i> Seu Pix (para receber o sinal)</h3></div>
            <label class="form-label">Tipo de chave</label>
            <select class="form-select mb-3" id="sgTipo">${TIPOS.map(([k, t]) => `<option value="${k}" ${e.pix_tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <label class="form-label">Chave Pix</label>
            <input class="form-control mb-3" id="sgChave" value="${esc(e.pix_chave || '')}" placeholder="sua chave" autocomplete="off">
            <div class="row g-2">
              <div class="col-7"><label class="form-label">Nome do recebedor</label><input class="form-control" id="sgNome" maxlength="25" value="${esc(e.pix_nome || '')}" placeholder="igual ao do banco"></div>
              <div class="col-5"><label class="form-label">Cidade</label><input class="form-control" id="sgCidade" maxlength="15" value="${esc(e.pix_cidade || e.cidade || '')}"></div>
            </div>
            <button type="button" class="btn btn-soft w-100 mt-3" id="sgTeste"><i class="bi bi-qr-code-scan me-1"></i>Gerar QR de teste (R$ 1,00)</button>
            <div id="sgQr" class="text-center"></div>
          </div>
          <button class="btn btn-rose w-100 mt-3 py-3" id="sgSalvar"><i class="bi bi-check2 me-1"></i> Salvar sinal e Pix</button>
        </div>
      </div>`;
    // marcar(): acende o modo escolhido, esconde as regras quando o sinal
    // está desligado e só mostra o "prazo para pagar" no modo obrigatório.
    const marcar = () => {
      $$('#modosSinal button').forEach(b => b.classList.toggle('ativo', b.dataset.m === modo));
      $('#regrasSinal').classList.toggle('d-none', modo === 'desligado');
      $$('.so-obrig').forEach(x => x.classList.toggle('d-none', modo !== 'obrigatorio'));
    };
    marcar();
    $('#modosSinal').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { modo = b.dataset.m; marcar(); } };
    // SINAL FIXO (1.51): o mesmo valor para reservar qualquer horário (ex.: R$ 30),
    // em vez de uma % do serviço. O valor fixo de cada serviço continua valendo.
    const verJeito = () => {
      const fixo = $('#sgJeito').value === 'fixo';
      $('#sgPercBox').classList.toggle('d-none', fixo); $('#sgFixoBox').classList.toggle('d-none', !fixo);
      $('#sgJeitoAjuda').textContent = fixo ? 'O mesmo valor para reservar qualquer horário (nunca mais que o preço do serviço).' : 'Dá para pôr um valor fixo em cada serviço.';
    };
    $('#sgJeito').onchange = verJeito; verJeito();
    const dadosPix = () => ({ tipo: $('#sgTipo').value, chave: $('#sgChave').value.trim(), nome: $('#sgNome').value.trim(), cidade: $('#sgCidade').value.trim() });
    // QR DE TESTE: gera um Pix de R$ 1,00 com os dados digitados.
    // POR QUE: se você pagar e aparecer o SEU nome e cair na SUA conta,
    // tem certeza de que a chave está certa antes de cobrar as clientes.
    // window.PIX.payload monta o "código copia e cola"; qrSvg desenha o QR.
    // "...p" (três pontinhos) copia todas as informações de p para o novo objeto.
    $('#sgTeste').onclick = () => {
      const p = dadosPix();
      if (!p.chave || !p.nome || !p.cidade) return toast('Preencha chave, nome e cidade.', 'erro');
      if (!window.PIX || !window.qrcode) return toast('Não consegui gerar o QR agora. Recarregue a página.', 'erro');
      const cod = window.PIX.payload({ ...p, valor: 1, txid: 'TESTE', descricao: 'Teste DuoTech' });
      $('#sgQr').innerHTML = `<div class="pix-qr">${window.PIX.qrSvg(cod)}</div><div class="muted small">Pague com o app do seu banco: se aparecer o seu nome e cair na sua conta, está certo.</div>`;
    };
    // SALVAR: se o sinal estiver ligado, exige chave, nome e cidade do Pix
    // (sem isso não dá para gerar o QR) e uma porcentagem entre 1% e 100%.
    $('#sgSalvar').onclick = async () => {
      const p = dadosPix();
      if (modo !== 'desligado' && (!p.chave || !p.nome || !p.cidade)) return toast('Para cobrar sinal, preencha sua chave Pix, nome e cidade.', 'erro');
      const perc = Math.round(Number($('#sgPerc').value));
      const fixo = $('#sgJeito').value === 'fixo' ? Math.round(Number(String($('#sgFixo').value).replace(',', '.')) * 100) / 100 : null;
      if (modo !== 'desligado' && fixo === null && !(perc >= 1 && perc <= 100)) return toast('O sinal precisa ser de 1% a 100%.', 'erro');
      if (modo !== 'desligado' && fixo !== null && !(fixo >= 1)) return toast('Informe o valor fixo do sinal (ex.: 30).', 'erro');
      const btn = $('#sgSalvar'); carregando(btn, true, 'Salvando...');
      await APP.salvarEmpresa({
        sinal_modo: modo, sinal_percentual: perc || 30, sinal_fixo: fixo, sinal_prazo_min: Number($('#sgPrazo').value),
        sinal_regras: $('#sgRegras').value.trim() || null,
        pix_tipo: p.tipo, pix_chave: p.chave || null, pix_nome: p.nome || null, pix_cidade: p.cidade || null,
      });
      carregando(btn, false);
    };
  }

  // =================================================================
  //  FOLGAS E BLOQUEIOS
  // =================================================================
  /*
   * abaFolgas(c) — cadastra e lista folgas/bloqueios (tabela "bloqueios").
   * Cada bloqueio tem inicio, fim e motivo. Enquanto existir, o link de
   * agendamento não oferece horários nesse período.
   * A busca usa .gte('fim', agora) = "fim maior ou igual a agora", ou seja,
   * só bloqueios que ainda não acabaram (os antigos não aparecem).
   * toISOString() escreve a data no formato padrão que o banco entende.
   */
  async function abaFolgas(c) {
    const agora = new Date().toISOString();
    const { data, error } = await sb.from('bloqueios').select('*').eq('empresa_id', APP.empresa.id)
      .gte('fim', agora).order('inicio');
    if (error) throw error;
    const hoje = D.hojeISO();

    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-5">
          <form class="card-db" id="fFolga">
            <div class="card-titulo"><h3><i class="bi bi-calendar-plus me-1" style="color:var(--rose)"></i> Nova folga ou bloqueio</h3></div>
            <div class="filtros mb-3" id="fTipo">
              <button type="button" data-t="dia" class="ativo">Dia(s) inteiro(s)</button>
              <button type="button" data-t="periodo">Só um horário</button>
            </div>
            <div class="row g-3">
              <div class="col-6"><label class="form-label" id="lblIni">De</label><input class="form-control" type="date" id="fData1" required min="${hoje}" value="${hoje}"></div>
              <div class="col-6 grupo-dia"><label class="form-label">Até</label><input class="form-control" type="date" id="fData2" min="${hoje}" value="${hoje}"></div>
              <div class="col-3 grupo-per d-none"><label class="form-label">Das</label><input class="form-control px-2" type="time" id="fH1" value="12:00"></div>
              <div class="col-3 grupo-per d-none"><label class="form-label">Às</label><input class="form-control px-2" type="time" id="fH2" value="13:00"></div>
              <div class="col-12"><label class="form-label">Motivo</label>
                <div class="filtros flex-wrap mb-2" id="fMotRap">${['Folga', 'Feriado', 'Férias', 'Curso', 'Compromisso'].map(m => `<button type="button">${m}</button>`).join('')}</div>
                <input class="form-control" id="fMotivo" maxlength="60" placeholder="Ex.: Folga"></div>
            </div>
            <button class="btn btn-rose w-100 mt-3" id="btnFolga"><i class="bi bi-lock me-1"></i> Bloquear na agenda</button>
          </form>
        </div>
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-calendar-x me-1" style="color:var(--rose)"></i> Próximos bloqueios</h3></div>
            <div class="lista">${(data || []).map(b => `
              <div class="item">
                <div class="hora" style="min-width:64px">${new Date(b.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')}</div>
                <div class="corpo"><div class="t">${esc(b.motivo || 'Bloqueado')}</div><div class="s">${textoBloqueio(b)}</div></div>
                <button class="btn btn-ghost btn-icon" data-del="${b.id}" title="Remover"><i class="bi bi-trash"></i></button>
              </div>`).join('') || '<div class="vazio"><i class="bi bi-emoji-smile"></i>Nenhuma folga marcada.</div>'}</div>
          </div>
        </div>
      </div>`;

    // Dois tipos de bloqueio: "dia" (um ou vários dias inteiros) ou
    // "periodo" (só um horário de um dia, ex.: 12:00 às 13:00).
    // Trocar o tipo mostra/esconde os campos certos.
    let tipo = 'dia';
    $('#fTipo').onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return; tipo = b.dataset.t;
      $$('#fTipo button').forEach(x => x.classList.toggle('ativo', x === b));
      $$('.grupo-dia').forEach(x => x.classList.toggle('d-none', tipo !== 'dia'));
      $$('.grupo-per').forEach(x => x.classList.toggle('d-none', tipo !== 'periodo'));
      $('#lblIni').textContent = tipo === 'dia' ? 'De' : 'Dia';
    };
    $('#fData1').onchange = () => { if ($('#fData2').value < $('#fData1').value) $('#fData2').value = $('#fData1').value; $('#fData2').min = $('#fData1').value; };
    $('#fMotRap').onclick = (ev) => { const b = ev.target.closest('button'); if (b) $('#fMotivo').value = b.textContent; };

    $('#fFolga').onsubmit = async (ev) => {
      ev.preventDefault();
      // Dia inteiro: começa à meia-noite do primeiro dia e termina à
      // meia-noite do dia SEGUINTE ao último (por isso o +1).
      // Exemplo: folga de 10 a 11 -> de 10 00:00 até 12 00:00.
      let ini, fim;
      if (tipo === 'dia') {
        ini = new Date($('#fData1').value + 'T00:00');
        fim = new Date(($('#fData2').value || $('#fData1').value) + 'T00:00'); fim.setDate(fim.getDate() + 1);
      } else {
        ini = new Date($('#fData1').value + 'T' + $('#fH1').value);
        fim = new Date($('#fData1').value + 'T' + $('#fH2').value);
      }
      if (!(fim > ini)) return toast('O fim precisa ser depois do início.', 'erro');

      // Procuramos agendamentos "agendado" ou "confirmado" que se cruzam com
      // o bloqueio: começam antes do fim (.lt) e terminam depois do início (.gt).
      // .in('status', [...]) = "status é um destes". O bloqueio não apaga
      // esses atendimentos; só avisa para você remarcar ou falar com a cliente.
      // tem cliente marcada nesse período?
      const { data: conf } = await sb.from('agendamentos').select('inicio, servico_nome, clientes(nome)')
        .eq('empresa_id', APP.empresa.id).in('status', ['agendado', 'confirmado'])
        .lt('inicio', fim.toISOString()).gt('fim', ini.toISOString());
      if (conf && conf.length && !confirm(`Atenção: ${conf.length} atendimento(s) marcado(s) nesse período:\n\n` +
        conf.slice(0, 5).map(a => `• ${D.dataBR(a.inicio)} ${horaBR(a.inicio)} — ${a.clientes?.nome || ''} (${a.servico_nome})`).join('\n') +
        '\n\nEles continuam na agenda (remarque ou avise as clientes). Bloquear mesmo assim?')) return;

      const btn = $('#btnFolga'); carregando(btn, true, 'Salvando...');
      const { error } = await sb.from('bloqueios').insert({
        empresa_id: APP.empresa.id, inicio: ini.toISOString(), fim: fim.toISOString(), motivo: $('#fMotivo').value.trim() || 'Folga',
      });
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      toast('Bloqueado na agenda!', 'ok'); abrirAba();
    };

    // Lixeira de cada bloqueio: confirm() mostra a pergunta "OK/Cancelar"
    // do navegador; se confirmar, apaga a linha da tabela bloqueios.
    $$('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Remover este bloqueio? Os horários voltam a ficar livres.')) return;
      const { error } = await sb.from('bloqueios').delete().eq('id', b.dataset.del);
      if (error) return toast(erroPt(error), 'erro');
      toast('Bloqueio removido.', 'ok'); abrirAba();
    });
  }

  /*
   * textoBloqueio(b) — transforma um bloqueio num texto curto para a lista.
   * Recebe: b = { inicio, fim, motivo }. Devolve: texto.
   * Se começa e termina à meia-noite, é de dia(s) inteiro(s):
   *   1 dia -> "Dia inteiro"; 3 dias -> "3 dias · até 12/10/2026".
   * Senão é um horário: "12:00 às 13:00".
   * 86400000 = quantidade de milissegundos em um dia (24*60*60*1000).
   */
  function textoBloqueio(b) {
    const i = new Date(b.inicio), f = new Date(b.fim);
    const diaInteiro = i.getHours() === 0 && i.getMinutes() === 0 && f.getHours() === 0 && f.getMinutes() === 0;
    if (diaInteiro) {
      const ult = new Date(f); ult.setDate(ult.getDate() - 1);
      const dias = Math.round((f - i) / 86400000);
      return dias <= 1 ? 'Dia inteiro' : `${dias} dias · até ${ult.toLocaleDateString('pt-BR')}`;
    }
    return `${horaBR(b.inicio)} às ${horaBR(b.fim)}${i.toDateString() !== f.toDateString() ? ' (' + dataBR(b.fim) + ')' : ''}`;
  }
})();
