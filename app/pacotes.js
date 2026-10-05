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

  function garantirModal(id, html) {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
  }

  async function daCliente(clienteId) {
    const { data, error } = await sb.from('pacotes').select('*, servicos(nome)').eq('cliente_id', clienteId).order('criado_em', { ascending: false });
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
          </div>
          <div class="text-end"><b style="color:var(--plum);font-size:1.1rem">${r}</b><div class="small muted">de ${p.sessoes_total}</div></div>
        </div>
        <div class="pacote-barra"><span style="width:${pct}%"></span></div>
        ${emUso(p) ? `<div class="d-flex justify-content-end mt-1"><button class="btn btn-link btn-sm text-decoration-none text-danger p-0" data-encerrar="${p.id}">Encerrar pacote</button></div>` : ''}
      </div>`; }).join('')}</div>`;
  }

  function ligarCartoes(box, depois) {
    $$('[data-encerrar]', box).forEach(b => b.onclick = async () => {
      if (!confirm('Encerrar este pacote? As sessões que sobraram não poderão mais ser usadas.')) return;
      const { error } = await sb.from('pacotes').update({ ativo: false }).eq('id', b.dataset.encerrar);
      if (error) return toast(erroPt(error), 'erro');
      toast('Pacote encerrado.', 'ok'); depois && depois();
    });
  }

  // ---------- vender ----------
  async function vender(app, c, depois) {
    const { data: servs } = await sb.from('servicos').select('id, nome, preco, dias_retorno').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome');
    if (!servs || !servs.length) return toast('Cadastre seus serviços primeiro.', 'info');
    garantirModal('mPacote', `
      <form class="modal-content" id="fPacote">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-box2-heart me-1" style="color:var(--rose)"></i>Pacote para ${esc(pn(c.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-12"><label class="form-label">Serviço</label>
            <select class="form-select" id="pkServ">${servs.map(s => `<option value="${s.id}" data-preco="${s.preco}">${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select></div>
          <div class="col-12"><div class="small muted mb-1"><i class="bi bi-calculator me-1"></i>Sugestões da calculadora (toque para usar)</div><div class="pk-sug" id="pkSug"></div></div>
          <div class="col-6"><label class="form-label">Sessões</label><input class="form-control" type="number" id="pkSess" min="2" max="50" value="4" required></div>
          <div class="col-6"><label class="form-label">Valor do pacote</label><input class="form-control" type="number" id="pkValor" min="0" step="0.01" required></div>
          <div class="col-12 small" id="pkEconomia"></div>
          <div class="col-6"><label class="form-label">Vale por</label><select class="form-select" id="pkValid">
            ${[60, 90, 120, 180, 365].map(d => `<option value="${d}" ${d === 120 ? 'selected' : ''}>${d >= 365 ? '1 ano' : d + ' dias'}</option>`).join('')}<option value="0">Sem validade</option></select></div>
          <div class="col-6 d-flex align-items-end"><div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="pkPago" checked><label class="form-check-label" for="pkPago">Já recebi</label></div></div>
          <div class="col-12"><div class="formas" id="pkFormas" style="grid-template-columns:repeat(4,1fr)">${FORMAS.map(([k, n, ic], i) =>
            `<button type="button" data-f="${k}" class="${i === 0 ? 'ativo' : ''}"><i class="bi ${ic}"></i>${n}</button>`).join('')}</div></div>
        </div></div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="pkSalvar"><i class="bi bi-check2 me-1"></i>Vender pacote</button></div>
      </form>`);
    let forma = 'pix', valorMexido = false;
    const preco = () => Number($('#pkServ').selectedOptions[0].dataset.preco || 0);
    const serv = () => servs.find(s => s.id === $('#pkServ').value);
    const C = window.CALC_PACOTES;
    const escolher = (n) => {   // aplica a sugestão da calculadora: sessões, valor e validade
      $('#pkSess').value = n; valorMexido = false;
      $('#pkValid').value = String(C.validade(n, serv()?.dias_retorno));
      atualizar();
    };
    const atualizar = () => {
      const n = Number($('#pkSess').value || 0), cheio = preco() * n;
      if (!valorMexido && n > 0) $('#pkValor').value = C.sugerir(preco(), n).total.toFixed(2);
      const ind = C.indicado(serv()?.dias_retorno);
      $('#pkSug').innerHTML = preco() > 0 ? C.SESSOES.map(k => `<button type="button" data-n="${k}" class="${k === n ? 'ativo' : ''}">${k === ind ? '⭐ ' : ''}${k}× ${moeda(C.sugerir(preco(), k).total)}</button>`).join('') : '';
      const v = Number($('#pkValor').value || 0);
      $('#pkEconomia').innerHTML = n > 0 && cheio > v
        ? `<span style="color:var(--ok)"><i class="bi bi-piggy-bank me-1"></i>Ela economiza ${moeda(cheio - v)} (avulso sairia ${moeda(cheio)}) · ${moeda(v / n)} por sessão</span>` : '';
    };
    $('#pkServ').onchange = () => escolher(C.indicado(serv()?.dias_retorno));
    $('#pkSug').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) escolher(Number(b.dataset.n)); };
    $('#pkSess').oninput = atualizar;
    $('#pkValor').oninput = () => { valorMexido = true; atualizar(); };
    $('#pkFormas').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; forma = b.dataset.f; $$('#pkFormas button').forEach(x => x.classList.toggle('ativo', x === b)); };
    escolher(C.indicado(serv()?.dias_retorno));
    const m = bootstrap.Modal.getOrCreateInstance('#mPacote');
    $('#fPacote').onsubmit = async (ev) => {
      ev.preventDefault();
      const n = parseInt($('#pkSess').value, 10), valor = Number($('#pkValor').value || 0), dias = Number($('#pkValid').value);
      if (!(n >= 2)) return toast('O pacote precisa ter pelo menos 2 sessões.', 'erro');
      const serv = servs.find(s => s.id === $('#pkServ').value);
      const btn = $('#pkSalvar'); carregando(btn, true, 'Salvando...');
      const { data: p, error } = await sb.from('pacotes').insert({
        empresa_id: app.empresa.id, cliente_id: c.id, servico_id: serv.id, descricao: `${n} sessões de ${serv.nome}`,
        sessoes_total: n, valor, forma_pagamento: forma, validade: dias ? D.isoLocal(new Date(Date.now() + dias * 864e5)) : null,
      }).select().single();
      if (error) { carregando(btn, false); return toast(erroPt(error), 'erro'); }
      if (valor > 0) {
        const { error: e2 } = await sb.from('financeiro').insert({ empresa_id: app.empresa.id, tipo: 'entrada', categoria: 'Pacote',
          descricao: `${p.descricao} · ${c.nome}`, valor, forma, data: D.hojeISO(), pago: $('#pkPago').checked, pacote_id: p.id });
        if (e2) toast('Pacote criado, mas não entrou no financeiro: ' + erroPt(e2), 'erro');
      }
      carregando(btn, false); m.hide(); toast('Pacote vendido! 📦', 'ok');
      if (confirm('Pacote vendido! Quer enviar o recibo para a cliente?')) {
        RECIBO.abrir(app, { numero: String(p.id).slice(0, 6).toUpperCase(), data: D.hojeISO(), cliente: c.nome, whatsapp: c.whatsapp,
          itens: [{ nome: p.descricao + (p.validade ? ` (vale até ${D.dataBR(p.validade)})` : ''), valor }], desconto: 0, total: valor,
          forma, pago: $('#pkPago').checked, pacote: { descricao: p.descricao, total: n, restam: n } });
      }
      depois && depois();
    };
    m.show();
  }

  // ---------- agenda: pacote que serve para este atendimento ----------
  async function paraAtendimento(a) {
    if (!a.cliente_id) return null;
    const lista = await daCliente(a.cliente_id).catch(() => []);
    return lista.find(p => emUso(p) && (!p.servico_id || p.servico_id === a.servico_id)) || null;
  }

  async function usar(pacoteId, agendamentoId) {
    const { data, error } = await sb.rpc('pacote_usar', { p_pacote: pacoteId, p_agendamento: agendamentoId });
    if (error) throw error;
    if (data && data.erro) throw new Error(data.erro);
    return data;
  }

  window.PACOTES = { daCliente, cartoes, ligarCartoes, vender, paraAtendimento, usar, emUso, restam };
})();
