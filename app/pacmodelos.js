/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Cuida dos MODELOS de pacote: o "cardápio" de pacotes do studio, cadastrado
 * uma vez em Serviços e horários -> aba Pacotes. Na hora de vender (ficha da
 * cliente -> Pacotes -> Vender pacote, arquivo pacotes.js) basta escolher o
 * modelo e o tipo/tamanho, sem redigitar nada.
 *
 * Um modelo guarda: nome, serviço de cada sessão (ou "qualquer"), número de
 * sessões, duração de cada uma, frequência (semanal, quinzenal...), quando a
 * profissional recebe (início, fim ou a cada sessão) e os VALORES POR TIPO /
 * TAMANHO (campo "variacoes", ex.: Cabelo curto R$ 480, médio R$ 560, longo
 * R$ 640). O mesmo pacote dá mais ou menos trabalho conforme o cabelo, então
 * faz sentido ter preços diferentes dentro de um modelo só.
 *
 * Tabela: pacote_modelos (pacotes já vendidos ficam em "pacotes" e não
 * mudam se o modelo for editado ou excluído).
 *
 * Não é uma tela própria: publica window.PAC_MODELOS (final do arquivo).
 *   - app/servicos.js chama PAC_MODELOS.aba(c, APP) para desenhar a aba.
 *   - app/pacotes.js usa PAC_MODELOS.lista (modelos ativos), FREQ e RECEBE.
 *
 * Mapa: FREQ / RECEBE / freqTxt / faixa (textos e contas) -> lista() (busca)
 *       -> aba() (desenha os cartões) -> editar() (janela de criar/editar).
 * Ferramentas (sb, $, moeda, duracaoTxt...): veja js/base.js.
 */
