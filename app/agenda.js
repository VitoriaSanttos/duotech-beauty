// =====================================================================
//  Agenda  (Lote 2) — FullCalendar: dia / semana / mês / lista
//  Arrastar para remarcar · agendar pelo balcão · status · pagamento
// =====================================================================
/*
 * ---------------------------------------------------------------------
 *  PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------------------------------------------------
 *  Este é o coração do dia a dia do studio: a tela AGENDA. Ela mostra os
 *  atendimentos num calendário (Dia, Semana, Mês ou Lista) e permite:
 *    - marcar um horário novo (pelo botão redondo "+" ou tocando no calendário);
 *    - marcar VÁRIOS serviços seguidos para a mesma cliente;
 *    - fazer ENCAIXE (duas clientes no mesmo horário, ex.: mãe e filha);
 *    - reservar um horário só para a profissional (bloqueio);
 *    - abrir os detalhes de um horário, confirmar, avisar no WhatsApp;
 *    - CONCLUIR e COBRAR (forma de pagamento, desconto, pacote, recibo);
 *    - ARRASTAR o atendimento para outro horário para remarcar.
 *
 *  Onde aparece: no menu, item "Agenda" (endereço #agenda).
 *
 *  Tabelas do banco (Supabase) que ele usa:
 *    - agendamentos -> cada horário marcado (início, fim, status, preço...)
 *    - clientes     -> nome, WhatsApp, aniversário de quem é atendida
 *    - servicos     -> serviços cadastrados (nome, duração, preço, categoria)
 *    - bloqueios    -> horários fechados ("Reservar para mim", almoço...)
 *    - financeiro   -> entradas de dinheiro quando um atendimento é pago
 *    e algumas funções do banco (sb.rpc), como 'expirar_sinais'.
 *
 *  Outros arquivos que ele usa:
 *    - window.DB (js/base.js): conexão com o banco (sb) e ferramentas
 *      ($, esc, moeda, toast, linkWa, horaBR...)
 *    - APP (app/app.js): dados do studio logado (APP.empresa) e recursos do plano
 *    - CABELO, FICHA_TEC, PACOTES, RECIBO, ESPERA: outros módulos que a
 *      agenda chama (cabelo/química, ficha técnica, pacotes, recibo, lista de espera)
 *
 *  O QUE É O FULLCALENDAR?
 *    É uma biblioteca pronta (código feito por outras pessoas) que desenha
 *    o calendário. Nós só passamos as "configurações" e as "callbacks".
 *    Callback = uma função nossa que o FullCalendar chama sozinho quando
 *    algo acontece. Ex.: eventClick é chamada quando tocam num horário;
 *    eventDrop quando arrastam um horário; events quando ele precisa da lista
 *    de atendimentos para mostrar.
 *
 *  MAPA DO ARQUIVO (procure pelos títulos entre linhas de tracinhos)
 *    1. pagina()             -> monta a tela e o calendário
 *    2. Calendário           -> montarCalendario, buscarEventos, desenharEvento
 *    3. Checagens            -> horário de trabalho, bloqueio, conflito (avisos)
 *    4. Novo agendamento     -> janela de marcar horário (modalAg, abrirNovo)
 *    5. Vários serviços/encaixe -> serviços extras e grupo_id
 *    6. Detalhe do horário   -> abrirDetalhe (status, WhatsApp, sinal)
 *    7. Concluir e cobrar    -> pagamento, desconto, pacote, recibo, avaliação
 *    8. Arrastar p/ remarcar -> remarcarArrastando
 *    Também na parte final: mensagens prontas do WhatsApp (msgConfirmacao,
 *    msgAvaliar...), abrirRecibo (recibo em imagem) e mudar (troca o status).
 * ---------------------------------------------------------------------
 */
