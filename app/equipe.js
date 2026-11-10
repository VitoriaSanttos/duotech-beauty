/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "Equipe" do painel (endereço #equipe). Só aparece no plano que
 * libera o recurso "equipe" (Pro + Equipe; id "dupla" no banco). Nela o studio:
 *   - liga/desliga "Atendem na mesma sala" (empresa.mesma_sala);
 *   - cadastra as profissionais (nome, cor no calendário, se aparece no link, ativa).
 *
 * Um studio SEM profissionais cadastradas funciona igual a hoje: uma
 * profissional só (a própria dona), sem escolher ninguém na agenda nem no link.
 *
 * Tabela do banco: profissionais (empresa_id, nome, cor, aparece_no_link, ativo, ordem).
 * Limite de quantas: APP.plano.recursos.max_profissionais.
 *
 * Como se registra: window.PAGINAS_APP.equipe = { titulo, fn, req: 'equipe' }.
 * O 'req' faz o app/app.js mostrar a tela de "recurso do plano" para quem não tem.
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, slugify, gerarSenha, funcao } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.equipe = { titulo: 'Equipe', fn: pagina, req: 'equipe' };

  // Cores prontas para diferenciar as profissionais no calendário.
  const CORES = ['#C2477A', '#8E6C8A', '#6B8F71', '#C9A45C', '#B76E79', '#3E9C74', '#C07B5E', '#5B7DB1'];
  let APP;

  async function pagina(box, app) { APP = app; await render(box); }

  // apelido único para o link (ex.: "Maria Clara" -> maria-clara; repetido -> maria-clara-2)
  const apelido = (nome, lista, id) => {
    const base = slugify(nome) || 'profissional'; let s = base, n = 1;
    while (lista.some(p => p.id !== id && p.slug === s)) s = `${base}-${++n}`;
    return s;
  };
  // link de agendamento só desta profissional: seusite/studio/apelido
  const linkDela = (p) => `${APP.linkAgendamento()}/${p.slug}`;
  let acessos = {};   // profissional_id -> { email, ativo } (logins da equipe)

  async function render(box) {
    const max = Number(APP.plano?.recursos?.max_profissionais || 1);
    const { data: profs, error } = await sb.from('profissionais').select('*')
      .eq('empresa_id', APP.empresa.id).order('ordem').order('nome');
    if (error) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(error))}</div>`; return; }
    const lista = profs || [];
    // quem ainda não tem apelido para o link ganha um agora
    for (const p of lista.filter(p => !p.slug)) {
      p.slug = apelido(p.nome, lista, p.id);
      await sb.from('profissionais').update({ slug: p.slug }).eq('id', p.id);
    }
    // quem já tem login (a lista vem da função "equipe", no servidor)
    acessos = {};
    try { const r = await funcao('equipe', { acao: 'listar', empresa_id: APP.empresa.id }); (r.acessos || []).forEach(a => acessos[a.profissional_id] = a); } catch (e) { /* função ainda não publicada: segue sem a lista */ }
    const podeAdd = lista.length < max;
    box.innerHTML = `
      <div class="faixa"><i class="bi bi-people ic"></i><div class="txt">Cadastre quem atende no seu studio (você também). Depois toque em <b>Criar acesso</b> para a outra profissional ter o <b>próprio painel</b>: ela entra com o e-mail dela e vê só a agenda, as clientes e o caixa dela. Cada uma tem o <b>seu link de agendamento</b>.</div></div>
      <div class="card-db mb-3">
        <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="eqMesmaSala" ${APP.empresa.mesma_sala ? 'checked' : ''}>
          <label class="form-check-label fw-600" for="eqMesmaSala">Atendem na mesma sala</label></div>
        <div class="muted small mt-1">Ligado: quando uma profissional está ocupada num horário, esse horário fica indisponível para a outra (elas dividem o espaço). Desligado: cada uma tem a própria agenda livre e dá para marcar as duas no mesmo horário.</div>
      </div>
      <div class="d-flex align-items-center justify-content-between mb-2">
        <h3 class="h6 mb-0">Profissionais <span class="muted small">(${lista.length}/${max})</span></h3>
        <button class="btn btn-rose btn-sm" id="eqAdd" ${podeAdd ? '' : 'disabled'}><i class="bi bi-plus-lg me-1"></i>Adicionar</button>
      </div>
      <div class="row g-2" id="eqLista">${lista.map(cardProf).join('') || `<div class="col-12"><div class="card-db vazio"><i class="bi bi-person-plus"></i>Nenhuma profissional cadastrada ainda.<br><span class="small">Sem cadastro, o studio funciona com uma profissional só (você). Toque em Adicionar para incluir outra.</span></div></div>`}</div>
      ${!podeAdd ? `<div class="muted small mt-2"><i class="bi bi-info-circle me-1"></i>Seu plano permite ${max} profissional(is).</div>` : ''}`;
    $('#eqMesmaSala').onchange = async (e) => { try { await APP.salvarEmpresa({ mesma_sala: e.target.checked }); toast('Salvo!', 'ok'); } catch (err) { toast(erroPt(err), 'erro'); e.target.checked = !e.target.checked; } };
    $('#eqAdd').onclick = () => editar(null, lista);
    $$('[data-edit]', box).forEach(b => b.onclick = () => editar(lista.find(p => p.id === b.dataset.edit), lista));
    $$('[data-link]', box).forEach(b => b.onclick = async () => {
      const p = lista.find(x => x.id === b.dataset.link), url = linkDela(p);
      try { await navigator.clipboard.writeText(url); toast(`Link de ${p.nome} copiado!`, 'ok'); } catch (e) { prompt('Copie o link:', url); }
    });
    $$('[data-acesso]', box).forEach(b => b.onclick = () => criarAcesso(lista.find(x => x.id === b.dataset.acesso)));
    $$('[data-senha]', box).forEach(b => b.onclick = () => trocarSenha(lista.find(x => x.id === b.dataset.senha)));
    $$('[data-remover]', box).forEach(b => b.onclick = () => removerAcesso(lista.find(x => x.id === b.dataset.remover)));
  }

  function cardProf(p) {
    const ac = acessos[p.id];
    return `<div class="col-md-6"><div class="card-db p-2">
      <button class="servico ${p.ativo ? '' : 'inativo'}" data-edit="${p.id}" style="width:100%;text-align:left">
      <div class="capa" style="background:${esc(p.cor || '#C2477A')}"><i class="bi bi-person-fill"></i></div>
      <div class="info"><div class="t">${esc(p.nome)}</div>
        <div class="d-flex flex-wrap gap-1 mt-1">${!p.ativo ? '<span class="selo cancelada">Inativa</span>' : p.aparece_no_link ? '<span class="selo confirmado">No link</span>' : '<span class="selo agendado">Só no balcão</span>'}
          ${ac ? '<span class="selo ativa"><i class="bi bi-person-check"></i> Painel próprio</span>' : ''}</div>
      </div><i class="bi bi-chevron-right muted"></i></button>
      <div class="small muted px-2 mt-1">${ac ? `Entra com <b>${esc(ac.email)}</b>` : 'Sem painel próprio (os horários dela aparecem no seu painel)'}</div>
      <div class="d-flex flex-wrap gap-2 px-2 pt-2 pb-1">
        ${ac ? `<button class="btn btn-soft btn-sm" data-senha="${p.id}"><i class="bi bi-key me-1"></i>Trocar senha</button>
                <button class="btn btn-link btn-sm text-danger text-decoration-none" data-remover="${p.id}">Remover acesso</button>`
             : `<button class="btn btn-rose btn-sm" data-acesso="${p.id}"><i class="bi bi-person-plus me-1"></i>Criar acesso</button>`}
        ${p.slug ? `<button class="btn btn-ghost btn-sm" data-link="${p.id}"><i class="bi bi-link-45deg me-1"></i>Copiar link dela</button>` : ''}
      </div></div></div>`;
  }

  // CRIAR ACESSO: e-mail + senha gerada. Depois copia a mensagem pronta para
  // mandar no WhatsApp da profissional (endereço do painel, e-mail, senha e link).
  function mensagemAcesso(p, email, senha) {
    return `Oi, ${p.nome}! Seu acesso ao painel do ${APP.empresa.nome}:\n${location.origin}/entrar\nE-mail: ${email}\nSenha: ${senha}\n\nSeu link de agendamento (para divulgar): ${linkDela(p)}`;
  }
  function mostrarAcesso(p, email, senha) {
    const txt = mensagemAcesso(p, email, senha);
    const ok = confirm(`Acesso pronto para ${p.nome}! ✅\n\nE-mail: ${email}\nSenha: ${senha}\n\nToque em OK para copiar a mensagem e mandar para ela no WhatsApp.`);
    if (ok) navigator.clipboard.writeText(txt).then(() => toast('Mensagem copiada! Cole no WhatsApp dela.', 'ok'), () => prompt('Copie a mensagem:', txt));
  }
  async function criarAcesso(p) {
    const email = (prompt(`E-mail que ${p.nome} vai usar para entrar no painel dela:`) || '').trim().toLowerCase();
    if (!email) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('E-mail inválido.', 'erro');
    const senha = gerarSenha();
    try {
      await funcao('equipe', { acao: 'criar_acesso', empresa_id: APP.empresa.id, profissional_id: p.id, email, senha });
      mostrarAcesso(p, email, senha);
      APP.recarregarPagina();
    } catch (e) { toast(e.message || 'Não consegui criar o acesso.', 'erro'); }
  }
  async function trocarSenha(p) {
    if (!confirm(`Gerar uma senha nova para ${p.nome}? A antiga para de funcionar.`)) return;
    const senha = gerarSenha();
    try {
      await funcao('equipe', { acao: 'trocar_senha', empresa_id: APP.empresa.id, profissional_id: p.id, senha });
      mostrarAcesso(p, (acessos[p.id] || {}).email || '', senha);
    } catch (e) { toast(e.message || 'Não consegui trocar a senha.', 'erro'); }
  }
  async function removerAcesso(p) {
    if (!confirm(`Remover o acesso de ${p.nome}? Ela não entra mais no painel. A agenda e o histórico dela continuam.`)) return;
    try { await funcao('equipe', { acao: 'remover_acesso', empresa_id: APP.empresa.id, profissional_id: p.id }); toast('Acesso removido.', 'ok'); APP.recarregarPagina(); }
    catch (e) { toast(e.message || 'Não consegui remover.', 'erro'); }
  }

  function modal() {
    if ($('#mProf')) return;
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mProf" tabindex="-1"><div class="modal-dialog"><form class="modal-content" id="fProf">
      <div class="modal-header"><h5 class="modal-title" id="pTitulo">Profissional</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body"><div class="row g-3">
        <div class="col-12"><label class="form-label">Nome *</label><input class="form-control" id="pNome" required maxlength="60" placeholder="Ex.: Michele"></div>
        <div class="col-12"><label class="form-label">Cor no calendário</label>
          <div class="d-flex flex-wrap gap-2" id="pCores">${CORES.map(c => `<button type="button" class="prof-cor" data-c="${c}" style="width:34px;height:34px;border-radius:50%;border:3px solid transparent;background:${c};cursor:pointer"></button>`).join('')}</div></div>
        <div class="col-12">
          <div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="pLink"><label class="form-check-label" for="pLink">A cliente pode escolher esta profissional no link</label></div>
          <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="pAtivo"><label class="form-check-label" for="pAtivo">Profissional ativa</label></div>
        </div>
      </div></div>
      <div class="modal-footer justify-content-between">
        <button type="button" class="btn btn-link text-danger text-decoration-none px-0 d-none" id="pExcluir"><i class="bi bi-trash me-1"></i>Excluir</button>
        <div class="d-flex gap-2"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button class="btn btn-rose" id="pSalvar">Salvar</button></div>
      </div>
    </form></div></div>`);
  }

  function editar(p, lista) {
    const qtd = (lista || []).length;
    modal();
    const novo = !p;
    let cor = p?.cor || CORES[(qtd || 0) % CORES.length];
    $('#pTitulo').textContent = novo ? 'Nova profissional' : 'Editar profissional';
    $('#pNome').value = p?.nome || '';
    $('#pLink').checked = p ? p.aparece_no_link : true;
    $('#pAtivo').checked = p ? p.ativo : true;
    $('#pExcluir').classList.toggle('d-none', novo);
    const pintar = () => $$('#pCores .prof-cor').forEach(b => b.style.borderColor = b.dataset.c === cor ? '#111' : 'transparent');
    $('#pCores').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { cor = b.dataset.c; pintar(); } };
    pintar();
    const m = bootstrap.Modal.getOrCreateInstance('#mProf');
    $('#fProf').onsubmit = async (ev) => {
      ev.preventDefault();
      const nome = $('#pNome').value.trim();
      if (!nome) return toast('Digite o nome.', 'erro');
      const btn = $('#pSalvar'); carregando(btn, true, 'Salvando...');
      try {
        const dados = { empresa_id: APP.empresa.id, nome, cor, aparece_no_link: $('#pLink').checked, ativo: $('#pAtivo').checked };
        if (novo) { dados.ordem = qtd || 0; dados.slug = apelido(nome, lista || [], null); }
        const r = novo ? await sb.from('profissionais').insert(dados) : await sb.from('profissionais').update(dados).eq('id', p.id);
        if (r.error) throw r.error;
        toast(novo ? 'Profissional cadastrada!' : 'Profissional atualizada!', 'ok');
        m.hide(); APP.recarregarPagina();
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(btn, false);
    };
    $('#pExcluir').onclick = async () => {
      const { count } = await sb.from('agendamentos').select('id', { count: 'exact', head: true }).eq('profissional_id', p.id);
      const msg = count ? `"${p.nome}" já tem ${count} horário(s) na agenda. O histórico continua; os horários ficam sem profissional marcada.\n\nDica: você pode só desligar "Profissional ativa".\n\nExcluir mesmo assim?` : `Excluir a profissional "${p.nome}"?`;
      if (!confirm(msg)) return;
      const { error } = await sb.from('profissionais').delete().eq('id', p.id);
      if (error) return toast(erroPt(error), 'erro');
      toast('Profissional excluída.', 'ok'); m.hide(); APP.recarregarPagina();
    };
    m.show();
  }
})();
