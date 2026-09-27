// =====================================================================
//  Painel da plataforma (DuoTech) — studios, acessos, planos
// =====================================================================
(async function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, diasAte, slugify, gerarSenha,
    linkWa, foneBonito, funcao, C } = D;

  const eu = await D.exigirLogin(['super']);
  if (!eu) return;

  $('#versao').textContent = D.VERSAO;
  $('#avatar').textContent = (eu.nome || 'D')[0].toUpperCase();
  $('#nBase').textContent = location.host + '/';

  const mNovo = new bootstrap.Modal('#mNovo');
  const mAcessos = new bootstrap.Modal('#mAcessos');
  const mEditar = new bootstrap.Modal('#mEditar');

  let studios = [];
  let planos = {};
  let filtro = 'todos';
  let editando = null;

  const NOME_SIT = { teste: 'Em teste', ativa: 'Pagando', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };

  // ---------- carregar ----------
  async function carregar() {
    const [r1, r2, r3] = await Promise.all([
      sb.from('empresas').select('*').order('criado_em', { ascending: false }),
      sb.from('planos').select('*'),
      sb.rpc('resumo_plataforma'),
    ]);
    if (r1.error) return toast(erroPt(r1.error), 'erro');
    studios = r1.data || [];
    (r2.data || []).forEach(p => planos[p.id] = p);
    const k = r3.data || {};
    $('#kAtivas').textContent = studios.filter(e => sit(e) === 'ativa').length;
    $('#kTeste').textContent = studios.filter(e => sit(e) === 'teste').length;
    $('#kAtrasadas').textContent = studios.filter(e => ['atrasada', 'bloqueada', 'cancelada'].includes(sit(e))).length;
    $('#kMrr').textContent = moeda(k.mrr);
    render();
    contarPendentes();
  }

  // situação de verdade (ativa com vencimento passado = atrasada; teste acabado = atrasada)
  function sit(e) {
    const hoje = D.hojeISO();
    if (e.analise_ate && e.analise_ate >= hoje && ['ativa', 'teste', 'atrasada'].includes(e.situacao)) return e.situacao === 'teste' ? 'teste' : 'ativa';
    if (e.situacao === 'ativa' && e.pago_ate && e.pago_ate < hoje) return 'atrasada';
    if (e.situacao === 'teste' && e.teste_ate < hoje) return 'atrasada';
    return e.situacao;
  }

  function vencimentoTexto(e) {
    if (e.situacao === 'teste') {
      const d = diasAte(e.teste_ate);
      return d < 0 ? `Teste acabou há ${-d} dia(s)` : d === 0 ? 'Teste acaba hoje' : `Teste: faltam ${d} dia(s)`;
    }
    if (e.pago_ate) {
      const d = diasAte(e.pago_ate);
      return d < 0 ? `Venceu há ${-d} dia(s)` : `Pago até ${dataBR(e.pago_ate)}`;
    }
    return 'Sem pagamento registrado';
  }

  function render() {
    const q = $('#busca').value.trim().toLowerCase();
    const lista = studios.filter(e => {
      if (filtro === 'bloqueada' && !['bloqueada', 'cancelada'].includes(sit(e))) return false;
      if (!['todos', 'bloqueada'].includes(filtro) && sit(e) !== filtro) return false;
      if (!q) return true;
      return [e.nome, e.profissional, e.cidade, e.email, e.slug].some(v => (v || '').toLowerCase().includes(q));
    });

    const box = $('#listaStudios');
    if (!lista.length) {
      box.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-shop"></i>
        ${studios.length ? 'Nenhum studio neste filtro.' : 'Nenhum studio ainda. Crie o primeiro!'}
        ${studios.length ? '' : '<div class="mt-3"><button class="btn btn-rose" data-novo><i class="bi bi-plus-lg me-1"></i> Novo studio</button></div>'}
      </div></div>`;
      return;
    }

    box.innerHTML = lista.map(e => {
      const ini = esc((e.nome || '?').trim()[0].toUpperCase());
      const img = e.logo_url || e.foto_url;
      const logo = img
        ? `style="background-image:url('${esc(img)}');background-color:#fff;background-size:${e.logo_url ? 'contain' : 'cover'};background-repeat:no-repeat;${e.logo_url ? '' : 'border-radius:50%'}"`
        : `style="background:linear-gradient(135deg, ${esc(e.cor_principal)}, ${esc(e.cor_destaque)})"`;
      return `
      <div class="col-md-6 col-xl-4">
        <div class="studio">
          <div class="cab">
            <div class="logo" ${logo}>${img ? '' : ini}</div>
            <div class="flex-grow-1 min-w-0">
              <div class="nome">${esc(e.nome)}</div>
              <div class="link">/${esc(e.slug)}</div>
            </div>
            <span class="selo ${esc(sit(e))}">${e.analise_ate && e.analise_ate >= D.hojeISO() ? 'Em análise' : NOME_SIT[sit(e)] || sit(e)}</span>
          </div>
          <div class="info">
            <span><i class="bi bi-gem me-1"></i>${esc(planos[e.plano_id]?.nome || e.plano_id)}</span>
            <span><i class="bi bi-calendar-event me-1"></i>${vencimentoTexto(e)}</span>
            ${e.cidade ? `<span><i class="bi bi-geo-alt me-1"></i>${esc(e.cidade)}</span>` : ''}
            ${e.whatsapp ? `<span><i class="bi bi-whatsapp me-1"></i>${esc(foneBonito(e.whatsapp))}</span>` : ''}
          </div>
          <div class="acoes">
            <button class="btn btn-rose" data-entrar="${e.id}"><i class="bi bi-box-arrow-in-right me-1"></i>Entrar</button>
            <button class="btn btn-soft" data-editar="${e.id}"><i class="bi bi-pencil me-1"></i>Editar</button>
            ${e.whatsapp ? `<a class="btn btn-wa btn-icon" style="flex:0 0 40px" href="${linkWa(e.whatsapp)}" target="_blank" rel="noopener" title="WhatsApp"><i class="bi bi-whatsapp"></i></a>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- ações da tela ----------
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-novo],[data-sair],[data-entrar],[data-editar],[data-embreve]');
    if (!t) return;
    ev.preventDefault();
    if (t.hasAttribute('data-novo')) abrirNovo();
    else if (t.hasAttribute('data-sair')) D.sair();
    else if (t.dataset.entrar) entrarNoPainel(t.dataset.entrar);
    else if (t.dataset.editar) abrirEditar(t.dataset.editar);
    else if (t.dataset.embreve) toast(t.dataset.embreve, 'info');
  });

  $('#busca').oninput = render;
  $('#filtros').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    $$('#filtros button').forEach(x => x.classList.toggle('ativo', x === b));
    filtro = b.dataset.f; render();
  };

  function entrarNoPainel(id) {
    try { localStorage.setItem('duo_empresa', id); } catch (e) {}
    location.href = '/app/?empresa=' + id;
  }

  // ---------- novo studio ----------
  let slugManual = false;
  function abrirNovo() {
    $('#formNovo').reset();
    $('#nSenha').value = gerarSenha();
    $('#nDias').value = 7;
    slugManual = false;
    mNovo.show();
  }
  $('#nNome').oninput = () => { if (!slugManual) $('#nSlug').value = slugify($('#nNome').value); };
  $('#nSlug').oninput = () => { slugManual = true; $('#nSlug').value = slugify($('#nSlug').value).replace(/-$/, ''); };
  $('#nGerar').onclick = () => $('#nSenha').value = gerarSenha();

  $('#formNovo').onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('#btnCriar'); carregando(btn, true, 'Criando...');
    const dados = {
      acao: 'criar_studio',
      nome: $('#nNome').value.trim(),
      profissional: $('#nProf').value.trim(),
      slug: $('#nSlug').value.trim(),
      whatsapp: D.soNumeros($('#nWhats').value),
      cidade: $('#nCidade').value.trim(),
      plano_id: $('#nPlano').value,
      dias_teste: Number($('#nDias').value || 7),
      areas: $$('input[name=area]:checked').map(i => i.value),
      email: $('#nEmail').value.trim().toLowerCase(),
      senha: $('#nSenha').value,
      obs_duotech: $('#nObs').value.trim(),
    };
    try {
      const r = await funcao('plataforma', dados);
      mNovo.hide();
      toast('Studio criado! 🎉', 'ok');
      await carregar();
      mostrarAcessos(r.empresa, dados.email, dados.senha);
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  };

  function mostrarAcessos(emp, email, senha) {
    const nome = emp.profissional || emp.nome;
    const texto =
`Oi, ${nome}! ✨ Seu sistema *${C.APP_NOME}* está pronto.

📲 *Acesse:* ${location.origin}/entrar
📧 *E-mail:* ${email}
🔑 *Senha:* ${senha}

💅 *Seu link de agendamento* (para colocar na bio do Instagram):
${location.origin}/${emp.slug}

Dica: no celular, abra o link de acesso e toque em *"Adicionar à tela inicial"* para usar como aplicativo.
${emp.situacao === 'teste' ? `\nVocê tem teste grátis até ${dataBR(emp.teste_ate)}. Qualquer dúvida, é só me chamar! 💖` : '\nQualquer dúvida, é só me chamar! 💖'}`;
    $('#txtAcessos').textContent = texto;
    $('#btnWaAcessos').href = linkWa(emp.whatsapp || '', texto);
    $('#btnCopiarAcessos').onclick = async () => {
      try { await navigator.clipboard.writeText(texto); toast('Copiado!', 'ok'); } catch (e) { toast('Não consegui copiar.', 'erro'); }
    };
    mAcessos.show();
  }

  // ---------- editar ----------
  function abrirEditar(id) {
    const e = studios.find(x => x.id === id); if (!e) return;
    editando = e;
    $('#eTitulo').textContent = e.nome;
    $('#eNome').value = e.nome || '';
    $('#eProf').value = e.profissional || '';
    $('#eSlug').value = e.slug || '';
    $('#eWhats').value = foneBonito(e.whatsapp || '');
    $('#ePlano').value = e.plano_id;
    $('#eSituacao').value = e.situacao;
    $('#eInst').value = e.instancia_whatsapp || '';
    $('#eTeste').value = e.teste_ate || '';
    $('#ePago').value = e.pago_ate || '';
    $('#eObs').value = e.obs_duotech || '';
    $('#eSenha').value = '';
    mEditar.show();
  }

  const somaDias = (iso, n) => {
    const d = new Date((iso || D.hojeISO()) + 'T12:00:00'); d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  $$('[data-mais]').forEach(b => b.onclick = () => {
    const base = $('#ePago').value && $('#ePago').value > D.hojeISO() ? $('#ePago').value : D.hojeISO();
    $('#ePago').value = somaDias(base, Number(b.dataset.mais));
    $('#eSituacao').value = 'ativa';
  });
  $$('[data-teste]').forEach(b => b.onclick = () => {
    const base = $('#eTeste').value && $('#eTeste').value > D.hojeISO() ? $('#eTeste').value : D.hojeISO();
    $('#eTeste').value = somaDias(base, Number(b.dataset.teste));
    $('#eSituacao').value = 'teste';
  });
  $('#eGerar').onclick = () => $('#eSenha').value = gerarSenha();

  $('#formEditar').onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('#btnSalvarEd'); carregando(btn, true, 'Salvando...');
    const { error } = await sb.from('empresas').update({
      nome: $('#eNome').value.trim(),
      profissional: $('#eProf').value.trim() || null,
      slug: slugify($('#eSlug').value),
      whatsapp: D.soNumeros($('#eWhats').value) || null,
      plano_id: $('#ePlano').value,
      situacao: $('#eSituacao').value,
      instancia_whatsapp: $('#eInst').value.trim() || null,
      teste_ate: $('#eTeste').value || editando.teste_ate,
      pago_ate: $('#ePago').value || null,
      obs_duotech: $('#eObs').value.trim() || null,
    }).eq('id', editando.id);
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Studio atualizado!', 'ok');
    mEditar.hide();
    carregar();
  };

  $('#btnTrocarSenha').onclick = async () => {
    const senha = $('#eSenha').value.trim();
    if (senha.length < 6) return toast('Digite ou gere uma senha com pelo menos 6 caracteres.', 'erro');
    const btn = $('#btnTrocarSenha'); carregando(btn, true, 'Trocando...');
    try {
      const r = await funcao('plataforma', { acao: 'trocar_senha', empresa_id: editando.id, senha });
      mEditar.hide();
      mostrarAcessos(editando, r.email, senha);
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  };

  $('#btnExcluir').onclick = async () => {
    const conf = window.prompt(`Isso apaga o studio "${editando.nome}" e TODOS os dados dele (agenda, clientes, financeiro).\n\nPara confirmar, digite: ${editando.slug}`);
    if (conf === null) return;
    try {
      await funcao('plataforma', { acao: 'excluir_studio', empresa_id: editando.id, confirmar: conf });
      toast('Studio excluído.', 'ok');
      mEditar.hide();
      carregar();
    } catch (e) { toast(erroPt(e), 'erro'); }
  };

  // =================================================================
  //  NAVEGAÇÃO ENTRE TELAS
  // =================================================================
  const VIEWS = { studios: ['vStudios', 'Studios'], pagamentos: ['vPagamentos', 'Pagamentos'], pix: ['vPix', 'Meu Pix e planos'] };
  function trocarView() {
    const v = VIEWS[(location.hash || '#studios').slice(1)] ? (location.hash || '#studios').slice(1) : 'studios';
    Object.entries(VIEWS).forEach(([k, [id]]) => $('#' + id).classList.toggle('d-none', k !== v));
    $('#tituloView').textContent = VIEWS[v][1];
    $$('[data-view]').forEach(a => a.classList.toggle('ativo', a.dataset.view === v));
    if (v === 'pagamentos') viewPagamentos();
    if (v === 'pix') viewPix();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', trocarView);

  // menu lateral recolhível
  $$('.menu a').forEach(a => { if (!a.title) a.title = a.textContent.trim(); });
  const recolher = (sim) => { document.body.classList.toggle('menu-recolhido', sim); try { localStorage.setItem('duo_menu', sim ? '1' : '0'); } catch (e) {} };
  try { recolher(localStorage.getItem('duo_menu') === '1'); } catch (e) {}
  $('#btnMenu').onclick = () => recolher(!document.body.classList.contains('menu-recolhido'));

  async function contarPendentes() {
    const { count } = await sb.from('faturas').select('id', { count: 'exact', head: true }).eq('status', 'em_analise');
    const b = $('#bPend'); b.textContent = count || ''; b.classList.toggle('d-none', !count);
  }

  const nomeStudio = (id) => (studios.find(x => x.id === id) || {}).nome || 'Studio';
  const valorPlano = (e) => Number((planos[e.plano_id] || {}).preco || 0);

  // =================================================================
  //  PAGAMENTOS
  // =================================================================
  async function viewPagamentos() {
    const box = $('#vPagamentos');
    box.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    const [rf, rr] = await Promise.all([
      sb.from('faturas').select('*').order('criado_em', { ascending: false }).limit(80),
      sb.rpc('resumo_plataforma'),
    ]);
    const faturas = rf.data || [], k = rr.data || {};
    const pend = faturas.filter(f => f.status === 'em_analise');
    const pagas = faturas.filter(f => f.status === 'paga');
    const hoje = D.hojeISO();
    const vencendo = studios.filter(e => ['ativa', 'atrasada'].includes(sit(e)) && e.pago_ate && diasAte(e.pago_ate) <= 7)
      .concat(studios.filter(e => e.situacao === 'teste' && diasAte(e.teste_ate) <= 3))
      .sort((a, b) => (a.pago_ate || a.teste_ate).localeCompare(b.pago_ate || b.teste_ate));

    box.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-cash-stack"></i></div><div class="valor">${moeda(k.recebido_mes)}</div><div class="rotulo">Recebido este mês</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi gold"><div class="ic"><i class="bi bi-graph-up-arrow"></i></div><div class="valor">${moeda(k.mrr)}</div><div class="rotulo">Receita mensal (pagando)</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div class="valor">${pend.length}</div><div class="rotulo">Para confirmar</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-calendar-x"></i></div><div class="valor">${vencendo.length}</div><div class="rotulo">Vencendo / vencidos</div></div></div>
      </div>
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-hourglass-split me-1" style="color:var(--gold)"></i> Pagamentos para confirmar</h3></div>
          <p class="muted small">Confira no app do seu banco se o Pix caiu.</p>
          <div class="lista">${pend.map(f => `<div class="item">
            <div class="corpo"><div class="t">${esc(nomeStudio(f.empresa_id))}</div><div class="s">${moeda(f.valor)} · ${f.ciclo} · plano ${esc((planos[f.plano_id] || {}).nome || '')} · informado ${dataBR(f.criado_em)}</div></div>
            <button class="btn btn-rose btn-sm" data-ok="${f.id}">Recebi</button><button class="btn btn-ghost btn-sm" data-nao="${f.id}">Não caiu</button></div>`).join('')
            || '<div class="vazio py-3"><i class="bi bi-check2-all"></i>Nada para confirmar.</div>'}</div>
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-calendar-event me-1" style="color:var(--rose)"></i> Vencimentos próximos</h3></div>
          <div class="lista">${vencendo.map(e => {
            const data = e.situacao === 'teste' ? e.teste_ate : e.pago_ate, d = diasAte(data);
            const msg = e.situacao === 'teste'
              ? `Oi, ${(e.profissional || e.nome).split(' ')[0]}! Seu teste grátis do DuoTech Beauty ${d < 0 ? 'terminou' : d === 0 ? 'termina hoje' : `termina em ${d} dia(s)`}. Para continuar, é só abrir o sistema em Minha assinatura e pagar pelo Pix 💖`
              : `Oi, ${(e.profissional || e.nome).split(' ')[0]}! Sua mensalidade do DuoTech Beauty (${moeda(valorPlano(e))}) ${d < 0 ? `venceu há ${-d} dia(s)` : d === 0 ? 'vence hoje' : `vence em ${d} dia(s)`}. O Pix está em Minha assinatura, no sistema 💖`;
            return `<div class="item"><div class="corpo"><div class="t">${esc(e.nome)}</div>
              <div class="s">${e.situacao === 'teste' ? 'teste' : 'mensalidade'} · ${d < 0 ? `<b class="text-danger">venceu há ${-d} dia(s)</b>` : d === 0 ? '<b>hoje</b>' : `em ${d} dia(s)`}</div></div>
              ${e.whatsapp ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(e.whatsapp, msg)}"><i class="bi bi-whatsapp me-1"></i>Cobrar</a>` : ''}</div>`;
          }).join('') || '<div class="vazio py-3"><i class="bi bi-emoji-smile"></i>Ninguém vencendo nos próximos dias.</div>'}</div>
        </div></div>
        <div class="col-12"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-receipt me-1" style="color:var(--ok)"></i> Recebidos</h3></div>
          <div class="lista">${pagas.map(f => `<div class="item"><div class="corpo"><div class="t">${esc(nomeStudio(f.empresa_id))}</div>
            <div class="s">${f.ciclo} · plano ${esc((planos[f.plano_id] || {}).nome || '')} · confirmado ${dataBR(f.pago_em)}</div></div><b style="color:var(--ok)">${moeda(f.valor)}</b></div>`).join('')
            || '<div class="vazio py-3">Nenhum pagamento confirmado ainda.</div>'}</div>
        </div></div>
      </div>`;

    const confirmar = async (id, ok) => {
      const { error } = await sb.rpc('confirmar_pagamento', { p_fatura: id, p_recebido: ok });
      if (error) return toast(erroPt(error), 'erro');
      toast(ok ? 'Confirmado! Vencimento avançou. ✅' : 'Marcado como não recebido.', ok ? 'ok' : 'info');
      await carregar(); viewPagamentos();
    };
    $$('[data-ok]', box).forEach(b => b.onclick = () => confirmar(b.dataset.ok, true));
    $$('[data-nao]', box).forEach(b => b.onclick = () => { if (confirm('O Pix não caiu? O studio perde a liberação provisória.')) confirmar(b.dataset.nao, false); });
  }

  // =================================================================
  //  MEU PIX E PLANOS
  // =================================================================
  async function viewPix() {
    const box = $('#vPix');
    const { data: cfg } = await sb.from('plataforma_config').select('*').eq('id', 1).maybeSingle();
    const c = cfg || {};
    const lp = Object.values(planos).sort((a, b) => a.ordem - b.ordem);
    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7"><form class="card-db" id="fPix">
          <div class="card-titulo"><h3><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i> Seu Pix (onde as mensalidades caem)</h3></div>
          <div class="row g-3">
            <div class="col-5"><label class="form-label">Tipo de chave</label><select class="form-select" id="pxTipo">
              ${[['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['email', 'E-mail'], ['telefone', 'Celular'], ['aleatoria', 'Aleatória']].map(([k, n]) => `<option value="${k}" ${c.pix_tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="col-7"><label class="form-label">Chave Pix</label><input class="form-control" id="pxChave" value="${esc(c.pix_chave || '')}" required></div>
            <div class="col-7"><label class="form-label">Nome (igual ao do banco)</label><input class="form-control" id="pxNome" maxlength="25" value="${esc(c.pix_nome || '')}" required></div>
            <div class="col-5"><label class="form-label">Cidade</label><input class="form-control" id="pxCidade" maxlength="15" value="${esc(c.pix_cidade || '')}" required></div>
            <div class="col-12"><label class="form-label">Seu WhatsApp (recebe comprovantes)</label><input class="form-control" id="pxWa" inputmode="tel" value="${esc(foneBonito(c.whatsapp || ''))}"></div>
            <div class="col-6"><label class="form-label">Tolerância depois do vencimento</label><div class="input-group"><input class="form-control" id="pxTol" type="number" min="0" max="30" value="${c.tolerancia_dias ?? 5}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">dias</span></div></div>
            <div class="col-6"><label class="form-label">Liberação após "Já paguei"</label><div class="input-group"><input class="form-control" id="pxAn" type="number" min="1" max="10" value="${c.analise_dias ?? 3}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">dias</span></div></div>
          </div>
          <button class="btn btn-rose w-100 mt-3" id="pxSalvar"><i class="bi bi-check2 me-1"></i>Salvar</button>
        </form></div>
        <div class="col-lg-5">
          <div class="card-db pix-box">
            <div class="card-titulo justify-content-center"><h3>Teste: Pix de R$ 1,00</h3></div>
            <div class="pix-qr" id="pxQr"></div>
            <div class="muted small">Pague este QR com seu banco para conferir se cai na sua conta.</div>
          </div>
          <div class="card-db mt-3">
            <div class="card-titulo"><h3><i class="bi bi-gem me-1" style="color:var(--gold)"></i> Preços dos planos</h3></div>
            ${lp.map(p => `<div class="row g-2 align-items-end mb-2">
              <div class="col-4 fw-600" style="color:var(--plum)">${esc(p.nome)}</div>
              <div class="col-4"><label class="form-label">Mensal</label><input class="form-control" type="number" step="0.01" data-pm="${p.id}" value="${p.preco}"></div>
              <div class="col-4"><label class="form-label">Anual</label><input class="form-control" type="number" step="0.01" data-pa="${p.id}" value="${p.preco_anual ?? ''}"></div></div>`).join('')}
            <button class="btn btn-soft w-100 mt-2" id="pxPlanos">Salvar preços</button>
            <p class="muted small mt-2 mb-0">Vale para as próximas cobranças de todos os studios.</p>
          </div>
        </div>
      </div>`;
    const previa = () => {
      if (!$('#pxChave').value) { $('#pxQr').innerHTML = '<div class="muted small pt-5">Preencha a chave</div>'; return; }
      $('#pxQr').innerHTML = window.PIX.qrSvg(window.PIX.payload({ tipo: $('#pxTipo').value, chave: $('#pxChave').value, nome: $('#pxNome').value, cidade: $('#pxCidade').value, valor: 1, txid: 'TESTE' }));
    };
    $('#fPix').oninput = previa; previa();
    $('#fPix').onsubmit = async (ev) => {
      ev.preventDefault();
      const b = $('#pxSalvar'); carregando(b, true, 'Salvando...');
      const { error } = await sb.from('plataforma_config').update({ pix_tipo: $('#pxTipo').value, pix_chave: $('#pxChave').value.trim(),
        pix_nome: $('#pxNome').value.trim(), pix_cidade: $('#pxCidade').value.trim(), whatsapp: D.soNumeros($('#pxWa').value) || null,
        tolerancia_dias: Number($('#pxTol').value || 5), analise_dias: Number($('#pxAn').value || 3), site_url: location.origin,
        atualizado_em: new Date().toISOString() }).eq('id', 1);
      carregando(b, false);
      if (error) return toast(erroPt(error), 'erro');
      toast('Pix salvo! Os studios já veem o QR com o valor. ✅', 'ok');
    };
    $('#pxPlanos').onclick = async () => {
      for (const p of lp) {
        const { error } = await sb.from('planos').update({ preco: Number($(`[data-pm="${p.id}"]`).value), preco_anual: Number($(`[data-pa="${p.id}"]`).value) || null }).eq('id', p.id);
        if (error) return toast(erroPt(error), 'erro');
      }
      toast('Preços salvos!', 'ok'); carregar();
    };
  }

  await carregar();
  trocarView();
})();
