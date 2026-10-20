/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Desenha a tela "Vendas online" do painel (/app, endereço #vendas).
 * São coisas que a cliente COMPRA pelo link público e paga pelo Pix direto
 * para a profissional (o sistema não passa dinheiro por nenhuma maquininha):
 *   1. Vale-presente ...... alguém compra um valor (ou um serviço) para dar de
 *                           presente; recebe um cartão bonito com um código.
 *   2. Clube de assinatura  a cliente paga uma mensalidade e ganha serviços
 *                           todo mês (ex.: 2 designs de sobrancelha por mês).
 *
 * Como o pagamento é Pix "na mão", o sistema não sabe sozinho se o dinheiro
 * caiu. Por isso existe o passo "Recebi o Pix": a profissional confere no
 * banco dela e confirma aqui. Só então o vale passa a valer / a assinatura
 * fica em dia e o valor entra no Financeiro.
 *
 * Tabelas: presentes, clube_planos, clube_assinaturas, servicos, clientes.
 * Função do banco (rpc): clube_confirmar — renova a assinatura por 1 mês e
 * lança a mensalidade no financeiro, tudo de uma vez lá no servidor.
 *
 * Como a tela se registra: window.PAGINAS_APP.vendas (o app.js chama
 * pagina() quando o endereço é #vendas). Abre direto numa aba com
 * #vendas?aba=presentes ou #vendas?aba=clube (o início do painel usa isso).
 *
 * Mapa das seções:
 *   - modal() ............. janela reaproveitável do Bootstrap
 *   - pagina() / abrir() .. abas + aviso "Cadastre seu Pix primeiro"
 *   - VALE-PRESENTE ....... ST_P (situações) e presentes()
 *   - CLUBE DE ASSINATURA . clube() e editarPlano()
 *
 * Ferramentas (sb, $, esc, moeda, linkWa...): veja js/base.js.
 */
// =====================================================================
//  Vendas online — Vale-presente vendido pelo link · Clube de assinatura   (Lote 5)
// =====================================================================
(function () {
  // D = window.DB, a caixa de ferramentas de js/base.js. A linha de baixo
  // pega dela só o que esta tela usa (desestruturação).
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, linkWa, dataBR, foneBonito } = D;

  // Registro da tela no "cadastro de páginas" que o app.js consulta.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.vendas = { titulo: 'Vendas online', fn: pagina };

  // APP = objeto do painel (empresa, salvarEmpresa, linkAgendamento...).
  // aba = aba aberta. pn("Maria Clara") devolve "Maria" (primeiro nome).
  let APP, aba = 'presentes';
  const pn = (n) => (n || '').split(' ')[0];

  // modal(id, titulo, corpo, rodape): abre uma janela do Bootstrap e devolve
  // o objeto dela (para fechar com m.hide()). Apaga antes a janela antiga com
  // o mesmo id, para não acumular janelas escondidas. Igual à de vitrine.js.
  function modal(id, titulo, corpo, rodape) {
    let el = document.getElementById(id);
    if (el) { bootstrap.Modal.getInstance(el)?.dispose(); el.remove(); }
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">${titulo}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">${corpo}</div>
        ${rodape ? `<div class="modal-footer">${rodape}</div>` : ''}
      </div></div></div>`);
    const m = new bootstrap.Modal(document.getElementById(id)); m.show();
    return m;
  }

  // pagina(box, app): chamada pelo app.js. Lê o "?aba=" do endereço, desenha
  // os 2 botões de aba e, se a empresa ainda não tem chave Pix, uma faixa
  // vermelha com o botão "Cadastrar Pix". Sem Pix não dá para vender nada,
  // porque é para essa chave que a cliente paga.
  async function pagina(box, app) {
    APP = app;
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    aba = q.get('aba') || aba;
    box.innerHTML = `
      <div class="abas" id="vdAbas">
        <button data-a="presentes"><i class="bi bi-gift me-1"></i>Vale-presente</button>
        <button data-a="clube"><i class="bi bi-gem me-1"></i>Clube de assinatura</button>
      </div>
      ${APP.empresa.pix_chave ? '' : `<div class="faixa bad"><i class="bi bi-qr-code ic"></i><div class="txt"><b>Cadastre seu Pix primeiro.</b> As clientes pagam direto para você pelo Pix.</div>
        <a href="#servicos?aba=sinal" class="btn btn-rose btn-sm">Cadastrar Pix</a></div>`}
      <div id="vdConteudo"></div>`;
    // Clique numa aba: guarda qual foi, troca o endereço sem recarregar
    // (replaceState) e redesenha.
    $('#vdAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; history.replaceState(null, '', '#vendas?aba=' + aba); abrir(); } };
    await abrir();
  }

  // abrir(): marca a aba ativa, mostra o "carregando" e chama presentes(c)
  // ou clube(c) conforme a aba (o objeto { presentes, clube } funciona como
  // um cardápio de funções). Se falhar, mostra o erro em português.
  async function abrir() {
    $$('#vdAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    const c = $('#vdConteudo');
    c.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    try { await ({ presentes, clube }[aba])(c); }
    catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  VALE-PRESENTE
  // =================================================================
  // ST_P = as situações de um vale-presente e como cada uma aparece.
  // Para cada status: [texto do selo, classe de cor do selo].
  //   aguardando -> a pessoa fez o pedido no link, mas ainda não pagou
  //   informado  -> a pessoa tocou "Já paguei" no link (falta você conferir)
  //   pago       -> você confirmou o Pix: o vale está valendo
  //   usado      -> o vale já foi usado num atendimento
  //   cancelado  -> cancelado (se estava pago, sai do financeiro)
  const ST_P = { aguardando: ['Aguardando Pix', 'agendado'], informado: ['Disse que pagou', 'teste'], pago: ['Pago · valendo', 'ativa'],
    usado: ['Usado', 'concluido'], cancelado: ['Cancelado', 'cancelado'] };

  // presentes(c): aba Vale-presente. Busca os últimos 200 vales do studio.
  async function presentes(c) {
    const e = APP.empresa;
    const { data, error } = await sb.from('presentes').select('*').eq('empresa_id', e.id).order('criado_em', { ascending: false }).limit(200);
    if (error) throw error;
    // Ordena para os "Disse que pagou" (informado) virem PRIMEIRO, porque são
    // os que precisam da sua atenção agora (conferir o Pix).
    // vendidos = os que já foram pagos (valendo ou usados), para o total vendido.
    // url(p) = o endereço do cartão do vale. Ex.: .../studio/seu-studio#vale/AB12CD
    const l = (data || []).sort((a, b) => (a.status === 'informado' ? -1 : 0) - (b.status === 'informado' ? -1 : 0));
    const vendidos = l.filter(p => ['pago', 'usado'].includes(p.status));
    const url = (p) => `${APP.linkAgendamento()}#vale/${p.codigo}`;
    // Desenha à esquerda: a chave "Mostrar no meu link", os valores oferecidos
    // (ex.: 50, 100, 150), a validade (3 meses, 6 meses, 1 ano) e o resumo do
    // que já foi vendido. À direita, a lista de vales com os botões conforme a
    // situação: "Recebi o Pix" (aguardando/informado), "Mandar o vale" (pago),
    // "Chamar" (aguardando: perguntar se ficou dúvida) e "Cancelar".
    // Para USAR um vale: na Agenda, ao Concluir, digita-se o código dele.
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-4">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-gift me-1" style="color:var(--rose)"></i> Vender vale-presente no link</h3></div>
            <p class="small muted">A pessoa escolhe o valor (ou um serviço), escreve uma mensagem, paga pelo Pix e recebe um cartão lindo para mandar para quem vai ganhar.</p>
            <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="vpAtivo" ${e.presente_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="vpAtivo">Mostrar "Vale-presente" no meu link</label></div>
            <label class="form-label">Valores (separe por vírgula)</label>
            <input class="form-control mb-3" id="vpValores" value="${esc((e.presente_valores || []).join(', '))}" placeholder="50, 100, 150, 200">
            <label class="form-label">Validade</label>
            <select class="form-select mb-3" id="vpVal">${[[90, '3 meses'], [180, '6 meses'], [365, '1 ano']].map(([v, t]) => `<option value="${v}" ${e.presente_validade_dias === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <button class="btn btn-rose w-100" id="vpSalvar">Salvar</button>
          </div>
          <div class="card-db">
            <div class="h4 mb-0 fw-600" style="color:var(--plum)">${moeda(vendidos.reduce((s, p) => s + Number(p.valor), 0))}</div>
            <div class="muted small">${vendidos.length} vale(s) vendido(s) · ${l.filter(p => p.status === 'pago').length} ainda para usar</div>
            <p class="small muted mt-2 mb-0">Para usar: na <b>Agenda</b>, ao <b>Concluir</b> o atendimento, digite o código do vale.</p>
          </div>
        </div>
        <div class="col-lg-8"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-receipt me-1" style="color:var(--rose)"></i> Vales vendidos</h3></div>
          <div class="lista">${l.map(p => `
            <div class="item align-items-start">
              <div class="hora" style="color:var(--gold)"><i class="bi bi-gift"></i></div>
              <div class="corpo">
                <div class="t">${p.tipo === 'servico' ? esc(p.servico_nome) : moeda(p.valor)} · para ${esc(p.para_nome)} <span class="muted fw-normal small">código ${esc(p.codigo)}</span></div>
                <div class="s">De ${esc(p.de_nome)} · ${foneBonito(p.de_whatsapp)} · ${dataBR(p.criado_em)}${p.validade ? ` · válido até ${dataBR(p.validade)}` : ''}</div>
                ${p.mensagem ? `<div class="small muted fst-italic">“${esc(p.mensagem)}”</div>` : ''}
                <div class="d-flex flex-wrap gap-1 mt-2">
                  ${['aguardando', 'informado'].includes(p.status) ? `<button class="btn btn-rose btn-sm" data-pago="${p.id}"><i class="bi bi-check2 me-1"></i>Recebi o Pix</button>` : ''}
                  ${p.status === 'pago' ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(p.de_whatsapp, `Oi, ${pn(p.de_nome)}! Recebi seu Pix 💖 O vale-presente para ${p.para_nome} está valendo. Envie para ela: ${url(p)}`)}"><i class="bi bi-whatsapp me-1"></i>Mandar o vale</a>` : ''}
                  ${p.status === 'aguardando' ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${linkWa(p.de_whatsapp, `Oi, ${pn(p.de_nome)}! Vi que você começou a comprar um vale-presente de ${moeda(p.valor)} para ${p.para_nome} 🎁 Ficou alguma dúvida no pagamento?`)}"><i class="bi bi-chat me-1"></i>Chamar</a>` : ''}
                  ${['aguardando', 'informado', 'pago'].includes(p.status) ? `<button class="btn btn-ghost btn-sm text-danger" data-cancelar="${p.id}">Cancelar</button>` : ''}
                </div>
              </div>
              <span class="selo ${ST_P[p.status][1]}">${ST_P[p.status][0]}</span>
            </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-gift"></i>Nenhum vale vendido ainda. Divulgue no Dia das Mães, no Natal e em aniversários! 🎁</div>'}</div>
        </div></div>
      </div>`;
    // Salvar a configuração. Os valores digitados ("50, 100;150") viram números:
    // split quebra o texto nas vírgulas, ponto-e-vírgula ou espaços, e o filter
    // joga fora o que não for maior que zero. Ligar o vale exige pelo menos
    // um valor e a chave Pix cadastrada.
    $('#vpSalvar').onclick = async () => {
      const valores = $('#vpValores').value.split(/[,;\s]+/).map(v => Number(v.replace(',', '.'))).filter(v => v > 0);
      if ($('#vpAtivo').checked && !valores.length) return toast('Informe ao menos um valor.', 'erro');
      if ($('#vpAtivo').checked && !e.pix_chave) return toast('Cadastre seu Pix antes (Serviços e horários → Sinal e Pix).', 'erro');
      // new Set(valores) tira repetidos e o sort coloca em ordem crescente.
      // Ex.: "100, 50, 100" -> [50, 100].
      await APP.salvarEmpresa({ presente_ativo: $('#vpAtivo').checked, presente_valores: [...new Set(valores)].sort((a, b) => a - b), presente_validade_dias: Number($('#vpVal').value) });
      abrir();
    };
    // "Recebi o Pix": depois de conferir no banco, marca o vale como pago
    // (com a data e hora do pagamento). A partir daí ele conta no financeiro.
    // Em seguida já abre o WhatsApp de quem comprou com a mensagem e o link do
    // cartão do vale, para ela encaminhar a quem vai ganhar.
    $$('[data-pago]', c).forEach(b => b.onclick = async () => {
      const p = l.find(x => x.id === b.dataset.pago);
      if (!confirm(`Confirma que o Pix de ${moeda(p.valor)} de ${p.de_nome} caiu na sua conta?`)) return;
      const { error: er } = await sb.from('presentes').update({ status: 'pago', pago_em: new Date().toISOString() }).eq('id', p.id);
      if (er) return toast(erroPt(er), 'erro');
      toast('Vale confirmado! Entrou no financeiro 💰', 'ok');
      window.open(linkWa(p.de_whatsapp, `Oi, ${pn(p.de_nome)}! Recebi seu Pix 💖 O vale-presente para ${p.para_nome} está valendo. Envie para ela: ${url(p)}`), '_blank');
      abrir();
    });
    // Cancelar: não apaga o vale, só muda o status (o histórico fica).
    $$('[data-cancelar]', c).forEach(b => b.onclick = async () => {
      if (!confirm('Cancelar este vale? (Se já estava pago, sai do financeiro. Combine a devolução com a cliente.)')) return;
      const { error: er } = await sb.from('presentes').update({ status: 'cancelado' }).eq('id', b.dataset.cancelar);
      if (er) return toast(erroPt(er), 'erro');
      toast('Vale cancelado.', 'ok'); abrir();
    });
  }

  // =================================================================
  //  CLUBE DE ASSINATURA
  // =================================================================
  // clube(c): aba Clube de assinatura.
  // Por que um clube? A profissional ganha uma receita FIXA todo mês (sabe com
  // quanto pode contar) e a cliente ganha desconto e volta sempre.
  // Busca juntas três coisas: os planos, as assinaturas que não foram
  // canceladas (com nome/WhatsApp da cliente e nome/preço do plano) e os
  // serviços ativos (para escolher o que entra em cada plano).
  async function clube(c) {
    const e = APP.empresa;
    const [rp, ra, rs] = await Promise.all([
      sb.from('clube_planos').select('*').eq('empresa_id', e.id).order('ordem').order('preco'),
      sb.from('clube_assinaturas').select('*, clientes(nome, whatsapp), clube_planos(nome, preco)').eq('empresa_id', e.id).neq('status', 'cancelada').order('criado_em', { ascending: false }),
      sb.from('servicos').select('id, nome, preco').eq('empresa_id', e.id).eq('ativo', true).order('nome'),
    ]);
    if (rp.error) throw rp.error;
    const planos = rp.data || [], assin = ra.data || [], servs = rs.data || [];
    // hoje = '2026-10-20' (texto). Datas nesse formato podem ser comparadas
    // como texto: '2026-10-25' >= '2026-10-20' é verdadeiro.
    // ativas = assinaturas pagas e com validade de hoje em diante (em dia).
    // receita = soma das mensalidades das assinantes em dia (a "receita fixa").
    // sit(a) devolve [texto, cor] do selo: aguardando o 1º Pix, em dia, ou vencida.
    const hoje = D.hojeISO();
    const ativas = assin.filter(a => a.status === 'ativa' && a.valido_ate >= hoje);
    const receita = ativas.reduce((s, a) => s + Number(a.clube_planos?.preco || 0), 0);
    const nomeServ = (id) => servs.find(s => s.id === id)?.nome || 'serviço';
    const sit = (a) => a.status === 'aguardando' ? ['Aguardando 1º Pix', 'agendado'] : a.valido_ate >= hoje ? [`Em dia até ${dataBR(a.valido_ate)}`, 'ativa'] : [`Vencida em ${dataBR(a.valido_ate)}`, 'atrasada'];
    // Desenha: os dois números do topo (assinantes em dia e receita por mês),
    // a chave "Mostrar o clube no meu link", a lista de planos (o que ela ganha
    // por mês, ex.: "2x Design de sobrancelha") e a lista de assinantes.
    // O botão "Cobrar" só aparece quando falta 5 dias ou menos para vencer
    // (5 * 864e5 = 5 dias em milissegundos) ou já venceu: lembrete na hora certa.
    c.innerHTML = `
      <div class="row g-3 mb-1">
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-people"></i></div><div class="valor">${ativas.length}</div><div class="rotulo">Assinantes em dia</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi gold"><div class="ic"><i class="bi bi-graph-up-arrow"></i></div><div class="valor">${moeda(receita)}</div><div class="rotulo">Receita fixa por mês</div></div></div>
        <div class="col-lg-6"><div class="card-db h-100 d-flex align-items-center gap-3 m-0">
          <div class="form-check form-switch m-0 flex-grow-1"><input class="form-check-input" type="checkbox" id="clAtivo" ${e.clube_ativo ? 'checked' : ''}>
            <label class="form-check-label" for="clAtivo"><b>Mostrar o clube no meu link</b><br><span class="small muted">A cliente assina e paga a mensalidade pelo Pix</span></label></div>
        </div></div>
      </div>
      <div class="row g-3">
        <div class="col-lg-5"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-gem me-1" style="color:var(--rose)"></i> Planos do clube</h3>
            <button class="btn btn-rose btn-sm" id="clNovo"><i class="bi bi-plus-lg me-1"></i>Plano</button></div>
          <div class="lista">${planos.map(p => `
            <div class="item">
              <div class="corpo"><div class="t">${esc(p.nome)} · ${moeda(p.preco)}/mês ${p.ativo ? '' : '<span class="selo cancelado ms-1">pausado</span>'}</div>
                <div class="s">${(p.itens || []).map(i => `${i.qtd}x ${esc(nomeServ(i.servico_id))}`).join(' + ')}</div></div>
              <button class="btn btn-ghost btn-sm" data-plano="${p.id}"><i class="bi bi-pencil"></i></button>
            </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-gem"></i>Crie um plano. Ex.: "Sobrancelha em dia": 2 designs por mês por R$ 79,90.</div>'}</div>
          <p class="small muted mt-2 mb-0"><i class="bi bi-lightbulb me-1"></i>Dica de preço: some os serviços do mês e dê de 10% a 20% de desconto. Você ganha receita garantida, ela ganha economia.</p>
        </div></div>
        <div class="col-lg-7"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-person-hearts me-1" style="color:var(--rose)"></i> Assinantes</h3></div>
          <div class="lista">${assin.map(a => { const [t, cls] = sit(a); const cli = a.clientes || {};
            return `<div class="item align-items-start">
              <div class="corpo"><div class="t">${esc(cli.nome || 'Cliente')} · <span class="fw-normal">${esc(a.clube_planos?.nome || '')}</span></div>
                <div class="s">${moeda(a.clube_planos?.preco)}/mês ${a.informado_em ? '· <b style="color:var(--ok)">disse que pagou</b>' : ''}</div>
                <div class="d-flex flex-wrap gap-1 mt-2">
                  <button class="btn btn-rose btn-sm" data-recebi="${a.id}"><i class="bi bi-check2 me-1"></i>Recebi a mensalidade</button>
                  ${cli.whatsapp && a.status === 'ativa' && a.valido_ate < D.isoLocal(new Date(Date.now() + 5 * 864e5)) ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! 💖 Sua mensalidade do clube ${a.clube_planos?.nome} (${moeda(a.clube_planos?.preco)}) ${a.valido_ate < hoje ? 'venceu' : 'vence'} em ${dataBR(a.valido_ate)}. O Pix está no link, em Minha conta: ${APP.linkAgendamento()}#conta`)}"><i class="bi bi-whatsapp me-1"></i>Cobrar</a>` : ''}
                  <button class="btn btn-ghost btn-sm text-danger" data-cancelar="${a.id}">Cancelar</button>
                </div></div>
              <span class="selo ${cls}">${t}</span>
            </div>`; }).join('') || '<div class="vazio py-3"><i class="bi bi-person-hearts"></i>Ninguém assinou ainda. Ofereça para as clientes mais fiéis (Clube fidelidade → Ranking)!</div>'}</div>
          <p class="small muted mt-2 mb-0">Na <b>Agenda</b>, ao <b>Concluir</b> o atendimento de uma assinante, toque em "Usar crédito do clube".</p>
        </div></div>
      </div>`;
    // Ligar o clube no link exige a chave Pix e pelo menos um plano aberto;
    // se faltar algo, a chave volta a ficar desligada e aparece o aviso.
    $('#clAtivo').onchange = async (ev) => {
      if (ev.target.checked && !e.pix_chave) { ev.target.checked = false; return toast('Cadastre seu Pix antes (Serviços e horários → Sinal e Pix).', 'erro'); }
      if (ev.target.checked && !planos.some(p => p.ativo)) { ev.target.checked = false; return toast('Crie um plano primeiro.', 'erro'); }
      await APP.salvarEmpresa({ clube_ativo: ev.target.checked });
    };
    // "+ Plano" e o lápis abrem editarPlano (vazio ou com o plano escolhido).
    $('#clNovo').onclick = () => editarPlano(null, servs, planos.length);
    $$('[data-plano]', c).forEach(b => b.onclick = () => editarPlano(planos.find(p => p.id === b.dataset.plano), servs, planos.length));
    // "Recebi a mensalidade": chama a função do banco clube_confirmar, que
    // estende a validade em 1 mês (contando de hoje, ou da validade atual se ela
    // ainda não venceu) e lança a mensalidade no financeiro. Fazer isso no banco
    // garante que as duas coisas acontecem juntas. Ela devolve a nova data
    // (r.valido_ate), que usamos no aviso e na mensagem de WhatsApp opcional.
    $$('[data-recebi]', c).forEach(b => b.onclick = async () => {
      const a = assin.find(x => x.id === b.dataset.recebi);
      if (!confirm(`Confirma que recebeu ${moeda(a.clube_planos?.preco)} de ${a.clientes?.nome}? A assinatura fica em dia por mais 1 mês.`)) return;
      carregando(b, true, '...');
      const { data: r, error: er } = await sb.rpc('clube_confirmar', { p_assinatura: a.id });
      if (er) { carregando(b, false); return toast(erroPt(er), 'erro'); }
      toast(`Mensalidade confirmada! Em dia até ${dataBR(r.valido_ate)} 💎`, 'ok');
      const cli = a.clientes || {};
      if (cli.whatsapp && confirm('Avisar a cliente no WhatsApp?'))
        window.open(linkWa(cli.whatsapp, `Oi, ${pn(cli.nome)}! Recebi sua mensalidade do clube ${a.clube_planos?.nome} 💎 Está tudo em dia até ${dataBR(r.valido_ate)}. Agende quando quiser: ${APP.linkAgendamento()}`), '_blank');
      abrir();
    });
    // Cancelar a assinatura: muda o status para 'cancelada' e guarda quando.
    // A lista acima não mostra canceladas (o .neq('status', 'cancelada')).
    $$('[data-cancelar]', c).forEach(b => b.onclick = async () => {
      if (!confirm('Cancelar esta assinatura? A cliente sai do clube.')) return;
      const { error: er } = await sb.from('clube_assinaturas').update({ status: 'cancelada', cancelada_em: new Date().toISOString() }).eq('id', b.dataset.cancelar);
      if (er) return toast(erroPt(er), 'erro');
      toast('Assinatura cancelada.', 'ok'); abrir();
    });
  }

  // editarPlano(p, servs, qtdPlanos): janela para criar/editar um plano.
  // - p = o plano (null quando é novo); servs = serviços; qtdPlanos = quantos
  //   planos já existem (o novo vai para o fim da lista).
  // itens = o que ela ganha por mês, ex.: [{ servico_id: '...', qtd: 2 }].
  // O { ...i } faz uma CÓPIA de cada item, para mexer na janela sem estragar o
  // plano original caso ela cancele. Plano novo começa com 1x o 1º serviço.
  function editarPlano(p, servs, qtdPlanos) {
    let itens = (p?.itens || []).map(i => ({ ...i }));
    if (!itens.length && servs[0]) itens = [{ servico_id: servs[0].id, qtd: 1 }];
    // Monta a janela: nome, descrição, a lista de serviços do mês, o preço e a
    // chave "Plano aberto para novas assinantes".
    const m = modal('mPlano', p ? 'Editar plano' : 'Novo plano do clube', `
      <label class="form-label">Nome *</label><input class="form-control mb-3" id="plNome" maxlength="60" value="${esc(p?.nome || '')}" placeholder="Ex.: Sobrancelha em dia">
      <label class="form-label">Descrição (opcional)</label><input class="form-control mb-3" id="plDesc" maxlength="140" value="${esc(p?.descricao || '')}" placeholder="Ex.: Sua sobrancelha sempre alinhada">
      <label class="form-label">O que ela ganha por mês</label>
      <div id="plItens"></div>
      <button type="button" class="btn btn-link btn-sm px-0 text-decoration-none" id="plMais"><i class="bi bi-plus-circle me-1"></i>Outro serviço</button>
      <div class="row g-2 mt-2 align-items-end">
        <div class="col-6"><label class="form-label">Preço por mês *</label><input class="form-control" type="number" min="1" step="0.01" id="plPreco" value="${p?.preco || ''}"></div>
        <div class="col-6 small muted pb-2" id="plCompara"></div>
      </div>
      <div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="plAtivo" ${!p || p.ativo ? 'checked' : ''}><label class="form-check-label" for="plAtivo">Plano aberto para novas assinantes</label></div>`,
      `${p ? '<button class="btn btn-link text-danger text-decoration-none me-auto" id="plExcluir">Excluir</button>' : ''}<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="plSalvar">Salvar</button>`);
    // compara(): soma quanto os serviços custariam avulsos e mostra a economia.
    // Ex.: 2x Design (R$ 50) = R$ 100 avulso; plano a R$ 79,90 -> economia R$ 20,10.
    // Ajuda a profissional a dar um preço atraente sem perder dinheiro.
    const compara = () => {
      const soma = itens.reduce((s, i) => s + (servs.find(x => x.id === i.servico_id)?.preco || 0) * i.qtd, 0);
      const pr = Number($('#plPreco').value || 0);
      $('#plCompara').innerHTML = soma ? `Avulso: ${moeda(soma)}${pr ? ` · economia de <b>${moeda(Math.max(0, soma - pr))}</b>` : ''}` : '';
    };
    // desenhar(): redesenha as linhas de serviço (quantidade + serviço + X) e
    // liga cada campo: mudar a quantidade, trocar o serviço ou tirar a linha.
    const desenhar = () => {
      $('#plItens').innerHTML = itens.map((i, k) => `<div class="d-flex gap-2 mb-2">
        <input class="form-control" style="width:78px" type="number" min="1" max="10" value="${i.qtd}" data-q="${k}">
        <select class="form-select" data-s="${k}">${servs.map(s => `<option value="${s.id}" ${s.id === i.servico_id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
        <button type="button" class="btn btn-ghost btn-icon" data-x="${k}"><i class="bi bi-x-lg"></i></button></div>`).join('');
      $$('[data-q]').forEach(x => x.oninput = () => { itens[x.dataset.q].qtd = Math.max(1, +x.value || 1); compara(); });
      $$('[data-s]').forEach(x => x.onchange = () => { itens[x.dataset.s].servico_id = x.value; compara(); });
      $$('[data-x]').forEach(x => x.onclick = () => { itens.splice(+x.dataset.x, 1); desenhar(); });
      compara();
    };
    // Desenha pela primeira vez e liga "Outro serviço" e o campo de preço.
    desenhar();
    $('#plMais').onclick = () => { if (servs[0]) { itens.push({ servico_id: servs[0].id, qtd: 1 }); desenhar(); } };
    $('#plPreco').oninput = compara;
    // Salvar: confere nome, preço maior que zero e pelo menos 1 serviço.
    // update se o plano já existe, insert se é novo.
    $('#plSalvar').onclick = async () => {
      const dados = { empresa_id: APP.empresa.id, nome: $('#plNome').value.trim(), descricao: $('#plDesc').value.trim() || null,
        preco: Number($('#plPreco').value || 0), itens: itens.filter(i => i.servico_id), ativo: $('#plAtivo').checked };
      if (!dados.nome || !(dados.preco > 0) || !dados.itens.length) return toast('Preencha nome, preço e pelo menos 1 serviço.', 'erro');
      if (!p) dados.ordem = qtdPlanos;
      const r = p ? await sb.from('clube_planos').update(dados).eq('id', p.id) : await sb.from('clube_planos').insert(dados);
      if (r.error) return toast(erroPt(r.error), 'erro');
      toast('Plano salvo! 💎', 'ok'); m.hide(); abrir();
    };
    // Excluir: se o plano já tem assinantes, o banco recusa (a assinatura
    // "aponta" para o plano; isso se chama chave estrangeira). Nesse caso a
    // mensagem orienta a desligar "Plano aberto" em vez de excluir.
    const ex = $('#plExcluir'); if (ex) ex.onclick = async () => {
      if (!confirm('Excluir este plano?')) return;
      const { error } = await sb.from('clube_planos').delete().eq('id', p.id);
      if (error) return toast(/foreign|restrict|violates/i.test(error.message) ? 'Este plano tem assinantes. Desligue "Plano aberto" em vez de excluir.' : erroPt(error), 'erro');
      toast('Plano excluído.', 'ok'); m.hide(); abrir();
    };
  }
})();
