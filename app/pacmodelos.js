// =====================================================================
//  Modelos de pacote — Serviços → Pacotes   (1.16)
//  Ex.: "Pacote de escova" · 4 sessões semanais de 120 min, com valores
//  por tipo/tamanho de cabelo, recebido no fim do pacote. Na venda (ficha
//  da cliente) é só escolher o modelo e a variação.
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, duracaoTxt } = D;

  const FREQ = [['7', 'Toda semana'], ['14', 'A cada 15 dias'], ['21', 'A cada 3 semanas'], ['30', 'Todo mês'], ['', 'Livre (ela marca quando quiser)']];
  const RECEBE = {
    inicio: ['bi-cash-coin', 'No início', 'Ela paga ao fechar o pacote.'],
    fim: ['bi-flag', 'No fim do pacote', 'Fica em "A receber" e você recebe na última sessão.'],
    sessao: ['bi-arrow-repeat', 'A cada sessão', 'Entra no caixa o valor ÷ sessões a cada atendimento.'],
  };
  const freqTxt = (d) => !d ? 'livre' : d == 7 ? 'semanal' : d == 14 ? 'quinzenal' : d == 30 ? 'mensal' : `a cada ${d} dias`;
  const faixa = (v) => {
    const vs = (v || []).map(x => Number(x.valor || 0)).filter(x => x > 0);
    if (!vs.length) return '—';
    const a = Math.min(...vs), b = Math.max(...vs);
    return a === b ? moeda(a) : `${moeda(a)} a ${moeda(b)}`;
  };

  async function lista(app, soAtivos) {
    let q = sb.from('pacote_modelos').select('*').eq('empresa_id', app.empresa.id).order('ordem').order('nome');
    if (soAtivos) q = q.eq('ativo', true);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  async function aba(c, app) {
    const [modelos, { data: servs }] = await Promise.all([
      lista(app),
      sb.from('servicos').select('id, nome, preco, duracao_min').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
    ]);
    const nomeServ = (id) => (servs || []).find(s => s.id === id)?.nome;
    c.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <p class="muted small mb-0 flex-grow-1">Cadastre seus pacotes uma vez (com os valores por tipo ou tamanho) e, na ficha da cliente, é só escolher na hora de vender.</p>
        <button class="btn btn-rose" id="btnNovoPm"><i class="bi bi-plus-lg me-1"></i>Novo pacote</button>
      </div>
      ${!modelos.length ? `<div class="card-db vazio"><i class="bi bi-box2-heart"></i>Nenhum pacote cadastrado ainda.
        <div class="small mt-2">Exemplo: <b>Pacote de escova</b> · 4 sessões semanais de 2h · valor por tamanho de cabelo · recebe no fim.</div>
        <button class="btn btn-soft btn-sm mt-3" id="btnExemploPm"><i class="bi bi-magic me-1"></i>Começar pelo exemplo</button></div>`
      : `<div class="row g-2">${modelos.map(m => `<div class="col-md-6 col-xxl-4"><div class="pm-card ${m.ativo ? '' : 'off'}">
          <div class="d-flex align-items-start gap-2">
            <i class="bi bi-box2-heart fs-3" style="color:var(--rose)"></i>
            <div class="flex-grow-1">
              <div class="fw-600" style="color:var(--plum)">${esc(m.nome)}${m.ativo ? '' : ' <span class="muted small">(pausado)</span>'}</div>
              <div class="small muted">${m.sessoes} sessões · ${freqTxt(m.intervalo_dias)}${m.duracao_min ? ' · ' + duracaoTxt(m.duracao_min) + ' cada' : ''}${m.servico_id ? ' · ' + esc(nomeServ(m.servico_id) || 'serviço removido') : ''}</div>
              <div class="small"><i class="bi ${RECEBE[m.pagamento][0]} me-1" style="color:var(--rose)"></i>Recebe ${RECEBE[m.pagamento][1].toLowerCase()}</div>
            </div>
            <b style="color:var(--plum);white-space:nowrap" class="small">${faixa(m.variacoes)}</b>
          </div>
          ${(m.variacoes || []).length > 1 ? `<div class="pm-vars">${m.variacoes.map(v => `<span>${esc(v.nome)} · <b>${moeda(v.valor)}</b></span>`).join('')}</div>` : ''}
          <div class="d-flex gap-2 justify-content-end mt-2">
            <button class="btn btn-ghost btn-sm" data-tog="${m.id}"><i class="bi ${m.ativo ? 'bi-pause-fill' : 'bi-play-fill'} me-1"></i>${m.ativo ? 'Pausar' : 'Ativar'}</button>
            <button class="btn btn-soft btn-sm" data-ed="${m.id}"><i class="bi bi-pencil me-1"></i>Editar</button>
          </div>
        </div></div>`).join('')}</div>
        <p class="muted small mt-3"><i class="bi bi-info-circle me-1"></i>Para vender: Clientes → ficha da cliente → Pacotes → Vender pacote.</p>`}`;
    const recarregar = () => aba(c, app);
    $('#btnNovoPm').onclick = () => editar(app, servs || [], null, recarregar);
    const ex = $('#btnExemploPm');
    if (ex) ex.onclick = () => editar(app, servs || [], { nome: 'Pacote de escova', sessoes: 4, intervalo_dias: 7, duracao_min: 120, pagamento: 'fim',
      variacoes: [{ nome: 'Cabelo curto', valor: '' }, { nome: 'Cabelo médio', valor: '' }, { nome: 'Cabelo longo', valor: '' }] }, recarregar);
    $$('[data-ed]', c).forEach(b => b.onclick = () => editar(app, servs || [], modelos.find(m => m.id === b.dataset.ed), recarregar));
    $$('[data-tog]', c).forEach(b => b.onclick = async () => {
      const m = modelos.find(x => x.id === b.dataset.tog);
      const { error } = await sb.from('pacote_modelos').update({ ativo: !m.ativo }).eq('id', m.id);
      if (error) return toast(erroPt(error), 'erro');
      recarregar();
    });
  }

  function editar(app, servs, m, depois) {
    m = m || { sessoes: 4, intervalo_dias: 7, pagamento: 'inicio', variacoes: [{ nome: '', valor: '' }] };
    if (!$('#mPm')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mPm" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mPm .modal-dialog').innerHTML = `
      <form class="modal-content" id="fPm">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-box2-heart me-1" style="color:var(--rose)"></i>${m.id ? 'Editar pacote' : 'Novo pacote'}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-12"><label class="form-label">Nome do pacote</label>
            <input class="form-control" id="pmNome" required maxlength="80" placeholder="Ex.: Pacote de escova" value="${esc(m.nome || '')}"></div>
          <div class="col-12"><label class="form-label">Serviço de cada sessão</label>
            <select class="form-select" id="pmServ"><option value="">Qualquer serviço</option>${servs.map(s => `<option value="${s.id}" data-dur="${s.duracao_min || ''}" ${s.id === m.servico_id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
            <div class="form-text">A sessão é descontada do pacote quando você conclui esse serviço na agenda.</div></div>
          <div class="col-6"><label class="form-label">Sessões</label><input class="form-control" type="number" id="pmSess" min="2" max="60" required value="${m.sessoes}"></div>
          <div class="col-6"><label class="form-label">Duração de cada</label>
            <div class="input-group"><input class="form-control" type="number" id="pmDur" min="5" max="600" step="5" value="${m.duracao_min || ''}" placeholder="120"><span class="input-group-text">min</span></div></div>
          <div class="col-12"><label class="form-label">Frequência</label>
            <select class="form-select" id="pmFreq">${FREQ.map(([v, n]) => `<option value="${v}" ${String(m.intervalo_dias || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
            <div class="form-text" id="pmDuraTxt"></div></div>
          <div class="col-12"><label class="form-label">Quando você recebe</label>
            <div class="pm-recebe" id="pmRecebe">${Object.entries(RECEBE).map(([k, [ic, n, d]]) =>
              `<button type="button" data-p="${k}" class="${m.pagamento === k ? 'ativo' : ''}"><i class="bi ${ic}"></i><b>${n}</b><span>${d}</span></button>`).join('')}</div></div>
          <div class="col-12"><label class="form-label mb-1">Valores por tipo / tamanho</label>
            <div class="form-text mt-0 mb-2">Ex.: Cabelo curto, médio, longo · ou Liso, Ondulado, Cacheado. Se o valor é um só, deixe uma linha.</div>
            <div id="pmVars"></div>
            <button type="button" class="btn btn-ghost btn-sm mt-1" id="pmAddVar"><i class="bi bi-plus-lg me-1"></i>Adicionar tipo/tamanho</button></div>
        </div></div>
        <div class="modal-footer">
          ${m.id ? '<button type="button" class="btn btn-link text-danger text-decoration-none me-auto" id="pmExcluir">Excluir</button>' : ''}
          <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="pmSalvar"><i class="bi bi-check2 me-1"></i>Salvar</button></div>
      </form>`;
    let pag = m.pagamento;
    const linha = (v) => `<div class="pm-var row g-2 mb-2">
      <div class="col-7"><input class="form-control" data-vn maxlength="40" placeholder="Ex.: Cabelo médio" value="${esc(v.nome || '')}"></div>
      <div class="col-4"><div class="input-group"><span class="input-group-text">R$</span><input class="form-control" type="number" data-vv min="0" step="0.01" inputmode="decimal" placeholder="560" value="${v.valor === '' || v.valor == null ? '' : Number(v.valor)}"></div></div>
      <div class="col-1 d-flex align-items-center"><button type="button" class="btn btn-link text-danger p-0" data-rm title="Tirar"><i class="bi bi-x-lg"></i></button></div>
      <div class="col-12 small muted" data-vs></div></div>`;
    const box = $('#pmVars');
    box.innerHTML = (m.variacoes && m.variacoes.length ? m.variacoes : [{ nome: '', valor: '' }]).map(linha).join('');
    const resumo = () => {
      const n = Number($('#pmSess').value || 0), f = Number($('#pmFreq').value || 0);
      $('#pmDuraTxt').textContent = n > 1 && f ? `O pacote dura cerca de ${Math.round(((n - 1) * f) / 7 + 1)} semanas (${n} sessões, ${freqTxt(f)}).` : '';
      $$('.pm-var', box).forEach(r => {
        const v = Number($('[data-vv]', r).value || 0);
        $('[data-vs]', r).textContent = v > 0 && n > 1 ? `${moeda(v / n)} por sessão` : '';
      });
    };
    box.oninput = resumo;
    box.onclick = (e) => { if (e.target.closest('[data-rm]')) { if ($$('.pm-var', box).length > 1) e.target.closest('.pm-var').remove(); resumo(); } };
    $('#pmAddVar').onclick = () => { box.insertAdjacentHTML('beforeend', linha({ nome: '', valor: '' })); $$('[data-vn]', box).pop().focus(); };
    $('#pmSess').oninput = resumo; $('#pmFreq').onchange = resumo;
    $('#pmServ').onchange = () => { const d = $('#pmServ').selectedOptions[0].dataset.dur; if (d && !$('#pmDur').value) $('#pmDur').value = d; };
    $('#pmRecebe').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; pag = b.dataset.p; $$('#pmRecebe button').forEach(x => x.classList.toggle('ativo', x === b)); };
    resumo();
    const modal = bootstrap.Modal.getOrCreateInstance('#mPm');
    if ($('#pmExcluir')) $('#pmExcluir').onclick = async () => {
      if (!confirm(`Excluir o pacote "${m.nome}"? Os pacotes já vendidos continuam na ficha das clientes.`)) return;
      const { error } = await sb.from('pacote_modelos').delete().eq('id', m.id);
      if (error) return toast(erroPt(error), 'erro');
      modal.hide(); toast('Pacote excluído.', 'ok'); depois && depois();
    };
    $('#fPm').onsubmit = async (ev) => {
      ev.preventDefault();
      const variacoes = $$('.pm-var', box).map(r => ({ nome: $('[data-vn]', r).value.trim(), valor: Number($('[data-vv]', r).value || 0) }))
        .filter(v => v.nome || v.valor > 0);
      if (!variacoes.length) return toast('Coloque pelo menos um valor.', 'erro');
      if (variacoes.some(v => !(v.valor > 0))) return toast('Falta o valor de algum tipo/tamanho.', 'erro');
      if (variacoes.length > 1 && variacoes.some(v => !v.nome)) return toast('Dê um nome para cada tipo/tamanho (ex.: Cabelo médio).', 'erro');
      if (variacoes.length > 12) return toast('Use no máximo 12 tipos/tamanhos.', 'erro');
      const n = parseInt($('#pmSess').value, 10);
      if (!(n >= 2 && n <= 60)) return toast('O pacote precisa ter de 2 a 60 sessões.', 'erro');
      const dados = { empresa_id: app.empresa.id, nome: $('#pmNome').value.trim(), servico_id: $('#pmServ').value || null, sessoes: n,
        intervalo_dias: $('#pmFreq').value ? Number($('#pmFreq').value) : null, duracao_min: $('#pmDur').value ? Number($('#pmDur').value) : null,
        pagamento: pag, variacoes };
      const btn = $('#pmSalvar'); carregando(btn, true, 'Salvando...');
      const { error } = m.id ? await sb.from('pacote_modelos').update(dados).eq('id', m.id) : await sb.from('pacote_modelos').insert(dados);
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      modal.hide(); toast('Pacote salvo! 📦', 'ok'); depois && depois();
    };
    modal.show();
  }

  window.PAC_MODELOS = { aba, lista, freqTxt, RECEBE, FREQ };
})();