// Função que se executa sozinha: uma "caixa" que isola as variáveis deste arquivo.
(function () {
  // D = window.DB (ferramentas de js/base.js). "sb" é a conexão com o Supabase,
  // o banco de dados na internet onde ficam clientes, agendamentos etc.
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, horaBR, linkWa, foneBonito, soNumeros,
    CATEGORIAS, duracaoTxt, isoLocal } = D;

  // Registra esta tela no "cardápio" de páginas do sistema. Quando a
  // profissional abre #agenda, o app/app.js chama a função pagina() daqui.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.agenda = { titulo: 'Agenda', fn: pagina };

  // STATUS: as etapas pelas quais um atendimento passa, com o nome que
  // aparece na tela e o ícone. Caminho normal: agendado -> confirmado ->
  // em_atendimento -> concluido. Ou termina em faltou / cancelado.
  const STATUS = {
    agendado:       { nome: 'Agendado', icone: 'bi-clock' },
    confirmado:     { nome: 'Confirmado', icone: 'bi-check2-circle' },
    em_atendimento: { nome: 'Atendendo', icone: 'bi-hourglass-split' },
    concluido:      { nome: 'Concluído', icone: 'bi-check2-all' },
    faltou:         { nome: 'Faltou', icone: 'bi-person-x' },
    cancelado:      { nome: 'Cancelado', icone: 'bi-x-circle' },
  };
  // FORMAS de pagamento: [código salvo no banco, nome na tela, ícone].
  const FORMAS = [['pix', 'Pix', 'bi-qr-code'], ['dinheiro', 'Dinheiro', 'bi-cash'], ['cartao_credito', 'Crédito', 'bi-credit-card'],
    ['cartao_debito', 'Débito', 'bi-credit-card-2-front'], ['cortesia', 'Cortesia', 'bi-gift']];

  // Variáveis que valem para o arquivo todo:
  //   APP      -> dados do studio logado
  //   cal      -> o calendário do FullCalendar (para mandar ele atualizar etc.)
  //   servicos -> lista de serviços ativos, carregada ao abrir a tela
  //   mostrarCancelados -> se a chavinha "Mostrar cancelados e faltas" está ligada
  //   durAg    -> o campo de duração da janela de agendar
  let APP, cal = null, servicos = [], profissionais = [], mostrarCancelados = false, durAg = null;
  // profAtivas(): as profissionais ativas do studio (vazio = studio sem equipe).
  const profAtivas = () => profissionais.filter(p => p.ativo);
  // corProf(id): a cor da profissional no calendário (ou null).
  const corProf = (id) => (profissionais.find(p => p.id === id) || {}).cor || null;
  // celular() responde true se a tela é estreita (celular), para escolher a vista "Dia".
  const celular = () => window.matchMedia('(max-width: 767.98px)').matches;

  // ---------------------------------------------------------------
  //  1. A TELA DA AGENDA
  // ---------------------------------------------------------------
  // pagina(box, app): monta a tela inteira da Agenda.
  //   Recebe: box (o espaço da página onde a agenda vai aparecer) e app (APP).
  //   Devolve: uma função de "limpeza", que o sistema chama quando a
  //   profissional sai da Agenda (para desligar o calendário e não gastar memória).
  //   "async/await": async avisa que a função vai ESPERAR respostas do banco;
  //   cada "await" é um "espere o banco responder antes de seguir".
  async function pagina(box, app) {
    APP = app;
    // sb.rpc chama uma função que mora DENTRO do banco. 'expirar_sinais'
    // cancela os horários cujo sinal (Pix) não foi pago no prazo, liberando a
    // vaga para outras clientes. O .catch(() => {}) ignora erro: se falhar,
    // a agenda abre do mesmo jeito.
    const expirados = await Promise.resolve(sb.rpc('expirar_sinais', { eid: APP.empresa.id })).then(r => Number(r && r.data) || 0).catch(() => 0);   // libera horários com sinal vencido
    // COMO SE LÊ DO BANCO (vale para o arquivo todo):
    //   sb.from('servicos')      -> "na tabela servicos..."
    //   .select('*')             -> "...traga todas as colunas..."
    //   .eq('empresa_id', X)     -> "...só onde empresa_id É IGUAL a X..." (eq = equal)
    //   .eq('ativo', true)       -> "...e só os serviços ativos..."
    //   .order('ordem')          -> "...em ordem".
    // A resposta vem como { data, error }: data = as linhas, error = o problema (se houver).
    const { data, error } = await sb.from('servicos').select('*').eq('empresa_id', APP.empresa.id)
      .eq('ativo', true).order('ordem').order('nome');
    if (error) throw error;
    servicos = data || [];
    // profissionais (equipe): só quando o plano libera. Studio sem equipe fica com [].
    if (APP.temRecurso('equipe')) {
      const rp = await sb.from('profissionais').select('*').eq('empresa_id', APP.empresa.id).order('ordem').order('nome');
      profissionais = rp.data || [];
      // login da profissional da equipe: só ela (o seletor de profissional some)
      if (APP.membro) profissionais = profissionais.filter(p => p.id === APP.eu.profissional_id);
    } else profissionais = [];

    // localStorage é uma "gavetinha" do navegador: lembra qual vista ela usou
    // por último (Dia/Semana...). Se não tiver nada salvo: celular abre em
    // "Dia" e computador em "Semana".

    let vistaSalva = null; try { vistaSalva = localStorage.getItem('duo_vista'); } catch (e) {}
    const vista = vistaSalva || (celular() ? 'timeGridDay' : 'timeGridWeek');

    // Desenha o "esqueleto" da tela: botões de vista, resumo, lista de espera,
    // o espaço do calendário, a chavinha de cancelados e o botão "+".
    // (O texto entre crases `...` é HTML; o ${...} encaixa valores no meio.)

    box.innerHTML = `
      <div class="agenda-topo">
        <div class="filtros" id="vistas">
          <button data-v="timeGridDay">Dia</button>
          <button data-v="timeGridWeek">Semana</button>
          <button data-v="dayGridMonth">Mês</button>
          <button data-v="listWeek">Lista</button>
        </div>
        <div class="resumo-agenda" id="resumoAg"></div>
        <button class="btn btn-soft btn-sm" id="btnAvisarDia" title="Mandar uma mensagem para todas as clientes de um dia"><i class="bi bi-whatsapp me-1"></i>Avisar clientes do dia</button>
        ${APP.temRecurso('espera') ? '<button class="btn btn-soft btn-sm" id="btnEspera"><i class="bi bi-hourglass-split me-1"></i>Lista de espera <span class="badge rounded-pill text-bg-light d-none" id="qtdEspera"></span></button>' : ''}
      </div>
      ${expirados ? `<div class="faixa" id="faixaSinal"><i class="bi bi-hourglass-bottom ic"></i><div class="txt"><b>${expirados} horário(s) cancelado(s) sozinho(s)</b>: o sinal não foi marcado como pago dentro do prazo. Se a cliente vem mesmo, abra o horário e toque em "Reativar".</div><button class="btn btn-gold btn-sm" id="verSinalCanc">Ver</button></div>` : ''}
      ${servicos.length ? '' : `<div class="faixa"><i class="bi bi-info-circle ic"></i><div class="txt">Cadastre seus serviços para agendar mais rápido.</div><a href="#servicos" class="btn btn-gold btn-sm">Cadastrar</a></div>`}
      <div class="card-db p-2 p-md-3"><div id="calendario"></div></div>
      ${profAtivas().length >= 2 ? `<div class="mt-2 d-flex flex-wrap gap-3 small muted" style="align-items:center"><span class="fw-600" style="color:var(--plum)">Profissionais:</span>${profAtivas().map(p => `<span class="d-inline-flex align-items-center gap-1"><span style="width:12px;height:12px;border-radius:50%;background:${esc(p.cor || '#C2477A')};display:inline-block"></span>${esc(p.nome)}</span>`).join('')}</div>` : ''}
      <div class="form-check form-switch mt-2 small"><input class="form-check-input" type="checkbox" id="verCanc">
        <label class="form-check-label muted" for="verCanc">Mostrar cancelados e faltas</label></div>
      <button class="fab" id="fabNovo" title="Novo agendamento"><i class="bi bi-plus-lg"></i></button>`;

    montarCalendario(vista);

    // Liga os botões: trocar de vista (e lembrar a escolha), mostrar
    // cancelados (refetchEvents = "busque os horários de novo") e o "+".
    $('#vistas').onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      cal.changeView(b.dataset.v);
      try { localStorage.setItem('duo_vista', b.dataset.v); } catch (e) {}
    };
    $('#verCanc').onchange = (ev) => { mostrarCancelados = ev.target.checked; cal.refetchEvents(); };
    // "Ver" na faixa do sinal: liga a chavinha de cancelados para ela achar os horários.
    if ($('#verSinalCanc')) $('#verSinalCanc').onclick = () => { $('#verCanc').checked = true; $('#verCanc').dispatchEvent(new Event('change')); $('#faixaSinal').remove(); };
    $('#fabNovo').onclick = () => abrirNovo({ inicio: proximoHorario() });
    $('#btnAvisarDia').onclick = () => avisarDia(cal ? cal.getDate() : new Date());

    // Outras telas podem abrir a agenda com "recados" no endereço, por ex.
    // #agenda?novo=1 (vindo da ficha da cliente, já abre "Novo agendamento"
    // com ela escolhida) ou #agenda?espera=ID (abre a lista de espera).
    // history.replaceState limpa o recado do endereço para não repetir.
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    if ($('#btnEspera')) {
      $('#btnEspera').onclick = () => ESPERA.abrir(APP);
      ESPERA.contar(APP).then(n => { const b = $('#qtdEspera'); if (b && n) { b.textContent = n; b.classList.remove('d-none'); } }).catch(() => {});
      if (q.get('espera')) { history.replaceState(null, '', '#agenda'); ESPERA.abrir(APP, q.get('espera')); }
    }
    if (q.get('novo')) {
      history.replaceState(null, '', '#agenda');
      let cli = null; try { cli = JSON.parse(sessionStorage.getItem('duo_agendar_cliente') || 'null'); sessionStorage.removeItem('duo_agendar_cliente'); } catch (e) {}
      abrirNovo({ inicio: proximoHorario(), cliente: cli });
    }

    // chegou agendamento/cancelamento pelo link → atualiza sozinho
    const atualizar = () => cal && cal.refetchEvents();
    window.addEventListener('agenda-mudou', atualizar);

    return () => { window.removeEventListener('agenda-mudou', atualizar); if (cal) { cal.destroy(); cal = null; } };   // ao sair da página
  }

  // ---------------------------------------------------------------
  //  2. O CALENDÁRIO
  // ---------------------------------------------------------------
  // faixaHorario(): decide de que hora até que hora o calendário mostra.
  //   Olha os horários de trabalho de todos os dias e pega o mais cedo e
  //   o mais tarde, com 1 hora de folga antes e depois.
  //   Ex.: trabalha das 09:00 às 18:30 -> calendário vai de 08:00 às 20:00.
  //   Devolve: ['08:00:00', '20:00:00']. Sem horários cadastrados: 07h às 21h.
  function faixaHorario() {
    const h = APP.empresa.horarios || {};
    let min = '23:59', max = '00:00';
    Object.values(h).flat().forEach(([a, b]) => { if (a < min) min = a; if (b > max) max = b; });
    if (min > max) return ['07:00:00', '21:00:00'];
    const menos = (t, n) => `${String(Math.max(0, +t.slice(0, 2) - n)).padStart(2, '0')}:00:00`;
    const mais = (t, n) => `${String(Math.min(24, +t.slice(0, 2) + n + (t.slice(3) !== '00' ? 1 : 0))).padStart(2, '0')}:00:00`;
    return [menos(min, 1), mais(max, 1)];
  }

  // horariosFC(): traduz os horários de trabalho do studio para o formato
  // que o FullCalendar entende ("businessHours"). Com isso, as horas FORA
  // do expediente aparecem acinzentadas no calendário.
  // Ex.: { 1: [['09:00','12:00'], ['13:00','18:00']] } (segunda, dois turnos)
  // vira dois pedaços: segunda 09-12 e segunda 13-18.
  function horariosFC() {
    const h = APP.empresa.horarios || {};
    return Object.entries(h).flatMap(([d, turnos]) => turnos.map(([a, b]) => ({ daysOfWeek: [Number(d)], startTime: a, endTime: b })));
  }

  // montarCalendario(vista): cria o FullCalendar dentro de <div id="calendario">.
  //   Recebe: a vista inicial ('timeGridDay' = Dia, 'timeGridWeek' = Semana,
  //   'dayGridMonth' = Mês, 'listWeek' = Lista).
  //   Abaixo vêm as CONFIGURAÇÕES (idioma, horários, tamanho dos quadradinhos)
  //   e depois as CALLBACKS (funções nossas que ele chama sozinho).
  function montarCalendario(vista) {
    const [smin, smax] = faixaHorario();
    // intervalo_agenda: de quantos em quantos minutos dá para marcar (15, 30...).
    // snapDuration usa isso para o arraste "grudar" nesses intervalos.
    const intervalo = APP.empresa.intervalo_agenda || 15;
    cal = new FullCalendar.Calendar($('#calendario'), {
      locale: 'pt-br',
      initialView: vista,
      headerToolbar: { left: 'prev,next today', center: 'title', right: '' },
      buttonText: { today: 'Hoje' },
      height: 'auto',
      allDaySlot: false,
      nowIndicator: true,
      slotMinTime: smin, slotMaxTime: smax,
      slotDuration: '00:30:00',
      snapDuration: `00:${String(Math.min(intervalo, 30)).padStart(2, '0')}:00`,
      slotLabelFormat: { hour: '2-digit', minute: '2-digit' },
      eventTimeFormat: { hour: '2-digit', minute: '2-digit' },
      businessHours: horariosFC(),
      selectable: true, selectMirror: true, selectLongPressDelay: 350,
      editable: true, eventLongPressDelay: 350, eventDurationEditable: true,
      dayMaxEvents: 3,
      expandRows: true,
      stickyHeaderDates: true,
      views: { listWeek: { noEventsContent: 'Nenhum atendimento nesta semana' } },
      // --- CALLBACKS (o FullCalendar chama estas funções sozinho) ---
      // events: "me dê os horários deste período" -> buscarEventos
      // eventContent: "como desenho cada horário?" -> desenharEvento
      // select: tocou/arrastou num espaço vazio -> abre "Novo agendamento" já com a hora
      // dateClick: no Mês, tocar num dia abre aquele dia na vista Dia
      // eventClick: tocou num horário marcado -> abre o detalhe; num
      //   bloqueio (cadeado) -> pergunta se quer liberar e apaga da tabela bloqueios
      // eventDrop / eventResize: arrastou ou esticou um horário -> remarcar
      // eventAllow: só deixa arrastar atendimentos "agendado" ou "confirmado"
      //   (não faz sentido mover um que já foi concluído ou cancelado)
      // datesSet: trocou de vista -> pinta o botão da vista atual
      events: buscarEventos,
      eventContent: desenharEvento,
      select: (info) => { cal.unselect(); abrirNovo({ inicio: info.start, fim: info.view.type.startsWith('timeGrid') ? info.end : null }); },
      dateClick: (info) => { if (info.view.type === 'dayGridMonth') { cal.changeView('timeGridDay', info.date); } },
      eventClick: async (info) => {
        if (info.event.extendedProps.tipo === 'ag') return abrirDetalhe(info.event.id);
        if (info.event.id.startsWith('bt') && confirm(`Liberar este horário? (${info.event.title.replace('🔒 ', '')})`)) {
          const { error } = await sb.from('bloqueios').delete().eq('id', info.event.id.slice(2));
          if (error) return toast(erroPt(error), 'erro');
          toast('Horário liberado.', 'ok'); cal.refetchEvents();
        }
      },
      eventDrop: remarcarArrastando,
      eventResize: remarcarArrastando,
      eventAllow: (_, ev) => ev.extendedProps.tipo === 'ag' && ['agendado', 'confirmado'].includes(ev.extendedProps.status),
      datesSet: (info) => $$('#vistas button').forEach(b => b.classList.toggle('ativo', b.dataset.v === info.view.type)),
    });
    cal.render();
    ativarDeslize($('#calendario'));
  }

  // arrastar o dedo para o lado troca de dia/semana (celular)
  // Guarda onde o dedo encostou (x0, y0) e, ao soltar, vê quanto andou.
  // Se andou mais de 70px para o lado (e bem mais na horizontal que na
  // vertical, para não confundir com rolar a tela), vai para o próximo
  // dia/semana (dedo para a esquerda) ou o anterior (dedo para a direita).
  // Se estiver arrastando um atendimento, não troca de dia.
  function ativarDeslize(el) {
    let x0 = null, y0 = null;
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (x0 === null || document.querySelector('.fc-event-dragging, .fc-event-resizing')) { x0 = null; return; }
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) (dx < 0 ? cal.next() : cal.prev());
      x0 = null;
    }, { passive: true });
  }

  // buscarEventos(info, ok, falha): busca no banco os horários do período
  // que está na tela e entrega para o FullCalendar.
  //   Recebe do FullCalendar: info (início e fim do período visível) e duas
  //   funções: ok(lista) para entregar os eventos, falha(erro) se der problema.
  //   Exemplo: na vista Semana de 06 a 12/10, busca tudo que acontece nessa semana.
  async function buscarEventos(info, ok, falha) {
    try {
      // Busca os agendamentos e já traz junto o nome/WhatsApp da cliente
      // (clientes(nome, whatsapp)) e a categoria do serviço (para a cor).
      // FILTROS:
      //   .lt('inicio', fimDoPeriodo)   -> começa ANTES do fim do período (lt = less than, menor que)
      //   .gt('fim', inicioDoPeriodo)   -> termina DEPOIS do início (gt = greater than, maior que)
      //   Juntos: "tudo que encosta neste período".
      let q = sb.from('agendamentos')
        .select('id, inicio, fim, status, preco, desconto, servico_nome, servico_id, profissional_id, pago, origem, cliente_id, encaixe, grupo_id, sinal_valor, sinal_pago, sinal_informado_em, clientes(nome, whatsapp), servicos(categoria)')
        .eq('empresa_id', APP.empresa.id)
        .lt('inicio', info.end.toISOString()).gt('fim', info.start.toISOString());
      // .not('status', 'in', '(cancelado,faltou)') = "status NÃO está entre
      // cancelado e faltou". Só some com eles se a chavinha estiver desligada.
      if (!mostrarCancelados) q = q.not('status', 'in', '(cancelado,faltou)');
      // Promise.all faz as duas buscas (agendamentos e bloqueios) AO MESMO
      // TEMPO e espera as duas terminarem. É mais rápido que uma depois da outra.
      // ra = resposta dos agendamentos, rb = resposta dos bloqueios.
      const [ra, rb] = await Promise.all([q, sb.from('bloqueios').select('*').eq('empresa_id', APP.empresa.id)
        .lt('inicio', info.end.toISOString()).gt('fim', info.start.toISOString())]);
      if (ra.error) throw ra.error;

      // Transforma cada linha do banco num "evento" do FullCalendar:
      //   - a cor vem da categoria do serviço (cílios, sobrancelha...);
      //   - o título é "Cliente · Serviço" (com ⤵ na frente se for encaixe);
      //   - extendedProps guarda dados extras nossos (status, preço, sinal...)
      //     para usar depois ao desenhar e ao clicar.
      // O "sinal" vira: 'pago', 'informado' (cliente disse que pagou, falta
      // conferir) ou 'pendente'. Só conta enquanto o horário está ativo.
      const eventos = (ra.data || []).map(a => {
        const cat = CATEGORIAS[a.servicos?.categoria] || CATEGORIAS.outros;
        // Com equipe, a cor do evento é a da PROFISSIONAL (cada uma a sua);
        // sem equipe, continua a cor da categoria do serviço.
        const cor = (profissionais.length && corProf(a.profissional_id)) || cat.cor;
        return {
          id: a.id, start: a.inicio, end: a.fim,
          title: `${a.encaixe ? '⤵ ' : ''}${a.clientes?.nome || 'Cliente'} · ${a.servico_nome}`,
          backgroundColor: cor, borderColor: cor,
          classNames: ['ev-' + a.status],
          editable: ['agendado', 'confirmado'].includes(a.status),
          extendedProps: { tipo: 'ag', status: a.status, cliente: a.clientes?.nome, servico: a.servico_nome, profissional_id: a.profissional_id, preco: a.preco - (a.desconto || 0), origem: a.origem,
            sinal: Number(a.sinal_valor || 0) > 0 && ['agendado', 'confirmado'].includes(a.status) ? (a.sinal_pago ? 'pago' : a.sinal_informado_em ? 'informado' : 'pendente') : null },
        };
      });
      // Cada bloqueio vira DOIS eventos: um "fundo" listrado (display:
      // 'background') e uma etiqueta com cadeado e o motivo. O id da etiqueta
      // começa com 'bt' para o eventClick saber que é um bloqueio.
      (rb.data || []).forEach(b => {
        eventos.push({ id: 'b' + b.id, start: b.inicio, end: b.fim, display: 'background', classNames: ['ev-bloqueio'],
          extendedProps: { tipo: 'bloqueio' }, title: b.motivo || 'Bloqueado' });
        eventos.push({ id: 'bt' + b.id, start: b.inicio, end: b.fim, title: '🔒 ' + (b.motivo || 'Bloqueado'),
          classNames: ['ev-bloqueio-txt'], editable: false, extendedProps: { tipo: 'bloqueio' }, display: 'block' });
      });
      ok(eventos);
      atualizarResumo(ra.data || []);
    } catch (e) { toast(erroPt(e), 'erro'); falha(e); }
  }

  // atualizarResumo(lista): escreve o resuminho do topo, por exemplo
  // "8 atendimento(s) · 3 feito(s) · R$ 640,00 previsto".
  // Não conta cancelados/faltas e já desconta os descontos dados.
  // .reduce soma os valores um por um, começando do 0.
  function atualizarResumo(lista) {
    const validos = lista.filter(a => !['cancelado', 'faltou'].includes(a.status));
    const total = validos.reduce((s, a) => s + Number(a.preco) - Number(a.desconto || 0), 0);
    const feitos = validos.filter(a => a.status === 'concluido').length;
    $('#resumoAg').innerHTML = validos.length
      ? `<b>${validos.length}</b> atendimento(s) · ${feitos} feito(s) · <b>${moeda(total)}</b> previsto`
      : 'Nenhum atendimento neste período';
  }

  // desenharEvento(arg): decide COMO cada horário aparece no calendário.
  //   O FullCalendar chama uma vez para cada horário e espera de volta { html: '...' }.
  //   - Bloqueio: cadeado + motivo.
  //   - Vista Mês: só uma bolinha colorida, a hora e o primeiro nome (pouco espaço).
  //   - Vista Lista: nome, serviço, valor, status e aviso de sinal.
  //   - Dia/Semana: caixinha com hora, ícones (status, veio pelo link, sinal),
  //     nome e serviço. Se o horário é curto (até 30 min), esconde o serviço.
  //     Se a cliente está atrasada, aparece o selo de alarme com os minutos.
  //   Sempre usamos esc(...) nos nomes: isso "protege" o texto para que um
  //   nome com símbolos estranhos não quebre a tela.
  function desenharEvento(arg) {
    const p = arg.event.extendedProps;
    if (p.tipo === 'bloqueio') return { html: `<div class="ev-txt"><i class="bi bi-lock me-1"></i>${esc(arg.event.title.replace('🔒 ', ''))}</div>` };
    const st = STATUS[p.status] || STATUS.agendado;
    if (arg.view.type === 'dayGridMonth') {
      return { html: `<div class="ev-mes"><span class="bolinha" style="background:${arg.event.backgroundColor}"></span>${horaBR(arg.event.start)} ${esc((p.cliente || '').split(' ')[0])}</div>` };
    }
    if (arg.view.type.startsWith('list')) {
      return { html: `<b>${esc(p.cliente || 'Cliente')}</b> · ${esc(p.servico)} <span class="muted">· ${moeda(p.preco)}</span> <span class="selo ${p.status} ms-1">${st.nome}</span>${p.sinal && p.sinal !== 'pago' ? ' <span class="ev-sinal small"><i class="bi bi-hourglass-split"></i> sinal</span>' : ''}` };
    }
    const curto = (arg.event.end - arg.event.start) <= 30 * 60000;
    const atr = atrasoDe({ status: p.status, inicio: arg.event.start, fim: arg.event.end });
    return { html: `
      <div class="ev-box ${curto ? 'curto' : ''} ${atr != null ? 'ev-atraso' : ''}" ${atr != null ? `title="Atrasada ${atr} min"` : ''}>${atr != null ? `<span class="ev-atraso-selo"><i class="bi bi-alarm"></i> ${atr} min</span>` : ''}
        <div class="ev-h">${arg.timeText}<i class="bi ${st.icone} ms-1"></i>${p.origem === 'link' ? '<i class="bi bi-link-45deg ms-1" title="Agendou pelo link"></i>' : ''}${p.sinal === 'pago' ? '<i class="bi bi-shield-check ms-1" title="Sinal pago"></i>' : p.sinal ? '<i class="bi bi-hourglass-split ms-1" title="Sinal a conferir"></i>' : ''}</div>
        <div class="ev-c">${esc(p.cliente || 'Cliente')}</div>
        ${curto ? '' : `<div class="ev-s">${esc(p.servico)}</div>`}
      </div>` };
  }

  // proximoHorario(): sugere a hora para um agendamento novo.
  //   Se o calendário está mostrando HOJE: usa a hora atual arredondada
  //   para cima no intervalo da agenda (ex.: 14:07 com intervalo 15 -> 14:15).
  //   Se está em outro dia: usa a hora em que o expediente começa naquele dia.
  //   Devolve: uma data (Date) com dia e hora.
  function proximoHorario() {
    const iv = APP.empresa.intervalo_agenda || 15;
    const d = cal ? new Date(cal.getDate()) : new Date();
    const agora = new Date();
    if (isoLocal(d) === isoLocal(agora)) { d.setHours(agora.getHours(), agora.getMinutes(), 0, 0); }
    else {
      const t = (APP.empresa.horarios || {})[d.getDay()];
      const [hh, mm] = (t && t[0] ? t[0][0] : '09:00').split(':');
      d.setHours(+hh, +mm, 0, 0);
    }
    const m = d.getMinutes(); d.setMinutes(Math.ceil(m / iv) * iv, 0, 0);
    return d;
  }

  // ---------------------------------------------------------------
  //  checagens: horário de trabalho, bloqueio, conflito
  // ---------------------------------------------------------------
  // hhmm(data): devolve só a hora em texto. Ex.: 9h5 vira '09:05'.
  // dentroDoHorario(ini, fim): true se o atendimento cabe INTEIRO num dos
  //   turnos de trabalho daquele dia (e não passa da meia-noite).
  //   Comparar '09:00' >= '08:30' como texto funciona porque as horas têm
  //   sempre 2 dígitos.
  const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  function dentroDoHorario(ini, fim) {
    const turnos = (APP.empresa.horarios || {})[ini.getDay()] || [];
    if (isoLocal(ini) !== isoLocal(new Date(fim - 1))) return false;
    const a = hhmm(ini), b = hhmm(fim) === '00:00' ? '24:00' : hhmm(fim);
    return turnos.some(([x, y]) => a >= x && b <= y);
  }

  // avisos(ini, fim, ignorarId): confere se o horário escolhido tem problema.
  //   Recebe: início, fim e (opcional) o id do próprio agendamento, para ele
  //   não "chocar com ele mesmo" ao editar ou remarcar.
  //   Devolve: uma lista de avisos, cada um { tipo, txt }:
  //     tipo 'aviso' (amarelo, dá para seguir): fora do horário de trabalho, bloqueio;
  //     tipo 'erro' (vermelho): choca com outra cliente.
  //   Exemplo: marcar Ana às 14:00 quando a Bia está 13:30–14:30 gera
  //   "Choca com Bia (13:30–14:30)." Para marcar mesmo assim, só como ENCAIXE.
  async function avisos(ini, fim, ignorarId, profId) {
    const lista = [];
    if (!dentroDoHorario(ini, fim)) lista.push({ tipo: 'aviso', txt: 'Fora do seu horário de trabalho (encaixe).' });
    const [rb, ra] = await Promise.all([
      sb.from('bloqueios').select('motivo').eq('empresa_id', APP.empresa.id).lt('inicio', fim.toISOString()).gt('fim', ini.toISOString()),
      sb.from('agendamentos').select('id, inicio, fim, profissional_id, clientes(nome)').eq('empresa_id', APP.empresa.id)
        .not('status', 'in', '(cancelado,faltou)').lt('inicio', fim.toISOString()).gt('fim', ini.toISOString()),
    ]);
    (rb.data || []).forEach(b => lista.push({ tipo: 'aviso', txt: `Horário bloqueado: ${b.motivo || 'bloqueio'}.` }));
    // MESMA SALA (ou sem profissional escolhida): o horário ocupado por qualquer
    // uma bloqueia (comportamento de sempre). SALAS SEPARADAS: só choca com a
    // MESMA profissional — a outra pode atender no mesmo horário.
    const porProf = profId && !APP.empresa.mesma_sala;
    (ra.data || []).filter(a => a.id !== ignorarId && (!porProf || a.profissional_id === profId)).forEach(a =>
      lista.push({ tipo: 'erro', txt: `Choca com ${a.clientes?.nome || 'outro atendimento'} (${horaBR(a.inicio)}–${horaBR(a.fim)}).` }));
    return lista;
  }

  // ---------------------------------------------------------------
  //  NOVO / EDITAR AGENDAMENTO
  // ---------------------------------------------------------------
  // modalAg(): cria (uma única vez) a janela "Novo agendamento" no fim da página.
  //   Se ela já existe ($('#mAg') encontrou), não faz nada.
  //   A janela tem duas abas: "Cliente" (atendimento normal) e "Reservar
  //   para mim" (bloqueio). As classes so-cliente / so-eu marcam quais
  //   partes aparecem em cada aba.
  //   Os serviços são agrupados por categoria (grupos) para a lista de
  //   escolha ficar organizada: Cílios, Sobrancelhas, Unhas...
  function modalAg() {
    if ($('#mAg')) return;
    const iv = APP.empresa.intervalo_agenda || 15;
    const grupos = {};
    servicos.forEach(s => (grupos[s.categoria] = grupos[s.categoria] || []).push(s));
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mAg" tabindex="-1">
      <div class="modal-dialog modal-dialog-scrollable">
        <form class="modal-content" id="fAg" autocomplete="off">
          <div class="modal-header"><h5 class="modal-title" id="agTitulo">Novo agendamento</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
          <div class="modal-body">
            <div class="abas" id="agModo"><button type="button" data-m="cliente"><i class="bi bi-person me-1"></i>Cliente</button>
              <button type="button" data-m="eu"><i class="bi bi-lock me-1"></i>Reservar para mim</button></div>
            <div class="so-eu d-none mb-2">
              <label class="form-label">Motivo (só você vê)</label>
              <div class="filtros flex-wrap mb-2" id="agMotRap">${['Pessoal', 'Almoço', 'Curso', 'Compromisso', 'Encaixe guardado'].map(m => `<button type="button">${m}</button>`).join('')}</div>
              <input class="form-control" id="agMotivo" maxlength="60" placeholder="Ex.: Pessoal">
              <div class="muted small mt-1">Ninguém consegue agendar nesse horário, nem pelo link.</div>
            </div>
            <div class="so-cliente">
            <label class="form-label">Cliente</label>
            <div id="agCliEscolhida" class="cli-escolhida d-none"></div>
            <div id="agCliBuscaBox" class="position-relative">
              <div class="input-group"><span class="input-group-text"><i class="bi bi-search"></i></span>
                <input class="form-control" id="agCliBusca" placeholder="Nome ou WhatsApp">${D.contatosSuportado() ? '<button type="button" class="btn btn-soft" id="agCliContato" title="Puxar dos contatos do celular"><i class="bi bi-person-rolodex"></i></button>' : ''}</div>
              <div class="busca-res" id="agCliRes"></div>
            </div>
            <div id="agCliNova" class="row g-2 mt-1 d-none">
              <div class="col-7"><input class="form-control" id="agNovaNome" placeholder="Nome da cliente"></div>
              <div class="col-5"><input class="form-control" id="agNovaWa" inputmode="tel" placeholder="WhatsApp"></div>
              <div class="col-12"><div class="input-group"><span class="input-group-text">🎂</span><input class="form-control" id="agNovaNasc" type="date" title="Aniversário (opcional)"></div>
                <div class="muted small">Aniversário (opcional) — para mandar parabéns com presente</div></div>
            </div>
            </div>

            <div class="row g-3 mt-1">
              <div class="col-12 so-cliente" id="agProfCol" hidden><label class="form-label">Profissional</label>
                <select class="form-select" id="agProf"></select></div>
              <div class="col-12 so-cliente"><label class="form-label">Serviço</label>
                <select class="form-select" id="agServ">
                  <option value="">Escolha…</option>
                  ${Object.entries(grupos).map(([k, lista]) => `<optgroup label="${CATEGORIAS[k]?.nome || k}">${lista.map(s =>
                    `<option value="${s.id}">${esc(s.nome)} · ${duracaoTxt(s.duracao_min)} · ${moeda(s.preco)}</option>`).join('')}</optgroup>`).join('')}
                  <option value="outro">Outro (digitar)</option>
                </select>
                <input class="form-control mt-2 d-none" id="agServNome" placeholder="Nome do serviço" maxlength="80">
                <div id="agExtras"></div>
                <button type="button" class="btn btn-link btn-sm p-0 mt-1 text-decoration-none" id="agAddServ"><i class="bi bi-plus-circle me-1"></i>Adicionar outro serviço para a mesma cliente</button>
                <div class="small muted mt-1" id="agExtrasInfo"></div>
              </div>
              <div class="col-6"><label class="form-label">Dia</label><input class="form-control" type="date" id="agData" required></div>
              <div class="col-6"><label class="form-label">Horário</label><input class="form-control" type="time" id="agHora" step="${iv * 60}" required></div>
              <div class="col-6"><label class="form-label">Duração</label>${D.campoDuracao('agDur')}</div>
              <div class="col-6 so-cliente"><label class="form-label">Valor (R$)</label><input class="form-control" type="number" id="agPreco" min="0" step="0.01" inputmode="decimal"></div>
              <div class="col-12"><div id="agAvisos"></div></div>
              <div class="col-12 so-cliente"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="agEncaixe">
                <label class="form-check-label" for="agEncaixe"><b>Encaixe</b> <span class="muted small">(marcar mesmo tendo outra cliente no mesmo horário, ex.: mãe e filha)</span></label></div></div>
              <div class="col-12 so-cliente" id="agSinalBox">
                <div class="sinal-form">
                  <div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" id="agSinal">
                    <label class="form-check-label fw-600" for="agSinal"><i class="bi bi-qr-code me-1"></i>Cobrar sinal pelo Pix</label></div>
                  <div class="row g-2 mt-1" id="agSinalCampos">
                    <div class="col-5"><label class="form-label" for="agSinalValor">Valor do sinal</label><input class="form-control" type="number" id="agSinalValor" min="0" step="0.01" inputmode="decimal"></div>
                    <div class="col-7"><label class="form-label" for="agSinalPrazo">Prazo para pagar</label>
                      <select class="form-select" id="agSinalPrazo">
                        <option value="0">Sem prazo</option><option value="30">30 minutos</option><option value="60">1 hora</option>
                        <option value="120">2 horas</option><option value="360">6 horas</option><option value="720">12 horas</option><option value="1440">24 horas</option>
                      </select></div>
                    <div class="col-12 muted small" id="agSinalAjuda"></div>
                    <div class="col-12" id="agSinalTermos"></div>
                  </div>
                  <div class="muted small mt-1 d-none" id="agSinalSemPix">Para cobrar sinal, cadastre sua chave Pix em <a href="#servicos">Serviços → Sinal e Pix</a>.</div>
                  <div class="small mt-1 d-none" id="agSinalPago" style="color:var(--ok)"><i class="bi bi-shield-check me-1"></i>Sinal já recebido.</div>
                </div>
              </div>
              <div class="col-12 so-cliente"><label class="form-label">Observação</label><input class="form-control" id="agObs" maxlength="200" placeholder="Opcional"></div>
              <div class="col-12" id="agRepBox"><label class="form-label"><i class="bi bi-arrow-repeat me-1"></i>Horário fixo</label>
                <div class="row g-2"><div class="col-7"><select class="form-select" id="agRepetir">
                  <option value="">Não repetir</option><option value="7">Toda semana</option><option value="14">A cada 2 semanas</option>
                  <option value="21">A cada 3 semanas</option><option value="28">A cada 4 semanas</option><option value="m">Todo mês (mesmo dia)</option></select></div>
                  <div class="col-5"><select class="form-select" id="agVezes" disabled>${[2, 3, 4, 5, 6, 8, 10, 12].map(n => `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n} vezes</option>`).join('')}</select></div></div>
                <div class="muted small mt-1" id="agRepInfo">Para a cliente que vem sempre no mesmo dia e horário.</div></div>
              <div class="col-12 so-cliente"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="agAvisar" checked>
                <label class="form-check-label" for="agAvisar">Enviar confirmação no WhatsApp da cliente</label></div></div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
            <button class="btn btn-rose" id="agSalvar"><i class="bi bi-calendar-check me-1"></i> Agendar</button>
          </div>
        </form>
      </div>
    </div>`);
  }

  // Variáveis da janela de agendar:
  //   agEditando -> o agendamento que está sendo editado (null = é um novo)
  //   agCliente  -> a cliente escolhida (ou { nova: true } para cadastrar na hora)
  //   buscaTimer -> "cronômetro" da busca de cliente (explicado em buscarCliente)
  //   modo       -> 'cliente' (atendimento) ou 'eu' (reservar para mim)
  let agEditando = null, agCliente = null, buscaTimer = null, modo = 'cliente';

  // mudarModo(m): troca entre as abas "Cliente" e "Reservar para mim",
  // mostrando/escondendo os campos certos e mudando o texto do botão e do título.
  // (classList.toggle('d-none', x) = esconde o elemento quando x é verdadeiro.)
  function mudarModo(m) {
    modo = m;
    $$('#agModo button').forEach(b => b.classList.toggle('ativo', b.dataset.m === m));
    $$('#mAg .so-cliente').forEach(x => x.classList.toggle('d-none', m !== 'cliente'));
    $$('#mAg .so-eu').forEach(x => x.classList.toggle('d-none', m !== 'eu'));
    $('#agRepBox').classList.toggle('d-none', m !== 'cliente' || !!agEditando);
    $('#agSalvar').innerHTML = m === 'eu' ? '<i class="bi bi-lock me-1"></i> Reservar' : agEditando ? '<i class="bi bi-check2 me-1"></i> Salvar' : '<i class="bi bi-calendar-check me-1"></i> Agendar';
    $('#agTitulo').textContent = m === 'eu' ? 'Reservar horário para mim' : agEditando ? 'Remarcar / editar' : 'Novo agendamento';
    if ($('#agSinal')) mostrarCamposSinal();
  }

  // abrirNovo({ inicio, fim, ag, cliente }): abre a janela de agendar.
  //   Serve para DUAS coisas:
  //     - Agendamento NOVO: recebe só o início (e às vezes o fim e a cliente).
  //       Ex.: tocou às 15:00 na quarta -> abrirNovo({ inicio: quarta 15:00 }).
  //     - EDITAR/REMARCAR: recebe ag (o agendamento existente) e a janela já
  //       vem preenchida com o serviço, horário, valor e observação dele.
  //   Não devolve nada; quem salva é salvarAg, quando ela toca em "Agendar".
  function abrirNovo({ inicio, fim, ag, cliente } = {}) {
    modalAg();
    // ligarDuracao liga o campo de duração; toda vez que mudar, roda checar().
    durAg = D.ligarDuracao('agDur', () => checar());
    agEditando = ag || null;
    agCliente = cliente || (ag && ag.clientes ? { id: ag.cliente_id, nome: ag.clientes.nome, whatsapp: ag.clientes.whatsapp } : null);
    const ini = new Date(ag ? ag.inicio : inicio || proximoHorario());
    $('#agTitulo').textContent = ag ? 'Remarcar / editar' : 'Novo agendamento';
    $('#agSalvar').innerHTML = ag ? '<i class="bi bi-check2 me-1"></i> Salvar' : '<i class="bi bi-calendar-check me-1"></i> Agendar';
    // Preenche os campos. O "ag ? A : B" significa: se está editando, usa A;
    // se é novo, usa B. Duração padrão de um novo: 60 min (ou o tamanho que
    // ela arrastou no calendário, se for maior que 30 min).
    $('#agData').value = isoLocal(ini);
    $('#agHora').value = hhmm(ini);
    $('#agServ').value = ag ? (ag.servico_id || 'outro') : '';
    $('#agServNome').value = ag ? ag.servico_nome : '';
    $('#agServNome').classList.toggle('d-none', !(ag && !ag.servico_id));
    // Profissional (equipe): o seletor só aparece quando há 2+ profissionais ativas.
    const _profs = profAtivas();
    $('#agProfCol').hidden = _profs.length < 2;
    if (_profs.length) {
      $('#agProf').innerHTML = _profs.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('');
      $('#agProf').value = (ag && ag.profissional_id) || _profs[0].id;
    }
    const durSel = fim ? Math.round((new Date(fim) - ini) / 60000) : null;
    durAg.set(ag ? Math.round((new Date(ag.fim) - new Date(ag.inicio)) / 60000) : (durSel && durSel > 30 ? durSel : 60));
    $('#agPreco').value = ag ? Number(ag.preco).toFixed(2) : '';
    $('#agExtras').innerHTML = ''; $('#agAddServ').classList.toggle('d-none', !!ag); $('#agEncaixe').checked = !!(ag && ag.encaixe);
    infoExtras();
    $('#agObs').value = ag?.observacoes || '';
    $('#agAvisar').checked = !ag;
    $('#agRepetir').value = ''; $('#agVezes').disabled = true;
    $('#agRepetir').onchange = () => { $('#agVezes').disabled = !$('#agRepetir').value; ajudaSinal(); };
    $('#agAvisar').closest('.form-check').querySelector('label').textContent = ag ? 'Avisar a cliente no WhatsApp'
      : APP.empresa.pedir_confirmacao ? 'Enviar o link para a cliente confirmar' : 'Enviar confirmação no WhatsApp da cliente';
    $('#agNovaNome').value = ''; $('#agNovaWa').value = ''; $('#agNovaNasc').value = ''; $('#agMotivo').value = '';
    $('#agModo').classList.toggle('d-none', !!ag);
    $('#agModo').onclick = (e) => { const b = e.target.closest('button'); if (b) mudarModo(b.dataset.m); };
    $('#agMotRap').onclick = (e) => { const b = e.target.closest('button'); if (b) $('#agMotivo').value = b.textContent; };
    $('#agCliBusca').value = '';
    $('#agCliRes').innerHTML = '';
    mostrarCliente();

    prepararSinal(ag);
    // Ao escolher o serviço, a duração e o valor são preenchidos sozinhos
    // com o que está no cadastro dele. Depois recalcula o sinal e confere o horário.
    $('#agServ').onchange = () => {
      const s = servicos.find(x => x.id === $('#agServ').value);
      $('#agServNome').classList.toggle('d-none', $('#agServ').value !== 'outro');
      if (s) { durAg.set(s.duracao_min); $('#agPreco').value = Number(s.preco).toFixed(2); }
      sugerirSinal();
      checar();
    };
    $('#agPreco').oninput = sugerirSinal;
    ['agData', 'agHora'].forEach(id => $('#' + id).onchange = checar);
    $('#agEncaixe').onchange = checar;
    $('#agProf').onchange = checar;   // trocar de profissional reavalia o horário (mesma sala)
    // VÁRIOS SERVIÇOS: "Adicionar outro serviço para a mesma cliente" cria
    // uma linha nova com uma lista de serviços e um X para tirar.
    // Ex.: Ana quer Design de sobrancelha + Lash lifting no mesmo dia.
    $('#agAddServ').onclick = () => {
      $('#agExtras').insertAdjacentHTML('beforeend', `<div class="ag-extra d-flex gap-2 align-items-center mt-2">
        <span class="muted small">+</span>
        <select class="form-select form-select-sm" data-extra><option value="">Escolha o serviço…</option>${servicos.filter(x => x.ativo !== false).map(x =>
          `<option value="${x.id}">${esc(x.nome)} · ${duracaoTxt(x.duracao_min)} · ${moeda(x.preco)}</option>`).join('')}</select>
        <button type="button" class="btn btn-link text-danger p-0" data-tirar title="Tirar"><i class="bi bi-x-lg"></i></button></div>`);
      infoExtras(); checar();
    };
    $('#agExtras').onchange = () => { infoExtras(); sugerirSinal(); ajudaSinal(); checar(); };
    $('#agExtras').onclick = (e) => { if (e.target.closest('[data-tirar]')) { e.target.closest('.ag-extra').remove(); infoExtras(); checar(); } };

    // Busca de cliente: espera ela PARAR de digitar por 250 milésimos de
    // segundo antes de procurar no banco (clearTimeout cancela a busca
    // anterior). Assim não fazemos uma busca a cada letra digitada.
    $('#agCliBusca').oninput = () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(buscarCliente, 250); };
    $('#agCliBusca').onfocus = () => { if (!$('#agCliBusca').value) buscarCliente(); };
    // contatos do celular: se a cliente já existe (mesmo WhatsApp), escolhe ela; senão, já vem preenchida como nova
    if ($('#agCliContato')) $('#agCliContato').onclick = async () => {
      let k;
      try { [k] = await D.escolherContatos(false); } catch (e) { return toast('Não consegui abrir os contatos do celular.', 'erro'); }
      if (!k) return;
      if (k.whatsapp) {
        const { data: ja } = await sb.from('clientes').select('id, nome, whatsapp').eq('empresa_id', APP.empresa.id).eq('whatsapp', k.whatsapp).limit(1);
        if (ja && ja[0]) { agCliente = ja[0]; $('#agCliRes').innerHTML = ''; mostrarCliente(); return toast(`${ja[0].nome} já é sua cliente 💖`, 'info'); }
      }
      agCliente = { nova: true }; $('#agCliRes').innerHTML = ''; mostrarCliente();
      $('#agNovaNome').value = k.nome; $('#agNovaWa').value = k.whatsapp ? foneBonito(k.whatsapp) : '';
    };

    $('#fAg').onsubmit = salvarAg;
    mudarModo('cliente');
    bootstrap.Modal.getOrCreateInstance('#mAg').show();
    checar();
    if (!ag && !agCliente) setTimeout(() => $('#agCliBusca').focus(), 350);
  }

  // ---------------------------------------------------------------
  //  SINAL PELO PIX no agendamento do balcão
  //  (vai no primeiro horário; com vários serviços ou horário fixo, não tem prazo automático)
  // ---------------------------------------------------------------
  // POR QUE COBRAR SINAL? O sinal é um valor adiantado (ex.: 30%) que a
  // cliente paga pelo Pix para garantir a vaga. Ele diminui as FALTAS: quem
  // pagou adiantado quase sempre aparece, e se não aparecer o studio não
  // perde tudo. No dia, o valor do sinal é descontado do total.
  //
  // temPix(): o studio cadastrou chave Pix? Sem chave não dá para cobrar sinal.
  // sinalEditado: vira true quando ela digita um valor de sinal à mão; aí o
  //   sistema para de sugerir o valor sozinho (para não apagar o que ela digitou).
  const temPix = () => !!String(APP.empresa.pix_chave || '').trim();
  let sinalEditado = false;
  // sinal de um serviço: valor fixo dele ou a % do studio
  // Ex.: serviço de R$ 150 sem sinal fixo, studio com 30% -> sinal de R$ 45.
  //      Serviço com sinal fixo de R$ 50 -> R$ 50 (nunca mais que o preço).
  // O "?? 30" quer dizer: se o studio não definiu a %, usa 30.
  // Sinal fixo do studio (1.51, ex.: R$ 30 para reservar): vale para os
  // serviços sem sinal próprio, nunca mais que o preço.
  const sinalFixo = () => Number(APP.empresa.sinal_fixo || 0);
  const temProprio = (s) => s && s.sinal_valor != null && Number(s.sinal_valor) > 0;
  const sinalDe = (s, preco) => temProprio(s)
    ? Math.min(Number(s.sinal_valor), preco || Number(s.sinal_valor))
    : sinalFixo() > 0 ? Math.min(sinalFixo(), preco || sinalFixo())
    : Math.round(Number(preco || 0) * Number(APP.empresa.sinal_percentual ?? 30)) / 100;
  // com vários serviços, soma o sinal de todos. Com sinal fixo do studio, a
  // reserva é uma só: o valor fixo entra uma vez para a visita inteira.
  function valorSinalPadrao() {
    const s = servicos.find(x => x.id === $('#agServ').value);
    const preco = Number($('#agPreco').value || (s ? s.preco : 0));
    const extras = agEditando ? [] : extrasEscolhidos();
    const itens = [[s, preco], ...extras.map(x => [x, Number(x.preco || 0)])];
    if (sinalFixo() > 0) {
      const proprios = itens.filter(([x]) => temProprio(x)).reduce((t, [x, p]) => t + sinalDe(x, p), 0);
      const resto = itens.filter(([x]) => !temProprio(x)).reduce((t, [, p]) => t + p, 0);
      return Math.round((proprios + (itens.some(([x]) => !temProprio(x)) ? Math.min(sinalFixo(), resto || sinalFixo()) : 0)) * 100) / 100;
    }
    return Math.round(itens.reduce((t, [x, p]) => t + sinalDe(x, p), 0) * 100) / 100;
  }
  // sugerirSinal(): coloca no campo o valor de sinal calculado (se ela não
  // tiver digitado um valor próprio).
  function sugerirSinal() {
    if (sinalEditado || !$('#agSinal')) return;
    const v = valorSinalPadrao();
    $('#agSinalValor').value = v > 0 ? v.toFixed(2) : '';
  }
  // semPrazoAuto(): com vários serviços ou horário fixo (que se repete),
  // o prazo de pagamento é desligado. POR QUÊ? O cancelamento automático
  // cancelaria só UM dos horários e deixaria os outros soltos, bagunçando
  // a agenda. Então nesses casos nada é cancelado sozinho.
  // ajudaSinal(): trava o prazo nesses casos e escreve a explicação embaixo.
  const semPrazoAuto = () => !agEditando && (!!$('#agRepetir').value || extrasEscolhidos().length > 0);
  function ajudaSinal() {
    if (!$('#agSinalPrazo')) return;
    const travado = semPrazoAuto();
    if (travado) $('#agSinalPrazo').value = '0';
    $('#agSinalPrazo').disabled = travado;
    $('#agSinalAjuda').textContent = travado
      ? 'Com vários serviços ou horário fixo, o sinal vai no primeiro horário e nada é cancelado sozinho.'
      : Number($('#agSinalPrazo').value)
        ? '⚠️ Se você não tocar em "Recebi" dentro desse prazo, o horário é CANCELADO sozinho e a vaga fica livre.'
        : 'O horário fica guardado. Quando o Pix cair, abra o horário e toque em "Recebi".';
  }
  // TERMOS DO SINAL (1.61): o texto de "Regras" de Serviços → Sinal e Pix
  // (o mesmo que a cliente lê no link). Agora ele aparece aqui sozinho quando
  // ela liga o sinal e vai junto na mensagem do sinal para a cliente.
  const termosSinal = () => String(APP.empresa.sinal_regras || '').trim();
  function mostrarTermos() {
    const box = $('#agSinalTermos'); if (!box) return;
    const t = termosSinal();
    box.innerHTML = t
      ? `<div class="regras-sinal small"><b><i class="bi bi-file-text me-1"></i>Termos do sinal</b> <span class="muted">(vão junto na mensagem para a cliente)</span><div class="mt-1" style="white-space:pre-line">${esc(t)}</div></div>`
      : `<div class="muted small"><i class="bi bi-info-circle me-1"></i>Você ainda não escreveu os termos do sinal. Escreva em <a href="#servicos?aba=sinal">Serviços → Sinal e Pix → Regras</a> e eles passam a ir sozinhos na mensagem do sinal.</div>`;
  }
  function mostrarCamposSinal() {
    const on = $('#agSinal').checked;
    $('#agSinalCampos').classList.toggle('d-none', !on);
    if (on) mostrarTermos();
    // com sinal, a mensagem do sinal já confirma o horário
    $('#agAvisar').closest('.form-check').parentElement.classList.toggle('d-none', on || modo !== 'cliente');
  }
  // prepararSinal(ag): arruma a parte do sinal quando a janela abre.
  //   - Sinal já pago: esconde a chavinha e mostra "Sinal já recebido".
  //   - Sem chave Pix: desliga e mostra o aviso para cadastrar a chave.
  //   - Agendamento novo: já vem ligado se o studio configurou sinal
  //     (sinal_modo diferente de 'desligado').
  //   - Prazo: vem SEMPRE em "Sem prazo". O prazo do studio (Serviços → Sinal e Pix)
  //     vale só para o link: aqui foi ela mesma quem marcou com a cliente, então o
  //     horário não deve sumir sozinho. Se quiser, ela escolhe um prazo à mão.
  function prepararSinal(ag) {
    const pago = !!(ag && ag.sinal_pago && Number(ag.sinal_valor) > 0);
    sinalEditado = false;
    $('#agSinal').disabled = !temPix() || pago;
    $('#agSinalSemPix').classList.toggle('d-none', temPix() || pago);
    $('#agSinalPago').classList.toggle('d-none', !pago);
    $('#agSinal').closest('.form-check').classList.toggle('d-none', pago);
    $('#agSinal').checked = pago ? false : ag ? Number(ag.sinal_valor) > 0 : (temPix() && !!APP.empresa.sinal_modo && APP.empresa.sinal_modo !== 'desligado');
    $('#agSinalPrazo').value = '0';
    if (ag && Number(ag.sinal_valor) > 0) { $('#agSinalValor').value = Number(ag.sinal_valor).toFixed(2); sinalEditado = true; }
    else sugerirSinal();
    ajudaSinal(); mostrarCamposSinal();
    if (pago) $('#agSinalCampos').classList.add('d-none');
    $('#agSinal').onchange = () => { mostrarCamposSinal(); if ($('#agSinal').checked && !$('#agSinalValor').value) sugerirSinal(); };
    $('#agSinalValor').oninput = () => { sinalEditado = true; };
    $('#agSinalPrazo').onchange = ajudaSinal;
  }

  // codigoPixSinal: gera o código Pix "copia e cola" do sinal, usando o
  // módulo PIX e a chave do studio. O txid ("SNL" + id do agendamento) é
  // uma etiqueta que aparece no extrato e ajuda a saber de qual horário é o Pix.
  // msgSinal: o texto do WhatsApp que explica o sinal para a cliente.
  const codigoPixSinal = (agId, valor, serv) => (window.PIX ? window.PIX.payload({
    tipo: APP.empresa.pix_tipo, chave: APP.empresa.pix_chave, nome: APP.empresa.pix_nome || APP.empresa.nome, cidade: APP.empresa.pix_cidade,
    valor, txid: ('SNL' + String(agId).replace(/[^a-z0-9]/gi, '')).toUpperCase().slice(0, 25), descricao: 'Sinal ' + serv }) : '');
  const msgSinal = (nome, itens, d, valor, ate) =>
    `Oi, ${pn(nome)}! ✨ Reservei seu horário:\n\n${fichaAgendamento(nome, itens, d)}\n\n` +
    `Para garantir a sua vaga, faça o *sinal de ${moeda(valor)}* pelo Pix${ate ? ` até *${quando(ate)}*` : ''}. ` +
    `O valor é descontado no dia do atendimento.` +
    (termosSinal() ? `\n\n*Termos do sinal:*\n${termosSinal()}` : '') +
    `\n\nVou te mandar o código Pix *copia e cola* na próxima mensagem: é só copiar e colar no app do banco (Pix → Pix Copia e Cola). ` +
    `Depois me manda o comprovante por aqui 💖\n_${APP.empresa.nome}_`;

  // janela para mandar o sinal: QR na tela (cliente presente) + WhatsApp + copiar código
  //   Mostra o QR Code (para a cliente que está no balcão ler com o celular)
  //   e dois botões de WhatsApp: 1) mensagem explicando, 2) só o código.
  //   O código vai SEPARADO porque assim a cliente toca nele e copia só o
  //   código, sem pegar o texto junto (o app do banco recusaria).
  //   Exemplo: enviarSinal({ id, valor: 45, servico: 'Lash', inicio, cliente })
  function enviarSinal({ id, valor, servico, itens, inicio, ate, cliente }) {
    const codigo = codigoPixSinal(id, valor, servico);
    if (!codigo) return toast('Não consegui gerar o Pix agora. Recarregue a página.', 'erro');
    const el0 = document.getElementById('mSinal'); if (el0) { bootstrap.Modal.getInstance(el0)?.dispose(); el0.remove(); }
    const wa = cliente && cliente.whatsapp;
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mSinal" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i>Sinal de ${moeda(valor)}</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body text-center">
        <div class="muted small">${esc(servico)} · ${esc(quando(inicio))}${ate ? `<br>Pagar até <b>${esc(quando(ate))}</b>` : ''}</div>
        <div class="pix-qr">${window.PIX.qrSvg(codigo)}</div>
        <div class="muted small mb-2">A cliente está aí? Ela lê este QR Code no app do banco.</div>
        <div class="pix-copia" id="sinalCodigo">${esc(codigo)}</div>
        ${termosSinal() ? `<div class="regras-sinal small text-start mt-2"><b><i class="bi bi-file-text me-1"></i>Termos do sinal</b> <span class="muted">(já vão na mensagem 1)</span><div class="mt-1" style="white-space:pre-line">${esc(termosSinal())}</div></div>` : ''}
        <div class="d-grid gap-2 mt-3">
          ${wa ? `<a class="btn btn-wa" id="sinalWa1" target="_blank" rel="noopener" href="${esc(linkWa(wa, msgSinal(cliente.nome, itens || servico, inicio, valor, ate)))}"><i class="bi bi-whatsapp me-1"></i>1. Enviar mensagem do sinal</a>
            <a class="btn btn-wa" id="sinalWa2" target="_blank" rel="noopener" href="${esc(linkWa(wa, codigo))}"><i class="bi bi-whatsapp me-1"></i>2. Enviar o código Pix</a>
            <div class="muted small">O código vai numa mensagem separada para a cliente conseguir copiar só ele.</div>`
          : '<div class="muted small">Esta cliente não tem WhatsApp cadastrado. Copie o código e mande para ela.</div>'}
          <button type="button" class="btn btn-soft" id="sinalCopiar"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
        </div>
        <div class="muted small mt-3">Quando o Pix cair, abra o atendimento na agenda e toque em <b>Recebi</b>.</div>
      </div>
    </div></div></div>`);
    // Copiar: tenta copiar direto; se o celular não deixar, seleciona o
    // código na tela para ela tocar em "Copiar" manualmente.
    $('#sinalCopiar').onclick = async () => {
      try { await navigator.clipboard.writeText(codigo); toast('Código Pix copiado!', 'ok'); }
      catch (err) { const r = document.createRange(); r.selectNodeContents($('#sinalCodigo')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast('Código selecionado: toque em Copiar.', 'info'); }
    };
    bootstrap.Modal.getOrCreateInstance('#mSinal').show();
  }

  // mostrarCliente(): mostra o "cartãozinho" da cliente escolhida (letra
  // inicial, nome, WhatsApp e botão Trocar) e esconde a busca. Se for
  // cliente nova, mostra os campos de nome, WhatsApp e aniversário.
  function mostrarCliente() {
    const tem = !!agCliente;
    $('#agCliEscolhida').classList.toggle('d-none', !tem);
    $('#agCliBuscaBox').classList.toggle('d-none', tem);
    if (!tem) return;
    if (agCliente.nova) $('#agCliNova').classList.remove('d-none'); else $('#agCliNova').classList.add('d-none');
    $('#agCliEscolhida').innerHTML = agCliente.nova
      ? `<i class="bi bi-person-plus"></i><div class="flex-grow-1"><b>Nova cliente</b><div class="muted small">preencha nome e WhatsApp abaixo</div></div><button type="button" class="btn btn-link btn-sm" id="agTrocar">Trocar</button>`
      : `<div class="avatar" style="width:36px;height:36px;font-size:.9rem">${esc((agCliente.nome || '?')[0].toUpperCase())}</div>
         <div class="flex-grow-1"><b>${esc(agCliente.nome)}</b><div class="muted small">${agCliente.whatsapp ? foneBonito(agCliente.whatsapp) : 'sem WhatsApp'}</div></div>
         <button type="button" class="btn btn-link btn-sm" id="agTrocar">Trocar</button>`;
    $('#agTrocar').onclick = () => { agCliente = null; $('#agCliNova').classList.add('d-none'); mostrarCliente(); $('#agCliBusca').focus(); };
    if (agCliente.nova) setTimeout(() => $('#agNovaNome').focus(), 50);
  }

  // buscarCliente(): procura clientes enquanto ela digita (até 8 resultados).
  //   Se ela digitou NÚMEROS (4 ou mais), procura pelo WhatsApp; senão, pelo nome.
  //   .ilike('nome', '%ana%') = "nome CONTÉM 'ana'", sem ligar para maiúsculas.
  //   .limit(8) = no máximo 8 resultados.
  //   No fim da lista sempre aparece "Nova cliente" / 'Cadastrar "Fulana"'.
  //   Cada botão guarda os dados da cliente (data-c) para usar ao tocar nele.
  async function buscarCliente() {
    const t = $('#agCliBusca').value.trim();
    let q = sb.from('clientes').select('id, nome, whatsapp').eq('empresa_id', APP.empresa.id).order('nome').limit(8);
    const num = soNumeros(t);
    if (t) q = num.length >= 4 && num.length === t.replace(/[\s()+-]/g, '').length ? q.ilike('whatsapp', `%${num}%`) : q.ilike('nome', `%${t}%`);
    const { data } = await q;
    const res = (data || []).map(c => `<button type="button" data-c='${esc(JSON.stringify(c))}'><b>${esc(c.nome)}</b><span class="muted small ms-2">${esc(foneBonito(c.whatsapp || ''))}</span></button>`).join('');
    $('#agCliRes').innerHTML = res + `<button type="button" data-nova="1" class="nova"><i class="bi bi-person-plus me-1"></i>${t && !num ? `Cadastrar "${esc(t)}"` : 'Nova cliente'}</button>`;
    $$('#agCliRes button').forEach(b => b.onclick = () => {
      if (b.dataset.nova) {
        agCliente = { nova: true };
        mostrarCliente();
        if (num) $('#agNovaWa').value = t; else $('#agNovaNome').value = t;
      } else { agCliente = JSON.parse(b.dataset.c); mostrarCliente(); }
      $('#agCliRes').innerHTML = '';
    });
  }

  // reservarParaMim(btn): salva um BLOQUEIO (aba "Reservar para mim").
  //   Ex.: almoço das 12:00 às 13:00. Grava na tabela bloqueios com
  //   sb.from('bloqueios').insert({...}) -> insert = "acrescente esta linha".
  //   Não deixa reservar por cima de uma cliente já marcada.
  //   carregando(btn, true) deixa o botão "girando" enquanto salva.
  async function reservarParaMim(btn) {
    const [ini, fim] = lerHorario();
    if (isNaN(ini) || !(fim > ini)) return toast('Confira o dia, o horário e a duração.', 'erro');
    const lista = await checar();
    if (lista.some(a => a.tipo === 'erro')) return toast('Já tem cliente nesse horário.', 'erro');
    carregando(btn, true, 'Reservando...');
    const { error } = await sb.from('bloqueios').insert({ empresa_id: APP.empresa.id, inicio: ini.toISOString(), fim: fim.toISOString(), motivo: $('#agMotivo').value.trim() || 'Reservado' });
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    bootstrap.Modal.getInstance('#mAg').hide();
    toast('Horário reservado para você 🔒', 'ok');
    if (cal) cal.refetchEvents();
  }

  //  5. VÁRIOS SERVIÇOS NA MESMA VISITA
  // serviços a mais para a mesma cliente (ficam um depois do outro)
  // extrasEscolhidos(): lista dos serviços extras escolhidos (ignora linhas vazias).
  // infoExtras(): escreve o resumo, ex.: "2 serviços, um depois do outro ·
  //   total 2h · R$ 230,00 · termina às 16:00". Com extras, o "Horário fixo"
  //   (repetir) fica desligado, para não complicar.
  const extrasEscolhidos = () => $$('#agExtras [data-extra]').map(sel => servicos.find(x => x.id === sel.value)).filter(Boolean);
  function infoExtras() {
    const ex = extrasEscolhidos(), box = $('#agExtrasInfo'); if (!box) return;
    $('#agRepetir').disabled = ex.length > 0;
    if (ex.length && $('#agRepetir').value) { $('#agRepetir').value = ''; $('#agVezes').disabled = true; }
    if (!ex.length) { box.innerHTML = ''; return; }
    const [ini, fim] = lerHorario();
    const durTot = Math.round((fim - ini) / 60000), valor = Number($('#agPreco').value || 0) + ex.reduce((t, x) => t + Number(x.preco || 0), 0);
    box.innerHTML = `<i class="bi bi-collection me-1"></i>${ex.length + 1} serviços, um depois do outro · total ${duracaoTxt(durTot)} · ${moeda(valor)}${isNaN(fim) ? '' : ` · termina às ${horaBR(fim)}`}`;
  }
  // início e fim do bloco inteiro (serviço principal + extras)
  // Ex.: 14:00, principal de 60 min + extra de 45 min -> [14:00, 15:45].
  // (60000 = milissegundos em 1 minuto; datas em JavaScript contam em milissegundos.)
  function lerHorario() {
    const ini = new Date(`${$('#agData').value}T${$('#agHora').value}`);
    const extra = extrasEscolhidos().reduce((t, x) => t + Number(x.duracao_min || 0), 0);
    const fim = new Date(ini.getTime() + (Number($('#agDur').value || 0) + extra) * 60000);
    return [ini, fim];
  }

  // checar(): roda a cada mudança na janela (dia, hora, serviço, encaixe...)
  //   e mostra os avisos em amarelo/vermelho embaixo dos campos.
  //   ENCAIXE: se a chavinha "Encaixe" está ligada, o erro vermelho "Choca com"
  //   vira só um aviso amarelo "Encaixe junto com", e aí pode salvar.
  //   Se não está ligada e há choque, sugere ligar o Encaixe.
  //   Devolve: a lista de avisos (salvarAg usa para decidir se pode salvar).
  async function checar() {
    if (!$('#agData').value || !$('#agHora').value || !$('#agDur').value) return [];
    const [ini, fim] = lerHorario();
    if (isNaN(ini)) return [];
    const profId = (modo !== 'eu' && $('#agProfCol') && !$('#agProfCol').hidden) ? $('#agProf').value : null;
    let lista = await avisos(ini, fim, agEditando?.id, profId);
    infoExtras();
    if (modo !== 'eu' && $('#agEncaixe') && $('#agEncaixe').checked) lista = lista.map(a => a.tipo === 'erro' ? { tipo: 'aviso', txt: a.txt.replace('Choca com', 'Encaixe junto com') } : a);
    else if (lista.some(a => a.tipo === 'erro') && modo !== 'eu') lista.push({ tipo: 'aviso', txt: 'É um encaixe (ex.: mãe e filha)? Ligue "Encaixe" abaixo para marcar mesmo assim.' });
    $('#agAvisos').innerHTML = lista.map(a => `<div class="aviso-linha ${a.tipo}"><i class="bi ${a.tipo === 'erro' ? 'bi-x-octagon' : 'bi-exclamation-triangle'} me-1"></i>${esc(a.txt)}</div>`).join('');
    return lista;
  }

  // salvarAg(ev): roda quando ela toca em "Agendar" / "Salvar".
  //   Passo a passo:
  //     1. Confere tudo (duração, cliente, serviço, horário livre).
  //     2. Se a cliente é nova, cadastra (ou reaproveita se o WhatsApp já existe).
  //     3. Grava o agendamento (insert se é novo, update se está editando).
  //     4. Grava os serviços extras e os horários repetidos, se houver.
  //     5. Sinal pelo Pix ou confirmação no WhatsApp.
  //   ev.preventDefault() impede o navegador de recarregar a página ao
  //   enviar o formulário (comportamento padrão dos formulários).
  async function salvarAg(ev) {
    ev.preventDefault();
    const btn = $('#agSalvar');
    const dur = durAg ? durAg.get() : 0;
    if (dur < 5 || dur > D.DUR_MAX) return toast('Coloque a duração: de 5 minutos até 12 horas.', 'erro');
    if (modo === 'eu') return reservarParaMim(btn);
    if (!agCliente) return toast('Escolha ou cadastre a cliente.', 'erro');
    const servId = $('#agServ').value;
    const serv = servicos.find(s => s.id === servId);
    const servNome = serv ? serv.nome : $('#agServNome').value.trim() || (agEditando?.servico_nome || '');
    if (!servNome) return toast('Escolha o serviço.', 'erro');
    const [ini, fim] = lerHorario();
    if (isNaN(ini)) return toast('Confira o dia e o horário.', 'erro');
    const lista = await checar();
    const encaixe = $('#agEncaixe').checked;
    if (lista.some(a => a.tipo === 'erro')) return toast('Esse horário já está ocupado. Se for encaixe, ligue "Encaixe".', 'erro');
    const extras = agEditando ? [] : extrasEscolhidos();
    if ($$('#agExtras [data-extra]').some(sel => !sel.value)) return toast('Escolha o serviço extra (ou tire a linha).', 'erro');

    carregando(btn, true, 'Salvando...');
    try {
      // cliente nova: cria (ou reaproveita pelo WhatsApp)
      // POR QUÊ reaproveitar? Para não criar a mesma cliente duas vezes (e
      // perder o histórico dela) só porque digitaram o nome de outro jeito.
      // .maybeSingle() = "espero uma ou nenhuma linha".
      // .insert({...}).select(...).single() = grava e já devolve a linha criada (com o id).
      let cli = agCliente;
      if (cli.nova) {
        const nome = $('#agNovaNome').value.trim();
        const wa = D.foneLimpo($('#agNovaWa').value);
        if (!nome) throw new Error('Digite o nome da cliente.');
        let existente = null;
        if (wa) ({ data: existente } = await sb.from('clientes').select('id, nome, whatsapp').eq('empresa_id', APP.empresa.id).eq('whatsapp', wa).maybeSingle());
        if (existente) cli = existente;
        else {
          const { data, error } = await sb.from('clientes').insert({ empresa_id: APP.empresa.id, nome, whatsapp: wa || null, origem: 'balcao', nascimento: $('#agNovaNasc').value || null })
            .select('id, nome, whatsapp').single();
          if (error) throw error;
          cli = data;
        }
        agCliente = cli;
      }

      const fim1 = new Date(ini.getTime() + dur * 60000);   // fim do serviço principal (os extras vêm depois)
      // GRUPO_ID: quando há vários serviços, cada um vira UMA LINHA separada
      // na tabela agendamentos (um depois do outro). Para o sistema saber que
      // eles são da MESMA visita, todos recebem o mesmo grupo_id, um código
      // único sorteado por crypto.randomUUID(). Depois, ao concluir e cobrar,
      // o grupo_id permite somar tudo num total só e mandar um recibo só.
      const grupo = extras.length ? (crypto.randomUUID ? crypto.randomUUID() : null) : (agEditando ? agEditando.grupo_id : null);
      // "dados" = o pacote de informações do horário que vai para o banco.
      // Ex.: cliente Ana, "Design de sobrancelha", das 14h às 14h40, R$ 45,00.
      const dados = {
        empresa_id: APP.empresa.id, cliente_id: cli.id,
        servico_id: serv ? serv.id : null, servico_nome: servNome,
        profissional_id: (profAtivas().length && $('#agProfCol') && !$('#agProfCol').hidden) ? ($('#agProf').value || null) : null,
        inicio: ini.toISOString(), fim: fim1.toISOString(),
        preco: Number($('#agPreco').value || 0),
        observacoes: $('#agObs').value.trim() || null,
        encaixe, grupo_id: grupo,
      };
      // SINAL: um valor pago antes (pelo Pix) para garantir o horário e evitar
      // que a cliente falte sem avisar. Ex.: serviço de R$ 150 com sinal de R$ 30.
      // Regras: o sinal não pode passar do total, e se já foi pago não mexemos nele.
      // "sinal_ate" é o prazo: se ela não pagar até lá, o banco libera o horário
      // (a função 'expirar_sinais' faz isso). O prazo nunca passa do início do horário.
      // sinal (só no primeiro horário)
      const jaPago = !!(agEditando && agEditando.sinal_pago && Number(agEditando.sinal_valor) > 0);
      const sinalCampos = {};
      let sinalNovo = null;
      if (!jaPago) {
        const vSinal = Math.round(Number($('#agSinalValor').value || 0) * 100) / 100;
        if ($('#agSinal').checked && temPix()) {
          if (!(vSinal > 0)) throw new Error('Informe o valor do sinal.');
          const totalBloco = dados.preco + extras.reduce((t, x) => t + Number(x.preco || 0), 0);
          if (totalBloco > 0 && vSinal > totalBloco) throw new Error('O sinal não pode ser maior que o valor total.');
          const prazo = semPrazoAuto() ? 0 : Number($('#agSinalPrazo').value || 0);
          const mudou = !agEditando || Number(agEditando.sinal_valor || 0) !== vSinal || prazo > 0;
          sinalCampos.sinal_valor = vSinal;
          if (mudou) {
            sinalCampos.sinal_ate = prazo ? new Date(Math.min(Date.now() + prazo * 60000, ini.getTime())).toISOString() : null;
            sinalNovo = { valor: vSinal, ate: sinalCampos.sinal_ate };
          }
      // Desligou o sinal na edição: apagamos os campos do sinal antigo.
        } else if (agEditando && Number(agEditando.sinal_valor) > 0) {
          Object.assign(sinalCampos, { sinal_valor: null, sinal_ate: null, sinal_informado_em: null });
        }
      }
      // HORÁRIO FIXO (repetir): todos os horários da série ganham o mesmo serie_id,
      // assim depois dá para cancelar "este e os próximos" de uma vez só.
      const rep = agEditando ? '' : $('#agRepetir').value;
      const serie = rep ? (crypto.randomUUID ? crypto.randomUUID() : null) : null;
      // Editando = update (muda a linha que já existe). Novo = insert (cria a linha).
      // O "...dados" espalha os campos do objeto dentro do novo objeto.
      let r;
      if (agEditando) r = await sb.from('agendamentos').update({ ...dados, ...sinalCampos }).eq('id', agEditando.id).select('id, status, confirmar_token').single();
      else r = await sb.from('agendamentos').insert({ ...dados, ...sinalCampos, status: 'agendado', origem: 'balcao', serie_id: serie }).select('id, status, confirmar_token').single();
      if (r.error) throw r.error;

      // Ex.: Cílios às 14h (1h) + Sobrancelha: a sobrancelha começa às 15h.
      // Cada serviço extra vira uma linha com o MESMO grupo_id do principal.
      // serviços a mais para a mesma cliente: um depois do outro, no mesmo grupo
      let t = fim1;
      for (const x of extras) {
        const f = new Date(t.getTime() + Number(x.duracao_min || 60) * 60000);
        const { error: ex } = await sb.from('agendamentos').insert({ ...dados, servico_id: x.id, servico_nome: x.nome, preco: Number(x.preco || 0),
          inicio: t.toISOString(), fim: f.toISOString(), status: 'agendado', origem: 'balcao' });
        if (ex) throw ex;
        t = f;
      }
      const nomeTudo = [servNome, ...extras.map(x => x.nome)].join(' + ');
      const itensTudo = [{ nome: servNome, preco: dados.preco }, ...extras.map(x => ({ nome: x.nome, preco: Number(x.preco || 0) }))];

      // Ex.: toda semana (rep = 7) por 4 vezes: marca hoje e mais 3 semanas.
      // Se um dia já está ocupado (e não é encaixe), ele fica de fora e avisamos.
      // horário fixo: marca as próximas vezes (pula as que já estão ocupadas)
      const marcadas = [ini], puladas = [];
      if (rep) {
        const vezes = Number($('#agVezes').value || 4), dur = fim1 - ini;
        for (let k = 1; k < vezes; k++) {
          const d = proximaVez(ini, rep, k), f = new Date(d.getTime() + dur);
          const conf = await avisos(d, f);
          if (!encaixe && conf.some(x => x.tipo === 'erro')) { puladas.push(d); continue; }
          const { error: e2 } = await sb.from('agendamentos').insert({ ...dados, inicio: d.toISOString(), fim: f.toISOString(), status: 'agendado', origem: 'balcao', serie_id: serie });
          if (e2) puladas.push(d); else marcadas.push(d);
        }
      }

      // Tudo salvo: fecha a janela, mostra a mensagem de sucesso e
      // manda o calendário buscar os horários de novo (refetchEvents).
      bootstrap.Modal.getInstance('#mAg').hide();
      toast(agEditando ? 'Atendimento atualizado!' : rep ? `Horário fixo: ${marcadas.length} horário(s) marcados! 💖` : extras.length ? `${extras.length + 1} serviços agendados! 💖` : 'Agendado! 💖', 'ok');
      if (puladas.length) alert(`Estes dias já estavam ocupados e ficaram de fora:\n\n${puladas.map(d => '• ' + quando(d)).join('\n')}`);
      if (cal) cal.refetchEvents();
      if (sinalNovo) {
        // a mensagem do sinal já leva serviço, dia e horário
        enviarSinal({ id: r.data.id, valor: sinalNovo.valor, servico: nomeTudo, itens: itensTudo, inicio: ini, ate: sinalNovo.ate ? new Date(sinalNovo.ate) : null, cliente: cli });
      // Sem sinal: se pediu para avisar, abre o WhatsApp com a mensagem certa
      // (remarcação, horário fixo ou confirmação normal).
      } else if ($('#agAvisar').checked && cli.whatsapp) {
        // Confirmação pelo link (1.48): se o studio pede, a mensagem leva o
        // link e a cliente confirma sozinha (r.data traz o token do horário).
        window.open(linkWa(cli.whatsapp, agEditando ? msgRemarcacao(cli.nome, servNome, ini, r.data)
          : marcadas.length > 1 ? msgSerie(cli.nome, servNome, marcadas) : msgConfirmacao(cli.nome, itensTudo, ini, r.data)), '_blank');
      }
    // Se qualquer passo falhar, cai aqui e mostramos o erro em português.
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  }

  // ---------------------------------------------------------------
  //  MENSAGEM PARA AS CLIENTES DO DIA (1.61)
  // ---------------------------------------------------------------
  // Botão "Mensagem para as clientes do dia" no topo da Agenda.
  // Ela escolhe o dia e um modelo (lembrete, atraso, imprevisto ou livre),
  // e a lista mostra todas as clientes marcadas naquele dia. O WhatsApp não
  // deixa um link mandar para várias pessoas de uma vez, então funciona em
  // sequência: "Enviar para a próxima" abre o WhatsApp da próxima cliente
  // com o texto pronto; ela aperta a setinha, volta e toca de novo.
  // Lacunas: {nome} {hora} {servico} {dia} {studio}. Cada cliente recebe uma
  // mensagem só, com o primeiro horário dela no dia.
  // A profissional da equipe (login próprio) só enxerga as clientes dela: o banco garante.
  const AV_MODELOS = [
    { id: 'lembrete', nome: 'Lembrete do horário', txt: 'Oi, {nome}! 💖 Passando para lembrar do seu horário {dia} às *{hora}* ({servico}). Te espero!\n\n_{studio}_' },
    { id: 'atraso', nome: 'Estou atrasada', txt: 'Oi, {nome}! Tudo bem? Hoje estou com um pequeno atraso na agenda, de uns 15 a 20 minutos. Se precisar, me avisa por aqui. Obrigada pela compreensão 💖\n\n_{studio}_' },
    { id: 'imprevisto', nome: 'Imprevisto: preciso remarcar', txt: 'Oi, {nome}! Tive um imprevisto e vou precisar remarcar o seu horário de {dia} às {hora}. Me responde aqui para escolhermos um novo horário? Desculpa o transtorno 💖\n\n_{studio}_' },
    { id: 'livre', nome: 'Mensagem livre', txt: 'Oi, {nome}! \n\n_{studio}_' }
  ];
  async function avisarDia(dataBase) {
    const el0 = document.getElementById('mAvisar'); if (el0) { bootstrap.Modal.getInstance(el0)?.dispose(); el0.remove(); }
    const equipe = !APP.membro && profAtivas().length >= 2;
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mAvisar" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-whatsapp me-1" style="color:var(--rose)"></i>Mensagem para as clientes do dia</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="row g-2">
          <div class="col-${equipe ? 6 : 12}"><label class="form-label" for="avDia">Dia</label><input class="form-control" type="date" id="avDia" value="${isoLocal(dataBase)}"></div>
          ${equipe ? `<div class="col-6"><label class="form-label" for="avProf">Profissional</label><select class="form-select" id="avProf"><option value="">Todas</option>${profAtivas().map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></div>` : ''}
          <div class="col-12"><label class="form-label" for="avModelo">Modelo</label><select class="form-select" id="avModelo">${AV_MODELOS.map(m => `<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</select></div>
          <div class="col-12"><label class="form-label" for="avTexto">Mensagem</label>
            <textarea class="form-control" id="avTexto" rows="5" maxlength="1000"></textarea>
            <div class="muted small mt-1">Lacunas: <b>{nome}</b> (primeiro nome) · <b>{hora}</b> · <b>{servico}</b> · <b>{dia}</b> · <b>{studio}</b></div></div>
          <div class="col-12"><div class="muted small mb-1">Como fica para a primeira cliente:</div><div class="av-prev" id="avPrev"></div></div>
        </div>
        <hr>
        <div class="d-flex align-items-center justify-content-between gap-2 mb-2 flex-wrap">
          <div class="fw-600" id="avResumo">Carregando...</div>
          <a class="btn btn-wa btn-sm d-none" id="avProxima" target="_blank" rel="noopener" href="#"><i class="bi bi-send me-1"></i>Enviar para a próxima</a>
        </div>
        <div class="av-lista" id="avLista"></div>
        <div class="muted small mt-2">O WhatsApp abre com a mensagem pronta: aperte a setinha para enviar e volte aqui para a próxima.</div>
      </div>
    </div></div></div>`);
    let clientes = [], feitos = new Set();
    const modelo = () => AV_MODELOS.find(m => m.id === $('#avModelo').value) || AV_MODELOS[0];
    $('#avTexto').value = modelo().txt;
    const diaTxt = (d) => {
      const h = isoLocal(new Date()), am = isoLocal(new Date(Date.now() + 86400000));
      return isoLocal(d) === h ? 'hoje' : isoLocal(d) === am ? 'amanhã' : 'no dia ' + new Date(d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    };
    const textoPara = (c) => $('#avTexto').value
      .replace(/\{nome\}/g, pn(c.nome)).replace(/\{hora\}/g, horaBR(c.inicio)).replace(/\{servico\}/g, c.servicos.join(' + '))
      .replace(/\{dia\}/g, diaTxt(c.inicio)).replace(/\{studio\}/g, APP.empresa.nome || '');
    const proxima = () => clientes.find(c => c.whatsapp && !feitos.has(c.id));
    function desenhar() {
      const comWa = clientes.filter(c => c.whatsapp);
      $('#avPrev').textContent = clientes[0] ? textoPara(clientes[0]) : textoPara({ nome: 'Maria', inicio: new Date(), servicos: ['Serviço'] });
      $('#avResumo').textContent = !clientes.length ? 'Nenhuma cliente marcada neste dia.'
        : `${clientes.length} cliente${clientes.length > 1 ? 's' : ''} · ${feitos.size} de ${comWa.length} enviada${comWa.length > 1 ? 's' : ''}`;
      $('#avLista').innerHTML = clientes.map(c => `
        <div class="av-item ${feitos.has(c.id) ? 'feito' : ''}">
          <div class="av-i"><b>${esc(c.nome)}</b><span class="muted small">${horaBR(c.inicio)} · ${esc(c.servicos.join(' + '))}</span></div>
          ${!c.whatsapp ? '<span class="muted small">sem WhatsApp</span>'
            : feitos.has(c.id) ? '<span class="av-ok small fw-600"><i class="bi bi-check2-circle me-1"></i>enviada</span>'
            : `<a class="btn btn-wa btn-sm" data-av="${esc(c.id)}" target="_blank" rel="noopener" href="${esc(linkWa(c.whatsapp, textoPara(c)))}"><i class="bi bi-whatsapp"></i> Enviar</a>`}
        </div>`).join('');
      const p = proxima(), b = $('#avProxima');
      b.classList.toggle('d-none', !p);
      if (p) { b.href = linkWa(p.whatsapp, textoPara(p)); b.dataset.av = p.id; b.innerHTML = `<i class="bi bi-send me-1"></i>Enviar para a próxima (${pn(p.nome)})`; }
    }
    // o link abre o WhatsApp; logo depois marcamos como enviada e passamos para a próxima
    $('#mAvisar').addEventListener('click', (ev) => {
      const a = ev.target.closest('a[data-av]'); if (!a) return;
      const id = a.dataset.av;
      setTimeout(() => { feitos.add(id); desenhar(); }, 300);
    });
    async function carregar() {
      $('#avResumo').textContent = 'Carregando...'; $('#avLista').innerHTML = ''; feitos = new Set();
      const dia = $('#avDia').value; if (!dia) return;
      const ini = new Date(dia + 'T00:00:00'), fim = new Date(ini.getTime() + 86400000);
      let q = sb.from('agendamentos').select('id, inicio, servico_nome, profissional_id, cliente_id, clientes(nome, whatsapp)')
        .eq('empresa_id', APP.empresa.id).in('status', ['agendado', 'confirmado'])
        .gte('inicio', ini.toISOString()).lt('inicio', fim.toISOString()).order('inicio');
      if ($('#avProf') && $('#avProf').value) q = q.eq('profissional_id', $('#avProf').value);
      const { data, error } = await q;
      if (error) { $('#avResumo').textContent = 'Não consegui carregar: ' + erroPt(error); return; }
      // junta os horários da mesma cliente: uma mensagem por cliente, com o primeiro horário
      const por = new Map();
      (data || []).forEach(a => {
        if (!a.cliente_id || !a.clientes) return;
        const c = por.get(a.cliente_id);
        if (c) { if (a.servico_nome && !c.servicos.includes(a.servico_nome)) c.servicos.push(a.servico_nome); return; }
        por.set(a.cliente_id, { id: a.cliente_id, nome: a.clientes.nome || 'Cliente', whatsapp: a.clientes.whatsapp || '', inicio: new Date(a.inicio), servicos: a.servico_nome ? [a.servico_nome] : [] });
      });
      clientes = [...por.values()];
      desenhar();
    }
    $('#avModelo').onchange = () => { $('#avTexto').value = modelo().txt; desenhar(); };
    $('#avTexto').oninput = desenhar;
    $('#avDia').onchange = carregar;
    if ($('#avProf')) $('#avProf').onchange = carregar;
    bootstrap.Modal.getOrCreateInstance('#mAvisar').show();
    await carregar();
  }

  // ---------------------------------------------------------------
  //  mensagens prontas (no Lote 4 saem sozinhas pelo robô)
  // ---------------------------------------------------------------
  // quando(d): escreve a data do jeito que a gente fala.
  // Ex.: "hoje, às 14:00", "amanhã, às 09:30" ou "sexta-feira, 24/10, às 10:00".
  const quando = (d) => {
    d = new Date(d);
    const hoje = isoLocal(new Date()), amanha = isoLocal(new Date(Date.now() + 86400000));
    const dia = isoLocal(d) === hoje ? 'hoje' : isoLocal(d) === amanha ? 'amanhã'
      : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    return `${dia}, às ${horaBR(d)}`;
  };
  // pn = primeiro nome. Ex.: "Maria Clara Souza" -> "Maria". Fica mais carinhoso.
  const pn = (n) => (n || '').split(' ')[0];
  const endereco = () => APP.empresa.endereco ? `\n📍 ${APP.empresa.endereco}` : '';
  // ficha do agendamento: nome, data, hora, profissional, serviço(s) com o total somado e endereço
  // itens = [{ nome, preco }] (vários serviços da mesma cliente entram juntos)
  function fichaAgendamento(nome, itens, d) {
    d = new Date(d);
    const lista = (Array.isArray(itens) ? itens : [{ nome: itens, preco: 0 }]).filter(x => x && x.nome);
    const total = lista.reduce((t, x) => t + Math.max(0, Number(x.preco || 0)), 0);
    const prof = String(APP.empresa.profissional || '').split(' · ')[0].trim();
    const data = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const semana = d.toLocaleDateString('pt-BR', { weekday: 'long' });
    const L = [`*Nome:* ${nome || ''}`, `*Data:* ${data} (${semana})`, `*Hora:* ${horaBR(d)}`];
    if (prof) L.push(`*Profissional:* ${prof}`);
    if (lista.length > 1) {
      L.push('*Serviços:*');
      lista.forEach(x => L.push(`• ${x.nome}${Number(x.preco) > 0 ? ` · ${moeda(x.preco)}` : ''}`));
      if (total > 0) L.push(`*Total:* ${moeda(total)}`);
    } else if (lista.length) {
      L.push(`*Serviço:* ${lista[0].nome}`);
      if (total > 0) L.push(`*Valor:* ${moeda(total)}`);
    }
    if (APP.empresa.endereco) L.push(`*Endereço:* ${APP.empresa.endereco}`);
    return L.join('\n');
  }
  // Ex.: tolerância 15 min, horário às 14h: às 14h20 a agenda mostra
  // "está 20 min atrasada" e o botão "Cancelar por atraso".
  // tolerância de atraso (1.36): minutos que a profissional espera a cliente (0 = não usa)
  const tolMin = () => Math.max(0, Number(APP.empresa.tolerancia_atraso || 0));
  const linhaTol = () => tolMin() ? `\n\n⏰ Tolerância de *${tolMin()} min* de atraso. Depois disso, o horário precisa ser reagendado.` : '';
  const atrasoDe = (a) => {   // minutos de atraso depois da tolerância (null = ainda não passou)
    if (!tolMin() || !['agendado', 'confirmado'].includes(a.status)) return null;
    const ini = new Date(a.inicio).getTime(), agora = Date.now();
    if (agora < ini + tolMin() * 60000 || agora > new Date(a.fim || ini).getTime() + 2 * 3600000) return null;
    return Math.floor((agora - ini) / 60000);
  };
  // A partir daqui, cada "msg..." é uma função que monta o texto pronto do WhatsApp.
  // Os *asteriscos* deixam a palavra em negrito no WhatsApp.
  const msgAtraso = (nome, serv, d) =>
    `Oi, ${pn(nome)}! Te esperamos até as *${horaBR(new Date(new Date(d).getTime() + tolMin() * 60000))}* (tolerância de ${tolMin()} min) para o seu horário de *${serv}*, mas como você não chegou, precisei liberar a agenda para não atrasar as próximas clientes.\n\nVamos reagendar? 💖 Escolha um novo horário aqui:\n${APP.linkAgendamento()}\n\n_${APP.empresa.nome}_`;
  // CONFIRMAÇÃO PELO LINK (1.48): com "Pedir para a cliente confirmar pelo
  // link" ligado (Horários), as mensagens de um horário ainda "agendado"
  // levam um link com o confirmar_token daquele horário. A cliente toca em
  // "Confirmar" e a agenda muda para Confirmado sozinha.
  // Ex. de link: https://.../ana#cf/<id do atendimento>/<token>
  const linkConfirmar = (a) => APP.empresa.pedir_confirmacao && a && a.status === 'agendado' && a.confirmar_token
    ? `${APP.linkAgendamento()}#cf/${a.id}/${a.confirmar_token}` : '';
  const pedirConf = (a, padrao) => linkConfirmar(a) ? `👉 Toque aqui para *confirmar*:\n${linkConfirmar(a)}` : padrao;
  // ORIENTAÇÕES DO PROCEDIMENTO (1.53): o texto do serviço (Serviços ou Painel
  // Cabelo) vai junto na confirmação e no lembrete. Ex.: "Não lave o cabelo por 72 horas".
  const linhaOrient = (a) => {
    const id = a && (a.servico_id || (Array.isArray(a) && a[0] && a[0].servico_id));
    const s = id && servicos.find(x => x.id === id);
    const txt = s && String(s.orientacoes || '').trim();
    return txt ? `\n\n📋 *Orientações para o seu ${s.nome}:*\n${txt}` : '';
  };
  const msgConfirmacao = (nome, itens, d, a) =>
    `Oi, ${pn(nome)}! ✨ Seu horário está agendado:\n\n${fichaAgendamento(nome, itens, d)}${linhaTol()}${linhaOrient(a)}\n\n${pedirConf(a, 'Você *confirma*? 💖')}\n_${APP.empresa.nome}_`;
  const msgSerie = (nome, serv, datas) =>
    `Oi, ${pn(nome)}! ✨ Seu horário fixo de *${serv}* está marcado:\n\n${datas.map(d => `📅 ${new Date(d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '')} às ${horaBR(d)}`).join('\n')}${endereco()}\n\nQualquer imprevisto, me avise por aqui. 💖\n_${APP.empresa.nome}_`;
  // próxima vez do horário fixo: a cada N dias ou todo mês no mesmo dia (31 vira o último dia do mês)
  function proximaVez(ini, rep, k) {
    if (rep !== 'm') { const d = new Date(ini); d.setDate(d.getDate() + Number(rep) * k); return d; }   // mantém a mesma hora local
    const d = new Date(ini); const dia = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + k);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }
  // Lembrete e aviso de remarcação: textos curtos, com o dia escrito por quando().
  const msgLembrete = (nome, serv, d, a) =>
    `Oi, ${pn(nome)}! Passando para lembrar do seu horário de *${serv}* ${quando(d)}. ${linkConfirmar(a) ? `😊\n\n${pedirConf(a)}` : 'Posso confirmar? 😊'}${linhaTol()}${linhaOrient(a)}`;
  const msgRemarcacao = (nome, serv, d, a) =>
    `Oi, ${pn(nome)}! Seu horário de *${serv}* foi remarcado para *${quando(d)}*. ${linkConfirmar(a) ? `\n\n${pedirConf(a)}` : 'Fica bom para você? 💖'}`;
  // PEDIR AVALIAÇÃO: só funciona se o plano tem a vitrine (o link público),
  // se o atendimento está concluído e se ele tem um avaliar_token.
  // POR QUÊ o token? É uma "senha" única daquele atendimento, criada pelo banco.
  // Com ele no link, a cliente avalia sem fazer login, e ninguém consegue
  // avaliar um atendimento que não é dela (sem o token certo, não entra).
  // Ex. de link: https://.../agendar#av/<id do atendimento>/<token>
  // avaliação em 1 toque: link do atendimento, a cliente avalia sem entrar na conta
  const podeAvaliar = (a) => APP.temRecurso('vitrine') && a && a.status === 'concluido' && a.avaliar_token;
  const linkAvaliar = (a) => `${APP.linkAgendamento()}#av/${a.id}/${a.avaliar_token}`;
  const msgAvaliar = (nome, a) =>
    `Oi, ${pn(nome)}! Obrigada pela visita 💖 Me conta como foi seu atendimento? É só tocar nas estrelinhas (leva 10 segundos):\n${linkAvaliar(a)}`;
  // Agradecimento depois da visita, com o Instagram do studio (se tiver).
  const msgPos = (nome) =>
    `Oi, ${pn(nome)}! Obrigada pela visita hoje 💖 Espero que tenha amado o resultado! Se puder, me marca no Instagram${APP.empresa.instagram ? ' @' + APP.empresa.instagram : ''} ✨`;

  // ---------------------------------------------------------------
  //  ARRASTAR PARA REMARCAR
  // ---------------------------------------------------------------
  // Chamada pelo FullCalendar (eventDrop/eventResize) quando a profissional
  // ARRASTA um horário para outro lugar. "info.event" já vem com o novo início/fim.
  // Ex.: arrastou a Ana de 14h para 16h -> confere se 16h está livre, pergunta
  // "Remarcar Ana para hoje, às 16:00?" e, se sim, grava no banco.
  // info.revert() = desfaz o arraste (o horário volta para onde estava),
  // usado quando há conflito, quando ela diz "não" ou quando dá erro.
  async function remarcarArrastando(info) {
    const ev = info.event;
    const lista = await avisos(ev.start, ev.end, ev.id);
    if (lista.some(a => a.tipo === 'erro')) { info.revert(); return toast('Esse horário já está ocupado.', 'erro'); }
    const aviso = lista.length ? `\n\n⚠️ ${lista.map(a => a.txt).join('\n⚠️ ')}` : '';
    if (!confirm(`Remarcar ${ev.extendedProps.cliente || 'cliente'} para ${quando(ev.start)}${info.event.end ? ' (até ' + horaBR(ev.end) + ')' : ''}?${aviso}`)) { info.revert(); return; }
    const { error } = await sb.from('agendamentos').update({ inicio: ev.start.toISOString(), fim: ev.end.toISOString() }).eq('id', ev.id);
    if (error) { info.revert(); return toast(erroPt(error), 'erro'); }
    toast('Remarcado!', 'ok');
    // Abre o detalhe já com o botão "Avisar" a cliente da remarcação.
    abrirDetalhe(ev.id, { remarcado: true });
  }

  // ---------------------------------------------------------------
  //  DETALHES DO ATENDIMENTO
  // ---------------------------------------------------------------
  // Cria (uma vez só) a "casca" da janela de detalhes. O conteúdo é
  // preenchido depois, em abrirDetalhe, toda vez que abre um horário.
  function modalDet() {
    if ($('#mDet')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mDet" tabindex="-1">
      <div class="modal-dialog modal-dialog-scrollable"><div class="modal-content" id="detConteudo"></div></div>
    </div>`);
  }

  // abrirDetalhe(id): abre a janela de um horário quando tocam nele.
  // Mostra cliente, serviço, dia, valor, sinal e os botões de ação, que mudam
  // conforme o status. Ex.: "agendado" mostra Confirmar / Iniciar / Concluir;
  // "concluido" mostra Recibo / Pedir avaliação / Desfazer conclusão.
  // opc.remarcado = true quando acabou de arrastar (mostra o aviso "Remarcado!").
  async function abrirDetalhe(id, opc = {}) {
    modalDet();
    // Busca o horário com os dados da cliente e a categoria do serviço juntos
    // (o "clientes(...)" dentro do select puxa a tabela ligada).
    const { data: a, error } = await sb.from('agendamentos')
      .select('*, clientes(nome, whatsapp), servicos(categoria)').eq('id', id).single();
    if (error) return toast(erroPt(error), 'erro');
    // vários serviços da mesma cliente (mesmo grupo): mostra todos e o total
    let grupo = [];
      // Pega os OUTROS serviços do mesmo grupo (menos este), sem os cancelados.
    if (a.grupo_id) {
      const { data: g } = await sb.from('agendamentos').select('id, servico_nome, preco, desconto, status, inicio')
        .eq('grupo_id', a.grupo_id).neq('id', a.id).not('status', 'in', '(cancelado,faltou)').order('inicio');
      grupo = g || [];
    }
    // outrosAbertos = serviços do grupo que ainda não foram concluídos.
    // somaOutros() soma o valor deles (preço menos desconto) para o total do grupo.
    // Ex.: este é Cílios R$ 150 e falta Sobrancelha R$ 45 -> total R$ 195.
    const outrosAbertos = grupo.filter(x => x.status !== 'concluido');
    const somaOutros = () => outrosAbertos.reduce((t, x) => t + Number(x.preco || 0) - Number(x.desconto || 0), 0);
    const cat = CATEGORIAS[a.servicos?.categoria] || CATEGORIAS.outros;
    const st = STATUS[a.status];
    const cli = a.clientes || {};
    // valor = o que a cliente paga por ESTE serviço (preço menos desconto).
    // ativo = o horário ainda vai acontecer ou está acontecendo (pode mexer).
    const valor = Number(a.preco) - Number(a.desconto || 0);
    const ini = new Date(a.inicio), fim = new Date(a.fim);
    const ativo = ['agendado', 'confirmado', 'em_atendimento'].includes(a.status);
    const FORMA = Object.fromEntries(FORMAS.map(f => [f[0], f[1]]));
    // blocoTodo = todos os serviços da visita em ordem de horário; usado para a
    // mensagem de confirmação sair com a lista completa e o total.
    // todos os serviços do atendimento (vários serviços = valor somado na mensagem)
    const blocoTodo = [a, ...grupo].sort((x, y) => new Date(x.inicio) - new Date(y.inicio));
    const itensTodo = blocoTodo.map(x => ({ nome: x.servico_nome, preco: Number(x.preco || 0) - Number(x.desconto || 0) }));
    const iniTodo = new Date(blocoTodo[0].inicio);

    // b(...) é um atalho que monta o HTML de um botão de ação.
    // O data-acao diz qual ação ele faz (lido mais abaixo, no "onclick").
    const b = (acao, cls, ic, txt) => `<button class="btn ${cls}" data-acao="${acao}"><i class="bi ${ic} me-1"></i>${txt}</button>`;
    // Faixa do SINAL: verde se já foi recebido (mostra quanto falta pagar no dia),
    // amarela se está esperando o Pix (botões "Recebi" e "Enviar Pix").
    const sinal = Number(a.sinal_valor || 0);
    let sinalHtml = '';
    if (sinal > 0) {
      if (a.sinal_pago) sinalHtml = `<div class="sinal-det ok"><i class="bi bi-shield-check" style="color:var(--ok)"></i><div class="flex-grow-1"><b>Sinal de ${moeda(sinal)} recebido</b>
        <div class="small muted">Falta receber ${moeda(Math.max(0, valor + somaOutros() - sinal))} no atendimento</div></div>
        ${ativo ? '<button class="btn btn-link btn-sm text-decoration-none" data-acao="sinal_nao">Desfazer</button>' : ''}</div>`;
      else if (ativo) sinalHtml = `<div class="sinal-det"><i class="bi bi-hourglass-split" style="color:#B7791F"></i><div class="flex-grow-1">
        <b>Sinal de ${moeda(sinal)} ${a.sinal_informado_em ? 'informado pela cliente' : 'aguardando pagamento'}</b>
        <div class="small muted">${a.sinal_informado_em ? 'Confira no app do banco se o Pix caiu.' : a.sinal_ate ? `Se não pagar até ${horaBR(new Date(a.sinal_ate))} de ${new Date(a.sinal_ate).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, o horário é liberado.` : 'Ela escolheu pagar o sinal pelo Pix.'}</div></div>
        <div class="d-flex flex-column gap-1"><button class="btn btn-rose btn-sm text-nowrap" data-acao="sinal_ok"><i class="bi bi-check2 me-1"></i>Recebi</button>
        ${temPix() ? '<button class="btn btn-soft btn-sm text-nowrap" data-acao="sinal_enviar"><i class="bi bi-qr-code me-1"></i>Enviar Pix</button>' : ''}</div></div>`;
    }
    // Botões de ação conforme o status (o "caminho" do atendimento):
    // agendado -> confirmado -> em_atendimento -> concluido.
    let acoes = '';
    if (a.status === 'agendado') acoes = b('confirmado', 'btn-soft', 'bi-check2-circle', 'Confirmar') + b('em_atendimento', 'btn-soft', 'bi-play-circle', 'Iniciar') + b('concluir', 'btn-rose', 'bi-check2-all', 'Concluir');
    if (a.status === 'confirmado') acoes = b('em_atendimento', 'btn-soft', 'bi-play-circle', 'Iniciar') + b('concluir', 'btn-rose', 'bi-check2-all', 'Concluir');
    if (a.status === 'em_atendimento') acoes = b('concluir', 'btn-rose w-100', 'bi-check2-all', 'Concluir atendimento');
      // Concluído: Recibo, Ficha técnica, Retorno (cabelo com química que pede
      // volta, ex.: lavagem depois de 72h) e Pedir avaliação.
    if (a.status === 'concluido') {
      const sq = servicos.find(x => x.id === a.servico_id), cab = window.CABELO && APP.temRecurso('cabelo') && APP.temArea('cabelo') && sq && sq.retorno_horas;
      acoes = b('recibo', 'btn-soft', 'bi-receipt', 'Recibo') + (window.FICHA_TEC && FICHA_TEC.disponivel(APP) ? b('formula', 'btn-soft', 'bi-clipboard2-pulse', a.ficha || a.ficha_tecnica ? 'Ficha técnica ✓' : 'Ficha técnica') : '')
        + (cab ? b('retorno', 'btn-soft', 'bi-droplet', 'Retorno') : '')
        + (podeAvaliar(a) && cli.whatsapp ? b('avaliar', 'btn-soft', 'bi-star', 'Pedir avaliação') : '') + b('desfazer', 'btn-ghost', 'bi-arrow-counterclockwise', 'Desfazer conclusão');
    }
    // Cancelado ou faltou: só aparece "Reativar" (volta para agendado).
    if (['cancelado', 'faltou'].includes(a.status)) acoes = b('agendado', 'btn-soft', 'bi-arrow-counterclockwise', 'Reativar');
    // Cancelado pelo sistema porque o sinal venceu: explica o motivo.
    if (a.status === 'cancelado' && a.cancelado_por === 'sinal') sinalHtml = `<div class="sinal-det"><i class="bi bi-hourglass-bottom" style="color:#B7791F"></i><div class="flex-grow-1">
        <b>Cancelado sozinho: o sinal não foi marcado como pago no prazo</b>
        <div class="small muted">Se a cliente vem mesmo, toque em "Reativar". O horário volta sem prazo e não é cancelado de novo.</div></div></div>`;

    // Menu do WhatsApp com as mensagens prontas (só se a cliente tem número).
    const wa = cli.whatsapp ? `
      <div class="dropdown">
        <button class="btn btn-wa w-100" data-bs-toggle="dropdown"><i class="bi bi-whatsapp me-1"></i> Mensagem para ${esc(pn(cli.nome))}</button>
        <ul class="dropdown-menu w-100 shadow border-0" style="border-radius:16px">
          <li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgConfirmacao(cli.nome, itensTodo, iniTodo, a))}">${linkConfirmar(a) ? 'Pedir confirmação (com link)' : 'Confirmação do horário'}</a></li>
          <li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgLembrete(cli.nome, a.servico_nome, ini, a))}">Lembrete</a></li>
          <li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgRemarcacao(cli.nome, a.servico_nome, ini, a))}">Aviso de remarcação</a></li>
          <li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgPos(cli.nome))}">Agradecimento (pós)</a></li>
          ${podeAvaliar(a) ? `<li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgAvaliar(cli.nome, a))}">⭐ Pedir avaliação</a></li>` : ''}
          <li><a class="dropdown-item" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp)}">Conversa em branco</a></li>
        </ul>
      </div>` : '';

    // Aqui montamos TODA a janela de detalhes de uma vez (um HTML grande entre crases).
    // Partes importantes dentro dele:
    //   - faixa de atraso (se passou da tolerância);
    //   - linhas com serviço, dia, horário, valor e se foi pago;
    //   - quadro "Atendimento com N serviços" com o TOTAL do grupo;
    //   - área "detConcluir" (escondida): forma de pagamento, valor, desconto,
    //     pacote, clube, vale-presente e o botão Concluir;
    //   - rodapé com Remarcar/editar, Ficha, Senha do link, Faltou, Cancelar e Excluir.
    $('#detConteudo').innerHTML = `
      <div class="modal-header align-items-start">
        <div class="d-flex gap-3 align-items-center">
          <div class="det-ic" style="background:${cat.cor}"><i class="bi ${cat.icone}"></i></div>
          <div><h5 class="modal-title mb-0">${esc(cli.nome || 'Cliente')}</h5>
            <span class="selo ${a.status} mt-1"><i class="bi ${st.icone}"></i>${st.nome}</span>
            ${a.origem === 'link' ? '<span class="selo agendado mt-1 ms-1"><i class="bi bi-link-45deg"></i>Pelo link</span>' : ''}
            ${a.status === 'confirmado' && a.confirmado_por === 'cliente' ? '<span class="selo confirmado mt-1 ms-1"><i class="bi bi-hand-thumbs-up"></i>A cliente confirmou</span>' : ''}
            ${a.serie_id ? '<span class="selo agendado mt-1 ms-1"><i class="bi bi-arrow-repeat"></i>Horário fixo</span>' : ''}
            ${a.encaixe ? '<span class="selo confirmado mt-1 ms-1"><i class="bi bi-box-arrow-in-down-right"></i>Encaixe</span>' : ''}
            ${a.grupo_id ? '<span class="selo agendado mt-1 ms-1"><i class="bi bi-collection"></i>Vários serviços</span>' : ''}</div>
        </div>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
      </div>
      <div class="modal-body">
        ${atrasoDe(a) != null ? `<div class="faixa bad atraso-det py-2"><i class="bi bi-alarm ic"></i><div class="txt"><b>${esc(pn(cli.nome) || 'A cliente')} está ${atrasoDe(a)} min atrasada</b><br>
          <span class="small">Passou da sua tolerância de ${tolMin()} min.</span></div>
          <button class="btn btn-sm btn-danger text-nowrap" data-acao="atraso"><i class="bi bi-x-circle me-1"></i>Cancelar por atraso</button></div>` : ''}
        ${opc.remarcado && cli.whatsapp ? `<div class="faixa py-2"><i class="bi bi-arrow-repeat ic"></i><div class="txt"><b>Remarcado!</b> Avise a cliente:</div>
          <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, msgRemarcacao(cli.nome, a.servico_nome, ini))}"><i class="bi bi-whatsapp"></i> Avisar</a></div>` : ''}
        <div class="det-linhas">
          <div><i class="bi bi-magic"></i><span>${esc(a.servico_nome)}</span></div>
          <div><i class="bi bi-calendar3"></i><span>${ini.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</span></div>
          <div><i class="bi bi-clock"></i><span>${horaBR(ini)} às ${horaBR(fim)} · ${duracaoTxt(Math.round((fim - ini) / 60000))}</span></div>
          <div><i class="bi bi-cash-coin"></i><span>${moeda(valor)}${a.desconto > 0 ? ` <span class="muted small">(desconto ${moeda(a.desconto)})</span>` : ''}
            ${a.status === 'concluido' ? (a.pago ? ` · <b style="color:var(--ok)">pago ${FORMA[a.forma_pagamento] ? 'no ' + FORMA[a.forma_pagamento] : ''}</b>` : ' · <b class="text-danger">não pago</b>') : ''}</span></div>
          ${cli.whatsapp ? `<div><i class="bi bi-whatsapp"></i><span>${foneBonito(cli.whatsapp)}</span></div>` : ''}
          ${a.observacoes ? `<div><i class="bi bi-chat-left-text"></i><span>${esc(a.observacoes)}</span></div>` : ''}
        </div>
        ${grupo.length ? `<div class="grupo-det"><div class="fw-600 small mb-1" style="color:var(--plum)"><i class="bi bi-collection me-1"></i>Atendimento com ${grupo.length + 1} serviços</div>
          ${[a, ...grupo].sort((x, y) => new Date(x.inicio) - new Date(y.inicio)).map(x => `<div class="d-flex justify-content-between small"><span>${horaBR(x.inicio)} · ${esc(x.servico_nome)}${x.id === a.id ? ' <b>(este)</b>' : ''}${x.status === 'concluido' ? ' ✓' : ''}</span><span>${moeda(Number(x.preco || 0) - Number(x.desconto || 0))}</span></div>`).join('')}
          <div class="d-flex justify-content-between fw-600 mt-1 pt-1 border-top"><span>Total</span><span>${moeda(valor + grupo.reduce((t, x) => t + Number(x.preco || 0) - Number(x.desconto || 0), 0))}</span></div></div>` : ''}
        ${window.FICHA_TEC && FICHA_TEC.disponivel(APP) && a.status === 'concluido' ? FICHA_TEC.resumoHtml(a) : ''}
        <div id="detUltFicha"></div>
        ${sinalHtml}
        ${!sinal && ativo && temPix() ? `<div class="sinal-det"><i class="bi bi-qr-code" style="color:var(--rose)"></i><div class="flex-grow-1 small">Quer garantir este horário com um sinal?</div>
          <button class="btn btn-soft btn-sm text-nowrap" data-acao="sinal_cobrar">Cobrar sinal</button></div>` : ''}

        <div id="detConcluir" class="d-none">
          <hr>
          <div class="fw-600 mb-2" style="color:var(--plum)">Como a cliente pagou?</div>
          <div class="formas mb-3" id="detFormas">${FORMAS.map(([k, n, ic]) => `<button type="button" data-f="${k}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div>
          <div class="row g-2">
            <div class="col-6"><label class="form-label">Valor do serviço</label><input class="form-control" type="number" id="detPreco" min="0" step="0.01" value="${Number(a.preco).toFixed(2)}"></div>
            <div class="col-6"><label class="form-label">Desconto</label><input class="form-control" type="number" id="detDesc" min="0" step="0.01" value="${Number(a.desconto || 0).toFixed(2)}"></div>
          </div>
          ${a.sinal_pago && sinal > 0 ? `<div class="small mt-2" style="color:var(--ok)"><i class="bi bi-shield-check me-1"></i>Sinal de ${moeda(sinal)} já recebido: cobre agora só <b id="detFalta">${moeda(Math.max(0, valor - sinal))}</b></div>` : ''}
          <div id="detVales" class="mt-2"></div>
          <div id="detPacote" class="mt-2"></div>
          <div id="detClube" class="mt-2"></div>
          <div class="input-group input-group-sm mt-2" style="max-width:340px">
            <span class="input-group-text"><i class="bi bi-gift"></i></span>
            <input class="form-control text-uppercase" id="detPresCod" maxlength="8" placeholder="Código de vale-presente">
            <button class="btn btn-soft" type="button" id="detPresOk">Aplicar</button></div>
          <div id="detPresInfo" class="small mt-1"></div>
          ${outrosAbertos.length ? `<div class="form-check form-switch mt-2"><input class="form-check-input" type="checkbox" id="detJuntos" checked>
            <label class="form-check-label" for="detJuntos">Concluir junto: ${outrosAbertos.map(x => `${esc(x.servico_nome)} (${moeda(Number(x.preco || 0) - Number(x.desconto || 0))})`).join(' + ')}</label></div>` : ''}
          <div class="form-check form-switch mt-2"><input class="form-check-input" type="checkbox" id="detPago" checked><label class="form-check-label" for="detPago">Já recebi</label></div>
          <div class="d-flex justify-content-between align-items-center mt-3">
            <div>Total: <b id="detTotal" style="color:var(--plum);font-size:1.15rem">${moeda(valor)}</b></div>
            <button class="btn btn-rose" id="detConfirmarConc"><i class="bi bi-check2-all me-1"></i>Concluir</button>
          </div>
        </div>

        <div class="det-acoes mt-3" id="detAcoes">${acoes}</div>
        <div class="mt-2">${wa}</div>
      </div>
      <div class="modal-footer justify-content-between">
        <div class="d-flex gap-1">
          ${ativo ? '<button class="btn btn-link btn-sm text-decoration-none" data-acao="editar"><i class="bi bi-pencil me-1"></i>Remarcar/editar</button>' : ''}
          ${a.cliente_id ? '<button class="btn btn-link btn-sm text-decoration-none" data-acao="ficha"><i class="bi bi-person-vcard me-1"></i>Ficha</button>' : ''}
          ${a.cliente_id ? '<button class="btn btn-link btn-sm text-decoration-none" data-acao="senha" title="Senha da cliente no link de agendamento"><i class="bi bi-key me-1"></i>Senha do link</button>' : ''}
        </div>
        <div class="d-flex gap-1">
          ${ativo && a.serie_id ? '<button class="btn btn-link btn-sm text-decoration-none text-danger" data-acao="cancelar_serie" title="Cancela este e os próximos do horário fixo">Cancelar fixo</button>' : ''}
          ${ativo ? '<button class="btn btn-link btn-sm text-decoration-none text-warning" data-acao="faltou">Faltou</button><button class="btn btn-link btn-sm text-decoration-none text-danger" data-acao="cancelado">Cancelar</button><button class="btn btn-link btn-sm text-decoration-none text-danger" data-acao="excluir" title="Excluir (marcou errado)"><i class="bi bi-trash"></i></button>'
                  : '<button class="btn btn-link btn-sm text-decoration-none text-danger" data-acao="excluir"><i class="bi bi-trash me-1"></i>Excluir</button>'}
        </div>
      </div>`;

    // Variáveis da hora de COBRAR (começam vazias e mudam conforme os toques):
    //   forma        -> forma de pagamento escolhida (começa no Pix)
    //   valeUsado    -> vale-presente da cliente que vai ser usado
    //   presenteUsado-> código de vale-presente comprado online
    //   clubeUsado   -> se vai usar um crédito do clube de assinatura
    //   pacoteUsado  -> id do pacote de sessões que vai ser usado
    const m = bootstrap.Modal.getOrCreateInstance('#mDet');
    let forma = a.forma_pagamento || 'pix', valeUsado = null, presenteUsado = null, clubeUsado = false, pacoteUsado = null;
    const marcarForma = () => $$('#detFormas button').forEach(x => x.classList.toggle('ativo', x.dataset.f === forma));
    // juntos() = o botão "Concluir junto" (os outros serviços do grupo) está ligado?
    // total() recalcula o valor na tela: preço - desconto (+ os outros do grupo).
    // Se tem sinal pago, mostra também quanto falta cobrar agora.
    const juntos = () => !!($('#detJuntos') && $('#detJuntos').checked);
    const total = () => { const t = Math.max(0, Number($('#detPreco').value || 0) - Number($('#detDesc').value || 0)) + (juntos() ? somaOutros() : 0); $('#detTotal').textContent = moeda(t);
      if ($('#detFalta')) $('#detFalta').textContent = moeda(Math.max(0, t - sinal)); };

    // Um único "ouvinte" para todos os botões com data-acao: vemos qual foi
    // tocado (acao) e fazemos a coisa certa em cada "if" abaixo.
    $$('#detConteudo [data-acao]').forEach(btn => btn.onclick = async () => {
      const acao = btn.dataset.acao;
      if (acao === 'editar') { m.hide(); return abrirNovo({ ag: a }); }
      // Cobrar sinal: abre a edição do horário já com o sinal ligado e sugerido.
      if (acao === 'sinal_cobrar') {
        m.hide(); abrirNovo({ ag: a });
        $('#agSinal').checked = true; sinalEditado = false; sugerirSinal(); mostrarCamposSinal();
        setTimeout(() => $('#agSinalBox').scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
        return;
      }
      if (acao === 'sinal_enviar') {
        m.hide();
        return enviarSinal({ id: a.id, valor: sinal, servico: a.servico_nome, itens: itensTodo, inicio: iniTodo, ate: a.sinal_ate ? new Date(a.sinal_ate) : null, cliente: { nome: cli.nome, whatsapp: cli.whatsapp } });
      }
      // "Recebi" o sinal: marca como pago e, se estava agendado, já CONFIRMA o
      // horário (quem pagou o sinal está comprometida). "Desfazer" volta atrás.
      if (acao === 'sinal_ok' || acao === 'sinal_nao') {
        const ok = acao === 'sinal_ok';
        if (ok && !confirm(`Confirma que o Pix de ${moeda(sinal)} caiu na sua conta?`)) return;
        const campos = ok ? { sinal_pago: true, sinal_pago_em: new Date().toISOString(), sinal_ate: null }
                          : { sinal_pago: false, sinal_pago_em: null };
        if (ok && a.status === 'agendado') campos.status = 'confirmado';   // pagou o sinal = horário confirmado
        const { error } = await sb.from('agendamentos').update(campos).eq('id', a.id);
        if (error) return toast(erroPt(error), 'erro');
        toast(ok ? 'Sinal recebido! Horário confirmado ✨' : 'Sinal desmarcado.', 'ok');
        if (cal) cal.refetchEvents();
        if (ok && cli.whatsapp && confirm('Quer avisar a cliente que o sinal foi recebido?'))
          window.open(linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! Recebi seu sinal de ${moeda(sinal)} 💖 Seu horário de *${a.servico_nome}* ${quando(ini)} está confirmado. Até lá!`), '_blank');
        return abrirDetalhe(a.id);
      }
      // Senha do link: gera uma senha nova (função do banco) para a cliente
      // entrar no link de agendamento, e manda pelo WhatsApp.
      if (acao === 'senha') {
        if (!confirm(`Gerar uma senha nova para ${cli.nome || 'a cliente'} entrar no seu link de agendamento?`)) return;
        const { data: senha, error } = await sb.rpc('studio_senha_cliente', { p_cliente: a.cliente_id });
        if (error) return toast(erroPt(error), 'erro');
        const msg = `Oi, ${pn(cli.nome)}! Sua senha nova para agendar no ${APP.empresa.nome} é: *${senha}*\n\nEntre em ${APP.linkAgendamento()} com seu WhatsApp e essa senha. Depois, se quiser, troque em "Minha conta". 💖`;
        if (cli.whatsapp) window.open(linkWa(cli.whatsapp, msg), '_blank');
        else alert('Senha nova: ' + senha);
        return;
      }
      if (acao === 'ficha') { m.hide(); return window.CLIENTES && window.CLIENTES.abrirFicha(a.cliente_id); }
      // CONCLUIR: não grava ainda! Só abre a área de cobrança e procura, em
      // ordem: pacote de sessões, crédito do clube e vales-presente da cliente.
      // A gravação de verdade acontece no botão "Concluir" (detConfirmarConc).
      if (acao === 'concluir') {
        $('#detConcluir').classList.remove('d-none'); $('#detAcoes').classList.add('d-none');
        marcarForma();
        const pac = window.PACOTES ? await PACOTES.paraAtendimento(a) : null;   // pacote de sessões com saldo para este serviço
        if (pac) {
          $('#detPacote').innerHTML = `<button type="button" class="vale-card w-100 text-start" id="detPacoteBtn" style="padding:.5rem .7rem">
            <i class="bi bi-circle"></i><div class="flex-grow-1"><b>📦 Usar sessão do pacote</b><div class="small muted">${esc(pac.descricao)} · restam ${PACOTES.restam(pac)} de ${pac.sessoes_total}</div></div></button>`;
          // Tocar no pacote liga/desliga. Pacote e clube não valem juntos
          // (seria pagar duas vezes), então ligar um desliga o outro.
          // A forma vira 'pacote': o dinheiro já entrou quando venderam o pacote.
          $('#detPacoteBtn').onclick = () => {
            pacoteUsado = pacoteUsado ? null : pac.id;
            $('#detPacoteBtn i').className = pacoteUsado ? 'bi bi-check-circle-fill' : 'bi bi-circle';
            if (pacoteUsado && clubeUsado) $('#detClubeBtn').click();
            forma = pacoteUsado ? 'pacote' : 'pix'; $('#detDesc').value = Number(a.desconto || 0).toFixed(2);
            marcarForma(); total();
          };
          // Se o horário já veio ligado a um pacote (marcado como sessão), já liga sozinho.
          if (a.pacote_id === pac.id || a.forma_pagamento === 'pacote') $('#detPacoteBtn').click();   // sessão marcada pelo pacote
        } else if (forma === 'pacote') { forma = 'pix'; marcarForma(); }
        if (a.cliente_id && a.servico_id) {   // clube de assinatura: tem crédito para este serviço?
          const { data: cl } = await sb.rpc('clube_da_cliente', { p_cliente: a.cliente_id });
          const item = cl && cl.em_dia && (cl.saldo || []).find(i => i.servico_id === a.servico_id);
          // Clube: só aparece se a mensalidade está em dia e ainda há crédito no mês.
          // Ex.: plano com 2 escovas por mês, usou 1 -> "restam 1 de 2".
          if (item && item.usados < item.qtd) {
            $('#detClube').innerHTML = `<button type="button" class="vale-card w-100 text-start" id="detClubeBtn" style="padding:.5rem .7rem">
              <i class="bi bi-circle"></i><div class="flex-grow-1"><b>💎 Usar crédito do clube</b><div class="small muted">${esc(cl.plano)} · restam ${item.qtd - item.usados} de ${item.qtd} este mês</div></div></button>`;
            $('#detClubeBtn').onclick = () => {
              clubeUsado = !clubeUsado;
              $('#detClubeBtn i').className = clubeUsado ? 'bi bi-check-circle-fill' : 'bi bi-circle';
              if (clubeUsado && pacoteUsado) $('#detPacoteBtn').click();
              if (clubeUsado) { forma = 'pacote'; $('#detDesc').value = '0.00'; }
              else forma = 'pix';
              marcarForma(); total();
            };
          // Mensalidade atrasada: avisa em vermelho e não deixa usar o crédito.
          } else if (cl && !cl.em_dia) {
            $('#detClube').innerHTML = `<div class="small text-danger"><i class="bi bi-gem me-1"></i>Clube ${esc(cl.plano)} com mensalidade vencida.</div>`;
          }
        }
        if (a.cliente_id) {   // vales ativos da cliente
          const { data: vs } = await sb.from('vales').select('*').eq('cliente_id', a.cliente_id).eq('status', 'ativo');
          // Só vales sem validade ou que ainda não venceram.
          const validos = (vs || []).filter(v => !v.validade || v.validade >= D.hojeISO());
          if (validos.length) {
            $('#detVales').innerHTML = `<div class="small fw-600 mb-1" style="color:var(--plum)">🎁 ${esc(pn(cli.nome))} tem vale-presente:</div>` +
              validos.map(v => `<button type="button" class="vale-card w-100 text-start mb-1" data-vale="${v.id}" style="padding:.5rem .7rem">
                <i class="bi bi-circle"></i><div class="flex-grow-1"><b>${esc(v.titulo)}</b><div class="small muted">código <span class="cod">${esc(v.codigo)}</span></div></div></button>`).join('');
            // Escolher um vale aumenta o DESCONTO. Tipos de vale:
            //   'valor'      -> tira um valor fixo (ex.: R$ 50);
            //   'percentual' -> tira uma porcentagem (ex.: 10% de R$ 100 = R$ 10);
            //   'servico'    -> o serviço sai de graça (desconto = preço todo).
            // O desconto nunca passa do preço (Math.min), para não ficar negativo.
            $$('#detVales [data-vale]').forEach(b => b.onclick = () => {
              const v = validos.find(x => x.id === b.dataset.vale);
              const on = valeUsado !== v.id;
              $$('#detVales [data-vale] i').forEach(i => i.className = 'bi bi-circle');
              valeUsado = on ? v.id : null;
              if (on) b.querySelector('i').className = 'bi bi-check-circle-fill';
              const preco = Number($('#detPreco').value || 0);
              const extra = !on ? 0 : v.tipo === 'valor' ? Number(v.valor || 0) : v.tipo === 'percentual' ? Math.round(preco * Number(v.valor || 0)) / 100 : 0;
              $('#detDesc').value = Math.min(preco, Number(a.desconto || 0) + extra).toFixed(2);
              if (on && v.tipo === 'servico') { $('#detDesc').value = preco.toFixed(2); }
              total();
            });
          }
        }
        return;
      }
      // Recibo: junta os outros serviços já concluídos do grupo como itens extras.
      if (acao === 'recibo') return abrirRecibo({ ...a, extras: grupo.filter(x => x.status === 'concluido').map(x => ({ nome: x.servico_nome, valor: Number(x.preco || 0) - Number(x.desconto || 0) })) }, cli);
      // Pedir avaliação: abre o WhatsApp com o link que leva o avaliar_token.
      if (acao === 'avaliar') return window.open(linkWa(cli.whatsapp, msgAvaliar(cli.nome, a)), '_blank');
      if (acao === 'formula') { m.hide(); return FICHA_TEC.editar(APP, a, cli, (salvou) => { if (salvou) abrirDetalhe(a.id); }); }
      // Retorno pós-química (cabelo): ex.: progressiva pede lavagem 72h depois;
      // o módulo CABELO oferece marcar esse retorno na agenda.
      if (acao === 'retorno') {
        m.hide();
        const marcou = await CABELO.oferecerRetorno(APP, a, cli, servicos.find(x => x.id === a.servico_id));
        if (marcou === false) toast('O retorno desse atendimento já está marcado.', 'info');
        return cal && cal.refetchEvents();
      }
      // CANCELAR HORÁRIO FIXO: cancela este e todos os PRÓXIMOS da mesma série
      // (mesmo serie_id, a partir desta data, que ainda estão agendados/confirmados).
      // Os que já passaram ficam como estão, para não bagunçar o histórico.
      // Ex.: cliente de toda semana que parou de vir: um toque cancela o resto.
      if (acao === 'cancelar_serie') {
        const { data: prox } = await sb.from('agendamentos').select('id').eq('serie_id', a.serie_id).gte('inicio', a.inicio).in('status', ['agendado', 'confirmado']);
        if (!confirm(`Cancelar este e os próximos ${Math.max(0, (prox || []).length - 1)} horário(s) do horário fixo de ${cli.nome || 'cliente'}?`)) return;
        const { error } = await sb.from('agendamentos').update({ status: 'cancelado', cancelado_por: 'studio' })
          .eq('serie_id', a.serie_id).gte('inicio', a.inicio).in('status', ['agendado', 'confirmado']);
        if (error) return toast(erroPt(error), 'erro');
        m.hide(); toast('Horário fixo cancelado.', 'ok');
        if (cli.whatsapp && confirm('Quer avisar a cliente no WhatsApp?')) window.open(linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! Cancelei o seu horário fixo de *${a.servico_nome}* a partir de ${quando(ini)}. Quando quiser voltar, é só me chamar 💖`), '_blank');
        return cal && cal.refetchEvents();
      }
      // EXCLUIR x CANCELAR: excluir é para quando MARCOU ERRADO (some de vez e
      // a cliente não é avisada). Se a cliente desmarcou, o certo é "Cancelar",
      // que guarda o histórico (e conta nos relatórios de cancelamento).
      // Se o horário tem sinal pago, lembramos de devolver ou combinar.
      if (acao === 'excluir') {
        const marcado = ['agendado', 'confirmado', 'em_atendimento'].includes(a.status);
        const msg = marcado
          ? `Excluir o horário de ${cli.nome || 'cliente'} (${quando(ini)})?\n\nUse quando marcou errado: ele some da agenda e a cliente não é avisada. Se a cliente desmarcou, prefira "Cancelar".`
            + (a.sinal_pago ? '\n\n⚠️ Esse horário tem sinal pago: devolva ou combine com a cliente.' : '')
          : 'Excluir este atendimento de vez? (Isso também tira a entrada do financeiro.)';
        if (!confirm(msg)) return;
        // Se é parte de um grupo, pergunta: excluir todos os serviços ou só este?
        // Atenção: os já CONCLUÍDOS do grupo não são apagados nessa opção, para não
        // perder o que já foi cobrado.
        // vários serviços da mesma cliente: pergunta se tira todos
        let q = sb.from('agendamentos').delete();
        if (a.grupo_id && confirm('Esse horário faz parte de um atendimento com vários serviços. Excluir todos os serviços dele?\n\nOK = todos · Cancelar = só este')) {
          q = q.eq('grupo_id', a.grupo_id).eq('empresa_id', APP.empresa.id).in('status', ['agendado', 'confirmado', 'em_atendimento', 'cancelado', 'faltou']);
        } else q = q.eq('id', a.id);
        const { error } = await q;
        if (error) return toast(erroPt(error), 'erro');
        m.hide(); toast('Excluído.', 'ok'); return cal && cal.refetchEvents();
      }
      // Cancelar por atraso: cancela este (e os do grupo que ainda não começaram)
      // e abre o WhatsApp com a mensagem para reagendar pelo link.
      if (acao === 'atraso') {
        const serv = [a, ...grupo].filter(x => ['agendado', 'confirmado'].includes(x.status)).map(x => x.servico_nome).join(' + ') || a.servico_nome;
        if (!confirm(`Cancelar o horário de ${cli.nome || 'cliente'} por atraso?${cli.whatsapp ? '\n\nEm seguida abre o WhatsApp com a mensagem para reagendar.' : ''}`)) return;
        const w = cli.whatsapp ? window.open('', '_blank') : null;   // abre antes de salvar para o celular não bloquear
        let q = sb.from('agendamentos').update({ status: 'cancelado', cancelado_por: 'atraso' }).eq('empresa_id', APP.empresa.id);
        q = a.grupo_id ? q.eq('grupo_id', a.grupo_id).in('status', ['agendado', 'confirmado']) : q.eq('id', a.id);
        const { error } = await q;
        if (error) { if (w) w.close(); return toast(erroPt(error), 'erro'); }
        if (w) w.location.href = linkWa(cli.whatsapp, msgAtraso(cli.nome, serv, ini));
        m.hide(); toast('Cancelado por atraso.', 'ok'); if (cal) cal.refetchEvents();
        // Abriu vaga: se usa lista de espera, oferece ver quem quer esse dia.
        if (APP.temRecurso('espera')) {
          const n = await ESPERA.contar(APP, D.isoLocal(new Date(a.inicio))).catch(() => 0);
          if (n && confirm(`Abriu uma vaga! ${n} cliente(s) na lista de espera desse dia. Ver agora?`)) ESPERA.abrir(APP, D.isoLocal(new Date(a.inicio)));
        }
        return;
      }
      // Demais ações (Confirmar, Iniciar, Faltou, Cancelar, Reativar, Desfazer):
      // todas só mudam o status. Cancelar e Faltou pedem confirmação antes.
      // "Desfazer conclusão" volta para confirmado e tira o "pago".
      // cancelado_por = 'studio' registra que quem cancelou foi o studio (não a cliente).
      if (acao === 'cancelado' && !confirm(`Cancelar o horário de ${cli.nome || 'cliente'}?`)) return;
      if (acao === 'faltou' && !confirm(`Marcar que ${cli.nome || 'a cliente'} faltou?`)) return;
      const novo = acao === 'desfazer' ? { status: 'confirmado', pago: false } : { status: acao };
      if (acao === 'cancelado') novo.cancelado_por = 'studio';
      // Reativar tira o prazo do sinal; senão o horário seria cancelado de novo na hora.
      if (acao === 'agendado') { novo.cancelado_por = null; novo.sinal_ate = null; }
      await mudar(a.id, novo, m);
      if (acao === 'cancelado' && cli.whatsapp && confirm('Quer avisar a cliente no WhatsApp?')) {
        window.open(linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! Precisei cancelar seu horário de *${a.servico_nome}* ${quando(ini)}. Me chama aqui para remarcarmos? 💖`), '_blank');
      }
      // abriu vaga: tem alguém na lista de espera desse dia?
      if (['cancelado', 'faltou'].includes(acao) && APP.temRecurso('espera') && new Date(a.inicio) > new Date()) {
        const dia = D.isoLocal(new Date(a.inicio));
        const n = await ESPERA.contar(APP, dia).catch(() => 0);
        if (n && confirm(`Abriu uma vaga! ${n} cliente(s) na lista de espera desse dia. Ver agora?`)) { ESPERA.abrir(APP, dia); return; }
      }
      // vagou um horário nos próximos 7 dias: oferece a arte do story com as vagas desse dia
      if (['cancelado', 'faltou'].includes(acao) && new Date(a.inicio) > new Date() && new Date(a.inicio) - new Date() < 7 * 864e5 && a.servico_id
          && confirm(`Vagou o horário das ${D.horaBR(a.inicio)}. Quer divulgar no story?`)) {
        location.hash = `#stories?modelo=horas&dia=${D.isoLocal(new Date(a.inicio))}&servico=${a.servico_id}`;
      }
    });
    // Tocar numa forma de pagamento: troca a forma e desliga pacote/clube
    // (se ela vai pagar em dinheiro, não está usando o pacote).
    // 'cortesia' = presente do studio: desconto igual ao preço, total R$ 0.
    $('#detFormas')?.addEventListener('click', (ev) => { const x = ev.target.closest('button'); if (!x) return; forma = x.dataset.f; marcarForma();
      if (clubeUsado) { clubeUsado = false; const ic = $('#detClubeBtn i'); if (ic) ic.className = 'bi bi-circle'; }
      if (pacoteUsado) { pacoteUsado = null; const ic = $('#detPacoteBtn i'); if (ic) ic.className = 'bi bi-circle'; }
      if (forma === 'cortesia') { $('#detDesc').value = $('#detPreco').value; total(); } });
    // Sempre que mudar preço ou desconto (ou o "Concluir junto"), recalcula o total.
    ['detPreco', 'detDesc'].forEach(i => $('#' + i).oninput = total);
    if ($('#detJuntos')) { $('#detJuntos').onchange = total; total(); }
    // VALE-PRESENTE COMPRADO ONLINE (tabela presentes): digita o código e confere:
    // existe? foi pago? já foi usado? venceu? Só então vira desconto.
    // Ex.: vale de R$ 100 num serviço de R$ 80 -> desconto de R$ 80 (nunca mais que o preço).
    $('#detPresOk').onclick = async () => {
      const cod = $('#detPresCod').value.trim().toUpperCase(); if (!cod) return;
      const { data: p } = await sb.from('presentes').select('*').eq('empresa_id', APP.empresa.id).eq('codigo', cod).maybeSingle();
      const info = $('#detPresInfo');
      if (!p) { info.innerHTML = '<span class="text-danger">Código não encontrado.</span>'; return; }
      if (p.status !== 'pago') { info.innerHTML = `<span class="text-danger">${p.status === 'usado' ? 'Esse vale já foi usado.' : 'Esse vale ainda não foi pago (Vendas online).'}</span>`; return; }
      if (p.validade && p.validade < D.hojeISO()) { info.innerHTML = '<span class="text-danger">Vale vencido.</span>'; return; }
      const preco = Number($('#detPreco').value || 0);
      const abate = p.tipo === 'servico' ? preco : Math.min(preco, Number(p.valor));
      $('#detDesc').value = Math.min(preco, Number($('#detDesc').value || 0) + abate).toFixed(2);
      presenteUsado = cod; total();
      info.innerHTML = `<span style="color:var(--ok)"><i class="bi bi-check-circle-fill me-1"></i>Vale de ${p.tipo === 'servico' ? esc(p.servico_nome) : moeda(p.valor)} para ${esc(p.para_nome)} aplicado (-${moeda(abate)})</span>`;
      $('#detPresOk').disabled = true; $('#detPresCod').disabled = true;
    };
    // ==== BOTÃO "CONCLUIR" (a hora de cobrar de verdade) ====
    // Passo a passo:
    //   1. Lê o preço final e o desconto (desconto nunca maior que o preço).
    //   2. Gasta o que foi escolhido: crédito do clube, sessão do pacote,
    //      vale-presente online ou vale da cliente. Se algum falhar, PARA aqui
    //      (para não concluir cobrando errado).
    //   3. Conclui os outros serviços do grupo (se "Concluir junto" ligado).
    //   4. Conclui este com forma de pagamento, pago, preço e desconto.
    //      Ao virar "concluido" e pago, o próprio banco (um gatilho chamado
    //      fn_agendamento_financeiro) lança a entrada no financeiro.
    //   5. Depois: aviso de estoque, receber pacote no fim, retorno de cabelo,
    //      cuidados de cílios e manutenção, pedir avaliação e recibo.
    $('#detConfirmarConc').onclick = async () => {
  const precoFinal = Number($('#detPreco').value || 0);
  const descontoFinal = Math.min(
    Number($('#detDesc').value || 0),
    precoFinal
  );

  // "Já recebi" desligado = concluído mas fica como NÃO PAGO (fiado/vai pagar depois).
  const pago = $('#detPago').checked;
  let usoPacote = null;

  // Clube: a função do banco 'clube_usar' desconta 1 crédito do mês.
  if (clubeUsado) {
    const { data: r, error: er } = await sb.rpc('clube_usar', {
      p_agendamento: a.id
    });

    if (er || (r && r.erro)) {
      return toast(er ? erroPt(er) : r.erro, 'erro');
    }
  }

  // Pacote: PACOTES.usar desconta 1 sessão e devolve quantas restam (usoPacote.restam).
  if (pacoteUsado) {
    try { usoPacote = await PACOTES.usar(pacoteUsado, a.id); }
    catch (er) { return toast(erroPt(er), 'erro'); }
  }

  // Vale-presente online: o banco marca o código como usado neste atendimento.
  if (presenteUsado) {
    const { data: r, error: er } = await sb.rpc('usar_presente', {
      p_codigo: presenteUsado,
      p_agendamento: a.id
    });

    if (er || (r && r.erro)) {
      return toast(er ? erroPt(er) : r.erro, 'erro');
    }
  }

  // Vale da cliente: marca como "usado", com a data e o atendimento em que foi usado.
  if (valeUsado) {
    const { error } = await sb
      .from('vales')
      .update({
        status: 'usado',
        usado_em: new Date().toISOString(),
        agendamento_id: a.id
      })
      .eq('id', valeUsado);

    if (error) {
      return toast(erroPt(error), 'erro');
    }
  }

  // vários serviços: conclui os outros do mesmo atendimento com a mesma forma de pagamento
  // Ex.: Cílios + Sobrancelha, pagou tudo no Pix: os dois ficam concluídos e pagos no Pix.
  // POR QUÊ 'pix' quando a forma é 'pacote'? O pacote/clube vale só para ESTE serviço;
  // os outros do grupo não estão no pacote, então são registrados como pagos à parte.
  const concluidosJuntos = juntos() ? outrosAbertos : [];
  if (concluidosJuntos.length) {
    const { error: eg } = await sb.from('agendamentos').update({ status: 'concluido', forma_pagamento: forma === 'pacote' ? 'pix' : forma, pago })
      .in('id', concluidosJuntos.map(x => x.id));
    if (eg) return toast(erroPt(eg), 'erro');
  }

  // mudar(...) grava este atendimento como concluído e devolve true se deu certo.
  // Só seguimos para os passos seguintes (ok) se a gravação funcionou.
  const ok = await mudar(a.id, {
    status: 'concluido',
    forma_pagamento: forma,
    pago: pago,
    preco: precoFinal,
    desconto: descontoFinal
  }, m);

  // estoque: avisa se algum produto usado chegou no mínimo
  if (ok && window.ESTOQUE) ESTOQUE.avisarBaixo(APP.empresa.id, [a, ...concluidosJuntos].map(x => x.servico_id));
  // PACOTE "RECEBER NO FIM": alguns pacotes são vendidos para pagar só na última
  // sessão. Quando restam 0 sessões, abre a janela "Receber o pacote" com o valor.
  // última sessão de um pacote "recebe no fim": hora de cobrar
  if (ok && usoPacote && usoPacote.restam === 0) await PACOTES.receberFim(APP, pacoteUsado);
  // retorno_horas vem do cadastro do serviço (ex.: 72). Só se o plano tem o recurso cabelo.
  // cabelo: química que pede retorno (ex.: lavagem 72h depois) → já oferece marcar
  const sRet = servicos.find(x => x.id === a.servico_id);
  if (ok && sRet && sRet.retorno_horas && window.CABELO && APP.temRecurso('cabelo') && APP.temArea('cabelo')) {
    if (await CABELO.oferecerRetorno(APP, a, cli, sRet)) cal && cal.refetchEvents();
  }
  // Ex.: depois do volume russo, manda os "cuidados" cadastrados no serviço
  // (não molhar por 24h...) e oferece marcar a manutenção em "dias_retorno"
  // dias (ex.: 15 dias). 864e5 = 86.400.000 milissegundos = 1 dia.
  // cílios: cuidados pós-aplicação no WhatsApp e já marcar a manutenção
  if (ok && sRet && sRet.categoria === 'cilios' && APP.temArea('cilios')) {
    if (sRet.cuidados && cli.whatsapp && confirm(`Mandar os cuidados pós-aplicação para ${pn(cli.nome)} no WhatsApp?`)) {
      window.open(linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! ✨ Seus cílios ficaram lindos! Para durarem mais:\n\n${sRet.cuidados.trim()}\n\nQualquer dúvida, me chama aqui. 💖\n_${APP.empresa.nome}_`), '_blank');
    }
    if (sRet.dias_retorno && a.cliente_id) {
      const prox = new Date(new Date(a.inicio).getTime() + sRet.dias_retorno * 864e5);
      if (confirm(`Já marcar a manutenção de ${pn(cli.nome)} para ${prox.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })} (daqui ${sRet.dias_retorno} dias)?`)) {
        // Abre a janela de novo horário já com a cliente, o dia e o mesmo serviço.
        abrirNovo({ inicio: prox, cliente: { id: a.cliente_id, nome: cli.nome, whatsapp: cli.whatsapp } });
        if (servicos.some(x => x.id === sRet.id)) { $('#agServ').value = sRet.id; $('#agServ').onchange(); }
        return;
      }
    }
  }
  // POR QUÊ logo depois de concluir? É quando ela está mais feliz com o resultado,
  // e a chance de responder é bem maior.
  // pede a avaliação enquanto a cliente ainda está feliz com o resultado
  if (ok && cli.whatsapp && podeAvaliar({ ...a, status: 'concluido' }) && confirm(`Pedir para ${pn(cli.nome)} avaliar o atendimento? ⭐\nEla avalia em 1 toque e a avaliação aparece no seu link.`)) {
    window.open(linkWa(cli.whatsapp, msgAvaliar(cli.nome, a)), '_blank');
  }
  // Por fim, oferece o recibo já com os valores finais e os serviços concluídos juntos.
  if (ok && confirm('Atendimento concluído! 💖 Quer enviar o recibo para a cliente?')) {
    abrirRecibo({ ...a, preco: precoFinal, desconto: descontoFinal, forma_pagamento: forma, pago, pacote_id: pacoteUsado || a.pacote_id,
      extras: concluidosJuntos.map(x => ({ nome: x.servico_nome, valor: Number(x.preco || 0) - Number(x.desconto || 0) })) }, cli);
  }
};
    // a cliente chegou: mostra a última ficha técnica dela (fórmula, produtos, técnica)
    if (window.FICHA_TEC && FICHA_TEC.disponivel(APP) && a.cliente_id && a.status !== 'concluido') FICHA_TEC.ultima(a.cliente_id, a.id).then(u => {
      const box = $('#detUltFicha'); if (!u || !box || FICHA_TEC.vazia(FICHA_TEC.daAg(u))) return;
      box.innerHTML = `<details class="ult-ficha"><summary><i class="bi bi-clipboard2-pulse me-1"></i>Última ficha técnica · ${new Date(u.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })} · ${esc(u.servico_nome)}</summary>${FICHA_TEC.resumoHtml(u)}</details>`;
    }).catch(() => {});
    m.show();
  }

  // abrirRecibo(a, cli): prepara os dados e pede ao módulo RECIBO para desenhar.
  // Itens = este serviço + os extras do grupo; total = preço - desconto + extras.
  // Se foi sessão de pacote, mostra quantas sessões ainda restam.
  // O número do recibo são os 6 primeiros caracteres do id (ex.: "3F9A1C").
  // recibo do atendimento (imagem com a logo, para mandar no WhatsApp)
  async function abrirRecibo(a, cli) {
    let pacote = null;
    if (a.pacote_id) {
      const { data: p } = await sb.from('pacotes').select('descricao, sessoes_total, sessoes_usadas').eq('id', a.pacote_id).maybeSingle();
      if (p) pacote = { descricao: p.descricao, total: p.sessoes_total, restam: Math.max(0, p.sessoes_total - p.sessoes_usadas) };
    }
    const preco = Number(a.preco || 0), desc = Math.min(Number(a.desconto || 0), preco), extras = a.extras || [];
    RECIBO.abrir(APP, { numero: String(a.id).slice(0, 6).toUpperCase(), data: isoLocal(new Date(a.inicio)), cliente: cli.nome || 'Cliente', whatsapp: cli.whatsapp,
      itens: [{ nome: a.servico_nome, valor: preco }, ...extras], desconto: desc, total: Math.max(0, preco - desc) + extras.reduce((t, x) => t + x.valor, 0),
      forma: a.forma_pagamento, pago: a.pago, pacote });
  }

  // mudar(id, campos, modal): grava a mudança de status no banco e mostra
  // a mensagem certa. Ex.: mudar(id, { status: 'faltou' }) -> "Marcado como falta".
  // Se concluiu/cancelou/faltou, fecha a janela; senão, reabre o detalhe atualizado.
  // Devolve true (deu certo) ou false (deu erro), usado no "Concluir".
  async function mudar(id, campos, modal) {
    const { error } = await sb.from('agendamentos').update(campos).eq('id', id);
    if (error) { toast(erroPt(error), 'erro'); return false; }
    toast({ confirmado: 'Confirmado!', em_atendimento: 'Atendimento iniciado', concluido: 'Atendimento concluído! 💰',
      faltou: 'Marcado como falta', cancelado: 'Cancelado', agendado: 'Reativado' }[campos.status] || 'Salvo!', 'ok');
    if (cal) cal.refetchEvents();
    if (campos.status === 'concluido' || campos.status === 'cancelado' || campos.status === 'faltou') modal.hide();
    else abrirDetalhe(id);
    return true;
  }
})();