// =====================================================================
//  Modelos de pacote — Serviços → Pacotes   (1.16)
//  Ex.: "Pacote de escova" · 4 sessões semanais de 120 min, com valores
//  por tipo/tamanho de cabelo, recebido no fim do pacote. Na venda (ficha
//  da cliente) é só escolher o modelo e a variação.
// =====================================================================
(function () {
  // D = window.DB (js/base.js); a linha de baixo pega só o que vamos usar.
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, duracaoTxt } = D;

  // FREQ = opções de frequência: [dias entre sessões, texto]. '' = livre (a
  // cliente marca quando quiser; aí não dá para marcar as sessões de antemão).
  // RECEBE = os 3 jeitos de receber: [ícone, nome, explicação].
  //   inicio: paga ao fechar o pacote (dinheiro garantido logo).
  //   fim:    fica em Financeiro -> "A receber" e ela paga na última sessão
  //           (bom para quem tem receio de pagar tudo antes).
  //   sessao: a cada atendimento entra valor ÷ sessões (parece "avulso", mas
  //           com o preço e o compromisso do pacote).
  const FREQ = [['7', 'Toda semana'], ['14', 'A cada 15 dias'], ['21', 'A cada 3 semanas'], ['30', 'Todo mês'], ['', 'Livre (ela marca quando quiser)']];
  const RECEBE = {
    inicio: ['bi-cash-coin', 'No início', 'Ela paga ao fechar o pacote.'],
    fim: ['bi-flag', 'No fim do pacote', 'Fica em "A receber" e você recebe na última sessão.'],
    sessao: ['bi-arrow-repeat', 'A cada sessão', 'Entra no caixa o valor ÷ sessões a cada atendimento.'],
  };
  // freqTxt(7) -> "semanal", freqTxt(14) -> "quinzenal", freqTxt(21) ->
  // "a cada 21 dias", freqTxt('') -> "livre". (Usa == de propósito, para o
  // texto '7' também valer como o número 7.)
  // faixa(variacoes) -> o menor e o maior valor. Ex.: 480, 560, 640 ->
  // "R$ 480,00 a R$ 640,00"; um valor só -> "R$ 480,00"; nenhum -> "—".
  const freqTxt = (d) => !d ? 'livre' : d == 7 ? 'semanal' : d == 14 ? 'quinzenal' : d == 30 ? 'mensal' : `a cada ${d} dias`;
  const faixa = (v) => {
    const vs = (v || []).map(x => Number(x.valor || 0)).filter(x => x > 0);
    if (!vs.length) return '—';
    const a = Math.min(...vs), b = Math.max(...vs);
    return a === b ? moeda(a) : `${moeda(a)} a ${moeda(b)}`;
  };

  // lista(app, soAtivos): devolve os modelos do studio em ordem.
  // Com soAtivos = true, só os que não estão pausados (é o que a venda usa).
  // Repare que a consulta (q) é montada aos poucos: o filtro de ativo só é
  // acrescentado se pedirem; o "await q" é que de fato vai ao banco.
  async function lista(app, soAtivos) {
    let q = sb.from('pacote_modelos').select('*').eq('empresa_id', app.empresa.id).order('ordem').order('nome');
    if (soAtivos) q = q.eq('ativo', true);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  // aba(c, app): desenha a aba Pacotes de Serviços e horários dentro de c.
  // Busca juntos os modelos e os serviços ativos (para mostrar o nome do
  // serviço de cada modelo e para o select da janela de edição).
  async function aba(c, app) {
    const [modelos, { data: servs }] = await Promise.all([
      lista(app),
      sb.from('servicos').select('id, nome, preco, duracao_min').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
    ]);
    const nomeServ = (id) => (servs || []).find(s => s.id === id)?.nome;
    // Desenha: a explicação, o botão "Novo pacote" e um cartão por modelo
    // (sessões, frequência, duração, serviço, quando recebe, faixa de valores e,
    // se houver mais de um, cada tipo/tamanho com seu preço) com os botões
    // Pausar/Ativar e Editar. Sem modelos: um exemplo e o botão
    // "Começar pelo exemplo".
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
    // recarregar = desenhar a aba de novo (passada para editar() chamar depois
    // de salvar). "Começar pelo exemplo" abre a janela já preenchida com o
    // Pacote de escova: 4 sessões semanais de 120 min, recebido no fim, com
    // 3 tamanhos de cabelo sem valor (ela só completa os preços).
    const recarregar = () => aba(c, app);
    $('#btnNovoPm').onclick = () => editar(app, servs || [], null, recarregar);
    const ex = $('#btnExemploPm');
    if (ex) ex.onclick = () => editar(app, servs || [], { nome: 'Pacote de escova', sessoes: 4, intervalo_dias: 7, duracao_min: 120, pagamento: 'fim',
      variacoes: [{ nome: 'Cabelo curto', valor: '' }, { nome: 'Cabelo médio', valor: '' }, { nome: 'Cabelo longo', valor: '' }] }, recarregar);
    // Editar abre a janela com o modelo; Pausar/Ativar inverte o "ativo".
    // Pausado não aparece na hora de vender, mas não some do cadastro.
    $$('[data-ed]', c).forEach(b => b.onclick = () => editar(app, servs || [], modelos.find(m => m.id === b.dataset.ed), recarregar));
    $$('[data-tog]', c).forEach(b => b.onclick = async () => {
      const m = modelos.find(x => x.id === b.dataset.tog);
      const { error } = await sb.from('pacote_modelos').update({ ativo: !m.ativo }).eq('id', m.id);
      if (error) return toast(erroPt(error), 'erro');
      recarregar();
    });
  }

  // editar(app, servs, m, depois): janela de criar/editar um modelo.
  // - m = o modelo (null = novo; aí começa com 4 sessões semanais, recebe no
  //   início e 1 linha de valor); depois = o que fazer ao salvar/excluir.
  // Cria a casca da janela (#mPm) só na primeira vez e troca o miolo.
  function editar(app, servs, m, depois) {
    m = m || { sessoes: 4, intervalo_dias: 7, pagamento: 'inicio', variacoes: [{ nome: '', valor: '' }] };
    if (!$('#mPm')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mPm" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    // Miolo da janela: nome, serviço, sessões, duração (campo pronto de
    // js/base.js: D.campoDuracao), frequência, os 3 botões de "Quando você
    // recebe" e a lista de "Valores por tipo / tamanho".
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
            ${D.campoDuracao('pmDur')}</div>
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
    // pag = jeito de receber escolhido.
    // linha(v) devolve o HTML de UMA linha de tipo/tamanho: nome, valor em R$,
    // o X para tirar e um espaço (data-vs) para "R$ 140,00 por sessão".
    let pag = m.pagamento;
    const linha = (v) => `<div class="pm-var row g-2 mb-2">
      <div class="col-7"><input class="form-control" data-vn maxlength="40" placeholder="Ex.: Cabelo médio" value="${esc(v.nome || '')}"></div>
      <div class="col-4"><div class="input-group"><span class="input-group-text">R$</span><input class="form-control" type="number" data-vv min="0" step="0.01" inputmode="decimal" placeholder="560" value="${v.valor === '' || v.valor == null ? '' : Number(v.valor)}"></div></div>
      <div class="col-1 d-flex align-items-center"><button type="button" class="btn btn-link text-danger p-0" data-rm title="Tirar"><i class="bi bi-x-lg"></i></button></div>
      <div class="col-12 small muted" data-vs></div></div>`;
    // Coloca as linhas que o modelo já tem (ou uma vazia).
    const box = $('#pmVars');
    box.innerHTML = (m.variacoes && m.variacoes.length ? m.variacoes : [{ nome: '', valor: '' }]).map(linha).join('');
    // resumo(): mostra quanto tempo o pacote dura e o valor por sessão de
    // cada tipo/tamanho. Ex.: 4 sessões semanais -> (4-1)*7/7+1 = cerca de 4
    // semanas; R$ 560 em 4 sessões -> R$ 140,00 por sessão.
    const resumo = () => {
      const n = Number($('#pmSess').value || 0), f = Number($('#pmFreq').value || 0);
      $('#pmDuraTxt').textContent = n > 1 && f ? `O pacote dura cerca de ${Math.round(((n - 1) * f) / 7 + 1)} semanas (${n} sessões, ${freqTxt(f)}).` : '';
      $$('.pm-var', box).forEach(r => {
        const v = Number($('[data-vv]', r).value || 0);
        $('[data-vs]', r).textContent = v > 0 && n > 1 ? `${moeda(v / n)} por sessão` : '';
      });
    };
    // Na lista de valores: digitar atualiza o resumo; o X tira a linha, mas
    // sempre fica pelo menos uma. "Adicionar tipo/tamanho" põe uma linha nova e
    // já coloca o cursor nela (focus).
    box.oninput = resumo;
    box.onclick = (e) => { if (e.target.closest('[data-rm]')) { if ($$('.pm-var', box).length > 1) e.target.closest('.pm-var').remove(); resumo(); } };
    $('#pmAddVar').onclick = () => { box.insertAdjacentHTML('beforeend', linha({ nome: '', valor: '' })); $$('[data-vn]', box).pop().focus(); };
    $('#pmSess').oninput = resumo; $('#pmFreq').onchange = resumo;
    // Duração: D.ligarDuracao (js/base.js) liga os campos de horas/minutos e
    // devolve get() e set(). Ao escolher um serviço, se a duração estiver vazia,
    // puxa a duração do serviço como sugestão.
    const durPm = D.ligarDuracao('pmDur');
    if (m.duracao_min) durPm.set(m.duracao_min); else { $('#pmDurH').value = ''; }
    $('#pmServ').onchange = () => { const d = $('#pmServ').selectedOptions[0].dataset.dur; if (d && !durPm.get()) durPm.set(d); };
    // Botões de "Quando você recebe": marca o escolhido.
    $('#pmRecebe').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; pag = b.dataset.p; $$('#pmRecebe button').forEach(x => x.classList.toggle('ativo', x === b)); };
    resumo();
    // Excluir: pergunta antes e apaga o modelo. Os pacotes já vendidos não são
    // afetados (eles guardam uma cópia de tudo que precisam).
    const modal = bootstrap.Modal.getOrCreateInstance('#mPm');
    if ($('#pmExcluir')) $('#pmExcluir').onclick = async () => {
      if (!confirm(`Excluir o pacote "${m.nome}"? Os pacotes já vendidos continuam na ficha das clientes.`)) return;
      const { error } = await sb.from('pacote_modelos').delete().eq('id', m.id);
      if (error) return toast(erroPt(error), 'erro');
      modal.hide(); toast('Pacote excluído.', 'ok'); depois && depois();
    };
    // Salvar. Junta as linhas de tipo/tamanho e descarta as totalmente vazias.
    // Regras e o porquê:
    // - pelo menos um valor (senão não há preço para vender);
    // - toda linha precisa de valor maior que zero;
    // - com 2 ou mais linhas, cada uma precisa de nome (senão, na venda, ela não
    //   saberia qual é qual); com 1 linha só o nome pode ficar vazio;
    // - no máximo 12 tipos/tamanhos e de 2 a 60 sessões.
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
      // Monta os dados: frequência vazia vira null (livre); duração menor que
      // 5 min é tratada como "não informada". update se já existe, insert se é novo.
      const dados = { empresa_id: app.empresa.id, nome: $('#pmNome').value.trim(), servico_id: $('#pmServ').value || null, sessoes: n,
        intervalo_dias: $('#pmFreq').value ? Number($('#pmFreq').value) : null, duracao_min: durPm.get() >= 5 ? durPm.get() : null,
        pagamento: pag, variacoes };
      const btn = $('#pmSalvar'); carregando(btn, true, 'Salvando...');
      const { error } = m.id ? await sb.from('pacote_modelos').update(dados).eq('id', m.id) : await sb.from('pacote_modelos').insert(dados);
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      modal.hide(); toast('Pacote salvo! 📦', 'ok'); depois && depois();
    };
    modal.show();
  }

  // Publica para os outros arquivos: servicos.js usa PAC_MODELOS.aba e
  // pacotes.js usa PAC_MODELOS.lista, FREQ e RECEBE.
  window.PAC_MODELOS = { aba, lista, freqTxt, RECEBE, FREQ };
})();
