/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a CALCULADORA DE PACOTES. A profissional digita o preço de UMA sessão
 * (o "avulso") e o sistema sugere quanto cobrar em pacotes de 3, 4, 6, 8 e
 * 10 sessões, com desconto, preço por sessão e quanto a cliente economiza.
 * Também copia uma tabelinha pronta para mandar no WhatsApp/Instagram.
 *
 * Por que pacotes? A cliente sente que economiza; a profissional recebe
 * ADIANTADO e garante que a cliente volte (fidelização).
 *
 * Em qual tela aparece: é uma janela (modal) aberta pelo botão
 * "Calculadora de pacotes" na tela Serviços (app/servicos.js). A calculadora
 * é liberada em todos os planos; já VENDER e controlar o pacote na ficha da
 * cliente é recurso do plano Pro (app/pacotes.js, que também reaproveita
 * sugerir(), indicado() e validade() daqui para preencher o formulário).
 *
 * Tabela do banco: só LÊ "servicos" (nome, preço, dias de retorno). Não
 * grava nada no banco. A única coisa guardada é o estilo de desconto
 * escolhido, no localStorage do navegador (gavetinha local).
 *
 * Como se registra: no final, window.CALC_PACOTES = { abrir, sugerir,
 * indicado, validade, SESSOES }.
 *
 * Mapa das seções:
 *   1. Tabelas de regras: SESSOES, ESTILOS (descontos), VALIDADES
 *   2. Pequenas ajudantes: ler/gravar localStorage, estiloAtual
 *   3. As contas: redondo(), sugerir(), indicado(), validade()
 *   4. textoTabela(): o texto que vai para o WhatsApp
 *   5. abrir(): monta a janela, recalcula ao digitar, liga os botões
 */

