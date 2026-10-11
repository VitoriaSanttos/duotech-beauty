// =====================================================================
//  Link de agendamento da cliente final  — seusite.com/nome-do-studio
//  Etapas: serviço → dia e horário → confirmar (entrar/criar conta) → pronto (+ sinal pelo Pix)
//  Minha conta: próximos horários (remarcar/cancelar), histórico, senha, clube, avaliar
//  Vitrine: galeria, avaliações, vale-presente, clube de assinatura, horário relâmpago
// =====================================================================
(async function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, carregando, linkWa, foneBonito, CATEGORIAS, duracaoTxt, funcao } = D;

  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  const CHAVE = 'duo_cli_' + slug;
  let S = null;                      // dados do studio
  let conta = lerConta();            // { token, nome, whatsapp }
  const E = { servico: null, dia: null, horario: null, remarcar: null, cat: 'todas', diasCarregados: [], feito: null, pagarSinal: null, relampago: null, cupom: null };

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
  aplicarTema();
  document.title = `${S.nome} · Agende seu horário`;
  desenharCapa();
  atualizarChip();
  window.addEventListener('hashchange', rotear);
  rotear();

  // ---------- tema do link (1.14): clássico · luxo · rosa  (?tema=x mostra a prévia) ----------
  function aplicarTema() {
    const FONTES = { luxo: 'Cormorant+Garamond:wght@500;600;700', rosa: 'DM+Serif+Display:ital@0;1' };
    const pedido = new URLSearchParams(location.search).get('tema');
    const tema = (FONTES[pedido] || pedido === 'classico') ? pedido : S.tema;
    if (!FONTES[tema]) return;
    document.body.classList.add('tema-' + tema);
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${FONTES[tema]}&display=swap`;
    document.head.appendChild(l);
    if (tema === 'luxo') document.querySelector('meta[name=theme-color]').content = '#141112';
  }

  // barra fixa "Agendar agora" (só na tela de serviços)
  function montarBarra() {
    if ($('#barraAgendar')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="barra-agendar" id="barraAgendar"><div class="dentro">
      <button class="btn btn-rose" id="barraIr"><i class="bi bi-calendar-check me-1"></i>Agendar agora</button>
      ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" aria-label="Chamar no WhatsApp" href="${linkWa(S.whatsapp, 'Oi! Vim pelo seu link de agendamento 💖')}"><i class="bi bi-whatsapp"></i></a>` : ''}
    </div></div>`);
    $('#barraIr').onclick = () => { const l = $('.lista-serv'); if (l) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); else location.hash = ''; };
  }

  // próximo horário livre de cada serviço ("Livre hoje às 15h")
  function livreTxt(iso) {
    if (!iso) return '';
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: fuso() }).format(new Date(iso));
    const dif = Math.round((new Date(dia + 'T12:00:00') - new Date(S.hoje + 'T12:00:00')) / 864e5);
    const quando = dif === 0 ? 'hoje' : dif === 1 ? 'amanhã' : diaSemana(dia);
    const [h, m] = hora(iso).split(':');
    return `● Livre ${quando} às ${+h}h${m === '00' ? '' : m}`;
  }
  async function carregarProximos() {
    if (S.proximos) return;
    S.proximos = {};
    try { S.proximos = (await rpc('link_proximos', { p_slug: slug })) || {}; } catch (e) { return; }
    $$('[data-livre]').forEach(el => { el.textContent = livreTxt(S.proximos[el.dataset.livre]); });
  }

  function blocoSobre() {
    const so = S.sobre || {};
    const selos = (so.selos || []).filter(Boolean);
    if (!so.texto && !selos.length) return '';
    const foto = S.foto_url ? `<div class="sobre-foto" style="background-image:${D.cssUrl(S.foto_url)}"></div>` : '<div class="sobre-foto"><i class="bi bi-person-heart"></i></div>';
    return `<div class="sobre-card">${foto}<div>
      <div class="t">Oi! Eu sou ${esc(pn(S.profissional) || S.nome)}</div>
      ${so.texto ? `<div class="d">${esc(so.texto)}</div>` : ''}
      ${selos.length ? `<div class="sobre-selos">${selos.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div></div>`;
  }

  // =================================================================
  function desenharCapa() {
    $('#nomeStudio').textContent = S.nome;
    $('#subStudio').innerHTML = [S.profissional ? esc(S.profissional) : '', S.cidade ? `<i class="bi bi-geo-alt"></i> ${esc(S.cidade)}` : '']
      .filter(Boolean).join(' · ') + (S.avaliacao && S.avaliacao.qtd > 0 ? `<a href="#avaliacoes" class="nota-capa"><i class="bi bi-star-fill"></i> ${String(S.avaliacao.media).replace('.', ',')} <span>(${S.avaliacao.qtd} ${S.avaliacao.qtd === 1 ? 'avaliação' : 'avaliações'})</span></a>` : '');
    const lg = $('#logoStudio');
    // logo + foto no cantinho · só logo · só foto (redonda) · inicial do nome
    if (S.logo_url) {
      lg.style.backgroundImage = D.cssUrl(S.logo_url); lg.classList.add('contem');
      if (S.foto_url) { const sp = document.createElement('span'); sp.className = 'foto-canto'; sp.style.backgroundImage = D.cssUrl(S.foto_url); lg.replaceChildren(sp); }
    } else if (S.foto_url) {
      lg.style.backgroundImage = D.cssUrl(S.foto_url); lg.classList.add('redondo');
    } else lg.textContent = (S.nome || '?').trim()[0].toUpperCase();
    const fav = document.querySelector('link[rel=icon]'); if (fav && (S.logo_url || S.foto_url)) fav.href = D.urlSegura(S.logo_url || S.foto_url) || fav.href;
    const b = [];
    if (S.whatsapp) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Vim pelo seu link de agendamento 💖')}"><i class="bi bi-whatsapp"></i> WhatsApp</a>`);
    if (S.instagram) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://instagram.com/${encodeURIComponent(S.instagram)}"><i class="bi bi-instagram"></i> Instagram</a>`);
    if (S.endereco) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(S.endereco + (S.cidade ? ', ' + S.cidade : ''))}"><i class="bi bi-geo-alt"></i> Como chegar</a>`);
    if (S.presente) b.push(`<a class="btn-capa" href="#presente"><i class="bi bi-gift"></i> Vale-presente</a>`);
    if ((S.clube || []).length) b.push(`<a class="btn-capa" href="#clube"><i class="bi bi-gem"></i> Clube</a>`);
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
    document.body.classList.remove('com-barra');
    window.scrollTo({ top: r ? Math.max(0, $('#miolo').offsetTop - 12) : 0, behavior: 'smooth' });
    if (r.startsWith('vale/')) return telaValeVer(decodeURIComponent(r.slice(5)));
    if (r.startsWith('av/')) { const [, id, tk] = r.split('/'); return telaAvaliarLink(id, tk); }
    if (!S.aberto) return telaFechada();
    if (r.startsWith('s=')) {                                   // link direto de um serviço (galeria, IA, Instagram)
      const sv = (S.servicos || []).find(x => x.id === r.slice(2));
      if (sv) { E.servico = sv; E.dia = null; E.horario = null; E.diasCarregados = []; E.pagarSinal = null; E.relampago = null; history.replaceState(null, '', '#horario'); return telaHorario(); }
    }
    if (r === 'conta' || r === 'avaliar') return telaConta(r === 'avaliar');
    if (r === 'galeria') return telaGaleria();
    if (r === 'avaliacoes') return telaAvaliacoes();
    if (r === 'presente') return telaPresente();
    if (r === 'clube') return telaClube();
    if (r === 'pronto' && E.feito) return telaPronto();
    if (r === 'confirmar' && E.servico && E.horario) return telaConfirmar();
    if (r === 'horario' && E.servico) return telaHorario();
    E.remarcar = null; E.relampago = null;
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
    montarBarra(); document.body.classList.add('com-barra');
    $('#miolo').innerHTML = `
      ${blocoSobre()}
      ${blocoPromo()}
      ${blocoRelampago()}
      ${etapas(1)}
      <h2 class="titulo-etapa">Qual serviço você quer?</h2>
      ${cats.length > 1 ? `<div class="filtros mb-3" id="cats"><button data-c="todas" class="${E.cat === 'todas' ? 'ativo' : ''}">Todos</button>
        ${cats.map(c => `<button data-c="${c}" class="${E.cat === c ? 'ativo' : ''}"><i class="bi ${CATEGORIAS[c]?.icone || 'bi-heart'} me-1"></i>${CATEGORIAS[c]?.nome || c}</button>`).join('')}</div>` : ''}
      <div class="lista-serv">${filtrada.map(s => {
        const cat = CATEGORIAS[s.categoria] || CATEGORIAS.outros;
        const capa = s.foto_url ? `background-image:${D.cssUrl(s.foto_url)}` : 'background:linear-gradient(135deg, var(--rose), color-mix(in srgb, var(--rose) 45%, white))';   // cor do studio
        return `<button class="serv-card" data-s="${s.id}">
          <div class="capa" style="${capa}">${s.foto_url ? '' : `<i class="bi ${cat.icone}"></i>`}</div>
          <div class="info">${s.id === S.mais_pedido ? '<div class="selo-top">Mais pedido</div>' : ''}<div class="t">${esc(s.nome)}</div>
            ${s.descricao ? `<div class="d">${esc(s.descricao)}</div>` : ''}
            <div class="m"><span><i class="bi bi-clock"></i> ${duracaoTxt(s.duracao_min)}</span><b>${moeda(s.preco)}</b></div>
            <div class="livre-chip" data-livre="${s.id}">${livreTxt((S.proximos || {})[s.id])}</div>
            ${sinalDe(s) ? `<div class="chip-sinal"><i class="bi bi-shield-check"></i>Sinal ${moeda(sinalDe(s))}${modoSinal() === 'opcional' ? ' (opcional)' : ''}</div>` : ''}</div>
          <i class="bi bi-chevron-right seta"></i></button>`;
      }).join('')}</div>`;
    $('#miolo').insertAdjacentHTML('beforeend', blocoVitrine());
    ligarRelampago(); ligarGaleria($('#miolo')); carregarProximos();
    const c = $('#cats'); if (c) c.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.cat = b.dataset.c; telaServicos(); } };
    $$('[data-s]').forEach(b => b.onclick = () => {
      E.servico = S.servicos.find(s => s.id === b.dataset.s); E.dia = null; E.horario = null; E.diasCarregados = []; E.pagarSinal = null; E.relampago = null;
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
      <div id="horas"></div>
      <div id="espera"></div>`;
    const t = $('#trocarServ'); if (t) t.onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    if (!E.diasCarregados.length) await carregarDias(S.hoje);
    desenharDias();
    if (!E.dia) { const livre = E.diasCarregados.find(d => d.livres > 0); E.dia = livre ? livre.dia : null; }
    desenharDias();
    desenharEspera();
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

  // ---------- lista de espera (dia lotado / nenhum horário bom) ----------
  const PERIODOS = [['qualquer', 'Qualquer hora'], ['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']];
  function desenharEspera(aberta) {
    const box = $('#espera'); if (!box) return;
    if (!S.espera || E.remarcar) { box.innerHTML = ''; return; }
    if (!aberta) {
      box.innerHTML = `<div class="espera-chamada"><i class="bi bi-hourglass-split"></i><div class="flex-grow-1"><b>Não achou um horário bom?</b>
        <div class="muted small">Entre na lista de espera: se alguém desmarcar, o studio te chama.</div></div>
        <button class="btn btn-soft btn-sm" id="abrirEspera">Quero entrar</button></div>`;
      $('#abrirEspera').onclick = () => desenharEspera(true);
      return;
    }
    const fim = somaDias(S.hoje, 90);
    box.innerHTML = `<div class="card-db" id="caixaEspera">
      <h3 class="h6 mb-3" style="color:var(--plum)"><i class="bi bi-hourglass-split me-1"></i>Lista de espera · ${esc(E.servico.nome)}</h3>
      <label class="form-label">Qual dia você quer?</label>
      <input class="form-control mb-3" type="date" id="espDia" min="${S.hoje}" max="${fim}" value="${E.dia || S.hoje}">
      <label class="form-label">Melhor período</label>
      <div class="filtros flex-wrap mb-3" id="espPer">${PERIODOS.map(([k, n], i) => `<button type="button" data-p="${k}" class="${i ? '' : 'ativo'}">${n}</button>`).join('')}</div>
      <div id="espConta"></div>
    </div>`;
    let per = 'qualquer';
    $('#espPer').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; per = b.dataset.p; $$('#espPer button').forEach(x => x.classList.toggle('ativo', x === b)); };
    const entrar = async () => {
      const btn = $('#btnEspera'); if (btn) carregando(btn, true, 'Entrando...');
      try {
        const r = await rpc('link_espera_entrar', { p_slug: slug, p_token: conta && conta.token, p_servico: E.servico.id, p_data: $('#espDia').value, p_periodo: per });
        if (r.erro) { toast(r.erro, 'erro'); if (r.sair) desenharContaEspera(); else if (btn) carregando(btn, false); return; }
        const dia = new Date($('#espDia').value + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        $('#caixaEspera').innerHTML = `<div class="text-center py-2"><div style="font-size:2rem">💖</div>
          <b style="color:var(--plum)">Você está na lista de espera!</b>
          <p class="muted small mb-0 mt-1">${esc(dia)} · ${r.posicao}º da fila. Se abrir um horário, o studio te chama no WhatsApp.</p></div>`;
      } catch (e) { toast(e.message, 'erro'); if (btn) carregando(btn, false); }
    };
    const desenharContaEspera = () => {
      const c = $('#espConta');
      if (conta) {
        c.innerHTML = `<button class="btn btn-rose w-100 py-3" id="btnEspera"><i class="bi bi-hourglass-split me-1"></i>Entrar na lista de espera</button>`;
        $('#btnEspera').onclick = entrar;
      } else {
        c.innerHTML = formularioConta('Entre ou crie sua conta para o studio saber quem chamar');
        ligarFormularioConta(() => { desenharContaEspera(); entrar(); });
      }
    };
    desenharContaEspera();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =================================================================
  //  3. CONFIRMAR (e entrar/criar conta, se precisar)
  // =================================================================
  function telaConfirmar() {
    const s = E.servico;
    if (E.cupom && (E.cupom.servico !== s.id || E.relampago || E.remarcar)) E.cupom = null;
    const fim = new Date(new Date(E.horario).getTime() + s.duracao_min * 60000);
    $('#miolo').innerHTML = `
      ${E.remarcar ? '' : etapas(3)}
      <h2 class="titulo-etapa">${E.remarcar ? 'Confirmar remarcação' : 'Confira e confirme'}</h2>
      <div class="card-db resumo">
        <div class="linha-r"><i class="bi bi-magic"></i><div><b>${esc(s.nome)}</b><div class="muted small">${E.relampago && Number(E.relampago.desconto_pct) > 0
          ? `<s>${moeda(s.preco)}</s> <b style="color:var(--rose)">${moeda(E.relampago.preco_final)}</b> <span class="chip-relampago"><i class="bi bi-lightning-charge-fill"></i>-${E.relampago.desconto_pct}%</span>`
          : E.relampago ? `${moeda(s.preco)} <span class="chip-relampago"><i class="bi bi-lightning-charge-fill"></i>vagou</span>`
          : E.cupom ? `<s>${moeda(s.preco)}</s> <b style="color:var(--rose)">${moeda(E.cupom.preco_final)}</b> <span class="chip-relampago"><i class="bi bi-ticket-perforated"></i>${esc(E.cupom.codigo)}</span>` : moeda(s.preco)}</div></div></div>
        <div class="linha-r"><i class="bi bi-calendar-heart"></i><div><b class="cap">${dataLonga(E.horario)}</b><div class="muted small">${hora(E.horario)} às ${hora(fim)}</div></div></div>
        ${S.endereco ? `<div class="linha-r"><i class="bi bi-geo-alt"></i><div>${esc(S.endereco)}${S.cidade ? `<div class="muted small">${esc(S.cidade)}</div>` : ''}</div></div>` : ''}
        ${E.relampago ? '<a href="#" class="small" id="sairRelampago">Escolher outro horário</a>' : '<a href="#horario" class="small">Trocar horário</a>'}
      </div>
      ${E.remarcar || E.relampago || !S.cupons ? '' : `<div class="card-db cupom-box">
        ${E.cupom ? `<div class="d-flex align-items-center gap-2"><i class="bi bi-ticket-perforated fs-4" style="color:var(--rose)"></i>
            <div class="flex-grow-1"><b style="color:var(--plum)">Cupom ${esc(E.cupom.codigo)} aplicado!</b><div class="muted small">${esc(E.cupom.texto)} · você economiza ${moeda(E.cupom.desconto)}</div></div>
            <a href="#" class="small" id="tirarCupom">Tirar</a></div>`
        : `<label class="form-label small mb-1"><i class="bi bi-ticket-perforated me-1"></i>Tem cupom de desconto?</label>
          <div class="input-group"><input class="form-control text-uppercase" id="cupomCod" maxlength="20" placeholder="Digite o código" autocomplete="off">
            <button class="btn btn-soft" type="button" id="cupomOk">Aplicar</button></div>`}
      </div>`}
      ${E.remarcar ? '' : blocoSinal(s)}
      <div id="blocoConta"></div>`;
    ligarBlocoSinal(s);
    ligarCupom(s);
    const sr = $('#sairRelampago'); if (sr) sr.onclick = (ev) => { ev.preventDefault(); E.relampago = null; E.horario = null; location.hash = '#horario'; };
    desenharBlocoConta();
  }

  function ligarCupom(s) {
    const t = $('#tirarCupom'); if (t) t.onclick = (ev) => { ev.preventDefault(); E.cupom = null; telaConfirmar(); };
    const ok = $('#cupomOk'); if (!ok) return;
    const aplicar = async () => {
      const cod = $('#cupomCod').value.trim().toUpperCase(); if (!cod) return;
      carregando(ok, true, '...');
      try {
        const r = await rpc('link_cupom_ver', { p_slug: slug, p_codigo: cod, p_servico: s.id, p_token: conta && conta.token });
        if (r.erro) { toast(r.erro, 'erro'); carregando(ok, false); return; }
        E.cupom = { ...r, servico: s.id }; toast('Cupom aplicado! 💖', 'ok'); telaConfirmar();
      } catch (e) { toast(e.message, 'erro'); carregando(ok, false); }
    };
    ok.onclick = aplicar;
    $('#cupomCod').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); aplicar(); } };
  }

  // como fica o pagamento (sinal obrigatório / opcional)
  function blocoSinal(s) {
    const precoFinal = E.relampago ? Number(E.relampago.preco_final) : E.cupom ? Number(E.cupom.preco_final) : Number(s.preco);
    const v = Math.min(sinalDe(s), precoFinal);
    if (!v) return '';
    const resto = Math.max(0, precoFinal - v);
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
        <button type="button" data-p="0"><i class="bi bi-cash-coin"></i><span><b>Pagar tudo no dia</b><small>${moeda(precoFinal)} no atendimento</small></span></button>
      </div>${regras}</div>`;
  }
  function ligarBlocoSinal() {
    const op = $('#opPag'); if (!op) return;
    const marcar = () => $$('button', op).forEach(b => b.classList.toggle('ativo', (b.dataset.p === '1') === !!E.pagarSinal));
    marcar();
    op.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.pagarSinal = b.dataset.p === '1'; marcar(); } };
  }

  // tolerância de atraso do studio (1.36)
  const tolHtml = (cls = 'mb-3') => Number(S.tolerancia_atraso) > 0
    ? `<div class="tol-aviso ${cls}"><i class="bi bi-alarm"></i><div>Tolerância de <b>${Number(S.tolerancia_atraso)} min</b> de atraso. Depois disso, o horário é cancelado e precisa ser reagendado.</div></div>` : '';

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
          ${tolHtml()}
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
            p_pagar_sinal: modoSinal() === 'opcional' ? !!E.pagarSinal : null, p_relampago: E.relampago ? E.relampago.id : null });
      if (r.erro) {
        toast(r.erro, 'erro');
        if (r.ocupado) { E.horario = null; E.diasCarregados = []; if (E.relampago) { E.relampago = null; S.relampago = []; location.hash = ''; } else location.hash = '#horario'; }
        else if (r.sair) desenharBlocoConta();
        carregando(btn, false); return;
      }
      // cupom: aplica no horário que acabou de ser criado (o banco confere tudo de novo)
      if (!E.remarcar && E.cupom) {
        const k = await rpc('link_cupom_aplicar', { p_slug: slug, p_token: conta && conta.token, p_agendamento: r.id, p_codigo: E.cupom.codigo }).catch(e => ({ erro: e.message }));
        if (k.erro) toast('Horário marcado, mas o cupom não entrou: ' + k.erro, 'erro');
        else { r.sinal = k.sinal; r.preco = k.preco; }
        E.cupom = null;
      }
      funcao('notificar', { agendamento_id: r.id }).catch(() => {});   // avisa o celular da profissional
      E.feito = { ...r, sinal: E.remarcar ? 0 : Number(r.sinal || 0), remarcado: !!E.remarcar, duracao: E.servico.duracao_min, preco: E.servico.preco };
      if (E.relampago) { S.relampago = (S.relampago || []).filter(x => x.id !== E.relampago.id); E.relampago = null; }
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
            <input class="form-control" id="cSenha" type="password" minlength="6" maxlength="72" required autocomplete="new-password" placeholder="mínimo 6 caracteres"></div>
          <div class="alert alert-warning small d-none" id="avisoSenha"></div>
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
      $('#cSenha').minLength = a === 'nova' ? 6 : 1;
      $('#cSenha').placeholder = a === 'nova' ? 'mínimo 6 caracteres' : '';
      $('#avisoSenha').classList.add('d-none');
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
          if (r.pedir_senha) {
            mudar('entrar');
            const av = $('#avisoSenha');
            av.innerHTML = `<b>Você já é cliente do studio 💖</b><br>Por segurança, a senha é entregue pelo studio. Peça a sua pelo WhatsApp e depois entre em "Já tenho conta".`
              + (S.whatsapp ? `<a class="btn btn-wa btn-sm w-100 mt-2" target="_blank" rel="noopener" href="${esc(linkWa(S.whatsapp, 'Oi! Quero agendar pelo link e preciso da minha senha 🙏 Meu WhatsApp é ' + $('#cWa').value))}"><i class="bi bi-whatsapp me-1"></i>Pedir minha senha</a>` : '');
            av.classList.remove('d-none');
          }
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
        ${tolHtml('mt-3 text-start')}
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
  const icsTxt = (t) => String(t || '').replace(/[\r\n]+/g, ' ').replace(/([,;\\])/g, '\\$1');
  function baixarIcs(f, ini, fim) {
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DuoTech Beauty//PT-BR', 'BEGIN:VEVENT',
      `UID:${f.id}@duotechbeauty`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(ini)}`, `DTEND:${utc(fim)}`,
      `SUMMARY:${icsTxt(f.servico + ' — ' + S.nome)}`, `LOCATION:${icsTxt([S.endereco, S.cidade].filter(Boolean).join(', '))}`,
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
  async function telaConta(focoAvaliar) {
    if (!conta) {
      $('#miolo').innerHTML = `${formularioConta('Entre para ver e mudar seus horários')}
        <div class="text-center mt-3"><a href="#" class="small" id="voltarAg"><i class="bi bi-arrow-left me-1"></i>Voltar para agendar</a></div>`;
      $('#abasConta [data-a=entrar]').click();
      ligarFormularioConta(() => telaConta(focoAvaliar));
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
      ${avaliarHtml(r)}
      ${clubeAssinaturaHtml(r)}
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
            <input class="form-control mb-2" type="password" id="sNova" placeholder="Senha nova (mín. 6)" minlength="6" maxlength="72" required autocomplete="new-password">
            <button class="btn btn-rose w-100" id="btnSenhaCli">Salvar senha</button>
          </form></details>
      </div>
      <button class="btn btn-ghost w-100" id="sairConta"><i class="bi bi-box-arrow-left me-1"></i>Sair da conta</button>`;

    $('#novoAg').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    ligarAvaliar(r); ligarClubeConta(r);
    if (focoAvaliar && $('#caixaAvaliar')) $('#caixaAvaliar').scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  // =================================================================
  //  PIX genérico (vale-presente, clube)
  // =================================================================
  function pixHtml(valor, txid, descricao, rotulo) {
    if (!S.pix || !window.PIX) return '<div class="muted small">Fale com o studio para pagar.</div>';
    const codigo = window.PIX.payload({ tipo: S.pix.tipo, chave: S.pix.chave, nome: S.pix.nome, cidade: S.pix.cidade,
      valor, txid: String(txid).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 25) || 'DUOTECH', descricao });
    return `<div class="sinal-pix">
      <div class="pix-qr">${window.PIX.qrSvg(codigo)}</div>
      <div class="muted small mb-2">Abra o app do seu banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
      <div class="pix-copia">${esc(codigo)}</div>
      <div class="d-grid gap-2 mt-2">
        <button class="btn btn-soft" data-copiar-pix="${esc(codigo)}"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
        <button class="btn btn-rose py-3" data-paguei><i class="bi bi-check2-circle me-1"></i>${rotulo || 'Já paguei'}</button>
      </div>
      <div class="muted small mt-2">Recebedor: ${esc(S.pix.nome || S.nome)}</div></div>`;
  }
  function ligarPixGen(box, aoPagar) {
    $$('[data-copiar-pix]', box).forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiarPix); toast('Código Pix copiado! Cole no app do banco.', 'ok'); }
      catch (e) { toast('Segure o dedo no código acima para copiar.', 'info'); }
    });
    $$('[data-paguei]', box).forEach(b => b.onclick = async () => { carregando(b, true, 'Avisando...'); try { await aoPagar(b); } catch (e) { toast(e.message, 'erro'); carregando(b, false); } });
  }
  function estrelas(n) { return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function quandoCurto(iso) {
    const hoje = S.hoje, dia = new Date(iso).toLocaleDateString('en-CA', { timeZone: fuso() });
    const pre = dia === hoje ? 'Hoje' : dia === somaDias(hoje, 1) ? 'Amanhã' : new Date(dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
    return `${pre} ${hora(iso)}`;
  }

  // =================================================================
  //  HORÁRIO RELÂMPAGO
  // =================================================================
  // promoção em destaque (serviço marcado como promoção, até a data escolhida)
  function blocoPromo() {
    const lista = (S.servicos || []).filter(s => s.promo);
    if (!lista.length) return '';
    return `<div class="card-db promo-box">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="relampago-ic promo-ic"><i class="bi bi-stars"></i></span>
        <div><b style="color:var(--plum)">${esc(lista.length === 1 && lista[0].promo.titulo ? lista[0].promo.titulo : 'Promoções')}</b>
          <div class="muted small">Por tempo limitado. Garanta o seu horário!</div></div></div>
      <div class="promo-lista">${lista.map(s => {
        const capa = s.foto_url ? `background-image:${D.cssUrl(s.foto_url)}` : 'background:linear-gradient(135deg, var(--rose), color-mix(in srgb, var(--rose) 45%, white))';
        const de = Number(s.promo.de) > Number(s.preco) ? Number(s.promo.de) : 0;
        return `<button class="promo-item" data-s="${s.id}">
          <span class="promo-capa" style="${capa}"></span>
          <span class="promo-info">${s.promo.titulo && lista.length > 1 ? `<span class="chip-relampago">${esc(s.promo.titulo)}</span>` : ''}
            <span class="rs">${esc(s.nome)}</span>
            <span class="rp">${de ? `<s>${moeda(de)}</s> ` : ''}<b>${moeda(s.preco)}</b></span>
            <span class="muted small">até ${new Date(s.promo.ate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span></span>
          <span class="btn btn-rose btn-sm">Agendar</span></button>`;
      }).join('')}</div></div>`;
  }
  function blocoRelampago() {
    const lista = S.relampago || [];
    if (!lista.length) return '';
    const comDesc = lista.some(x => Number(x.desconto_pct) > 0);
    return `<div class="card-db relampago-box">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="relampago-ic"><i class="bi bi-lightning-charge-fill"></i></span>
        <div><b style="color:var(--plum)">${comDesc ? 'Horários relâmpago' : 'Vagou horário!'}</b><div class="muted small">${comDesc ? 'Vagas de última hora com desconto. Corre!' : 'Vagas de última hora. Quem pegar primeiro leva!'}</div></div></div>
      <div class="relampago-lista">${lista.map(x => `
        <button class="relampago-item" data-rel="${x.id}">
          <span class="rq">${quandoCurto(x.inicio)}</span>
          <span class="rs">${esc(x.servico)}</span>
          <span class="rp">${Number(x.desconto_pct) > 0 ? `<s>${moeda(x.preco)}</s> ` : ''}<b>${moeda(x.preco_final)}</b></span>
          ${Number(x.desconto_pct) > 0 ? `<span class="chip-relampago">-${x.desconto_pct}%</span>` : '<span class="chip-relampago">vagou</span>'}
        </button>`).join('')}</div></div>`;
  }
  function ligarRelampago() {
    $$('[data-rel]').forEach(b => b.onclick = () => {
      const x = S.relampago.find(r => r.id === b.dataset.rel);
      const sv = (S.servicos || []).find(s => s.id === x.servico_id);
      if (!sv) return;
      E.servico = sv; E.horario = x.inicio; E.relampago = x; E.pagarSinal = null; E.remarcar = null;
      location.hash = '#confirmar';
    });
  }

  // =================================================================
  //  VITRINE: trabalhos e avaliações (embaixo dos serviços)
  // =================================================================
  function gradeGaleria(lista) {
    return `<div class="galeria">${lista.map(g => `<button class="gal-item" data-gal="${g.id}" style="background-image:${D.cssUrl(g.foto)}">
      ${g.antes ? '<span class="gal-tag">antes e depois</span>' : ''}</button>`).join('')}</div>`;
  }
  function cartaoDepo(d) {
    return `<div class="depo"><div class="depo-est">${estrelas(d.nota)}</div>
      <div class="depo-txt">“${esc(d.comentario)}”</div>
      <div class="depo-nome">${esc(d.nome)}${d.servico ? ` · <span>${esc(d.servico)}</span>` : ''}</div></div>`;
  }
  function blocoVitrine() {
    const gal = S.galeria || [], dep = S.depoimentos || [];
    let h = '';
    if (gal.length) h += `<div class="vitrine-sec"><div class="d-flex align-items-center mb-2"><h2 class="titulo-etapa m-0 flex-grow-1">Nossos trabalhos</h2>
      ${gal.length > 6 ? '<a href="#galeria" class="small">Ver todos</a>' : ''}</div>${gradeGaleria(gal.slice(0, 6))}</div>`;
    if (dep.length) h += `<div class="vitrine-sec"><div class="d-flex align-items-center mb-2"><h2 class="titulo-etapa m-0 flex-grow-1">O que dizem</h2>
      <a href="#avaliacoes" class="small">${S.avaliacao ? `★ ${String(S.avaliacao.media).replace('.', ',')}` : 'Ver todas'}</a></div>
      <div class="depos">${dep.slice(0, 6).map(cartaoDepo).join('')}</div></div>`;
    return h;
  }
  function ligarGaleria(box) {
    $$('[data-gal]', box).forEach(b => b.onclick = () => abrirFoto(S.galeria.find(g => g.id === b.dataset.gal)));
  }
  function abrirFoto(g) {
    const sv = g.servico_id && (S.servicos || []).find(s => s.id === g.servico_id);
    const el = document.createElement('div');
    el.className = 'lightbox';
    el.innerHTML = `<div class="lb-corpo">
      <button class="lb-x" aria-label="Fechar"><i class="bi bi-x-lg"></i></button>
      ${g.antes ? `<div class="lb-duas"><figure><img src="${esc(D.urlSegura(g.antes))}" alt=""><figcaption>Antes</figcaption></figure><figure><img src="${esc(D.urlSegura(g.foto))}" alt=""><figcaption>Depois</figcaption></figure></div>`
               : `<img src="${esc(D.urlSegura(g.foto))}" alt="">`}
      ${g.legenda ? `<div class="lb-leg">${esc(g.legenda)}</div>` : ''}
      ${sv && S.aberto ? `<a class="btn btn-rose w-100 mt-2" href="#s=${sv.id}"><i class="bi bi-calendar-heart me-1"></i>Agendar ${esc(sv.nome)}</a>` : ''}
    </div>`;
    const fechar = () => el.remove();
    el.onclick = (ev) => { if (ev.target === el || ev.target.closest('.lb-x') || ev.target.closest('a')) fechar(); };
    document.body.appendChild(el);
  }
  function telaGaleria() {
    $('#miolo').innerHTML = `<div class="topo-conta d-flex align-items-center"><a href="#" class="me-2" id="voltarG"><i class="bi bi-arrow-left"></i></a>
      <h2 class="titulo-etapa m-0">Nossos trabalhos</h2></div>${gradeGaleria(S.galeria || [])}`;
    $('#voltarG').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    ligarGaleria($('#miolo'));
  }
  function telaAvaliacoes() {
    const dep = S.depoimentos || [];
    $('#miolo').innerHTML = `<div class="topo-conta d-flex align-items-center"><a href="#" class="me-2" id="voltarA"><i class="bi bi-arrow-left"></i></a>
      <h2 class="titulo-etapa m-0 flex-grow-1">Avaliações</h2>${S.avaliacao && S.avaliacao.qtd ? `<b style="color:var(--gold)">★ ${String(S.avaliacao.media).replace('.', ',')}</b><span class="muted small ms-1">(${S.avaliacao.qtd})</span>` : ''}</div>
      ${dep.length ? `<div class="d-grid gap-2">${dep.map(cartaoDepo).join('')}</div>` : '<div class="card-db vazio"><i class="bi bi-star"></i>Ainda não há avaliações com comentário.</div>'}
      ${D.urlSegura(S.google_url) ? `<a class="btn btn-soft w-100 mt-3" target="_blank" rel="noopener" href="${esc(D.urlSegura(S.google_url))}"><i class="bi bi-google me-1"></i>Ver no Google</a>` : ''}`;
    $('#voltarA').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
  }

  // =================================================================
  //  AVALIAR PELO LINK (sem login: a profissional manda no WhatsApp)
  // =================================================================
  async function telaAvaliarLink(id, tk) {
    $('#miolo').innerHTML = '<div class="esqueleto" style="height:220px"></div>';
    const v = await rpc('avaliacao_ver', { p_slug: slug, p_agendamento: id, p_token: tk || '' }).catch(e => ({ erro: e.message }));
    if (!v || v.erro) {
      $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-star"></i>${esc((v && v.erro) || 'Link de avaliação inválido.')}
        <a href="#" class="btn btn-soft mt-3" id="avVoltar">Ver o studio</a></div>`;
      $('#avVoltar').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
      return;
    }
    let nota = v.nota || 0;
    const pintar = () => $$('#avEst [data-n] i').forEach((i, k) => i.className = k < nota ? 'bi bi-star-fill' : 'bi bi-star');
    $('#miolo').innerHTML = `
      <div class="card-db avaliar-box text-center" id="caixaAvaliar">
        <div style="font-size:2rem;color:var(--gold)"><i class="bi bi-stars"></i></div>
        <h2 class="h5 mb-1" style="color:var(--plum)">${v.nome ? `${esc(v.nome)}, como` : 'Como'} foi seu atendimento?</h2>
        <p class="muted small mb-2">${esc(v.servico || '')} · ${new Date(v.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</p>
        <div class="estrelas-in justify-content-center" id="avEst" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} estrelas"><i class="bi bi-star"></i></button>`).join('')}</div>
        <textarea class="form-control mt-3" id="avTxt" rows="3" maxlength="500" placeholder="Conte o que achou (opcional)">${esc(v.comentario || '')}</textarea>
        <button class="btn btn-rose w-100 mt-2" id="avEnviar">${v.nota ? 'Atualizar avaliação' : 'Enviar avaliação'}</button>
      </div>`;
    pintar();
    $$('#avEst [data-n]').forEach(b => b.onclick = () => { nota = +b.dataset.n; pintar(); });
    $('#avEnviar').onclick = async (ev) => {
      if (!nota) return toast('Toque nas estrelas para dar sua nota.', 'erro');
      const b = ev.currentTarget; carregando(b, true, 'Enviando...');
      const x = await rpc('avaliar_por_link', { p_slug: slug, p_agendamento: id, p_token: tk, p_nota: nota, p_comentario: $('#avTxt').value || null }).catch(e => ({ erro: e.message }));
      if (!x || x.erro) { toast((x && x.erro) || 'Não consegui enviar.', 'erro'); carregando(b, false); return; }
      $('#caixaAvaliar').innerHTML = `<div class="py-2"><div style="font-size:1.8rem;color:var(--gold)">${estrelas(nota)}</div>
        <b style="color:var(--plum)">Obrigada pela avaliação! 💖</b>
        ${D.urlSegura(x.google_url) ? `<p class="small muted mt-1 mb-2">Pode deixar essa avaliação no Google também? Ajuda muito o studio.</p>
          <a class="btn btn-soft w-100" target="_blank" rel="noopener" href="${esc(D.urlSegura(x.google_url))}"><i class="bi bi-google me-1"></i>Avaliar no Google</a>` : ''}
        <a href="#" class="btn btn-ghost w-100 mt-2" id="avAgendar"><i class="bi bi-calendar-heart me-1"></i>Agendar de novo</a></div>`;
      $('#avAgendar').onclick = (e2) => { e2.preventDefault(); location.hash = ''; };
    };
  }

  // =================================================================
  //  AVALIAR (Minha conta)
  // =================================================================
  function avaliarHtml(r) {
    const l = r.avaliar || [];
    if (!l.length) return '';
    return `<div class="card-db avaliar-box" id="caixaAvaliar">
      <div class="card-titulo"><h3><i class="bi bi-star me-1" style="color:var(--gold)"></i> Como foi seu atendimento?</h3></div>
      ${l.map(a => `<div class="avaliar-item" data-av="${a.id}">
        <div class="fw-600" style="color:var(--plum)">${esc(a.servico)} <span class="muted small fw-normal">· ${new Date(a.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</span></div>
        <div class="estrelas-in" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} estrelas"><i class="bi bi-star"></i></button>`).join('')}</div>
        <textarea class="form-control mt-2 d-none" rows="2" maxlength="500" placeholder="Conte o que achou (opcional)"></textarea>
        <button class="btn btn-rose w-100 mt-2 d-none" data-enviar>Enviar avaliação</button>
      </div>`).join('')}</div>`;
  }
  function ligarAvaliar() {
    $$('[data-av]').forEach(box => {
      let nota = 0;
      $$('[data-n]', box).forEach(b => b.onclick = () => {
        nota = +b.dataset.n;
        $$('[data-n] i', box).forEach((i, k) => i.className = k < nota ? 'bi bi-star-fill' : 'bi bi-star');
        $('textarea', box).classList.remove('d-none'); $('[data-enviar]', box).classList.remove('d-none');
      });
      $('[data-enviar]', box).onclick = async (ev) => {
        const b = ev.currentTarget; carregando(b, true, 'Enviando...');
        const x = await rpc('cliente_avaliar', { p_slug: slug, p_token: conta.token, p_agendamento: box.dataset.av, p_nota: nota, p_comentario: $('textarea', box).value || null }).catch(e => ({ erro: e.message }));
        if (x.erro) { toast(x.erro, 'erro'); carregando(b, false); return; }
        box.innerHTML = `<div class="text-center py-2"><div style="font-size:1.6rem;color:var(--gold)">${estrelas(nota)}</div><b style="color:var(--plum)">Obrigada! 💖</b>
          ${D.urlSegura(x.google_url) ? `<p class="small muted mt-1 mb-2">Pode deixar essa avaliação no Google também? Ajuda muito o studio.</p>
            <a class="btn btn-soft w-100" target="_blank" rel="noopener" href="${esc(D.urlSegura(x.google_url))}"><i class="bi bi-google me-1"></i>Avaliar no Google</a>` : ''}</div>`;
      };
    });
  }

  // =================================================================
  //  VALE-PRESENTE
  // =================================================================
  var presenteFeito = null;   // var: a tela pode abrir antes desta linha rodar
  function telaPresente() {
    if (!S.presente) { location.hash = ''; return; }
    if (presenteFeito) return telaPresentePagar();
    const valores = (S.presente.valores || []).map(Number);
    const servs = S.servicos || [];
    let escolha = { tipo: 'valor', valor: valores[1] || valores[0], servico: null };
    $('#miolo').innerHTML = `
      <div class="card-db presente-topo text-center">
        <div class="presente-ic"><i class="bi bi-gift"></i></div>
        <h2 class="h5 mt-2 mb-1" style="color:var(--plum)">Dê um vale-presente</h2>
        <p class="muted small mb-0">Um mimo do ${esc(S.nome)} para quem você ama. Vale por ${Math.round(S.presente.validade_dias / 30)} meses.</p>
      </div>
      <div class="card-db">
        <div class="filtros mb-3" id="presTipo"><button data-t="valor" class="ativo">Valor</button>${servs.length ? '<button data-t="servico">Um serviço</button>' : ''}</div>
        <div id="presValores" class="valores-pres">${valores.map(v => `<button type="button" data-v="${v}">${moeda(v)}</button>`).join('')}</div>
        <select class="form-select d-none" id="presServ">${servs.map(s => `<option value="${s.id}">${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select>
        <hr>
        <div class="mb-3"><label class="form-label">Para quem é?</label><input class="form-control" id="pPara" maxlength="80" placeholder="Nome de quem vai ganhar"></div>
        <div class="mb-3"><label class="form-label">Mensagem (opcional)</label><textarea class="form-control" id="pMsg" rows="2" maxlength="300" placeholder="Ex.: Feliz aniversário, mãe! Você merece 💖"></textarea></div>
        <div class="row g-2 mb-3">
          <div class="col-7"><label class="form-label">Seu nome</label><input class="form-control" id="pDe" maxlength="80" value="${esc(conta ? conta.nome : '')}"></div>
          <div class="col-5"><label class="form-label">Seu WhatsApp</label><input class="form-control" id="pWa" type="tel" inputmode="tel" value="${esc(conta ? foneBonito(conta.whatsapp) : '')}" placeholder="(44) 99999-9999"></div>
        </div>
        <button class="btn btn-rose w-100 py-3" id="pComprar"><i class="bi bi-qr-code me-1"></i>Continuar para o Pix</button>
        <div class="muted small text-center mt-2">Depois do pagamento o studio confirma e você recebe o vale para enviar.</div>
      </div>`;
    const marcar = () => {
      $$('#presTipo button').forEach(b => b.classList.toggle('ativo', b.dataset.t === escolha.tipo));
      $('#presValores').classList.toggle('d-none', escolha.tipo !== 'valor');
      $('#presServ').classList.toggle('d-none', escolha.tipo !== 'servico');
      $$('#presValores button').forEach(b => b.classList.toggle('ativo', +b.dataset.v === escolha.valor));
    };
    marcar();
    $('#presTipo').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { escolha.tipo = b.dataset.t; marcar(); } };
    $('#presValores').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { escolha.valor = +b.dataset.v; marcar(); } };
    $('#pComprar').onclick = async () => {
      const b = $('#pComprar'); carregando(b, true, 'Gerando o Pix...');
      const r = await rpc('link_presente_criar', { p_slug: slug, p_tipo: escolha.tipo, p_valor: escolha.tipo === 'valor' ? escolha.valor : null,
        p_servico: escolha.tipo === 'servico' ? $('#presServ').value : null, p_de_nome: $('#pDe').value, p_de_whatsapp: $('#pWa').value,
        p_para_nome: $('#pPara').value, p_mensagem: $('#pMsg').value || null }).catch(e => ({ erro: e.message }));
      if (r.erro) { toast(r.erro, 'erro'); carregando(b, false); return; }
      presenteFeito = { ...r, para: $('#pPara').value, de: $('#pDe').value };
      telaPresentePagar();
    };
  }
  function telaPresentePagar() {
    const p = presenteFeito;
    $('#miolo').innerHTML = `<div class="card-db pronto text-center" id="caixaPres">
      <div class="check-ok sinal"><i class="bi bi-gift"></i></div>
      <h2 class="h4 mt-3 mb-1">Falta só o Pix!</h2>
      <p class="muted mb-2">Vale-presente de <b>${moeda(p.valor)}</b> para <b>${esc(p.para)}</b></p>
      ${pixHtml(p.valor, 'VP' + p.codigo, 'Vale-presente ' + p.codigo, 'Já paguei o vale')}
    </div>`;
    ligarPixGen($('#caixaPres'), async (b) => {
      await rpc('link_presente_informar', { p_slug: slug, p_codigo: p.codigo });
      const url = `${location.origin}/${slug}#vale/${p.codigo}`;
      const txt = `Oi! Comprei um vale-presente de ${moeda(p.valor)} para ${p.para} (código ${p.codigo}). Segue o comprovante do Pix:`;
      b.outerHTML = `<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b><br>
        <span class="muted">Assim que o studio confirmar, o vale fica valendo. Guarde o link do vale:</span></div></div>
        <div class="pix-copia mt-2">${esc(url)}</div>
        <div class="d-grid gap-2 mt-2">
          ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txt)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante ao studio</a>` : ''}
          <a class="btn btn-soft" href="#vale/${p.codigo}"><i class="bi bi-eye me-1"></i>Ver o vale</a>
        </div>`;
      presenteFeito = null;
    });
  }
  async function telaValeVer(codigo) {
    $('#miolo').innerHTML = '<div class="esqueleto" style="height:320px"></div>';
    const v = await rpc('link_presente_ver', { p_slug: slug, p_codigo: codigo }).catch(e => ({ erro: e.message }));
    if (v.erro) { $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-gift"></i>${esc(v.erro)}</div>`; return; }
    const valendo = v.status === 'pago';
    const titulo = v.tipo === 'servico' ? esc(v.servico) : moeda(v.valor);
    const url = `${location.origin}/${slug}#vale/${v.codigo}`;
    $('#miolo').innerHTML = `
      <div class="vale-presente-card ${valendo ? '' : 'pendente'}">
        <div class="vp-topo"><i class="bi bi-gift"></i> Vale-presente</div>
        <div class="vp-para">Para <b>${esc(v.para)}</b></div>
        <div class="vp-valor">${titulo}</div>
        <div class="vp-studio">no ${esc(S.nome)}</div>
        ${v.mensagem ? `<div class="vp-msg">“${esc(v.mensagem)}”</div>` : ''}
        <div class="vp-de">Com carinho, ${esc(v.de)}</div>
        <div class="vp-rodape"><span>Código <b>${esc(v.codigo)}</b></span>${v.validade ? `<span>Válido até ${new Date(v.validade + 'T12:00:00').toLocaleDateString('pt-BR')}</span>` : ''}</div>
      </div>
      ${v.status === 'usado' ? '<div class="faixa mt-3"><i class="bi bi-check2-all ic"></i><div class="txt">Este vale já foi usado. 💖</div></div>'
        : !valendo ? '<div class="faixa mt-3"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Aguardando a confirmação do pagamento</b> pelo studio.</div></div>'
        : `<div class="d-grid gap-2 mt-3">
            ${navigator.share ? '<button class="btn btn-rose" id="vpEnviar"><i class="bi bi-share me-1"></i>Enviar o vale</button>' : ''}
            <a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`🎁 Você ganhou um vale-presente de ${v.tipo === 'servico' ? v.servico : moeda(v.valor)} no ${S.nome}! Veja: ${url}`)}"><i class="bi bi-whatsapp me-1"></i>Enviar pelo WhatsApp</a>
            ${S.aberto ? '<a class="btn btn-soft" href="#">Agendar e usar o vale</a>' : ''}
            <div class="muted small text-center">Na hora do atendimento, é só falar o código.</div>
          </div>`}`;
    const b = $('#vpEnviar'); if (b) b.onclick = () => navigator.share({ title: 'Vale-presente', text: `🎁 Você ganhou um vale-presente no ${S.nome}!`, url }).catch(() => {});
  }

  // =================================================================
  //  CLUBE DE ASSINATURA
  // =================================================================
  function telaClube() {
    const planos = S.clube || [];
    if (!planos.length) { location.hash = ''; return; }
    $('#miolo').innerHTML = `
      <div class="card-db presente-topo text-center">
        <div class="presente-ic"><i class="bi bi-gem"></i></div>
        <h2 class="h5 mt-2 mb-1" style="color:var(--plum)">Clube ${esc(S.nome)}</h2>
        <p class="muted small mb-0">Assine e tenha seus serviços garantidos todo mês, pagando menos.</p>
      </div>
      ${planos.map(p => `<div class="card-db clube-plano">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <div><b style="color:var(--plum);font-size:1.05rem">${esc(p.nome)}</b>${p.descricao ? `<div class="muted small">${esc(p.descricao)}</div>` : ''}</div>
          <div class="text-end"><div class="clube-preco">${moeda(p.preco)}</div><div class="muted small">por mês</div></div>
        </div>
        <ul class="list-unstyled small my-3">${p.itens.map(i => `<li><i class="bi bi-check2 me-1" style="color:var(--ok)"></i>${i.qtd}x ${esc(i.servico)} por mês</li>`).join('')}</ul>
        <button class="btn btn-rose w-100" data-assinar="${p.id}">Quero assinar</button>
      </div>`).join('')}
      <div id="clubeConta"></div>`;
    $$('[data-assinar]').forEach(b => b.onclick = () => assinarClube(b.dataset.assinar));
  }
  async function assinarClube(planoId) {
    if (!conta) {
      $('#clubeConta').innerHTML = formularioConta('Para assinar, entre ou crie sua conta rapidinho');
      ligarFormularioConta(() => assinarClube(planoId));
      $('#clubeConta').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const r = await rpc('cliente_clube_assinar', { p_slug: slug, p_token: conta.token, p_plano: planoId }).catch(e => ({ erro: e.message }));
    if (r.erro) { toast(r.erro, 'erro'); if (r.sair) assinarClube(planoId); return; }
    $('#miolo').innerHTML = `<div class="card-db pronto text-center" id="caixaClube">
      <div class="check-ok sinal"><i class="bi bi-gem"></i></div>
      <h2 class="h4 mt-3 mb-1">Bem-vinda ao clube!</h2>
      <p class="muted mb-2">Pague a 1ª mensalidade do <b>${esc(r.plano)}</b> (${moeda(r.preco)}) para ativar.</p>
      ${pixHtml(r.preco, 'CL' + r.id, 'Clube ' + r.plano, 'Já paguei a mensalidade')}
    </div>`;
    ligarPixGen($('#caixaClube'), async (b) => {
      await rpc('cliente_clube_informar', { p_slug: slug, p_token: conta.token });
      b.outerHTML = `<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b><br>
        <span class="muted">O studio confirma e seu clube fica ativo. Acompanhe em Minha conta.</span></div></div>
        ${S.whatsapp ? `<a class="btn btn-wa w-100 mt-2" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Assinei o clube ${r.plano} (${moeda(r.preco)}). Segue o comprovante:`)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante</a>` : ''}`;
    });
  }
  function clubeAssinaturaHtml(r) {
    const c = r.clube; if (!c) return '';
    const hojeIso = S.hoje;
    const vencido = !c.valido_ate || c.valido_ate < hojeIso;
    const perto = c.valido_ate && !vencido && (new Date(c.valido_ate) - new Date(hojeIso)) / 864e5 <= 5;
    const situacao = c.status === 'aguardando' ? (c.informado ? 'Pagamento informado · aguardando o studio' : 'Aguardando o 1º pagamento')
      : vencido ? 'Mensalidade vencida' : `Ativo até ${new Date(c.valido_ate + 'T12:00:00').toLocaleDateString('pt-BR')}`;
    const podePagar = !c.informado && (c.status === 'aguardando' || vencido || perto);
    return `<div class="card-db clube-conta" id="caixaClubeConta">
      <div class="d-flex align-items-center gap-3">
        <div class="clube-pts"><i class="bi bi-gem"></i><b style="font-size:1rem">Clube</b></div>
        <div class="flex-grow-1"><b style="color:var(--plum)">${esc(c.plano)}</b><div class="small ${vencido && c.status === 'ativa' ? 'text-danger' : 'muted'}">${situacao}</div></div>
      </div>
      ${c.status === 'ativa' ? `<div class="small mt-2">${(c.saldo || []).map(i => `<div class="d-flex justify-content-between py-1"><span>${esc(i.servico)}</span>
        <b>${Math.max(0, i.qtd - i.usados)} de ${i.qtd} este mês</b></div>`).join('')}</div>` : ''}
      ${podePagar ? `<button class="btn btn-rose btn-sm w-100 mt-2" id="pagarClube"><i class="bi bi-qr-code me-1"></i>Pagar mensalidade (${moeda(c.preco)})</button>` : ''}
    </div>`;
  }
  function ligarClubeConta(r) {
    const b = $('#pagarClube'); if (!b) return;
    b.onclick = () => {
      const box = $('#caixaClubeConta'); b.remove();
      box.insertAdjacentHTML('beforeend', `<div class="mt-2">${pixHtml(r.clube.preco, 'CL' + r.clube.id, 'Clube ' + r.clube.plano, 'Já paguei a mensalidade')}</div>`);
      ligarPixGen(box, async (bt) => {
        await rpc('cliente_clube_informar', { p_slug: slug, p_token: conta.token });
        bt.outerHTML = '<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b> O studio confirma em breve.</div></div>';
      });
    };
  }
})();
