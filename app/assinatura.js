// =====================================================================
//  Minha assinatura — escolher plano, pagar com Pix, "Já paguei"
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, linkWa, C } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.assinatura = { titulo: 'Minha assinatura', fn: pagina };

  const TUDO = ['Agenda completa e link de agendamento', 'Clientes com histórico e ficha', 'Clube fidelidade, ranking e prêmios',
    'Aniversário com vale-presente', 'Financeiro e relatórios (dia, semana, mês)', 'Personalizar logo, foto e cores',
    'Avisos no celular a cada agendamento', 'WhatsApp com 1 toque (mensagens prontas)'];
  const NOME_SIT = { teste: 'Teste grátis', ativa: 'Ativa', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };
  let APP, ciclo = 'mensal';

  async function pagina(box, app) {
    APP = app;
    const e = APP.empresa;
    const [rp, rc, rf, rm] = await Promise.all([
      sb.from('planos').select('*').eq('ativo', true).order('ordem'),
      sb.from('plataforma_config').select('*').eq('id', 1).maybeSingle(),
      sb.from('faturas').select('*').eq('empresa_id', e.id).order('criado_em', { ascending: false }).limit(12),
      sb.rpc('minha_assinatura'),
    ]);
    const planos = rp.data || [], cfg = rc.data || {}, faturas = rf.data || [];
    const emBreve = (p) => p.id === 'pro' && !cfg.pro_liberado && p.id !== e.plano_id;   // Pro ainda não liberado pela DuoTech
    const plano = planos.find(p => p.id === e.plano_id) || planos[0];
    // plano que vai ser cobrado (mudança para um plano mais caro só vale depois do pagamento confirmado)
    const alvo = (e.plano_desejado && planos.find(p => p.id === e.plano_desejado)) || plano;
    const s = APP.situacaoAcesso();
    const emAnalise = faturas.find(f => f.status === 'em_analise');
    const ma = rm.data || { valor: alvo.preco };                     // preço do mês (com oferta de lançamento, se tiver)
    const lanc = ciclo === 'mensal' && ma.lancamento;
    const valor = ciclo === 'anual' ? Number(alvo.preco_anual || alvo.preco * 12) : Number(ma.valor || alvo.preco);
    const plural = (n) => n === 1 ? '1 mensalidade' : `${n} mensalidades`;
    let oferta = '';
    if (ma.pode_entrar) oferta = `
      <div class="card-db oferta-lanc mb-3">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          <span class="oferta-ic"><i class="bi bi-rocket-takeoff"></i></span>
          <div class="flex-grow-1">
            <div class="fw-600" style="color:var(--plum)">Oferta de lançamento: <span class="oferta-preco">${moeda(ma.lanc_preco)}/mês</span> nos ${ma.lanc_meses} primeiros meses</div>
            <div class="muted small">Depois volta para ${moeda(ma.normal)}. Plano Básico com tudo incluso · <b>${ma.vagas_restantes === 1 ? 'resta 1 vaga' : `restam ${ma.vagas_restantes} vagas`}</b></div>
          </div>
          <button class="btn btn-gold" id="btnLanc"><i class="bi bi-lightning-charge me-1"></i>Garantir minha vaga</button>
        </div>
      </div>`;
    else if (ma.lancamento) oferta = `
      <div class="faixa mb-3"><i class="bi bi-rocket-takeoff ic"></i><div class="txt"><b>Você tem o preço de lançamento</b>: ${moeda(ma.valor)}/mês
        por mais ${plural(ma.restantes)}. Depois, ${moeda(ma.normal)}/mês.</div></div>`;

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
        <h2 class="h6 m-0 flex-grow-1" style="color:var(--plum)">${e.situacao === 'teste' && cfg.pro_liberado ? 'Escolha seu plano (os dois têm 7 dias grátis)' : 'Seu plano'}</h2>
        <div class="ciclo" id="ciclo"><button data-c="mensal">Mensal</button><button data-c="anual">Anual · 2 meses grátis</button></div>
      </div>
      <div class="row g-3 mb-3">${planos.map(p => {
        const atual = p.id === e.plano_id;
        const v = ciclo === 'anual' ? Number(p.preco_anual || p.preco * 12) : (lanc && p.id === e.plano_id) ? Number(ma.valor) : Number(p.preco);
        const riscado = lanc && p.id === e.plano_id ? `<span class="preco-riscado">${moeda(p.preco)}</span>` : '';
        return `<div class="col-md-6"><div class="card-db h-100 plano-card ${atual ? 'escolhido' : ''} ${emBreve(p) ? 'em-breve-plano' : ''}" data-plano="${p.id}">
          <div class="d-flex justify-content-between align-items-start">
            <div><span class="selo ${p.id} mb-2">${p.id === 'pro' ? '<i class="bi bi-stars"></i> ' : ''}${esc(p.nome)}</span>
              <div class="h3 mb-0 mt-2" style="color:var(--plum)">${riscado}${moeda(v)}<span class="muted fs-6 fw-normal">/${ciclo === 'anual' ? 'ano' : 'mês'}</span></div>
              ${ciclo === 'anual' ? `<div class="muted small">= ${moeda(v / 12)} por mês</div>` : ''}</div>
            ${atual ? '<span class="selo ativa"><i class="bi bi-check2"></i>Seu plano</span>' : p.id === alvo.id ? '<span class="selo teste"><i class="bi bi-hourglass-split"></i>Após o pagamento</span>' : emBreve(p) ? '<span class="selo teste"><i class="bi bi-hourglass-split"></i>Em breve</span>' : ''}
          </div>
          <ul class="list-unstyled small my-3">
            ${p.id === 'pro' ? `<li class="mb-1"><i class="bi bi-check2-all me-1" style="color:var(--ok)"></i><b>Tudo do Básico</b></li>
              <li class="mb-1"><i class="bi bi-robot me-1" style="color:var(--ok)"></i><b>WhatsApp automático</b>: confirmação, lembretes, parabéns com vale, pós e retorno saem sozinhos</li>`
              : TUDO.map(t => `<li class="mb-1"><i class="bi bi-check2 me-1" style="color:var(--ok)"></i>${t}</li>`).join('')}
          </ul>
          ${atual || p.id === alvo.id ? '' : emBreve(p) ? '<button class="btn btn-soft w-100" disabled><i class="bi bi-hourglass-split me-1"></i>Chega em breve · a DuoTech te avisa</button>'
            : `<button class="btn btn-soft w-100" data-escolher="${p.id}">Mudar para o ${esc(p.nome)}</button>`}
        </div></div>`; }).join('')}</div>

      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db pix-box h-100">
          <div class="card-titulo justify-content-center"><h3><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i> Pagar com Pix · ${moeda(valor)}</h3></div>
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
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-receipt me-1" style="color:var(--rose)"></i> Pagamentos</h3></div>
          <div class="lista">${faturas.map(f => `<div class="item"><div class="corpo"><div class="t">${moeda(f.valor)} · ${f.ciclo === 'anual' ? 'anual' : 'mensal'}</div>
            <div class="s">${dataBR(f.criado_em)}${f.pago_em ? ' · confirmado ' + dataBR(f.pago_em) : ''}</div></div>
            <span class="selo ${{ paga: 'ativa', em_analise: 'teste', recusada: 'bloqueada' }[f.status] || 'agendado'}">${{ paga: 'Pago', em_analise: 'Em análise', recusada: 'Não confirmado', pendente: 'Pendente' }[f.status] || f.status}</span></div>`).join('')
            || '<div class="vazio py-3"><i class="bi bi-receipt"></i>Nenhum pagamento ainda.</div>'}</div>
          <a class="btn btn-ghost w-100 mt-3" target="_blank" rel="noopener" href="${linkWa(cfg.whatsapp || C.SUPORTE_WHATSAPP, `Olá! Tenho uma dúvida sobre a assinatura do studio ${e.nome}.`)}"><i class="bi bi-headset me-1"></i>Falar com a DuoTech</a>
        </div></div>
      </div>`;

    $$('#ciclo button').forEach(b => b.classList.toggle('ativo', b.dataset.c === ciclo));
    if ($('#btnLanc')) $('#btnLanc').onclick = async () => {
      if (!confirm(`Garantir o preço de lançamento: ${moeda(ma.lanc_preco)}/mês nos ${ma.lanc_meses} primeiros meses (depois ${moeda(ma.normal)})?`)) return;
      const b = $('#btnLanc'); carregando(b, true, 'Garantindo...');
      const { error } = await sb.rpc('entrar_lancamento');
      if (error) { carregando(b, false); toast(erroPt(error), 'erro'); return APP.recarregarPagina(); }
      await APP.recarregarEmpresa(); ciclo = 'mensal';
      toast('Vaga garantida! 🚀 Seu preço agora é de lançamento.', 'ok'); APP.recarregarPagina();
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
})();
