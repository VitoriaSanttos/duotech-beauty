/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO                                  (1.54)
 * =====================================================================
 *  Corrigir o que já aconteceu, direto na ficha da cliente:
 *   - CORRIGIR.atendimento(app, a, cliente, depois)
 *       edita QUALQUER atendimento do histórico (data, hora, serviço,
 *       valor, desconto, situação, pagamento, observações e se ele conta
 *       como sessão de um pacote). Com a = null, REGISTRA um atendimento
 *       que já aconteceu e não foi lançado.
 *   - CORRIGIR.pacote(app, p, depois)
 *       edita o pacote (nome, início, total de sessões, sessões já usadas,
 *       validade, valor, forma e quando recebe, encerrado ou ativo) e mostra
 *       quais atendimentos estão contando como sessão.
 *  Quem grava é o banco (funções agendamento_corrigir e pacote_corrigir,
 *  sql/atualizacao-1.54.sql). Ele confere se a cliente é do studio, se o
 *  pacote é dela, não deixa passar do total de sessões e mantém o
 *  financeiro e o estoque certos sozinho.
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando } = D;
  const STATUS = [['concluido', 'Concluído'], ['agendado', 'Agendado'], ['confirmado', 'Confirmado'], ['em_atendimento', 'Atendendo'], ['cancelado', 'Cancelado'], ['faltou', 'Faltou']];
  const FORMAS = [['', 'A definir'], ['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao_credito', 'Crédito'], ['cartao_debito', 'Débito'], ['pacote', 'Pacote'], ['cortesia', 'Cortesia']];
  const QUANDO = [['inicio', 'No início (pagou ao fechar)'], ['fim', 'No fim'], ['sessao', 'A cada sessão']];

  function modal(id, html) {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
    return bootstrap.Modal.getOrCreateInstance('#' + id);
  }
  const opcoes = (lista, v) => lista.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('');
  // datas: o banco guarda em UTC; aqui mostramos e lemos no horário do aparelho
  const dataLocal = (iso) => { const d = new Date(iso); return D.isoLocal ? D.isoLocal(d) : d.toISOString().slice(0, 10); };
  const horaLocal = (iso) => { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const paraIso = (data, hora) => new Date(`${data}T${hora || '09:00'}:00`).toISOString();
  // a ficha da cliente pode ficar aberta por trás: escondemos e reabrimos depois
  function esconderFicha() { const f = bootstrap.Modal.getInstance('#mFicha'); if (f) f.hide(); }

  // ------------------------------------------------------------------
  //  ATENDIMENTO (editar ou registrar)
  // ------------------------------------------------------------------
  async function atendimento(app, a, cliente, depois) {
    const novo = !a;
    const [{ data: servs }, pacotes] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, duracao_min, ativo').eq('empresa_id', app.empresa.id).order('nome'),
      window.PACOTES ? PACOTES.daCliente(cliente.id).catch(() => []) : [],
    ]);
    a = a || { inicio: new Date().toISOString(), status: 'concluido', pago: true, forma: 'pix', preco: 0, desconto: 0 };
    const preco = a.preco != null ? a.preco : a.valor;
    const dur = a.fim ? Math.round((new Date(a.fim) - new Date(a.inicio)) / 60000) : '';
    const servOps = [['', a.servico && !a.servico_id ? `${a.servico} (sem cadastro)` : '— escolha —']].concat((servs || []).filter(s => s.ativo || s.id === a.servico_id).map(s => [s.id, s.nome]));
    const pacOps = [['', 'Não conta em pacote']].concat(pacotes.map(p => [p.id, `${p.descricao} · ${p.sessoes_usadas}/${p.sessoes_total} usadas${p.ativo ? '' : ' (encerrado)'}`]));
    esconderFicha();
    const m = modal('mCorrigirAt', `<form class="modal-content" id="caForm">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-pencil-square me-1" style="color:var(--rose)"></i>${novo ? 'Registrar atendimento' : 'Editar atendimento'}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <p class="muted small mb-2">${esc(cliente.nome)}${novo ? ' · use para lançar algo que já aconteceu e não foi registrado.' : ''}</p>
        <div class="row g-2">
          <div class="col-12 col-sm-5"><label class="form-label" for="caData">Data</label><input class="form-control" type="date" id="caData" required value="${dataLocal(a.inicio)}"></div>
          <div class="col-7 col-sm-4"><label class="form-label" for="caHora">Hora</label><input class="form-control" type="time" id="caHora" required value="${horaLocal(a.inicio)}"></div>
          <div class="col-5 col-sm-3"><label class="form-label" for="caDur">Minutos</label><input class="form-control" type="number" min="5" step="5" id="caDur" value="${esc(dur)}" placeholder="60"></div>
          <div class="col-12"><label class="form-label" for="caServ">Serviço</label><select class="form-select" id="caServ">${opcoes(servOps, a.servico_id || '')}</select></div>
          <div class="col-6"><label class="form-label" for="caPreco">Valor (R$)</label><input class="form-control" type="number" min="0" step="0.01" id="caPreco" value="${esc(preco ?? 0)}"></div>
          <div class="col-6"><label class="form-label" for="caDesc">Desconto (R$)</label><input class="form-control" type="number" min="0" step="0.01" id="caDesc" value="${esc(a.desconto ?? 0)}"></div>
          <div class="col-6"><label class="form-label" for="caStatus">Situação</label><select class="form-select" id="caStatus">${opcoes(STATUS, a.status)}</select></div>
          <div class="col-6"><label class="form-label" for="caForma">Forma de pagamento</label><select class="form-select" id="caForma">${opcoes(FORMAS, a.forma || a.forma_pagamento || '')}</select></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="caPago" ${a.pago ? 'checked' : ''}><label class="form-check-label" for="caPago">Já foi pago</label></div></div>
          ${app.temRecurso && !app.temRecurso('pacotes') ? '' : `<div class="col-12"><label class="form-label" for="caPac">Conta como sessão de pacote?</label><select class="form-select" id="caPac">${opcoes(pacOps, a.pacote_id || '')}</select>
            <div class="form-text">Escolha o pacote para este atendimento contar como sessão dele (ex.: a cliente começou o pacote neste dia). Ele precisa estar como <b>Concluído</b>.</div></div>`}
          <div class="col-12"><label class="form-label" for="caObs">Observações</label><textarea class="form-control" id="caObs" rows="2">${esc(a.observacoes || '')}</textarea></div>
        </div>
        <div class="small text-danger mt-2" id="caErro" hidden></div>
      </div>
      <div class="modal-footer justify-content-between">
        <div>${novo ? '' : '<button type="button" class="btn btn-link text-danger text-decoration-none" id="caExcluir"><i class="bi bi-trash me-1"></i>Excluir</button>'}</div>
        <div class="d-flex gap-2"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="caSalvar"><i class="bi bi-check2 me-1"></i>Salvar</button></div>
      </div></form>`);
    const el = $('#mCorrigirAt');
    let salvou = false;
    el.addEventListener('hidden.bs.modal', () => depois && depois(salvou), { once: true });

    // escolher serviço novo sugere o preço e a duração dele
    $('#caServ').onchange = () => {
      const s = (servs || []).find(x => x.id === $('#caServ').value); if (!s) return;
      if (novo || !Number($('#caPreco').value)) $('#caPreco').value = s.preco;
      if (!$('#caDur').value) $('#caDur').value = s.duracao_min;
    };
    // escolher um pacote já deixa como "Pacote" e "Concluído"
    const pac = $('#caPac');
    if (pac) pac.onchange = () => {
      if (pac.value) { $('#caForma').value = 'pacote'; $('#caStatus').value = 'concluido'; $('#caPago').checked = true; }
      else if ($('#caForma').value === 'pacote') $('#caForma').value = '';
    };

    const erro = (t) => { const e = $('#caErro'); e.textContent = t; e.hidden = false; };
    $('#caForm').onsubmit = async (ev) => {
      ev.preventDefault();
      if (!$('#caData').value || !$('#caHora').value) return erro('Coloque a data e a hora.');
      const s = (servs || []).find(x => x.id === $('#caServ').value);
      const dados = {
        inicio: paraIso($('#caData').value, $('#caHora').value),
        status: $('#caStatus').value, pago: $('#caPago').checked,
        forma_pagamento: $('#caForma').value,
        preco: Number($('#caPreco').value || 0), desconto: Number($('#caDesc').value || 0),
        observacoes: $('#caObs').value,
      };
      if ($('#caDur').value) dados.duracao_min = parseInt($('#caDur').value, 10);
      if (s) { dados.servico_id = s.id; dados.servico_nome = s.nome; }
      else if (novo) return erro('Escolha o serviço.');
      if (dados.desconto > dados.preco) return erro('O desconto não pode ser maior que o valor.');
      if (pac) dados.pacote_id = pac.value;
      if (dados.pacote_id && dados.status !== 'concluido') return erro('Para contar no pacote, deixe a situação como Concluído.');
      if (novo) dados.cliente_id = cliente.id;
      const btn = $('#caSalvar'); carregando(btn, true, 'Salvando...');
      const { error } = await sb.rpc('agendamento_corrigir', { p_id: novo ? null : a.id, p: dados });
      carregando(btn, false);
      if (error) return erro(erroPt(error));
      salvou = true; toast(novo ? 'Atendimento registrado. 💖' : 'Atendimento corrigido. 💖', 'ok'); m.hide();
    };
    const ex = $('#caExcluir');
    if (ex) ex.onclick = async () => {
      if (!confirm('Excluir este atendimento do histórico? Se ele contava como sessão de pacote, a sessão volta para o pacote. O valor sai do financeiro.')) return;
      const { error } = await sb.from('agendamentos').delete().eq('id', a.id);
      if (error) return erro(erroPt(error));
      salvou = true; toast('Atendimento excluído.', 'ok'); m.hide();
    };
    m.show();
  }

  // ------------------------------------------------------------------
  //  PACOTE
  // ------------------------------------------------------------------
  async function pacote(app, p, depois) {
    const [{ data: servs }, { data: sessoes }] = await Promise.all([
      sb.from('servicos').select('id, nome, ativo').eq('empresa_id', app.empresa.id).order('nome'),
      sb.rpc('pacote_sessoes', { p_id: p.id }),
    ]);
    const ligadas = sessoes || [];
    const servOps = [['', 'Qualquer serviço']].concat((servs || []).filter(s => s.ativo || s.id === p.servico_id).map(s => [s.id, s.nome]));
    esconderFicha();
    const m = modal('mCorrigirPac', `<form class="modal-content" id="cpForm">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-box2-heart me-1" style="color:var(--rose)"></i>Editar pacote</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="row g-2">
          <div class="col-12"><label class="form-label" for="cpNome">Nome do pacote</label><input class="form-control" id="cpNome" required maxlength="120" value="${esc(p.descricao)}"></div>
          <div class="col-6"><label class="form-label" for="cpIni">Começou em</label><input class="form-control" type="date" id="cpIni" value="${dataLocal(p.criado_em)}"></div>
          <div class="col-6"><label class="form-label" for="cpVal">Vale até</label><input class="form-control" type="date" id="cpVal" value="${esc(p.validade || '')}"><div class="form-text">Vazio = sem validade.</div></div>
          <div class="col-6"><label class="form-label" for="cpTot">Total de sessões</label><input class="form-control" type="number" min="1" max="200" id="cpTot" value="${p.sessoes_total}"></div>
          <div class="col-6"><label class="form-label" for="cpUsa">Sessões já usadas</label><input class="form-control" type="number" min="${ligadas.length}" max="200" id="cpUsa" value="${p.sessoes_usadas}"></div>
          <div class="col-12"><div class="form-text mt-0">${ligadas.length ? `${ligadas.length} atendimento(s) do histórico contam neste pacote (listados abaixo). Se ela fez sessões antes de usar o sistema, some aqui em "já usadas".` : 'Nenhum atendimento do histórico está ligado a este pacote. Para ligar um, edite o atendimento no Histórico da cliente.'}</div></div>
          <div class="col-12"><label class="form-label" for="cpServ">Serviço</label><select class="form-select" id="cpServ">${opcoes(servOps, p.servico_id || '')}</select></div>
          <div class="col-6"><label class="form-label" for="cpValor">Valor do pacote (R$)</label><input class="form-control" type="number" min="0" step="0.01" id="cpValor" value="${esc(p.valor)}"></div>
          <div class="col-6"><label class="form-label" for="cpForma">Forma</label><select class="form-select" id="cpForma">${opcoes(FORMAS.filter(f => f[0] && f[0] !== 'pacote' && f[0] !== 'cortesia'), p.forma_pagamento || 'pix')}</select></div>
          <div class="col-12"><label class="form-label" for="cpQuando">Quando recebe</label><select class="form-select" id="cpQuando">${opcoes(QUANDO, p.pagamento || 'inicio')}</select>
            <div class="form-text">Mudar aqui não refaz lançamentos antigos: se mudar, confira o Financeiro.</div></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="cpAtivo" ${p.ativo ? 'checked' : ''}><label class="form-check-label" for="cpAtivo">Pacote ativo (desligue para encerrar; ligue para reabrir)</label></div></div>
        </div>
        ${ligadas.length ? `<div class="mt-3"><div class="fw-600 small mb-1" style="color:var(--plum)">Sessões que contam neste pacote</div><div class="lista">${ligadas.map((s, i) => `<div class="item"><div class="hora" style="min-width:34px">${i + 1}ª</div><div class="corpo"><div class="t">${esc(s.servico)}</div><div class="s">${new Date(s.inicio).toLocaleDateString('pt-BR')} · ${D.horaBR(s.inicio)}</div></div></div>`).join('')}</div></div>` : ''}
        <div class="small text-danger mt-2" id="cpErro" hidden></div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="cpSalvar"><i class="bi bi-check2 me-1"></i>Salvar</button></div></form>`);
    const el = $('#mCorrigirPac');
    let salvou = false;
    el.addEventListener('hidden.bs.modal', () => depois && depois(salvou), { once: true });
    const erro = (t) => { const e = $('#cpErro'); e.textContent = t; e.hidden = false; };
    $('#cpForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const tot = parseInt($('#cpTot').value, 10), usa = parseInt($('#cpUsa').value, 10);
      if (!(tot >= 1)) return erro('Coloque o total de sessões.');
      if (!(usa >= 0)) return erro('Coloque quantas sessões já foram usadas (0 se nenhuma).');
      if (usa > tot) return erro('As sessões usadas não podem passar do total.');
      if (usa < ligadas.length) return erro(`Há ${ligadas.length} atendimento(s) contando neste pacote. Para diminuir, desligue o pacote nesses atendimentos no Histórico.`);
      const dados = {
        descricao: $('#cpNome').value.trim(), inicio: $('#cpIni').value, validade: $('#cpVal').value,
        sessoes_total: tot, sessoes_usadas: usa, valor: Number($('#cpValor').value || 0),
        forma_pagamento: $('#cpForma').value, pagamento: $('#cpQuando').value,
        servico_id: $('#cpServ').value, ativo: $('#cpAtivo').checked,
      };
      const btn = $('#cpSalvar'); carregando(btn, true, 'Salvando...');
      const { data, error } = await sb.rpc('pacote_corrigir', { p_id: p.id, p: dados });
      carregando(btn, false);
      if (error) return erro(erroPt(error));
      salvou = true;
      toast(Number(dados.valor) !== Number(p.valor) && data && data.lancamentos !== 1 ? 'Pacote corrigido. O valor mudou: confira o Financeiro.' : 'Pacote corrigido. 💖', 'ok');
      m.hide();
    };
    m.show();
  }

  window.CORRIGIR = { atendimento, pacote };
})();
