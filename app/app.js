// =====================================================================
//  Painel do studio — estrutura, Início, Configurações, Assinatura, Conta
//  Agenda → agenda.js · Serviços/Horários/Folgas → servicos.js
//  (Clientes, Financeiro e Relatórios chegam nos próximos lotes)
// =====================================================================
(async function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, horaBR, diasAte,
    linkWa, foneBonito, soNumeros, hojeISO, C } = D;

  const eu = await D.exigirLogin(['admin', 'super']);
  if (!eu) return;

  // ---------- qual studio abrir ----------
  let empresaId = eu.empresa_id;
  if (eu.tipo === 'super') {
    const q = new URLSearchParams(location.search).get('empresa');
    let salvo = null; try { salvo = localStorage.getItem('duo_empresa'); } catch (e) {}
    empresaId = q || salvo;
    if (!empresaId) { location.href = '/super/'; return; }
  }

  let empresa = null, plano = null;
  let grafico = null;

  async function carregarEmpresa() {
    const { data, error } = await sb.from('empresas').select('*, planos(*)').eq('id', empresaId).maybeSingle();
    if (error || !data) { toast('Studio não encontrado.', 'erro'); if (eu.tipo === 'super') location.href = '/super/'; return false; }
    empresa = data; plano = data.planos;
    D.aplicarCores(empresa.cor_principal, empresa.cor_destaque);
    document.querySelector('meta[name=theme-color]').content = empresa.cor_principal;
    $('#nomeLateral').textContent = empresa.nome;
    $('#topoSub').textContent = empresa.nome;
    if (empresa.logo_url) $('#logoLateral').src = empresa.logo_url;
    const nome = eu.tipo === 'super' ? 'DuoTech' : (empresa.profissional || eu.nome || '');
    $('#avatar').textContent = (nome || '?')[0].toUpperCase();
    if (empresa.foto_url && eu.tipo !== 'super') { $('#avatar').style.backgroundImage = `url('${empresa.foto_url}')`; $('#avatar').textContent = ''; }
    $('#menuNome').textContent = nome;
    if (eu.tipo === 'super') { $('#faixaSuper').classList.remove('d-none'); $('#faixaSuper').style.display = 'flex'; $('#superNome').textContent = empresa.nome; }
    return true;
  }

  const linkAgendamento = () => `${location.origin}/${empresa.slug}`;

  // contexto para as páginas dos outros arquivos
  const APP = {
    eu,
    get empresa() { return empresa; },
    get plano() { return plano; },
    temRecurso: (k) => !!(plano && plano.recursos && plano.recursos[k]),
    linkAgendamento: () => linkAgendamento(),
    recarregarEmpresa: () => carregarEmpresa(),
    salvarEmpresa: (campos) => salvarEmpresa(campos),
    enviarImagem: (arq, prefixo) => enviarImagem(arq, prefixo),
    recarregarPagina: () => ir(),
  };
  window.APP = APP;

  // mesma regra do banco (empresa_liberada)
  function situacaoAcesso() {
    const hoje = hojeISO();
    if (['bloqueada', 'cancelada'].includes(empresa.situacao)) return { liberada: false };
    if (empresa.situacao === 'teste') return { liberada: empresa.teste_ate >= hoje, dias: diasAte(empresa.teste_ate) };
    const venc = empresa.pago_ate || empresa.teste_ate;
    const d = diasAte(venc);
    return { liberada: d >= -5, dias: d, tolerancia: d < 0 ? 5 + d : null };
  }

  function checarBloqueio(pag) {
    const s = situacaoAcesso();
    const bloquear = !s.liberada && eu.tipo !== 'super' && !['assinatura', 'perfil'].includes(pag);
    $('#telaBloqueio').classList.toggle('d-none', !bloquear);
    if (bloquear) {
      $('#bloqueioTxt').textContent = empresa.situacao === 'teste'
        ? 'Seu teste grátis terminou. Assine para continuar usando — tudo o que você cadastrou está guardado.'
        : 'Seu acesso está pausado por falta de pagamento. Seus dados estão guardados e voltam na hora.';
      $('#bloqueioWa').href = linkWa(C.SUPORTE_WHATSAPP, `Olá! Quero regularizar a assinatura do studio ${empresa.nome}.`);
    }
  }

  // ---------- roteador ----------
  const PAGINAS = {
    inicio:     { titulo: 'Início', fn: pagInicio },
    clientes:  { titulo: 'Clientes', fn: () => emBreve('bi-people', 'Clientes', 'Ficha da cliente com histórico, fotos de antes e depois e anamnese chega no Lote 6.') },
    financeiro: { titulo: 'Financeiro', fn: () => emBreve('bi-wallet2', 'Financeiro', 'Entradas automáticas, despesas, contas a pagar e fechamento do dia chegam no Lote 6.') },
    relatorios: { titulo: 'Relatórios', fn: () => emBreve('bi-bar-chart-line', 'Relatórios', 'Relatório diário, semanal e mensal, com gráficos e envio pelo WhatsApp, chega no Lote 6.') },
    config:     { titulo: 'Configurações', fn: pagConfig },
    assinatura: { titulo: 'Minha assinatura', fn: pagAssinatura },
    perfil:     { titulo: 'Minha conta', fn: pagPerfil },
    mais:       { titulo: 'Mais', fn: pagMais },
  };

  // páginas que vêm de outros arquivos (servicos.js, agenda.js, ...)
  Object.assign(PAGINAS, window.PAGINAS_APP || {});

  let limparPagina = null;   // função que a página anterior deixou para "desmontar" (ex.: calendário)

  async function ir() {
    if (limparPagina) { try { limparPagina(); } catch (e) {} limparPagina = null; }
    const pag = (location.hash || '#inicio').slice(1).split('?')[0];
    const p = PAGINAS[pag] || PAGINAS.inicio;
    const nomePag = PAGINAS[pag] ? pag : 'inicio';
    $('#topoTitulo').textContent = p.titulo;
    document.title = `${p.titulo} · ${empresa.nome}`;
    $$('[data-pag]').forEach(a => a.classList.toggle('ativo', a.dataset.pag === nomePag ||
      (a.dataset.pag === 'mais' && ['servicos', 'relatorios', 'config', 'assinatura', 'perfil'].includes(nomePag))));
    if (grafico) { grafico.destroy(); grafico = null; }
    checarBloqueio(nomePag);
    const box = $('#pagina');
    box.style.animation = 'none'; box.offsetHeight; box.style.animation = '';
    try { const r = await p.fn(box, APP); if (typeof r === 'function') limparPagina = r; } catch (e) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
    window.scrollTo(0, 0);
  }

  document.addEventListener('click', (ev) => {
    const s = ev.target.closest('[data-sair]');
    if (s) { ev.preventDefault(); D.sair(); }
    const c = ev.target.closest('[data-copiar-link]');
    if (c) { ev.preventDefault(); copiarLink(); }
    const b = ev.target.closest('[data-embreve]');
    if (b) { ev.preventDefault(); toast(b.dataset.embreve, 'info'); }
  });
  $('#btnCopiarLinkTopo').onclick = copiarLink;

  async function copiarLink() {
    const url = linkAgendamento();
    if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      try { await navigator.share({ title: empresa.nome, text: `Agende seu horário no ${empresa.nome} ✨`, url }); return; } catch (e) { /* cancelou */ }
    }
    try { await navigator.clipboard.writeText(url); toast('Link de agendamento copiado!', 'ok'); }
    catch (e) { toast(url, 'info'); }
  }

  function emBreve(icone, titulo, texto) {
    $('#pagina').innerHTML = `
      <div class="card-db em-breve">
        <div class="bola"><i class="bi ${icone}"></i></div>
        <h3 class="h5">${esc(titulo)}</h3>
        <p class="muted mx-auto" style="max-width:420px">${esc(texto)}</p>
        <span class="selo pro"><i class="bi bi-stars"></i> Em construção</span>
      </div>`;
  }

  // =================================================================
  //  INÍCIO
  // =================================================================
  async function pagInicio(box) {
    const { data: r, error } = await sb.rpc('resumo_inicio', { eid: empresa.id });
    if (error) throw error;

    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const nome = (empresa.profissional || eu.nome || '').split(' ')[0];
    const hojeTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

    const s = situacaoAcesso();
    let faixa = '';
    if (empresa.situacao === 'teste' && s.liberada) {
      faixa = `<div class="faixa"><i class="bi bi-hourglass-split ic"></i>
        <div class="txt"><b>${s.dias === 0 ? 'Seu teste grátis acaba hoje' : `Faltam ${s.dias} dia(s) do seu teste grátis`}</b><br>
        <span class="muted">Assine para não perder o acesso.</span></div>
        <a href="#assinatura" class="btn btn-gold btn-sm">Assinar</a></div>`;
    } else if (s.tolerancia != null && s.liberada) {
      faixa = `<div class="faixa bad"><i class="bi bi-exclamation-triangle ic"></i>
        <div class="txt"><b>Mensalidade vencida</b><br><span class="muted">O acesso pausa em ${s.tolerancia} dia(s).</span></div>
        <a href="#assinatura" class="btn btn-rose btn-sm">Pagar</a></div>`;
    }

    const proximos = (r.proximos || []).map(a => `
      <div class="item">
        <div class="hora">${horaBR(a.inicio)}<div class="muted" style="font-size:.66rem;font-weight:500">${dataCurta(a.inicio)}</div></div>
        <div class="corpo">
          <div class="t">${esc(a.cliente || 'Cliente sem cadastro')}</div>
          <div class="s">${esc(a.servico)} · ${moeda(a.preco)}</div>
        </div>
        <span class="selo ${esc(a.status)} d-none d-sm-inline-flex">${nomeStatus(a.status)}</span>
        ${a.whatsapp ? `<a class="btn btn-wa btn-icon" href="${linkWa(a.whatsapp, `Oi, ${(a.cliente || '').split(' ')[0]}! Passando para confirmar seu horário de ${a.servico} ${dataCurta(a.inicio)} às ${horaBR(a.inicio)}. 💖`)}" target="_blank" rel="noopener"><i class="bi bi-whatsapp"></i></a>` : ''}
      </div>`).join('');

    const aniv = (r.aniversariantes || []).map(c => `
      <div class="item">
        <div class="hora" style="color:var(--gold)"><i class="bi bi-cake2"></i></div>
        <div class="corpo"><div class="t">${esc(c.nome)}</div><div class="s">Faz aniversário hoje</div></div>
        ${c.whatsapp ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(c.whatsapp, `Feliz aniversário, ${c.nome.split(' ')[0]}! 🎉 Que seu dia seja lindo. Um beijo do ${empresa.nome} 💖`)}"><i class="bi bi-whatsapp me-1"></i>Parabéns</a>` : ''}
      </div>`).join('');

    const lucro = Number(r.faturamento_mes) - Number(r.despesas_mes);

    box.innerHTML = `
      ${faixa}
      <div class="ola">
        <h2>${saud}${nome ? ', ' + esc(nome) : ''}! ✨</h2>
        <p>${esc(hojeTxt.charAt(0).toUpperCase() + hojeTxt.slice(1))} · ${r.agendamentos_hoje ? `${r.agendamentos_hoje} atendimento(s) hoje` : 'agenda livre hoje'}</p>
      </div>

      <div class="row g-3 mb-3">
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-calendar-check"></i></div>
          <div class="valor">${r.agendamentos_hoje}</div><div class="rotulo">Atendimentos hoje · ${r.concluidos_hoje} feitos</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi ok"><div class="ic"><i class="bi bi-cash-stack"></i></div>
          <div class="valor">${moeda(r.faturamento_hoje)}</div><div class="rotulo">Recebido hoje</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi gold"><div class="ic"><i class="bi bi-graph-up-arrow"></i></div>
          <div class="valor">${moeda(r.faturamento_mes)}</div><div class="rotulo">No mês · lucro ${moeda(lucro)}</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-people"></i></div>
          <div class="valor">${r.clientes_total}</div><div class="rotulo">Clientes cadastradas</div></div></div>
      </div>

      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clock me-1" style="color:var(--rose)"></i> Próximos atendimentos</h3>
              <a href="#agenda" class="small">Ver agenda</a></div>
            <div class="lista">${proximos || `<div class="vazio"><i class="bi bi-calendar-heart"></i>Nenhum atendimento marcado.<br>
              <button class="btn btn-soft btn-sm mt-3" data-copiar-link><i class="bi bi-link-45deg me-1"></i>Enviar meu link para as clientes</button></div>`}</div>
          </div>
          ${aniv ? `<div class="card-db"><div class="card-titulo"><h3><i class="bi bi-balloon-heart me-1" style="color:var(--gold)"></i> Aniversariantes do dia</h3></div><div class="lista">${aniv}</div></div>` : ''}
        </div>
        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-bar-chart me-1" style="color:var(--rose)"></i> Últimos 7 dias</h3></div>
            <div class="grafico-caixa"><canvas id="grafSemana"></canvas></div>
          </div>
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Seu link de agendamento</h3></div>
            <div class="link-studio"><code>${esc(linkAgendamento())}</code>
              <button class="btn btn-rose btn-sm" data-copiar-link><i class="bi bi-share me-1"></i>Enviar</button></div>
            <p class="muted small mt-2 mb-0">Coloque na bio do Instagram e no status do WhatsApp. As clientes agendam sozinhas (liberado no Lote 3).</p>
          </div>
          ${passosIniciais()}
        </div>
      </div>`;

    desenharGrafico(r.semana || []);
  }

  function passosIniciais() {
    const passos = [
      { ok: !!empresa.logo_url, txt: 'Colocar sua logo e cores', href: '#config' },
      { ok: !!empresa.whatsapp, txt: 'Informar o WhatsApp do studio', href: '#config' },
      { ok: false, txt: 'Revisar serviços, preços e horários', href: '#servicos' },
      { ok: false, txt: 'Colocar o link na bio do Instagram', href: '#', copiar: true },
    ];
    if (passos.slice(0, 2).every(p => p.ok)) return '';
    return `<div class="card-db">
      <div class="card-titulo"><h3><i class="bi bi-list-check me-1" style="color:var(--gold)"></i> Primeiros passos</h3></div>
      <div class="lista">${passos.map(p => `
        <a class="item text-decoration-none" href="${p.href}" ${p.copiar ? 'data-copiar-link' : ''}>
          <i class="bi ${p.ok ? 'bi-check-circle-fill' : 'bi-circle'}" style="color:${p.ok ? 'var(--ok)' : 'var(--muted)'};font-size:1.2rem"></i>
          <div class="corpo"><div class="t" style="${p.ok ? 'text-decoration:line-through;opacity:.6' : ''}">${p.txt}</div></div>
          <i class="bi bi-chevron-right muted"></i>
        </a>`).join('')}</div></div>`;
  }

  function desenharGrafico(semana) {
    const cv = $('#grafSemana'); if (!cv || !window.Chart) return;
    const cor = getComputedStyle(document.documentElement).getPropertyValue('--rose').trim() || '#B76E79';
    grafico = new Chart(cv, {
      type: 'bar',
      data: {
        labels: semana.map(d => new Date(d.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')),
        datasets: [{ data: semana.map(d => Number(d.valor)), backgroundColor: cor, borderRadius: 10, maxBarThickness: 34 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => moeda(c.parsed.y) } } },
        scales: {
          x: { grid: { display: false }, ticks: { font: { family: 'Poppins' } } },
          y: { beginAtZero: true, grid: { color: '#F1E6E1' }, ticks: { font: { family: 'Poppins' }, callback: (v) => 'R$ ' + v } }
        }
      }
    });
  }

  const dataCurta = (iso) => {
    const d = D.isoLocal(iso);
    const hoje = hojeISO();
    if (d === hoje) return 'hoje';
    if (diasAte(d) === 1) return 'amanhã';
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const nomeStatus = (s) => ({ agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Atendendo',
    concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' }[s] || s);

  // =================================================================
  //  MAIS (celular)
  // =================================================================
  function pagMais(box) {
    const t = (href, ic, txt, sub) => `
      <div class="col-6"><a href="${href}" class="card-db d-block text-decoration-none h-100" style="padding:1rem">
        <div class="kpi p-0 shadow-none" style="background:none"><div class="ic"><i class="bi ${ic}"></i></div></div>
        <div class="fw-600" style="color:var(--plum)">${txt}</div><div class="muted small">${sub}</div></a></div>`;
    box.innerHTML = `<div class="row g-3">
      ${t('#servicos', 'bi-magic', 'Serviços', 'Preços e horários')}
      ${t('#relatorios', 'bi-bar-chart-line', 'Relatórios', 'Dia, semana e mês')}
      ${t('#config', 'bi-sliders', 'Configurações', 'Dados, logo e cores')}
      ${t('#assinatura', 'bi-gem', 'Assinatura', 'Plano e pagamento')}
      ${t('#perfil', 'bi-person', 'Minha conta', 'Senha de acesso')}
      <div class="col-6"><a href="${linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.')}" target="_blank" rel="noopener" class="card-db d-block text-decoration-none h-100" style="padding:1rem">
        <div class="kpi ok p-0 shadow-none" style="background:none"><div class="ic"><i class="bi bi-whatsapp"></i></div></div>
        <div class="fw-600" style="color:var(--plum)">Suporte</div><div class="muted small">Falar com a DuoTech</div></a></div>
    </div>
    <button class="btn btn-ghost w-100 mt-3" data-sair><i class="bi bi-box-arrow-left me-1"></i> Sair</button>`;
  }

  // =================================================================
  //  CONFIGURAÇÕES
  // =================================================================
  const PALETAS = [
    ['#B76E79', '#C9A45C', 'Rosé e dourado'], ['#8E6C8A', '#D4AF7A', 'Lavanda'], ['#C07B5E', '#E0B48A', 'Terracota'],
    ['#4A2530', '#C9A45C', 'Vinho'], ['#6B8F71', '#D8B26E', 'Sálvia'], ['#2F3E46', '#CBA35C', 'Grafite'],
    ['#D46A92', '#F2C14E', 'Pink'], ['#9C6B53', '#E8C39E', 'Nude'],
  ];

  function pagConfig(box) {
    const e = empresa;
    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7">
          <form class="card-db" id="fDados">
            <div class="card-titulo"><h3><i class="bi bi-shop me-1" style="color:var(--rose)"></i> Dados do studio</h3></div>
            <div class="row g-3">
              <div class="col-md-6"><label class="form-label">Nome do studio</label><input class="form-control" id="cNome" required value="${esc(e.nome)}"></div>
              <div class="col-md-6"><label class="form-label">Seu nome (aparece para as clientes)</label><input class="form-control" id="cProf" value="${esc(e.profissional || '')}"></div>
              <div class="col-md-6"><label class="form-label">WhatsApp do studio</label><input class="form-control" id="cWhats" inputmode="tel" value="${esc(foneBonito(e.whatsapp || ''))}" placeholder="(44) 99999-9999"></div>
              <div class="col-md-6"><label class="form-label">Instagram</label>
                <div class="input-group"><span class="input-group-text">@</span><input class="form-control" id="cInsta" value="${esc((e.instagram || '').replace('@', ''))}"></div></div>
              <div class="col-md-6"><label class="form-label">Cidade</label><input class="form-control" id="cCidade" value="${esc(e.cidade || '')}" placeholder="Maringá - PR"></div>
              <div class="col-md-6"><label class="form-label">Endereço</label><input class="form-control" id="cEnd" value="${esc(e.endereco || '')}" placeholder="Rua, número, sala"></div>
              <div class="col-12"><label class="form-label">E-mail de contato</label><input class="form-control" id="cEmail" type="email" value="${esc(e.email || '')}"></div>
            </div>
            <div class="text-end mt-3"><button class="btn btn-rose" id="btnDados"><i class="bi bi-check2 me-1"></i> Salvar dados</button></div>
          </form>
        </div>

        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-palette me-1" style="color:var(--rose)"></i> Aparência</h3></div>
            <div class="d-flex gap-3 align-items-center mb-3">
              <div class="studio p-0 shadow-none" style="background:none"><div class="logo" id="prevLogo" style="width:72px;height:72px;border-radius:20px;${e.logo_url ? `background-image:url('${esc(e.logo_url)}')` : 'background:linear-gradient(135deg,var(--rose),var(--gold))'}">${e.logo_url ? '' : esc(e.nome[0] || '?')}</div></div>
              <div class="flex-grow-1">
                <label class="btn btn-soft btn-sm mb-1"><i class="bi bi-upload me-1"></i> Enviar logo<input type="file" id="cLogo" accept="image/*" hidden></label>
                ${e.logo_url ? '<button class="btn btn-link btn-sm text-danger text-decoration-none d-block px-0" id="btnTirarLogo">Remover logo</button>' : ''}
                <div class="muted small">Quadrada, de preferência (PNG ou JPG).</div>
              </div>
            </div>
            <label class="form-label">Combinações prontas</label>
            <div class="d-flex flex-wrap gap-2 mb-3" id="paletas">
              ${PALETAS.map(([a, b, n]) => `<button type="button" class="btn btn-ghost btn-sm d-flex align-items-center gap-2" data-a="${a}" data-b="${b}" title="${n}">
                <span class="cores-previa"><span style="background:${a};width:18px;height:18px;border-radius:6px"></span><span style="background:${b};width:18px;height:18px;border-radius:6px"></span></span>${n}</button>`).join('')}
            </div>
            <div class="row g-2">
              <div class="col-6"><label class="form-label">Cor principal</label><input type="color" class="form-control form-control-color" id="cCor1" value="${esc(e.cor_principal)}"></div>
              <div class="col-6"><label class="form-label">Cor de destaque</label><input type="color" class="form-control form-control-color" id="cCor2" value="${esc(e.cor_destaque)}"></div>
            </div>
            <div class="text-end mt-3"><button class="btn btn-rose" id="btnCores"><i class="bi bi-check2 me-1"></i> Salvar aparência</button></div>
          </div>

          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Link de agendamento</h3></div>
            <div class="link-studio"><code>${esc(linkAgendamento())}</code>
              <button class="btn btn-rose btn-sm" data-copiar-link><i class="bi bi-share"></i></button></div>
            <p class="muted small mt-2 mb-0">Para trocar o endereço do link, fale com a DuoTech.</p>
          </div>
        </div>
      </div>`;

    $('#fDados').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnDados'); carregando(btn, true, 'Salvando...');
      await salvarEmpresa({
        nome: $('#cNome').value.trim(), profissional: $('#cProf').value.trim() || null,
        whatsapp: soNumeros($('#cWhats').value) || null, instagram: $('#cInsta').value.trim().replace('@', '') || null,
        cidade: $('#cCidade').value.trim() || null, endereco: $('#cEnd').value.trim() || null,
        email: $('#cEmail').value.trim() || null,
      });
      carregando(btn, false);
    };

    // prévia ao vivo das cores
    const previa = () => D.aplicarCores($('#cCor1').value, $('#cCor2').value);
    $('#cCor1').oninput = previa; $('#cCor2').oninput = previa;
    $('#paletas').onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      $('#cCor1').value = b.dataset.a; $('#cCor2').value = b.dataset.b; previa();
    };
    $('#btnCores').onclick = async () => {
      const btn = $('#btnCores'); carregando(btn, true, 'Salvando...');
      await salvarEmpresa({ cor_principal: $('#cCor1').value, cor_destaque: $('#cCor2').value });
      carregando(btn, false);
    };

    $('#cLogo').onchange = async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      toast('Enviando logo...', 'info');
      try {
        const url = await enviarImagem(f, `logo`);
        await salvarEmpresa({ logo_url: url });
        ir();
      } catch (e) { toast(erroPt(e), 'erro'); }
    };
    const tirar = $('#btnTirarLogo');
    if (tirar) tirar.onclick = async () => { await salvarEmpresa({ logo_url: null }); ir(); };
  }

  async function salvarEmpresa(campos) {
    const { error } = await sb.from('empresas').update(campos).eq('id', empresa.id);
    if (error) { toast(erroPt(error), 'erro'); return false; }
    toast('Salvo!', 'ok');
    await carregarEmpresa();
    return true;
  }

  // reduz a imagem para no máximo 800px e envia para o Storage (pasta do studio)
  async function enviarImagem(arquivo, prefixo) {
    const img = await new Promise((ok, erro) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Imagem inválida.'));
      i.src = URL.createObjectURL(arquivo);
    });
    const max = 800, esc_ = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * esc_); cv.height = Math.round(img.height * esc_);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/webp', 0.86));
    const caminho = `${empresa.id}/${prefixo}-${Date.now()}.webp`;
    const { error } = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/webp', upsert: true });
    if (error) throw error;
    return sb.storage.from('fotos').getPublicUrl(caminho).data.publicUrl;
  }

  // =================================================================
  //  MINHA ASSINATURA
  // =================================================================
  async function pagAssinatura(box) {
    const { data: planos } = await sb.from('planos').select('*').eq('ativo', true).order('ordem');
    const s = situacaoAcesso();
    const NOME_SIT = { teste: 'Teste grátis', ativa: 'Ativa', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };
    let venc = '';
    if (empresa.situacao === 'teste') venc = `Teste grátis até <b>${dataBR(empresa.teste_ate)}</b>`;
    else if (empresa.pago_ate) venc = `Pago até <b>${dataBR(empresa.pago_ate)}</b>`;

    const RECURSOS = {
      agenda: 'Agenda completa', link: 'Link de agendamento', whatsapp: 'WhatsApp automático',
      clientes: 'Ficha de clientes', financeiro: 'Financeiro', relatorio_diario: 'Relatório diário',
      relatorio_semanal: 'Relatório semanal', relatorio_mensal: 'Relatório mensal', anti_falta: 'Sinal anti-falta',
      retorno: 'Lembrete de retorno', pacotes: 'Pacotes de sessões', anamnese: 'Ficha de anamnese',
      fidelidade: 'Cartão fidelidade', lista_espera: 'Lista de espera', estoque: 'Estoque',
    };

    const cardPlano = (p) => {
      const atual = p.id === empresa.plano_id;
      const msg = `Olá! Quero ${atual ? 'pagar' : 'mudar para'} o plano ${p.nome} (${moeda(p.preco)}/mês) do studio ${empresa.nome}.`;
      return `<div class="col-md-6"><div class="card-db h-100 d-flex flex-column" style="${atual ? 'outline:2px solid var(--rose)' : ''}">
        <div class="d-flex justify-content-between align-items-start">
          <div><div class="selo ${p.id} mb-2">${p.id === 'pro' ? '<i class="bi bi-stars"></i> ' : ''}${esc(p.nome)}</div>
          <div class="h3 mb-0" style="color:var(--plum)">${moeda(p.preco)}<span class="muted fs-6 fw-normal">/mês</span></div>
          ${p.preco_anual ? `<div class="muted small">ou ${moeda(p.preco_anual)} por ano</div>` : ''}</div>
          ${atual ? '<span class="selo ativa">Seu plano</span>' : ''}
        </div>
        <ul class="list-unstyled small my-3">${Object.keys(p.recursos || {}).map(k => `<li class="mb-1"><i class="bi bi-check2 me-1" style="color:var(--ok)"></i>${RECURSOS[k] || k}</li>`).join('')}</ul>
        <a class="btn ${atual ? 'btn-rose' : 'btn-soft'} mt-auto" target="_blank" rel="noopener" href="${linkWa(C.SUPORTE_WHATSAPP, msg)}">
          <i class="bi bi-whatsapp me-1"></i>${atual ? 'Pagar este plano' : 'Quero este plano'}</a>
      </div></div>`;
    };

    box.innerHTML = `
      <div class="card-db mb-3">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          <div class="kpi gold p-0 shadow-none" style="background:none"><div class="ic mb-0"><i class="bi bi-gem"></i></div></div>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">Plano ${esc(plano?.nome || '')} · <span class="selo ${empresa.situacao}">${NOME_SIT[empresa.situacao]}</span></div>
            <div class="muted small">${venc}${!s.liberada ? ' · <b class="text-danger">acesso pausado</b>' : ''}</div>
          </div>
        </div>
      </div>
      <div class="faixa"><i class="bi bi-info-circle ic"></i><div class="txt">
        O pagamento automático por <b>Pix, boleto ou cartão</b> direto aqui no painel está chegando.
        Por enquanto, toque no plano e combine o pagamento com a DuoTech pelo WhatsApp.</div></div>
      <div class="row g-3">${(planos || []).map(cardPlano).join('')}</div>`;
  }

  // =================================================================
  //  MINHA CONTA
  // =================================================================
  async function pagPerfil(box) {
    const { data: u } = await sb.auth.getUser();
    box.innerHTML = `
      <div class="row g-3"><div class="col-lg-6">
        <form class="card-db" id="fSenha">
          <div class="card-titulo"><h3><i class="bi bi-person-circle me-1" style="color:var(--rose)"></i> Minha conta</h3></div>
          <div class="mb-3"><label class="form-label">E-mail de acesso</label><input class="form-control" value="${esc(u?.user?.email || '')}" disabled></div>
          <div class="mb-3"><label class="form-label">Nova senha</label><input class="form-control" id="pSenha" type="password" minlength="6" required autocomplete="new-password"></div>
          <div class="mb-3"><label class="form-label">Repita a nova senha</label><input class="form-control" id="pSenha2" type="password" minlength="6" required autocomplete="new-password"></div>
          <button class="btn btn-rose w-100" id="btnSenha"><i class="bi bi-key me-1"></i> Trocar senha</button>
        </form>
      </div>
      <div class="col-lg-6"><div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-phone me-1" style="color:var(--rose)"></i> Usar como aplicativo</h3></div>
        <p class="small mb-2"><b>Android (Chrome):</b> menu <i class="bi bi-three-dots-vertical"></i> → <i>Instalar aplicativo</i> ou <i>Adicionar à tela inicial</i>.</p>
        <p class="small mb-0"><b>iPhone (Safari):</b> botão compartilhar <i class="bi bi-box-arrow-up"></i> → <i>Adicionar à Tela de Início</i>.</p>
      </div></div></div>`;
    $('#fSenha').onsubmit = async (ev) => {
      ev.preventDefault();
      if ($('#pSenha').value !== $('#pSenha2').value) return toast('As senhas não são iguais.', 'erro');
      const btn = $('#btnSenha'); carregando(btn, true, 'Trocando...');
      const { error } = await sb.auth.updateUser({ password: $('#pSenha').value });
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      toast('Senha trocada!', 'ok'); ev.target.reset();
    };
  }

  // ---------- início ----------
  $('#versao').textContent = D.VERSAO;
  $('#menuSuporte').href = linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.');
  if (!(await carregarEmpresa())) return;
  window.addEventListener('hashchange', ir);
  ir();
})();
