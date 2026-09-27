// =====================================================================
//  Link de agendamento da cliente final  — seusite.com/nome-do-studio
//  Etapas: serviço → dia e horário → confirmar (entrar/criar conta) → pronto (+ sinal pelo Pix)
//  Minha conta: próximos horários (remarcar/cancelar), histórico, senha
// =====================================================================
(async function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, carregando, linkWa, foneBonito, CATEGORIAS, duracaoTxt, funcao } = D;

  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  const CHAVE = 'duo_cli_' + slug;
  let S = null;                      // dados do studio
  let conta = lerConta();            // { token, nome, whatsapp }
  const E = { servico: null, dia: null, horario: null, remarcar: null, cat: 'todas', diasCarregados: [], feito: null, pagarSinal: null };

  function lerConta() { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; } }
  function salvarConta(c) { conta = c; try { c ? localStorage.setItem(CHAVE, JSON.stringify(c)) : localStorage.removeItem(CHAVE); } catch (e) {} atualizarChip(); }

  const rpc = async (nome, args) => {
    const { data, error } = await sb.rpc(nome, args);
    if (error) throw new Error(/Failed to fetch/i.test(error.message) ? 'Sem conexão com a internet.' : error.message);
    if (data && data.sair) salvarConta(null);
    return data;
  };

  // ---------- formatação no fuso do studio ----------
  const fuso = () => (S && S.fuso) || 'America/Sao_Paulo';
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso() });
  const dataLonga = (iso) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: fuso() });
  const diaSemana = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const diaMes = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return D.isoLocal(x); };
  const pn = (n) => (n || '').split(' ')[0];

  // ---------- sinal ----------
  const modoSinal = () => (S && S.pix && S.sinal_modo) || 'desligado';
  const sinalDe = (s) => (modoSinal() !== 'desligado' && s && Number(s.sinal) > 0) ? Number(s.sinal) : 0;
  const prazoTxt = (min) => min >= 1440 ? `${Math.round(min / 1440)} dia(s)` : min >= 60 ? `${Math.round(min / 60)} hora(s)` : `${min} minutos`;

  // bloco do Pix do sinal (QR + copia e cola + "Já paguei")
  function pixSinalHtml(ag) {
    if (!S.pix || !window.PIX) return '';
    const codigo = window.PIX.payload({ tipo: S.pix.tipo, chave: S.pix.chave, nome: S.pix.nome, cidade: S.pix.cidade,
      valor: ag.sinal, txid: ('SNL' + String(ag.id).replace(/[^a-z0-9]/gi, '')).toUpperCase().slice(0, 25), descricao: 'Sinal ' + ag.servico });
    return `<div class="sinal-pix" data-pix="${ag.id}">
      <div class="pix-qr">${window.PIX.qrSvg(codigo)}</div>
      <div class="muted small mb-2">Abra o app do seu banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
      <div class="pix-copia">${esc(codigo)}</div>
      <div class="d-grid gap-2 mt-2">
        <button class="btn btn-soft" data-copiar-pix="${esc(codigo)}"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
        <button class="btn btn-rose py-3" data-ja-paguei="${ag.id}"><i class="bi bi-check2-circle me-1"></i>Já paguei o sinal</button>
      </div>
      <div class="muted small mt-2">Recebedor: ${esc(S.pix.nome || S.nome)}</div>
    </div>`;
  }

  function ligarPix(box, ag, depois) {
    $$('[data-copiar-pix]', box).forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiarPix); toast('Código Pix copiado! Cole no app do banco.', 'ok'); }
      catch (e) { toast('Segure o dedo no código acima para copiar.', 'info'); }
    });
    $$('[data-ja-paguei]', box).forEach(b => b.onclick = async () => {
      carregando(b, true, 'Avisando...');
      const r = await rpc('cliente_informar_sinal', { p_slug: slug, p_token: conta && conta.token, p_agendamento: ag.id }).catch(e => ({ erro: e.message }));
      if (r.erro) { toast(r.erro, 'erro'); carregando(b, false); return; }
      funcao('notificar', { agendamento_id: ag.id }).catch(() => {});
      toast('Obrigada! O studio vai conferir o Pix. 💖', 'ok');
      if (S.whatsapp) {
        const txt = `Oi! Paguei o sinal de ${moeda(ag.sinal)} do meu horário de *${ag.servico}* — ${dataLonga(ag.inicio)}, às ${hora(ag.inicio)}. Segue o comprovante:`;
        box.insertAdjacentHTML('beforeend', `<a class="btn btn-wa w-100 mt-2" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txt)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante no WhatsApp</a>`);
      }
      b.outerHTML = '<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado</b><br><span class="muted">O studio confere e confirma seu horário.</span></div></div>';
      if (depois) depois();
    });
  }

  // =================================================================
  //  CARREGAR O STUDIO
  // =================================================================
  try { S = await rpc('link_studio', { p_slug: slug }); }
  catch (e) { return telaErro('bi-wifi-off', 'Sem conexão', 'Confira sua internet e tente de novo.'); }
  if (!S || S.erro) return telaErro('bi-shop', 'Studio não encontrado', 'Confira se o endereço do link está certinho.');

  D.aplicarCores(S.cor_principal, S.cor_destaque);
  document.querySelector('meta[name=theme-color]').content = S.cor_principal;
  document.title = `${S.nome} · Agende seu horário`;
  desenharCapa();
  atualizarChip();
  window.addEventListener('hashchange', rotear);
  rotear();

  // =================================================================
  function desenharCapa() {
    $('#nomeStudio').textContent = S.nome;
    $('#subStudio').innerHTML = [S.profissional ? esc(S.profissional) : '', S.cidade ? `<i class="bi bi-geo-alt"></i> ${esc(S.cidade)}` : '']
      .filter(Boolean).join(' · ');
    const lg = $('#logoStudio');
    // logo + foto no cantinho · só logo · só foto (redonda) · inicial do nome
    if (S.logo_url) {
      lg.style.backgroundImage = `url('${S.logo_url}')`; lg.classList.add('contem');
      if (S.foto_url) lg.innerHTML = `<span class="foto-canto" style="background-image:url('${S.foto_url}')"></span>`;
    } else if (S.foto_url) {
      lg.style.backgroundImage = `url('${S.foto_url}')`; lg.classList.add('redondo');
    } else lg.textContent = (S.nome || '?').trim()[0].toUpperCase();
    const fav = document.querySelector('link[rel=icon]'); if (fav && (S.logo_url || S.foto_url)) fav.href = S.logo_url || S.foto_url;
    const b = [];
    if (S.whatsapp) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Vim pelo seu link de agendamento 💖')}"><i class="bi bi-whatsapp"></i> WhatsApp</a>`);
    if (S.instagram) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://instagram.com/${encodeURIComponent(S.instagram)}"><i class="bi bi-instagram"></i> Instagram</a>`);
    if (S.endereco) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(S.endereco + (S.cidade ? ', ' + S.cidade : ''))}"><i class="bi bi-geo-alt"></i> Como chegar</a>`);
    $('#botoesStudio').innerHTML = b.join('');
    $('#btnConta').onclick = () => { location.hash = '#conta'; };
  }

  function atualizarChip() {
    const t = $('#txtConta'); if (!t) return;
    t.textContent = conta ? pn(conta.nome) : 'Entrar';
  }

  function telaErro(ic, titulo, txt) {
    $('#capa').classList.add('capa-min');
    $('#nomeStudio').textContent = '';
    $('#miolo').innerHTML = `<div class="card-db vazio mt-3"><i class="bi ${ic}"></i><h2 class="h5">${titulo}</h2><p class="mb-0">${txt}</p></div>`;
  }

  function etapas(n) {
    const nomes = ['Serviço', 'Horário', 'Confirmar'];
    return `<div class="etapas">${nomes.map((t, i) => `<div class="etapa ${i + 1 < n ? 'feita' : i + 1 === n ? 'atual' : ''}">
      <span>${i + 1 < n ? '<i class="bi bi-check"></i>' : i + 1}</span>${t}</div>`).join('<div class="linha"></div>')}</div>`;
  }

  // =================================================================
  //  ROTAS (#horario, #confirmar, #pronto, #conta)
  // =================================================================
  function rotear() {
    const r = location.hash.slice(1);
    window.scrollTo({ top: r ? Math.max(0, $('#miolo').offsetTop - 12) : 0, behavior: 'smooth' });
    if (!S.aberto) return telaFechada();
    if (r === 'conta') return telaConta();
    if (r === 'pronto' && E.feito) return telaPronto();
    if (r === 'confirmar' && E.servico && E.horario) return telaConfirmar();
    if (r === 'horario' && E.servico) return telaHorario();
    E.remarcar = null;
    return telaServicos();
  }

  function telaFechada() {
    $('#miolo').innerHTML = `
      <div class="card-db vazio"><i class="bi bi-calendar-x"></i>
        <h2 class="h5">Agenda online pausada</h2>
        <p>No momento não estamos recebendo agendamentos pelo link.</p>
        ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Queria agendar um horário 💖')}"><i class="bi bi-whatsapp me-1"></i>Chamar no WhatsApp</a>` : ''}
      </div>`;
  }

  // =================================================================
  //  1. SERVIÇOS
  // =================================================================
  function telaServicos() {
    const lista = S.servicos || [];
    if (!lista.length) {
      $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-magic"></i>Ainda não há serviços disponíveis para agendar online.
        ${S.whatsapp ? `<div class="mt-3"><a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp)}"><i class="bi bi-whatsapp me-1"></i>Chamar no WhatsApp</a></div>` : ''}</div>`;
      return;
    }
    const cats = [...new Set(lista.map(s => s.categoria))];
    const filtrada = lista.filter(s => E.cat === 'todas' || s.categoria === E.cat);
    $('#miolo').innerHTML = `
      ${etapas(1)}
      <h2 class="titulo-etapa">Qual serviço você quer?</h2>
      ${cats.length > 1 ? `<div class="filtros mb-3" id="cats"><button data-c="todas" class="${E.cat === 'todas' ? 'ativo' : ''}">Todos</button>
        ${cats.map(c => `<button data-c="${c}" class="${E.cat === c ? 'ativo' : ''}"><i class="bi ${CATEGORIAS[c]?.icone || 'bi-heart'} me-1"></i>${CATEGORIAS[c]?.nome || c}</button>`).join('')}</div>` : ''}
      <div class="lista-serv">${filtrada.map(s => {
        const cat = CATEGORIAS[s.categoria] || CATEGORIAS.outros;
        const capa = s.foto_url ? `background-image:url('${esc(s.foto_url)}')` : 'background:linear-gradient(135deg, var(--rose), color-mix(in srgb, var(--rose) 45%, white))';   // cor do studio
        return `<button class="serv-card" data-s="${s.id}">
          <div class="capa" style="${capa}">${s.foto_url ? '' : `<i class="bi ${cat.icone}"></i>`}</div>
          <div class="info"><div class="t">${esc(s.nome)}</div>
            ${s.descricao ? `<div class="d">${esc(s.descricao)}</div>` : ''}
            <div class="m"><span><i class="bi bi-clock"></i> ${duracaoTxt(s.duracao_min)}</span><b>${moeda(s.preco)}</b></div>
            ${sinalDe(s) ? `<div class="chip-sinal"><i class="bi bi-shield-check"></i>Sinal ${moeda(sinalDe(s))}${modoSinal() === 'opcional' ? ' (opcional)' : ''}</div>` : ''}</div>
          <i class="bi bi-chevron-right seta"></i></button>`;
      }).join('')}</div>`;
    const c = $('#cats'); if (c) c.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.cat = b.dataset.c; telaServicos(); } };
    $$('[data-s]').forEach(b => b.onclick = () => {
      E.servico = S.servicos.find(s => s.id === b.dataset.s); E.dia = null; E.horario = null; E.diasCarregados = []; E.pagarSinal = null;
      location.hash = '#horario';
    });
  }

  // =================================================================
  //  2. DIA E HORÁRIO
  // =================================================================
  async function telaHorario() {
    const s = E.servico;
    $('#miolo').innerHTML = `
      ${E.remarcar ? '<div class="faixa"><i class="bi bi-arrow-repeat ic"></i><div class="txt"><b>Remarcando</b> — escolha o novo dia e horário.</div></div>' : etapas(2)}
      <div class="resumo-serv"><div><div class="t">${esc(s.nome)}</div><div class="muted small">${duracaoTxt(s.duracao_min)} · ${moeda(s.preco)}</div></div>
        ${E.remarcar ? '' : '<a href="#" id="trocarServ">Trocar</a>'}</div>
      <h2 class="titulo-etapa">Escolha o dia</h2>
      <div class="dias" id="dias"><div class="esqueleto" style="height:78px;width:100%"></div></div>
      <h2 class="titulo-etapa mt-3" id="tituloHoras">Horários livres</h2>
      <div id="horas"></div>`;
    const t = $('#trocarServ'); if (t) t.onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    if (!E.diasCarregados.length) await carregarDias(S.hoje);
    desenharDias();
    if (!E.dia) { const livre = E.diasCarregados.find(d => d.livres > 0); E.dia = livre ? livre.dia : null; }
    desenharDias();
    if (E.dia) carregarHoras(); else $('#horas').innerHTML = `<div class="card-db vazio"><i class="bi bi-calendar-x"></i>Sem horários livres nos próximos dias.
      ${S.whatsapp ? `<div class="mt-3"><a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Queria um horário para ${s.nome}. Tem algum encaixe? 💖`)}"><i class="bi bi-whatsapp me-1"></i>Pedir encaixe</a></div>` : ''}</div>`;
  }

  async function carregarDias(de) {
    const fim = somaDias(S.hoje, S.dias_abertos);
    if (de > fim) return;
    const qtd = Math.min(14, Math.round((new Date(fim) - new Date(de)) / 86400000) + 1);
    const lista = await rpc('link_dias', { p_slug: slug, p_servico: E.servico.id, p_de: de, p_qtd: qtd });
    E.diasCarregados = E.diasCarregados.concat(lista || []);
  }

  function desenharDias() {
    const box = $('#dias'); if (!box) return;
    const ultimo = E.diasCarregados.length ? E.diasCarregados[E.diasCarregados.length - 1].dia : S.hoje;
    const temMais = ultimo < somaDias(S.hoje, S.dias_abertos);
    box.innerHTML = E.diasCarregados.map(d => `
      <button class="dia ${d.dia === E.dia ? 'ativo' : ''}" data-d="${d.dia}" ${d.livres ? '' : 'disabled'}>
        <span class="sem">${d.dia === S.hoje ? 'hoje' : diaSemana(d.dia)}</span>
        <span class="num">${+d.dia.slice(8)}</span>
        <span class="mes">${diaMes(d.dia)}</span>
        <span class="pt ${d.livres ? '' : 'off'}"></span>
      </button>`).join('') + (temMais ? '<button class="dia mais" id="maisDias"><i class="bi bi-chevron-right"></i><span class="mes">mais</span></button>' : '');
    $$('[data-d]', box).forEach(b => b.onclick = () => { E.dia = b.dataset.d; E.horario = null; desenharDias(); carregarHoras(); });
    const m = $('#maisDias');
    if (m) m.onclick = async () => { m.disabled = true; await carregarDias(somaDias(ultimo, 1)); desenharDias(); box.scrollTo({ left: box.scrollWidth, behavior: 'smooth' }); };
    const at = $('.dia.ativo', box); if (at) at.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  async function carregarHoras() {
    const box = $('#horas');
    box.innerHTML = '<div class="esqueleto" style="height:120px"></div>';
    $('#tituloHoras').textContent = `Horários livres · ${new Date(E.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`;
    let lista;
    try {
      const { data, error } = await sb.rpc('link_horarios', { p_slug: slug, p_servico: E.servico.id, p_data: E.dia, p_ignorar: E.remarcar ? E.remarcar.id : null });
      if (error) throw error; lista = data || [];
    } catch (e) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(e.message)}</div>`; return; }
    if (!lista.length) { box.innerHTML = '<div class="card-db vazio"><i class="bi bi-emoji-frown"></i>Esse dia lotou. Escolha outro dia.</div>'; return; }
    const grupos = { 'Manhã': [], 'Tarde': [], 'Noite': [] };
    lista.forEach(t => { const h = +hora(t).slice(0, 2); grupos[h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite'].push(t); });
    box.innerHTML = Object.entries(grupos).filter(([, v]) => v.length).map(([nome, v]) => `
      <div class="grupo-horas"><div class="rot"><i class="bi ${nome === 'Manhã' ? 'bi-sunrise' : nome === 'Tarde' ? 'bi-sun' : 'bi-moon-stars'}"></i> ${nome}</div>
        <div class="horas">${v.map(t => `<button class="hora" data-h="${t}">${hora(t)}</button>`).join('')}</div></div>`).join('');
    $$('[data-h]', box).forEach(b => b.onclick = () => { E.horario = b.dataset.h; location.hash = '#confirmar'; });
  }

  // =================================================================
  //  3. CONFIRMAR (e entrar/criar conta, se precisar)
  // =================================================================
  function telaConfirmar() {
    const s = E.servico;
    const fim = new Date(new Date(E.horario).getTime() + s.duracao_min * 60000);
    $('#miolo').innerHTML = `
      ${E.remarcar ? '' : etapas(3)}
      <h2 class="titulo-etapa">${E.remarcar ? 'Confirmar remarcação' : 'Confira e confirme'}</h2>
      <div class="card-db resumo">
        <div class="linha-r"><i class="bi bi-magic"></i><div><b>${esc(s.nome)}</b><div class="muted small">${moeda(s.preco)}</div></div></div>
        <div class="linha-r"><i class="bi bi-calendar-heart"></i><div><b class="cap">${dataLonga(E.horario)}</b><div class="muted small">${hora(E.horario)} às ${hora(fim)}</div></div></div>
        ${S.endereco ? `<div class="linha-r"><i class="bi bi-geo-alt"></i><div>${esc(S.endereco)}${S.cidade ? `<div class="muted small">${esc(S.cidade)}</div>` : ''}</div></div>` : ''}
        <a href="#horario" class="small">Trocar horário</a>
      </div>
      ${E.remarcar ? '' : blocoSinal(s)}
      <div id="blocoConta"></div>`;
    ligarBlocoSinal(s);
    desenharBlocoConta();
  }

  // como fica o pagamento (sinal obrigatório / opcional)
  function blocoSinal(s) {
    const v = sinalDe(s);
    if (!v) return '';
    const resto = Math.max(0, Number(s.preco) - v);
    const regras = S.sinal_regras ? `<div class="regras-sinal"><i class="bi bi-info-circle me-1"></i>${esc(S.sinal_regras)}</div>` : '';
    if (modoSinal() === 'obrigatorio') {
      return `<div class="card-db sinal-box">
        <div class="d-flex gap-3 align-items-center">
          <div class="sinal-ic"><i class="bi bi-shield-check"></i></div>
          <div class="flex-grow-1"><b style="color:var(--plum)">Sinal para garantir seu horário: ${moeda(v)}</b>
            <div class="muted small">Pelo Pix, em até ${prazoTxt(S.sinal_prazo_min)} depois de agendar. ${resto ? `O restante (${moeda(resto)}) você paga no dia.` : ''}</div></div>
        </div>${regras}</div>`;
    }
    if (E.pagarSinal === null) E.pagarSinal = true;
    return `<div class="card-db sinal-box">
      <div class="fw-600 mb-2" style="color:var(--plum)">Como você prefere pagar?</div>
      <div class="opcoes-pag" id="opPag">
        <button type="button" data-p="1"><i class="bi bi-qr-code"></i><span><b>Pagar o sinal agora</b><small>${moeda(v)} no Pix${resto ? ` · ${moeda(resto)} no dia` : ''}</small></span></button>
        <button type="button" data-p="0"><i class="bi bi-cash-coin"></i><span><b>Pagar tudo no dia</b><small>${moeda(s.preco)} no atendimento</small></span></button>
      </div>${regras}</div>`;
  }
  function ligarBlocoSinal() {
    const op = $('#opPag'); if (!op) return;
    const marcar = () => $$('button', op).forEach(b => b.classList.toggle('ativo', (b.dataset.p === '1') === !!E.pagarSinal));
    marcar();
    op.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.pagarSinal = b.dataset.p === '1'; marcar(); } };
  }

  function desenharBlocoConta() {
    const box = $('#blocoConta');
    if (conta) {
      box.innerHTML = `
        <div class="card-db">
          <div class="d-flex align-items-center gap-2 mb-3">
            <div class="avatar" style="width:40px;height:40px">${esc((conta.nome || '?')[0].toUpperCase())}</div>
            <div class="flex-grow-1"><div class="fw-600">${esc(conta.nome)}</div><div class="muted small">${foneBonito(conta.whatsapp)}</div></div>
            <a href="#" class="small" id="naoSouEu">Não sou eu</a>
          </div>
          ${E.remarcar ? '' : '<label class="form-label">Quer deixar um recado? (opcional)</label><input class="form-control mb-3" id="obs" maxlength="200" placeholder="Ex.: é minha primeira vez">'}
          <button class="btn btn-rose w-100 py-3" id="btnConfirmar"><i class="bi bi-calendar-check me-1"></i>${E.remarcar ? 'Confirmar novo horário' : 'Confirmar agendamento'}</button>
        </div>`;
      $('#naoSouEu').onclick = async (ev) => { ev.preventDefault(); await Promise.resolve(sb.rpc('cliente_sair', { p_token: conta.token })).catch(() => {}); salvarConta(null); desenharBlocoConta(); };
      $('#btnConfirmar').onclick = confirmar;
    } else {
      box.innerHTML = formularioConta('Para confirmar, entre ou crie sua conta rapidinho');
      ligarFormularioConta(() => { desenharBlocoConta(); confirmar(); });
    }
  }

  async function confirmar() {
    const btn = $('#btnConfirmar'); carregando(btn, true, 'Confirmando...');
    try {
      const r = E.remarcar
        ? await rpc('cliente_remarcar', { p_slug: slug, p_token: conta && conta.token, p_agendamento: E.remarcar.id, p_inicio: E.horario })
        : await rpc('link_agendar', { p_slug: slug, p_token: conta && conta.token, p_servico: E.servico.id, p_inicio: E.horario, p_obs: ($('#obs') || {}).value || null,
            p_pagar_sinal: modoSinal() === 'opcional' ? !!E.pagarSinal : null });
      if (r.erro) {
        toast(r.erro, 'erro');
        if (r.ocupado) { E.horario = null; E.diasCarregados = []; location.hash = '#horario'; }
        else if (r.sair) desenharBlocoConta();
        carregando(btn, false); return;
      }
      funcao('notificar', { agendamento_id: r.id }).catch(() => {});   // avisa o celular da profissional
      E.feito = { ...r, sinal: E.remarcar ? 0 : Number(r.sinal || 0), remarcado: !!E.remarcar, duracao: E.servico.duracao_min, preco: E.servico.preco };
      E.remarcar = null;
      location.hash = '#pronto';
    } catch (e) { toast(e.message, 'erro'); carregando(btn, false); }
  }

  // ---------- entrar / criar conta ----------
  function formularioConta(titulo) {
    return `
      <div class="card-db" id="caixaConta">
        <h3 class="h6 mb-3" style="color:var(--plum)">${titulo}</h3>
        <div class="filtros mb-3" id="abasConta">
          <button data-a="nova" class="ativo">Primeira vez</button>
          <button data-a="entrar">Já tenho conta</button>
        </div>
        <form id="fConta" autocomplete="on">
          <div class="mb-3 so-nova"><label class="form-label">Seu nome</label><input class="form-control" id="cNome" autocomplete="name" maxlength="80"></div>
          <div class="mb-3"><label class="form-label">WhatsApp</label><input class="form-control" id="cWa" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(44) 99999-9999" required></div>
          <div class="mb-3"><label class="form-label"><span class="so-nova">Crie uma senha</span><span class="so-entrar d-none">Senha</span></label>
            <input class="form-control" id="cSenha" type="password" minlength="4" required autocomplete="current-password" placeholder="mínimo 4 caracteres"></div>
          <div class="mb-3 so-nova"><label class="form-label">Aniversário (opcional — tem mimo 🎁)</label><input class="form-control" id="cNasc" type="date"></div>
          <button class="btn btn-rose w-100 py-3" id="btnConta2">Continuar</button>
          <div class="text-center mt-3 so-entrar d-none"><a href="#" id="esqueci" class="small">Esqueci minha senha</a></div>
        </form>
      </div>`;
  }

  function ligarFormularioConta(depois) {
    let aba = 'nova';
    const mudar = (a) => {
      aba = a;
      $$('#abasConta button').forEach(b => b.classList.toggle('ativo', b.dataset.a === a));
      $$('.so-nova').forEach(x => x.classList.toggle('d-none', a !== 'nova'));
      $$('.so-entrar').forEach(x => x.classList.toggle('d-none', a !== 'entrar'));
      $('#cSenha').autocomplete = a === 'nova' ? 'new-password' : 'current-password';
    };
    $('#abasConta').onclick = (ev) => { const b = ev.target.closest('button'); if (b) mudar(b.dataset.a); };
    $('#esqueci').onclick = (ev) => {
      ev.preventDefault();
      if (!S.whatsapp) return toast('Fale com o studio para receber uma senha nova.', 'info');
      window.open(linkWa(S.whatsapp, `Oi! Esqueci minha senha do link de agendamento. Meu WhatsApp é ${$('#cWa').value || '...'} 🙏`), '_blank');
    };
    $('#cWa').oninput = (ev) => {
      let n = D.soNumeros(ev.target.value).slice(0, 11);
      ev.target.value = n.length > 6 ? `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : n.length > 2 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : n;
    };
    $('#fConta').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnConta2'); carregando(btn, true, 'Entrando...');
      try {
        const r = aba === 'nova'
          ? await rpc('cliente_cadastrar', { p_slug: slug, p_nome: $('#cNome').value, p_whatsapp: $('#cWa').value, p_senha: $('#cSenha').value, p_nascimento: $('#cNasc').value || null })
          : await rpc('cliente_entrar', { p_slug: slug, p_whatsapp: $('#cWa').value, p_senha: $('#cSenha').value });
        if (r.erro) {
          toast(r.erro, 'erro');
          if (r.tem_conta) mudar('entrar');
          if (r.sem_conta) mudar('nova');
          carregando(btn, false); return;
        }
        salvarConta({ token: r.token, nome: r.nome, whatsapp: r.whatsapp });
        toast(`Olá, ${pn(r.nome)}! 💖`, 'ok');
        depois();
      } catch (e) { toast(e.message, 'erro'); carregando(btn, false); }
    };
  }

  // =================================================================
  //  PRONTO!
  // =================================================================
  function telaPronto() {
    const f = E.feito;
    const ini = new Date(f.inicio), fim = new Date(ini.getTime() + f.duracao * 60000);
    const txtWa = `Oi! Acabei de ${f.remarcado ? 'remarcar' : 'agendar'} pelo link: *${f.servico}* — ${dataLonga(f.inicio)}, às ${hora(f.inicio)}. 💖`;
    const sinal = Number(f.sinal || 0);
    $('#miolo').innerHTML = `
      ${sinal ? `<div class="card-db pronto text-center" id="caixaSinal">
        <div class="check-ok sinal"><i class="bi bi-qr-code"></i></div>
        <h2 class="h4 mt-3 mb-1">Falta só o sinal!</h2>
        <p class="muted mb-2">Pague <b>${moeda(sinal)}</b> pelo Pix${f.sinal_ate ? ` até <b>${hora(f.sinal_ate)}</b>${new Date(f.sinal_ate).toDateString() !== new Date().toDateString() ? ' de ' + new Date(f.sinal_ate).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: fuso() }) : ''} para garantir seu horário.<br><span class="small">Depois disso, o horário volta a ficar livre.</span>` : ' para garantir seu horário.'}</p>
        ${pixSinalHtml({ id: f.id, sinal, servico: f.servico, inicio: f.inicio })}
      </div>` : ''}
      <div class="card-db pronto text-center">
        ${sinal ? '' : '<div class="check-ok"><i class="bi bi-check-lg"></i></div>'}
        <h2 class="h4 ${sinal ? '' : 'mt-3'} mb-1">${f.remarcado ? 'Remarcado!' : sinal ? 'Seu horário' : 'Agendado!'} ✨</h2>
        <p class="muted">Te esperamos, ${esc(pn(conta && conta.nome))}!</p>
        <div class="resumo text-start">
          <div class="linha-r"><i class="bi bi-magic"></i><div><b>${esc(f.servico)}</b></div></div>
          <div class="linha-r"><i class="bi bi-calendar-heart"></i><div><b class="cap">${dataLonga(f.inicio)}</b><div class="muted small">${hora(f.inicio)} às ${hora(fim)}</div></div></div>
          ${S.endereco ? `<div class="linha-r"><i class="bi bi-geo-alt"></i><div>${esc(S.endereco)}</div></div>` : ''}
        </div>
        <div class="d-grid gap-2 mt-3">
          <div class="d-flex gap-2">
            <a class="btn btn-soft flex-fill" target="_blank" rel="noopener" href="${linkGoogle(f, ini, fim)}"><i class="bi bi-google me-1"></i>Google Agenda</a>
            <button class="btn btn-soft flex-fill" id="btnIcs"><i class="bi bi-calendar-plus me-1"></i>iPhone / outros</button>
          </div>
          ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txtWa)}"><i class="bi bi-whatsapp me-1"></i>Avisar o studio no WhatsApp</a>` : ''}
          <a class="btn btn-ghost" href="#conta"><i class="bi bi-person me-1"></i>Ver meus horários</a>
        </div>
      </div>`;
    $('#btnIcs').onclick = () => baixarIcs(f, ini, fim);
    if (sinal) ligarPix($('#caixaSinal'), { id: f.id, sinal, servico: f.servico, inicio: f.inicio });
  }

  const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function linkGoogle(f, ini, fim) {
    const p = new URLSearchParams({ action: 'TEMPLATE', text: `${f.servico} — ${S.nome}`, dates: `${utc(ini)}/${utc(fim)}`,
      details: `Agendado pelo link ${location.origin}/${slug}`, location: [S.endereco, S.cidade].filter(Boolean).join(', ') });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }
  function baixarIcs(f, ini, fim) {
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DuoTech Beauty//PT-BR', 'BEGIN:VEVENT',
      `UID:${f.id}@duotechbeauty`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(ini)}`, `DTEND:${utc(fim)}`,
      `SUMMARY:${f.servico} — ${S.nome}`, `LOCATION:${[S.endereco, S.cidade].filter(Boolean).join(', ').replace(/,/g, '\\,')}`,
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Seu horário é daqui a 2 horas', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'meu-horario.ics'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // pontos, próximo prêmio e vales da cliente
  function clubeHtml(r) {
    const vales = r.vales || [];
    if (!r.pontos_ativo && !vales.length) return '';
    const rec = r.recompensas || [];
    const prox = rec.find(x => x.pontos > r.pontos);
    const pode = rec.filter(x => x.pontos <= r.pontos);
    return `<div class="card-db clube">
      ${r.pontos_ativo ? `<div class="d-flex align-items-center gap-3">
        <div class="clube-pts"><i class="bi bi-star-fill"></i><b>${r.pontos}</b><small>pontos</small></div>
        <div class="flex-grow-1 small">
          ${pode.length ? `<b style="color:var(--plum)">Você já pode trocar por:</b> ${pode.map(x => esc(x.nome)).join(', ')} 🎉<br><span class="muted">Peça no seu próximo atendimento.</span>`
            : prox ? `Faltam <b>${prox.pontos - r.pontos} pontos</b> para <b>${esc(prox.nome)}</b>
              <div class="barra-h"><span style="width:${Math.min(100, r.pontos / prox.pontos * 100)}%"></span></div>` : 'Cada atendimento vale pontos no clube 💖'}
        </div></div>
        ${rec.length ? `<details class="mt-2"><summary class="small" style="color:var(--rose)">Ver prêmios do clube</summary>
          <div class="small mt-2">${rec.map(x => `<div class="d-flex justify-content-between py-1"><span>${esc(x.nome)}</span><b>${x.pontos} pts</b></div>`).join('')}</div></details>` : ''}` : ''}
      ${vales.map(v => `<div class="vale-card mt-2"><i class="bi bi-gift fs-3" style="color:var(--gold)"></i><div class="flex-grow-1">
        <b style="color:var(--plum)">${esc(v.titulo)}</b><div class="small muted">Código <span class="cod">${esc(v.codigo)}</span>${v.validade ? ` · até ${new Date(v.validade + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''}</div></div></div>`).join('')}
    </div>`;
  }

  // situação do sinal de um horário (Minha conta)
  function sinalConta(a) {
    const v = Number(a.sinal || 0);
    if (!v || !['agendado', 'confirmado'].includes(a.status)) return '';
    if (a.sinal_pago) return `<div class="sinal-linha ok"><i class="bi bi-shield-check"></i>Sinal de ${moeda(v)} pago</div>`;
    if (a.sinal_informado) return `<div class="sinal-linha"><i class="bi bi-hourglass-split"></i>Sinal de ${moeda(v)} informado · o studio está conferindo</div>`;
    return `<div class="sinal-bloco"><div class="sinal-linha pend"><i class="bi bi-exclamation-circle"></i>Sinal de ${moeda(v)} pendente${a.sinal_ate ? ` · pague até ${hora(a.sinal_ate)}` : ''}</div>
      <button class="btn btn-rose btn-sm w-100 mt-2" data-pagar-sinal="${a.id}"><i class="bi bi-qr-code me-1"></i>Pagar sinal pelo Pix</button></div>`;
  }

  // =================================================================
  //  MINHA CONTA
  // =================================================================
  async function telaConta() {
    if (!conta) {
      $('#miolo').innerHTML = `${formularioConta('Entre para ver e mudar seus horários')}
        <div class="text-center mt-3"><a href="#" class="small" id="voltarAg"><i class="bi bi-arrow-left me-1"></i>Voltar para agendar</a></div>`;
      $('#abasConta [data-a=entrar]').click();
      ligarFormularioConta(() => telaConta());
      $('#abasConta [data-a=entrar]').click();
      $('#voltarAg').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
      return;
    }
    $('#miolo').innerHTML = '<div class="esqueleto mb-3" style="height:140px"></div><div class="esqueleto" style="height:140px"></div>';
    let r;
    try { r = await rpc('cliente_eu', { p_slug: slug, p_token: conta.token }); }
    catch (e) { $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(e.message)}</div>`; return; }
    if (r.erro) { toast(r.erro, 'erro'); return telaConta(); }

    const NOME = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Não compareceu' };
    const limite = r.limite_min >= 120 ? `${Math.round(r.limite_min / 60)} horas` : r.limite_min >= 60 ? '1 hora' : `${r.limite_min} minutos`;
    $('#miolo').innerHTML = `
      <div class="d-flex align-items-center gap-2 topo-conta">
        <h2 class="titulo-etapa m-0 flex-grow-1">Olá, ${esc(pn(r.nome))}! 💖</h2>
        <a class="btn btn-rose btn-sm" href="#" id="novoAg"><i class="bi bi-plus-lg me-1"></i>Agendar</a>
      </div>
      ${clubeHtml(r)}
      <div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-calendar-heart me-1" style="color:var(--rose)"></i> Próximos horários</h3></div>
        <div class="lista">${(r.proximos || []).map(a => `
          <div class="ag-cli">
            <div class="d-flex gap-3 align-items-center">
              <div class="data-box"><span>${new Date(a.inicio).toLocaleDateString('pt-BR', { day: '2-digit', timeZone: fuso() })}</span>${new Date(a.inicio).toLocaleDateString('pt-BR', { month: 'short', timeZone: fuso() }).replace('.', '')}</div>
              <div class="flex-grow-1 min-w-0"><div class="fw-600">${esc(a.servico)}</div>
                <div class="muted small cap">${new Date(a.inicio).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: fuso() })}, ${hora(a.inicio)}</div></div>
              <span class="selo ${a.status}">${NOME[a.status]}</span>
            </div>
            ${sinalConta(a)}
            ${a.pode_mexer ? `<div class="d-flex gap-2 mt-2">
                <button class="btn btn-soft btn-sm flex-fill" data-rem="${a.id}"><i class="bi bi-arrow-repeat me-1"></i>Remarcar</button>
                <button class="btn btn-ghost btn-sm flex-fill" data-can="${a.id}">Cancelar</button></div>`
              : `<div class="muted small mt-2"><i class="bi bi-info-circle me-1"></i>Para mudar com menos de ${limite} de antecedência, fale com o studio${S.whatsapp ? ` pelo <a target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Preciso mudar meu horário de ${a.servico} (${hora(a.inicio)}).`)}">WhatsApp</a>` : ''}.</div>`}
          </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-calendar-plus"></i>Nenhum horário marcado.</div>'}</div>
      </div>
      ${(r.historico || []).length ? `<div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Histórico</h3></div>
        <div class="lista">${r.historico.map(a => `<div class="item"><div class="corpo"><div class="t">${esc(a.servico)}</div>
          <div class="s">${new Date(a.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</div></div><span class="selo ${a.status}">${NOME[a.status]}</span></div>`).join('')}</div></div>` : ''}
      <div class="card-db">
        <details><summary class="fw-600" style="color:var(--plum)"><i class="bi bi-key me-1"></i>Trocar minha senha</summary>
          <form id="fSenhaCli" class="mt-3">
            <input class="form-control mb-2" type="password" id="sAtual" placeholder="Senha atual" required autocomplete="current-password">
            <input class="form-control mb-2" type="password" id="sNova" placeholder="Senha nova (mín. 4)" minlength="4" required autocomplete="new-password">
            <button class="btn btn-rose w-100" id="btnSenhaCli">Salvar senha</button>
          </form></details>
      </div>
      <button class="btn btn-ghost w-100" id="sairConta"><i class="bi bi-box-arrow-left me-1"></i>Sair da conta</button>`;

    $('#novoAg').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    $$('[data-pagar-sinal]').forEach(b => b.onclick = () => {
      const a = r.proximos.find(x => x.id === b.dataset.pagarSinal);
      const box = b.parentElement;
      b.remove();
      box.insertAdjacentHTML('beforeend', pixSinalHtml(a));
      ligarPix(box, a);
    });
    $$('[data-can]').forEach(b => b.onclick = async () => {
      const ag = r.proximos.find(x => x.id === b.dataset.can);
      if (!confirm(ag && ag.sinal_pago ? 'Cancelar este horário?\n\nSobre o sinal já pago, combine com o studio pelo WhatsApp.' : 'Cancelar este horário?')) return;
      carregando(b, true, '...');
      const x = await rpc('cliente_cancelar', { p_slug: slug, p_token: conta.token, p_agendamento: b.dataset.can }).catch(e => ({ erro: e.message }));
      if (x.erro) { toast(x.erro, 'erro'); carregando(b, false); return; }
      funcao('notificar', { agendamento_id: b.dataset.can }).catch(() => {});
      toast('Horário cancelado.', 'ok'); telaConta();
    });
    $$('[data-rem]').forEach(b => b.onclick = () => {
      const a = r.proximos.find(x => x.id === b.dataset.rem);
      const s = S.servicos.find(x => x.id === a.servico_id);
      if (!s) return toast('Para remarcar este serviço, fale com o studio pelo WhatsApp.', 'info');
      E.servico = s; E.remarcar = a; E.dia = null; E.horario = null; E.diasCarregados = [];
      telaHorario();
    });
    $('#fSenhaCli').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnSenhaCli'); carregando(btn, true, 'Salvando...');
      const x = await rpc('cliente_trocar_senha', { p_slug: slug, p_token: conta.token, p_atual: $('#sAtual').value, p_nova: $('#sNova').value }).catch(e => ({ erro: e.message }));
      carregando(btn, false);
      if (x.erro) return toast(x.erro, 'erro');
      toast('Senha trocada!', 'ok'); ev.target.reset();
    };
    $('#sairConta').onclick = async () => { await Promise.resolve(sb.rpc('cliente_sair', { p_token: conta.token })).catch(() => {}); salvarConta(null); location.hash = ''; };
  }
})();
