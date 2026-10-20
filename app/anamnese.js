/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a FICHA DE ANAMNESE: o questionário de saúde que a cliente responde
 * ANTES do procedimento (alergias, gravidez, medicamentos, problemas de
 * pele ou nos olhos...), mais um termo de consentimento que ela assina com
 * o dedo na tela do celular ou tablet.
 *
 * Por que isso importa?
 *   - SEGURANÇA: uma cliente alérgica à cola de cílios ou que usa Roacutan
 *     pode ter uma reação séria. Perguntar antes evita o problema.
 *   - PROTEÇÃO DA PROFISSIONAL: o termo assinado mostra que a cliente
 *     informou a saúde dela e foi avisada dos riscos.
 *   - AVISO AUTOMÁTICO: se ela marca "sim" em alergia, isso vai para o
 *     campo de alergias da cliente e aparece como alerta nos atendimentos.
 *
 * Em qual tela aparece: na ficha da cliente (tela Clientes), aba
 * "Anamnese". app/clientes.js usa ANAMNESE.daCliente (buscar), .lista
 * (desenhar a lista), .ligarLista (ligar os cliques) e .nova (nova ficha).
 *
 * Banco: tabela "anamneses" (modelo, respostas, assinatura, datas) e
 * atualiza "clientes.alergias". A assinatura é guardada como imagem DENTRO
 * do registro (texto "data:image/png;base64,..."), e não na pasta pública
 * de fotos, para ninguém conseguir abrir pelo link: é um dado sensível.
 *
 * Como se registra: window.ANAMNESE = { daCliente, lista, ligarLista,
 * nova, ver }.
 *
 * Mapa das seções:
 *   1. COMUNS e MODELOS: as perguntas de cada tipo de procedimento
 *   2. TERMO: o texto do consentimento
 *   3. garantirModal / daCliente: ajudantes
 *   4. lista / ligarLista: a aba "Anamnese" da ficha da cliente
 *   5. nova(): preencher e assinar uma ficha nova
 *   6. ver() / imprimir(): ver uma ficha salva e imprimir/gerar PDF
 *   7. quadroAssinatura(): o "papel" onde ela assina com o dedo
 */

