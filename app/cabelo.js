// =====================================================================
//  Painel Cabelo — feito para cabeleireiras   (1.17)
//  • Retorno pós-química: a progressiva/coloração pede a lavagem 72h
//    depois. Ao concluir, o sistema oferece marcar o retorno e mandar os
//    cuidados no WhatsApp; aqui ela vê quem ainda não marcou.
//  • Ficha técnica: a fórmula de cada atendimento (tom, ox, tempo...).
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, dataBR, horaBR, linkWa, isoLocal } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.cabelo = { titulo: 'Cabelo', fn: pagina };

  const pn = (n) => (n || '').split(' ')[0];
  const HORA = 3600000;
  const nomeRetorno = (s) => (s && s.retorno_nome) || 'Lavagem pós-química';
  const quando = (d) => {
    d = new Date(d);
    const hoje = isoLocal(new Date()), amanha = isoLocal(new Date(Date.now() + 864e5));
    const dia = isoLocal(d) === hoje ? 'hoje' : isoLocal(d) === amanha ? 'amanhã'
      : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    return `${dia}, às ${horaBR(d)}`;
  };
  // "libera em 20h" / "pode lavar desde ontem"
  function prazo(libera) {
    const falta = libera - Date.now();
    if (falta > 0) { const h = Math.ceil(falta / HORA); return { ok: false, txt: h >= 24 ? `libera em ${Math.floor(h / 24)}d ${h % 24}h` : `libera em ${h}h` }; }
    return { ok: true, txt: `pode lavar desde ${quando(libera)}` };
  }

  function msgCuidados(app, cli, a, s, ret) {
    const h = s.retorno_horas || 72;
    return `Oi, ${pn(cli.nome)}! ✨ Seu *${a.servico_nome}* ficou lindo!\n\n` +
      `Cuidados nas próximas *${h} horas* para o resultado durar:\n${(s.cuidados || window.CUIDADOS_PADRAO?.(h) || '').trim()}\n\n` +
      (ret ? `📅 Sua *${nomeRetorno(s)}* está marcada para *${quando(ret)}*.` : `Me chama para marcarmos sua *${nomeRetorno(s)}* 😉`) +
      `${app.empresa.endereco ? `\n📍 ${app.empresa.endereco}` : ''}\n\nQualquer dúvida, me chama aqui. 💖\n_${app.empresa.nome}_`;
  }
  const msgLembrete = (app, cli, r) => `Oi, ${pn(cli.nome)}! Passando para lembrar da sua *${r.servico_nome}* ${quando(r.inicio)} 💧\nVem com o cabelo do jeitinho que saiu daqui, tá? Até lá! 💖\n_${app.empresa.nome}_`;

  // ---------------------------------------------------------------
  //  Mostrar o "Cabelo" no menu só para quem tem serviço de cabelo
  // ---------------------------------------------------------------
  let temCabelo = null;
  async function revelar(app) {
    if (temCabelo === null) {
      const { data } = await sb.from('servicos').select('id').eq('empresa_id', app.empresa.id)
        .or('categoria.eq.cabelo,retorno_horas.not.is.null').limit(1);
      temCabelo = !!(data && data.length);
    }
    $$('[data-so-cabelo]').forEach(el => { el.style.display = temCabelo ? '' : 'none'; });
  }

  // ---------------------------------------------------------------
  //  Marcar o retorno (chamado ao concluir na agenda e pelo painel)
  //  devolve uma promessa que termina quando o modal fecha
  // ---------------------------------------------------------------
  async function oferecerRetorno(app, a, cli, s) {
    if (!s || !s.retorno_horas) return false;
    const { data: ja } = await sb.from('agendamentos').select('id').eq('retorno_de', a.id).not('status', 'in', '(cancelado,faltou)').limit(1);
    if (ja && ja.length) return false;
    const libera = new Date(new Date(a.fim || a.inicio).getTime() + s.retorno_horas * HORA);
    // sugestão: no mesmo horário do atendimento (que já é horário de trabalho), no 1º dia em que já liberou
    const sug = new Date(libera), ini = new Date(a.inicio);
    sug.setHours(ini.getHours(), ini.getMinutes(), 0, 0);
    if (sug < libera) sug.setDate(sug.getDate() + 1);
    const hh = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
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
    const el = $('#mRetQ'), m = bootstrap.Modal.getOrCreateInstance(el);
    const dur = (s.retorno_min || 30) * 60000;
    const escolhido = () => new Date(`${$('#rqData').value}T${$('#rqHora').value}`);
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
    $('#rqData').onchange = conferir; $('#rqHora').onchange = conferir; conferir();
    let marcou = false;
    $('#rqOk').onclick = async () => {
      const d = escolhido(); if (isNaN(d)) return toast('Escolha o dia e o horário.', 'erro');
      const btn = $('#rqOk'); carregando(btn, true, 'Marcando...');
      const { error } = await sb.from('agendamentos').insert({ empresa_id: app.empresa.id, cliente_id: a.cliente_id, servico_id: null,
        servico_nome: nomeRetorno(s), inicio: d.toISOString(), fim: new Date(d.getTime() + dur).toISOString(), preco: 0,
        status: 'agendado', origem: 'balcao', retorno_de: a.id, observacoes: `Retorno de ${a.servico_nome}` });
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      marcou = true; toast('Retorno marcado! 💧', 'ok');
      if ($('#rqWa').checked && cli.whatsapp) window.open(linkWa(cli.whatsapp, msgCuidados(app, cli, a, s, d)), '_blank');
      m.hide();
    };
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => ok(marcou), { once: true }); m.show(); });
  }

  // ---------------------------------------------------------------
  //  Ficha técnica (fórmula) de um atendimento
  // ---------------------------------------------------------------
  function editarFicha(a, depois) {
    if (!$('#mFicha')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mFicha" tabindex="-1"><div class="modal-dialog"></div></div>');
    $('#mFicha .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-eyedropper me-1" style="color:var(--rose)"></i>Fórmula · ${esc(pn(a.clientes?.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="small muted mb-2">${esc(a.servico_nome)} · ${dataBR(isoLocal(new Date(a.inicio)))}</div>
        <textarea class="form-control" id="fichaTxt" rows="6" maxlength="1000" placeholder="Ex.: Raiz 6.0 + 7.1 (1:1) · OX 20 vol · 35 min\nComprimento: banho 8.1 · OX 10 vol · 20 min\nProduto: progressiva X, 2 passadas de chapinha a 210°">${esc(a.ficha_tecnica || '')}</textarea>
        <div class="form-text">Fica guardada no histórico da cliente: na próxima vez é só repetir.</div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button type="button" class="btn btn-rose" id="fichaOk"><i class="bi bi-check2 me-1"></i>Salvar</button></div></div>`;
    const m = bootstrap.Modal.getOrCreateInstance('#mFicha');
    $('#fichaOk').onclick = async () => {
      const { error } = await sb.from('agendamentos').update({ ficha_tecnica: $('#fichaTxt').value.trim() || null }).eq('id', a.id);
      if (error) return toast(erroPt(error), 'erro');
      m.hide(); toast('Fórmula salva! 🧪', 'ok'); depois && depois();
    };
    m.show();
  }

  // ---------------------------------------------------------------
  //  PÁGINA
  // ---------------------------------------------------------------
  let busca = '';
  async function pagina(box, app) {
    const { data: servs, error } = await sb.from('servicos').select('id, nome, categoria, retorno_horas, retorno_nome, retorno_min, cuidados').eq('empresa_id', app.empresa.id);
    if (error) throw error;
    const sQuimica = (servs || []).filter(s => s.retorno_horas), idsQ = sQuimica.map(s => s.id);
    const idsCabelo = (servs || []).filter(s => s.categoria === 'cabelo' || s.retorno_horas).map(s => s.id);
    const servDe = (id) => (servs || []).find(s => s.id === id);
    const desde = new Date(Date.now() - 15 * 864e5).toISOString();
    const COLS = 'id, inicio, fim, status, servico_id, servico_nome, cliente_id, ficha_tecnica, retorno_dispensado, retorno_de, clientes(nome, whatsapp)';
    const [rq, rr, rh] = await Promise.all([
      idsQ.length ? sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).in('servico_id', idsQ)
        .eq('status', 'concluido').gte('inicio', desde).order('inicio', { ascending: false }) : { data: [] },
      sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).not('retorno_de', 'is', null)
        .gte('inicio', new Date(Date.now() - 864e5).toISOString()).not('status', 'in', '(cancelado,faltou)').order('inicio'),
      idsCabelo.length ? sb.from('agendamentos').select(COLS).eq('empresa_id', app.empresa.id).in('servico_id', idsCabelo)
        .eq('status', 'concluido').gte('inicio', new Date(Date.now() - 120 * 864e5).toISOString()).order('inicio', { ascending: false }).limit(60) : { data: [] },
    ]);
    if (rq.error) throw rq.error; if (rr.error) throw rr.error; if (rh.error) throw rh.error;
    // retornos de cada química (todos os não cancelados, para saber se já foi marcado)
    const idsFeitos = (rq.data || []).map(a => a.id);
    const { data: filhos } = idsFeitos.length
      ? await sb.from('agendamentos').select('id, retorno_de, inicio, status').in('retorno_de', idsFeitos).not('status', 'in', '(cancelado,faltou)')
      : { data: [] };
    const retornoDe = (id) => (filhos || []).find(f => f.retorno_de === id);
    const pendentes = (rq.data || []).filter(a => !a.retorno_dispensado && !retornoDe(a.id));
    const proximos = (rr.data || []).filter(r => r.status !== 'concluido');
    const hojeN = proximos.filter(r => isoLocal(new Date(r.inicio)) === D.hojeISO()).length;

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
        <div class="small muted px-2 pb-1">Atendimentos de cabelo dos últimos 4 meses. Toque para anotar a fórmula.</div>
      </div>`;

    const hist = rh.data || [];
    const desenharHist = () => {
      const q = busca.trim().toLowerCase();
      const l = hist.filter(a => !q || (a.clientes?.nome || '').toLowerCase().includes(q));
      $('#cabHist').innerHTML = l.map(a => `<div class="item" data-ficha="${a.id}" style="cursor:pointer">
          <div class="hora" style="min-width:52px;font-size:.78rem">${new Date(a.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</div>
          <div class="corpo"><div class="t">${esc(a.clientes?.nome || 'Cliente')} <span class="muted small fw-normal">· ${esc(a.servico_nome)}</span></div>
            <div class="s cab-formula">${a.ficha_tecnica ? esc(a.ficha_tecnica) : '<span class="muted"><i class="bi bi-plus-circle me-1"></i>anotar fórmula</span>'}</div></div>
        </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-scissors"></i>Nenhum atendimento de cabelo concluído ainda.</div>';
      $$('[data-ficha]', box).forEach(el => el.onclick = () => editarFicha(hist.find(x => x.id === el.dataset.ficha), () => app.recarregarPagina()));
    };
    desenharHist();
    $('#cabBusca').oninput = (e) => { busca = e.target.value; desenharHist(); };

    $$('[data-cuid]', box).forEach(el => {
      const a = pendentes.find(x => x.id === el.dataset.cuid);
      el.href = linkWa(a.clientes.whatsapp, msgCuidados(app, a.clientes, a, servDe(a.servico_id), null));
    });
    $$('[data-marcar]', box).forEach(b => b.onclick = async () => {
      const a = pendentes.find(x => x.id === b.dataset.marcar);
      if (await oferecerRetorno(app, a, a.clientes || {}, servDe(a.servico_id))) app.recarregarPagina();
    });
    $$('[data-disp]', box).forEach(b => b.onclick = async () => {
      if (!confirm('Essa cliente não precisa de retorno? Ela sai da lista.')) return;
      const { error: e } = await sb.from('agendamentos').update({ retorno_dispensado: true }).eq('id', b.dataset.disp);
      if (e) return toast(erroPt(e), 'erro');
      app.recarregarPagina();
    });
  }

  window.CABELO = { revelar, oferecerRetorno, editarFicha, msgCuidados };
})();
