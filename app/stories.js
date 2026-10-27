/*
 * =====================================================================
 *  GERAR STORIES (tela #stories)
 * =====================================================================
 * Artes prontas para o story do Instagram (e o status do WhatsApp), com
 * a logo (ou a foto) e as cores do studio. Modelos:
 *  - Horários livres: as vagas de um dia (a mesma conta do link público,
 *    rpc link_horarios). A profissional toca num horário para tirar da arte.
 *  - Vagas da semana: as vagas dos próximos 7 dias numa arte só.
 *  - Relâmpago: um horário relâmpago no ar (Vitrine → Relâmpago), com o desconto.
 *  - Serviço em destaque: nome, duração, preço e a foto do serviço.
 *  - Antes e depois: uma foto da galeria da vitrine (com o "antes", se tiver).
 *  - Avaliação: uma avaliação de verdade de uma cliente (só o primeiro nome).
 *  - Cupom: um cupom ativo (Vendas online → Cupons).
 *  - Agenda aberta: "Agenda de dezembro aberta", com enfeites de Natal se quiser.
 * Formatos: story (1080 × 1920) ou feed (1080 × 1350).
 *
 * O botão da arte é a "caixinha" onde a profissional cola a figurinha de link
 * do Instagram. "Copiar link para a figurinha" copia o link com ?origem=story:
 * quem marca por ele fica com agendamentos.canal = 'story' (1.52), e a tela
 * mostra quantos agendamentos vieram do story no mês.
 *
 * "Baixar" tira uma "foto" da arte (html2canvas) e salva em PNG.
 * "Compartilhar" abre o menu do celular (Instagram, WhatsApp...) com a
 * imagem; no computador, onde isso não existe, ela é baixada.
 * Atalhos que abrem esta tela já escolhida: #stories?modelo=horas&dia=AAAA-MM-DD&servico=ID
 * (cartão do Início e "vagou um horário" da Agenda).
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

  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MODELOS = [
    ['horas', 'bi-clock', 'Horários livres'], ['semana', 'bi-calendar-week', 'Vagas da semana'], ['relampago', 'bi-lightning-charge', 'Relâmpago'],
    ['servico', 'bi-magic', 'Serviço em destaque'], ['antes', 'bi-images', 'Antes e depois'], ['avaliacao', 'bi-star', 'Avaliação'],
    ['cupom', 'bi-ticket-perforated', 'Cupom'], ['datas', 'bi-calendar-heart', 'Agenda aberta'],
  ];
  const pn = (n) => String(n || '').trim().split(' ')[0];
  const maiuscula = (t) => String(t).replace(/^./, c => c.toUpperCase());
  const nomeDia = (d, i) => i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '');
  const diaLongo = (d) => maiuscula(new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }));
  const diaCurto = (d) => maiuscula(new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', ''));
  const duracao = (m) => { m = Number(m) || 0; const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? String(r).padStart(2, '0') : ''}` : `${r} min`; };
  const numero = (v) => String(Number(v)).replace('.', ',');
  const MAX_HORAS = 15;   // mais que isso não cabe bonito na arte

  // ---------- pedaços da arte ----------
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
  const arte = (e, link, meio, botao, extra = '') => `${topo(e)}<div class="st-meio${extra}">${meio}</div>${rodape(link, botao)}`;
  const aviso = (e, link, txt) => arte(e, link, `<div class="st-obs">${esc(txt)}</div>`, 'Agende pelo link');
  const cheia = (txt) => `<div class="st-cartao st-cheia"><div class="st-cheia-t">Agenda cheia 💖</div><div class="st-obs">${esc(txt)}</div></div>`;

  // ---------- os modelos ----------
  const ARTES = {
    horas(e, S, link) {
      const horas = S.horas.filter(t => !S.fora.has(t));
      const vis = horas.slice(0, MAX_HORAS), mais = horas.length - vis.length;
      const serv = S.servs.find(s => s.id === S.servico);
      return arte(e, link, `
        <div class="st-script">${esc(S.titulo || 'Horários livres')}</div>
        <div class="st-dia">${esc(diaLongo(S.dia))}</div>
        ${S.mostrarServ && serv ? `<div class="st-etiqueta">${esc(serv.nome)}</div>` : ''}
        ${horas.length ? `<div class="st-horas">${vis.map(t => `<span>${D.horaBR(t)}</span>`).join('')}</div>${mais > 0 ? `<div class="st-obs">e mais ${mais} horário${mais > 1 ? 's' : ''} no link</div>` : ''}`
          : cheia('Veja os próximos dias no link')}`, horas.length ? 'Garanta o seu pelo link' : 'Agende pelo link');
    },
    semana(e, S, link) {
      const serv = S.servs.find(s => s.id === S.servico);
      if (!S.semana) return arte(e, link, '<div class="st-obs">Carregando as vagas…</div>', 'Agende pelo link');
      const dias = S.semana.filter(d => d.horas.length);
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloS || 'Vagas da semana')}</div>
        ${S.mostrarServ && serv ? `<div class="st-etiqueta">${esc(serv.nome)}</div>` : ''}
        ${dias.length ? `<div class="st-semana">${dias.map(d => `<div><b>${esc(diaCurto(d.dia))}</b><span>${d.horas.slice(0, 4).map(t => D.horaBR(t)).join(' · ')}${d.horas.length > 4 ? ` +${d.horas.length - 4}` : ''}</span></div>`).join('')}</div>`
          : cheia('A semana está lotada. Entre na lista de espera pelo link')}`, dias.length ? 'Garanta o seu pelo link' : 'Agende pelo link', ' st-compacto');
    },
    relampago(e, S, link) {
      const r = S.relampagos.find(x => x.id === S.relampago);
      if (!r) return aviso(e, link, 'Crie um horário relâmpago em Mais → Vitrine do link → Relâmpago.');
      const preco = Number(r.servicos?.preco || 0), final = preco * (100 - r.desconto_pct) / 100;
      const dia = D.isoLocal(new Date(r.inicio));
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloR || 'Horário relâmpago')}</div>
        ${r.desconto_pct > 0 ? `<div class="st-selo">-${r.desconto_pct}%</div>` : ''}
        <div class="st-serv">${esc(r.servicos?.nome || '')}</div>
        <div class="st-dia">${esc(diaLongo(dia))} às ${D.horaBR(r.inicio)}</div>
        ${preco > 0 ? `<div class="st-precos">${r.desconto_pct > 0 ? `<s>${moeda(preco)}</s>` : ''}<b>${moeda(final)}</b></div>` : ''}
        <div class="st-obs">Só 1 vaga · quem marcar primeiro leva</div>`, 'Garanta pelo link');
    },
    servico(e, S, link) {
      const s = S.servs.find(x => x.id === S.servicoD);
      if (!s) return aviso(e, link, 'Cadastre um serviço para usar este modelo.');
      // Com foto, a arte fica mais "apertada" (st-compacto): título menor para tudo caber.
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloD || 'Em destaque')}</div>
        ${s.foto_url ? `<div class="st-foto" style="background-image:${D.cssUrl(s.foto_url)}"></div>` : ''}
        <div class="st-serv">${esc(s.nome)}</div>
        <div class="st-info">${s.duracao_min ? `<span>⏱ ${duracao(s.duracao_min)}</span>` : ''}${S.mostrarPreco && Number(s.preco) > 0 ? `<span>${moeda(s.preco)}</span>` : ''}</div>
        ${S.frase ? `<div class="st-frase">${esc(S.frase)}</div>` : ''}`, 'Agende pelo link', s.foto_url ? ' st-compacto' : '');
    },
    antes(e, S, link) {
      const g = S.galeria.find(x => x.id === S.foto);
      if (!g) return aviso(e, link, 'Coloque fotos dos seus trabalhos em Mais → Vitrine do link → Galeria.');
      const serv = S.todosServs.find(s => s.id === g.servico_id);
      const foto = (url, rot) => `<div class="st-par-item"><div class="st-par-foto" style="background-image:${D.cssUrl(url)}"></div><span>${rot}</span></div>`;
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloF || (g.antes_url ? 'Antes e depois' : 'Resultado'))}</div>
        ${g.antes_url ? `<div class="st-par">${foto(g.antes_url, 'Antes')}${foto(g.foto_url, 'Depois')}</div>` : `<div class="st-foto st-foto-grande" style="background-image:${D.cssUrl(g.foto_url)}"></div>`}
        ${serv ? `<div class="st-etiqueta">${esc(serv.nome)}</div>` : ''}`, 'Agende o seu pelo link', ' st-compacto');
    },
    avaliacao(e, S, link) {
      const a = S.avals.find(x => x.id === S.aval);
      if (!a) return aviso(e, link, 'Quando as clientes avaliarem pelo link, os comentários aparecem aqui.');
      const nota = Math.max(0, Math.min(5, Number(a.nota) || 0));
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloA || 'O que dizem')}</div>
        <div class="st-cartao st-aval">
          <div class="st-estrelas">${'★'.repeat(nota)}<span>${'★'.repeat(5 - nota)}</span></div>
          <div class="st-coment">“${esc(a.comentario)}”</div>
          <div class="st-quem">${esc(pn(a.nome) || 'Cliente')}${a.servico ? ` · ${esc(a.servico)}` : ''}</div>
        </div>`, 'Agende o seu pelo link');
    },
    cupom(e, S, link) {
      const k = S.cupons.find(x => x.id === S.cupom);
      if (!k) return aviso(e, link, 'Crie um cupom em Mais → Vendas online → Cupons.');
      const serv = S.todosServs.find(s => s.id === k.servico_id);
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloC || 'Presente para você')}</div>
        <div class="st-selo">${k.tipo === 'pct' ? `${numero(k.valor)}% OFF` : `${moeda(k.valor)} OFF`}</div>
        <div class="st-obs">${serv ? `em ${esc(serv.nome)}` : 'em qualquer serviço'}${k.so_primeira ? ' · na primeira visita' : ''}</div>
        <div class="st-cupom"><small>Use o cupom</small><b>${esc(k.codigo)}</b></div>
        ${k.validade ? `<div class="st-obs">Válido até ${new Date(k.validade + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}${k.limite_usos ? ' ou enquanto durar' : ''}</div>` : k.limite_usos ? '<div class="st-obs">Enquanto durar</div>' : ''}`,
        'Use no link de agendamento');
    },
    datas(e, S, link) {
      return arte(e, link, `
        <div class="st-script">${esc(S.tituloM || 'Agenda aberta')}</div>
        <div class="st-mes">${esc(MESES[S.mes.m])}</div>
        <div class="st-traco"></div>
        ${S.textoM ? `<div class="st-frase">${esc(S.textoM)}</div>` : ''}`, 'Garanta o seu pelo link');
    },
  };

  // Floquinhos de neve nos cantos (modelo Agenda aberta, "Enfeites de Natal").
  // Feitos com 3 tracinhos girados (e não SVG), porque o html2canvas desenha
  // SVG pela metade.
  const floco = (x, y, tam) => `<div class="st-floco" style="left:${x}cqw;top:${y}cqw;width:${tam}cqw;height:${tam}cqw"><i></i><i></i><i></i></div>`;
  const enfeites = (feed) => (feed ? [[6, 5, 9], [84, 8, 7], [8, 108, 7], [85, 110, 9]] : [[6, 6, 10], [82, 12, 8], [4, 42, 5], [89, 56, 5], [6, 134, 8], [86, 128, 7]])
    .map(([x, y, t]) => floco(x, y, t)).join('');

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
    const hoje = D.isoLocal(new Date());
    const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
    // Tudo de uma vez. Se uma busca falhar (ex.: recurso fora do plano), o
    // modelo dela só fica vazio, com o aviso de onde cadastrar.
    const [rs, rt, ra, rr, rg, rk, rc] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, duracao_min, foto_url').eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome'),
      sb.from('servicos').select('id, nome').eq('empresa_id', e.id),
      sb.from('avaliacoes').select('*').eq('empresa_id', e.id).order('criado_em', { ascending: false }).limit(100),
      sb.from('relampago').select('*, servicos(nome, preco)').eq('empresa_id', e.id).eq('ativo', true).is('agendamento_id', null).gte('inicio', new Date().toISOString()).order('inicio'),
      sb.from('galeria').select('*').eq('empresa_id', e.id).order('ordem'),
      sb.from('cupons').select('*').eq('empresa_id', e.id).eq('ativo', true).order('criado_em', { ascending: false }),
      sb.from('agendamentos').select('id', { count: 'exact', head: true }).eq('empresa_id', e.id).eq('canal', 'story').gte('criado_em', inicioMes.toISOString()),
    ]);
    if (rs.error) throw rs.error;
    const link = APP.linkAgendamento(), linkStory = `${link}?origem=story`;
    const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return D.isoLocal(d); });
    const meses = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return { m: d.getMonth(), a: d.getFullYear() }; });
    const servs = rs.data || [];
    // Avaliações: só as com comentário, públicas no link (publica não é false)
    // e com nota 4 ou 5. Cupons: ativos, na validade e com uso sobrando.
    const avals = (ra.data || []).filter(a => a.publica !== false && Number(a.nota) >= 4 && String(a.comentario || '').trim());
    const cupons = (rk.data || []).filter(k => (!k.validade || k.validade >= hoje) && (!k.limite_usos || k.usos < k.limite_usos));
    const relampagos = rr.data || [], galeria = rg.data || [];

    // S = o estado da tela. fora = horários que ela tirou da arte.
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const S = { modelo: 'horas', estilo: 'claro', formato: 'story', mostrarLink: false, servs, todosServs: rt.data || servs,
      dia: dias.includes(q.get('dia')) ? q.get('dia') : dias[0], servico: servs.some(s => s.id === q.get('servico')) ? q.get('servico') : servs[0]?.id || '',
      mostrarServ: false, horas: [], fora: new Set(), titulo: 'Horários livres', semana: null, tituloS: 'Vagas da semana',
      relampagos, relampago: relampagos[0]?.id || '', tituloR: 'Horário relâmpago',
      servicoD: servs[0]?.id || '', tituloD: 'Em destaque', frase: 'Reserve o seu horário', mostrarPreco: true,
      galeria, foto: galeria[0]?.id || '', tituloF: '',
      avals, aval: avals[0]?.id || '', tituloA: 'O que dizem',
      cupons, cupom: cupons[0]?.id || '', tituloC: 'Presente para você',
      mes: meses[1], tituloM: 'Agenda aberta', textoM: 'Garanta o seu horário', natal: meses[1].m === 11 };
    if (MODELOS.some(m => m[0] === q.get('modelo'))) S.modelo = q.get('modelo');

    const n = rc.error ? null : rc.count || 0;
    box.innerHTML = `
      <div class="pt-topo"><div><div class="fw-600" style="color:var(--plum)">Artes prontas para o story</div>
        <div class="small muted">Com a sua logo e as suas cores. Escolha o modelo, baixe, poste e cole a figurinha de link no botão da arte.</div></div></div>
      <div class="st-grade">
          <div class="card-db st-ed">
            <label class="form-label">Modelo</label>
            <div class="filtros flex-wrap mb-3" id="stModelos">${MODELOS.map(([m, ic, t]) => `<button data-m="${m}"><i class="bi ${ic} me-1"></i>${t}</button>`).join('')}</div>
            <div id="stCampos"></div>
            <div class="row g-3 mt-0">
              <div class="col-sm-6"><label class="form-label">Formato</label>
                <div class="filtros" id="stFormatos"><button data-f="story">Story</button><button data-f="feed">Feed (4:5)</button></div></div>
              <div class="col-sm-6"><label class="form-label">Cores</label>
                <div class="filtros" id="stEstilos"><button data-e="claro">Fundo claro</button><button data-e="cor">Na minha cor</button></div></div>
            </div>
            <div class="small muted mt-2 mb-3">As cores e a logo vêm de Mais → Personalizar.</div>
            <div class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" id="stMostrarLink"><label class="form-check-label" for="stMostrarLink">Escrever o endereço do link na arte</label></div>
            <div class="small muted">No Instagram, deixe desligado e use a figurinha de link. Ligue para o status do WhatsApp, onde não tem figurinha de link.</div>
          </div>
          <div class="card-db st-fig">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Link para a figurinha</h3></div>
            <p class="small muted">No story, toque na figurinha <b>Link</b>, cole este endereço e coloque a figurinha em cima do botão da arte. Ele é o seu link de agendamento, com uma marquinha para sabermos que a cliente veio do story.</p>
            <div class="link-studio"><code>${esc(linkStory)}</code><button class="btn btn-rose btn-sm" id="stCopiar"><i class="bi bi-clipboard me-1"></i>Copiar</button></div>
            ${n !== null ? `<div class="st-conta mt-3"><b>${n}</b><span>agendamento${n === 1 ? '' : 's'} pelo link do story este mês</span></div>` : ''}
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
      const el = $('#stArte'), cs = cores(e, S.estilo), feed = S.formato === 'feed';
      el.className = `st-arte st-${S.estilo}${feed ? ' st-feed' : ''}`;
      Object.entries(cs).forEach(([k, v]) => el.style.setProperty(k, v));
      el.innerHTML = `<div class="st-luz"></div>${S.modelo === 'datas' && S.natal ? enfeites(feed) : ''}
        <div class="st-conteudo">${ARTES[S.modelo](e, S, S.mostrarLink ? link : '')}</div>`;
      $$('#stModelos button').forEach(b => b.classList.toggle('ativo', b.dataset.m === S.modelo));
      $$('#stEstilos button').forEach(b => b.classList.toggle('ativo', b.dataset.e === S.estilo));
      $$('#stFormatos button').forEach(b => b.classList.toggle('ativo', b.dataset.f === S.formato));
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
    // Vagas da semana: os 7 dias de uma vez (um pedido por dia, todos juntos).
    let pedidoSemana = 0;
    const carregarSemana = async () => {
      const meu = ++pedidoSemana; S.semana = null; desenhar();
      if (!S.servico) { S.semana = []; desenhar(); return; }
      const rs7 = await Promise.all(dias.map(d => sb.rpc('link_horarios', { p_slug: e.slug, p_servico: S.servico, p_data: d, p_ignorar: null })));
      if (meu !== pedidoSemana) return;   // ela trocou o serviço no meio: vale o pedido mais novo
      S.semana = dias.map((d, i) => ({ dia: d, horas: rs7[i].data || [] }));
      desenhar();
    };

    const campo = (rot, id, val) => `<label class="form-label">${rot}</label><input class="form-control mb-3" id="${id}" maxlength="40" value="${esc(val)}">`;
    const opcoes = (l, sel, txt) => l.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(txt(x))}</option>`).join('');
    const chave = (id, on, txt) => `<div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="${id}" ${on ? 'checked' : ''}><label class="form-check-label" for="${id}">${txt}</label></div>`;
    const vazio = (txt, href, botao) => `<div class="muted small mb-2">${txt}</div>${href ? `<a class="btn btn-soft btn-sm mb-2" href="${href}">${botao}</a>` : ''}`;
    // liga(id, chave, evento): o campo #id muda S[chave] e redesenha a arte.
    const liga = (id, k, ev = 'input') => { const el = $('#' + id); if (el) el['on' + ev] = () => { S[k] = el.type === 'checkbox' ? el.checked : el.value; desenhar(); }; };

    const CAMPOS = {
      horas() {
        $('#stCampos').innerHTML = `
          <label class="form-label">Dia</label>
          <div class="filtros flex-wrap mb-3" id="stDias">${dias.map((d, i) => `<button data-d="${d}" class="${d === S.dia ? 'ativo' : ''}">${nomeDia(d, i)}</button>`).join('')}</div>
          <label class="form-label">Vagas para o serviço</label>
          <select class="form-select mb-2" id="stServ">${opcoes(servs, S.servico, s => s.nome)}</select>
          ${chave('stMostrarServ', S.mostrarServ, 'Escrever o nome do serviço na arte')}
          ${campo('Título', 'stTitulo', S.titulo)}
          <label class="form-label">Horários na arte <span class="muted small">(toque para tirar ou pôr de volta)</span></label>
          <div id="stHoras" class="rl-horas"></div>`;
        $('#stDias').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; S.dia = b.dataset.d; $$('#stDias button').forEach(x => x.classList.toggle('ativo', x === b)); carregarHoras(); };
        $('#stServ').onchange = () => { S.servico = $('#stServ').value; carregarHoras(); };
        liga('stMostrarServ', 'mostrarServ', 'change'); liga('stTitulo', 'titulo');
        $('#stHoras').onclick = (ev) => {
          const b = ev.target.closest('[data-t]'); if (!b) return;
          b.classList.toggle('ativo'); b.classList.contains('ativo') ? S.fora.delete(b.dataset.t) : S.fora.add(b.dataset.t);
          desenhar();
        };
        carregarHoras();
      },
      semana() {
        $('#stCampos').innerHTML = `
          <label class="form-label">Vagas para o serviço</label>
          <select class="form-select mb-2" id="stServ">${opcoes(servs, S.servico, s => s.nome)}</select>
          ${chave('stMostrarServ', S.mostrarServ, 'Escrever o nome do serviço na arte')}
          ${campo('Título', 'stTituloS', S.tituloS)}
          <div class="small muted">Os próximos 7 dias, a partir de hoje. Cada dia mostra até 4 horários.</div>`;
        $('#stServ').onchange = () => { S.servico = $('#stServ').value; carregarSemana(); };
        liga('stMostrarServ', 'mostrarServ', 'change'); liga('stTituloS', 'tituloS');
        carregarSemana();
      },
      relampago() {
        $('#stCampos').innerHTML = relampagos.length ? `
          <label class="form-label">Horário relâmpago</label>
          <select class="form-select mb-3" id="stRel">${opcoes(relampagos, S.relampago, r => `${diaCurto(D.isoLocal(new Date(r.inicio)))} ${D.horaBR(r.inicio)} · ${r.servicos?.nome || ''}${r.desconto_pct ? ` · -${r.desconto_pct}%` : ''}`)}</select>
          ${campo('Título', 'stTituloR', S.tituloR)}`
          : vazio('Nenhum horário relâmpago no ar. Crie um e volte aqui.', '#vitrine?aba=relampago', 'Criar relâmpago');
        liga('stRel', 'relampago', 'change'); liga('stTituloR', 'tituloR');
      },
      servico() {
        $('#stCampos').innerHTML = servs.length ? `
          <label class="form-label">Serviço</label>
          <select class="form-select mb-3" id="stServD">${opcoes(servs, S.servicoD, s => s.nome)}</select>
          ${campo('Título', 'stTituloD', S.tituloD)}
          ${campo('Frase', 'stFrase', S.frase)}
          ${chave('stPreco', S.mostrarPreco, 'Mostrar o preço')}
          <div class="small muted">A foto é a do serviço (Serviços e horários → editar o serviço).</div>`
          : vazio('Cadastre serviços que aparecem no link para usar este modelo.', '#servicos', 'Ir para Serviços');
        liga('stServD', 'servicoD', 'change'); liga('stTituloD', 'tituloD'); liga('stFrase', 'frase'); liga('stPreco', 'mostrarPreco', 'change');
      },
      antes() {
        $('#stCampos').innerHTML = galeria.length ? `
          <label class="form-label">Foto da galeria</label>
          <div class="st-galeria mb-3" id="stFotos">${galeria.map(g => `<button type="button" data-g="${g.id}" class="${g.id === S.foto ? 'ativo' : ''}" style="background-image:${D.cssUrl(g.foto_url)}">${g.antes_url ? '<span>antes e depois</span>' : ''}</button>`).join('')}</div>
          ${campo('Título (vazio = "Antes e depois" ou "Resultado")', 'stTituloF', S.tituloF)}
          <div class="small muted">Use só fotos que a cliente autorizou mostrar.</div>`
          : vazio('Ainda não há fotos na galeria da vitrine.', '#vitrine', 'Colocar fotos');
        if ($('#stFotos')) $('#stFotos').onclick = (ev) => { const b = ev.target.closest('[data-g]'); if (!b) return; S.foto = b.dataset.g; $$('#stFotos button').forEach(x => x.classList.toggle('ativo', x === b)); desenhar(); };
        liga('stTituloF', 'tituloF');
      },
      avaliacao() {
        $('#stCampos').innerHTML = avals.length ? `
          <label class="form-label">Avaliação</label>
          <select class="form-select mb-3" id="stAval">${opcoes(avals, S.aval, a => `${'★'.repeat(a.nota)} ${pn(a.nome) || 'Cliente'}: ${String(a.comentario).slice(0, 50)}`)}</select>
          ${campo('Título', 'stTituloA', S.tituloA)}
          <div class="small muted">Aparece só o primeiro nome da cliente. Entram as avaliações de 4 e 5 estrelas com comentário que estão visíveis no seu link.</div>`
          : vazio('Ainda não há avaliações de 4 ou 5 estrelas com comentário. Elas chegam quando as clientes avaliam pelo link depois do atendimento.');
        liga('stAval', 'aval', 'change'); liga('stTituloA', 'tituloA');
      },
      cupom() {
        $('#stCampos').innerHTML = cupons.length ? `
          <label class="form-label">Cupom</label>
          <select class="form-select mb-3" id="stCupom">${opcoes(cupons, S.cupom, k => `${k.codigo} · ${k.tipo === 'pct' ? numero(k.valor) + '%' : moeda(k.valor)}`)}</select>
          ${campo('Título', 'stTituloC', S.tituloC)}
          <div class="small muted">A cliente digita o código na hora de agendar pelo link.</div>`
          : vazio('Nenhum cupom ativo. Crie um e volte aqui.', '#vendas?aba=cupons', 'Criar cupom');
        liga('stCupom', 'cupom', 'change'); liga('stTituloC', 'tituloC');
      },
      datas() {
        $('#stCampos').innerHTML = `
          <label class="form-label">Mês</label>
          <select class="form-select mb-3" id="stMes">${meses.map((x, i) => `<option value="${i}" ${x === S.mes ? 'selected' : ''}>${maiuscula(MESES[x.m])} ${x.a}</option>`).join('')}</select>
          ${campo('Título', 'stTituloM', S.tituloM)}
          ${campo('Frase', 'stTextoM', S.textoM)}
          ${chave('stNatal', S.natal, 'Enfeites de Natal (flocos de neve)')}`;
        $('#stMes').onchange = () => { S.mes = meses[Number($('#stMes').value)]; desenhar(); };
        liga('stTituloM', 'tituloM'); liga('stTextoM', 'textoM'); liga('stNatal', 'natal', 'change');
      },
    };

    $('#stModelos').onclick = (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; S.modelo = b.dataset.m; CAMPOS[S.modelo](); desenhar(); };
    $('#stEstilos').onclick = (ev) => { const b = ev.target.closest('[data-e]'); if (!b) return; S.estilo = b.dataset.e; desenhar(); };
    $('#stFormatos').onclick = (ev) => { const b = ev.target.closest('[data-f]'); if (!b) return; S.formato = b.dataset.f; desenhar(); };
    $('#stMostrarLink').onchange = () => { S.mostrarLink = $('#stMostrarLink').checked; desenhar(); };
    $('#stCopiar').onclick = async () => { try { await navigator.clipboard.writeText(linkStory); toast('Link copiado! Cole na figurinha de link do story.', 'ok'); } catch (er) { toast('Selecione e copie o link.', 'info'); } };
    CAMPOS[S.modelo](); desenhar();

    // imagem(): a "foto" da arte em 1080 de largura (story 1920, feed 1350 de altura), em PNG.
    const imagem = async () => {
      await carregarH2c();
      await document.fonts.ready;
      const el = $('#stArte');
      el.classList.add('st-captura');   // sem cantos arredondados e sem sombra
      try {
        const canvas = await window.html2canvas(el, { scale: 1080 / el.offsetWidth, useCORS: true, backgroundColor: el.style.getPropertyValue('--st-fundo'), logging: false });
        const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
        if (!blob) throw new Error('Não consegui gerar a imagem. Tente de novo.');
        return new File([blob], `${S.formato}-${S.modelo}-${hoje}.png`, { type: 'image/png' });
      } finally { el.classList.remove('st-captura'); }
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

  // ---------- cartão do Início (1.52) ----------
  // STORIES.cartao(APP): devolve o HTML de um aviso "Você tem N horários livres
  // amanhã" com o atalho para a arte pronta, ou '' se não houver vaga.
  // Até as 14h olha o dia de hoje; depois, o de amanhã (dá tempo de postar).
  // Usa o primeiro serviço do link, o mesmo que a tela de stories abre.
  async function cartao(APP) {
    const e = APP.empresa;
    if (!e.link_ativo || !e.slug) return '';
    const amanha = new Date().getHours() >= 14;
    const d = new Date(); if (amanha) d.setDate(d.getDate() + 1);
    const dia = D.isoLocal(d);
    const { data: sv } = await sb.from('servicos').select('id, nome').eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome').limit(1);
    if (!sv || !sv.length) return '';
    const { data } = await sb.rpc('link_horarios', { p_slug: e.slug, p_servico: sv[0].id, p_data: dia, p_ignorar: null });
    const n = (data || []).length;
    if (!n) return '';
    return `<div class="faixa st-faixa"><i class="bi bi-instagram ic"></i>
      <div class="txt"><b>${n} horário${n > 1 ? 's' : ''} livre${n > 1 ? 's' : ''} ${amanha ? 'amanhã' : 'hoje'}</b> em ${esc(sv[0].nome)}<br>
        <span class="muted">Poste no story e encha a agenda: a arte já está pronta.</span></div>
      <a href="#stories?modelo=horas&dia=${dia}&servico=${sv[0].id}" class="btn btn-rose btn-sm">Gerar story</a></div>`;
  }
  window.STORIES = { cartao };
})();
