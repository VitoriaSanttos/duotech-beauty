/*
 * =====================================================================
 *  GERAR STORIES (tela #stories)
 * =====================================================================
 * Artes prontas para o story do Instagram (e o status do WhatsApp), com
 * a logo (ou a foto), as cores e o link de agendamento do studio:
 *  - Horários livres: as vagas de um dia (a mesma conta do link público,
 *    rpc link_horarios). A profissional toca num horário para tirar da arte.
 *  - Serviço em destaque: nome, duração, preço e a foto do serviço.
 *  - Avaliação: uma avaliação de verdade de uma cliente (só o primeiro nome).
 *
 * "Baixar" tira uma "foto" da arte (html2canvas) em 1080 × 1920 e salva em
 * PNG. "Compartilhar" abre o menu do celular (Instagram, WhatsApp...) com a
 * imagem; no computador, onde isso não existe, ela é baixada.
 * Nada fica salvo no banco: a arte é montada na hora com os dados atuais.
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, moeda } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.stories = { titulo: 'Gerar stories', fn: pagina };

  // ---------- cores ----------
  // Calculadas aqui (e não com color-mix no CSS) porque o html2canvas não
  // entende color-mix. Mesma ideia das cores do protocolo.
  const hexRgb = (h) => { const m = String(h || '').replace('#', ''); const n = parseInt(m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgbHex = (r) => '#' + r.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mistura = (a, b, t) => { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const valida = (c, padrao) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : padrao;
  // estilo 'claro': fundo clarinho e textos na cor do studio.
  // estilo 'cor': fundo na cor do studio (escurecida) e textos claros.
  function cores(e, estilo) {
    const cor = valida(e.cor_principal, '#B76E79'), dest = valida(e.cor_destaque, '#C9A45C');
    if (estilo === 'cor') return { '--st-fundo': mistura(cor, '#000000', 0.45), '--st-fundo2': mistura(cor, '#000000', 0.15), '--st-tinta': '#FFFFFF',
      '--st-suave': mistura(dest, '#FFFFFF', 0.75), '--st-cor': mistura(dest, '#FFFFFF', 0.35), '--st-cartao': 'rgba(255, 255, 255, 0.12)', '--st-borda': 'rgba(255, 255, 255, 0.28)',
      '--st-botao': mistura(dest, '#FFFFFF', 0.2), '--st-botao-txt': mistura(cor, '#000000', 0.55) };
    return { '--st-fundo': mistura(dest, '#FFFFFF', 0.93), '--st-fundo2': mistura(cor, '#FFFFFF', 0.8), '--st-tinta': mistura(cor, '#000000', 0.5),
      '--st-suave': mistura(cor, '#000000', 0.25), '--st-cor': mistura(cor, '#000000', 0.12), '--st-cartao': '#FFFFFF', '--st-borda': mistura(dest, '#FFFFFF', 0.45),
      '--st-botao': mistura(cor, '#000000', 0.12), '--st-botao-txt': '#FFFFFF' };
  }

  const pn = (n) => String(n || '').trim().split(' ')[0];
  const nomeDia = (d, i) => i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '');
  const diaLongo = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }).replace(/^./, c => c.toUpperCase());
  const duracao = (m) => { m = Number(m) || 0; const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? String(r).padStart(2, '0') : ''}` : `${r} min`; };
  const MAX_HORAS = 15;   // mais que isso não cabe bonito na arte

  // ---------- a arte ----------
  // topo: logo (ou foto) e nome do studio. rodape: a caixinha do link, onde a
  // profissional cola a figurinha de link do Instagram. O endereço escrito por
  // baixo só aparece se ela ligar (link vazio = sem endereço).
  function topo(e) {
    const img = e.logo_url || e.foto_url;
    return `<div class="st-topo">${img ? `<div class="st-logo" style="background-image:${D.cssUrl(img)}"></div>` : ''}<div class="st-nome">${esc(e.nome)}</div></div>`;
  }
  // A letra do link diminui quando o endereço é comprido, para caber numa linha só.
  const rodape = (link, txt) => { const curto = String(link).replace(/^https?:\/\//, '');
    return `<div class="st-rodape"><div class="st-botao">${esc(txt)}</div>${curto ? `<div class="st-link" style="font-size:${Math.min(3.8, 150 / curto.length).toFixed(2)}cqw">${esc(curto)}</div>` : ''}</div>`; };

  function arteHoras(e, S, link) {
    const horas = S.horas.filter(t => !S.fora.has(t));
    const vis = horas.slice(0, MAX_HORAS), mais = horas.length - vis.length;
    const serv = S.servs.find(s => s.id === S.servico);
    const meio = horas.length
      ? `<div class="st-horas">${vis.map(t => `<span>${D.horaBR(t)}</span>`).join('')}</div>${mais > 0 ? `<div class="st-obs">e mais ${mais} horário${mais > 1 ? 's' : ''} no link</div>` : ''}`
      : `<div class="st-cartao st-cheia"><div class="st-cheia-t">Agenda cheia 💖</div><div class="st-obs">Veja os próximos dias no link</div></div>`;
    return `${topo(e)}
      <div class="st-meio">
        <div class="st-script">${esc(S.titulo || 'Horários livres')}</div>
        <div class="st-dia">${esc(diaLongo(S.dia))}</div>
        ${S.mostrarServ && serv ? `<div class="st-etiqueta">${esc(serv.nome)}</div>` : ''}
        ${meio}
      </div>
      ${rodape(link, horas.length ? 'Garanta o seu pelo link' : 'Agende pelo link')}`;
  }

  function arteServico(e, S, link) {
    const s = S.servs.find(x => x.id === S.servicoD);
    if (!s) return `${topo(e)}<div class="st-meio"><div class="st-obs">Cadastre um serviço para usar este modelo.</div></div>${rodape(link, 'Agende pelo link')}`;
    // Com foto, a arte fica mais "apertada" (st-compacto): logo e título menores para tudo caber.
    return `${topo(e)}
      <div class="st-meio${s.foto_url ? ' st-compacto' : ''}">
        <div class="st-script">${esc(S.tituloD || 'Em destaque')}</div>
        ${s.foto_url ? `<div class="st-foto" style="background-image:${D.cssUrl(s.foto_url)}"></div>` : ''}
        <div class="st-serv">${esc(s.nome)}</div>
        <div class="st-info">${s.duracao_min ? `<span>⏱ ${duracao(s.duracao_min)}</span>` : ''}${S.mostrarPreco && Number(s.preco) > 0 ? `<span>${moeda(s.preco)}</span>` : ''}</div>
        ${S.frase ? `<div class="st-frase">${esc(S.frase)}</div>` : ''}
      </div>
      ${rodape(link, 'Agende pelo link')}`;
  }

  function arteAvaliacao(e, S, link) {
    const a = S.avals.find(x => x.id === S.aval);
    if (!a) return `${topo(e)}<div class="st-meio"><div class="st-obs">Quando as clientes avaliarem pelo link, os comentários aparecem aqui.</div></div>${rodape(link, 'Agende pelo link')}`;
    const nota = Math.max(0, Math.min(5, Number(a.nota) || 0));
    return `${topo(e)}
      <div class="st-meio">
        <div class="st-script">${esc(S.tituloA || 'O que dizem')}</div>
        <div class="st-cartao st-aval">
          <div class="st-estrelas">${'★'.repeat(nota)}<span>${'★'.repeat(5 - nota)}</span></div>
          <div class="st-coment">“${esc(a.comentario)}”</div>
          <div class="st-quem">${esc(pn(a.nome) || 'Cliente')}${a.servico ? ` · ${esc(a.servico)}` : ''}</div>
        </div>
      </div>
      ${rodape(link, 'Agende o seu pelo link')}`;
  }

  // ---------- html2canvas (carregado só quando precisa) ----------
  const H2C = ['https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'];
  const carregarH2c = () => window.html2canvas ? Promise.resolve() : new Promise((ok, erro) => {
    const s = document.createElement('script'); s.src = H2C[0]; s.integrity = H2C[1]; s.crossOrigin = 'anonymous'; s.onload = ok;
    s.onerror = () => erro(new Error('Não consegui carregar o gerador de imagem. Confira a internet e tente de novo.')); document.head.appendChild(s);
  });
  function fontes() {
    if (document.getElementById('ptFontes')) return;   // mesmas fontes do protocolo
    const l = document.createElement('link'); l.id = 'ptFontes'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Great+Vibes&family=Pinyon+Script&display=swap';
    document.head.appendChild(l);
  }

  // ---------- a tela ----------
  async function pagina(box, APP) {
    const e = APP.empresa;
    fontes();
    const [rs, ra] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, duracao_min, foto_url').eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome'),
      sb.from('avaliacoes').select('*').eq('empresa_id', e.id).order('criado_em', { ascending: false }).limit(100),
    ]);
    if (rs.error) throw rs.error;
    const link = APP.linkAgendamento();
    const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return D.isoLocal(d); });
    // S = o estado da tela. fora = horários que ela tirou da arte.
    // Avaliações: só as com comentário, que estão públicas no link (publica
    // não é false) e com nota 4 ou 5. A primeira já vem escolhida.
    const servs = rs.data || [];
    const avals = (ra.data || []).filter(a => a.publica !== false && Number(a.nota) >= 4 && String(a.comentario || '').trim());
    const S = { modelo: 'horas', estilo: 'claro', dia: dias[0], servico: servs[0]?.id || '', mostrarServ: false, horas: [], fora: new Set(), servs, titulo: 'Horários livres',
      servicoD: servs[0]?.id || '', tituloD: 'Em destaque', frase: 'Reserve o seu horário', mostrarPreco: true, mostrarLink: false,
      avals, aval: avals[0]?.id || '', tituloA: 'O que dizem' };
    const pedido = new URLSearchParams((location.hash.split('?')[1] || '')).get('modelo');
    if (['horas', 'servico', 'avaliacao'].includes(pedido)) S.modelo = pedido;

    box.innerHTML = `
      <div class="pt-topo"><div><div class="fw-600" style="color:var(--plum)">Artes prontas para o story</div>
        <div class="small muted">Com a sua logo, as suas cores e o seu link. Escolha o modelo, baixe e poste.</div></div></div>
      <div class="st-grade">
        <div class="card-db">
          <label class="form-label">Modelo</label>
          <div class="filtros flex-wrap mb-3" id="stModelos">
            <button data-m="horas"><i class="bi bi-clock me-1"></i>Horários livres</button>
            <button data-m="servico"><i class="bi bi-magic me-1"></i>Serviço em destaque</button>
            <button data-m="avaliacao"><i class="bi bi-star me-1"></i>Avaliação</button>
          </div>
          <div id="stCampos"></div>
          <label class="form-label mt-3">Cores</label>
          <div class="filtros mb-1" id="stEstilos"><button data-e="claro">Fundo claro</button><button data-e="cor">Fundo na minha cor</button></div>
          <div class="small muted mb-3">As cores e a logo vêm de Mais → Personalizar.</div>
          <div class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" id="stMostrarLink"><label class="form-check-label" for="stMostrarLink">Escrever o endereço do link na arte</label></div>
          <div class="small muted">No Instagram, deixe desligado e cole a figurinha de link em cima do botão da arte. Ligue para o status do WhatsApp, onde não tem figurinha de link.</div>
        </div>
        <div class="st-lado">
          <div class="st-arte" id="stArte"></div>
          <div class="d-flex gap-2 mt-3">
            <button class="btn btn-soft flex-fill" id="stBaixar"><i class="bi bi-download me-1"></i>Baixar</button>
            <button class="btn btn-rose flex-fill" id="stCompartilhar"><i class="bi bi-share me-1"></i>Compartilhar</button>
          </div>
        </div>
      </div>`;

    const desenhar = () => {
      const arte = $('#stArte');
      arte.className = `st-arte st-${S.estilo}`;
      Object.entries(cores(e, S.estilo)).forEach(([k, v]) => arte.style.setProperty(k, v));
      arte.innerHTML = `<div class="st-luz"></div><div class="st-conteudo">${(S.modelo === 'horas' ? arteHoras : S.modelo === 'servico' ? arteServico : arteAvaliacao)(e, S, S.mostrarLink ? link : '')}</div>`;
      $$('#stModelos button').forEach(b => b.classList.toggle('ativo', b.dataset.m === S.modelo));
      $$('#stEstilos button').forEach(b => b.classList.toggle('ativo', b.dataset.e === S.estilo));
    };

    // Horários livres: pede ao banco as vagas do dia para o serviço escolhido.
    const carregarHoras = async () => {
      const lista = $('#stHoras'); if (!lista) return;
      S.horas = []; S.fora = new Set();
      if (!S.servico) { lista.innerHTML = '<div class="muted small">Cadastre serviços que aparecem no link.</div>'; desenhar(); return; }
      lista.innerHTML = '<div class="esqueleto" style="height:40px"></div>';
      const { data, error } = await sb.rpc('link_horarios', { p_slug: e.slug, p_servico: S.servico, p_data: S.dia, p_ignorar: null });
      if (error) { lista.innerHTML = `<div class="muted small">${esc(erroPt(error))}</div>`; return; }
      S.horas = data || [];
      lista.innerHTML = S.horas.length ? S.horas.map(t => `<button type="button" class="hora-rl ativo" data-t="${t}">${D.horaBR(t)}</button>`).join('')
        : '<div class="muted small">Sem horários livres nesse dia. A arte avisa que a agenda está cheia e convida para os próximos dias.</div>';
      desenhar();
    };

    const campo = (rot, id, val) => `<label class="form-label">${rot}</label><input class="form-control mb-3" id="${id}" maxlength="40" value="${esc(val)}">`;
    const opcoesServ = (sel) => servs.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.nome)}</option>`).join('');
    const chave = (id, on, txt) => `<div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="${id}" ${on ? 'checked' : ''}><label class="form-check-label" for="${id}">${txt}</label></div>`;

    const montarCampos = () => {
      const c = $('#stCampos');
      if (S.modelo === 'horas') {
        c.innerHTML = `
          <label class="form-label">Dia</label>
          <div class="filtros flex-wrap mb-3" id="stDias">${dias.map((d, i) => `<button data-d="${d}" class="${d === S.dia ? 'ativo' : ''}">${nomeDia(d, i)}</button>`).join('')}</div>
          <label class="form-label">Vagas para o serviço</label>
          <select class="form-select mb-2" id="stServ">${opcoesServ(S.servico)}</select>
          ${chave('stMostrarServ', S.mostrarServ, 'Escrever o nome do serviço na arte')}
          ${campo('Título', 'stTitulo', S.titulo)}
          <label class="form-label">Horários na arte <span class="muted small">(toque para tirar ou pôr de volta)</span></label>
          <div id="stHoras" class="rl-horas"></div>`;
        $('#stDias').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; S.dia = b.dataset.d; $$('#stDias button').forEach(x => x.classList.toggle('ativo', x === b)); carregarHoras(); };
        $('#stServ').onchange = () => { S.servico = $('#stServ').value; carregarHoras(); };
        $('#stMostrarServ').onchange = () => { S.mostrarServ = $('#stMostrarServ').checked; desenhar(); };
        $('#stTitulo').oninput = () => { S.titulo = $('#stTitulo').value; desenhar(); };
        $('#stHoras').onclick = (ev) => {
          const b = ev.target.closest('[data-t]'); if (!b) return;
          b.classList.toggle('ativo'); b.classList.contains('ativo') ? S.fora.delete(b.dataset.t) : S.fora.add(b.dataset.t);
          desenhar();
        };
        carregarHoras();
      } else if (S.modelo === 'servico') {
        c.innerHTML = servs.length ? `
          <label class="form-label">Serviço</label>
          <select class="form-select mb-3" id="stServD">${opcoesServ(S.servicoD)}</select>
          ${campo('Título', 'stTituloD', S.tituloD)}
          ${campo('Frase', 'stFrase', S.frase)}
          ${chave('stPreco', S.mostrarPreco, 'Mostrar o preço')}
          <div class="small muted">A foto é a do serviço (Serviços e horários → editar o serviço).</div>`
          : '<div class="muted small">Cadastre serviços que aparecem no link para usar este modelo.</div>';
        if (!servs.length) return;
        $('#stServD').onchange = () => { S.servicoD = $('#stServD').value; desenhar(); };
        $('#stTituloD').oninput = () => { S.tituloD = $('#stTituloD').value; desenhar(); };
        $('#stFrase').oninput = () => { S.frase = $('#stFrase').value; desenhar(); };
        $('#stPreco').onchange = () => { S.mostrarPreco = $('#stPreco').checked; desenhar(); };
      } else {
        c.innerHTML = avals.length ? `
          <label class="form-label">Avaliação</label>
          <select class="form-select mb-3" id="stAval">${avals.map(a => `<option value="${a.id}" ${a.id === S.aval ? 'selected' : ''}>${'★'.repeat(a.nota)} ${esc(pn(a.nome) || 'Cliente')}: ${esc(String(a.comentario).slice(0, 50))}</option>`).join('')}</select>
          ${campo('Título', 'stTituloA', S.tituloA)}
          <div class="small muted">Aparece só o primeiro nome da cliente. Entram as avaliações de 4 e 5 estrelas com comentário que estão visíveis no seu link.</div>`
          : '<div class="muted small">Ainda não há avaliações de 4 ou 5 estrelas com comentário. Elas chegam quando as clientes avaliam pelo link depois do atendimento.</div>';
        if (!avals.length) return;
        $('#stAval').onchange = () => { S.aval = $('#stAval').value; desenhar(); };
        $('#stTituloA').oninput = () => { S.tituloA = $('#stTituloA').value; desenhar(); };
      }
    };

    $('#stModelos').onclick = (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; S.modelo = b.dataset.m; montarCampos(); desenhar(); };
    $('#stMostrarLink').onchange = () => { S.mostrarLink = $('#stMostrarLink').checked; desenhar(); };
    $('#stEstilos').onclick = (ev) => { const b = ev.target.closest('[data-e]'); if (!b) return; S.estilo = b.dataset.e; desenhar(); };
    montarCampos(); desenhar();

    // imagem(): a "foto" da arte em 1080 × 1920, como arquivo PNG.
    const imagem = async () => {
      await carregarH2c();
      await document.fonts.ready;
      const arte = $('#stArte');
      arte.classList.add('st-captura');   // sem cantos arredondados e sem sombra
      try {
        const canvas = await window.html2canvas(arte, { scale: 1080 / arte.offsetWidth, useCORS: true, backgroundColor: arte.style.getPropertyValue('--st-fundo'), logging: false });
        const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
        if (!blob) throw new Error('Não consegui gerar a imagem. Tente de novo.');
        return new File([blob], `story-${S.modelo}-${D.isoLocal(new Date())}.png`, { type: 'image/png' });
      } finally { arte.classList.remove('st-captura'); }
    };
    const baixar = (arq) => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = arq.name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    const comBotao = async (btn, txt, fn) => {
      const antes = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${txt}`;
      try { await fn(); } catch (er) { if (er && er.name !== 'AbortError') toast(erroPt(er), 'erro'); }
      btn.disabled = false; btn.innerHTML = antes;
    };
    $('#stBaixar').onclick = () => comBotao($('#stBaixar'), 'Gerando…', async () => { baixar(await imagem()); toast('Arte pronta! Confira nos seus downloads.', 'ok'); });
    // Compartilhar: o menu do celular com a imagem. Sem esse menu (computador), baixa.
    $('#stCompartilhar').onclick = () => comBotao($('#stCompartilhar'), 'Gerando…', async () => {
      const arq = await imagem();
      if (navigator.canShare && navigator.canShare({ files: [arq] })) await navigator.share({ files: [arq] });
      else { baixar(arq); toast('Seu aparelho não abre o compartilhar daqui: a arte foi baixada. É só postar!', 'ok'); }
    });
  }
})();
