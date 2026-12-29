/*
 * CRM de Portugal (/super → Portugal) · versão 1.63
 *
 * Mostra só as interessadas que vieram da página /pt (origem "portugal" ou
 * "portugal:meta-ads"...). Usa a mesma tabela "leads" das Interessadas, então
 * nada se perde: o que muda aqui aparece lá também.
 *
 * Etapas (coluna status da tabela leads):
 *   nova → contatada → demonstracao → teste (piloto) → assinou (cliente) · perdida
 *
 * Abas:
 *   Funil ....... um quadro por etapa; arraste o cartão (computador) ou use as setas.
 *   Hoje ........ quem chamar hoje: novas e quem tem "próximo contacto" para hoje ou atrasado.
 *   Mensagens ... textos prontos em português de Portugal, um por etapa.
 *   Números ..... de onde vieram, cidades, áreas e o funil em barras.
 *   Lançamento .. checklist de janeiro (fica guardada neste aparelho).
 *
 * "Ver com exemplos" desenha cartões marcados EXEMPLO, só na tela (nada é gravado),
 * para ver como fica antes de chegarem as primeiras inscritas.
 */
window.CrmPortugal = (() => {
  const D = window.DB;
  const { sb, $, $$, esc, toast, linkWa, foneBonito, dataBR, erroPt } = D;

  const ETAPAS = [
    ['nova', 'Nova', '#B76E79', 'Chamar em até 24 horas'],
    ['contatada', 'Contactada', '#C9A45C', 'Marcar a demonstração'],
    ['demonstracao', 'Demo marcada', '#7a5bb1', 'Mostrar o sistema (10 min)'],
    ['teste', 'Piloto', '#3E9C74', 'Testa sem pagar e dá retorno'],
    ['assinou', 'Cliente', '#2f6f8f', 'Pagou o primeiro mês'],
    ['perdida', 'Perdida', '#9b8a8e', 'Tentar de novo daqui a 30 dias'],
  ];
  const NOME = Object.fromEntries(ETAPAS.map(e => [e[0], e[1]]));
  const AREA = { unhas: 'Unhas', cilios: 'Pestanas', sobrancelha: 'Sobrancelhas', cabelo: 'Cabelo', estetica: 'Estética', outros: 'Outros' };
  const LINK = 'https://beauty.duotechsistem.com.br/pt/?origem=meta-ads&utm_source=meta&utm_medium=cpc&utm_campaign=pt-lista-espera';

  // Mensagens prontas (português de Portugal). {nome} = primeiro nome.
  const MSG = {
    nova: ['Primeiro contacto', 'Assim que entra na lista (até 24 h)',
      'Olá, {nome}! Aqui é a Vitória, da DuoTech Beauty 💖\nVi que entrou na nossa lista de espera em Portugal. Posso mostrar-lhe o sistema numa chamada rápida de 10 minutos?\nQual é o melhor dia e hora para si?'],
    contatada: ['Seguimento', '2 a 3 dias sem resposta',
      'Olá, {nome}! Passo só para saber se ainda tem interesse em conhecer o DuoTech Beauty 😊\nAs primeiras profissionais em Portugal testam sem pagar. Quer que lhe reserve um lugar?'],
    demonstracao: ['Lembrete da demonstração', 'No dia da chamada',
      'Olá, {nome}! Confirmo a nossa conversa de hoje sobre o DuoTech Beauty. Vou mostrar-lhe como as clientes marcam sozinhas pelo link. Até já! 💖'],
    teste: ['Acompanhar a piloto', '3 dias depois de criar o espaço',
      'Olá, {nome}! Como estão a correr as primeiras marcações pelo link? 😊\nSe precisar de ajuda com serviços, horários ou o sinal por MB WAY, diga-me que ajudo já.'],
    assinou: ['Agradecer e pedir opinião', 'Depois do primeiro pagamento',
      'Obrigada pela confiança, {nome}! 💖\nSe estiver a gostar, posso pedir-lhe uma frase sobre o sistema para mostrar a outras profissionais? Só publico com a sua autorização.'],
    perdida: ['Voltar a tentar', '30 dias depois',
      'Olá, {nome}! Há algum tempo falámos sobre o DuoTech Beauty. Entretanto melhorámos várias coisas para Portugal. Quer dar uma vista de olhos sem compromisso?'],
  };
  const textoMsg = (st, x) => MSG[st][2].replace(/\{nome\}/g, String(x.nome || '').split(' ')[0]);

  // Checklist de lançamento (janeiro). Guardada neste aparelho (localStorage).
  const CHECK = [
    ['pagina', 'Página /pt no ar', 'beauty.duotechsistem.com.br/pt'],
    ['pixel', 'Pixel da Meta com aviso de cookies na /pt', 'Mandar o número do Pixel ao Claude'],
    ['fotos', 'Fotos reais para o studio de demonstração', '1 da profissional + 6 a 8 de serviços, com autorização assinada'],
    ['demo', 'Studio de demonstração de Portugal (em euro e MB WAY)', 'Criar em Studios e escolher País: Portugal'],
    ['videos', 'Vídeos e arte do anúncio no português de Portugal', '2 vídeos + 1 arte'],
    ['campanha', 'Campanha de Leads publicada (10 € por dia, 14 dias)', 'Lisboa, Porto, Setúbal, Braga e Faro'],
    ['grupos', 'Divulgar em grupos de profissionais de beleza em Portugal', 'Respeitar as regras de cada grupo'],
    ['stripe', 'Cobrança em euro (Stripe) e conversa com o contador', 'Antes de passar pilotos a clientes'],
  ];
  const lerCheck = () => { try { return JSON.parse(localStorage.getItem('crm_pt_check') || '{}'); } catch (e) { return {}; } };
  const gravarCheck = (o) => { try { localStorage.setItem('crm_pt_check', JSON.stringify(o)); } catch (e) {} };

  let aba = 'funil', exemplos = false, ctx = {};

  const hoje = () => D.hojeISO ? D.hojeISO() : new Date().toLocaleDateString('en-CA');
  const diasDesde = (t) => Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 864e5));
  const origemTxt = (o) => { const r = String(o || '').replace(/^portugal:?/, ''); return r ? r.replace(/[-_]/g, ' ') : 'página /pt'; };
  const areasTxt = (a) => String(a || '').split(',').map(s => s.trim()).filter(Boolean);

  // Exemplos só para ver a tela (marcados EXEMPLO, nunca gravados).
  function dadosExemplo() {
    const h = Date.now(), d = (n) => new Date(h - n * 864e5).toISOString();
    const f = (n) => new Date(h + n * 864e5).toLocaleDateString('en-CA');
    return [
      { id: 'ex1', nome: 'Ana EXEMPLO', whatsapp: '351910000001', cidade: 'Lisboa', area: 'unhas', origem: 'portugal:meta-ads', status: 'nova', criado_em: d(0), _ex: true },
      { id: 'ex2', nome: 'Bruna EXEMPLO', whatsapp: '351910000002', cidade: 'Porto', area: 'cilios, sobrancelha', instagram: 'exemplo', origem: 'portugal:meta-ads', status: 'nova', criado_em: d(1), _ex: true },
      { id: 'ex3', nome: 'Carla EXEMPLO', whatsapp: '351910000003', cidade: 'Braga', area: 'sobrancelha', origem: 'portugal:grupo', status: 'contatada', proximo_contato: f(-1), obs: 'Respondeu, quer ver à noite', criado_em: d(3), _ex: true },
      { id: 'ex4', nome: 'Daniela EXEMPLO', whatsapp: '351910000004', cidade: 'Setúbal', area: 'cilios', origem: 'portugal:meta-ads', status: 'demonstracao', proximo_contato: f(0), obs: 'Demo hoje 19h', criado_em: d(4), _ex: true },
      { id: 'ex5', nome: 'Eduarda EXEMPLO', whatsapp: '351910000005', cidade: 'Lisboa', area: 'unhas, estetica', origem: 'portugal:instagram', status: 'teste', proximo_contato: f(2), criado_em: d(9), _ex: true },
      { id: 'ex6', nome: 'Fabiana EXEMPLO', whatsapp: '351910000006', cidade: 'Faro', area: 'cabelo', origem: 'portugal:meta-ads', status: 'perdida', obs: 'Já usa outro sistema', criado_em: d(12), _ex: true },
    ];
  }

  async function render(box, c) {
    ctx = c || {};
    box.innerHTML = '<div class="esqueleto" style="height:320px"></div>';
    const [rl, rc] = await Promise.all([
      sb.from('leads').select('*').like('origem', 'portugal%').order('criado_em', { ascending: false }).limit(1000),
      sb.from('plataforma_config').select('pt_investimento, pt_meta_pilotos').eq('id', 1).maybeSingle(),
    ]);
    if (rl.error) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(rl.error))}<br><small>Rodou o atualizacao-1.63.sql?</small></div>`; return; }
    const cfg = rc.data || { pt_investimento: 0, pt_meta_pilotos: 10 };
    const reais = rl.data || [];
    const l = exemplos && !reais.length ? dadosExemplo() : reais;
    desenhar(box, l, cfg, reais.length);
  }

  function desenhar(box, l, cfg, nReais) {
    const cont = (st) => l.filter(x => x.status === st).length;
    const h = hoje();
    const paraHoje = l.filter(x => !['assinou', 'perdida'].includes(x.status) && (x.status === 'nova' || (x.proximo_contato && x.proximo_contato <= h)));
    const pilotos = cont('teste') + cont('assinou');
    const meta = Math.max(1, Number(cfg.pt_meta_pilotos) || 10);
    const pct = Math.min(100, Math.round(pilotos / meta * 100));
    const invest = Number(cfg.pt_investimento) || 0;
    const deAnuncio = l.filter(x => /meta|ads|facebook|instagram-ads/i.test(x.origem || '')).length;
    const cpl = invest > 0 && deAnuncio ? invest / deAnuncio : null;
    const eur = (v) => Number(v).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

    box.innerHTML = `
      <div class="pt-topo">
        <div style="min-width:0">
          <span class="pt-selo"><span class="pt-bandeira"></span>Portugal · lista de espera</span>
          <h2>Primeiras profissionais em Portugal</h2>
          <p>Quem se inscreve em /pt aparece aqui. Chame em até 24 horas, marque a demonstração e transforme em piloto.</p>
          <div class="pt-link"><code>${esc(LINK)}</code><button class="btn btn-sm" id="ptCopiar"><i class="bi bi-clipboard me-1"></i>Copiar link do anúncio</button></div>
        </div>
        <div class="pt-meta">
          <div class="anel" style="background:conic-gradient(#C9A45C ${pct * 3.6}deg, rgba(255,255,255,.14) 0)"><div><span><b>${pilotos}</b><small>de ${meta}</small></span></div></div>
          <div class="rot">Meta de pilotos<br>em janeiro</div>
        </div>
      </div>
      ${!nReais ? `<div class="card-db mb-3 d-flex flex-wrap align-items-center gap-2">
        <div class="flex-grow-1 small"><b style="color:var(--plum)">${exemplos ? 'A ver com exemplos (nada é gravado).' : 'Ainda não há inscritas de Portugal.'}</b>
        <span class="muted">${exemplos ? 'Os cartões marcados EXEMPLO servem só para ver como fica.' : 'Quando a campanha começar, elas aparecem aqui sozinhas.'}</span></div>
        <button class="btn btn-soft btn-sm" id="ptExemplos">${exemplos ? 'Esconder exemplos' : 'Ver com exemplos'}</button></div>` : ''}
      <div class="pt-kpis">
        <div class="pt-kpi"><div class="v">${l.length}</div><div class="r">Inscritas na /pt</div></div>
        <div class="pt-kpi ${paraHoje.length ? 'alerta' : ''}"><div class="v">${paraHoje.length}</div><div class="r">Para chamar hoje</div></div>
        <div class="pt-kpi"><div class="v">${cont('demonstracao')}</div><div class="r">Demos marcadas</div></div>
        <div class="pt-kpi"><div class="v">${cont('teste')}</div><div class="r">Pilotos</div></div>
        <div class="pt-kpi ouro"><div class="v">${cont('assinou')}</div><div class="r">Clientes</div></div>
        <div class="pt-kpi"><div class="v">${cpl == null ? '—' : esc(eur(cpl))}</div><div class="r">Custo por inscrita (anúncio)</div>
          <input id="ptInvest" inputmode="decimal" placeholder="Gasto nos anúncios (€)" value="${invest ? esc(String(invest).replace('.', ',')) : ''}" aria-label="Gasto nos anúncios em euros"></div>
      </div>
      <div class="pt-abas" id="ptAbas">
        <button data-a="funil">Funil</button>
        <button data-a="hoje">Hoje${paraHoje.length ? `<span class="n">${paraHoje.length}</span>` : ''}</button>
        <button data-a="mensagens">Mensagens</button>
        <button data-a="numeros">Números</button>
        <button data-a="lancamento">Lançamento</button>
      </div>
      <div id="ptCorpo"></div>`;

    $$('#ptAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    $('#ptAbas').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { aba = b.dataset.a; desenhar(box, l, cfg, nReais); } };
    $('#ptCopiar').onclick = async () => { try { await navigator.clipboard.writeText(LINK); toast('Link copiado!', 'ok'); } catch (e) { toast(LINK, 'info'); } };
    if ($('#ptExemplos')) $('#ptExemplos').onclick = () => { exemplos = !exemplos; render(box, ctx); };
    $('#ptInvest').onchange = async (e) => {
      const v = Math.max(0, Number(String(e.target.value).replace(/\s|€/g, '').replace(',', '.')) || 0);
      const { error } = await sb.from('plataforma_config').update({ pt_investimento: v }).eq('id', 1);
      if (error) return toast(erroPt(error), 'erro');
      cfg.pt_investimento = v; toast('Gasto guardado.', 'ok'); desenhar(box, l, cfg, nReais);
    };

    const corpo = $('#ptCorpo');
    if (aba === 'funil') corpo.innerHTML = `<div class="pt-funil">${ETAPAS.map(([k, n, cor, dica]) => {
      const itens = l.filter(x => x.status === k);
      return `<div class="pt-col" data-col="${k}"><h3><span class="bola" style="background:${cor}"></span>${n}<span class="q">${itens.length}</span></h3>
        <div class="dica">${dica}</div>${itens.map(cartao).join('') || '<div class="pt-vazio-col">Arraste para cá</div>'}</div>`; }).join('')}</div>`;
    if (aba === 'hoje') corpo.innerHTML = paraHoje.length ? `<div class="pt-hoje">${paraHoje.sort((a, b) => (a.proximo_contato || a.criado_em).localeCompare(b.proximo_contato || b.criado_em)).map(x => `
      <div class="item"><div class="q"><b style="color:var(--plum)">${esc(x.nome)}</b> ${x._ex ? '<span class="pt-chip ex">EXEMPLO</span>' : ''}
        <div class="small muted">${esc(NOME[x.status])} · ${esc(foneBonito(x.whatsapp))}${x.cidade ? ' · ' + esc(x.cidade) : ''}${x.proximo_contato && x.proximo_contato < h ? ' · <b style="color:#b03a3a">atrasado desde ' + esc(dataBR(x.proximo_contato)) + '</b>' : ''}</div>
        ${x.obs ? `<div class="small fst-italic">“${esc(x.obs)}”</div>` : ''}</div>
        <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(x.whatsapp, textoMsg(x.status, x))}" data-chamar="${esc(x.id)}"><i class="bi bi-whatsapp me-1"></i>${esc(MSG[x.status][0])}</a></div>`).join('')}</div>`
      : '<div class="card-db vazio"><i class="bi bi-cup-hot"></i>Ninguém para chamar hoje. 🎉</div>';
    if (aba === 'mensagens') corpo.innerHTML = `<div class="pt-msgs">${ETAPAS.map(([k, n]) => `
      <div class="pt-msg"><h4>${esc(MSG[k][0])}</h4><div class="quando">${esc(n)} · ${esc(MSG[k][1])}</div><pre>${esc(MSG[k][2])}</pre>
      <button class="btn btn-soft btn-sm" data-copiar-msg="${k}"><i class="bi bi-clipboard me-1"></i>Copiar</button></div>`).join('')}</div>
      <p class="small muted mt-2">{nome} é trocado pelo primeiro nome quando toca em WhatsApp no cartão.</p>`;
    if (aba === 'numeros') corpo.innerHTML = numeros(l);
    if (aba === 'lancamento') { const ck = lerCheck(); corpo.innerHTML = `<div class="pt-check"><h4>Checklist de janeiro</h4>
      ${CHECK.map(([k, t, s]) => `<label><input type="checkbox" data-ck="${k}" ${ck[k] ? 'checked' : ''}><span>${esc(t)}<small>${esc(s)}</small></span></label>`).join('')}
      <div class="small muted mt-2">Fica guardada neste aparelho.</div></div>`; }

    ligar(box, l, cfg, nReais);
  }

  function cartao(x) {
    const atras = x.proximo_contato && x.proximo_contato < hoje() && !['assinou', 'perdida'].includes(x.status);
    const i = ETAPAS.findIndex(e => e[0] === x.status);
    return `<div class="pt-cartao ${x._ex ? 'exemplo' : ''}" draggable="true" data-id="${esc(x.id)}">
      <div class="d-flex gap-2 align-items-start"><div class="flex-grow-1" style="min-width:0">
        <div class="nome">${esc(x.nome)}</div>
        <div class="sub">${esc(foneBonito(x.whatsapp))}${x.cidade ? ' · ' + esc(x.cidade) : ''}</div></div>
        <span class="sub" title="Dias desde a inscrição">${diasDesde(x.criado_em)}d</span></div>
      <div class="pt-chips">${x._ex ? '<span class="pt-chip ex">EXEMPLO</span>' : ''}
        ${areasTxt(x.area).map(a => `<span class="pt-chip">${esc(AREA[a] || a)}</span>`).join('')}
        <span class="pt-chip origem">${esc(origemTxt(x.origem))}</span>
        ${atras ? '<span class="pt-chip atraso">contacto atrasado</span>' : ''}
        ${x.instagram ? `<a class="pt-chip" href="https://instagram.com/${encodeURIComponent(x.instagram)}" target="_blank" rel="noopener">@${esc(x.instagram)}</a>` : ''}</div>
      <textarea class="form-control form-control-sm" rows="1" placeholder="Anotações" data-obs="${esc(x.id)}">${esc(x.obs || '')}</textarea>
      <div class="linha"><label for="px-${esc(x.id)}">Próximo contacto</label><input type="date" id="px-${esc(x.id)}" data-prox="${esc(x.id)}" value="${esc(x.proximo_contato || '')}"></div>
      <div class="acoes">
        <a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(x.whatsapp, textoMsg(x.status, x))}" data-chamar="${esc(x.id)}"><i class="bi bi-whatsapp"></i> WhatsApp</a>
        ${!x.empresa_id && ['contatada', 'demonstracao'].includes(x.status) ? `<button class="btn btn-rose" data-criar="${esc(x.id)}"><i class="bi bi-shop"></i> Criar espaço</button>` : ''}
        <div class="pt-mover">
          <button title="Etapa anterior" aria-label="Etapa anterior" data-mover="${esc(x.id)}" data-para="${i > 0 ? ETAPAS[i - 1][0] : ''}" ${i <= 0 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i></button>
          <button title="Próxima etapa" aria-label="Próxima etapa" data-mover="${esc(x.id)}" data-para="${i < ETAPAS.length - 1 ? ETAPAS[i + 1][0] : ''}" ${i >= ETAPAS.length - 1 ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button>
        </div></div></div>`;
  }

  function barras(titulo, pares, total) {
    const max = Math.max(1, ...pares.map(p => p[1]));
    return `<div class="pt-barras"><h4>${esc(titulo)}</h4>${pares.length ? pares.map(([n, v, cor]) => `
      <div class="pt-barra"><span class="text-truncate">${esc(n)}</span><div class="trilho"><span style="width:${Math.round(v / max * 100)}%;${cor ? 'background:' + cor : ''}"></span></div><b>${v}</b></div>`).join('') : '<div class="small muted">Sem dados ainda.</div>'}
      ${total != null ? `<div class="small muted mt-1">${esc(total)}</div>` : ''}</div>`;
  }
  function contar(lista, f) { const m = {}; lista.forEach(x => f(x).forEach(k => { m[k] = (m[k] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); }

  function numeros(l) {
    const funil = ETAPAS.slice(0, 5).map(([k, n, cor], i) => [n, l.filter(x => ETAPAS.findIndex(e => e[0] === x.status) >= i && x.status !== 'perdida').length, cor]);
    const conv = l.length ? Math.round((l.filter(x => ['teste', 'assinou'].includes(x.status)).length / l.length) * 100) : 0;
    return `<div class="pt-numeros">
      ${barras('Funil (quantas chegaram a cada etapa)', funil, `${conv}% das inscritas viraram piloto ou cliente`)}
      ${barras('De onde vieram', contar(l, x => [origemTxt(x.origem)]))}
      ${barras('Cidades', contar(l, x => [x.cidade || 'Sem cidade']).slice(0, 8))}
      ${barras('Áreas', contar(l, x => areasTxt(x.area).map(a => AREA[a] || a)))}
    </div>`;
  }

  function ligar(box, l, cfg, nReais) {
    const achar = (id) => l.find(y => String(y.id) === String(id));
    const salvar = async (x, campos) => {
      Object.assign(x, campos);
      if (x._ex) return true;   // exemplo: só na tela
      const { error } = await sb.from('leads').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', x.id);
      if (error) { toast(erroPt(error), 'erro'); return false; }
      return true;
    };
    const mover = async (id, para) => { const x = achar(id); if (!x || !para || x.status === para) return;
      if (await salvar(x, { status: para })) { toast(`${x.nome.split(' ')[0]} → ${NOME[para]}`, 'ok'); desenhar(box, l, cfg, nReais); if (ctx.contar) ctx.contar(); } };

    $$('[data-mover]', box).forEach(b => b.onclick = () => mover(b.dataset.mover, b.dataset.para));
    $$('[data-obs]', box).forEach(t => t.onchange = () => { const x = achar(t.dataset.obs); if (x) salvar(x, { obs: t.value.trim() || null }); });
    $$('[data-prox]', box).forEach(t => t.onchange = async () => { const x = achar(t.dataset.prox); if (x && await salvar(x, { proximo_contato: t.value || null })) toast('Próximo contacto guardado.', 'ok'); });
    $$('[data-chamar]', box).forEach(a => a.addEventListener('click', () => { const x = achar(a.dataset.chamar); if (x && x.status === 'nova') setTimeout(() => mover(x.id, 'contatada'), 300); }));
    $$('[data-criar]', box).forEach(b => b.onclick = () => { const x = achar(b.dataset.criar); if (x._ex) return toast('É um exemplo: com uma inscrita real, abre o formulário já preenchido.', 'info'); if (ctx.abrirNovo) ctx.abrirNovo(x, { pais: 'PT' }); });
    $$('[data-copiar-msg]', box).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(MSG[b.dataset.copiarMsg][2]); toast('Mensagem copiada!', 'ok'); } catch (e) { toast('Selecione o texto para copiar.', 'info'); } });
    $$('[data-ck]', box).forEach(c => c.onchange = () => { const o = lerCheck(); o[c.dataset.ck] = c.checked; gravarCheck(o); });

    // arrastar e soltar entre colunas (computador)
    $$('.pt-cartao', box).forEach(c => c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; }));
    $$('.pt-col', box).forEach(col => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('alvo'); });
      col.addEventListener('dragleave', () => col.classList.remove('alvo'));
      col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('alvo'); mover(e.dataTransfer.getData('text/plain'), col.dataset.col); });
    });
  }

  return { render };
})();
