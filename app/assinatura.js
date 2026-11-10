/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "Minha assinatura" do painel (endereço /app/#assinatura). É aqui
 * que a profissional vê o plano dela, escolhe outro, entra na oferta de
 * Fundadora, paga a DuoTech (Pix) e indica amigas.
 * ATENÇÃO: aqui é a profissional pagando a DuoTech. (O sinal que a CLIENTE
 * paga para a profissional é outra coisa, em outras telas.)
 *
 * Esta tela continua abrindo mesmo com o acesso bloqueado (veja checarBloqueio
 * no app/app.js): sem isso, quem atrasou não teria como pagar.
 *
 * Tabelas lidas: planos (os planos à venda), plataforma_config (configuração
 * geral da DuoTech: chave Pix, Asaas ligado?, indicação ligada?...) e
 * faturas (cada cobrança/pagamento do studio).
 * RPCs (funções SQL no banco): minha_assinatura (preço do mês, oferta de
 * Fundadora, vagas), minhas_indicacoes, entrar_lancamento, escolher_plano,
 * informar_pagamento.
 * Edge Function "cobranca" (via D.funcao): gera e confere o Pix automático do Asaas.
 * Usa também window.PIX (js/pix.js) para montar o QR Code do Pix manual.
 *
 * Mapa: 1) textos dos planos · 2) pagina(): busca dados, calcula preços e
 * desenha · 3) botões (Fundadora, ciclo, mudar plano, Pix manual) ·
 * 4) cobrança automática Asaas · 5) Indique e ganhe.
 *
 * Conceitos novos:
 * - PLANOS: basico (Essencial), pro e diamante. Cada plano libera "recursos"
 *   (veja temRecurso no app/app.js).
 * - CICLO: mensal ou anual (o anual sai com "2 meses grátis").
 * - PREÇO DE FUNDADORA (lançamento): as primeiras assinantes ganham um preço
 *   menor, às vezes "travado para sempre", com número limitado de vagas.
 *   É uma estratégia para conseguir as primeiras clientes e recompensar
 *   quem acreditou no sistema no começo.
 * - FATURA: o registro de cada cobrança. status: pendente, em_analise
 *   (ela disse que pagou e a DuoTech vai conferir), paga, recusada, cancelada.
 * - PIX MANUAL: a profissional paga pelo QR e toca "Já paguei"; a DuoTech confere
 *   no banco e confirma no /super.
 * - ASAAS: empresa de cobrança. Gera um Pix que avisa SOZINHO quando foi pago,
 *   sem ninguém precisar conferir. Só aparece se cfg.asaas_ativo.
 */
