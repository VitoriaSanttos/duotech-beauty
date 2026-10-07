// =====================================================================
//  Pacotes de sessões — vender na ficha da cliente, usar ao concluir
//  o atendimento na agenda (a sessão é descontada no banco).   (1.10)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, linkWa } = D;
  const pn = (n) => (n || '').split(' ')[0];
  const FORMAS = [['pix', 'Pix', 'bi-qr-code'], ['dinheiro', 'Dinheiro', 'bi-cash'], ['cartao_credito', 'Crédito', 'bi-credit-card'],
    ['cartao_debito', 'Débito', 'bi-credit-card-2-front']];

  const vencido = (p) => p.validade && p.validade < D.hojeISO();
  const restam = (p) => Math.max(0, p.sessoes_total - p.sessoes_usadas);
  const emUso = (p) => p.ativo && restam(p) > 0 && !vencido(p);
  const aReceber = (p) => (p.financeiro || []).filter(f => f.tipo === 'entrada' && !f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);

  function garantirModal(id, html) {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
  }

  async function daCliente(clienteId) {
    const { data, error } = await sb.from('pacotes').select('*, servicos(nome), financeiro(valor, pago, tipo)').eq('cliente_id', clienteId).order('criado_em', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  // ---------- aba "Pacotes" da ficha ----------
  function cartoes(lista) {
    if (!lista.length) return '<div class="vazio py-2"><i class="bi bi-box2-heart"></i>Nenhum pacote ainda. Venda sessões adiantadas e garanta o retorno dela.</div>';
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
        ${emUso(p) || aReceber(p) > 0 ? `<div class="d-flex justify-content-end gap-3 mt-1">
          ${aReceber(p) > 0 ? `<button class="btn btn-soft btn-sm" data-receber="${p.id}"><i class="bi bi-cash-coin me-1"></i>Receber</button>` : ''}
          ${emUso(p) ? `<button class="btn btn-link btn-sm text-decoration-none text-danger p-0" data-encerrar="${p.id}">Encerrar pacote</button>` : ''}</div>` : ''}
      </div>`; }).join('')}</div>`;
  }

  function ligarCartoes(box, depois, app) {
    $$('[data-receber]', box).forEach(b => b.onclick = async () => { if (await receberFim(app || window.APP, b.dataset.receber)) depois && depois(); });
    $$('[data-encerrar]', box).forEach(b => b.onclick = async () => {
      if (!confirm('Encerrar este pacote? As sessões que sobraram não poderão mais ser usadas.')) return;
      const { error } = await sb.from('pacotes').update({ ativo: false }).eq('id', b.dataset.encerrar);
      if (error) return toast(erroPt(error), 'erro');
      toast('Pacote encerrado.', 'ok'); depois && depois();
    });
  }

  // ---------- vender ----------
  const RECEBE_CURTO = { inicio: ['bi-cash-coin', 'No início'], fim: ['bi-flag', 'No fim'], sessao: ['bi-arrow-repeat', 'A cada sessão'] };
  const VALIDADES = [30, 60, 90, 120, 180, 365];
  // data da k-ésima sessão: a cada N dias, ou todo mês no mesmo dia (31 vira o último dia do mês)
  function dataSessao(ini, dias, k) {
    const d = new Date(ini);
    if (dias !== 30) { d.setDate(d.getDate() + dias * k); return d; }
    const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + k);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }

  async function vender(app, c, depois) {
    const [{ data: servs }, modelos] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, dias_retorno, duracao_min').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
      window.PAC_MODELOS ? PAC_MODELOS.lista(app, true).catch(() => []) : [],
    ]);
    if (!servs || !servs.length) return toast('Cadastre seus serviços primeiro.', 'info');
    const amanha = D.isoLocal(new Date(Date.now() + 864e5));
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
    let forma = 'pix', valorMexido = false, pagamento = 'inicio', modelo = null, variacao = null, duracao = null;
    const preco = () => Number($('#pkServ').selectedOptions[0].dataset.preco || 0);
    const serv = () => servs.find(s => s.id === $('#pkServ').value);
    const C = window.CALC_PACOTES;
    const freq = () => Number($('#pkFreq').value || 0);
    const validadePara = (n, f) => { const precisa = (n - 1) * f + 30; return VALIDADES.find(d => d >= precisa) || 0; };
    const datas = () => {
      const n = Number($('#pkSess').value || 0), f = freq();
      if (!$('#pkAgendar').checked || !f || n < 2 || !$('#pkAgData').value || !$('#pkAgHora').value) return [];
      const ini = new Date(`${$('#pkAgData').value}T${$('#pkAgHora').value}`);
      return Array.from({ length: n }, (_, k) => dataSessao(ini, f, k));
    };
    const fimPrevisto = () => {   // dia em que o pacote termina (para o "receber no fim")
      const ds = datas(); if (ds.length) return D.isoLocal(ds[ds.length - 1]);
      const n = Number($('#pkSess').value || 0), f = freq();
      if (f) return D.isoLocal(dataSessao(new Date(), f, n - 1));
      return D.isoLocal(new Date(Date.now() + 28 * 864e5));
    };
    const escolher = (n) => {   // aplica a sugestão da calculadora: sessões, valor e validade
      $('#pkSess').value = n; valorMexido = false;
      $('#pkValid').value = String(C.validade(n, serv()?.dias_retorno));
      atualizar();
    };
    const atualizar = () => {
      const n = Number($('#pkSess').value || 0), cheio = preco() * n;
      if (!modelo && !valorMexido && n > 0) $('#pkValor').value = C.sugerir(preco(), n).total.toFixed(2);
      const ind = C.indicado(serv()?.dias_retorno);
      $('#pkSugBox').classList.toggle('d-none', !!modelo);
      $('#pkSug').innerHTML = preco() > 0 ? C.SESSOES.map(k => `<button type="button" data-n="${k}" class="${k === n ? 'ativo' : ''}">${k === ind ? '⭐ ' : ''}${k}× ${moeda(C.sugerir(preco(), k).total)}</button>`).join('') : '';
      const v = Number($('#pkValor').value || 0);
      $('#pkEconomia').innerHTML = !modelo && n > 0 && cheio > v
        ? `<span style="color:var(--ok)"><i class="bi bi-piggy-bank me-1"></i>Ela economiza ${moeda(cheio - v)} (avulso sairia ${moeda(cheio)}) · ${moeda(v / n)} por sessão</span>`
        : n > 1 && v > 0 ? `<span class="muted">${moeda(v / n)} por sessão</span>` : '';
      // recebimento
      $$('#pkRecebe button').forEach(x => x.classList.toggle('ativo', x.dataset.p === pagamento));
      $('#pkPagoBox').classList.toggle('invisible', pagamento !== 'inicio');
      $('#pkFormaTit').textContent = pagamento === 'inicio' ? 'Forma de pagamento' : 'Como ela vai pagar (dá para mudar depois)';
      $('#pkRecebeTxt').innerHTML = pagamento === 'fim' ? `<i class="bi bi-hourglass-split me-1"></i>${moeda(v)} fica em <b>Financeiro → A receber</b> para ${D.dataBR(fimPrevisto())}. Na última sessão o sistema pergunta se ela pagou.`
        : pagamento === 'sessao' ? `<i class="bi bi-arrow-repeat me-1"></i>A cada sessão concluída entra ${moeda(n > 0 ? v / n : 0)} no seu caixa.`
        : 'Entra no financeiro hoje.';
      // agendar
      $('#pkAgBox').classList.toggle('d-none', !freq());
      $('#pkAgCampos').classList.toggle('d-none', !$('#pkAgendar').checked);
      const ds = datas();
      $('#pkAgDatas').innerHTML = ds.length ? '<i class="bi bi-calendar-heart me-1"></i>' + ds.map(d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })).join(' · ')
        + ` às ${$('#pkAgHora').value} · ${D.duracaoTxt(duracao || serv()?.duracao_min || 60)} cada` : '';
    };
    const usarVariacao = (i) => {
      variacao = modelo.variacoes[i] || null;
      $$('#pkVars button').forEach((b, k) => b.classList.toggle('ativo', k === i));
      if (variacao) { $('#pkValor').value = Number(variacao.valor).toFixed(2); valorMexido = true; }
      atualizar();
    };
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
    if (modelos.length === 1) usarModelo(modelos[0].id); else escolher(C.indicado(serv()?.dias_retorno));
    const m = bootstrap.Modal.getOrCreateInstance('#mPacote');
    $('#fPacote').onsubmit = async (ev) => {
      ev.preventDefault();
      const n = parseInt($('#pkSess').value, 10), valor = Number($('#pkValor').value || 0), dias = Number($('#pkValid').value);
      if (!(n >= 2 && n <= 60)) return toast('O pacote precisa ter de 2 a 60 sessões.', 'erro');
      if (modelo && (modelo.variacoes || []).length > 1 && !variacao) return toast('Escolha o tipo / tamanho.', 'erro');
      if (pagamento !== 'inicio' && !(valor > 0)) return toast('Coloque o valor do pacote.', 'erro');
      const s = serv(), ds = datas();
      const fim = fimPrevisto();
      const descricao = modelo ? `${modelo.nome}${variacao && variacao.nome ? ' · ' + variacao.nome : ''} (${n} sessões)` : `${n} sessões de ${s.nome}`;
      let validade = dias ? D.isoLocal(new Date(Date.now() + dias * 864e5)) : null;
      if (validade && ds.length && validade < fim) validade = fim;   // a validade nunca acaba antes da última sessão marcada
      const btn = $('#pkSalvar'); carregando(btn, true, 'Salvando...');
      const { data: p, error } = await sb.from('pacotes').insert({
        empresa_id: app.empresa.id, cliente_id: c.id, servico_id: s.id, descricao, sessoes_total: n, valor, forma_pagamento: forma, validade,
        modelo_id: modelo ? modelo.id : null, pagamento, intervalo_dias: freq() || null,
      }).select().single();
      if (error) { carregando(btn, false); return toast(erroPt(error), 'erro'); }
      const pagoAgora = pagamento === 'inicio' && $('#pkPago').checked;
      if (valor > 0 && pagamento !== 'sessao') {
        const lanc = pagamento === 'fim'
          ? { descricao: `${p.descricao} · ${c.nome} (receber no fim)`, data: fim, vencimento: fim, pago: false }
          : { descricao: `${p.descricao} · ${c.nome}`, data: D.hojeISO(), pago: pagoAgora };
        const { error: e2 } = await sb.from('financeiro').insert({ empresa_id: app.empresa.id, tipo: 'entrada', categoria: 'Pacote', valor, forma, pacote_id: p.id, ...lanc });
        if (e2) toast('Pacote criado, mas não entrou no financeiro: ' + erroPt(e2), 'erro');
      }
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
    return new Promise(ok => { el.addEventListener('hidden.bs.modal', () => ok(recebeu), { once: true }); m.show(); });
  }

  // ---------- agenda: pacote que serve para este atendimento ----------
  async function paraAtendimento(a) {
    if (!a.cliente_id) return null;
    const lista = await daCliente(a.cliente_id).catch(() => []);
    const serve = (p) => emUso(p) && (!p.servico_id || p.servico_id === a.servico_id);
    return lista.find(p => p.id === a.pacote_id && serve(p)) || lista.find(serve) || null;   // o pacote já ligado à sessão vem primeiro
  }

  async function usar(pacoteId, agendamentoId) {
    const { data, error } = await sb.rpc('pacote_usar', { p_pacote: pacoteId, p_agendamento: agendamentoId });
    if (error) throw error;
    if (data && data.erro) throw new Error(data.erro);
    return data;
  }

  window.PACOTES = { daCliente, cartoes, ligarCartoes, vender, paraAtendimento, usar, emUso, restam, receberFim };
})();
