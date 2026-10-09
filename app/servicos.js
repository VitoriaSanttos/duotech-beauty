// =====================================================================
//  Serviços · Horários de trabalho · Folgas e bloqueios · Sinal e Pix
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, horaBR, CATEGORIAS, duracaoTxt } = D;

  // texto sugerido de cuidados pós-química (a profissional pode mudar)
  const CUIDADOS_PADRAO = (h) => `• Não lave o cabelo nas próximas ${h || 72} horas
• Não prenda: nada de elástico, piranha, grampo ou boné
• Não coloque o cabelo atrás da orelha
• Evite suor, chuva, piscina e mar nesse período
• Se puder, durma com fronha de cetim`;
  window.CUIDADOS_PADRAO = CUIDADOS_PADRAO;
  // cuidados depois da extensão de cílios (a profissional pode mudar)
  const CUIDADOS_LASH = `• Não molhe os cílios nas primeiras 24 horas
• Evite sauna, vapor e piscina por 48 horas
• Não use rímel nem demaquilante oleoso
• Não esfregue nem puxe os fios
• Penteie com a escovinha todos os dias
• Se puder, durma de barriga para cima
• Manutenção a cada 15 a 21 dias`;

  const DIAS = [[1, 'Segunda'], [2, 'Terça'], [3, 'Quarta'], [4, 'Quinta'], [5, 'Sexta'], [6, 'Sábado'], [0, 'Domingo']];

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.servicos = { titulo: 'Serviços e horários', fn: pagina };

  let APP, aba = 'servicos', filtroCat = 'todas', servicos = [];

  async function pagina(box, app) {
    APP = app;
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    aba = q.get('aba') || aba;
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
    $('#abasServ').onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      aba = b.dataset.aba; history.replaceState(null, '', '#servicos?aba=' + aba); abrirAba();
    };
    await abrirAba();
  }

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
  async function abaServicos(c) {
    const { data, error } = await sb.from('servicos').select('*').eq('empresa_id', APP.empresa.id)
      .order('ordem').order('nome');
    if (error) throw error;
    servicos = data || [];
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

    if (!cats.includes(filtroCat)) filtroCat = 'todas';
    $('#filtroCat').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; filtroCat = b.dataset.c; desenharServicos(); };
    $('#btnNovoServ').onclick = () => abrirServico(null);
    $('#btnCalcPac').onclick = () => CALC_PACOTES.abrir(APP);
    desenharServicos();
  }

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
          </div>
          <i class="bi bi-chevron-right muted"></i>
        </button>
      </div>`;
    }).join('');
    $$('[data-serv]').forEach(b => b.onclick = () => abrirServico(servicos.find(s => s.id === b.dataset.serv)));
  }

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
    durServ = D.ligarDuracao('sDur', marcarDur);
    $('#sDurRap').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { durServ.set(b.dataset.m); marcarDur(); } };
  }
  let durServ = null;
  const marcarDur = () => $$('#sDurRap button').forEach(b => b.classList.toggle('ativo', b.dataset.m === String($('#sDur').value)));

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
    let cabelo = false, lash = false;
    const verBlocos = () => {
      const cat = $('#sCat').value;
      cabelo = APP.temArea('cabelo') && cat !== 'cilios';
      lash = APP.temArea('cilios') && cat === 'cilios';
      $('#sRetQCol').classList.toggle('d-none', !cabelo);
      $('#sLashCol').classList.toggle('d-none', !lash);
    };
    $('#sCat').onchange = verBlocos; verBlocos();
    $('#sCuidLash').value = s?.categoria === 'cilios' ? (s?.cuidados || '') : '';
    $('#sCuidLashPadrao').onclick = () => { $('#sCuidLash').value = CUIDADOS_LASH; };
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
    const e0 = APP.empresa;
    $('#sSinalTipo').options[0].textContent = e0.sinal_modo === 'desligado' ? 'Padrão do studio (desligado)' : `Padrão do studio (${e0.sinal_percentual}%)`;
    $('#sSinalTipo').value = s?.sinal_valor == null ? 'padrao' : Number(s.sinal_valor) > 0 ? 'valor' : 'nao';
    $('#sSinal').value = s?.sinal_valor > 0 ? Number(s.sinal_valor).toFixed(2) : '';
    const verSinal = () => $('#sSinal').classList.toggle('d-none', $('#sSinalTipo').value !== 'valor');
    $('#sSinalTipo').onchange = verSinal; verSinal();
    // promoção em destaque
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
    const prev = () => {
      const url = fotoNova ? URL.createObjectURL(fotoNova) : fotoUrl;
      $('#sFotoPrev').style.backgroundImage = url ? `${D.cssUrl(url)}` : '';
      $('#sFotoPrev').innerHTML = url ? '' : '<i class="bi bi-image"></i>';
      $('#sTirarFoto').classList.toggle('d-none', !url);
      $('#sAjustarFoto').classList.toggle('d-none', !url);
    };
    const enquadrar = async (fonte) => {
      const b = await window.RECORTE.abrir(fonte, { titulo: 'Enquadrar a foto do serviço' });
      if (b) { fotoNova = new File([b], 'servico.webp', { type: 'image/webp' }); prev(); }
    };
    prev();
    $('#sFoto').value = '';
    $('#sFoto').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) enquadrar(f); };
    $('#sAjustarFoto').onclick = () => enquadrar(fotoNova || fotoUrl);
    $('#sTirarFoto').onclick = () => { fotoNova = null; fotoUrl = null; prev(); };

    const m = bootstrap.Modal.getOrCreateInstance('#mServ');
    $('#fServ').onsubmit = async (ev) => {
      ev.preventDefault();
      const dur = durServ.get();
      if (dur < 5 || dur > D.DUR_MAX) return toast('Coloque a duração: de 5 minutos até 12 horas.', 'erro');
      const btn = $('#sSalvar'); carregando(btn, true, 'Salvando...');
      try {
        if (fotoNova) fotoUrl = await APP.enviarImagem(fotoNova, 'servico');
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
        if ($('#sPromo').checked && !dados.promo_ate) throw new Error('Escolha até quando vale a promoção.');
        if (lash) dados.cuidados = $('#sCuidLash').value.trim() || null;
        if (cabelo) Object.assign(dados, {
          retorno_horas: $('#sRetQ').checked ? (Number($('#sRetH').value) || 72) : null,
          retorno_min: $('#sRetQ').checked ? (Number($('#sRetMin').value) || 30) : null,
          retorno_nome: $('#sRetQ').checked ? ($('#sRetNome').value.trim() || null) : null,
          cuidados: $('#sRetQ').checked ? ($('#sCuidados').value.trim() || null) : null,
        });
        if (novo) dados.ordem = servicos.length;
        const r = novo ? await sb.from('servicos').insert(dados) : await sb.from('servicos').update(dados).eq('id', s.id);
        if (r.error) throw r.error;
        toast(novo ? 'Serviço cadastrado!' : 'Serviço atualizado!', 'ok');
        m.hide(); abrirAba();
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(btn, false);
    };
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
  function abaHorarios(c) {
    const e = APP.empresa;
    const h = e.horarios || {};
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
            <label class="form-label">Aceitar agendamentos até</label>
            <select class="form-select mb-3" id="hDias">${[7, 15, 30, 45, 60, 90].map(v => `<option value="${v}" ${e.dias_abertos_link === v ? 'selected' : ''}>${v} dias à frente</option>`).join('')}</select>
            <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="hLink" ${e.link_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="hLink">Link de agendamento ligado</label></div>
            <div class="muted small mt-1">Desligue quando estiver de férias ou com a agenda cheia.</div>
          </div>
          <button class="btn btn-rose w-100 mt-3 py-3" id="btnSalvarHor"><i class="bi bi-check2 me-1"></i> Salvar horários</button>
        </div>
      </div>`;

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
        dias_abertos_link: Number($('#hDias').value), link_ativo: $('#hLink').checked,
      });
      carregando(btn, false);
    };
  }

  // =================================================================
  //  SINAL E PIX
  // =================================================================
  function abaSinal(c) {
    const e = APP.empresa;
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
                <div class="col-6"><label class="form-label">Valor do sinal</label>
                  <div class="input-group"><input class="form-control" id="sgPerc" type="number" min="1" max="100" value="${e.sinal_percentual ?? 30}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">% do serviço</span></div>
                  <div class="muted small mt-1">Dá para pôr um valor fixo em cada serviço.</div></div>
                <div class="col-6 so-obrig"><label class="form-label">Prazo para pagar</label>
                  <select class="form-select" id="sgPrazo">${[[15, '15 minutos'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [360, '6 horas'], [720, '12 horas'], [1440, '24 horas']]
                    .map(([v, t]) => `<option value="${v}" ${Number(e.sinal_prazo_min) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
                  <div class="muted small mt-1">Depois disso o horário é liberado.</div></div>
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
    const marcar = () => {
      $$('#modosSinal button').forEach(b => b.classList.toggle('ativo', b.dataset.m === modo));
      $('#regrasSinal').classList.toggle('d-none', modo === 'desligado');
      $$('.so-obrig').forEach(x => x.classList.toggle('d-none', modo !== 'obrigatorio'));
    };
    marcar();
    $('#modosSinal').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { modo = b.dataset.m; marcar(); } };
    const dadosPix = () => ({ tipo: $('#sgTipo').value, chave: $('#sgChave').value.trim(), nome: $('#sgNome').value.trim(), cidade: $('#sgCidade').value.trim() });
    $('#sgTeste').onclick = () => {
      const p = dadosPix();
      if (!p.chave || !p.nome || !p.cidade) return toast('Preencha chave, nome e cidade.', 'erro');
      if (!window.PIX || !window.qrcode) return toast('Não consegui gerar o QR agora. Recarregue a página.', 'erro');
      const cod = window.PIX.payload({ ...p, valor: 1, txid: 'TESTE', descricao: 'Teste DuoTech' });
      $('#sgQr').innerHTML = `<div class="pix-qr">${window.PIX.qrSvg(cod)}</div><div class="muted small">Pague com o app do seu banco: se aparecer o seu nome e cair na sua conta, está certo.</div>`;
    };
    $('#sgSalvar').onclick = async () => {
      const p = dadosPix();
      if (modo !== 'desligado' && (!p.chave || !p.nome || !p.cidade)) return toast('Para cobrar sinal, preencha sua chave Pix, nome e cidade.', 'erro');
      const perc = Math.round(Number($('#sgPerc').value));
      if (modo !== 'desligado' && !(perc >= 1 && perc <= 100)) return toast('O sinal precisa ser de 1% a 100%.', 'erro');
      const btn = $('#sgSalvar'); carregando(btn, true, 'Salvando...');
      await APP.salvarEmpresa({
        sinal_modo: modo, sinal_percentual: perc || 30, sinal_prazo_min: Number($('#sgPrazo').value),
        sinal_regras: $('#sgRegras').value.trim() || null,
        pix_tipo: p.tipo, pix_chave: p.chave || null, pix_nome: p.nome || null, pix_cidade: p.cidade || null,
      });
      carregando(btn, false);
    };
  }

  // =================================================================
  //  FOLGAS E BLOQUEIOS
  // =================================================================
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
      let ini, fim;
      if (tipo === 'dia') {
        ini = new Date($('#fData1').value + 'T00:00');
        fim = new Date(($('#fData2').value || $('#fData1').value) + 'T00:00'); fim.setDate(fim.getDate() + 1);
      } else {
        ini = new Date($('#fData1').value + 'T' + $('#fH1').value);
        fim = new Date($('#fData1').value + 'T' + $('#fH2').value);
      }
      if (!(fim > ini)) return toast('O fim precisa ser depois do início.', 'erro');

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

    $$('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Remover este bloqueio? Os horários voltam a ficar livres.')) return;
      const { error } = await sb.from('bloqueios').delete().eq('id', b.dataset.del);
      if (error) return toast(erroPt(error), 'erro');
      toast('Bloqueio removido.', 'ok'); abrirAba();
    });
  }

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