// "(1.12)" no comentário abaixo é a versão do sistema em que isto nasceu.
// =====================================================================
//  Calculadora de pacotes — a profissional informa o preço avulso e
//  recebe a sugestão de preço para pacotes de 3 a 10 sessões.   (1.12)
//  Aberta em todos os planos; vender o pacote na ficha é do Pro.
// =====================================================================
// IIFE: o "cômodo fechado" (veja js/base.js).
(function () {
  // Ferramentas da caixa comum (window.DB): sb = banco, $ / $$ = achar
  // elementos, esc = texto seguro no HTML, moeda = formata R$, toast = aviso.
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast } = D;

  // ---------- 1. Tabelas de regras ----------
  // Quantidades de sessões que a calculadora oferece.
  const SESSOES = [3, 4, 6, 8, 10];
  // Três "estilos" de desconto. Em cada um, "d" diz: para tantas sessões,
  // tantos % de desconto. Ex.: no Equilibrado, 6 sessões = 15% off.
  // Por que o desconto cresce com o número de sessões? Quanto mais a cliente
  // paga adiantado, maior o "prêmio" que ela ganha. "dica" é o texto que
  // aparece embaixo dos botões explicando quando usar cada estilo.
  // desconto (%) por quantidade de sessões em cada estilo
  const ESTILOS = {
    leve:        { nome: 'Leve',        dica: 'Desconto pequeno: bom para quem tem a agenda cheia.', d: { 3: 5, 4: 8, 6: 12, 8: 15, 10: 18 } },
    equilibrado: { nome: 'Equilibrado', dica: 'O mais usado: a cliente sente a economia e você não perde margem.', d: { 3: 8, 4: 10, 6: 15, 8: 18, 10: 20 } },
    forte:       { nome: 'Forte',       dica: 'Desconto alto: bom para encher a agenda ou lançar um serviço novo.', d: { 3: 10, 4: 15, 6: 20, 8: 25, 10: 30 } },
  };
  // Prazos de validade possíveis (em dias) para o pacote: 2, 3, 4, 6 e 12 meses.
  const VALIDADES = [60, 90, 120, 180, 365];

  // ---------- 2. Ajudantes ----------
  // ler/gravar: usam o localStorage (gavetinha do navegador) para lembrar o
  // estilo escolhido da última vez. O try/catch existe porque em modo
  // privado o navegador pode bloquear a gaveta; aí usamos o valor padrão.
  const ler = (k, padrao) => { try { return localStorage.getItem(k) || padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  // estiloAtual(): o estilo salvo, se for um dos três válidos; senão,
  // 'equilibrado' (o padrão recomendado).
  const estiloAtual = () => (ESTILOS[ler('duo_calc_estilo', '')] ? ler('duo_calc_estilo', '') : 'equilibrado');

  // ---------- 3. As contas ----------
  // redondo(v, avulso): arredonda o total do pacote.
  //   Recebe o valor calculado e o preço avulso. Devolve o valor "bonito".
  //   Ex.: redondo(306, 60) -> 305 (de 5 em 5, porque o avulso é >= R$ 40)
  //        redondo(97.2, 30) -> 97 (de 1 em 1 nos serviços baratos)
  //   Por quê? "R$ 305" é mais fácil de falar e anunciar que "R$ 306,00".
  //   Math.max(passo, ...) garante que nunca dê zero.
  // arredonda o total do pacote para um valor "bonito" (de 5 em 5; de 1 em 1 nos serviços baratos)
  function redondo(v, avulso) {
    const passo = avulso >= 40 ? 5 : 1;
    return Math.max(passo, Math.round(v / passo) * passo);
  }

  // sugerir(avulso, n, estilo): calcula UM pacote.
  //   Recebe: preço avulso, número de sessões e o estilo (se não disser,
  //           usa o estilo salvo).
  //   Devolve: { n, desconto, total, porSessao, economia }.
  //   Exemplo real (avulso R$ 60, 6 sessões, Equilibrado = 15%):
  //     cheio = 60 x 6 = 360; com 15% off = 306; arredondado = 305
  //     -> { n: 6, desconto: 15, total: 305, porSessao: 50.83, economia: 55 }
  // sugestão para n sessões: { n, desconto, total, porSessao, economia }
  function sugerir(avulso, n, estilo = estiloAtual()) {
    // pct = a porcentagem de desconto. Se o número de sessões não estiver na
    // tabela (ex.: 5), o "??" entra em ação e o reduce procura a quantidade
    // mais próxima que existe (4 ou 6) e usa o desconto dela.
    const pct = ESTILOS[estilo].d[n] ?? ESTILOS[estilo].d[SESSOES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))];
    // cheio = quanto ela pagaria comprando sessão por sessão.
    const cheio = avulso * n;
    const total = redondo(cheio * (1 - pct / 100), avulso);
    // O desconto é recalculado DEPOIS do arredondamento, para mostrar a
    // porcentagem verdadeira do preço final (pode mudar 1 ponto).
    return { n, desconto: Math.round((1 - total / cheio) * 100), total, porSessao: total / n, economia: cheio - total };
  }

  // indicado(diasRetorno): quantas sessões recomendar (o selo "Indicado").
  //   Regra: o pacote que cobre uns 6 meses (180 dias) de retornos. Por quê?
  //   É um prazo que a cliente enxerga como "meu semestre", nem curto demais
  //   nem um compromisso longo que assusta.
  //   Ex.: retorno a cada 30 dias -> 180/30 = 6 sessões.
  //        retorno a cada 21 dias -> 180/21 = 8,6 -> mais próximo: 8.
  //   Sem dias de retorno cadastrados -> 4 sessões (um meio-termo).
  // quantas sessões indicar: o pacote que cobre uns 6 meses de retorno (ou 4 se o serviço não tem retorno)
  function indicado(diasRetorno) {
    if (!diasRetorno) return 4;
    const alvo = Math.round(180 / diasRetorno);
    // O reduce percorre [3,4,6,8,10] e fica com o número mais perto do alvo.
    return SESSOES.reduce((a, b) => (Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a));
  }

  // validade(n, diasRetorno): quantos dias o pacote vale.
  //   Regra: o tempo que as sessões levariam, com 50% de folga (x 1,5), para
  //   imprevistos (viagem, doença). Depois, sobe para o prazo "redondo" mais
  //   próximo da lista VALIDADES.
  //   Ex.: 4 sessões a cada 30 dias -> 4 x 30 x 1,5 = 180 -> 180 dias.
  //        8 sessões a cada 21 dias -> 252 -> 365 dias.
  //   Sem retorno cadastrado, considera 30 dias entre sessões.
  // validade sugerida: tempo das sessões com folga de 50%
  function validade(n, diasRetorno) {
    const dias = (diasRetorno || 30) * n * 1.5;
    return VALIDADES.find(v => v >= dias) || 365;
  }

  // ---------- 4. Texto para o WhatsApp ----------
  // textoTabela(nome, avulso, linhas): monta a mensagem do botão "Copiar
  // tabela". Os *asteriscos* viram negrito no WhatsApp; \n é quebra de linha.
  // Ex. de trecho: "📦 *6 sessões: R$ 305,00*  R$ 50,83 cada · você economiza R$ 55,00"
  function textoTabela(nome, avulso, linhas) {
    return `💖 *Pacotes de ${nome}*\n\nAvulso: ${moeda(avulso)}\n\n` +
      linhas.map(l => `📦 *${l.n} sessões: ${moeda(l.total)}*\n    ${moeda(l.porSessao)} cada · você economiza ${moeda(l.economia)}`).join('\n') +
      `\n\n✨ Pague uma vez e garanta seus horários.\nMe chama para garantir o seu! 💕`;
  }

  // ---------- 5. A janela ----------
  // abrir(app, servicoId): abre a calculadora.
  //   Recebe o APP e, opcionalmente, o id de um serviço para já vir escolhido.
  //   Devolve nada; mostra a janela. Ex.: CALC_PACOTES.abrir(APP).
  // ---------- modal ----------
  // BUSCAR: os serviços ativos do studio, na ordem da tela de Serviços.
  async function abrir(app, servicoId) {
    const { data: servs } = await sb.from('servicos').select('id, nome, preco, dias_retorno').eq('empresa_id', app.empresa.id)
      .eq('ativo', true).order('ordem').order('nome');
    const lista = servs || [];
    // Cria a moldura da janela só na primeira vez (igual em app/espera.js).
    if (!$('#mCalcPac')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mCalcPac" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    // MONTAR: o HTML da janela (template literal entre crases). Contém a lista
    // de serviços (se houver), os campos "Preço avulso" e "Material por
    // sessão", os 3 botões de estilo, a área de resultado (#cpResultado,
    // preenchida depois por desenhar()) e, no rodapé, um aviso que depende do
    // plano: no Pro diz onde vender; nos outros, convida para o Pro.
    $('#mCalcPac .modal-dialog').innerHTML = `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-calculator me-1" style="color:var(--rose)"></i>Calculadora de pacotes</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <p class="muted small mb-3">Coloque o preço avulso e veja quanto cobrar em cada pacote. A cliente economiza, e você recebe adiantado e garante o retorno dela.</p>
          <div class="row g-3">
            ${lista.length ? `<div class="col-12"><label class="form-label">Serviço</label>
              <select class="form-select" id="cpServ"><option value="">Outro (digitar o preço)</option>${lista.map(s =>
                `<option value="${s.id}" ${s.id === servicoId ? 'selected' : ''}>${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select></div>` : ''}
            <div class="col-6"><label class="form-label">Preço avulso (R$)</label><input class="form-control" type="number" id="cpAvulso" min="1" step="0.01" inputmode="decimal" placeholder="Ex.: 60"></div>
            <div class="col-6"><label class="form-label">Material por sessão <span class="muted">(opcional)</span></label><input class="form-control" type="number" id="cpMaterial" min="0" step="0.01" inputmode="decimal" placeholder="Ex.: 8"></div>
            <div class="col-12"><label class="form-label mb-1">Estilo do desconto</label>
              <div class="filtros" id="cpEstilo">${Object.entries(ESTILOS).map(([k, e]) => `<button type="button" data-e="${k}">${e.nome}</button>`).join('')}</div>
              <div class="small muted mt-1" id="cpDica"></div></div>
          </div>
          <div id="cpResultado" class="mt-3"></div>
        </div>
        <div class="modal-footer flex-wrap">
          ${app.temRecurso('pacotes') ? '<div class="small muted me-auto">Para vender: abra a ficha da cliente → Pacotes.</div>'
            : '<a href="#assinatura" class="small me-auto text-decoration-none" data-bs-dismiss="modal"><i class="bi bi-gem me-1"></i>Vender e controlar as sessões é do plano Pro</a>'}
          <button type="button" class="btn btn-rose" id="cpCopiar"><i class="bi bi-clipboard me-1"></i>Copiar tabela</button>
        </div>
      </div>`;

    // estilo = o estilo escolhido agora (começa com o salvo).
    // serv() = o serviço selecionado na lista (ou undefined se "Outro").
    // O "?." evita erro quando a lista de serviços nem existe na tela.
    let estilo = estiloAtual();
    const serv = () => lista.find(s => s.id === ($('#cpServ')?.value || ''));
    // desenhar(): recalcula tudo e redesenha o resultado. É chamada a cada
    // tecla digitada, então a tabela muda "ao vivo".
    const desenhar = () => {
      // Pinta o botão do estilo ativo e mostra a dica dele.
      $$('#cpEstilo button').forEach(b => b.classList.toggle('ativo', b.dataset.e === estilo));
      $('#cpDica').textContent = ESTILOS[estilo].dica;
      // Lê os campos. Number(... || 0) transforma o texto digitado em número.
      const avulso = Number($('#cpAvulso').value || 0), mat = Number($('#cpMaterial').value || 0);
      const r = $('#cpResultado');
      // Sem preço avulso, mostra só um recado e para (return).
      if (!(avulso > 0)) { r.innerHTML = '<div class="vazio py-3"><i class="bi bi-calculator"></i>Digite o preço avulso para ver as sugestões.</div>'; return; }
      // ind = quantas sessões indicar para este serviço (selo ⭐ Indicado).
      const s = serv(), ind = indicado(s?.dias_retorno);
      // Para cada quantidade de SESSOES, um cartão com total, preço por sessão,
      // % off e economia. Se a profissional informou o gasto de material, o
      // cartão também mostra quanto SOBRA por sessão (verde) ou se dá PREJUÍZO
      // (vermelho). Por quê? Um desconto forte num serviço com material caro
      // pode fazer ela trabalhar de graça; o aviso protege a margem.
      // No fim, se o serviço tem dias de retorno, explica o "Indicado" e sugere
      // a validade.
      r.innerHTML = `<div class="d-flex flex-column gap-2">${SESSOES.map(n => {
        const l = sugerir(avulso, n, estilo), lucro = l.porSessao - mat;
        return `<div class="calc-linha ${n === ind ? 'indicado' : ''}">
          <div class="calc-n"><b>${n}</b><span>sessões</span></div>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">${moeda(l.total)} ${n === ind ? '<span class="selo confirmado ms-1">⭐ Indicado</span>' : ''}</div>
            <div class="small muted">${moeda(l.porSessao)} cada · ${l.desconto}% off · ela economiza ${moeda(l.economia)}</div>
            ${mat > 0 ? `<div class="small" style="color:${lucro > 0 ? 'var(--ok)' : 'var(--bs-danger)'}"><i class="bi ${lucro > 0 ? 'bi-piggy-bank' : 'bi-exclamation-triangle'} me-1"></i>${lucro > 0 ? 'Sobra' : 'Prejuízo de'} ${moeda(Math.abs(lucro))} por sessão depois do material</div>` : ''}
          </div></div>`;
      }).join('')}</div>
      ${s?.dias_retorno ? `<div class="small muted mt-2"><i class="bi bi-info-circle me-1"></i>⭐ Indicado: cobre uns 6 meses de retorno (a cada ${s.dias_retorno} dias). Validade sugerida: ${validade(ind, s.dias_retorno)} dias.</div>` : ''}`;
    };

    // LIGAR: escolher um serviço preenche o preço avulso dele e recalcula.
    if ($('#cpServ')) $('#cpServ').onchange = () => { const s = serv(); if (s) $('#cpAvulso').value = Number(s.preco).toFixed(2); desenhar(); };
    // Digitar nos campos recalcula na hora (oninput = a cada tecla).
    $('#cpAvulso').oninput = desenhar;
    $('#cpMaterial').oninput = desenhar;
    // Um único onclick na caixa dos estilos: closest('button') descobre qual
    // botão foi tocado. O estilo é salvo para a próxima vez.
    $('#cpEstilo').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; estilo = b.dataset.e; gravar('duo_calc_estilo', estilo); desenhar(); };
    // Copiar tabela: usa só 3 pacotes (4, 6 e 10) para a mensagem não ficar
    // comprida demais no WhatsApp.
    $('#cpCopiar').onclick = async () => {
      const avulso = Number($('#cpAvulso').value || 0);
      if (!(avulso > 0)) return toast('Digite o preço avulso primeiro.', 'info');
      const s = serv(), linhas = [4, 6, 10].map(n => sugerir(avulso, n, estilo));
      const txt = textoTabela(s ? s.nome : 'sessões', avulso, linhas);
      // Tenta copiar para a área de transferência. Se o navegador não deixar,
      // o catch abre uma caixinha com o texto para copiar à mão.
      try { await navigator.clipboard.writeText(txt); toast('Tabela copiada! Cole no WhatsApp ou no Instagram 💖', 'ok'); }
      catch (e) { prompt('Copie a tabela:', txt); }
    };
    // Se veio um serviço já escolhido, preenche o preço dele; depois desenha
    // a primeira vez e mostra a janela.
    if (serv()) $('#cpAvulso').value = Number(serv().preco).toFixed(2);
    desenhar();
    bootstrap.Modal.getOrCreateInstance('#mCalcPac').show();
  }

  // Publica as funções: servicos.js usa abrir; pacotes.js usa as contas.
  window.CALC_PACOTES = { abrir, sugerir, indicado, validade, SESSOES };
})();
