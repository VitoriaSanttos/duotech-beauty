// =====================================================================
//  Cupons de desconto no link de agendamento — Serviços → Cupons  (1.13)
//  A cliente digita o código ao confirmar o horário; o banco confere
//  validade, limite de usos, serviço e "só no primeiro atendimento".
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  const textoDesc = (k) => k.tipo === 'pct' ? `${Number(k.valor)}% off` : `${moeda(k.valor)} off`;

  async function aba(c, app) {
    const [{ data: lista, error }, { data: servs }] = await Promise.all([
      sb.from('cupons').select('*').eq('empresa_id', app.empresa.id).order('ativo', { ascending: false }).order('criado_em', { ascending: false }),
      sb.from('servicos').select('id, nome').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
    ]);
    if (error) throw error;
    const nomeServ = (id) => (servs || []).find(s => s.id === id)?.nome;
    const hoje = D.hojeISO();
    c.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <p class="muted small mb-0 flex-grow-1">Crie um código, divulgue no Instagram ou no WhatsApp e a cliente usa ao agendar pelo seu link.</p>
        <button class="btn btn-rose" id="btnNovoCupom"><i class="bi bi-plus-lg me-1"></i>Novo cupom</button>
      </div>
      ${!lista.length ? `<div class="card-db vazio"><i class="bi bi-ticket-perforated"></i>Nenhum cupom ainda.
        <div class="small mt-2">Ideias: <b>PRIMEIRAVEZ</b> (10% para clientes novas), <b>NIVER</b> no mês do aniversário, <b>BLACKFRIDAY</b>.</div></div>`
      : `<div class="row g-2">${lista.map(k => {
        const vencido = k.validade && k.validade < hoje, esgotado = k.limite_usos && k.usos >= k.limite_usos;
        const sit = !k.ativo ? 'Pausado' : vencido ? 'Vencido' : esgotado ? 'Esgotado' : 'Ativo';
        return `<div class="col-md-6 col-xxl-4"><div class="cupom-card ${sit === 'Ativo' ? '' : 'off'}">
          <div class="cupom-cod">${esc(k.codigo)}</div>
          <div class="flex-grow-1 small">
            <b style="color:var(--plum)">${textoDesc(k)}</b> · <span class="${sit === 'Ativo' ? '' : 'text-danger'}">${sit}</span>
            <div class="muted">${k.servico_id ? esc(nomeServ(k.servico_id) || 'serviço removido') : 'todos os serviços'}${k.so_primeira ? ' · 1º atendimento' : ''}</div>
            <div class="muted">Usado ${k.usos}${k.limite_usos ? ` de ${k.limite_usos}` : ''} vez(es)${k.validade ? ` · até ${dataBR(k.validade)}` : ''}</div>
          </div>
          <div class="d-flex flex-column gap-1">
            <button class="btn btn-soft btn-icon" title="Copiar divulgação" data-div="${k.id}"><i class="bi bi-megaphone"></i></button>
            <button class="btn btn-ghost btn-icon" title="${k.ativo ? 'Pausar' : 'Ativar'}" data-tog="${k.id}"><i class="bi ${k.ativo ? 'bi-pause-fill' : 'bi-play-fill'}"></i></button>
          </div>
        </div></div>`; }).join('')}</div>`}`;

    $('#btnNovoCupom').onclick = () => novo(app, servs || [], () => aba(c, app));
    $$('[data-tog]', c).forEach(b => b.onclick = async () => {
      const k = lista.find(x => x.id === b.dataset.tog);
      const { error: e } = await sb.from('cupons').update({ ativo: !k.ativo }).eq('id', k.id);
      if (e) return toast(erroPt(e), 'erro');
      aba(c, app);
    });
    $$('[data-div]', c).forEach(b => b.onclick = async () => {
      const k = lista.find(x => x.id === b.dataset.div);
      const txt = `💖 Cupom *${k.codigo}*: ${textoDesc(k)}${k.servico_id ? ` em ${nomeServ(k.servico_id)}` : ''}${k.so_primeira ? ' no seu primeiro atendimento' : ''}!` +
        `${k.validade ? `\nVale até ${dataBR(k.validade)}.` : ''}${k.limite_usos ? `\nSó ${k.limite_usos} vagas!` : ''}` +
        `\n\nÉ só agendar pelo link e colocar o cupom na hora de confirmar 👇\n${location.origin}/${app.empresa.slug}`;
      try { await navigator.clipboard.writeText(txt); toast('Texto copiado! Cole no Instagram ou no WhatsApp 💖', 'ok'); }
      catch (e) { prompt('Copie o texto:', txt); }
    });
  }

  function novo(app, servs, depois) {
    if (!$('#mCupom')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mCupom" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mCupom .modal-dialog').innerHTML = `
      <form class="modal-content" id="fCupom">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-ticket-perforated me-1" style="color:var(--rose)"></i>Novo cupom</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-12"><label class="form-label">Código</label>
            <input class="form-control text-uppercase" id="kCod" required maxlength="20" placeholder="Ex.: PRIMEIRAVEZ" autocomplete="off">
            <div class="form-text">Só letras e números, sem espaço (3 a 20).</div></div>
          <div class="col-6"><label class="form-label">Desconto</label>
            <select class="form-select" id="kTipo"><option value="pct">Porcentagem (%)</option><option value="valor">Valor (R$)</option></select></div>
          <div class="col-6"><label class="form-label">Quanto</label><input class="form-control" type="number" id="kValor" min="1" step="0.01" required inputmode="decimal" placeholder="10"></div>
          <div class="col-12"><label class="form-label">Vale para</label>
            <select class="form-select" id="kServ"><option value="">Todos os serviços</option>${servs.map(s => `<option value="${s.id}">${esc(s.nome)}</option>`).join('')}</select></div>
          <div class="col-6"><label class="form-label">Válido até <span class="muted">(opcional)</span></label><input class="form-control" type="date" id="kVal" min="${D.hojeISO()}"></div>
          <div class="col-6"><label class="form-label">Limite de usos <span class="muted">(opcional)</span></label><input class="form-control" type="number" id="kLim" min="1" step="1" placeholder="sem limite"></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="kPrim">
            <label class="form-check-label" for="kPrim">Só no primeiro atendimento (clientes novas)</label></div></div>
        </div></div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="kSalvar"><i class="bi bi-check2 me-1"></i>Criar cupom</button></div>
      </form>`;
    const m = bootstrap.Modal.getOrCreateInstance('#mCupom');
    $('#kCod').oninput = (e) => { e.target.value = e.target.value.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, ''); };
    $('#fCupom').onsubmit = async (ev) => {
      ev.preventDefault();
      const codigo = $('#kCod').value, tipo = $('#kTipo').value, valor = Number($('#kValor').value);
      if (!/^[A-Z0-9]{3,20}$/.test(codigo)) return toast('O código precisa ter de 3 a 20 letras ou números.', 'erro');
      if (tipo === 'pct' && valor > 100) return toast('A porcentagem vai até 100%.', 'erro');
      const btn = $('#kSalvar'); carregando(btn, true, 'Salvando...');
      const { error } = await sb.from('cupons').insert({ empresa_id: app.empresa.id, codigo, tipo, valor,
        servico_id: $('#kServ').value || null, validade: $('#kVal').value || null,
        limite_usos: $('#kLim').value ? parseInt($('#kLim').value, 10) : null, so_primeira: $('#kPrim').checked });
      carregando(btn, false);
      if (error) return toast(/cupons_codigo_uk|duplicate/i.test(error.message) ? 'Você já tem um cupom com esse código.' : erroPt(error), 'erro');
      m.hide(); toast('Cupom criado! 🏷️', 'ok'); depois && depois();
    };
    m.show();
  }

  window.CUPONS = { aba };
})();
