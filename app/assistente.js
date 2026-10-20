/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "Assistente IA" do painel (/app, endereço #assistente), do plano
 * Diamante. É uma assistente de NEGÓCIOS para a profissional (não fala com
 * as clientes; quem fala com as clientes no WhatsApp é a aba Assistente IA
 * de app/whatsapp.js). Ela tem 5 abas:
 * - Tirar dúvida: um chat que conhece o manual do sistema e responde
 *   "como faço tal coisa?", com botões que levam direto para a tela certa;
 * - Resumo do mês: faturamento, serviços que mais saíram e 3 ações;
 * - Legenda para post: texto para Instagram (post, carrossel, reels, story);
 * - Responder cliente: sugere uma resposta para uma mensagem colada;
 * - Ideia de promoção: sugere promoções para um objetivo.
 *
 * POR QUE a IA roda numa função do servidor ("assistente", pasta
 * supabase/functions/assistente) e não aqui no navegador?
 * Para falar com a empresa de IA é preciso uma CHAVE SECRETA (como uma senha
 * do cartão de crédito da DuoTech). Tudo que está no navegador pode ser visto
 * por qualquer pessoa (é só abrir as ferramentas do navegador). Se a chave
 * estivesse aqui, alguém poderia copiá-la e gastar à vontade. No servidor ela
 * fica guardada como "segredo" e ninguém vê. Lá também ficam o limite de
 * pedidos por dia (para controlar o custo) e os dados do studio que a IA lê
 * (serviços, preços, números do mês).
 * Este arquivo só monta a tela, manda o pedido com funcao('assistente', ...)
 * (de js/base.js) e mostra a resposta.
 *
 * Como se registra: window.PAGINAS_APP.assistente = { titulo, fn: pagina }.
 * O app/app.js chama pagina(caixa, APP) quando o endereço vira #assistente.
 * Dá para abrir já numa aba: #assistente?aba=legenda.
 *
 * Mapa das seções:
 * - ABAS / SUGESTOES ........ abas da tela e perguntas prontas
 * - pagina() ................ confere o plano e desenha a estrutura
 * - desenhar() .............. o formulário de cada aba
 * - formatarAjuda() ......... transforma atalhos [[...]] da IA em botões
 * - desenharAjuda() ......... o chat "Tirar dúvida"
 * - gerar() ................. pede resumo/legenda/resposta/promoção à IA
 */
// =====================================================================
//  Assistente IA (plano Diamante) — resumo do mês, legendas para posts,
//  respostas para as clientes e ideias de promoção.            (1.13)
//  A IA roda na função "assistente" (Supabase); aqui é só a tela.
// =====================================================================
// IIFE: tudo aqui dentro fica fechado neste arquivo (veja js/base.js).
(function () {
  const D = window.DB;
  const { $, $$, esc, toast, carregando, funcao } = D;

  // Registra a tela: endereço #assistente, título "Assistente IA".
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.assistente = { titulo: 'Assistente IA', fn: pagina };

  // ABAS: cada aba é [chave, ícone, nome que aparece]. A chave vira a "acao"
  // enviada ao servidor (ex.: acao: 'legenda').
  const ABAS = [
    ['ajuda', 'bi-question-circle', 'Tirar dúvida'],
    ['resumo', 'bi-graph-up-arrow', 'Resumo do mês'],
    ['legenda', 'bi-instagram', 'Legenda para post'],
    ['resposta', 'bi-chat-heart', 'Responder cliente'],
    ['promocao', 'bi-megaphone', 'Ideia de promoção'],
  ];
  // aba = a aba aberta (começa no Resumo). conversa = o histórico do chat
  // "Tirar dúvida"; fica fora da função para não se perder ao trocar de aba.
  let aba = 'resumo';
  let conversa = [];   // Tirar dúvida: [{ papel: 'eu' | 'ia', texto }]
  // Perguntas prontas que aparecem como botõezinhos quando o chat está vazio.
  const SUGESTOES = ['Como bloqueio um dia de folga?', 'Como cobro o sinal pelo Pix?', 'Como vendo um pacote de sessões?',
    'Como lanço uma despesa?', 'Como ligo a tolerância de atraso?', 'Por que meu celular não toca?'];

  // pagina(box, app): monta a estrutura (topo, barra de abas, área do
  // formulário #iaForm e área da resposta #iaSaida) e desenha a aba atual.
  async function pagina(box, app) {
    // Lê o "?aba=..." do endereço (ex.: #assistente?aba=resumo). Só aceita se
    // for uma das abas que existem (ABAS.some confere).
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    if (q.get('aba') && ABAS.some(a => a[0] === q.get('aba'))) aba = q.get('aba');
    // Se o plano não tem o recurso 'ia' (e não é a DuoTech, tipo 'super'),
    // mostra a tela de "recurso do plano Diamante" (app.travado) e para.
    if (!app.temRecurso('ia') && app.eu.tipo !== 'super') {
      box.innerHTML = app.travado('ia');
      return;
    }
    box.innerHTML = `
      <div class="card-db ia-topo">
        <div class="d-flex align-items-center gap-3">
          <div class="ia-ic"><i class="bi bi-stars"></i></div>
          <div><b style="color:var(--plum)">Sua assistente de negócios</b>
            <div class="muted small">Ela conhece seus serviços, preços e números, e tira suas dúvidas sobre o sistema 💖</div></div>
        </div>
      </div>
      <div class="filtros mb-3" id="iaAbas">${ABAS.map(([k, ic, n]) => `<button data-a="${k}"><i class="bi ${ic} me-1"></i>${n}</button>`).join('')}</div>
      <div id="iaForm"></div>
      <div id="iaSaida"></div>`;
    // Clique numa aba: guarda qual foi e redesenha.
    $('#iaAbas').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { aba = b.dataset.a; desenhar(app); } };
    desenhar(app);
  }

  // desenhar(app): marca a aba ativa, limpa a resposta anterior e desenha o
  // formulário da aba. "Tirar dúvida" tem tela própria (desenharAjuda).
  function desenhar(app) {
    $$('#iaAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    $('#iaSaida').innerHTML = '';
    const f = $('#iaForm');
    if (aba === 'ajuda') return desenharAjuda(app, f);
    // botao(txt): devolve o HTML do botão rosa com estrelinhas (id iaIr).
    // Cada formulário usa o mesmo botão, só muda o texto.
    const botao = (txt) => `<button class="btn btn-rose" id="iaIr"><i class="bi bi-stars me-1"></i>${txt}</button>`;
    // Um formulário para cada aba:
    // - resumo: só o botão (a IA busca os números sozinha no servidor);
    // - legenda: tema do post + formato (post/carrossel/reels/story);
    // - resposta: a mensagem da cliente colada;
    // - promoção (o "else"): o objetivo.
    if (aba === 'resumo') {
      f.innerHTML = `<div class="card-db"><p class="mb-3">Um resumo de como está o seu mês: faturamento, serviços que mais saíram, comparação com o mês passado e 3 ações para esta semana.</p>${botao('Gerar resumo do mês')}</div>`;
    } else if (aba === 'legenda') {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">Sobre o que é o post?</label>
        <textarea class="form-control mb-3" id="iaTema" rows="2" maxlength="400" placeholder="Ex.: antes e depois de brow lamination; vagas abertas para sábado; cuidados depois do alongamento de cílios"></textarea>
        <label class="form-label">Formato</label>
        <div class="filtros mb-3" id="iaFormato">${['post', 'carrossel', 'reels', 'story'].map((k, i) => `<button type="button" data-f="${k}" class="${i ? '' : 'ativo'}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
        ${botao('Criar legenda')}</div>`;
      // Botões de formato: o tocado fica 'ativo' e os outros não.
      $('#iaFormato').onclick = (ev) => { const b = ev.target.closest('button'); if (b) $$('#iaFormato button').forEach(x => x.classList.toggle('ativo', x === b)); };
    } else if (aba === 'resposta') {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">Cole a mensagem da cliente</label>
        <textarea class="form-control mb-3" id="iaMsg" rows="3" maxlength="1200" placeholder="Ex.: Oi! Quanto tá a sobrancelha com henna? Tem horário sábado?"></textarea>
        ${botao('Sugerir resposta')}</div>`;
    } else {
      f.innerHTML = `<div class="card-db">
        <label class="form-label">O que você quer com a promoção?</label>
        <input class="form-control mb-3" id="iaObj" maxlength="300" placeholder="Ex.: encher as terças e quartas; trazer clientes novas; vender pacotes">
        ${botao('Pedir ideias')}</div>`;
    }
    // Todos os formulários terminam no mesmo botão, que chama gerar().
    $('#iaIr').onclick = () => gerar(app);
  }

  // ---------- Tirar dúvida (1.37): chat que conhece o manual do sistema ----------
  // SUPORTE(): o WhatsApp do suporte da DuoTech (js/config.js), ou vazio.
  const SUPORTE = () => (window.CONFIG && window.CONFIG.SUPORTE_WHATSAPP) || '';
  // formatarAjuda(txt): transforma a resposta da IA em HTML seguro com botões.
  // Recebe o texto. Devolve o HTML. A IA foi instruída (no servidor) a usar
  // "códigos" especiais que aqui viram botões:
  //   [[#agenda|Abrir agenda]] -> botão que leva para a tela #agenda
  //   [[suporte]]              -> botão "Falar com o suporte" no WhatsApp
  //   *palavra*                -> palavra em negrito
  // Ex.: "Vá em *Agenda*. [[#agenda|Abrir agenda]]" vira o texto com
  // "Agenda" em negrito e um botão "Abrir agenda".
  function formatarAjuda(txt) {
    // [[#rota|Nome]] vira botão para a tela; [[suporte]] vira botão do WhatsApp da DuoTech
    // A expressão regular acha cada [[#rota|Nome]], guarda em "atalhos" e apaga
    // do texto. Só aceita rotas com letras minúsculas e _ (e um ?aba= opcional),
    // para a IA não conseguir criar um link para um lugar estranho.
    const atalhos = [];
    let s = String(txt || '').replace(/\[\[(#[a-z_]+(?:\?aba=[a-z_]+)?)\|([^\]\n]{1,40})\]\]/g, (_, rota, nome) => { atalhos.push([rota, nome]); return ''; });
    // Mesma coisa com [[suporte]]: só anota que precisa do botão.
    let suporte = false;
    s = s.replace(/\[\[suporte\]\]/gi, () => { suporte = true; return ''; }).trim();
    // esc() primeiro (protege contra HTML), DEPOIS troca *x* por <b>x</b>.
    // A ordem importa: se fosse o contrário, o esc estragaria o <b>.
    const html = esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
    // ult = a última pergunta da profissional; vai junto na mensagem do suporte,
    // para a DuoTech já saber qual é a dúvida.
    const ult = [...conversa].reverse().find(m => m.papel === 'eu');
    // No máximo 2 botões de atalho, mais o do suporte (se pedido e se existir).
    const bts = atalhos.slice(0, 2).map(([r, n]) => `<a class="btn btn-soft btn-sm" href="${esc(r)}"><i class="bi bi-arrow-right-circle me-1"></i>${esc(n)}</a>`).join('')
      + (suporte && SUPORTE() ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${D.linkWa(SUPORTE(), `Olá! Tenho uma dúvida no DuoTech Beauty: ${ult ? ult.texto : ''}`)}"><i class="bi bi-whatsapp me-1"></i>Falar com o suporte</a>` : '');
    return html + (bts ? `<div class="d-flex flex-wrap gap-2 mt-2">${bts}</div>` : '');
  }
  // desenharAjuda(app, f): o chat "Tirar dúvida".
  // Recebe o APP e a caixa do formulário. Desenha o chat, as sugestões, a caixa
  // de digitar, o contador de perguntas restantes e "Nova conversa".
  function desenharAjuda(app, f) {
    f.innerHTML = `<div class="card-db">
      <div class="ia-chat ajuda-chat" id="ajChat"></div>
      <div class="d-flex flex-wrap gap-2 mt-2" id="ajSug">${SUGESTOES.map(s => `<button type="button" class="chip-sug">${esc(s)}</button>`).join('')}</div>
      <form class="d-flex gap-2 mt-2" id="ajForm">
        <input class="form-control" id="ajTxt" maxlength="600" placeholder="Escreva sua dúvida sobre o sistema" autocomplete="off">
        <button class="btn btn-rose" id="ajEnviar" aria-label="Enviar"><i class="bi bi-send"></i></button>
      </form>
      <div class="d-flex justify-content-between align-items-center mt-2">
        <span class="muted small" id="ajRestam"></span>
        <button type="button" class="btn btn-link btn-sm text-decoration-none p-0" id="ajLimpar">Nova conversa</button>
      </div></div>`;
    // pintar(): redesenha todas as mensagens da conversa. As da profissional
    // ('eu') aparecem como texto protegido; as da IA passam por formatarAjuda.
    // Com a conversa vazia, mostra a mensagem de boas-vindas e as sugestões.
    const chat = $('#ajChat');
    const pintar = () => {
      chat.innerHTML = conversa.length ? conversa.map(m => `<div class="ia-msg ${m.papel === 'eu' ? 'cliente' : 'ia'}">${m.papel === 'eu' ? esc(m.texto) : formatarAjuda(m.texto)}</div>`).join('')
        : `<div class="ia-msg ia">Oi! 💖 Sou a ajuda do DuoTech Beauty. Pergunte do seu jeito como fazer qualquer coisa no sistema, que eu te mostro o caminho.</div>`;
      $('#ajSug').classList.toggle('d-none', conversa.length > 0);
      chat.scrollTop = chat.scrollHeight;
    };
    // enviar(texto): manda uma pergunta para a IA do servidor.
    const enviar = async (texto) => {
      texto = String(texto || '').trim(); if (!texto) return;
      // historico = as 10 últimas mensagens ANTES da pergunta nova (para a IA
      // lembrar do assunto sem ficar caro). Depois a pergunta entra na conversa.
      const historico = conversa.slice(-10);
      conversa.push({ papel: 'eu', texto }); $('#ajTxt').value = ''; pintar();
      // Balão "Pensando..." enquanto espera, e o botão de enviar trava.
      chat.insertAdjacentHTML('beforeend', '<div class="ia-msg ia" id="ajPensando"><span class="spinner-border spinner-border-sm me-1"></span>Pensando...</div>');
      chat.scrollTop = chat.scrollHeight;
      const btn = $('#ajEnviar'); carregando(btn, true, '');
      try {
        // corpo = o pedido para o servidor: { acao: 'ajuda', pergunta, historico }.
        // Se quem está usando é a DuoTech (super) olhando um studio, manda também
        // o id do studio, para o servidor saber de quem são os dados.
        const corpo = { acao: 'ajuda', pergunta: texto, historico };
        if (app.eu.tipo === 'super') corpo.empresa_id = app.empresa.id;
        // funcao('assistente', corpo) chama a função do servidor (que tem a chave
        // secreta da IA). Volta { texto, restam }: a resposta e quantas perguntas
        // ainda pode fazer hoje (o limite diário controla o custo da IA).
        const r = await funcao('assistente', corpo);
        conversa.push({ papel: 'ia', texto: r.texto });
        if (r.restam != null) $('#ajRestam').textContent = `${r.restam} pergunta(s) restantes hoje`;
      // Deu erro (sem internet, limite do dia...): a mensagem de erro entra na
      // conversa como se fosse da IA, com o botão do suporte ([[suporte]]).
      } catch (e) {
        conversa.push({ papel: 'ia', texto: `${e.message || 'Não consegui responder agora.'}\n[[suporte]]` });
      }
      carregando(btn, false); pintar(); $('#ajTxt').focus();
    };
    // Enviar pelo formulário (Enter ou botão) ou tocando numa sugestão.
    // "Nova conversa" esvazia o histórico. Tocar num botão de atalho leva ao
    // topo da página, para ver a tela nova desde o começo.
    $('#ajForm').onsubmit = (ev) => { ev.preventDefault(); enviar($('#ajTxt').value); };
    $('#ajSug').onclick = (ev) => { const b = ev.target.closest('button'); if (b) enviar(b.textContent); };
    $('#ajLimpar').onclick = () => { conversa = []; pintar(); };
    chat.onclick = (ev) => { if (ev.target.closest('a[href^="#"]')) window.scrollTo(0, 0); };
    pintar();
  }

  // gerar(app): para as abas Resumo, Legenda, Responder e Promoção.
  // Monta o pedido, chama o servidor e mostra a resposta com "Copiar" e
  // "Gerar outra". Ex.: { acao: 'legenda', tema: 'brow lamination',
  // formato: 'reels' } -> { texto: 'Sobrancelha alinhada...', restam: 9 }.
  async function gerar(app) {
    const corpo = { acao: aba };
    // Junta ao pedido os campos da aba aberta. Sem tema ou sem mensagem, avisa
    // e para (não gasta um pedido à toa). Na promoção o objetivo é opcional.
    if (aba === 'legenda') { corpo.tema = $('#iaTema').value; corpo.formato = $('#iaFormato .ativo')?.dataset.f; if (!corpo.tema.trim()) return toast('Conte o tema do post.', 'info'); }
    if (aba === 'resposta') { corpo.mensagem = $('#iaMsg').value; if (!corpo.mensagem.trim()) return toast('Cole a mensagem da cliente.', 'info'); }
    if (aba === 'promocao') corpo.objetivo = $('#iaObj').value;
    if (app.eu.tipo === 'super') corpo.empresa_id = app.empresa.id;
    // Trava o botão ("Pensando...") e mostra um esqueleto onde virá a resposta.
    const btn = $('#iaIr'); carregando(btn, true, 'Pensando...');
    $('#iaSaida').innerHTML = '<div class="card-db"><div class="esqueleto" style="height:140px"></div></div>';
    // Chama a IA no servidor (veja o porquê no topo do arquivo).
    try {
      const r = await funcao('assistente', corpo);
      // Mostra a resposta: esc() protege o texto e *x* vira negrito. Embaixo os
      // botões e quantos pedidos restam hoje.
      $('#iaSaida').innerHTML = `<div class="card-db ia-resposta">
        <div class="ia-texto">${esc(r.texto).replace(/\*([^*\n]+)\*/g, '<b>$1</b>')}</div>
        <div class="d-flex flex-wrap gap-2 align-items-center mt-3">
          <button class="btn btn-rose btn-sm" id="iaCopiar"><i class="bi bi-clipboard me-1"></i>Copiar</button>
          <button class="btn btn-ghost btn-sm" id="iaDeNovo"><i class="bi bi-arrow-repeat me-1"></i>Gerar outra</button>
          <span class="muted small ms-auto">${r.restam} pedido(s) restantes hoje</span>
        </div></div>`;
      // Copiar: tenta copiar sozinho; se o celular não deixar, abre a caixinha.
      $('#iaCopiar').onclick = async () => {
        try { await navigator.clipboard.writeText(r.texto); toast('Copiado! 💖', 'ok'); } catch (e) { prompt('Copie o texto:', r.texto); }
      };
      $('#iaDeNovo').onclick = () => gerar(app);
    // Erro: mostra a mensagem (já em português, vinda do servidor) no lugar.
    } catch (e) {
      $('#iaSaida').innerHTML = `<div class="card-db vazio"><i class="bi bi-emoji-frown"></i>${esc(e.message)}</div>`;
    }
    carregando(btn, false);
  }
})();
