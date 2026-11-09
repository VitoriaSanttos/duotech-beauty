/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "WhatsApp" do painel (/app, endereço #whatsapp). Ela tem 4 abas:
 *
 * 1. Para enviar hoje: a lista das mensagens do dia (lembrete de amanhã,
 *    pós-atendimento, aniversário, hora de voltar, confirmação). Em TODOS os
 *    planos funciona com "1 toque": o botão Enviar abre o WhatsApp do
 *    celular com o texto pronto, e a profissional só aperta a setinha.
 * 2. Modelos: os textos de cada tipo de mensagem, com lacunas como {nome}.
 * 3. Automático (plano Diamante): conecta o WhatsApp do studio lendo um
 *    QR Code e as mensagens passam a sair SOZINHAS, sem tocar em nada.
 * 4. Assistente IA (plano Diamante): uma IA que responde as clientes no
 *    WhatsApp do studio (preços, horários livres, link para agendar).
 *
 * O que ele usa do banco e do servidor:
 * - rpc mensagens_pendentes: função SQL que monta a fila do dia, já com o
 *   texto pronto (lacunas trocadas pelos dados da cliente).
 * - rpc registrar_envio: anota que uma mensagem foi enviada ou pulada, para
 *   ela não aparecer de novo (tabela whatsapp_log).
 * - rpc criar_vale: cria o vale-presente de aniversário.
 * - tabela plataforma_config (coluna pro_liberado): a DuoTech liga/desliga
 *   os recursos do Diamante para todo mundo de uma vez ("em breve").
 * - tabela whatsapp_log: histórico dos envios automáticos.
 * - tabela ia_conversas: as conversas que a IA teve com as clientes.
 * - funções do servidor (Edge Functions, pasta supabase/functions):
 *   "whatsapp" (fala com a Evolution API: status, conectar, teste,
 *   desconectar, ia_webhook) e "whatsapp-ia" (simula a assistente).
 * - empresa.mensagens, empresa.whatsapp_auto, empresa.ia_ativo... são
 *   colunas do studio, gravadas com APP.salvarEmpresa (app/app.js).
 *
 * Como se registra: no começo, window.PAGINAS_APP.whatsapp = { titulo, fn }.
 * O app/app.js junta todas as PAGINAS_APP e, quando o endereço vira
 * #whatsapp, chama pagina(caixa, APP).
 *
 * Mapa das seções:
 * - TIPOS e VARS ........ tipos de mensagem e lacunas permitidas
 * - pagina() / abrir() .. desenha as abas e troca de uma para outra
 * - hoje() .............. "Para enviar hoje"
 * - modelos() ........... "Modelos"
 * - auto() .............. "Automático" (Evolution API)
 * - ia() ................ "Assistente IA" no WhatsApp
 */
// =====================================================================
//  WhatsApp — mensagens do dia (1 toque), modelos e automático (Diamante)
// =====================================================================
// IIFE: tudo aqui dentro fica fechado neste arquivo (veja js/base.js).
(function () {
  // D = ferramentas comuns de js/base.js. Destaques desta tela:
  // linkWa (monta o link wa.me que abre o WhatsApp com o texto), foneBonito
  // (mostra (11) 98888-7777), funcao (chama uma função do servidor) e
  // MODELOS (os textos padrão de cada mensagem).
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, linkWa, foneBonito, funcao, MODELOS } = D;

  // Registra esta tela: quando o endereço for #whatsapp, o app/app.js
  // mostra o título "WhatsApp" e chama a função pagina deste arquivo.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.whatsapp = { titulo: 'WhatsApp', fn: pagina };

  // TIPOS: cada tipo de mensagem e seus dados, numa lista de 4 itens:
  // [nome que aparece, ícone, cor, quando a mensagem é enviada].
  // Ex.: TIPOS.lembrete[0] é 'Lembrete (véspera)'.
  // A chave (confirmacao, lembrete...) é a mesma usada no banco.
  const TIPOS = {
    confirmacao: ['Confirmação', 'bi-check2-circle', '#6B8F71', 'Assim que a cliente agenda'],
    lembrete: ['Lembrete (véspera)', 'bi-alarm', '#D9922E', 'No dia anterior ao horário'],
    lembrete_dia: ['Lembrete do dia', 'bi-clock', '#C07B5E', '1 a 3 horas antes (só no automático)'],
    pos: ['Pós-atendimento', 'bi-heart', '#B76E79', 'Depois do atendimento concluído'],
    aniversario: ['Aniversário', 'bi-balloon-heart', '#C9A45C', 'No dia do aniversário (com vale, se ligado)'],
    retorno: ['Hora de voltar', 'bi-arrow-repeat', '#8E6C8A', 'Quando passa o prazo de retorno do serviço'],
  };
  // VARS: as "lacunas" que a profissional pode usar nos modelos.
  // Antes de enviar, o banco troca cada uma pelo dado real. Exemplo:
  // "Oi, {nome}! Seu {servico} é {dia} às {hora}"
  // vira "Oi, Ana! Seu Design de sobrancelha é sábado às 14:00".
  // Por que lacunas? Assim a profissional escreve o texto UMA vez, do jeito
  // dela, e ele serve para todas as clientes. {vale} é especial: só no
  // aniversário, vira o vale-presente. {confirmar} (1.48) vira o link para a
  // cliente confirmar o horário (só enquanto ele está "agendado").
  const VARS = ['{nome}', '{servico}', '{dia}', '{data}', '{hora}', '{studio}', '{link}', '{confirmar}', '{instagram}', '{endereco}', '{vale}'];

  // Variáveis da tela: APP (o app logado), aba (qual aba está aberta,
  // começa em 'hoje') e poll (o "relógio" que confere a conexão do QR Code).
  let APP, aba = 'hoje', poll = null;

  // pagina(box, app): desenha a barra de abas e abre a aba atual.
  // Recebe a caixa da tela e o APP. Devolve uma função de "limpeza" (veja abaixo).
  // O selo "Diamante" aparece nas abas Automático e Assistente IA quando o plano
  // do studio não tem o recurso 'whatsapp_auto' (APP.temRecurso responde isso).
  async function pagina(box, app) {
    APP = app;
    box.innerHTML = `
      <div class="abas" id="waAbas">
        <button data-a="hoje"><i class="bi bi-send me-1"></i>Para enviar hoje</button>
        <button data-a="modelos"><i class="bi bi-chat-text me-1"></i>Modelos</button>
        <button data-a="auto"><i class="bi bi-robot me-1"></i>Automático${APP.temRecurso('whatsapp_auto') ? '' : ' <span class="selo diamante ms-1">Diamante</span>'}</button>
        <button data-a="ia"><i class="bi bi-stars me-1"></i>Assistente IA${APP.temRecurso('whatsapp_auto') ? '' : ' <span class="selo diamante ms-1">Diamante</span>'}</button>
      </div>
      <div id="waConteudo"></div>`;
    // Um único clique na barra inteira: closest('button') descobre em qual
    // botão tocou; o data-a do botão diz qual aba abrir.
    $('#waAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; abrir(); } };
    await abrir();
    // A função devolvida roda quando a pessoa sai da tela: para o relógio do
    // QR Code (clearInterval), para ele não ficar perguntando ao servidor à toa.
    return () => clearInterval(poll);
  }

  // abrir(): marca a aba ativa, mostra um "esqueleto" (cinza piscando enquanto
  // carrega) e chama a função da aba escolhida.
  async function abrir() {
    clearInterval(poll);
    $$('#waAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    const c = $('#waConteudo');
    c.innerHTML = '<div class="esqueleto" style="height:240px"></div>';
    // { hoje, modelos, auto, ia }[aba] é um "cardápio": pega no objeto a função
    // com o nome da aba (ex.: aba = 'auto' -> função auto) e chama passando a
    // caixa c. Se der erro (sem internet, por ex.), mostra a mensagem no lugar.
    try { await ({ hoje, modelos, auto, ia }[aba])(c); }
    catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  PARA ENVIAR HOJE (1 toque)
  // =================================================================
  // hoje(c): aba "Para enviar hoje".
  // Recebe a caixa c. Busca a fila no banco e desenha um cartão por mensagem,
  // com o texto editável e os botões Enviar e Pular.
  async function hoje(c) {
    // rpc mensagens_pendentes: a função SQL monta a fila. p_auto:false = a lista
    // para o envio manual; p_link = o link de agendamento do studio (vai em {link}).
    // Cada item tem: tipo, chave (identidade única da mensagem), cliente_id, nome,
    // telefone, texto (já com as lacunas trocadas) e quando.
    const { data: fila, error } = await sb.rpc('mensagens_pendentes', { eid: APP.empresa.id, p_auto: false, p_link: APP.linkAgendamento() });
    if (error) throw error;
    // autoLigado: o studio ligou o automático E o plano permite. Só muda o
    // recado do topo (as mensagens saem sozinhas entre 8h e 20h).
    const autoLigado = APP.empresa.whatsapp_auto && APP.temRecurso('whatsapp_auto');
    // va = configuração do vale de aniversário do studio (ou {} se não tiver).
    const va = APP.empresa.vale_aniversario || {};
    // Desenha o recado do topo e os cartões. Detalhes:
    // - no aniversário, a lacuna {vale} vira só um aviso "(vale-presente gerado
    //   ao enviar)": o vale de verdade só é criado quando tocar em Enviar, para
    //   não gerar vale para quem não recebeu a mensagem;
    // - a "bolha" tem contenteditable: a profissional pode mudar o texto antes;
    // - data-i, data-env e data-ign guardam a posição da mensagem na fila.
    c.innerHTML = `
      ${autoLigado ? `<div class="faixa"><i class="bi bi-robot ic"></i><div class="txt"><b>O automático está ligado.</b> Estas mensagens saem sozinhas entre 8h e 20h.
        Se quiser, pode mandar antes por aqui.</div></div>` : `<div class="faixa"><i class="bi bi-hand-index ic"></i><div class="txt">Toque em <b>Enviar</b>: o WhatsApp abre com a mensagem pronta,
        é só apertar a setinha. ${APP.temRecurso('whatsapp_auto') ? '' : 'No plano <b>Diamante</b> elas saem sozinhas.'}</div></div>`}
      <div class="row g-3" id="waFila">${(fila || []).map((m, i) => {
        const [nome, ic, cor] = TIPOS[m.tipo] || [m.tipo, 'bi-chat', '#7E8A97'];
        const txt = m.tipo === 'aniversario' ? m.texto.replace('{vale}', va.ativo !== false ? '\n\n🎁 (vale-presente gerado ao enviar)' : '') : m.texto;
        return `<div class="col-md-6 col-xxl-4" data-i="${i}"><div class="msg-item h-100 d-flex flex-column">
          <div class="d-flex align-items-center gap-2">
            <span class="tipo-msg" style="background:${cor}22;color:${cor}"><i class="bi ${ic} me-1"></i>${nome}</span>
            <span class="ms-auto muted small">${m.quando ? new Date(m.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
          </div>
          <div class="fw-600 mt-2" style="color:var(--plum)"><a href="#" class="text-decoration-none" data-cli="${m.cliente_id}">${esc(m.nome)}</a> <span class="muted small fw-normal">${foneBonito(m.telefone)}</span></div>
          <div class="bolha" contenteditable="true" spellcheck="false" title="Toque para editar antes de enviar">${esc(txt)}</div>
          <div class="d-flex gap-2 mt-auto">
            <button class="btn btn-wa flex-fill" data-env="${i}"><i class="bi bi-whatsapp me-1"></i>Enviar</button>
            <button class="btn btn-ghost" data-ign="${i}" title="Já enviei / não enviar">Pular</button>
          </div></div></div>`; }).join('') || `<div class="col-12"><div class="card-db vazio"><i class="bi bi-check2-all"></i>Nada para enviar agora. 🎉<br><span class="small">Aparecem aqui: lembretes de amanhã, pós-atendimento de hoje, aniversariantes, clientes na hora de voltar e quem agendou pelo link.</span></div></div>`}</div>`;

    // tirar(i): some com o cartão de forma suave (fica transparente em 0,3 s
    // e depois é removido).
    const tirar = (i) => { const el = $(`[data-i="${i}"]`); el.style.transition = '.3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); };
    // Tocar no nome da cliente abre a ficha dela (função de app/clientes.js).
    $$('[data-cli]', c).forEach(a => a.onclick = (e) => { e.preventDefault(); window.CLIENTES.abrirFicha(a.dataset.cli); });
    // Botão Enviar: pega o texto da bolha (já com as edições da profissional).
    $$('[data-env]', c).forEach(b => b.onclick = async () => {
      const i = b.dataset.env, m = fila[i];
      let texto = $(`[data-i="${i}"] .bolha`).innerText;
      try {
        // Aniversário: tira o aviso provisório e, se o vale estiver ligado, cria o
        // vale de verdade no banco (rpc criar_vale) e cola o texto dele no fim.
        // "??" usa o valor da direita só quando o da esquerda está vazio:
        // va.validade ?? 30 = validade escolhida ou, se não tiver, 30 dias.
        if (m.tipo === 'aniversario') {
          texto = texto.replace(/\n*🎁 \(vale-presente gerado ao enviar\)/, '');
          if (va.ativo !== false) {
            const { data: v, error: e } = await sb.rpc('criar_vale', { p_cliente: m.cliente_id, p_titulo: va.titulo || 'Presente de aniversário',
              p_tipo: va.tipo || 'mimo', p_valor: va.valor ?? null, p_validade_dias: va.validade ?? 30, p_motivo: 'aniversario' });
            if (e) throw e;
            texto += D.textoVale(v);
          }
        }
        // Abre o WhatsApp (nova aba) com o telefone e o texto já preenchidos.
        window.open(linkWa(m.telefone, texto), '_blank');
        // Anota no banco que foi enviado (modo 'manual'), para não aparecer de novo,
        // e some com o cartão.
        await sb.rpc('registrar_envio', { eid: APP.empresa.id, p_chave: m.chave, p_tipo: m.tipo, p_telefone: m.telefone, p_ok: true, p_modo: 'manual', p_erro: null });
        tirar(i);
      } catch (e) { toast(erroPt(e), 'erro'); }
    });
    // Botão Pular: anota como 'ignorado' (já mandei por fora / não quero mandar).
    $$('[data-ign]', c).forEach(b => b.onclick = async () => {
      const m = fila[b.dataset.ign];
      await sb.rpc('registrar_envio', { eid: APP.empresa.id, p_chave: m.chave, p_tipo: m.tipo, p_telefone: m.telefone, p_ok: true, p_modo: 'ignorado', p_erro: null });
      tirar(b.dataset.ign);
    });
  }

  // =================================================================
  //  MODELOS
  // =================================================================
  // modelos(c): aba "Modelos". Mostra uma caixa de texto para cada tipo.
  // O texto que aparece é o personalizado do studio (empresa.mensagens) ou,
  // se não tiver, o padrão (MODELOS de js/base.js).
  function modelos(c) {
    const msgs = APP.empresa.mensagens || {};
    // O topo lista as lacunas (VARS) para a profissional lembrar quais existem.
    // Para cada tipo (Object.entries(TIPOS) = lista de [chave, dados]) monta um
    // cartão com título, quando é enviada, a caixa de texto e "Voltar ao padrão".
    c.innerHTML = `
      <div class="faixa"><i class="bi bi-magic ic"></i><div class="txt">Escreva do seu jeito. As palavras entre chaves são trocadas sozinhas:
        ${VARS.map(v => `<code class="small">${v}</code>`).join(' ')}</div></div>
      <div class="row g-3">${Object.entries(TIPOS).map(([k, [nome, ic, cor, quando]]) => `
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi ${ic} me-1" style="color:${cor}"></i> ${nome}</h3>
            <button class="btn btn-link btn-sm p-0" data-pad="${k}">Voltar ao padrão</button></div>
          <div class="muted small mb-2">${quando}</div>
          <textarea class="form-control" rows="5" data-mod="${k}">${esc(msgs[k] || MODELOS[k])}</textarea>
        </div></div>`).join('')}</div>
      <button class="btn btn-rose w-100 mt-3 py-3" id="waSalvarMod"><i class="bi bi-check2 me-1"></i>Salvar modelos</button>`;
    // "Voltar ao padrão": coloca de volta o texto de MODELOS na caixa (ainda não
    // grava; só grava ao tocar em Salvar).
    $$('[data-pad]', c).forEach(b => b.onclick = () => { $(`[data-mod="${b.dataset.pad}"]`).value = MODELOS[b.dataset.pad]; });
    // Salvar modelos: monta o objeto "novo" e grava em empresa.mensagens.
    $('#waSalvarMod').onclick = async () => {
      const novo = {};
      // Só guarda o que é DIFERENTE do padrão (e não está vazio). Vantagem: se um
      // dia a DuoTech melhorar o texto padrão, quem nunca mexeu recebe o novo.
      $$('[data-mod]', c).forEach(t => { const v = t.value.trim(); if (v && v !== MODELOS[t.dataset.mod]) novo[t.dataset.mod] = v; });
      const b = $('#waSalvarMod'); carregando(b, true, 'Salvando...');
      await APP.salvarEmpresa({ mensagens: novo });
      carregando(b, false);
    };
  }

  // =================================================================
  //  AUTOMÁTICO (Diamante) — Evolution API
  // =================================================================
  // auto(c): aba "Automático" (plano Diamante).
  // Como funciona o automático: a Evolution API é um programa no servidor da
  // DuoTech que se conecta ao WhatsApp do studio do mesmo jeito que o
  // WhatsApp Web (lendo um QR Code). Depois disso, um "despertador" no banco
  // chama a função "whatsapp" a cada 15 minutos e ela envia a fila sozinha.
  // O navegador NUNCA fala direto com a Evolution: ele chama a função do
  // servidor (funcao('whatsapp', ...)), que guarda a chave secreta da Evolution.
  // Se a chave ficasse aqui, qualquer pessoa poderia ver e usar.
  async function auto(c) {
    // Pergunta ao banco se a DuoTech já liberou o Diamante para todos (pro_liberado).
    const { data: cfgAuto } = await sb.from('plataforma_config').select('pro_liberado').eq('id', 1).maybeSingle();
    // Duas telas de "porta fechada":
    // - se ainda não foi liberado para ninguém: "em breve";
    // - se foi liberado mas o plano do studio não tem: convite para o Diamante.
    // Em ambos, "return" para aqui e não carrega o resto.
    if (!APP.temRecurso('whatsapp_auto') || !cfgAuto || !cfgAuto.pro_liberado) {
      const cfg = cfgAuto;
      if (!cfg || !cfg.pro_liberado) {
        c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-robot"></i></div>
          <h3 class="h5">WhatsApp automático: em breve</h3>
          <p class="muted mx-auto" style="max-width:460px">Confirmação, lembretes, parabéns com vale-presente, pós-atendimento e aviso de retorno
            saindo sozinhos do <b>seu</b> WhatsApp. Estamos preparando e a DuoTech te avisa quando lançar.<br><br>
            Enquanto isso, use a aba <b>Para enviar hoje</b>: as mensagens já vêm prontas, é só tocar em Enviar.</p>
        </div>`;
        return;
      }
      c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-robot"></i></div>
          <h3 class="h5">WhatsApp automático é do plano Diamante</h3>
          <p class="muted mx-auto" style="max-width:460px">Confirmação na hora do agendamento, lembrete na véspera e no dia, parabéns com vale-presente,
            pós-atendimento e aviso de retorno — tudo saindo sozinho do <b>seu</b> WhatsApp, sem você tocar em nada.</p>
          <a href="#assinatura" class="btn btn-rose"><i class="bi bi-gem me-1"></i>Conhecer o Diamante</a>
        </div>`;
      return;
    }
    // Pergunta ao servidor como está a conexão. Se a pergunta falhar, fingimos
    // um estado 'erro' com a mensagem, para a tela mostrar o problema.
    let st;
    try { st = await funcao('whatsapp', { acao: 'status', empresa_id: APP.empresa.id }); } catch (e) { st = { estado: 'erro', erro: e.message }; }
    // 'open' é como a Evolution diz "conectado".
    const on = st.estado === 'open';
    // Os 20 últimos envios automáticos, do mais novo para o mais antigo.
    const { data: log } = await sb.from('whatsapp_log').select('*').eq('empresa_id', APP.empresa.id).in('modo', ['auto']).order('criado_em', { ascending: false }).limit(20);

    // Desenha: cartão Conexão (estado, QR Code, botões), o liga/desliga do
    // envio automático (só pode ligar se estiver conectado), as dicas para o
    // número não ser bloqueado e a lista dos últimos envios (verde = foi,
    // vermelho = falhou, com o motivo).
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-phone me-1" style="color:#25D366"></i> Conexão</h3>
            <span class="status-wa ${on ? 'on' : ''}"><span class="pt"></span>${{ open: 'Conectado', close: 'Desconectado', connecting: 'Conectando…', nao_criada: 'Não conectado', sem_servidor: 'Servidor não configurado', erro: 'Erro' }[st.estado] || st.estado}</span></div>
          ${st.estado === 'sem_servidor' ? '<div class="aviso-linha aviso">A DuoTech ainda está ativando o servidor de WhatsApp. Fale com o suporte.</div>' : ''}
          ${st.estado === 'erro' ? `<div class="aviso-linha erro">${esc(st.erro || '')}</div>` : ''}
          <div id="waQr" class="text-center"></div>
          <div class="d-flex flex-wrap gap-2 mt-2">
            ${on ? `<button class="btn btn-soft" id="waTeste"><i class="bi bi-send me-1"></i>Mandar teste</button>
                    <button class="btn btn-ghost" id="waDesc">Desconectar</button>`
                 : st.estado !== 'sem_servidor' ? '<button class="btn btn-wa" id="waConectar"><i class="bi bi-qr-code me-1"></i>Conectar meu WhatsApp</button>' : ''}
          </div>
          <hr>
          <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="waAuto" ${APP.empresa.whatsapp_auto ? 'checked' : ''} ${on ? '' : 'disabled'}>
            <label class="form-check-label fw-600" for="waAuto">Envio automático ligado</label></div>
          <div class="muted small mt-1">Envia entre 8h e 20h, com intervalo entre as mensagens. Confira os textos na aba Modelos.</div>
        </div></div>
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-shield-check me-1" style="color:var(--rose)"></i> Para não ter o número bloqueado</h3></div>
          <ul class="small mb-0 ps-3">
            <li>Use o WhatsApp do studio (de preferência <b>WhatsApp Business</b>).</li>
            <li>O sistema só manda mensagens para <b>suas clientes</b>, sobre <b>horários marcados</b> — nunca propaganda em massa.</li>
            <li>Peça para as clientes salvarem seu número (quem salva quase nunca denuncia).</li>
            <li>O celular precisa ficar com internet; se desconectar, é só ler o QR de novo.</li>
          </ul>
        </div>
        <div class="card-db"><div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Últimos envios automáticos</h3></div>
          <div class="lista">${(log || []).map(l => `<div class="item"><i class="bi ${l.ok ? 'bi-check-circle-fill' : 'bi-x-circle-fill'}" style="color:${l.ok ? 'var(--ok)' : 'var(--bad)'}"></i>
            <div class="corpo"><div class="t">${(TIPOS[l.tipo] || [l.tipo])[0]} · ${foneBonito(l.telefone)}</div><div class="s">${new Date(l.criado_em).toLocaleString('pt-BR')}${l.erro ? ' · ' + esc(l.erro) : ''}</div></div></div>`).join('') || '<div class="vazio py-2">Nenhum envio ainda.</div>'}</div>
        </div></div>
      </div>`;

    // Botão "Conectar meu WhatsApp" (só existe se estiver desconectado).
    const bc = $('#waConectar');
    if (bc) bc.onclick = async () => {
      carregando(bc, true, 'Gerando QR...');
      try {
        // Pede ao servidor para criar a conexão. Se já estiver conectado, só
        // redesenha; senão o servidor devolve o QR Code (r.qr) como imagem.
        const r = await funcao('whatsapp', { acao: 'conectar', empresa_id: APP.empresa.id });
        if (r.estado === 'open') return abrir();
        // Mostra a imagem do QR (se vier sem o começo "data:", completamos) e o
        // passo a passo para ler com o celular do studio.
        $('#waQr').innerHTML = r.qr ? `<img src="${r.qr.startsWith('data:') ? r.qr : 'data:image/png;base64,' + r.qr}" style="width:240px;max-width:100%;border-radius:16px;box-shadow:var(--shadow)" alt="QR Code">
          <p class="small muted mt-2">No celular do studio: WhatsApp → <b>⋮</b> ou <b>Configurações</b> → <b>Aparelhos conectados</b> → <b>Conectar aparelho</b> → leia o QR.</p>`
          : '<div class="aviso-linha aviso">Não veio o QR. Toque em Conectar de novo.</div>';
        // Depois de mostrar o QR, a cada 3 segundos (setInterval) pergunta ao servidor
        // se já conectou. Conectou: para o relógio, avisa e redesenha. Desiste
        // depois de 60 tentativas (3 minutos), para não ficar perguntando para sempre.
        clearInterval(poll);
        let n = 0;
        poll = setInterval(async () => {
          n++;
          const s = await funcao('whatsapp', { acao: 'status', empresa_id: APP.empresa.id }).catch(() => ({}));
          if (s.estado === 'open') { clearInterval(poll); toast('WhatsApp conectado! ✅', 'ok'); abrir(); }
          if (n > 60) clearInterval(poll);
        }, 3000);
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(bc, false);
    };
    // Botão "Mandar teste": o servidor envia uma mensagem para o próprio número.
    const bt = $('#waTeste');
    if (bt) bt.onclick = async () => { carregando(bt, true, 'Enviando...'); try { await funcao('whatsapp', { acao: 'teste', empresa_id: APP.empresa.id }); toast('Teste enviado para o WhatsApp do studio!', 'ok'); } catch (e) { toast(erroPt(e), 'erro'); } carregando(bt, false); };
    // Botão "Desconectar": pede confirmação, desliga no servidor, recarrega os
    // dados do studio e redesenha.
    const bd = $('#waDesc');
    if (bd) bd.onclick = async () => { if (!confirm('Desconectar o WhatsApp do sistema? O envio automático para.')) return; await funcao('whatsapp', { acao: 'desconectar', empresa_id: APP.empresa.id }).catch(() => {}); await APP.recarregarEmpresa(); abrir(); };
    // Liga/desliga do envio automático: grava empresa.whatsapp_auto.
    $('#waAuto').onchange = async (e) => { await APP.salvarEmpresa({ whatsapp_auto: e.target.checked }); };
  }

  // =================================================================
  //  ASSISTENTE IA (Diamante) — responde as clientes no WhatsApp do studio
  // =================================================================
  // ia(c): aba "Assistente IA" no WhatsApp (plano Diamante).
  // A IA de verdade roda no servidor (função "whatsapp-ia"), porque usa uma
  // chave secreta paga da empresa de IA: se a chave ficasse no navegador,
  // qualquer um poderia copiar e gastar por conta da DuoTech.
  async function ia(c) {
    // Mesma "porta fechada" do automático: em breve ou convite para o Diamante.
    const { data: cfg } = await sb.from('plataforma_config').select('pro_liberado').eq('id', 1).maybeSingle();
    const liberado = cfg && cfg.pro_liberado;
    if (!APP.temRecurso('whatsapp_auto') || !liberado) {
      c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-stars"></i></div>
          <h3 class="h5">Assistente IA no WhatsApp${liberado ? ' é do plano Diamante' : ': em breve'}</h3>
          <p class="muted mx-auto" style="max-width:480px">Uma assistente que responde suas clientes no WhatsApp 24 horas: preços, duração dos serviços,
            horários livres, endereço e o link para agendar. Quando a cliente pede para falar com você, ela avisa e sai da conversa.</p>
          ${liberado ? '<a href="#assinatura" class="btn btn-rose"><i class="bi bi-gem me-1"></i>Conhecer o Diamante</a>' : '<p class="small muted mb-0">A DuoTech te avisa quando lançar. 💖</p>'}
        </div>`;
      return;
    }
    // Busca as últimas 120 mensagens das conversas da IA (menos as do simulador).
    const e = APP.empresa;
    const { data: conv } = await sb.from('ia_conversas').select('*').eq('empresa_id', e.id).neq('telefone', 'simulador').order('criado_em', { ascending: false }).limit(120);
    // Agrupa as mensagens por telefone: porTel = { '5511...': [msgs], ... }.
    // Cada telefone vira uma conversa na lista "Conversas recentes".
    const porTel = {};
    (conv || []).forEach(m => { (porTel[m.telefone] = porTel[m.telefone] || []).push(m); });
    const tels = Object.keys(porTel);
    // Desenha: à esquerda as configurações (ligada, quando responder e
    // instruções extras); à direita o simulador "Testar como cliente" e as
    // conversas recentes (cada uma num <details>, que abre ao tocar).
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-stars me-1" style="color:var(--rose)"></i> Assistente IA</h3></div>
            <p class="small muted">Responde dúvidas das clientes no seu WhatsApp (o mesmo conectado na aba <b>Automático</b>). Ela mostra os horários livres e, se você deixar,
              <b>marca o horário direto na sua agenda</b> depois que a cliente confirma. Se você responder a conversa, ela fica quietinha por 3 horas.</p>
            <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="iaAtivo" ${e.ia_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="iaAtivo"><b>Assistente ligada</b></label></div>
            <div class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" id="iaAgenda" ${e.ia_agenda ? 'checked' : ''}>
              <label class="form-check-label" for="iaAgenda"><b>Ela pode marcar o horário</b></label></div>
            <div class="muted small mb-3">Ligado: ela confirma serviço, dia e horário com a cliente e já marca na agenda (com sinal, se você usa). Desligado: ela manda o seu link.</div>
            <label class="form-label">Quando responder</label>
            <select class="form-select mb-3" id="iaModo">
              <option value="sempre" ${e.ia_modo === 'sempre' ? 'selected' : ''}>Sempre (24 horas)</option>
              <option value="fora_horario" ${e.ia_modo === 'fora_horario' ? 'selected' : ''}>Só fora do meu horário de atendimento</option></select>
            <label class="form-label">O que ela precisa saber (opcional)</label>
            <textarea class="form-control mb-1" id="iaInstr" rows="5" maxlength="1500" placeholder="Ex.: Não atendo gestantes no laser. Tenho estacionamento na frente. Aceito cartão em até 3x. Falo de um jeito bem carinhoso.">${esc(e.ia_instrucoes || '')}</textarea>
            <div class="muted small mb-3">Serviços, preços, horários, endereço e regras do sinal ela já sabe sozinha.</div>
            <button class="btn btn-rose w-100" id="iaSalvar">Salvar</button>
          </div>
        </div>
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-chat-dots me-1" style="color:var(--rose)"></i> Testar como cliente</h3>
              <button class="btn btn-ghost btn-sm" id="iaLimpar">Limpar</button></div>
            <div class="ia-chat" id="iaChat"><div class="muted small text-center">Escreva como se fosse uma cliente. Ex.: "quanto custa a henna? tem horário sábado?"</div></div>
            <div class="input-group mt-2"><input class="form-control" id="iaTxt" placeholder="Mensagem da cliente..." maxlength="500">
              <button class="btn btn-rose" id="iaEnviar"><i class="bi bi-send"></i></button></div>
            <div class="muted small mt-1">O teste não envia nada no WhatsApp. Cada resposta usa a IA (custo baixo por mensagem, pago pela DuoTech).</div>
          </div>
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Conversas recentes</h3></div>
            ${tels.length ? tels.slice(0, 12).map(t => { const ms = porTel[t]; const u = ms[0];
              return `<details class="mb-2"><summary><b>${esc(u.nome || D.foneBonito(t))}</b> <span class="muted small">· ${D.dataBR(u.criado_em)} ${D.horaBR(u.criado_em)} · ${ms.length} msg</span></summary>
                <div class="ia-chat mt-2">${ms.slice().reverse().map(m => `<div class="ia-msg ${m.papel}">${esc(m.texto)}</div>`).join('')}</div>
                <a class="btn btn-wa btn-sm mt-2" target="_blank" rel="noopener" href="${D.linkWa(t)}"><i class="bi bi-whatsapp me-1"></i>Abrir conversa</a></details>`; }).join('')
              : '<div class="vazio py-3"><i class="bi bi-chat-heart"></i>Nenhuma conversa ainda.</div>'}
          </div>
        </div>
      </div>`;
    // Salvar: grava as 4 configurações no studio. Se ligou a assistente, pede ao
    // servidor para a Evolution avisar quando chegar mensagem (o "webhook").
    $('#iaSalvar').onclick = async () => {
      await APP.salvarEmpresa({ ia_ativo: $('#iaAtivo').checked, ia_agenda: $('#iaAgenda').checked, ia_modo: $('#iaModo').value, ia_instrucoes: $('#iaInstr').value.trim() || null });
      if ($('#iaAtivo').checked) funcao('whatsapp', { acao: 'ia_webhook', empresa_id: e.id }).catch(() => {});   // liga o aviso de mensagens na Evolution
    };
    // hist = histórico do simulador: [{ papel: 'cliente' | 'ia', texto }].
    let hist = [];
    const chat = $('#iaChat');
    // add(papel, texto): coloca um balão no chat e rola até o fim.
    // esc() protege o texto (para não virar HTML).
    const add = (papel, texto) => { if (!hist.length) chat.innerHTML = ''; chat.insertAdjacentHTML('beforeend', `<div class="ia-msg ${papel}">${esc(texto)}</div>`); chat.scrollTop = chat.scrollHeight; };
    // enviar(): manda a mensagem de teste para a IA e mostra a resposta.
    const enviar = async () => {
      const t = $('#iaTxt').value.trim(); if (!t) return;
      add('cliente', t); hist.push({ papel: 'cliente', texto: t }); $('#iaTxt').value = '';
      const b = $('#iaEnviar'); carregando(b, true, '');
      try {
        // Chama o servidor com a ação 'simular'. Mandamos só as 10 últimas mensagens
        // (slice(-10)), para a IA ter contexto sem ficar caro. As instruções vão como
        // estão na caixa, assim dá para testar antes de salvar. Nada vai ao WhatsApp.
        const r = await funcao('whatsapp-ia', { acao: 'simular', empresa_id: e.id, historico: hist.slice(-10), instrucoes: $('#iaInstr').value.trim() || null });
        if (r.erro) throw new Error(r.erro);
        add('ia', r.resposta); hist.push({ papel: 'ia', texto: r.resposta });
      } catch (err) { add('studio', '⚠️ ' + (err.message || 'Não consegui responder agora.')); }
      carregando(b, false);
    };
    // Enviar pelo botão ou pela tecla Enter.
    $('#iaEnviar').onclick = enviar;
    $('#iaTxt').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); enviar(); } };
    $('#iaLimpar').onclick = () => { hist = []; chat.innerHTML = '<div class="muted small text-center">Conversa limpa.</div>'; };
  }
})();