// =====================================================================
//  Minha assinatura — escolher plano, pagar com Pix, "Já paguei"
// =====================================================================
(function () {
  // D = ferramentas do js/base.js; pegamos só as que esta tela usa.
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, linkWa, C } = D;

  // Inscreve esta tela na lista do roteador (veja app/app.js).
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.assinatura = { titulo: 'Minha assinatura', fn: pagina };

  // 1) TEXTOS DOS PLANOS (só o que aparece no cartão; quem decide o que cada
  // plano libera de verdade é o banco, na coluna "recursos" da tabela planos).
  // o que aparece em cada cartão de plano
  const ITENS = {
    basico: ['Agenda e link de agendamento 24h', 'Clientes com histórico', 'Lembrete no WhatsApp com 1 toque', 'Aviso no celular a cada agendamento'],
    pro: ['<b>Tudo do Essencial</b>', '<b>Sinal pelo Pix</b>: fim das faltas', 'Financeiro, relatórios e estoque', 'Fidelidade, vale-presente e aniversário',
      'Pacotes de sessões e clube de assinatura', 'Ficha de anamnese com assinatura', 'Galeria, avaliações e relâmpago', 'Sua logo e suas cores'],
    diamante: ['<b>Tudo do Pro</b>', '<b>Equipe</b>: até 2 profissionais, cada uma com a sua agenda'],
    // dupla = "Pro + Equipe" (o id no banco continua "dupla")
    dupla: ['<b>Tudo do Pro</b>', '<b>2 profissionais</b> no mesmo studio', 'Cada uma com a sua agenda e a sua cor', 'No link, a cliente escolhe com quem agendar',
      'Mesma sala ou salas separadas: você escolhe', 'Um login só, um pagamento só'],
  };
  // AUTOMACAO: os 2 itens exclusivos do Diamante. Enquanto não foram lançados
  // (cfg.pro_liberado = false), ganham o selo "em breve".
  // NOME_SIT: traduz a situação do studio (vinda do banco) para mostrar na tela.
  const AUTOMACAO = ['<b>WhatsApp automático</b>: confirmação, lembretes e parabéns saem sozinhos', '<b>Assistente IA</b> respondendo suas clientes 24h'];
  const NOME_SIT = { teste: 'Teste grátis', ativa: 'Ativa', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };
  // ciclo fica FORA da função para lembrar a escolha (Mensal/Anual) quando a
  // tela é redesenhada.
  let APP, ciclo = 'mensal';

  // comoEquipe(): explica, em 3 passos, como funciona o plano Pro + Equipe
  // (id "dupla" no banco). Quem já está nele vê o atalho para a tela Equipe.
  function comoEquipe(jaTem) {
    return `<details class="card-db equipe-como mb-3" ${jaTem ? 'open' : ''}>
      <summary class="fw-600" style="color:var(--plum);cursor:pointer"><i class="bi bi-people me-1"></i>Como funciona o Pro + Equipe</summary>
      <p class="small muted mt-2 mb-1">Para studios com <b>duas profissionais</b> (por exemplo, você e uma sócia ou ajudante). Tudo do Pro, com a agenda dividida entre as duas:</p>
      <ol class="small">
        <li><b>Cadastre a equipe</b> em Menu → Equipe: nome e uma cor para cada profissional.</li>
        <li><b>Mesma sala ou salas separadas?</b> Na mesma sala, quando uma está atendendo, o horário fica ocupado para a outra. Em salas separadas, as duas podem atender no mesmo horário.</li>
        <li><b>No link de agendamento</b>, a cliente escolhe com quem quer marcar e só vê os horários livres daquela profissional. Na agenda, cada horário aparece com a cor de quem atende.</li>
      </ol>
      <p class="small muted mb-0">Um login só e um pagamento só para o studio.${jaTem ? ' <a href="#equipe">Ir para a Equipe →</a>' : ''}</p>
    </details>`;
  }

  // 2) pagina(box, app): monta a tela inteira.
  // Promise.all faz as 5 buscas AO MESMO TEMPO (mais rápido do que uma por vez)
  // e espera todas. Cada resposta vem como { data, error } (veja js/base.js):
  // rp = planos, rc = config da plataforma, rf = últimas 12 faturas,
  // rm = minha_assinatura (preços/oferta), rIndica = indicações.
  async function pagina(box, app) {
    APP = app;
    const e = APP.empresa;
    const [rp, rc, rf, rm, rIndica] = await Promise.all([
      sb.from('planos').select('*').eq('ativo', true).order('ordem'),
      sb.from('plataforma_config').select('*').eq('id', 1).maybeSingle(),
      sb.from('faturas').select('*').eq('empresa_id', e.id).order('criado_em', { ascending: false }).limit(12),
      sb.rpc('minha_assinatura', { p_empresa: e.id }),   // studio aberto (vale também quando a DuoTech entra pelo /super)
      sb.rpc('minhas_indicacoes'),
    ]);
    // "|| []" e "|| {}": se não veio nada, usa lista/objeto vazio para não dar erro.
    const indicacoes = rIndica.data || [];
    const planos = rp.data || [], cfg = rc.data || {};
    // cobranças automáticas que ficaram sem pagar não aparecem no histórico
    const faturas = (rf.data || []).filter(f => !(f.forma === 'asaas' && ['pendente', 'cancelada'].includes(f.status)));
    // emBreve(p): o Diamante aparece como "em breve" enquanto não foi lançado,
    // a não ser que o studio já esteja nele.
    // itens(p): a lista de vantagens do cartão de cada plano.
    const emBreve = (p) => p.id === 'diamante' && !cfg.pro_liberado && p.id !== e.plano_id;   // Diamante ainda não lançado
    const itens = (p) => p.id === 'diamante' ? [...ITENS.diamante, ...AUTOMACAO.map(t => cfg.pro_liberado ? t : `${t} <span class="selo teste">em breve</span>`)] : (ITENS[p.id] || []);
    // plano = o plano ATUAL do studio. alvo = o plano que vai ser cobrado.
    // Regra de negócio: subir para um plano mais caro só vale DEPOIS do pagamento
    // (senão a pessoa ganharia o plano melhor sem pagar). Enquanto isso, o
    // pedido fica guardado em empresa.plano_desejado.
    const plano = planos.find(p => p.id === e.plano_id) || planos[0];
    // plano que vai ser cobrado (mudança para um plano mais caro só vale depois do pagamento confirmado)
    const alvo = (e.plano_desejado && planos.find(p => p.id === e.plano_desejado)) || plano;
    // s = situação do acesso (liberado? quantos dias faltam?), calculada no app.js.
    // emAnalise = existe um pagamento que ela informou e a DuoTech ainda vai conferir?
    const s = APP.situacaoAcesso();
    const emAnalise = faturas.find(f => f.status === 'em_analise');
    const ma = rm.data || { valor: alvo.preco };                     // preço do mês (com oferta de lançamento, se tiver)
    // Cálculo do VALOR a pagar:
    // - anual: preco_anual do plano (ou, se não tiver, 12 x o preço mensal);
    // - mensal: o valor que o banco calculou (já com o preço de Fundadora, se tiver).
    // Number(...) garante que é número (do banco pode vir como texto).
    // paraSempre: oferta de Fundadora sem prazo (lanc_meses = 0).
    const lanc = ciclo === 'mensal' && ma.lancamento;
    const valor = ciclo === 'anual' ? Number(alvo.preco_anual || alvo.preco * 12) : Number(ma.valor || alvo.preco);
    const plural = (n) => n === 1 ? '1 mensalidade' : `${n} mensalidades`;
    const paraSempre = ma.lanc_meses === 0 || ma.para_sempre;
    // Faixa da OFERTA DE FUNDADORA (o HTML fica na variável "oferta"):
    // - ma.pode_entrar: ainda tem vaga e ela pode entrar -> cartão com o botão
    //   "Garantir minha vaga" e quantas vagas restam (escassez real ajuda a decidir);
    // - ma.lancamento: ela JÁ é Fundadora -> faixa lembrando o preço e o prazo;
    // - ma.diamante_em_breve: está no Diamante, mas a parte automática ainda não
    //   lançou, então paga o preço do Pro (justo: não cobrar pelo que não existe).
    let oferta = '';
    if (ma.pode_entrar) oferta = `
      <div class="card-db oferta-lanc mb-3">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          <span class="oferta-ic"><i class="bi bi-rocket-takeoff"></i></span>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">Seja Fundadora: Pro por <span class="oferta-preco">${moeda(ma.lanc_preco)}/mês</span> ${paraSempre ? '<b>travado para sempre</b>' : `nos ${ma.lanc_meses} primeiros meses`}${ma.lanc_preco_diamante ? ` + Diamante por ${moeda(ma.lanc_preco_diamante)} quando lançar` : ''}</div>
            <div class="muted small">Preço travado enquanto você for assinante · <b>${ma.vagas_restantes === 1 ? 'resta 1 vaga' : `restam ${ma.vagas_restantes} vagas`}</b></div>
          </div>
          <button class="btn btn-gold" id="btnLanc"><i class="bi bi-lightning-charge me-1"></i>Garantir minha vaga</button>
        </div>
      </div>`;
    else if (ma.lancamento) {
      // só fala do preço do mês se a Fundadora paga MENOS que o normal (senão
      // ficaria "R$ 49,90, depois R$ 49,90"); o Diamante tem os meses dele.
      const comDesconto = Number(ma.valor) + Number(ma.desconto || 0) < Number(ma.normal);
      const mD = ma.lanc_meses_diamante ?? ma.lanc_meses;
      oferta = `
      <div class="faixa mb-3"><i class="bi bi-rocket-takeoff ic"></i><div class="txt"><b>Você é Fundadora 💎</b>${comDesconto ? `: ${moeda(ma.valor)}/mês
        ${ma.restantes ? `por mais ${plural(ma.restantes)}, depois ${moeda(ma.normal)}/mês` : '<b>para sempre</b>'}` : ''}.
        ${ma.lanc_preco_diamante && !ma.diamante_liberado ? `Quando o Diamante lançar: ${moeda(ma.lanc_preco_diamante)}/mês ${mD ? (mD === 1 ? 'no 1º mês' : `nos ${mD} primeiros meses`) : '<b>para sempre</b>'}.` : ''}</div></div>`;
    }
    if (ma.diamante_em_breve) oferta += `
      <div class="faixa mb-3"><i class="bi bi-gem ic"></i><div class="txt"><b>Você está no Diamante.</b> O WhatsApp automático e a IA estão chegando:
        até eles entrarem no ar, você paga o preço do Pro${ma.lancamento ? ' de Fundadora' : ''}.</div></div>`;

    // linhaData: a frase de datas embaixo do nome do plano ("Teste grátis até..."
    // ou "Pago até...").
    let linhaData = '';
    if (e.situacao === 'teste') linhaData = `Teste grátis até <b>${dataBR(e.teste_ate)}</b>${s.dias >= 0 ? ` · faltam ${s.dias} dia(s)` : ''}`;
    else if (e.pago_ate) linhaData = `Pago até <b>${dataBR(e.pago_ate)}</b>`;

    // Agora o HTML da tela inteira, de cima para baixo: cartão do plano atual
    // (+ aviso de pagamento em análise), aviso de mudança de plano pedida, faixa
    // de oferta, botões Mensal/Anual, os cartões dos planos (com preço riscado
    // quando há preço de Fundadora), a caixa de pagamento (Asaas e/ou Pix manual,
    // ou WhatsApp se não houver chave Pix), o histórico de pagamentos e, se
    // ligado, o "Indique e ganhe". Não dá para comentar dentro do texto entre
    // crases (viraria parte da página), por isso a explicação fica aqui.
    box.innerHTML = `
      <div class="card-db mb-3">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          <span class="mais-ic" style="width:48px;height:48px;background:linear-gradient(135deg,var(--rose),var(--gold))"><i class="bi bi-gem"></i></span>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">Plano ${esc(plano.nome)} · <span class="selo ${e.situacao}">${NOME_SIT[e.situacao]}</span></div>
            <div class="muted small">${linhaData}${!s.liberada ? ' · <b class="text-danger">acesso pausado</b>' : ''}</div>
          </div>
        </div>
        ${emAnalise ? `<div class="faixa mt-3 mb-0"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento em análise</b> (${moeda(emAnalise.valor)}).
          Seu acesso está liberado${e.analise_ate ? ` até ${dataBR(e.analise_ate)}` : ''} enquanto a DuoTech confere.</div></div>` : ''}
      </div>

      ${alvo.id !== plano.id ? `<div class="faixa mb-3"><i class="bi bi-arrow-up-circle ic"></i><div class="txt"><b>Mudança para o plano ${esc(alvo.nome)} pedida.</b>
        Ela começa assim que o pagamento de ${moeda(valor)} for confirmado pela DuoTech. Até lá, você continua no ${esc(plano.nome)}.</div></div>` : ''}
      ${oferta}
      <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
        <h2 class="h6 m-0 flex-grow-1" style="color:var(--plum)">${e.situacao === 'teste' ? 'Escolha seu plano' : 'Planos'}</h2>
        <div class="ciclo" id="ciclo"><button data-c="mensal">Mensal</button><button data-c="anual">Anual · 2 meses grátis</button></div>
      </div>
      <div class="row g-3 mb-3">${planos.map(p => {
        const atual = p.id === e.plano_id;
        // Fundadora: preço especial no Pro e no Diamante (quando houver desconto de verdade)
        const pf = { pro: ma.lanc_preco, diamante: ma.lanc_preco_diamante }[p.id];
        const fundadora = ciclo === 'mensal' && (ma.na_oferta || ma.lancamento) && pf && Number(pf) < Number(p.preco) && pf;
        const comOferta = !!fundadora;
        // desconto fixo do studio (ex.: parceira), definido pela DuoTech: vale na mensalidade do plano atual
        const desc = atual && ciclo === 'mensal' ? Number(ma.desconto || 0) : 0;
        const v = Math.max(0, (ciclo === 'anual' ? Number(p.preco_anual || p.preco * 12) : comOferta ? Number(fundadora) : Number(p.preco)) - desc);
        const riscado = comOferta || desc ? `<span class="preco-riscado">${moeda(p.preco)}</span>` : '';
        return `<div class="${planos.length > 3 ? 'col-md-6 col-xl-3' : 'col-lg-4'}"><div class="card-db h-100 plano-card ${atual ? 'escolhido' : ''} ${emBreve(p) ? 'em-breve-plano' : ''}" data-plano="${p.id}">
          <div class="d-flex justify-content-between align-items-start">
            <div><span class="selo ${p.id} mb-2">${{ pro: '<i class="bi bi-stars"></i> ', diamante: '<i class="bi bi-gem"></i> ', dupla: '<i class="bi bi-people"></i> ' }[p.id] || ''}${esc(p.nome)}</span>
              <div class="h3 mb-0 mt-2" style="color:var(--plum)">${riscado}${moeda(v)}<span class="muted fs-6 fw-normal">/${ciclo === 'anual' ? 'ano' : 'mês'}</span></div>
              ${ciclo === 'anual' ? `<div class="muted small">= ${moeda(v / 12)} por mês</div>` : ''}</div>
            ${atual ? '<span class="selo ativa"><i class="bi bi-check2"></i>Seu plano</span>' : p.id === alvo.id ? '<span class="selo teste"><i class="bi bi-hourglass-split"></i>Após o pagamento</span>' : emBreve(p) ? '<span class="selo teste"><i class="bi bi-hourglass-split"></i>Em breve</span>' : ''}
          </div>
          <ul class="list-unstyled small my-3">
            ${itens(p).map(t => `<li class="mb-1"><i class="bi bi-check2 me-1" style="color:var(--ok)"></i>${t}</li>`).join('')}
          </ul>
          ${atual || p.id === alvo.id ? '' : emBreve(p) ? '<button class="btn btn-soft w-100" disabled><i class="bi bi-hourglass-split me-1"></i>Chega em breve · a DuoTech te avisa</button>'
            : `<button class="btn btn-soft w-100" data-escolher="${p.id}">Mudar para o ${esc(p.nome)}</button>`}
        </div></div>`; }).join('')}</div>
      ${planos.some(p => p.id === 'dupla') ? comoEquipe(['dupla', 'diamante'].includes(e.plano_id)) : ''}

      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db pix-box h-100">
          <div class="card-titulo justify-content-center"><h3><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i> Pagar · ${moeda(valor)}</h3></div>
          ${cfg.asaas_ativo ? `
            <div id="autoPag">
              <p class="small muted mb-2">Pix com <b>confirmação na hora</b>: pagou, seu acesso já fica liberado. Também dá para pagar com cartão ou boleto.</p>
              <div id="docBox" class="d-none mb-2 text-start"><label class="form-label small mb-1">Seu CPF ou CNPJ (pedido para emitir a cobrança)</label>
                <input class="form-control" id="docNum" inputmode="numeric" maxlength="18" placeholder="000.000.000-00"></div>
              <button class="btn btn-rose w-100" id="btnGerarPix"><i class="bi bi-qr-code me-1"></i>Gerar Pix de ${moeda(valor)}</button>
              <div id="autoRes"></div>
            </div>
            <details class="mt-3 text-start"><summary class="small muted">Prefiro pagar o Pix direto e mandar o comprovante</summary><div class="mt-2 text-center">` : ''}
${cfg.pix_chave ? `
            <div class="pix-qr" id="pixQr"></div>
            <div class="muted small mb-2">Abra o app do banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
            <div class="pix-copia" id="pixCopia"></div>
            <div class="d-grid gap-2 mt-3">
              <button class="btn btn-soft" id="pixCopiar"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
              <button class="btn btn-rose" id="jaPaguei" ${emAnalise ? 'disabled' : ''}><i class="bi bi-check2-circle me-1"></i>${emAnalise ? 'Pagamento já informado' : 'Já paguei'}</button>
            </div>
            <div class="muted small mt-2">Recebedor: ${esc(cfg.pix_nome || '')} · ${C.EMPRESA_DONA || 'DuoTech'}</div>`
          : `<p class="muted">Combine o pagamento com a DuoTech pelo WhatsApp.</p>
             <a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(C.SUPORTE_WHATSAPP, `Olá! Quero pagar o plano ${alvo.nome} (${moeda(valor)}) do studio ${e.nome}.`)}"><i class="bi bi-whatsapp me-1"></i>Falar com a DuoTech</a>`}

          ${cfg.asaas_ativo ? '</div></details>' : ''}
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-receipt me-1" style="color:var(--rose)"></i> Pagamentos</h3></div>
          <div class="lista">${faturas.map(f => `<div class="item"><div class="corpo"><div class="t">${moeda(f.valor)} · ${f.ciclo === 'anual' ? 'anual' : 'mensal'}</div>
            <div class="s">${dataBR(f.criado_em)}${f.pago_em ? ' · confirmado ' + dataBR(f.pago_em) : ''}</div></div>
            <span class="selo ${{ paga: 'ativa', em_analise: 'teste', recusada: 'bloqueada' }[f.status] || 'agendado'}">${{ paga: 'Pago', em_analise: 'Em análise', recusada: 'Não confirmado', pendente: 'Pendente' }[f.status] || f.status}</span></div>`).join('')
            || '<div class="vazio py-3"><i class="bi bi-receipt"></i>Nenhum pagamento ainda.</div>'}</div>
          <a class="btn btn-ghost w-100 mt-3" target="_blank" rel="noopener" href="${linkWa(cfg.whatsapp || C.SUPORTE_WHATSAPP, `Olá! Tenho uma dúvida sobre a assinatura do studio ${e.nome}.`)}"><i class="bi bi-headset me-1"></i>Falar com a DuoTech</a>
        </div></div>
      </div>
      ${cfg.indicacao_ativa ? indicaHtml(e, indicacoes) : ''}`;

    // 3) LIGAR OS BOTÕES. Primeiro, marca qual ciclo (Mensal/Anual) está ativo.
    $$('#ciclo button').forEach(b => b.classList.toggle('ativo', b.dataset.c === ciclo));
    // "Garantir minha vaga" (Fundadora): confirma com a pessoa, chama a rpc
    // entrar_lancamento (é o banco que confere se ainda há vaga: a regra fica
    // no servidor, onde ninguém consegue burlar), recarrega o studio e redesenha a tela.
    if ($('#btnLanc')) $('#btnLanc').onclick = async () => {
      if (!confirm(paraSempre ? `Garantir o Pro por ${moeda(ma.lanc_preco)}/mês travado para sempre (e o Diamante por ${moeda(ma.lanc_preco_diamante || 0)} quando lançar), como Fundadora?`
        : `Garantir o Pro por ${moeda(ma.lanc_preco)}/mês nos ${ma.lanc_meses} primeiros meses (depois ${moeda(ma.normal)})?`)) return;
      const b = $('#btnLanc'); carregando(b, true, 'Garantindo...');
      const { error } = await sb.rpc('entrar_lancamento');
      if (error) { carregando(b, false); toast(erroPt(error), 'erro'); return APP.recarregarPagina(); }
      await APP.recarregarEmpresa(); ciclo = 'mensal';
      toast('Vaga garantida! 💎 Agora você é Fundadora.', 'ok'); APP.recarregarPagina();
    };
    // Troca Mensal/Anual: guarda a escolha em "ciclo" e redesenha (os preços mudam).
    // closest('button') acha o botão mesmo se o toque foi no texto dentro dele.
    $('#ciclo').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { ciclo = b.dataset.c; APP.recarregarPagina(); } };
    // "Mudar para o plano X": a rpc escolher_plano decide no banco. Se o plano é
    // mais caro, volta pendente = true (só muda depois do pagamento); se é mais
    // barato (ou se ela ainda está no teste grátis), muda na hora.
    $$('[data-escolher]').forEach(b => b.onclick = async () => {
      const p = planos.find(x => x.id === b.dataset.escolher);
      if (!confirm(`Mudar para o plano ${p.nome} (${moeda(p.preco)}/mês)?`)) return;
      const { data, error } = await sb.rpc('escolher_plano', { p_plano: p.id, p_empresa: APP.empresa.id });   // p_empresa: vale quando a DuoTech entra pelo /super
      if (error) return toast(erroPt(error), 'erro');
      await APP.recarregarEmpresa();
      toast(data && data.pendente ? `Pedido registrado! O plano ${p.nome} começa quando o pagamento for confirmado.` : `Plano ${p.nome} escolhido! ✨`, 'ok');
      APP.recarregarPagina();
    });

    // Liga os botões do "Indique e ganhe" e, se o Asaas estiver ativo, o Pix automático.
    if (cfg.indicacao_ativa) ligarIndica(e);

    if (cfg.asaas_ativo) ligarAutomatico(e, valor);
    // PIX MANUAL: só se a DuoTech cadastrou a chave Pix e o js/pix.js carregou.
    // window.PIX.payload monta o "código copia e cola" com chave, nome, cidade e
    // valor; txid é uma identificação (BTY + slug do studio, máximo 25 letras)
    // para a DuoTech reconhecer no extrato quem pagou. qrSvg desenha o QR Code.
    if (cfg.pix_chave && window.PIX) {
      const codigo = window.PIX.payload({ tipo: cfg.pix_tipo, chave: cfg.pix_chave, nome: cfg.pix_nome, cidade: cfg.pix_cidade, valor,
        txid: ('BTY' + e.slug.replace(/[^a-z0-9]/g, '')).toUpperCase().slice(0, 25), descricao: `${alvo.nome} ${e.nome}` });
      $('#pixQr').innerHTML = window.PIX.qrSvg(codigo);
      $('#pixCopia').textContent = codigo;
      $('#pixCopiar').onclick = async () => { try { await navigator.clipboard.writeText(codigo); toast('Código Pix copiado! Cole no app do banco.', 'ok'); } catch (err) { toast('Selecione e copie o código acima.', 'info'); } };
      // "Já paguei": a rpc informar_pagamento cria uma fatura "em_analise".
      // Regra de negócio: enquanto a DuoTech confere, o acesso continua liberado
      // (analise_ate), para a profissional não ser bloqueada por demora nossa.
      // Depois oferece mandar o comprovante no WhatsApp, que agiliza a conferência.
      $('#jaPaguei').onclick = async () => {
        if (!confirm(`Confirma que pagou ${moeda(valor)} pelo Pix?`)) return;
        const b = $('#jaPaguei'); carregando(b, true, 'Enviando...');
        const { error } = await sb.rpc('informar_pagamento', { p_ciclo: ciclo });
        carregando(b, false);
        if (error) return toast(erroPt(error), 'erro');
        await APP.recarregarEmpresa();
        toast('Obrigada! A DuoTech vai conferir e confirmar. 💖', 'ok');
        if (confirm('Quer mandar o comprovante no WhatsApp da DuoTech? (ajuda a confirmar mais rápido)'))
          window.open(linkWa(cfg.whatsapp || C.SUPORTE_WHATSAPP, `Olá! Paguei o plano ${alvo.nome} (${moeda(valor)}) do studio ${e.nome}. Segue o comprovante:`), '_blank');
        APP.recarregarPagina();
      };
    }
  }

  // 4) COBRANÇA AUTOMÁTICA (ASAAS)
  // A Edge Function "cobranca" fala com o Asaas (lá no servidor, porque precisa
  // da chave secreta do Asaas, que nunca pode ir para o navegador).
  // - acao 'pagar': gera a cobrança e devolve o Pix (imagem do QR + copia e cola)
  //   e um link para cartão/boleto. O Asaas exige CPF ou CNPJ: se faltar, a
  //   função responde precisa_documento e mostramos o campo.
  // - acao 'status': diz se aquela fatura já foi paga.
  // "vigia" guarda o relógio (setInterval) que fica conferindo o pagamento;
  // clearInterval(vigia) desliga um relógio antigo antes de começar outro.
  // ---------- cobrança automática (Asaas): Pix que confirma sozinho ----------
  let vigia = null;
  function ligarAutomatico(e, valor) {
    const b = $('#btnGerarPix'); if (!b) return;
    clearInterval(vigia);
    b.onclick = async () => {
      // replace(/\D/g, '') tira tudo que não é número (pontos, traço, barra).
      const doc = ($('#docNum').value || '').replace(/\D/g, '');
      carregando(b, true, 'Gerando...');
      let r;
      try { r = await D.funcao('cobranca', { acao: 'pagar', ciclo, p_empresa: e.id, cpf_cnpj: doc || undefined }); }
      catch (err) { carregando(b, false); return toast(erroPt(err), 'erro'); }
      carregando(b, false);
      if (r.precisa_documento) { $('#docBox').classList.remove('d-none'); $('#docNum').focus(); return toast('Coloque seu CPF ou CNPJ e toque de novo.', 'info'); }
      if (r.erro) return toast(r.erro, 'erro');
      $('#docBox').classList.add('d-none'); b.classList.add('d-none');
      // Mostra o QR do Pix (a imagem vem pronta do Asaas, em base64), o código
      // copia e cola, o link de cartão/boleto e a mensagem "Esperando o pagamento".
      $('#autoRes').innerHTML = `
        ${r.pix ? `<img class="pix-img" alt="QR Code Pix" src="data:image/png;base64,${r.pix.imagem}">
          <div class="muted small mb-2">Abra o app do banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
          <div class="pix-copia">${esc(r.pix.copia_cola)}</div>
          <button class="btn btn-soft w-100 mt-2" id="autoCopiar"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>` : ''}
        ${r.link ? `<a class="btn btn-ghost w-100 mt-2" href="${esc(r.link)}" target="_blank" rel="noopener"><i class="bi bi-credit-card me-1"></i>Pagar com cartão ou boleto</a>` : ''}
        <div class="small mt-2" id="autoStatus"><span class="spinner-border spinner-border-sm me-1"></span>Esperando o pagamento… pode deixar esta tela aberta.</div>`;
      const c = $('#autoCopiar'); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(r.pix.copia_cola); toast('Código Pix copiado! Cole no app do banco.', 'ok'); } catch (err) { toast('Selecione e copie o código acima.', 'info'); } };
      // confere a cada 5 s se o Asaas já confirmou (até 15 min)
      // setInterval roda a função a cada 5000 ms (5 s). 180 voltas x 5 s = 15 min.
      // Para sozinho se ela saiu da tela (autoStatus sumiu) ou se passou do tempo.
      // Quando o status vira 'paga': mostra "confirmado", recarrega os dados do
      // studio (acesso liberado) e redesenha a tela depois de 1,5 s.
      let voltas = 0;
      vigia = setInterval(async () => {
        if (!document.getElementById('autoStatus') || ++voltas > 180) return clearInterval(vigia);
        const st = await D.funcao('cobranca', { acao: 'status', fatura_id: r.fatura_id, p_empresa: e.id }).catch(() => null);
        if (st && st.status === 'paga') {
          clearInterval(vigia);
          $('#autoStatus').innerHTML = '<b style="color:var(--ok)"><i class="bi bi-check-circle-fill me-1"></i>Pagamento confirmado! Obrigada 💖</b>';
          toast('Pagamento confirmado! Seu acesso está liberado. 💖', 'ok');
          await APP.recarregarEmpresa(); setTimeout(() => APP.recarregarPagina(), 1500);
        }
      }, 5000);
    };
  }

  // 5) INDIQUE E GANHE: cada studio tem um link (site + ?indica=slug).
  // Quando a amiga indicada assina e paga a 1ª mensalidade, quem indicou ganha
  // 1 mês grátis (essa conta é feita no banco). encodeURIComponent deixa o
  // slug seguro para ir dentro de um endereço.
  // ---------- Indique e ganhe ----------
  const linkIndica = (e) => `${location.origin}/?indica=${encodeURIComponent(e.slug)}`;
  // indicaHtml(e, lista): devolve o HTML do cartão (o link, os botões e a lista
  // de amigas indicadas com "Testando" ou "+1 mês"). ganhos = quantas já deram prêmio.
  function indicaHtml(e, lista) {
    const ganhos = lista.filter(i => i.status === 'ganhou').length;
    return `
      <div class="card-db mt-3 indica">
        <div class="d-flex flex-wrap gap-3 align-items-center mb-2">
          <span class="oferta-ic"><i class="bi bi-gift"></i></span>
          <div class="flex-grow-1"><div class="fw-600" style="color:var(--plum)">Indique e ganhe 1 mês grátis 💖</div>
            <div class="muted small">Indique uma amiga profissional. Quando ela assinar e pagar a primeira mensalidade, você ganha 1 mês. Sem limite!</div></div>
          ${ganhos ? `<span class="selo ativa"><i class="bi bi-trophy"></i>${ganhos} mês(es) ganho(s)</span>` : ''}
        </div>
        <div class="indica-link mb-2" id="indLink">${esc(linkIndica(e))}</div>
        <div class="d-flex flex-wrap gap-2">
          <button class="btn btn-soft btn-sm" id="indCopiar"><i class="bi bi-clipboard me-1"></i>Copiar link</button>
          <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" id="indWa"><i class="bi bi-whatsapp me-1"></i>Mandar para uma amiga</a>
        </div>
        ${lista.length ? `<div class="lista mt-3">${lista.map(i => `<div class="item"><div class="corpo"><div class="t">${esc(i.nome)}</div>
          <div class="s">indicada em ${dataBR(i.criado_em)}${i.premiado_em ? ' · ganhou em ' + dataBR(i.premiado_em) : ''}</div></div>
          ${i.status === 'ganhou' ? '<span class="selo ativa"><i class="bi bi-gift"></i>+1 mês</span>' : '<span class="selo teste">Testando</span>'}</div>`).join('')}</div>` : ''}
      </div>`;
  }
  // ligarIndica(e): liga o botão do WhatsApp (com texto pronto de indicação) e
  // o botão de copiar o link. linkWa('', txt) abre o WhatsApp para ela
  // escolher o contato.
  function ligarIndica(e) {
    const link = linkIndica(e);
    const txt = `Amiga, olha o sistema que eu uso no studio 💖 As clientes agendam sozinhas pelo link, pagam o sinal no Pix e eu mando o lembrete no WhatsApp com 1 toque. Testa grátis: ${link}`;
    if ($('#indWa')) $('#indWa').href = linkWa('', txt);
    if ($('#indCopiar')) $('#indCopiar').onclick = async () => {
      try { await navigator.clipboard.writeText(link); toast('Link copiado! Cole no WhatsApp ou no Instagram. 💖', 'ok'); }
      catch (err) { toast('Segure o dedo no link para copiar.', 'info'); }
    };
  }
})();
