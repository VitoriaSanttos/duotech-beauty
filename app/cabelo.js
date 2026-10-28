/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É o PAINEL CABELO, feito para cabeleireiras. Ele cuida de duas coisas:
 *
 * 1) RETORNO PÓS-QUÍMICA. Depois de progressiva, coloração, botox etc., o
 *    cabelo não pode ser lavado por um tempo (em geral 72 horas), senão o
 *    produto não "fixa" e o resultado dura menos. Por isso, a profissional
 *    marca uma "Lavagem pós-química" (o retorno) para depois desse prazo, e
 *    a cliente recebe no WhatsApp os cuidados que deve ter até lá.
 *    Ganho: o resultado dura mais, a cliente se sente bem cuidada e já
 *    sai com o próximo horário marcado.
 *    O prazo (retorno_horas), o nome do retorno, a duração e o texto dos
 *    cuidados são configurados em cada SERVIÇO (tela Serviços).
 *
 * 2) FICHA TÉCNICA: o histórico das fórmulas de cada atendimento. A janela
 *    da ficha em si mora em app/fichatec.js; aqui só listamos e abrimos.
 *
 * Onde aparece:
 *   - Página "Cabelo" do menu (#cabelo), só para studios da área cabelo.
 *   - A janela "marcar retorno" também abre sozinha na AGENDA quando a
 *     profissional conclui um serviço com retorno (agenda.js chama
 *     CABELO.oferecerRetorno).
 *   - app/app.js chama CABELO.revelar para mostrar/esconder o item do menu.
 *
 * Banco: tabelas "servicos" (regras do retorno) e "agendamentos". O retorno
 * é um agendamento comum, com a coluna retorno_de = id do atendimento de
 * química que o originou. retorno_dispensado = true marca "não precisa".
 *
 * Como se registra:
 *   - window.PAGINAS_APP.cabelo -> o app.js sabe abrir a página "Cabelo";
 *   - window.CABELO = { revelar, oferecerRetorno, editarFicha, msgCuidados }.
 *
 * Mapa das seções:
 *   1. Ajudantes de data e prazo (quando, prazo)
 *   2. Mensagens de WhatsApp (msgCuidados, msgLembrete)
 *   3. revelar(): mostra o menu "Cabelo" só para quem é de cabelo
 *   4. oferecerRetorno(): a janela de marcar a lavagem pós-química
 *   5. editarFicha(): atalho para a ficha técnica
 *   6. pagina(): o painel (buscar -> montar HTML -> ligar botões)
 */

// "(1.17)" abaixo é a versão do sistema em que o painel nasceu.
// =====================================================================
//  Painel Cabelo — feito para cabeleireiras   (1.17)
//  • Retorno pós-química: a progressiva/coloração pede a lavagem 72h
//    depois. Ao concluir, o sistema oferece marcar o retorno e mandar os
//    cuidados no WhatsApp; aqui ela vê quem ainda não marcou.
//  • Ficha técnica: a fórmula de cada atendimento (tom, ox, tempo...).
// =====================================================================
// IIFE: o "cômodo fechado" (veja js/base.js).
(function () {
  const D = window.DB;
  // Ferramentas da caixa comum. horaBR = hora "14:30"; linkWa = link do WhatsApp.
  const { sb, $, $$, esc, toast, erroPt, carregando, dataBR, horaBR, linkWa, isoLocal } = D;

  // REGISTRO DA PÁGINA: PAGINAS_APP é a lista de telas que o app.js conhece.
  // A primeira linha cria a lista se ela ainda não existir (|| {}).
  // A segunda diz: a tela "cabelo" tem título 'Cabelo' e é desenhada pela
  // função pagina (lá embaixo). Dá para usar "pagina" antes de ela aparecer
  // no arquivo porque declarações "function nome()" são "içadas" (hoisting):
  // o JavaScript já conhece todas antes de rodar a primeira linha.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.cabelo = { titulo: 'Cabelo', fn: pagina };

  // ---------- 1. Ajudantes ----------
  // pn = primeiro nome. HORA = uma hora em milissegundos (60 x 60 x 1000),
  // porque o JavaScript faz contas de tempo em milissegundos.
  // nomeRetorno(s): o nome do retorno configurado no serviço ou, se não tiver,
  // 'Lavagem pós-química'.
  const pn = (n) => (n || '').split(' ')[0];
  const HORA = 3600000;
  const nomeRetorno = (s) => (s && s.retorno_nome) || 'Lavagem pós-química';
  // quando(d): escreve uma data de um jeito humano.
  //   Ex.: 'hoje, às 14:00' / 'amanhã, às 09:30' / 'sexta-feira, 24/10, às 14:00'
  //   864e5 = 86.400.000 milissegundos = 1 dia.
  const quando = (d) => {
    d = new Date(d);
    const hoje = isoLocal(new Date()), amanha = isoLocal(new Date(Date.now() + 864e5));
    const dia = isoLocal(d) === hoje ? 'hoje' : isoLocal(d) === amanha ? 'amanhã'
      : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    return `${dia}, às ${horaBR(d)}`;
  };
  // prazo(libera): diz quanto falta para poder lavar.
  //   Recebe o momento em que libera (em milissegundos).
  //   Devolve { ok, txt }. Ex.: faltam 50 horas -> { ok: false, txt:
  //   'libera em 2d 2h' }; já passou -> { ok: true, txt: 'pode lavar desde
  //   hoje, às 17:00' }. Math.ceil arredonda para cima (49,2h -> 50h).
  // "libera em 20h" / "pode lavar desde ontem"
  function prazo(libera) {
    const falta = libera - Date.now();
    if (falta > 0) { const h = Math.ceil(falta / HORA); return { ok: false, txt: h >= 24 ? `libera em ${Math.floor(h / 24)}d ${h % 24}h` : `libera em ${h}h` }; }
    return { ok: true, txt: `pode lavar desde ${quando(libera)}` };
  }

  // ---------- 2. Mensagens ----------
  // msgCuidados(app, cli, a, s, ret): a mensagem de cuidados pós-química.
  //   cli = cliente, a = atendimento, s = serviço, ret = data do retorno
  //   (ou null se ainda não marcou).
  //   Usa o texto de cuidados do serviço; se não tiver, o texto padrão
  //   (window.CUIDADOS_PADRAO, de outro arquivo). O "?.()" só chama a função
  //   se ela existir. Se o retorno está marcado, informa o dia; senão,
  //   convida a marcar. Endereço e nome do studio vão no fim.
  //   Ex. de começo: "Oi, Ana! ✨ Seu *Progressiva* ficou lindo! Cuidados nas
  //   próximas *72 horas*..."
  function msgCuidados(app, cli, a, s, ret) {
    const h = s.retorno_horas || 72;
    return `Oi, ${pn(cli.nome)}! ✨ Seu *${a.servico_nome}* ficou lindo!\n\n` +
      `Cuidados nas próximas *${h} horas* para o resultado durar:\n${(s.cuidados || window.CUIDADOS_PADRAO?.(h) || '').trim()}\n\n` +
      (ret ? `📅 Sua *${nomeRetorno(s)}* está marcada para *${quando(ret)}*.` : `Me chama para marcarmos sua *${nomeRetorno(s)}* 😉`) +
      `${app.empresa.endereco ? `\n📍 ${app.empresa.endereco}` : ''}\n\nQualquer dúvida, me chama aqui. 💖\n_${app.empresa.nome}_`;
  }
  // msgLembrete: lembrete curto do retorno já marcado (botão "Lembrar").
  const msgLembrete = (app, cli, r) => `Oi, ${pn(cli.nome)}! Passando para lembrar da sua *${r.servico_nome}* ${quando(r.inicio)} 💧\nVem com o cabelo do jeitinho que saiu daqui, tá? Até lá! 💖\n_${app.empresa.nome}_`;

  // ---------------------------------------------------------------
  //  Mostrar o "Cabelo" no menu só para quem tem serviço de cabelo
  // ---------------------------------------------------------------
  // revelar(app): esconde ou mostra tudo que tem o atributo data-so-cabelo
  // (o item "Cabelo" do menu). display = '' volta ao normal; 'none' esconde.
  async function revelar(app) {
    const temCabelo = !!(app && app.temArea && app.temArea('cabelo'));
    $$('[data-so-cabelo]').forEach(el => { el.style.display = temCabelo ? '' : 'none'; });
  }

  // ---------------------------------------------------------------
  //  Marcar o retorno (chamado ao concluir na agenda e pelo painel)
  //  devolve uma promessa que termina quando o modal fecha
  // ---------------------------------------------------------------
  // ---------- 4. oferecerRetorno(app, a, cli, s) ----------
  // Abre a janela "Lavagem pós-química" para marcar o retorno.
  //   a = o atendimento de química, cli = a cliente, s = o serviço.
  //   Devolve (por uma Promise) true se marcou, false se não.
  async function oferecerRetorno(app, a, cli, s) {
    // Serviço sem prazo de retorno? Nada a fazer.
    if (!s || !s.retorno_horas) return false;
    // Já existe um retorno marcado para este atendimento (e não cancelado)?
    // Então não pergunta de novo.
    const { data: ja } = await sb.from('agendamentos').select('id').eq('retorno_de', a.id).not('status', 'in', '(cancelado,faltou)').limit(1);
    if (ja && ja.length) return false;
    // libera = fim do atendimento + horas do retorno.
    //   Ex.: progressiva terminou terça 17h, retorno 72h -> libera sexta 17h.
    const libera = new Date(new Date(a.fim || a.inicio).getTime() + s.retorno_horas * HORA);
    // sugestão: no mesmo horário do atendimento (que já é horário de trabalho), no 1º dia em que já liberou
    // Sugestão de horário: o MESMO horário em que ela atendeu (que com certeza
    // é horário de trabalho), no primeiro dia já liberado.
    //   Ex.: atendeu às 14h; sexta 14h ainda é antes das 17h -> sugere sábado 14h.
    const sug = new Date(libera), ini = new Date(a.inicio);
    sug.setHours(ini.getHours(), ini.getMinutes(), 0, 0);
    if (sug < libera) sug.setDate(sug.getDate() + 1);
    // hh(d): hora no formato '14:00' para o campo de horário.
    // padStart(2, '0') põe zero à esquerda: 9 -> '09'.
    const hh = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    // Cria a moldura da janela na primeira vez e monta o HTML (template literal):
    // texto explicando a partir de quando pode lavar, campos de dia e hora
    // (o dia mínimo permitido, "min", é o dia que libera), uma área para avisos
    // e a chave "Mandar os cuidados no WhatsApp" (ligada se a cliente tem
    // WhatsApp, desativada se não tem).
    if (!$('#mRetQ')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mRetQ" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mRetQ .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-droplet me-1" style="color:var(--rose)"></i>${esc(nomeRetorno(s))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <p class="small mb-3">${esc(pn(cli.nome))} fez <b>${esc(a.servico_nome)}</b>. Pode lavar a partir de <b>${quando(libera)}</b> (${s.retorno_horas}h depois).</p>
        <div class="row g-2">
          <div class="col-7"><label class="form-label small mb-1">Dia</label><input class="form-control" type="date" id="rqData" value="${isoLocal(sug)}" min="${isoLocal(libera)}"></div>
          <div class="col-5"><label class="form-label small mb-1">Horário</label><input class="form-control" type="time" id="rqHora" value="${hh(sug)}" step="300"></div>
          <div class="col-12 small" id="rqAviso"></div>
          <div class="col-12"><div class="form-check form-switch mt-1"><input class="form-check-input" type="checkbox" id="rqWa" ${cli.whatsapp ? 'checked' : 'disabled'}>
            <label class="form-check-label" for="rqWa">Mandar os cuidados e a data no WhatsApp</label></div></div>
        </div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Agora não</button>
        <button type="button" class="btn btn-rose" id="rqOk"><i class="bi bi-calendar-plus me-1"></i>Marcar retorno</button></div></div>`;
    // dur = duração do retorno (padrão 30 min), em milissegundos.
    // escolhido() = junta o dia e a hora digitados numa data.
    const el = $('#mRetQ'), m = bootstrap.Modal.getOrCreateInstance(el);
    const dur = (s.retorno_min || 30) * 60000;
    const escolhido = () => new Date(`${$('#rqData').value}T${$('#rqHora').value}`);
    // conferir(): checa o horário escolhido e mostra avisos em vermelho:
    //   - se é ANTES do prazo (lavar cedo demais estraga a química);
    //   - se bate com outro atendimento (choque de horário).
    // A regra de choque: outro atendimento que começa antes do fim do novo
    // (lt = menor que) E termina depois do começo do novo (gt = maior que).
    // Os status cancelado e faltou não contam.
    const conferir = async () => {
      const d = escolhido(); if (isNaN(d)) return;
      const f = new Date(d.getTime() + dur);
      const avisos = [];
      if (d < libera) avisos.push(`<span class="text-danger"><i class="bi bi-exclamation-triangle me-1"></i>Antes das ${s.retorno_horas}h: o ideal é a partir de ${quando(libera)}.</span>`);
      const { data: choque } = await sb.from('agendamentos').select('id, clientes(nome)').eq('empresa_id', app.empresa.id)
        .not('status', 'in', '(cancelado,faltou)').lt('inicio', f.toISOString()).gt('fim', d.toISOString()).limit(1);
      if (choque && choque.length) avisos.push(`<span class="text-danger"><i class="bi bi-x-circle me-1"></i>Choca com ${esc(choque[0].clientes?.nome || 'outro atendimento')}.</span>`);
      $('#rqAviso').innerHTML = avisos.join('<br>');
    };
    // Reconfere toda vez que muda o dia ou a hora, e uma vez ao abrir.
    $('#rqData').onchange = conferir; $('#rqHora').onchange = conferir; conferir();
    let marcou = false;
    // Botão "Marcar retorno": cria um agendamento novo, de preço 0, com
    // retorno_de = id do atendimento de química (é o que liga os dois) e
    // origem 'balcao' (marcado pela profissional). Os avisos de conferir()
    // não bloqueiam: ela pode decidir marcar mesmo assim.
    $('#rqOk').onclick = async () => {
      const d = escolhido(); if (isNaN(d)) return toast('Escolha o dia e o horário.', 'erro');
      const btn = $('#rqOk'); carregando(btn, true, 'Marcando...');
      const { error } = await sb.from('agendamentos').insert({ empresa_id: app.empresa.id, cliente_id: a.cliente_id, servico_id: null,
        servico_nome: nomeRetorno(s), inicio: d.toISOString(), fim: new Date(d.getTime() + dur).toISOString(), preco: 0,
        status: 'agendado', origem: 'balcao', retorno_de: a.id, observacoes: `Retorno de ${a.servico_nome}` });
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      marcou = true; toast('Retorno marcado! 💧', 'ok');
      // Se a chave do WhatsApp está ligada, abre a conversa já com os cuidados
      // e a data marcada.
      if ($('#rqWa').checked && cli.whatsapp) window.open(linkWa(cli.whatsapp, msgCuidados(app, cli, a, s, d)), '_blank');
      m.hide();
    };
    // A Promise só termina quando a janela fecha, devolvendo true/false.
    // Assim a agenda sabe se precisa recarregar o calendário.
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => ok(marcou), { once: true }); m.show(); });
  }

  // ---------------------------------------------------------------
  //  Ficha técnica (fórmula) de um atendimento
  // ---------------------------------------------------------------
  // ---------- 5. editarFicha(a, depois) ----------
  // Atalho: abre a ficha técnica (app/fichatec.js) do atendimento "a" e, se
  // salvou, roda "depois" (aqui, recarregar a página).
  // { ...a } = "uma cópia de a" (o ... espalha as propriedades).
  function editarFicha(a, depois) {
    return FICHA_TEC.editar(APP_ATUAL, { ...a, cliente_id: a.cliente_id }, a.clientes || {}, (salvou) => { if (salvou && depois) depois(); });
  }

  // ---------------------------------------------------------------
  //  PÁGINA
  // ---------------------------------------------------------------
  // ---------- 6. A PÁGINA ----------
  // busca = o texto da caixa "Buscar cliente" (fica guardado entre recargas).
  // APP_ATUAL = o APP, guardado para o editarFicha usar.
  // pagina(box, app): desenha o painel dentro de "box" (a área da tela).
  let busca = '', APP_ATUAL = window.APP;
  async function pagina(box, app) {
    APP_ATUAL = app;
    // Studio que não é da área cabelo vê só um recado.
    if (!app.temArea('cabelo')) {
      box.innerHTML = `<div class="card-db vazio"><i class="bi bi-scissors"></i><b>Painel para cabeleireiras</b>
        <div class="small mt-1">Este painel aparece para studios da área de cabelo. Trabalha com cabelo? Fale com a DuoTech pelo WhatsApp que a gente libera para você. 💖</div></div>`;
      return;
    }
    // BUSCAR (parte 1): os serviços do studio, com as regras de retorno.
    // select('*'): traz também as orientações (1.53) sem quebrar um banco que ainda não tem a coluna
    const { data: servs, error } = await sb.from('servicos').select('*').eq('empresa_id', app.empresa.id);
    if (error) throw error;
    // sQuimica = serviços com prazo de retorno (as "químicas").
    // idsCabelo = serviços de cabelo (categoria cabelo ou com retorno), para o
    // histórico de fórmulas. servDe(id) acha um serviço pelo id.
    // desde = 15 dias atrás. COLS = colunas que pedimos de cada agendamento.
    const sQuimica = (servs || []).filter(s => s.retorno_horas), idsQ = sQuimica.map(s => s.id);
    const idsCabelo = (servs || []).filter(s => s.categoria === 'cabelo' || s.retorno_horas).map(s => s.id);
    const servDe = (id) => (servs || []).find(s => s.id === id);
    const desde = new Date(Date.now() - 15 * 864e5).toISOString();
    const COLS = 'id, inicio, fim, status, servico_id, servico_nome, cliente_id, ficha, ficha_tecnica, retorno_dispensado, retorno_de, clientes(nome, whatsapp)';
    // BUSCAR (parte 2): três consultas ao MESMO tempo (Promise.all), que é
    // mais rápido do que uma depois da outra:
    //   rq = químicas CONCLUÍDAS nos últimos 15 dias (candidatas a retorno);
    //   rr = retornos marcados de ontem em diante;
    //   rh = atendimentos de cabelo concluídos nos últimos 120 dias (4 meses),
    //        no máximo 60, para o histórico de fórmulas.
    // Se não houver serviços daquele tipo, usamos { data: [] } (lista vazia)
    // em vez de perguntar ao banco à toa.
    const [rq, rr, rh] = await Promise.all([
      idsQ.length ? sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).in('servico_id', idsQ)
        .eq('status', 'concluido').gte('inicio', desde).order('inicio', { ascending: false }) : { data: [] },
      sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).not('retorno_de', 'is', null)
        .gte('inicio', new Date(Date.now() - 864e5).toISOString()).not('status', 'in', '(cancelado,faltou)').order('inicio'),
      idsCabelo.length ? sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).in('servico_id', idsCabelo)
        .eq('status', 'concluido').gte('inicio', new Date(Date.now() - 120 * 864e5).toISOString()).order('inicio', { ascending: false }).limit(60) : { data: [] },
    ]);
    // Se qualquer uma falhou, joga o erro para o app.js mostrar.
    if (rq.error) throw rq.error; if (rr.error) throw rr.error; if (rh.error) throw rh.error;
    // retornos de cada química (todos os não cancelados, para saber se já foi marcado)
    // Para cada química feita, procura se já existe um retorno "filho" dela.
    const idsFeitos = (rq.data || []).map(a => a.id);
    const { data: filhos } = idsFeitos.length
      ? await sb.from('agendamentos').select('id, retorno_de, inicio, status').in('retorno_de', idsFeitos).not('status', 'in', '(cancelado,faltou)')
      : { data: [] };
    // pendentes = químicas sem retorno e que não foram dispensadas
    //             ("Precisa marcar o retorno").
    // proximos  = retornos marcados que ainda não aconteceram.
    // hojeN     = quantos retornos são hoje (o quadrinho "Lavagens hoje").
    const retornoDe = (id) => (filhos || []).find(f => f.retorno_de === id);
    const pendentes = (rq.data || []).filter(a => !a.retorno_dispensado && !retornoDe(a.id));
    const proximos = (rr.data || []).filter(r => r.status !== 'concluido');
    const hojeN = proximos.filter(r => isoLocal(new Date(r.inicio)) === D.hojeISO()).length;

    // MONTAR: o HTML do painel (template literal). De cima para baixo:
    //   - o cabeçalho e os 3 números (Para marcar / Retornos marcados /
    //     Lavagens hoje);
    //   - se nenhum serviço tem retorno ligado, uma dica ensinando a ativar;
    //   - a lista "Precisa marcar o retorno": cliente, serviço, data e o prazo
    //     (verde se ainda não libera, vermelho se já passou da hora de lavar,
    //     porque aí ela está atrasada), com botões WhatsApp (cuidados),
    //     Marcar e X (não precisa). data-cuid / data-marcar / data-disp guardam
    //     o id do atendimento;
    //   - a lista "Retornos marcados", com o botão "Lembrar" no WhatsApp;
    //   - a área "Fórmulas e histórico", com busca (preenchida por desenharHist).
    box.innerHTML = `
      <div class="cab-hero mb-3">
        <div class="cab-hero-ic"><i class="bi bi-scissors"></i></div>
        <div class="flex-grow-1"><div class="fw-600" style="color:var(--plum)">Painel da cabeleireira</div>
          <div class="small muted">Retorno pós-química, cuidados para a cliente e as suas fórmulas, tudo num lugar.</div></div>
      </div>
      <div class="row g-2 mb-3">
        <div class="col-4"><div class="kpi ${pendentes.length ? 'bad' : ''}"><div class="valor">${pendentes.length}</div><div class="rotulo">Para marcar</div></div></div>
        <div class="col-4"><div class="kpi"><div class="valor">${proximos.length}</div><div class="rotulo">Retornos marcados</div></div></div>
        <div class="col-4"><div class="kpi gold"><div class="valor">${hojeN}</div><div class="rotulo">Lavagens hoje</div></div></div>
      </div>

      ${!sQuimica.length ? `<div class="card-db mb-3 cab-dica"><i class="bi bi-lightbulb me-2" style="color:var(--gold)"></i>
        <div><b>Ative o retorno nos seus serviços de química.</b><div class="small muted">Em Serviços, abra a progressiva (ou coloração, botox...) e ligue
        "A cliente precisa voltar depois". Ao concluir, o sistema já oferece marcar a lavagem de 72h e manda os cuidados no WhatsApp.</div>
        <a href="#servicos" class="btn btn-soft btn-sm mt-2"><i class="bi bi-magic me-1"></i>Ir para Serviços</a></div></div>` : ''}

      <div class="card-db p-2 mb-3">
        <div class="cab-t"><i class="bi bi-clipboard2-heart me-1"></i>Orientações dos procedimentos</div>
        <div class="small muted px-1 mb-1">O que você escrever aqui aparece para a cliente no link assim que ela escolhe o procedimento (ela marca "Li as orientações" antes de confirmar) e vai junto no lembrete do WhatsApp.</div>
        <div class="lista">${(servs || []).filter(s => s.ativo !== false && (s.categoria === 'cabelo' || s.retorno_horas)).sort((x, y) => (!!y.retorno_horas - !!x.retorno_horas) || x.nome.localeCompare(y.nome)).map(s => `<div class="item">
            <div class="corpo"><div class="t">${esc(s.nome)}</div>
              <div class="s">${String(s.orientacoes || '').trim() ? `<span style="color:var(--ok)"><i class="bi bi-check-circle me-1"></i>${esc(String(s.orientacoes).trim().split('\n').filter(Boolean).slice(0, 2).join(' · ').slice(0, 90))}…</span>` : '<span class="muted">Sem orientações para a cliente</span>'}</div></div>
            <button class="btn ${String(s.orientacoes || '').trim() ? 'btn-soft' : 'btn-rose'} btn-sm flex-shrink-0" data-orient="${s.id}"><i class="bi bi-pencil me-1"></i>${String(s.orientacoes || '').trim() ? 'Editar' : 'Escrever'}</button>
          </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-scissors"></i>Cadastre seus serviços de cabelo em Serviços.</div>'}</div>
      </div>

      <div class="card-db p-2 mb-3 cab-pend">
        <div class="cab-t"><i class="bi bi-exclamation-circle me-1"></i>Precisa marcar o retorno</div>
        <div class="lista">${pendentes.map(a => {
          const s = servDe(a.servico_id), pz = prazo(new Date(a.fim || a.inicio).getTime() + s.retorno_horas * HORA);
          return `<div class="item">
            <div class="corpo"><div class="t">${esc(a.clientes?.nome || 'Cliente')}</div>
              <div class="s">${esc(a.servico_nome)} · ${dataBR(isoLocal(new Date(a.inicio)))} · <span style="color:${pz.ok ? 'var(--bad)' : 'var(--ok)'}">${pz.txt}</span></div></div>
            <div class="d-flex gap-1 flex-shrink-0">
              ${a.clientes?.whatsapp ? `<a class="btn btn-wa btn-icon btn-sm" title="Mandar os cuidados" target="_blank" rel="noopener" data-cuid="${a.id}"><i class="bi bi-whatsapp"></i></a>` : ''}
              <button class="btn btn-rose btn-sm" data-marcar="${a.id}"><i class="bi bi-calendar-plus me-1"></i>Marcar</button>
              <button class="btn btn-ghost btn-icon btn-sm" title="Não precisa" data-disp="${a.id}"><i class="bi bi-x-lg"></i></button>
            </div></div>`; }).join('') || `<div class="vazio py-3"><i class="bi bi-emoji-smile"></i>${sQuimica.length ? 'Tudo certo: nenhuma cliente sem retorno marcado.' : 'Nada por aqui ainda.'}</div>`}</div>
      </div>

      <div class="card-db p-2 mb-3">
        <div class="cab-t"><i class="bi bi-droplet me-1"></i>Retornos marcados</div>
        <div class="lista">${proximos.map(r => `<div class="item">
            <div class="hora" style="min-width:64px;font-size:.78rem">${isoLocal(new Date(r.inicio)) === D.hojeISO() ? '<b>hoje</b>' : new Date(r.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}<div>${horaBR(r.inicio)}</div></div>
            <div class="corpo"><div class="t">${esc(r.clientes?.nome || 'Cliente')}</div><div class="s">${esc(r.servico_nome)}</div></div>
            ${r.clientes?.whatsapp ? `<a class="btn btn-soft btn-sm" target="_blank" rel="noopener" href="${linkWa(r.clientes.whatsapp, msgLembrete(app, r.clientes, r))}"><i class="bi bi-whatsapp me-1"></i>Lembrar</a>` : ''}
          </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-calendar2-heart"></i>Nenhum retorno marcado.</div>'}</div>
      </div>

      <div class="card-db p-2">
        <div class="d-flex align-items-center gap-2 flex-wrap px-1">
          <div class="cab-t flex-grow-1 px-1"><i class="bi bi-eyedropper me-1"></i>Fórmulas e histórico</div>
          <input class="form-control form-control-sm" style="max-width:220px" id="cabBusca" placeholder="Buscar cliente" value="${esc(busca)}">
        </div>
        <div class="lista" id="cabHist"></div>
        <div class="small muted px-2 pb-1">Atendimentos de cabelo dos últimos 4 meses. Toque para anotar a ficha técnica (técnica, produtos e fórmula).</div>
      </div>`;

    // desenharHist(): desenha o histórico filtrado pela busca. Mostra o resumo
    // da ficha técnica (FICHA_TEC.resumoHtml) ou "anotar ficha técnica" se
    // estiver vazia. Tocar num item abre a ficha.
    const hist = rh.data || [];
    const desenharHist = () => {
      const q = busca.trim().toLowerCase();
      const l = hist.filter(a => !q || (a.clientes?.nome || '').toLowerCase().includes(q));
      $('#cabHist').innerHTML = l.map(a => `<div class="item" data-ficha="${a.id}" style="cursor:pointer">
          <div class="hora" style="min-width:52px;font-size:.78rem">${new Date(a.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</div>
          <div class="corpo"><div class="t">${esc(a.clientes?.nome || 'Cliente')} <span class="muted small fw-normal">· ${esc(a.servico_nome)}</span></div>
            ${FICHA_TEC.vazia(FICHA_TEC.daAg(a)) ? '<div class="s"><span class="muted"><i class="bi bi-plus-circle me-1"></i>anotar ficha técnica</span></div>' : FICHA_TEC.resumoHtml(a)}</div>
        </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-scissors"></i>Nenhum atendimento de cabelo concluído ainda.</div>';
      $$('[data-ficha]', box).forEach(el => el.onclick = () => editarFicha(hist.find(x => x.id === el.dataset.ficha), () => app.recarregarPagina()));
    };
    // LIGAR: a busca redesenha a cada tecla (sem ir ao banco: filtra o que
    // já foi carregado).
    desenharHist();
    $('#cabBusca').oninput = (e) => { busca = e.target.value; desenharHist(); };

    // Botões de WhatsApp dos pendentes: o link já recebe a mensagem de
    // cuidados (sem data de retorno, por isso o null).
    $$('[data-cuid]', box).forEach(el => {
      const a = pendentes.find(x => x.id === el.dataset.cuid);
      el.href = linkWa(a.clientes.whatsapp, msgCuidados(app, a.clientes, a, servDe(a.servico_id), null));
    });
    // Orientações (1.53): abre a janela de escrever/editar o protocolo do procedimento.
    $$('[data-orient]', box).forEach(b => b.onclick = async () => {
      if (await editarOrientacoes(servDe(b.dataset.orient))) app.recarregarPagina();
    });
    // Botão Marcar: abre a janela de retorno; se marcou, recarrega o painel.
    $$('[data-marcar]', box).forEach(b => b.onclick = async () => {
      const a = pendentes.find(x => x.id === b.dataset.marcar);
      if (await oferecerRetorno(app, a, a.clientes || {}, servDe(a.servico_id))) app.recarregarPagina();
    });
    // Botão X: marca retorno_dispensado = true (por ex., a cliente mora longe
    // e vai lavar em casa). Ela sai da lista "Para marcar".
    $$('[data-disp]', box).forEach(b => b.onclick = async () => {
      if (!confirm('Essa cliente não precisa de retorno? Ela sai da lista.')) return;
      const { error: e } = await sb.from('agendamentos').update({ retorno_dispensado: true }).eq('id', b.dataset.disp);
      if (e) return toast(erroPt(e), 'erro');
      app.recarregarPagina();
    });
  }

  // editarOrientacoes(s): janela para a cabeleireira escrever as orientações do
  // procedimento (ex.: "Não lave o cabelo por 72 horas"). Grava em
  // servicos.orientacoes. Devolve uma Promise que resolve true se salvou.
  function editarOrientacoes(s) {
    if (!$('#mOrient')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mOrient" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mOrient .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-clipboard2-heart me-1" style="color:var(--rose)"></i>Orientações · ${esc(s.nome)}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <p class="small muted mb-2">A cliente vê este texto no link quando escolhe <b>${esc(s.nome)}</b>, marca "Li as orientações" e recebe de novo no lembrete do WhatsApp. Escreva do seu jeito: cada linha com • vira um item.</p>
        <textarea class="form-control" id="orTexto" rows="11" maxlength="1500" placeholder="Ex.: • Não lave o cabelo por 72 horas">${esc(s.orientacoes || '')}</textarea>
        <div class="d-flex justify-content-between align-items-center mt-1">
          <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="orModelo"><i class="bi bi-magic me-1"></i>Usar um modelo pronto</button>
          <span class="small muted" id="orConta"></span></div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
        <button type="button" class="btn btn-rose" id="orOk"><i class="bi bi-check-lg me-1"></i>Salvar orientações</button></div></div>`;
    const el = $('#mOrient'), m = bootstrap.Modal.getOrCreateInstance(el);
    const conta = () => { $('#orConta').textContent = $('#orTexto').value.length + '/1500'; };
    $('#orTexto').oninput = conta; conta();
    $('#orModelo').onclick = () => {
      if ($('#orTexto').value.trim() && !confirm('Trocar o texto atual pelo modelo?')) return;
      $('#orTexto').value = window.ORIENT_MODELO ? window.ORIENT_MODELO('cabelo', s.retorno_horas || 72) : (window.CUIDADOS_PADRAO ? window.CUIDADOS_PADRAO(s.retorno_horas) : ''); conta();
    };
    let salvou = false;
    $('#orOk').onclick = async () => {
      const btn = $('#orOk'); carregando(btn, true, 'Salvando...');
      const txt = $('#orTexto').value.trim() || null;
      const { error: e } = await sb.from('servicos').update({ orientacoes: txt }).eq('id', s.id);
      carregando(btn, false);
      if (e) return toast(/orientacoes/.test(e.message || '') ? 'Falta atualizar o banco (versão 1.53) para salvar as orientações.' : erroPt(e), 'erro');
      salvou = true; toast(txt ? 'Orientações salvas! A cliente já vê no link. 💖' : 'Orientações apagadas.', 'ok'); m.hide();
    };
    return new Promise(res => { el.addEventListener('hidden.bs.modal', () => res(salvou), { once: true }); m.show(); });
  }

  // Publica as funções para app.js e agenda.js usarem.
  window.CABELO = { revelar, oferecerRetorno, editarFicha, msgCuidados, editarOrientacoes };
})();