// "(1.10)" abaixo é a versão do sistema em que a anamnese nasceu.
// =====================================================================
//  Ficha de anamnese — perguntas por tipo de procedimento, termo de
//  consentimento e assinatura da cliente com o dedo na tela.   (1.10)
//  A assinatura fica salva no banco (não vai para a pasta pública de fotos).
// =====================================================================
// IIFE: o "cômodo fechado" (veja js/base.js).
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando } = D;
  // pn = primeiro nome. Ex.: pn('Ana Souza') -> 'Ana'.
  const pn = (n) => (n || '').split(' ')[0];

  // ---------- 1. As perguntas ----------
  // Cada pergunta é uma pequena lista: [tipo, pergunta, detalhe, marca]
  //   tipo    -> 'sn' (Sim/Não) ou 'texto' (campo livre)
  //   detalhe -> se existir, quando ela responde "Sim" aparece um campo
  //              pedindo mais (ex.: "Qual?")
  //   marca   -> 'alergia' quando o "Sim" deve virar alerta de alergia
  // COMUNS = perguntas que entram em TODOS os modelos.
  // perguntas "sim/não" (com detalhe quando sim) e campos de texto
  const COMUNS = [
    ['sn', 'Tem alergia a algum produto, cosmético ou medicamento?', 'Qual?', 'alergia'],
    ['sn', 'Está grávida ou amamentando?'],
    ['sn', 'Faz algum tratamento médico ou usa medicação contínua?', 'Qual?'],
    ['sn', 'Tem alguma doença de pele (dermatite, psoríase, rosácea)?', 'Qual?'],
  ];
  // MODELOS = um questionário por procedimento. [...COMUNS, ...] significa
  // "todas as perguntas comuns e, depois, estas aqui". Cada área tem as
  // perguntas dos riscos dela. Ex.: nos cílios, lentes de contato e
  // conjuntivite; nos lábios, herpes e anticoagulante (sangramento).
  const MODELOS = {
    cilios: { nome: 'Cílios (extensão / lash lifting)', perguntas: [...COMUNS,
      ['sn', 'Usa lentes de contato?'],
      ['sn', 'Tem ou teve conjuntivite, blefarite ou outro problema nos olhos recentemente?', 'Qual e quando?'],
      ['sn', 'Fez cirurgia nos olhos nos últimos 6 meses?'],
      ['sn', 'Tem sensibilidade ou lacrimeja com facilidade?'],
      ['sn', 'Já teve reação a cola, adesivo ou fita?', 'O que aconteceu?', 'alergia'],
      ['texto', 'Efeito desejado (natural, volume, gatinho...)']] },
    sobrancelha: { nome: 'Sobrancelhas (design / henna / lamination)', perguntas: [...COMUNS,
      ['sn', 'Já teve reação à henna ou tintura?', 'O que aconteceu?', 'alergia'],
      ['sn', 'Usa ácidos ou retinoides no rosto (ex.: ácido retinoico, Roacutan)?', 'Qual?'],
      ['sn', 'Fez micropigmentação ou procedimento na região?', 'Quando?'],
      ['sn', 'Tem queloide ou cicatriza com dificuldade?'],
      ['texto', 'Formato desejado / observações']] },
    labios: { nome: 'Lábios (lip / preenchimento / hidratação)', perguntas: [...COMUNS,
      ['sn', 'Tem herpes labial ou teve crise recente?', 'Quando foi a última?'],
      ['sn', 'Fez preenchimento ou procedimento nos lábios antes?', 'Quando e qual produto?'],
      ['sn', 'Tem diabetes, problema de coagulação ou doença autoimune?', 'Qual?'],
      ['sn', 'Usa anticoagulante ou anti-inflamatório?', 'Qual?'],
      ['texto', 'Resultado desejado']] },
    geral: { nome: 'Geral', perguntas: [...COMUNS,
      ['sn', 'Já teve reação em algum procedimento estético?', 'O que aconteceu?', 'alergia'],
      ['texto', 'Observações']] },
  };
  // ---------- 2. O termo ----------
  // TERMO(studio): o texto de consentimento com o nome do studio dentro.
  // É salvo junto com a ficha, para ficar registrado o texto EXATO que ela
  // aceitou, mesmo que o texto mude numa versão futura do sistema.
  const TERMO = (studio) => `Declaro que as informações acima são verdadeiras e que fui informada sobre o procedimento, os cuidados antes e depois e os possíveis riscos. ` +
    `Autorizo o ${studio} a realizar o procedimento e me comprometo a avisar se houver qualquer mudança no meu estado de saúde.`;

  // ---------- 3. Ajudantes ----------
  // garantirModal(id, html, tamanho): cria a moldura da janela com esse id
  // se ainda não existir e coloca o conteúdo html dentro. tamanho pode ser
  // 'modal-lg' (janela larga). Mesma ideia de app/espera.js, mas reutilizável.
  function garantirModal(id, html, tamanho = '') {
    if (!$('#' + id)) document.body.insertAdjacentHTML('beforeend', `<div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable ${tamanho}"></div></div>`);
    $(`#${id} .modal-dialog`).innerHTML = html;
  }

  // daCliente(clienteId): BUSCA as fichas da cliente, da mais nova para a
  // mais velha. Devolve uma lista. Ex.: [{ id, modelo: 'cilios',
  // assinado_em: '2026-10-20T14:03...', criado_em: '...' }]
  async function daCliente(clienteId) {
    const { data, error } = await sb.from('anamneses').select('id, modelo, assinado_em, criado_em').eq('cliente_id', clienteId).order('criado_em', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  // ---------- 4. A aba "Anamnese" ----------
  // lista(fichas): recebe a lista de daCliente() e DEVOLVE o HTML (texto),
  // sem colocar na tela: quem coloca é o clientes.js. Sem fichas, um recado
  // lembrando de preencher antes do primeiro procedimento. Com fichas, um
  // botão por ficha com o nome do modelo, a data e o selo "Assinada".
  // ---------- aba "Anamnese" da ficha ----------
  function lista(fichas) {
    if (!fichas.length) return '<div class="vazio py-2"><i class="bi bi-clipboard2-pulse"></i>Nenhuma ficha ainda. Preencha antes do primeiro procedimento, com a assinatura dela.</div>';
    return `<div class="lista">${fichas.map(f => `
      <button class="item border-0 text-start w-100" data-anam="${f.id}">
        <i class="bi bi-clipboard2-pulse fs-4" style="color:var(--rose)"></i>
        <div class="corpo"><div class="t">${esc((MODELOS[f.modelo] || MODELOS.geral).nome)}</div><div class="s">${D.dataBR(f.criado_em)}</div></div>
        ${f.assinado_em ? '<span class="selo concluido"><i class="bi bi-pen"></i>Assinada</span>' : '<span class="selo agendado">Sem assinatura</span>'}
      </button>`).join('')}</div>`;
  }
  // ligarLista(box, app, c): depois que o HTML está na tela, liga o clique
  // de cada ficha para abrir ver(). Separar "montar" de "ligar" é o mesmo
  // padrão de sempre (veja app/espera.js).
  function ligarLista(box, app, c) {
    $$('[data-anam]', box).forEach(b => b.onclick = () => ver(app, c, b.dataset.anam));
  }

  // ---------- 5. Nova ficha ----------
  // nova(app, c, depois): abre a janela para preencher e assinar.
  //   c = a cliente; depois = função a rodar quando salvar (ex.: reabrir a
  //   ficha da cliente para aparecer a anamnese nova).
  // O modelo começa em 'geral'.
  // ---------- nova ficha ----------
  function nova(app, c, depois) {
    let modelo = 'geral';
    // MONTAR: o formulário (template literal), com os botões de procedimento
    // (Cílios, Sobrancelhas, Lábios, Geral), a área das perguntas
    // (#anPerguntas, preenchida por desenharPerguntas), o termo, o botão
    // "Limpar" e o <canvas> (um quadro de desenho) para a assinatura.
    garantirModal('mAnam', `
      <form class="modal-content" id="fAnam">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-clipboard2-pulse me-1" style="color:var(--rose)"></i>Anamnese · ${esc(pn(c.nome))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <label class="form-label">Procedimento</label>
          <div class="formas mb-3" id="anModelos" style="grid-template-columns:repeat(4,1fr)">${Object.entries(MODELOS).map(([k, m]) =>
            `<button type="button" data-m="${k}" class="${k === modelo ? 'ativo' : ''}"><i class="bi ${{ cilios: 'bi-eye', sobrancelha: 'bi-brush', labios: 'bi-emoji-kiss', geral: 'bi-clipboard2' }[k]}"></i>${m.nome.split(' (')[0]}</button>`).join('')}</div>
          <div id="anPerguntas"></div>
          <div class="termo mt-3"><div class="small fw-600 mb-1" style="color:var(--plum)">Termo de consentimento</div><div class="small" id="anTermo">${esc(TERMO(app.empresa.nome))}</div></div>
          <div class="d-flex justify-content-between align-items-end mt-3 mb-1"><label class="form-label mb-0">Assinatura de ${esc(c.nome)}</label>
            <button type="button" class="btn btn-link btn-sm text-decoration-none p-0" id="anLimpar">Limpar</button></div>
          <canvas id="anAssin" class="assinatura"></canvas>
          <div class="muted small mt-1">Peça para a cliente assinar com o dedo.</div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="anSalvar"><i class="bi bi-pen me-1"></i>Salvar ficha</button></div>
      </form>`, 'modal-lg');

    // desenharPerguntas(): escreve as perguntas do modelo escolhido.
    //   Cada pergunta Sim/Não vira um par de botões de rádio (só um pode ficar
    //   marcado), com "Não" já marcado. O nome q0, q1, q2... usa a posição (i)
    //   da pergunta, para depois sabermos qual resposta é de qual pergunta.
    //   Perguntas de texto viram um campo (id q0t, q1t...).
    const desenharPerguntas = () => {
      $('#anPerguntas').innerHTML = MODELOS[modelo].perguntas.map(([tipo, p, det], i) => tipo === 'sn' ? `
        <div class="anam-q">
          <div class="flex-grow-1">${esc(p)}</div>
          <div class="btn-group btn-group-sm" role="group">
            <input type="radio" class="btn-check" name="q${i}" id="q${i}n" value="nao" checked><label class="btn btn-outline-secondary" for="q${i}n">Não</label>
            <input type="radio" class="btn-check" name="q${i}" id="q${i}s" value="sim"><label class="btn btn-outline-danger" for="q${i}s">Sim</label>
          </div>
          ${det ? `<input class="form-control form-control-sm mt-1 d-none w-100" id="q${i}d" maxlength="200" placeholder="${esc(det)}">` : ''}
        </div>` : `
        <div class="mt-2"><label class="form-label small mb-1">${esc(p)}</label><input class="form-control form-control-sm" id="q${i}t" maxlength="300"></div>`).join('');
      // Ao marcar "Sim", mostra o campo de detalhe (id q0d, q1d...); ao marcar
      // "Não", esconde de novo (classe d-none = escondido).
      $$('#anPerguntas input[type=radio]').forEach(r => r.onchange = () => {
        const d = $('#' + r.name + 'd'); if (d) d.classList.toggle('d-none', r.value !== 'sim' || !r.checked);
      });
    };
    // Tocar num procedimento troca o modelo, acende o botão e redesenha as
    // perguntas.
    $('#anModelos').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; modelo = b.dataset.m;
      $$('#anModelos button').forEach(x => x.classList.toggle('ativo', x === b)); desenharPerguntas();
    };
    desenharPerguntas();

    // O quadro de assinatura só pode ser preparado DEPOIS que a janela
    // aparece (evento 'shown.bs.modal'), porque antes disso o canvas tem
    // tamanho zero na tela e a assinatura sairia torta.
    const m = bootstrap.Modal.getOrCreateInstance('#mAnam');
    let assin = null;
    $('#mAnam').addEventListener('shown.bs.modal', () => { assin = quadroAssinatura($('#anAssin')); $('#anLimpar').onclick = () => assin.limpar(); }, { once: true });

    // SALVAR (onsubmit = quando o formulário é enviado).
    // preventDefault() impede o navegador de recarregar a página, que é o
    // comportamento padrão de um formulário.
    $('#fAnam').onsubmit = async (ev) => {
      ev.preventDefault();
      // Sem assinatura, não salva.
      if (!assin || assin.vazio()) return toast('Falta a assinatura da cliente.', 'erro');
      // Lê as respostas na mesma ordem das perguntas. Cada uma vira:
      //   Sim/Não -> { p: pergunta, r: 'sim' ou 'nao', obs: detalhe, alergia }
      //   texto   -> { p: pergunta, r: o que ela escreveu, texto: true }
      // A vírgula dupla em [tipo, p, , marca] pula o 3º item (o detalhe).
      // Guardar o TEXTO da pergunta (e não só o número) garante que a ficha
      // antiga continua legível mesmo se as perguntas mudarem.
      const perguntas = MODELOS[modelo].perguntas.map(([tipo, p, , marca], i) => tipo === 'sn'
        ? { p, r: $(`input[name=q${i}]:checked`).value, obs: ($('#q' + i + 'd') || {}).value?.trim() || null, alergia: marca === 'alergia' || undefined }
        : { p, r: $('#q' + i + 't').value.trim() || null, texto: true });
      const btn = $('#anSalvar'); carregando(btn, true, 'Salvando...');
      // Grava a ficha: respostas, o termo aceito, o nome dela, a assinatura
      // (assin.imagem() = a figura em texto base64) e a hora da assinatura.
      const { error } = await sb.from('anamneses').insert({
        empresa_id: app.empresa.id, cliente_id: c.id, modelo,
        respostas: { perguntas, termo: TERMO(app.empresa.nome), nome: c.nome },
        assinatura_url: assin.imagem(), assinado_em: new Date().toISOString(),
      });
      if (error) { carregando(btn, false); return toast(erroPt(error), 'erro'); }
      // Por quê? Assim a alergia aparece em destaque na cliente e nos próximos
      // agendamentos, sem a profissional precisar abrir a anamnese.
      // Ex.: ela respondeu "Sim, alergia a cola" -> o campo alergias da cliente
      // ganha "cola". Se já estava escrito lá, não repete. O texto final é
      // limitado a 200 letras e as alergias são separadas por " · ".
      // alergia marcada como "sim": guarda também no aviso de alergias da cliente
      const alergias = perguntas.filter(q => q.alergia && q.r === 'sim').map(q => q.obs || q.p.replace('?', ''));
      if (alergias.length) {
        const atual = c.alergias || '', nova = alergias.filter(a => !atual.toLowerCase().includes(a.toLowerCase()));
        if (nova.length) await sb.from('clientes').update({ alergias: [atual, ...nova].filter(Boolean).join(' · ').slice(0, 200) }).eq('id', c.id);
      }
      carregando(btn, false); m.hide(); toast('Ficha assinada e salva! ✍️', 'ok');
      depois && depois();
    };
    m.show();
  }

  // ---------- ver / imprimir ----------
  // ---------- 6. Ver / imprimir ----------
  // ver(app, c, id): busca UMA ficha (.single() = "espero exatamente uma")
  // e mostra as respostas, o termo e a assinatura.
  async function ver(app, c, id) {
    const { data: f, error } = await sb.from('anamneses').select('*').eq('id', id).single();
    if (error) return toast(erroPt(error), 'erro');
    const r = f.respostas || {};
    // corpo = o HTML das respostas (o "Sim" aparece em vermelho, para chamar
    // a atenção). A assinatura só é mostrada se for mesmo uma imagem PNG em
    // base64 (o teste /^data:image\/png;base64,/ é uma "expressão regular",
    // um molde de texto). Proteção extra: nada estranho entra no <img>.
    const corpo = `
      <div class="small muted mb-2">${esc((MODELOS[f.modelo] || MODELOS.geral).nome)} · preenchida em ${D.dataBR(f.criado_em)}</div>
      <div class="lista">${(r.perguntas || []).map(q => `
        <div class="item"><div class="corpo"><div class="s" style="white-space:normal">${esc(q.p)}</div>
          <div class="t" style="white-space:normal">${q.texto ? esc(q.r || '—') : (q.r === 'sim' ? '<b class="text-danger">Sim</b>' : 'Não')}${q.obs ? ` · ${esc(q.obs)}` : ''}</div></div></div>`).join('')}</div>
      <div class="termo mt-3 small">${esc(r.termo || '')}</div>
      ${f.assinatura_url && /^data:image\/png;base64,/.test(f.assinatura_url) ? `<div class="text-center mt-2"><img src="${f.assinatura_url}" alt="Assinatura" style="max-width:100%;height:110px;object-fit:contain">
        <div class="small muted border-top pt-1">${esc(r.nome || c.nome)} · ${new Date(f.assinado_em).toLocaleString('pt-BR')}</div></div>` : ''}`;
    // Coloca o corpo dentro da janela, com o botão Imprimir / PDF.
    garantirModal('mAnamVer', `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">Anamnese · ${esc(c.nome)}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">${corpo}</div>
        <div class="modal-footer"><button class="btn btn-soft" id="anImprimir"><i class="bi bi-printer me-1"></i>Imprimir / PDF</button></div>
      </div>`, 'modal-lg');
    // O mesmo corpo é reaproveitado na impressão, com o nome do studio no topo.
    $('#anImprimir').onclick = () => imprimir(`<h2>${esc(app.empresa.nome)}</h2><h3>Ficha de anamnese · ${esc(c.nome)}</h3>${corpo}`);
    bootstrap.Modal.getOrCreateInstance('#mAnamVer').show();
  }

  // imprimir(html): imprime só a ficha, e não a tela toda.
  //   Como: coloca o html numa área especial (#areaImpressao) e liga a
  //   classe "imprimindo" no body; o CSS esconde todo o resto nesse modo.
  //   Depois da impressão (evento 'afterprint'), desfaz tudo.
  //   No celular, "imprimir" permite salvar como PDF.
  //   O setTimeout de 50 ms dá tempo para a tela se arrumar antes.
  function imprimir(html) {
    let area = $('#areaImpressao');
    if (!area) { document.body.insertAdjacentHTML('beforeend', '<div id="areaImpressao"></div>'); area = $('#areaImpressao'); }
    area.innerHTML = html;
    document.body.classList.add('imprimindo');
    const fim = () => { document.body.classList.remove('imprimindo'); area.innerHTML = ''; window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    setTimeout(() => window.print(), 50);
  }

  // quadroAssinatura(cv): transforma o <canvas> num papel de assinar.
  //   Devolve { vazio(), limpar(), imagem() }.
  // escala: telas de celular têm mais pontinhos (pixels) por espaço; sem
  // isso a assinatura fica borrada. Depois definimos a "caneta": espessura
  // 2,2, pontas redondas e cor escura.
  // ---------- quadro de assinatura (dedo, caneta ou mouse) ----------
  function quadroAssinatura(cv) {
    const escala = window.devicePixelRatio || 1;
    cv.width = cv.clientWidth * escala; cv.height = cv.clientHeight * escala;
    const ctx = cv.getContext('2d');
    ctx.scale(escala, escala); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2b1a24';
    // desenhando = o dedo está encostado? tracos = quantos pedacinhos de
    // linha foram feitos. ponto(e) = posição do dedo dentro do quadro.
    // "pointer" funciona igual para dedo, caneta e mouse:
    //   pointerdown = encostou (começa a linha), pointermove = arrastou
    //   (continua a linha), pointerup/cancel = levantou (para).
    let desenhando = false, tracos = 0;
    const ponto = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.onpointerdown = (e) => { desenhando = true; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...ponto(e)); };
    cv.onpointermove = (e) => { if (!desenhando) return; ctx.lineTo(...ponto(e)); ctx.stroke(); tracos++; };
    cv.onpointerup = cv.onpointercancel = () => { desenhando = false; };
    // vazio(): menos de 5 pedacinhos = só um toque sem querer, não conta como
    // assinatura. imagem(): a figura do quadro como texto PNG em base64.
    return {
      vazio: () => tracos < 5,
      limpar: () => { ctx.clearRect(0, 0, cv.width, cv.height); tracos = 0; },
      imagem: () => cv.toDataURL('image/png'),
    };
  }

  // Publica as funções para o clientes.js usar.
  window.ANAMNESE = { daCliente, lista, ligarLista, nova, ver };
})();
