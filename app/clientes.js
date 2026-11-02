/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO (clientes.js)
 * =====================================================================
 *  Desenha a tela "Clientes" do painel (menu Clientes):
 *    - números do topo (total, aniversariantes, novas, sumidas);
 *    - busca, ordenação e filtros (Hora de voltar, Aniversário, Fiéis...);
 *    - cadastro/edição de cliente;
 *    - a FICHA da cliente (modal grande com abas: Histórico, Pontos,
 *      Vales, Pacotes, Anamnese, Dados);
 *    - resgate de pontos, vale-presente e "Parabéns + vale".
 *
 *  TABELAS E FUNÇÕES DO BANCO (Supabase):
 *    - clientes        -> cadastro de cada cliente
 *    - pontos_mov      -> entradas e saídas de pontos do clube fidelidade
 *    - recompensas     -> prêmios que podem ser trocados por pontos
 *    - RPCs (funções que rodam DENTRO do banco, chamadas com sb.rpc):
 *        clientes_resumo, clientes_sumidas, cliente_ficha, usar_vale,
 *        resgatar_pontos, criar_vale, studio_senha_cliente, registrar_envio.
 *      Usamos RPC quando a conta é grande (somar visitas, gastos, pontos...)
 *      porque o banco faz isso muito mais rápido que o navegador.
 *
 *  COMO ELE SE REGISTRA:
 *    - window.PAGINAS_APP.clientes -> o app.js chama pagina(box, app)
 *      quando você abre o menu Clientes.
 *    - window.CLIENTES -> deixa outras telas (ex.: Agenda) abrirem a ficha,
 *      mandar parabéns, dar vale ou editar uma cliente.
 *    Ele também USA objetos de outros arquivos: IMPORTAR (importação),
 *    PACOTES (pacotes.js), FICHA_TEC (fichatec.js) e ANAMNESE.
 *
 *  MAPA DAS SEÇÕES:
 *    1. Registro, variáveis e ajudantes (diasDesde, pn)
 *    2. pagina(): números, filtros e lista
 *    3. desenharVoltar(): clientes na "Hora de voltar"
 *    4. desenhar(): lista filtrada e ordenada
 *    5. Nova / editar cliente (editarCliente, recarregar, garantirModal)
 *    6. Ficha da cliente (abrirFicha e suas abas)
 *    7. Resgatar pontos
 *    8. Vale-presente (formVale, ligarFormVale, criarVale, darVale)
 *    9. Parabéns personalizado
 *   10. window.CLIENTES (o que outros arquivos podem usar)
 * =====================================================================
 */
