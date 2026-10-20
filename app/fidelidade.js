// =====================================================================
//  Clube fidelidade — ranking (top 5), prêmios e regras de pontos
// =====================================================================
/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO
 * =====================================================================
 *  Desenha a tela "Clube fidelidade" do painel, com 3 abas:
 *    - Ranking: as clientes mais fiéis, as que mais investiram e as que
 *      têm mais pontos (top 5), com botão para mandar um carinho no WhatsApp.
 *    - Prêmios: o "cardápio" de prêmios que a cliente troca por pontos.
 *    - Regras: quantos pontos vale cada R$ 1,00 e o vale de aniversário.
 *
 *  POR QUE UM CLUBE DE PONTOS? Cliente que acumula pontos tem um motivo
 *  a mais para voltar ao MESMO studio em vez de experimentar outro.
 *
 *  QUEM DÁ OS PONTOS É O BANCO (gatilho trg_agendamento_pontos):
 *    quando um atendimento fica CONCLUÍDO e PAGO (e não é cortesia), o
 *    banco calcula (preço - desconto) × pontos_por_real, arredonda para
 *    baixo e grava na tabela pontos_mov. Se a conclusão for desfeita, os
 *    pontos saem sozinhos. Este arquivo só configura as regras.
 *
 *  BANCO: rpc 'ranking_clientes', tabela 'recompensas' (prêmios) e os
 *  campos da empresa pontos_ativo, pontos_por_real e vale_aniversario.
 *
 *  COMO SE REGISTRA: window.PAGINAS_APP.fidelidade
 *
 *  MAPA: pagina() -> abrir() -> ranking() | premios() + editarPremio() | regras()
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, linkWa } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.fidelidade = { titulo: 'Clube fidelidade', fn: pagina };

  let APP, aba = 'ranking', periodo = 'mes';
  // pn = "primeiro nome". Ex.: pn('Ana Paula Souza') -> 'Ana'.
  // Usado nas mensagens, que ficam mais carinhosas só com o primeiro nome.
  const pn = (n) => (n || '').split(' ')[0];

  // pagina() desenha só os botões das abas e chama abrir() para o conteúdo.
  async function pagina(box, app) {
    APP = app;
    box.innerHTML = `
      <div class="abas" id="fdAbas">
        <button data-a="ranking"><i class="bi bi-trophy me-1"></i>Ranking</button>
        <button data-a="premios"><i class="bi bi-gift me-1"></i>Prêmios</button>
        <button data-a="regras"><i class="bi bi-sliders me-1"></i>Regras</button>
      </div>
      <div id="fdConteudo"></div>`;
    $('#fdAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; abrir(); } };
    await abrir();
  }

  // abrir() mostra um "esqueleto" cinza (carregando...) e depois chama a
  // função da aba atual. O truque { ranking, premios, regras }[aba] escolhe
  // a função pelo nome guardado em "aba". Se der erro (ex.: sem internet),
  // mostra a mensagem dentro da aba em vez de travar a tela.
  async function abrir() {
    $$('#fdAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    const c = $('#fdConteudo');
    c.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    try { await ({ ranking, premios, regras }[aba])(c); }
    catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  RANKING
  // =================================================================
  /*
   * ranking(c) — desenha os três pódios dentro de c.
   * O período define a data inicial (de): 1º dia do mês, 1º de janeiro
   * ou null (= desde sempre). A conta pesada é feita no banco pela rpc
   * 'ranking_clientes', que devolve { fieis, gastos, pontos }.
   */
  async function ranking(c) {
    const hoje = new Date();
    const de = periodo === 'mes' ? D.isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1))
      : periodo === 'ano' ? `${hoje.getFullYear()}-01-01` : null;
    const { data: r, error } = await sb.rpc('ranking_clientes', { eid: APP.empresa.id, p_de: de, p_ate: null });
    if (error) throw error;

    // bloco(...) monta um cartão de pódio. Recebe duas FUNÇÕES como
    // parâmetro: fmt (como escrever o valor, ex.: "3 visitas" ou "R$ 450,00")
    // e msg (o texto do WhatsApp para cada cliente). linkWa(numero, texto)
    // cria o link que abre a conversa já com a mensagem escrita.
    const bloco = (titulo, ic, cor, itens, fmt, vazio, msg) => `
      <div class="col-lg-4"><div class="card-db h-100">
        <div class="card-titulo"><h3><i class="bi ${ic} me-1" style="color:${cor}"></i> ${titulo}</h3></div>
        <div class="podio">${itens.map((x, i) => `
          <div class="pos">
            <span class="n">${i + 1}º</span>
            <a href="#" class="nome text-decoration-none" data-cli="${x.id}">${esc(x.nome)}</a>
            <span class="v">${fmt(x.valor)}</span>
            ${x.whatsapp ? `<a class="btn btn-ghost btn-icon" style="width:32px;height:32px" target="_blank" rel="noopener" title="Mandar mensagem"
              href="${linkWa(x.whatsapp, msg(x, i))}"><i class="bi bi-whatsapp" style="color:#25D366"></i></a>` : ''}
          </div>`).join('') || `<div class="vazio py-3">${vazio}</div>`}</div>
      </div></div>`;

    // Desenha os 3 pódios lado a lado. Ex. de mensagem gerada:
    // "Oi, Ana! 💖 Você é a 1ª cliente mais fiel do Studio Bela deste mês!"
    // Clicar no nome abre a ficha da cliente (função do arquivo de clientes).
    const nomeP = { mes: 'deste mês', ano: 'deste ano', sempre: 'de todos os tempos' }[periodo];
    c.innerHTML = `
      <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div class="filtros" id="fdPer">
          <button data-p="mes">Este mês</button><button data-p="ano">Este ano</button><button data-p="sempre">Sempre</button>
        </div>
        <span class="muted small ms-auto">Toque no nome para abrir a ficha · <i class="bi bi-whatsapp"></i> para mandar um carinho</span>
      </div>
      <div class="row g-3">
        ${bloco('Mais fiéis', 'bi-heart-fill', 'var(--rose)', r.fieis || [], (v) => `${v} visita${v == 1 ? '' : 's'}`, 'Ainda sem atendimentos concluídos.',
          (x, i) => `Oi, ${pn(x.nome)}! 💖 Você é a ${i + 1}ª cliente mais fiel do ${APP.empresa.nome} ${nomeP}! Obrigada pelo carinho de sempre ✨`)}
        ${bloco('Que mais investiram', 'bi-gem', 'var(--gold)', r.gastos || [], (v) => moeda(v), 'Ainda sem atendimentos concluídos.',
          (x) => `Oi, ${pn(x.nome)}! 💖 Você está no nosso Top 5 ${nomeP}! Obrigada por confiar no ${APP.empresa.nome} ✨`)}
        ${bloco('Mais pontos', 'bi-star-fill', '#D4A017', r.pontos || [], (v) => `${v} pts`, 'Ninguém com pontos ainda.',
          (x) => `Oi, ${pn(x.nome)}! ⭐ Você já tem ${x.valor} pontos no clube do ${APP.empresa.nome}! Quer trocar por um prêmio no próximo atendimento? 🎁`)}
      </div>
      <p class="muted small mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>"Mais pontos" mostra o saldo atual (independe do período).</p>`;
    $$('#fdPer button').forEach(b => b.classList.toggle('ativo', b.dataset.p === periodo));
    $('#fdPer').onclick = (e) => { const b = e.target.closest('button'); if (b) { periodo = b.dataset.p; abrir(); } };
    $$('[data-cli]', c).forEach(a => a.onclick = (ev) => { ev.preventDefault(); window.CLIENTES.abrirFicha(a.dataset.cli); });
  }

  // =================================================================
  //  PRÊMIOS
  // =================================================================
  // Prêmios prontos para a dona adicionar com um clique: [nome, pontos].
  const SUGESTOES = [['Design de sobrancelha grátis', 300], ['Esmaltação em gel grátis', 400], ['Hidratação de cílios', 150], ['R$ 20 de desconto', 200], ['Brinde surpresa 🎁', 100]];

  /*
   * premios(c) — lista os prêmios (tabela recompensas) e as sugestões.
   * ppr = pontos por real. Serve para mostrar quanto um prêmio "custa" em
   * dinheiro gasto. Ex.: 300 pontos com 1 ponto/real ≈ R$ 300 em serviços.
   * Isso ajuda a dona a não dar prêmio caro demais nem barato demais.
   */
  async function premios(c) {
    const { data, error } = await sb.from('recompensas').select('*').eq('empresa_id', APP.empresa.id).order('pontos');
    if (error) throw error;
    const ppr = Number(APP.empresa.pontos_por_real || 1);
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-gift me-1" style="color:var(--gold)"></i> Prêmios para trocar</h3>
            <button class="btn btn-rose btn-sm" id="btnNovoPremio"><i class="bi bi-plus-lg me-1"></i>Novo prêmio</button></div>
          <div class="lista">${(data || []).map(r => `
            <div class="item ${r.ativo ? '' : 'opacity-50'}">
              <i class="bi bi-gift fs-4" style="color:var(--gold)"></i>
              <div class="corpo"><div class="t">${esc(r.nome)}</div><div class="s">${esc(r.descricao || '')}${r.ativo ? '' : ' · desativado'}</div></div>
              <span class="chip-pts"><i class="bi bi-star-fill"></i>${r.pontos}</span>
              <button class="btn btn-ghost btn-icon" data-ed="${r.id}"><i class="bi bi-pencil"></i></button>
            </div>`).join('') || '<div class="vazio"><i class="bi bi-gift"></i>Nenhum prêmio ainda. Use as sugestões ao lado.</div>'}</div>
        </div></div>
        <div class="col-lg-5"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-lightbulb me-1" style="color:var(--rose)"></i> Sugestões rápidas</h3></div>
          <div class="lista">${SUGESTOES.map(([n, p], i) => `<div class="item"><div class="corpo"><div class="t">${n}</div>
            <div class="s">${p} pontos ≈ ${moeda(p / ppr)} em serviços</div></div><button class="btn btn-soft btn-sm" data-sug="${i}">Adicionar</button></div>`).join('')}</div>
        </div></div>
      </div>`;
    $('#btnNovoPremio').onclick = () => editarPremio(null);
    $$('[data-ed]', c).forEach(b => b.onclick = () => editarPremio(data.find(x => x.id === b.dataset.ed)));
    $$('[data-sug]', c).forEach(b => b.onclick = async () => {
      const [n, p] = SUGESTOES[b.dataset.sug];
      const { error: e } = await sb.from('recompensas').insert({ empresa_id: APP.empresa.id, nome: n, pontos: p });
      if (e) return toast(erroPt(e), 'erro');
      toast('Prêmio adicionado!', 'ok'); abrir();
    });
  }

  /*
   * editarPremio(r) — modal (janela do Bootstrap) para criar/editar prêmio.
   *   r = prêmio existente, ou null para novo.
   * Ao salvar, escolhe .update() (editar) ou .insert() (novo) conforme r.
   * Excluir um prêmio não apaga vales que clientes já resgataram.
   */
  function editarPremio(r) {
    if (!$('#mPremio')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mPremio" tabindex="-1"><div class="modal-dialog"></div></div>');
    $('#mPremio .modal-dialog').innerHTML = `
      <form class="modal-content" id="fPremio">
        <div class="modal-header"><h5 class="modal-title">${r ? 'Editar prêmio' : 'Novo prêmio'}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-8"><label class="form-label">Prêmio</label><input class="form-control" id="prNome" required maxlength="80" value="${esc(r?.nome || '')}" placeholder="Ex.: Design grátis"></div>
          <div class="col-4"><label class="form-label">Pontos</label><input class="form-control" id="prPts" type="number" min="1" required value="${r?.pontos || ''}"></div>
          <div class="col-12"><label class="form-label">Detalhe (opcional)</label><input class="form-control" id="prDesc" maxlength="150" value="${esc(r?.descricao || '')}"></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="prAtivo" ${r?.ativo === false ? '' : 'checked'}><label class="form-check-label" for="prAtivo">Disponível para troca</label></div></div>
        </div></div>
        <div class="modal-footer justify-content-between">
          ${r ? '<button type="button" class="btn btn-link text-danger text-decoration-none px-0" id="prExcluir">Excluir</button>' : '<span></span>'}
          <button class="btn btn-rose">Salvar</button></div>
      </form>`;
    const m = bootstrap.Modal.getOrCreateInstance('#mPremio');
    $('#fPremio').onsubmit = async (ev) => {
      ev.preventDefault();
      const d = { empresa_id: APP.empresa.id, nome: $('#prNome').value.trim(), pontos: Number($('#prPts').value), descricao: $('#prDesc').value.trim() || null, ativo: $('#prAtivo').checked };
      const q = r ? sb.from('recompensas').update(d).eq('id', r.id) : sb.from('recompensas').insert(d);
      const { error } = await q;
      if (error) return toast(erroPt(error), 'erro');
      m.hide(); toast('Salvo!', 'ok'); abrir();
    };
    const ex = $('#prExcluir'); if (ex) ex.onclick = async () => {
      if (!confirm('Excluir este prêmio? (Vales já resgatados continuam valendo.)')) return;
      await sb.from('recompensas').delete().eq('id', r.id); m.hide(); abrir();
    };
    m.show();
  }

  // =================================================================
  //  REGRAS
  // =================================================================
  /*
   * regras(c) — formulário das regras do clube.
   * Os valores ficam na própria linha da EMPRESA (studio):
   *   pontos_ativo      -> clube ligado/desligado
   *   pontos_por_real   -> ex.: 1 = cada R$ 1,00 vale 1 ponto
   *   vale_aniversario  -> objeto com { ativo, titulo, tipo, valor, validade }
   *     ex.: { titulo: '10% de desconto', tipo: 'percentual', valor: 10, validade: 30 }
   *     usado quando a dona manda os parabéns + vale para a aniversariante.
   */
  async function regras(c) {
    const e = APP.empresa;
    const va = e.vale_aniversario || {};
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-star me-1" style="color:var(--gold)"></i> Pontos</h3></div>
          <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="rgAtivo" ${e.pontos_ativo !== false ? 'checked' : ''}>
            <label class="form-check-label fw-600" for="rgAtivo">Clube fidelidade ligado</label></div>
          <label class="form-label">A cada R$ 1,00 gasto, a cliente ganha</label>
          <div class="input-group mb-2" style="max-width:240px"><input class="form-control" id="rgPpr" type="number" min="0.1" step="0.1" value="${e.pontos_por_real ?? 1}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">ponto(s)</span></div>
          <div class="muted small mb-3" id="rgEx"></div>
          <ul class="small muted ps-3 mb-0">
            <li>Os pontos entram sozinhos quando você <b>conclui e recebe</b> o atendimento na Agenda.</li>
            <li>Se desfizer a conclusão, os pontos saem.</li>
            <li>A cliente vê o saldo e os prêmios em "Minha conta" no link de agendamento.</li>
          </ul>
        </div></div>
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-balloon-heart me-1" style="color:var(--rose)"></i> Presente de aniversário</h3></div>
          <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="rgVale" ${va.ativo !== false ? 'checked' : ''}>
            <label class="form-check-label fw-600" for="rgVale">Mandar vale-presente junto com os parabéns</label></div>
          <div class="row g-2">
            <div class="col-12"><label class="form-label">Presente</label><input class="form-control" id="rgVTit" maxlength="120" value="${esc(va.titulo || '10% de desconto no próximo atendimento')}"></div>
            <div class="col-6"><label class="form-label">Tipo</label><select class="form-select" id="rgVTipo">
              ${[['percentual', 'Desconto %'], ['valor', 'Desconto R$'], ['servico', 'Serviço grátis'], ['mimo', 'Mimo']].map(([k, n]) => `<option value="${k}" ${va.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="col-3"><label class="form-label">Valor</label><input class="form-control" id="rgVVal" type="number" min="0" value="${va.valor ?? 10}"></div>
            <div class="col-3"><label class="form-label">Dias</label><input class="form-control" id="rgVDias" type="number" min="0" value="${va.validade ?? 30}"></div>
          </div>
          <p class="muted small mt-2 mb-0">Usado no botão "Parabéns + vale" e no envio automático do aniversário (plano Diamante).</p>
        </div></div>
      </div>
      <button class="btn btn-rose w-100 mt-3 py-3" id="rgSalvar"><i class="bi bi-check2 me-1"></i>Salvar regras</button>`;
    // ex() mostra um exemplo ao vivo enquanto a pessoa digita.
    // Math.floor arredonda para baixo (igual o banco faz): 1,5 × 150 = 225.
    // Salvar usa APP.salvarEmpresa, que grava os campos na tabela empresas.
    const ex = () => { const v = Number($('#rgPpr').value || 0); $('#rgEx').textContent = `Exemplo: um serviço de R$ 150,00 dá ${Math.floor(150 * v)} pontos.`; };
    $('#rgPpr').oninput = ex; ex();
    $('#rgSalvar').onclick = async () => {
      const b = $('#rgSalvar'); carregando(b, true, 'Salvando...');
      await APP.salvarEmpresa({
        pontos_ativo: $('#rgAtivo').checked, pontos_por_real: Number($('#rgPpr').value || 1),
        vale_aniversario: { ativo: $('#rgVale').checked, titulo: $('#rgVTit').value.trim(), tipo: $('#rgVTipo').value,
          valor: Number($('#rgVVal').value || 0), validade: Number($('#rgVDias').value || 0) },
      });
      carregando(b, false);
    };
  }
})();
