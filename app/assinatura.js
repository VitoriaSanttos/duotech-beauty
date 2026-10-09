// =====================================================================
//  Minha assinatura — escolher plano, pagar com Pix, "Já paguei"
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, linkWa, C } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.assinatura = { titulo: 'Minha assinatura', fn: pagina };

  // o que aparece em cada cartão de plano
  const ITENS = {
    basico: ['Agenda e link de agendamento 24h', 'Clientes com histórico', 'Lembrete no WhatsApp com 1 toque', 'Aviso no celular a cada agendamento'],
    pro: ['<b>Tudo do Essencial</b>', '<b>Sinal pelo Pix</b>: fim das faltas', 'Financeiro, relatórios e estoque', 'Fidelidade, vale-presente e aniversário',
      'Pacotes de sessões e clube de assinatura', 'Ficha de anamnese com assinatura', 'Galeria, avaliações e relâmpago', 'Sua logo e suas cores'],
    diamante: ['<b>Tudo do Pro</b>'],
  };
  const AUTOMACAO = ['<b>WhatsApp automático</b>: confirmação, lembretes e parabéns saem sozinhos', '<b>Assistente IA</b> respondendo suas clientes 24h'];
  const NOME_SIT = { teste: 'Teste grátis', ativa: 'Ativa', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };
  let APP, ciclo = 'mensal';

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
    const indicacoes = rIndica.data || [];
    const planos = rp.data || [], cfg = rc.data || {};
    // cobranças automáticas que ficaram sem pagar não aparecem no histórico
    const faturas = (rf.data || []).filter(f => !(f.forma === 'asaas' && ['pendente', 'cancelada'].includes(f.status)));
    const emBreve = (p) => p.id === 'diamante' && !cfg.pro_liberado && p.id !== e.plano_id;   // Diamante ainda não lançado
    const itens = (p) => p.id === 'diamante' ? [...ITENS.diamante, ...AUTOMACAO.map(t => cfg.pro_liberado ? t : `${t} <span class="selo teste">em breve</span>`)] : (ITENS[p.id] || []);
    const plano = planos.find(p => p.id === e.plano_id) || planos[0];
    // plano que vai ser cobrado (mudança para um plano mais caro só vale depois do pagamento confirmado)
    const alvo = (e.plano_desejado && planos.find(p => p.id === e.plano_desejado)) || plano;
    const s = APP.situacaoAcesso();
    const emAnalise = faturas.find(f => f.status === 'em_analise');
    const ma = rm.data || { valor: alvo.preco };                     // preço do mês (com oferta de lançamento, se tiver)
    const lanc = ciclo === 'mensal' && ma.lancamento;
    const valor = ciclo === 'anual' ? Number(alvo.preco_anual || alvo.preco * 12) : Number(ma.valor || alvo.preco);
    const plural = (n) => n === 1 ? '1 mensalidade' : `${n} mensalidades`;
    const paraSempre = ma.lanc_meses === 0 || ma.para_sempre;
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
    else if (ma.lancamento) oferta = `
      <div class="faixa mb-3"><i class="bi bi-rocket-takeoff ic"></i><div class="txt"><b>Você é Fundadora 💎</b>: ${moeda(ma.valor)}/mês
        ${ma.restantes ? `por mais ${plural(ma.restantes)}, depois ${moeda(ma.normal)}/mês` : '<b>para sempre</b>'}.
        ${ma.lanc_preco_diamante && !ma.diamante_liberado ? `Quando o Diamante lançar: 7 dias grátis e ${moeda(ma.lanc_preco_diamante)}/mês${ma.lanc_meses ? ` nos ${ma.lanc_meses} primeiros meses` : ''}.` : ''}</div></div>`;
    if (ma.diamante_em_breve) oferta += `
      <div class="faixa mb-3"><i class="bi bi-gem ic"></i><div class="txt"><b>Você está no Diamante.</b> O WhatsApp automático e a IA estão chegando:
        até eles entrarem no ar, você paga o preço do Pro${ma.lancamento ? ' de Fundadora' : ''}.</div></div>`;

    let linhaData = '';
    if (e.situacao === 'teste') linhaData = `Teste grátis até <b>${dataBR(e.teste_ate)}</b>${s.dias >= 0 ? ` · faltam ${s.dias} dia(s)` : ''}`;
    else if (e.pago_ate) linhaData = `Pago até <b>${dataBR(e.pago_ate)}</b>`;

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
        const v = ciclo === 'anual' ? Number(p.preco_anual || p.preco * 12) : comOferta ? Number(fundadora) : Number(p.preco);
        const riscado = comOferta ? `<span class="preco-riscado">${moeda(p.preco)}</span>` : '';
        return `<div class="col-lg-4"><div class="card-db h-100 plano-card ${atual ? 'escolhido' : ''} ${emBreve(p) ? 'em-breve-plano' : ''}" data-plano="${p.id}">
          <div class="d-flex justify-content-between align-items-start">
            <div><span class="selo ${p.id} mb-2">${{ pro: '<i class="bi bi-stars"></i> ', diamante: '<i class="bi bi-gem"></i> ' }[p.id] || ''}${esc(p.nome)}</span>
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

    $$('#ciclo button').forEach(b => b.classList.toggle('ativo', b.dataset.c === ciclo));
    if ($('#btnLanc')) $('#btnLanc').onclick = async () => {
      if (!confirm(paraSempre ? `Garantir o Pro por ${moeda(ma.lanc_preco)}/mês travado para sempre (e o Diamante por ${moeda(ma.lanc_preco_diamante || 0)} quando lançar), como Fundadora?`
        : `Garantir o Pro por ${moeda(ma.lanc_preco)}/mês nos ${ma.lanc_meses} primeiros meses (depois ${moeda(ma.normal)})?`)) return;
      const b = $('#btnLanc'); carregando(b, true, 'Garantindo...');
      const { error } = await sb.rpc('entrar_lancamento');
      if (error) { carregando(b, false); toast(erroPt(error), 'erro'); return APP.recarregarPagina(); }
      await APP.recarregarEmpresa(); ciclo = 'mensal';
      toast('Vaga garantida! 💎 Agora você é Fundadora.', 'ok'); APP.recarregarPagina();
    };
    $('#ciclo').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { ciclo = b.dataset.c; APP.recarregarPagina(); } };
    $$('[data-escolher]').forEach(b => b.onclick = async () => {
      const p = planos.find(x => x.id === b.dataset.escolher);
      if (!confirm(`Mudar para o plano ${p.nome} (${moeda(p.preco)}/mês)?`)) return;
      const { data, error } = await sb.rpc('escolher_plano', { p_plano: p.id });
      if (error) return toast(erroPt(error), 'erro');
      await APP.recarregarEmpresa();
      toast(data && data.pendente ? `Pedido registrado! O plano ${p.nome} começa quando o pagamento for confirmado.` : `Plano ${p.nome} escolhido! ✨`, 'ok');
      APP.recarregarPagina();
    });

    if (cfg.indicacao_ativa) ligarIndica(e);

    if (cfg.asaas_ativo) ligarAutomatico(e, valor);
    if (cfg.pix_chave && window.PIX) {
      const codigo = window.PIX.payload({ tipo: cfg.pix_tipo, chave: cfg.pix_chave, nome: cfg.pix_nome, cidade: cfg.pix_cidade, valor,
        txid: ('BTY' + e.slug.replace(/[^a-z0-9]/g, '')).toUpperCase().slice(0, 25), descricao: `${alvo.nome} ${e.nome}` });
      $('#pixQr').innerHTML = window.PIX.qrSvg(codigo);
      $('#pixCopia').textContent = codigo;
      $('#pixCopiar').onclick = async () => { try { await navigator.clipboard.writeText(codigo); toast('Código Pix copiado! Cole no app do banco.', 'ok'); } catch (err) { toast('Selecione e copie o código acima.', 'info'); } };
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

  // ---------- cobrança automática (Asaas): Pix que confirma sozinho ----------
  let vigia = null;
  function ligarAutomatico(e, valor) {
    const b = $('#btnGerarPix'); if (!b) return;
    clearInterval(vigia);
    b.onclick = async () => {
      const doc = ($('#docNum').value || '').replace(/\D/g, '');
      carregando(b, true, 'Gerando...');
      let r;
      try { r = await D.funcao('cobranca', { acao: 'pagar', ciclo, p_empresa: e.id, cpf_cnpj: doc || undefined }); }
      catch (err) { carregando(b, false); return toast(erroPt(err), 'erro'); }
      carregando(b, false);
      if (r.precisa_documento) { $('#docBox').classList.remove('d-none'); $('#docNum').focus(); return toast('Coloque seu CPF ou CNPJ e toque de novo.', 'info'); }
      if (r.erro) return toast(r.erro, 'erro');
      $('#docBox').classList.add('d-none'); b.classList.add('d-none');
      $('#autoRes').innerHTML = `
        ${r.pix ? `<img class="pix-img" alt="QR Code Pix" src="data:image/png;base64,${r.pix.imagem}">
          <div class="muted small mb-2">Abra o app do banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
          <div class="pix-copia">${esc(r.pix.copia_cola)}</div>
          <button class="btn btn-soft w-100 mt-2" id="autoCopiar"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>` : ''}
        ${r.link ? `<a class="btn btn-ghost w-100 mt-2" href="${esc(r.link)}" target="_blank" rel="noopener"><i class="bi bi-credit-card me-1"></i>Pagar com cartão ou boleto</a>` : ''}
        <div class="small mt-2" id="autoStatus"><span class="spinner-border spinner-border-sm me-1"></span>Esperando o pagamento… pode deixar esta tela aberta.</div>`;
      const c = $('#autoCopiar'); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(r.pix.copia_cola); toast('Código Pix copiado! Cole no app do banco.', 'ok'); } catch (err) { toast('Selecione e copie o código acima.', 'info'); } };
      // confere a cada 5 s se o Asaas já confirmou (até 15 min)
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

  // ---------- Indique e ganhe ----------
  const linkIndica = (e) => `${location.origin}/?indica=${encodeURIComponent(e.slug)}`;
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