// =====================================================================
//  Clientes — lista, ficha (histórico, pontos, vales, dados),
//  parabéns personalizado com vale-presente           (Lote 4)
// =====================================================================
// Tudo fica dentro de uma função que roda na hora (IIFE), para as
// variáveis daqui não se misturarem com as de outros arquivos.
(function () {
  // Pegamos as ferramentas da "caixa" window.DB (conexão sb, atalhos $ e $$,
  // formatação de moeda/data/telefone, link de WhatsApp e modelos de mensagem).
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, horaBR, linkWa, foneBonito, MODELOS } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.clientes = { titulo: 'Clientes', fn: pagina };

  // Estado da tela: lista = todas as clientes; filtro/ordem/busca = o que
  // está escolhido; voltar = clientes que passaram do tempo de retorno.
  // STATUS é um objeto "código -> nome bonito" para mostrar na tela.
  let APP, lista = [], filtro = 'todas', ordem = 'nome', busca = '', voltar = [];
  const STATUS = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Atendendo', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' };
  // diasDesde('2026-10-01') -> quantos dias se passaram desde essa data
  // (diferença em milissegundos dividida por 86400000 = 1 dia).
  // pn('Maria Clara Souza') -> 'Maria' (primeiro nome, para mensagens carinhosas).
  const diasDesde = (iso) => iso ? Math.floor((Date.now() - new Date(iso)) / 86400000) : null;
  const pn = (n) => (n || '').split(' ')[0];

  // =================================================================
  /*
   * pagina(box, app) — porta de entrada da tela Clientes.
   * Faz: busca o resumo das clientes, calcula os números do topo, desenha
   * busca/filtros e a lista. Se o endereço tiver "?id=...", já abre a ficha.
   * sb.rpc('clientes_resumo', { eid }) chama uma função do banco que devolve
   * cada cliente JÁ com visitas, gasto, última visita, pontos e vales somados.
   */
  async function pagina(box, app) {
    APP = app;
    const { data, error } = await sb.rpc('clientes_resumo', { eid: APP.empresa.id });
    if (error) throw error;
    lista = data || [];
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    // passaram do tempo de voltar (retorno do serviço) e não marcaram de novo  (1.13)
    voltar = APP.temRecurso('retorno') ? ((await sb.rpc('clientes_sumidas', { p_empresa: APP.empresa.id })).data || []) : [];
    if (q.get('f')) filtro = q.get('f');

    // Números do topo, usando filter(...).length = "quantas passam no teste":
    //  - mes: fazem aniversário neste mês;
    //  - sumidas: já vieram, a última visita foi há mais de 60 dias e não têm
    //    horário marcado (bom público para uma mensagem de "saudade");
    //  - novas: cadastradas neste mês (compara "AAAA-MM" das datas).
    const mes = lista.filter(c => D.aniversarioMes(c.nascimento)).length;
    const sumidas = lista.filter(c => c.visitas > 0 && diasDesde(c.ultima) > 60 && !c.proxima).length;
    const novas = lista.filter(c => (c.criado_em || '').slice(0, 7) === D.hojeISO().slice(0, 7)).length;

    box.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-people"></i></div><div class="valor">${lista.length}</div><div class="rotulo">Clientes</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi gold"><div class="ic"><i class="bi bi-cake2"></i></div><div class="valor">${mes}</div><div class="rotulo">Aniversariantes do mês</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi ok"><div class="ic"><i class="bi bi-person-plus"></i></div><div class="valor">${novas}</div><div class="rotulo">Novas no mês</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi bad"><div class="ic"><i class="bi bi-hourglass-bottom"></i></div><div class="valor">${sumidas}</div><div class="rotulo">Sumidas há +60 dias</div></div></div>
      </div>
      <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
        <div class="input-group flex-grow-1" style="max-width:420px">
          <span class="input-group-text"><i class="bi bi-search"></i></span>
          <input class="form-control" id="cliBusca" placeholder="Buscar por nome ou WhatsApp" value="${esc(busca)}">
        </div>
        <select class="form-select" id="cliOrdem" style="width:auto">
          <option value="nome">A–Z</option><option value="visitas">Mais visitas</option>
          <option value="gasto">Mais gastou</option><option value="ultima">Visita mais recente</option><option value="pontos">Mais pontos</option>
        </select>
        <button class="btn btn-soft ms-auto" id="btnImportar"><i class="bi bi-upload me-1"></i>Importar</button>
        <button class="btn btn-rose" id="btnNovaCli"><i class="bi bi-person-plus me-1"></i>Nova cliente</button>
      </div>
      <div class="filtros mb-3" id="cliFiltros">
        <button data-f="todas">Todas</button>
        <button data-f="voltar"><i class="bi bi-arrow-repeat me-1"></i>Hora de voltar${voltar.filter(v => !chamadaRecente(v)).length ? ` <span class="badge rounded-pill text-bg-danger">${voltar.filter(v => !chamadaRecente(v)).length}</span>` : ''}</button>
        <button data-f="aniversario"><i class="bi bi-cake2 me-1"></i>Aniversário no mês</button>
        <button data-f="fieis"><i class="bi bi-heart me-1"></i>Mais fiéis</button>
        <button data-f="vales"><i class="bi bi-gift me-1"></i>Com vale</button>
        <button data-f="sumidas"><i class="bi bi-hourglass-bottom me-1"></i>Sumidas</button>
      </div>
      <div class="row g-2" id="cliLista"></div>`;

    // Liga os controles: digitar na busca, trocar a ordem ou clicar num filtro
    // redesenha a lista na hora (oninput dispara a cada letra).
    // IMPORTAÇÃO DE CLIENTES: o botão "Importar" abre o IMPORTAR (outro arquivo),
    // que traz clientes de uma planilha (CSV) ou dos contatos do celular.
    // POR QUE existe: quem já tem clientes numa agenda de papel, planilha ou
    // no WhatsApp não precisa cadastrar uma por uma. Depois de importar, a
    // função passada (() => pagina(box, app)) recarrega a tela.
    $('#cliOrdem').value = ordem;
    $('#cliBusca').oninput = (e) => { busca = e.target.value; desenhar(); };
    $('#cliOrdem').onchange = (e) => { ordem = e.target.value; desenhar(); };
    $('#cliFiltros').onclick = (e) => { const b = e.target.closest('button'); if (b) { filtro = b.dataset.f; desenhar(); } };
    $('#btnNovaCli').onclick = () => editarCliente(null);
    $('#btnImportar').onclick = () => IMPORTAR.abrir(APP, () => pagina(box, app));
    desenhar();
    if (q.get('id')) abrirFicha(q.get('id'));
  }

  // chamadaRecente: a cliente já foi chamada no WhatsApp há menos de 15 dias?
  // Serve para não insistir demais com a mesma pessoa.
  const chamadaRecente = (v) => v.avisada_em && diasDesde(v.avisada_em) < 15;

  // ---------- Hora de voltar: lista com WhatsApp pronto ----------
  /*
   * desenharVoltar(box) — lista "Hora de voltar".
   * Mostra quem passou do "volta em X dias" do serviço (configurado em
   * Serviços) e ainda não marcou de novo. Cada cartão tem um botão de
   * WhatsApp com a mensagem pronta.
   * Ao clicar: abre o WhatsApp, anota a data em clientes.retorno_avisado_em
   * (para o cartão ficar marcado como "chamada") e redesenha.
   * Exemplo de mensagem: "Oi, Ana! ... Já faz 25 dias do seu Design..."
   */
  function desenharVoltar(box) {
    if (!APP.temRecurso('retorno')) { box.innerHTML = `<div class="col-12">${APP.travado('retorno')}</div>`; return; }
    if (!voltar.length) {
      box.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-emoji-smile"></i>Ninguém atrasada! 🎉
        <div class="small mt-2">Aqui aparece quem passou do tempo de voltar. Ajuste o "volta em X dias" de cada serviço em Serviços.</div></div></div>`;
      return;
    }
    box.innerHTML = `<div class="col-12"><p class="muted small mb-2">Clientes que passaram do tempo de voltar e não marcaram de novo. Um toque no WhatsApp e a mensagem já vai pronta 💖</p></div>` +
      voltar.map((v, i) => {
        const rec = chamadaRecente(v);
        return `<div class="col-md-6 col-xxl-4"><div class="cli-card voltar-card ${rec ? 'chamada' : ''}">
          <div class="cli-av" role="button" data-cli="${v.cliente_id}">${esc((v.nome || '?')[0].toUpperCase())}</div>
          <div class="cli-info" role="button" data-cli="${v.cliente_id}"><div class="t">${esc(v.nome)}</div>
            <div class="s"><span>${esc(v.servico)} · há ${diasDesde(v.ultima)} dias</span>
              ${rec ? `<span style="color:var(--ok)"><i class="bi bi-check2"></i> chamada há ${diasDesde(v.avisada_em)}d</span>` : `<span style="color:#B7791F">${v.atraso} dia(s) de atraso</span>`}</div></div>
          ${v.whatsapp ? `<button class="btn btn-wa btn-icon" title="Chamar no WhatsApp" data-voltar="${i}"><i class="bi bi-whatsapp"></i></button>` : ''}
        </div></div>`;
      }).join('');
    $$('[data-cli]', box).forEach(b => b.onclick = () => abrirFicha(b.dataset.cli));
    $$('[data-voltar]', box).forEach(b => b.onclick = async () => {
      const v = voltar[b.dataset.voltar];
      const txt = `Oi, ${pn(v.nome)}! Tudo bem? 💖 Já faz ${diasDesde(v.ultima)} dias do seu ${v.servico}, tá na hora de renovar! ` +
        `Quer que eu separe um horário pra você? Se preferir, escolhe direto pelo link: ${location.origin}/${APP.empresa.slug}`;
      window.open(linkWa(v.whatsapp, txt), '_blank');
      v.avisada_em = new Date().toISOString();
      await sb.from('clientes').update({ retorno_avisado_em: v.avisada_em }).eq('id', v.cliente_id);
      desenharVoltar(box);
    });
  }

  /*
   * desenhar() — aplica busca + filtro + ordem e desenha os cartões.
   * Busca: pelo nome (sem diferença de maiúsculas) ou pelo WhatsApp
   * (a partir de 3 números digitados).
   * sort((a, b) => ...) ORDENA a lista: a função compara duas clientes e
   * diz quem vem antes. localeCompare compara textos em ordem alfabética.
   * Escolhemos a função de comparação pelo nome da ordem (nome, visitas...).
   * slice() faz uma cópia antes de ordenar, para não bagunçar a lista original.
   * Por desempenho, mostra no máximo 300 cartões (slice(0, 300)).
   */
  function desenhar() {
    $$('#cliFiltros button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtro));
    if (filtro === 'voltar') return desenharVoltar($('#cliLista'));
    const t = busca.trim().toLowerCase(), num = D.soNumeros(busca);
    let l = lista.filter(c => !t || (c.nome || '').toLowerCase().includes(t) || (num.length >= 3 && (c.whatsapp || '').includes(num)));
    if (filtro === 'aniversario') l = l.filter(c => D.aniversarioMes(c.nascimento)).sort((a, b) => a.nascimento.slice(8) - b.nascimento.slice(8));
    if (filtro === 'fieis') l = l.filter(c => c.visitas >= 3);
    if (filtro === 'vales') l = l.filter(c => c.vales > 0);
    if (filtro === 'sumidas') l = l.filter(c => c.visitas > 0 && diasDesde(c.ultima) > 60 && !c.proxima);
    if (filtro !== 'aniversario') {
      const f = { nome: (a, b) => a.nome.localeCompare(b.nome), visitas: (a, b) => b.visitas - a.visitas, gasto: (a, b) => b.gasto - a.gasto,
        ultima: (a, b) => (b.ultima || '').localeCompare(a.ultima || ''), pontos: (a, b) => b.pontos - a.pontos }[ordem];
      l = l.slice().sort(f);
    }
    const box = $('#cliLista');
    if (!l.length) { box.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-people"></i>${lista.length ? 'Nenhuma cliente neste filtro.' : `Nenhuma cliente ainda. Elas aparecem aqui quando agendam pelo link ou pelo balcão.
      <div class="mt-3"><button class="btn btn-rose" onclick="document.getElementById('btnImportar').click()"><i class="bi bi-upload me-1"></i>Importar minhas clientes</button></div>`}</div></div>`; return; }
    box.innerHTML = l.slice(0, 300).map(c => {
      const hoje = D.aniversarioHoje(c.nascimento);
      const dias = diasDesde(c.ultima);
      return `<div class="col-md-6 col-xxl-4"><button class="cli-card" data-cli="${c.id}">
        <div class="cli-av">${esc((c.nome || '?')[0].toUpperCase())}${hoje ? '<span class="bolo">🎂</span>' : D.aniversarioMes(c.nascimento) ? '<span class="bolo">🎈</span>' : ''}</div>
        <div class="cli-info"><div class="t">${esc(c.nome)}</div>
          <div class="s">${c.whatsapp ? `<span>${foneBonito(c.whatsapp)}</span>` : ''}
            ${c.ultima ? `<span>última: ${dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`}</span>` : '<span>sem visitas ainda</span>'}
            ${c.pontos > 0 ? `<span class="chip-pts"><i class="bi bi-star-fill"></i>${c.pontos}</span>` : ''}
            ${c.vales > 0 ? `<span class="chip-pts" style="background:var(--rose-soft);color:var(--rose)"><i class="bi bi-gift"></i>${c.vales}</span>` : ''}</div></div>
        <div class="cli-num"><b>${c.visitas}</b><small>visita${c.visitas === 1 ? '' : 's'}</small></div>
      </button></div>`;
    }).join('');
    $$('[data-cli]', box).forEach(b => b.onclick = () => abrirFicha(b.dataset.cli));
  }

  // =================================================================
  //  NOVA / EDITAR CLIENTE
  // =================================================================
  /*
   * editarCliente(c, depois) — modal para criar ou editar uma cliente.
   * Recebe: c = a cliente (ou null para nova) e "depois" = uma função
   * opcional para rodar quando salvar (ex.: a Agenda usa isso para já
   * selecionar a cliente recém-criada).
   * Ao salvar:
   *  - D.foneLimpo guarda o WhatsApp só com números;
   *  - .select().single() pede ao banco para DEVOLVER a linha salva;
   *  - cliente nova ganha empresa_id e origem 'balcao' (cadastrada por você,
   *    e não pelo link). "...dados" copia todos os campos do objeto dados.
   *  - se o banco reclamar de "clientes_empresa_id_whatsapp", é porque já
   *    existe cliente com esse WhatsApp no studio (regra que evita duplicadas).
   *    O /texto/.test(...) procura esse pedaço de texto na mensagem de erro.
   */
  function editarCliente(c, depois) {
    APP = APP || window.APP;
    garantirModal('mCliEd', `
      <form class="modal-content" id="fCliEd">
        <div class="modal-header"><h5 class="modal-title" id="ceTitulo"></h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-12 d-none" id="cePuxarBox"><button type="button" class="btn btn-soft w-100" id="cePuxar"><i class="bi bi-person-rolodex me-1"></i>Puxar dos contatos do celular</button></div>
          <div class="col-12"><label class="form-label">Nome *</label><input class="form-control" id="ceNome" required maxlength="80"></div>
          <div class="col-6"><label class="form-label">WhatsApp</label><input class="form-control" id="ceWa" inputmode="tel" placeholder="(44) 99999-9999"></div>
          <div class="col-6"><label class="form-label">Aniversário 🎂</label><input class="form-control" id="ceNasc" type="date"></div>
          <div class="col-12"><label class="form-label">E-mail</label><input class="form-control" id="ceEmail" type="email"></div>
          <div class="col-12"><label class="form-label">Alergias / cuidados</label><input class="form-control" id="ceAlerg" maxlength="200" placeholder="Ex.: alergia a henna, pele sensível"></div>
          <div class="col-12"><label class="form-label">Observações (preferências, gostos, conversa)</label><textarea class="form-control" id="ceObs" rows="3" maxlength="1000" placeholder="Ex.: gosta de café sem açúcar, formato de unha amendoado"></textarea></div>
        </div></div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="ceSalvar">Salvar</button></div>
      </form>`);
    $('#ceTitulo').textContent = c ? 'Editar cliente' : 'Nova cliente';
    // cliente nova: botão que abre a agenda do celular e preenche nome e WhatsApp
    $('#cePuxarBox').classList.toggle('d-none', !!c || !D.contatosSuportado());
    $('#cePuxar').onclick = async () => {
      try {
        const [k] = await D.escolherContatos(false);
        if (!k) return;
        if (k.nome) $('#ceNome').value = k.nome;
        if (k.whatsapp) $('#ceWa').value = foneBonito(k.whatsapp);
      } catch (e) { toast('Não consegui abrir os contatos do celular.', 'erro'); }
    };
    $('#ceNome').value = c?.nome || ''; $('#ceWa').value = foneBonito(c?.whatsapp || ''); $('#ceNasc').value = c?.nascimento || '';
    $('#ceEmail').value = c?.email || ''; $('#ceAlerg').value = c?.alergias || ''; $('#ceObs').value = c?.observacoes || '';
    const m = bootstrap.Modal.getOrCreateInstance('#mCliEd');
    $('#fCliEd').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#ceSalvar'); carregando(btn, true, 'Salvando...');
      const dados = { nome: $('#ceNome').value.trim(), whatsapp: D.foneLimpo($('#ceWa').value) || null, nascimento: $('#ceNasc').value || null,
        email: $('#ceEmail').value.trim() || null, alergias: $('#ceAlerg').value.trim() || null, observacoes: $('#ceObs').value.trim() || null };
      const r = c ? await sb.from('clientes').update(dados).eq('id', c.id).select().single()
                  : await sb.from('clientes').insert({ ...dados, empresa_id: APP.empresa.id, origem: 'balcao' }).select().single();
      carregando(btn, false);
      if (r.error) return toast(/clientes_empresa_id_whatsapp/.test(r.error.message) ? 'Já existe uma cliente com esse WhatsApp.' : erroPt(r.error), 'erro');
      toast('Cliente salva!', 'ok'); m.hide();
      if (depois) depois(r.data); else recarregar(r.data.id);
    };
    m.show();
  }

  // recarregar(abrirId): busca a lista de novo, redesenha (se a tela de
  // Clientes estiver aberta) e, se pedir, reabre a ficha daquela cliente.
  async function recarregar(abrirId) {
    const { data } = await sb.rpc('clientes_resumo', { eid: APP.empresa.id });
    lista = data || [];
    if ($('#cliLista')) desenhar();
    if (abrirId) abrirFicha(abrirId);
  }

  // garantirModal(id, html, tamanho): cria a "moldura" de um modal do
  // Bootstrap se ainda não existir e coloca o conteúdo html dentro dela.
  // tamanho = '' é um valor PADRÃO (usado quando ninguém informa). Ex.: 'modal-lg'.
  function garantirModal(id, html, tamanho = '') {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable ${tamanho}"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
  }

  // =================================================================
  //  FICHA DA CLIENTE
  // =================================================================
  // fichaAba lembra a última aba aberta da ficha, para reabrir no mesmo lugar.
  let fichaAba = 'historico';
  /*
   * abrirFicha(id) — abre a FICHA completa da cliente.
   * Recebe: id da cliente.
   * Busca no banco (RPC cliente_ficha) tudo de uma vez: dados, histórico,
   * pontos, extrato, vales, faltas, serviço preferido...
   * Promise.all espera DUAS buscas ao mesmo tempo (pacotes e anamneses),
   * o que é mais rápido que uma depois da outra. O .catch(() => []) faz
   * com que, se uma falhar, a ficha abra mesmo assim com a lista vazia.
   * ticket médio = quanto ela gastou dividido pelo número de visitas.
   */
  async function abrirFicha(id) {
    APP = APP || window.APP;
    const { data: f, error } = await sb.rpc('cliente_ficha', { p_cliente: id });
    if (error) return toast(erroPt(error), 'erro');
    const c = f.cliente;
    const [pacotes, fichas] = await Promise.all([
      window.PACOTES ? PACOTES.daCliente(id).catch(() => []) : [],
      window.ANAMNESE ? ANAMNESE.daCliente(id).catch(() => []) : []]);
    const idade = D.idade(c.nascimento);
    const ticket = f.visitas ? f.gasto / f.visitas : 0;
    garantirModal('mFicha', `
      <div class="modal-content">
        <div class="modal-header align-items-start">
          <div class="ficha-topo">
            <div class="cli-av">${esc((c.nome || '?')[0].toUpperCase())}${D.aniversarioHoje(c.nascimento) ? '<span class="bolo">🎂</span>' : ''}</div>
            <div><h5 class="modal-title mb-0">${esc(c.nome)}</h5>
              <div class="muted small">${c.whatsapp ? foneBonito(c.whatsapp) : 'sem WhatsApp'}${c.nascimento ? ` · 🎂 ${D.dataBR(c.nascimento).slice(0, 5)}${idade != null ? ` (${idade} anos)` : ''}` : ''}</div>
              <div class="d-flex flex-wrap gap-1 mt-1">
                ${f.tem_conta ? '<span class="selo confirmado"><i class="bi bi-link-45deg"></i>Conta no link</span>' : ''}
                ${f.pontos > 0 ? `<span class="chip-pts"><i class="bi bi-star-fill"></i>${f.pontos} pontos</span>` : ''}
              </div></div>
          </div>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body pt-1">
          <div class="d-flex flex-wrap gap-2">
            ${c.whatsapp ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(c.whatsapp, `Oi, ${pn(c.nome)}! `)}"><i class="bi bi-whatsapp me-1"></i>WhatsApp</a>` : ''}
            <button class="btn btn-rose btn-sm" id="fAgendar"><i class="bi bi-calendar-plus me-1"></i>Agendar</button>
            ${c.nascimento && APP.temRecurso('vales') ? '<button class="btn btn-gold btn-sm" id="fParabens"><i class="bi bi-balloon-heart me-1"></i>Parabéns + vale</button>' : ''}
            ${APP.temRecurso('vales') ? '<button class="btn btn-soft btn-sm" id="fVale"><i class="bi bi-gift me-1"></i>Dar vale-presente</button>' : ''}
          </div>
          <div class="mini-kpis">
            <div><b>${f.visitas}</b><small>visitas</small></div>
            <div><b>${moeda(f.gasto)}</b><small>gastou</small></div>
            <div><b>${moeda(ticket)}</b><small>ticket médio</small></div>
            <div><b>${f.faltas}</b><small>faltas</small></div>
          </div>
          ${f.preferido ? `<div class="muted small mb-2"><i class="bi bi-heart-fill me-1" style="color:var(--rose)"></i>Serviço preferido: <b>${esc(f.preferido)}</b></div>` : ''}
          ${c.alergias ? `<div class="aviso-linha aviso"><i class="bi bi-exclamation-triangle me-1"></i>${esc(c.alergias)}</div>` : ''}
          ${c.observacoes ? `<div class="aviso-linha" style="background:var(--nude)"><i class="bi bi-chat-heart me-1"></i>${esc(c.observacoes)}</div>` : ''}
          <div class="abas mt-2" id="fAbas">
            <button data-a="historico">Histórico</button><button data-a="pontos">Pontos</button>
            <button data-a="vales">Vales (${f.vales.filter(v => v.status === 'ativo').length})</button>
            <button data-a="pacotes">Pacotes${pacotes.filter(PACOTES.emUso).length ? ` (${pacotes.filter(PACOTES.emUso).length})` : ''}</button>
            <button data-a="anamnese">Anamnese${fichas.length || !APP.temRecurso('anamnese') ? '' : ' <i class="bi bi-exclamation-circle" style="color:#B7791F"></i>'}</button><button data-a="dados">Dados</button>
          </div>
          <div id="fConteudo"></div>
        </div>
      </div>`, 'modal-lg');

    // "abas" é um objeto em que cada chave é o nome de uma aba e o valor é
    // uma FUNÇÃO que devolve o HTML daquela aba. Assim só montamos a aba
    // quando ela é aberta. Abas de recursos fora do plano mostram "travado".
    // Histórico: cada atendimento com data, serviço, valor, aviso de "não pago"
    // e o resumo/botão da ficha técnica (fichatec.js) nos concluídos.
    const abas = {
      historico: () => `<div class="d-flex justify-content-between align-items-center mb-2 gap-2"><span class="muted small">Errou algo? Toque em <i class="bi bi-pencil"></i> para corrigir.</span>${window.CORRIGIR ? '<button class="btn btn-soft btn-sm" id="fRegistrar"><i class="bi bi-plus-lg me-1"></i>Registrar atendimento</button>' : ''}</div>` + (f.historico.length ? `<div class="lista">${f.historico.map(a => `
          <div class="item"><div class="hora" style="min-width:64px;font-size:.78rem">${new Date(a.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}</div>
            <div class="corpo"><div class="t">${esc(a.servico)}</div><div class="s">${horaBR(a.inicio)} · ${moeda(a.valor)}${a.status === 'concluido' && !a.pago ? ' · <b class="text-danger">não pago</b>' : ''}</div>
              ${window.FICHA_TEC && FICHA_TEC.disponivel(APP) ? FICHA_TEC.resumoHtml(a) : ''}
              ${window.FICHA_TEC && FICHA_TEC.disponivel(APP) && a.status === 'concluido' ? `<button class="btn btn-link btn-sm p-0 text-decoration-none" data-ficha-tec="${a.id}"><i class="bi bi-clipboard2-pulse me-1"></i>${FICHA_TEC.vazia(FICHA_TEC.daAg(a)) ? 'Anotar ficha técnica' : 'Editar ficha técnica'}</button>` : ''}</div>
            <div class="d-flex flex-column align-items-end gap-1"><span class="selo ${a.status}">${STATUS[a.status]}</span>${a.pacote_id ? '<span class="small muted"><i class="bi bi-box2-heart me-1"></i>pacote</span>' : ''}${window.CORRIGIR ? `<button class="btn btn-ghost btn-sm py-0 px-2" data-corrigir="${a.id}" title="Editar atendimento" aria-label="Editar atendimento"><i class="bi bi-pencil"></i></button>` : ''}</div></div>`).join('')}</div>`
        : '<div class="vazio"><i class="bi bi-calendar-heart"></i>Nenhum atendimento ainda.</div>'),
      // Pontos: saldo, botões Resgatar/Ajustar e o extrato (+ entrada, - saída).
      pontos: () => !APP.temRecurso('fidelidade') ? APP.travado('fidelidade', true) : `
        <div class="d-flex align-items-center gap-3 mb-3">
          <div class="flex-grow-1"><div class="muted small">Saldo</div><div class="h3 mb-0" style="color:var(--plum)"><i class="bi bi-star-fill me-1" style="color:var(--gold)"></i>${f.pontos} pontos</div></div>
          <button class="btn btn-rose btn-sm" id="fResgatar" ${f.pontos > 0 ? '' : 'disabled'}><i class="bi bi-gift me-1"></i>Resgatar</button>
          <button class="btn btn-ghost btn-sm" id="fAjustar">Ajustar</button>
        </div>
        ${APP.empresa.pontos_ativo === false ? '<div class="aviso-linha aviso">O clube fidelidade está desligado. Ligue em Clube fidelidade → Regras.</div>' : ''}
        <div class="lista">${f.extrato.map(p => `<div class="item"><div class="corpo"><div class="t">${esc(p.descricao || p.tipo)}</div><div class="s">${D.dataBR(p.em)}</div></div>
          <b style="color:${p.pontos > 0 ? 'var(--ok)' : 'var(--bad)'}">${p.pontos > 0 ? '+' : ''}${p.pontos}</b></div>`).join('') || '<div class="vazio py-2">Sem movimentações.</div>'}</div>`,
      // Vales: um cartão por vale. Vale "ativo" com validade no passado é
      // mostrado como Vencido. Os ativos têm botão Usar e enviar no WhatsApp.
      vales: () => !APP.temRecurso('vales') ? APP.travado('vales', true) : `<div class="d-flex flex-column gap-2">${f.vales.map(v => {
          const vencido = v.status === 'ativo' && v.validade && v.validade < D.hojeISO();
          return `<div class="vale-card ${v.status !== 'ativo' || vencido ? 'usado' : ''}">
            <i class="bi bi-gift fs-3" style="color:var(--gold)"></i>
            <div class="flex-grow-1"><div class="fw-600" style="color:var(--plum)">${esc(v.titulo)}</div>
              <div class="small muted">Código <span class="cod">${esc(v.codigo)}</span>${v.validade ? ` · até ${D.dataBR(v.validade)}` : ''} · ${{ aniversario: 'aniversário', resgate: 'resgate de pontos', presente: 'presente', outro: 'outro' }[v.motivo]}</div>
              <div class="small">${v.status === 'usado' ? `<b>Usado</b> em ${D.dataBR(v.usado_em)}` : vencido ? '<b class="text-danger">Vencido</b>' : v.status === 'cancelado' ? 'Cancelado' : ''}</div></div>
            ${v.status === 'ativo' && !vencido ? `<div class="d-flex flex-column gap-1">
              <button class="btn btn-rose btn-sm" data-usar="${v.id}">Usar</button>
              ${c.whatsapp ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${linkWa(c.whatsapp, `Oi, ${pn(c.nome)}! 💖` + D.textoVale(v))}"><i class="bi bi-whatsapp"></i></a>` : ''}</div>` : ''}
          </div>`; }).join('') || '<div class="vazio py-2"><i class="bi bi-gift"></i>Nenhum vale ainda.</div>'}</div>`,
      // Pacotes e Anamnese: o desenho vem dos arquivos PACOTES e ANAMNESE.
      pacotes: () => !APP.temRecurso('pacotes') ? APP.travado('pacotes', true) : `
        <div class="d-flex justify-content-end mb-2"><button class="btn btn-rose btn-sm" id="fVenderPacote"><i class="bi bi-plus-lg me-1"></i>Vender pacote</button></div>
        ${PACOTES.cartoes(pacotes)}`,
      anamnese: () => !APP.temRecurso('anamnese') ? APP.travado('anamnese', true) : `
        <div class="d-flex justify-content-end mb-2"><button class="btn btn-rose btn-sm" id="fNovaAnam"><i class="bi bi-pen me-1"></i>Nova ficha</button></div>
        ${ANAMNESE.lista(fichas)}`,
      dados: () => `
        <div class="lista">
          <div class="item"><div class="corpo"><div class="s">E-mail</div><div class="t">${esc(c.email || '—')}</div></div></div>
          <div class="item"><div class="corpo"><div class="s">Cliente desde</div><div class="t">${D.dataBR(c.criado_em)} · ${c.origem === 'link' ? 'pelo link' : 'no balcão'}</div></div></div>
        </div>
        <div class="d-flex flex-wrap gap-2 mt-3">
          <button class="btn btn-soft" id="fEditar"><i class="bi bi-pencil me-1"></i>Editar dados</button>
          <button class="btn btn-ghost" id="fSenha"><i class="bi bi-key me-1"></i>Senha do link</button>
          <button class="btn btn-link text-danger text-decoration-none ms-auto" id="fExcluir"><i class="bi bi-trash me-1"></i>Excluir</button>
        </div>`,
    };

    // mostrar(a): marca a aba, desenha o conteúdo dela (abas[a]()) e liga os
    // botões que acabaram de aparecer (ligarAba).
    const mostrar = (a) => {
      fichaAba = a;
      $$('#fAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === a));
      $('#fConteudo').innerHTML = abas[a]();
      ligarAba();
    };
    $('#fAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.a); };

    /*
     * ligarAba() — liga os cliques dos botões da aba aberta.
     * O padrão "const x = $('#botao'); if (x) x.onclick = ..." quer dizer:
     * só ligue o botão SE ele existir na aba atual.
     * Depois de cada ação, abrirFicha(c.id) recarrega a ficha atualizada.
     */
    function ligarAba() {
      const r = $('#fResgatar'); if (r) r.onclick = () => resgatar(c, f.pontos);
      const vp = $('#fVenderPacote'); if (vp) vp.onclick = () => PACOTES.vender(APP, c, () => abrirFicha(c.id));
      if (fichaAba === 'pacotes') PACOTES.ligarCartoes($('#fConteudo'), () => abrirFicha(c.id), APP);
      $$('[data-ficha-tec]', $('#fConteudo')).forEach(b => b.onclick = () => {
        const a = f.historico.find(x => x.id === b.dataset.fichaTec);
        bootstrap.Modal.getInstance('#mFicha')?.hide();
        FICHA_TEC.editar(APP, { ...a, servico_nome: a.servico, cliente_id: c.id }, c, () => abrirFicha(c.id));
      });
      // 1.54: corrigir um atendimento do histórico ou registrar um que faltou
      $$('[data-corrigir]', $('#fConteudo')).forEach(b => b.onclick = () => {
        const a = f.historico.find(x => x.id === b.dataset.corrigir);
        CORRIGIR.atendimento(APP, a, c, () => abrirFicha(c.id));
      });
      const rg = $('#fRegistrar'); if (rg) rg.onclick = () => CORRIGIR.atendimento(APP, null, c, () => abrirFicha(c.id));
      const na = $('#fNovaAnam'); if (na) na.onclick = () => ANAMNESE.nova(APP, c, () => abrirFicha(c.id));
      if (fichaAba === 'anamnese') ANAMNESE.ligarLista($('#fConteudo'), APP, c);
      // Ajustar pontos: prompt() abre uma caixinha do navegador para digitar.
      // parseInt transforma o texto em número inteiro (ex.: "-50" -> -50).
      // Grava uma linha em pontos_mov do tipo 'ajuste' (o saldo é a soma delas).
      const aj = $('#fAjustar'); if (aj) aj.onclick = async () => {
        const v = prompt('Quantos pontos somar? (use negativo para tirar, ex.: -50)'); if (!v) return;
        const n = parseInt(v, 10); if (!n) return toast('Digite um número.', 'erro');
        const motivo = prompt('Motivo (opcional):', n > 0 ? 'Bônus' : 'Correção') || 'Ajuste';
        const { error: e2 } = await sb.from('pontos_mov').insert({ empresa_id: APP.empresa.id, cliente_id: c.id, pontos: n, tipo: 'ajuste', descricao: motivo });
        if (e2) return toast(erroPt(e2), 'erro');
        toast('Pontos ajustados.', 'ok'); abrirFicha(c.id);
      };
      $$('[data-usar]').forEach(b => b.onclick = async () => {
        if (!confirm('Marcar este vale como usado?')) return;
        const { error: e2 } = await sb.rpc('usar_vale', { p_vale: b.dataset.usar, p_agendamento: null });
        if (e2) return toast(erroPt(e2), 'erro');
        toast('Vale usado! 💖', 'ok'); abrirFicha(c.id);
      });
      const ed = $('#fEditar'); if (ed) ed.onclick = () => { bootstrap.Modal.getInstance('#mFicha').hide(); editarCliente(c); };
      // Senha do link: o banco gera uma senha nova (RPC) e já abrimos o
      // WhatsApp com a mensagem pronta para a cliente. Sem WhatsApp, mostra na tela.
      const sn = $('#fSenha'); if (sn) sn.onclick = async () => {
        if (!confirm(`Gerar uma senha nova para ${c.nome} entrar no link de agendamento?`)) return;
        const { data: senha, error: e2 } = await sb.rpc('studio_senha_cliente', { p_cliente: c.id });
        if (e2) return toast(erroPt(e2), 'erro');
        const msg = `Oi, ${pn(c.nome)}! Sua senha nova para agendar no ${APP.empresa.nome} é: *${senha}*\n\nEntre em ${APP.linkAgendamento()} com seu WhatsApp e essa senha. 💖`;
        if (c.whatsapp) window.open(linkWa(c.whatsapp, msg), '_blank'); else alert('Senha nova: ' + senha);
      };
      const ex = $('#fExcluir'); if (ex) ex.onclick = async () => {
        if (!confirm(`Excluir ${c.nome}? O histórico de atendimentos continua na agenda, sem o nome dela. Pontos e vales são apagados.`)) return;
        const { error: e2 } = await sb.from('clientes').delete().eq('id', c.id);
        if (e2) return toast(erroPt(e2), 'erro');
        bootstrap.Modal.getInstance('#mFicha').hide(); toast('Cliente excluída.', 'ok'); recarregar();
      };
    }

    // Botão Agendar: guarda a cliente no sessionStorage (uma "memória" do
    // navegador que dura enquanto a aba estiver aberta) e vai para a Agenda
    // já com o formulário de novo agendamento. JSON.stringify transforma o
    // objeto em texto, que é o que o sessionStorage aceita.
    $('#fAgendar').onclick = () => {
      try { sessionStorage.setItem('duo_agendar_cliente', JSON.stringify({ id: c.id, nome: c.nome, whatsapp: c.whatsapp })); } catch (e) {}
      bootstrap.Modal.getInstance('#mFicha').hide();
      location.hash = '#agenda?novo=1';
    };
    const pb = $('#fParabens'); if (pb) pb.onclick = () => parabens(c, () => abrirFicha(c.id));
    const fv = $('#fVale'); if (fv) fv.onclick = () => darVale(c, () => abrirFicha(c.id));
    mostrar(fichaAba);
    bootstrap.Modal.getOrCreateInstance('#mFicha').show();
  }

  // ---------------------------------------------------------------
  /*
   * resgatar(c, saldo) — troca pontos por um prêmio.
   * Busca os prêmios ativos (tabela recompensas, .eq('ativo', true)),
   * mostra a lista (prêmios mais caros que o saldo ficam desativados) e,
   * ao escolher, chama a RPC resgatar_pontos, que tira os pontos e cria
   * um VALE com código. POR QUE vale: assim o prêmio fica registrado e ela
   * usa no próximo atendimento, sem depender de memória.
   */
  async function resgatar(c, saldo) {
    const { data: rec } = await sb.from('recompensas').select('*').eq('empresa_id', APP.empresa.id).eq('ativo', true).order('pontos');
    if (!rec || !rec.length) return toast('Cadastre os prêmios em Clube fidelidade → Prêmios.', 'info');
    garantirModal('mResg', `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">Resgatar pontos · ${esc(pn(c.nome))} tem ${saldo}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="lista">${rec.map(r => `
          <button class="item border-0 text-start w-100" data-r="${r.id}" ${r.pontos > saldo ? 'disabled style="opacity:.45"' : ''}>
            <i class="bi bi-gift fs-4" style="color:var(--gold)"></i>
            <div class="corpo"><div class="t">${esc(r.nome)}</div><div class="s">${esc(r.descricao || '')}</div></div>
            <span class="chip-pts"><i class="bi bi-star-fill"></i>${r.pontos}</span></button>`).join('')}</div>
          <p class="muted small mt-2 mb-0">O prêmio vira um vale com código, para ela usar no próximo atendimento.</p></div>
      </div>`);
    const m = bootstrap.Modal.getOrCreateInstance('#mResg');
    $$('#mResg [data-r]').forEach(b => b.onclick = async () => {
      const r = rec.find(x => x.id === b.dataset.r);
      if (!confirm(`Trocar ${r.pontos} pontos por "${r.nome}"?`)) return;
      const { data: v, error } = await sb.rpc('resgatar_pontos', { p_cliente: c.id, p_recompensa: r.id });
      if (error) return toast(erroPt(error), 'erro');
      m.hide(); toast('Resgatado! Vale criado 🎁', 'ok');
      if (c.whatsapp && confirm('Avisar a cliente no WhatsApp?'))
        window.open(linkWa(c.whatsapp, `Oi, ${pn(c.nome)}! Você trocou seus pontos por um prêmio ✨` + D.textoVale(v)), '_blank');
      abrirFicha(c.id);
    });
    m.show();
  }

  // ---------------------------------------------------------------
  //  VALE-PRESENTE (formulário usado no "Dar vale" e no "Parabéns")
  // ---------------------------------------------------------------
  // Tipos de vale: [código, nome, ícone]. Só "percentual" e "valor" pedem número.
  const TIPOS_VALE = [['percentual', 'Desconto %', 'bi-percent'], ['valor', 'Desconto R$', 'bi-cash'], ['servico', 'Serviço grátis', 'bi-magic'], ['mimo', 'Mimo', 'bi-heart']];
  // formVale(padrao) — devolve o HTML do formulário de vale (tipo, o que ela
  // ganha, valor e validade). "padrao" traz valores já preenchidos; por
  // exemplo, o vale de aniversário configurado pelo studio.
  // "??" usa o valor da direita só se o da esquerda for null/undefined
  // (diferente de "||", aceita 0 como valor válido).
  function formVale(padrao = {}) {
    return `
      <div class="formas mb-3" id="vTipos" style="grid-template-columns:repeat(4,1fr)">${TIPOS_VALE.map(([k, n, ic]) =>
        `<button type="button" data-t="${k}" class="${(padrao.tipo || 'percentual') === k ? 'ativo' : ''}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div>
      <div class="row g-2">
        <div class="col-8"><label class="form-label">O que ela ganha</label><input class="form-control" id="vTitulo" maxlength="120" value="${esc(padrao.titulo || '10% de desconto no próximo atendimento')}"></div>
        <div class="col-4" id="vValorBox"><label class="form-label" id="vValorLbl">%</label><input class="form-control" id="vValor" type="number" min="0" step="0.01" value="${padrao.valor ?? 10}"></div>
        <div class="col-6"><label class="form-label">Vale por</label><select class="form-select" id="vValid">${[15, 30, 60, 90].map(d => `<option value="${d}" ${(padrao.validade || 30) === d ? 'selected' : ''}>${d} dias</option>`).join('')}<option value="0">Sem validade</option></select></div>
      </div>`;
  }
  /*
   * ligarFormVale() — dá vida ao formulário de vale que já está na tela.
   * Ao trocar o tipo, sugere um título (ex.: "10% de desconto no próximo
   * atendimento") e mostra/esconde o campo de valor.
   * DEVOLVE uma função "ler" que, quando chamada, retorna os dados do vale:
   *   { tipo, titulo, valor, validade }
   * (uma função que devolve outra função — quem chamou lê na hora de salvar).
   */
  function ligarFormVale() {
    let tipo = $('#vTipos .ativo').dataset.t;
    const ajustar = () => {
      $('#vValorBox').classList.toggle('d-none', !['percentual', 'valor'].includes(tipo));
      $('#vValorLbl').textContent = tipo === 'percentual' ? '%' : 'R$';
    };
    $('#vTipos').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; tipo = b.dataset.t;
      $$('#vTipos button').forEach(x => x.classList.toggle('ativo', x === b));
      const sug = { percentual: `${$('#vValor').value || 10}% de desconto no próximo atendimento`, valor: `R$ ${$('#vValor').value || 20} de desconto no próximo atendimento`,
        servico: 'Design de sobrancelha grátis', mimo: 'Um mimo especial no próximo atendimento' }[tipo];
      $('#vTitulo').value = sug; ajustar();
    };
    $('#vValor').oninput = () => {
      if (tipo === 'percentual') $('#vTitulo').value = `${$('#vValor').value}% de desconto no próximo atendimento`;
      if (tipo === 'valor') $('#vTitulo').value = `R$ ${$('#vValor').value} de desconto no próximo atendimento`;
    };
    ajustar();
    return () => ({ tipo, titulo: $('#vTitulo').value.trim(), valor: ['percentual', 'valor'].includes(tipo) ? Number($('#vValor').value || 0) : null, validade: Number($('#vValid').value) });
  }
  // criarVale(c, dadosVale, motivo) — pede ao banco (RPC criar_vale) para
  // criar o vale com um código único. motivo: 'presente', 'aniversario'...
  // Devolve o vale criado (com .codigo). Se der erro, "throw" repassa o erro.
  async function criarVale(c, dadosVale, motivo) {
    const { data: v, error } = await sb.rpc('criar_vale', { p_cliente: c.id, p_titulo: dadosVale.titulo, p_tipo: dadosVale.tipo,
      p_valor: dadosVale.valor, p_validade_dias: dadosVale.validade, p_motivo: motivo });
    if (error) throw error;
    return v;
  }

  // darVale(c, depois) — modal "Dar vale-presente": cria o vale e, se a
  // cliente tem WhatsApp, já abre a conversa com o texto do vale (D.textoVale).
  function darVale(c, depois) {
    APP = APP || window.APP;
    garantirModal('mVale', `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-gift me-1" style="color:var(--gold)"></i>Vale-presente para ${esc(pn(c.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">${formVale()}</div>
        <div class="modal-footer"><button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button class="btn btn-rose" id="vCriar"><i class="bi bi-gift me-1"></i>Criar${c.whatsapp ? ' e enviar' : ''}</button></div>
      </div>`);
    const ler = ligarFormVale();
    const m = bootstrap.Modal.getOrCreateInstance('#mVale');
    $('#vCriar').onclick = async () => {
      const btn = $('#vCriar'); carregando(btn, true, 'Criando...');
      try {
        const v = await criarVale(c, ler(), 'presente');
        m.hide(); toast(`Vale ${v.codigo} criado!`, 'ok');
        if (c.whatsapp) window.open(linkWa(c.whatsapp, `Oi, ${pn(c.nome)}! Preparei um presentinho para você 💖` + D.textoVale(v)), '_blank');
        if (depois) depois();
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(btn, false);
    };
    m.show();
  }

  // ---------------------------------------------------------------
  //  PARABÉNS PERSONALIZADO
  // ---------------------------------------------------------------
  /*
   * parabens(c, depois) — mensagem de aniversário personalizada (+ vale opcional).
   * Usa o modelo de mensagem do studio (ou o padrão MODELOS.aniversario) e
   * troca as "etiquetas" {nome}, {studio}, {instagram} pelos valores reais
   * com .replace. A /\{instagram\}/g troca TODAS as vezes que aparece.
   * Exemplo: "Feliz aniversário, {nome}!" -> "Feliz aniversário, Ana!"
   * A prévia mostra como a cliente vai receber (com código XXXXXX de exemplo).
   * Ao enviar: cria o vale (se ligado), registra o envio no banco
   * (registrar_envio, com a chave aniv:cliente:ano para não mandar duas vezes
   * no mesmo ano) e abre o WhatsApp com o texto.
   */
  function parabens(c, depois) {
    APP = APP || window.APP;
    const e = APP.empresa;
    const modelo = (e.mensagens && e.mensagens.aniversario) || MODELOS.aniversario;
    const texto = modelo.replace('{nome}', pn(c.nome)).replace('{studio}', e.nome).replace(/\{instagram\}/g, e.instagram ? '@' + e.instagram : '').replace('{vale}', '');
    const va = e.vale_aniversario || {};
    garantirModal('mParabens', `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">🎂 Parabéns para ${esc(pn(c.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <label class="form-label">Mensagem (escreva do seu jeito)</label>
          <textarea class="form-control mb-3" id="pbTexto" rows="5">${esc(texto)}</textarea>
          <div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="pbComVale" ${va.ativo !== false ? 'checked' : ''}>
            <label class="form-check-label fw-600" for="pbComVale">Incluir vale-presente 🎁</label></div>
          <div id="pbVale">${formVale({ tipo: va.tipo, titulo: va.titulo, valor: va.valor, validade: va.validade })}</div>
          <div class="muted small mt-3 mb-1">Como ela vai receber:</div>
          <div class="msg-item p-2"><div class="bolha m-0" id="pbPrevia"></div></div>
        </div>
        <div class="modal-footer"><button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button class="btn btn-wa" id="pbEnviar" ${c.whatsapp ? '' : 'disabled'}><i class="bi bi-whatsapp me-1"></i>Enviar parabéns</button></div>
      </div>`);
    const ler = ligarFormVale();
    const previa = () => {
      const dv = ler();
      $('#pbVale').classList.toggle('d-none', !$('#pbComVale').checked);
      $('#pbPrevia').textContent = $('#pbTexto').value + ($('#pbComVale').checked
        ? D.textoVale({ titulo: dv.titulo, codigo: 'XXXXXX', validade: dv.validade ? D.isoLocal(new Date(Date.now() + dv.validade * 864e5)) : null }) : '');
    };
    // Qualquer digitação ou clique dentro do modal atualiza a prévia.
    // setTimeout(previa, 0) espera o clique terminar de mudar a tela antes.
    $('#mParabens .modal-body').addEventListener('input', previa);
    $('#mParabens .modal-body').addEventListener('click', () => setTimeout(previa, 0));
    previa();
    const m = bootstrap.Modal.getOrCreateInstance('#mParabens');
    $('#pbEnviar').onclick = async () => {
      const btn = $('#pbEnviar'); carregando(btn, true, 'Preparando...');
      try {
        let txt = $('#pbTexto').value;
        if ($('#pbComVale').checked) txt += D.textoVale(await criarVale(c, ler(), 'aniversario'));
        await sb.rpc('registrar_envio', { eid: e.id, p_chave: `aniv:${c.id}:${new Date().getFullYear()}`, p_tipo: 'aniversario',
          p_telefone: c.whatsapp, p_ok: true, p_modo: 'manual', p_erro: null });
        window.open(linkWa(c.whatsapp, txt), '_blank');
        m.hide(); toast('Parabéns enviado! 🎉', 'ok');
        if (depois) depois();
      } catch (err) { toast(erroPt(err), 'erro'); }
      carregando(btn, false);
    };
    m.show();
  }

  // window.CLIENTES: a "vitrine" deste arquivo. Outras telas (Agenda,
  // Início...) chamam, por exemplo, CLIENTES.abrirFicha(id) ou
  // CLIENTES.parabens(cliente). iniciar(app) só guarda o APP quando a
  // ficha é aberta fora da tela de Clientes.
  window.CLIENTES = { abrirFicha: (id) => abrirFicha(id), parabens: (c, d) => parabens(c, d), darVale: (c, d) => darVale(c, d), editar: (c, d) => editarCliente(c, d),
    iniciar: (app) => { APP = app; } };
})();
