// =====================================================================
//  Relatórios — dia, semana, mês (ou datas escolhidas), com comparação
// =====================================================================
/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO
 * =====================================================================
 *  Desenha a tela "Relatórios" do painel: um resumo de como o studio
 *  foi num período (hoje, semana, mês, mês passado ou datas escolhidas),
 *  sempre COMPARANDO com o período anterior de mesmo tamanho. Assim a
 *  dona vê na hora se o faturamento subiu (▲) ou caiu (▼).
 *
 *  DE ONDE VÊM OS NÚMEROS:
 *    - rpc 'relatorio' -> "rpc" é uma função guardada DENTRO do banco
 *      (Supabase). Em vez de baixar milhares de linhas e somar aqui no
 *      celular, pedimos para o banco fazer as contas e devolver só os
 *      totais prontos. É mais rápido e gasta menos internet.
 *    - tabela financeiro -> só para gerar a planilha (CSV).
 *
 *  COMO SE REGISTRA: window.PAGINAS_APP.relatorios (catálogo de telas).
 *
 *  MAPA DAS SEÇÕES:
 *    1. periodo()   -> calcula as datas de início/fim do período
 *    2. pagina()    -> busca o relatório e desenha cartões e listas
 *    3. Botões      -> Resumo no WhatsApp, Planilha (CSV) e PDF
 *    4. Gráficos    -> barras por dia e "rosquinha" de formas de pagamento
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.relatorios = { titulo: 'Relatórios', fn: pagina };

  const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Crédito', cartao_debito: 'Débito', pacote: 'Pacote', outro: 'Outros', boleto: 'Boleto', transferencia: 'Transferência' };
  // per = período escolhido ('hoje', 'semana', 'mes', 'passado', 'datas').
  // de/ate = datas digitadas quando per = 'datas'.
  // graficos = gráficos desenhados (guardamos para poder apagá-los depois).
  let APP, per = 'mes', de = null, ate = null, graficos = [];

  /*
   * periodo() — descobre as datas do período escolhido.
   *   Devolve: [dataInicial, dataFinal, nomeParaMostrar]
   *   Exemplo (hoje = sábado 11/10/2026, per = 'semana'):
   *     ['2026-10-06', '2026-10-11', 'Esta semana']  (de segunda até hoje)
   * Conta da semana: getDay() dá 0 para domingo, 1 segunda... 6 sábado.
   * (getDay() + 6) % 7 transforma isso em "quantos dias desde segunda".
   * As datas usam D.isoLocal, ou seja, o fuso local (Brasil).
   */
  function periodo() {
    const h = new Date(), iso = D.isoLocal;
    if (per === 'hoje') return [iso(h), iso(h), 'Hoje'];
    if (per === 'semana') { const s = new Date(h); s.setDate(h.getDate() - ((h.getDay() + 6) % 7)); return [iso(s), iso(h), 'Esta semana']; }
    if (per === 'mes') return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h), 'Este mês'];
    if (per === 'passado') return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0)), 'Mês passado'];
    return [de || iso(h), ate || iso(h), 'Período escolhido'];
  }

  /*
   * pagina(box, app) — monta a tela de relatórios.
   *   Recebe: box (onde desenhar) e app (studio logado).
   *   Devolve: uma função de "faxina" que apaga os gráficos quando a
   *   pessoa sai da tela (para não ficarem ocupando memória).
   */
  async function pagina(box, app) {
    APP = app;
    const [d1, d2, nome] = periodo();
    // sb.rpc('nome', {parâmetros}) chama a função 'relatorio' do banco.
    // Ela devolve um objeto com: atual (totais do período), anterior
    // (totais do período anterior), por_dia, por_forma, por_servico,
    // por_despesa, top_clientes e a_receber.
    const { data: r, error } = await sb.rpc('relatorio', { eid: APP.empresa.id, p_de: d1, p_ate: d2 });
    if (error) throw error;
    // a = período atual, b = período anterior (para comparar).
    // Ticket médio = faturamento ÷ número de atendimentos.
    // Ex.: R$ 3.000 em 30 atendimentos = ticket médio de R$ 100.
    // O "a.atendimentos ? ... : 0" evita dividir por zero.
    const a = r.atual, b = r.anterior;
    const ticket = a.atendimentos ? a.faturamento / a.atendimentos : 0, ticketAnt = b.atendimentos ? b.faturamento / b.atendimentos : 0;
    const lucro = a.faturamento - a.despesas, lucroAnt = b.faturamento - b.despesas;
    // vari(atual, anterior, inverso) devolve a setinha de variação em %.
    // Ex.: vari(1200, 1000) -> "▲ 20%" em verde.
    // "inverso" serve para números em que DIMINUIR é bom (como faltas):
    // aí a queda fica verde e a subida, vermelha.
    const vari = (x, y, inverso) => {
      if (!y) return '';
      const p = Math.round((x - y) / Math.abs(y) * 100); if (!p) return '<span class="var">=</span>';
      const bom = inverso ? p < 0 : p > 0;
      return `<span class="var ${bom ? 'sobe' : 'desce'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
    };
    // kpi(...) é uma "fabriquinha" de cartões: recebe cor, ícone, valor,
    // rótulo e variação, e devolve o HTML de um cartão. Assim não
    // repetimos o mesmo HTML seis vezes.
    // maxServ/maxDesp = maior valor da lista, usado para calcular a largura
    // das barrinhas (o maior fica com 100%, os outros proporcionais).
    const kpi = (cls, ic, val, rot, v) => `<div class="col-6 col-xl-4 col-xxl-2"><div class="kpi ${cls}"><div class="ic"><i class="bi ${ic}"></i></div>
      <div class="valor" style="font-size:1.25rem">${val}</div><div class="rotulo">${rot} ${v}</div></div></div>`;
    const maxServ = Math.max(1, ...r.por_servico.map(s => Number(s.valor)));
    const maxDesp = Math.max(1, ...r.por_despesa.map(s => Number(s.valor)));

    // Desenha a tela (template literal entre crases). A classe "no-print"
    // esconde botões e filtros quando a página é impressa/salva em PDF.
    box.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3 no-print">
        <div class="filtros" id="rPer">
          <button data-p="hoje">Hoje</button><button data-p="semana">Semana</button><button data-p="mes">Mês</button>
          <button data-p="passado">Mês passado</button><button data-p="datas"><i class="bi bi-calendar-range me-1"></i>Datas</button>
        </div>
        <div class="d-flex gap-2 ms-auto">
          <button class="btn btn-wa btn-sm" id="rWa"><i class="bi bi-whatsapp me-1"></i>Resumo</button>
          <button class="btn btn-soft btn-sm" id="rCsv"><i class="bi bi-file-earmark-spreadsheet me-1"></i>Planilha</button>
          <button class="btn btn-soft btn-sm" id="rPdf"><i class="bi bi-printer me-1"></i>PDF</button>
        </div>
      </div>
      <div class="d-flex gap-2 mb-3 no-print ${per === 'datas' ? '' : 'd-none'}" id="rDatas">
        <input class="form-control" type="date" id="rDe" value="${d1}" style="max-width:180px"><input class="form-control" type="date" id="rAte" value="${d2}" style="max-width:180px">
        <button class="btn btn-rose" id="rAplicar">Ver</button>
      </div>
      <h2 class="h5 mb-3">${nome} <span class="muted fw-normal fs-6">· ${dataBR(d1)}${d1 !== d2 ? ' a ' + dataBR(d2) : ''} · comparado ao período anterior</span></h2>
      <div class="row g-3 mb-3">
        ${kpi('ok', 'bi-cash-stack', moeda(a.faturamento), 'Faturamento', vari(a.faturamento, b.faturamento))}
        ${kpi('gold', 'bi-piggy-bank', moeda(lucro), 'Lucro', vari(lucro, lucroAnt))}
        ${kpi('', 'bi-calendar-check', a.atendimentos, 'Atendimentos', vari(a.atendimentos, b.atendimentos))}
        ${kpi('', 'bi-receipt', moeda(ticket), 'Ticket médio', vari(ticket, ticketAnt))}
        ${kpi('ok', 'bi-person-plus', a.novas, 'Clientes novas', vari(a.novas, b.novas))}
        ${kpi('bad', 'bi-person-x', a.faltas, `Faltas · ${a.cancelados} cancel.`, vari(a.faltas, b.faltas, true))}
      </div>
      <div class="row g-3">
        <div class="col-lg-8"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-bar-chart me-1" style="color:var(--rose)"></i> Faturamento por dia</h3></div>
          <div class="grafico-caixa" style="height:260px"><canvas id="gDia"></canvas></div>
        </div></div>
        <div class="col-lg-4"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-credit-card me-1" style="color:var(--rose)"></i> Formas de pagamento</h3></div>
          ${r.por_forma.length ? '<div class="grafico-caixa" style="height:230px"><canvas id="gForma"></canvas></div>' : '<div class="vazio">Sem recebimentos.</div>'}
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-magic me-1" style="color:var(--rose)"></i> Serviços que mais venderam</h3></div>
          ${r.por_servico.map(s => `<div class="mb-2"><div class="d-flex justify-content-between small"><span><b>${esc(s.servico)}</b> · ${s.qtd}x</span><b>${moeda(s.valor)}</b></div>
            <div class="barra-h"><span style="width:${Number(s.valor) / maxServ * 100}%"></span></div></div>`).join('') || '<div class="vazio">Sem atendimentos.</div>'}
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-trophy me-1" style="color:var(--gold)"></i> Clientes que mais investiram</h3></div>
          <div class="podio">${r.top_clientes.map((c, i) => `<div class="pos"><span class="n">${i + 1}º</span><span class="nome">${esc(c.nome)}</span><span class="muted small">${c.qtd}x</span><span class="v">${moeda(c.valor)}</span></div>`).join('') || '<div class="vazio">—</div>'}</div>
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-arrow-up-circle me-1" style="color:var(--bad)"></i> Despesas · ${moeda(a.despesas)}</h3></div>
          ${r.por_despesa.map(s => `<div class="mb-2"><div class="d-flex justify-content-between small"><span>${esc(s.categoria)}</span><b>${moeda(s.valor)}</b></div>
            <div class="barra-h"><span style="width:${Number(s.valor) / maxDesp * 100}%;background:var(--bad)"></span></div></div>`).join('') || '<div class="vazio">Sem despesas lançadas.</div>'}
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-info-circle me-1" style="color:var(--rose)"></i> Resumo</h3></div>
          <div class="lista">
            <div class="item"><div class="corpo"><div class="t">Clientes atendidas</div></div><b>${a.atendidas}</b></div>
            <div class="item"><div class="corpo"><div class="t">A receber (concluídos sem pagamento)</div></div><b>${moeda(r.a_receber)}</b></div>
            <div class="item"><div class="corpo"><div class="t">Taxa de faltas</div></div><b>${a.atendimentos + a.faltas ? Math.round(a.faltas / (a.atendimentos + a.faltas) * 100) : 0}%</b></div>
          </div>
        </div></div>
      </div>`;

    // Botões de período: ao clicar, guardamos a escolha e recarregamos.
    // "Datas" só abre os campos de data; o relatório vem ao clicar em "Ver".
    // O PDF usa a impressão do próprio navegador (window.print()).
    $$('#rPer button').forEach(x => x.classList.toggle('ativo', x.dataset.p === per));
    $('#rPer').onclick = (e) => { const x = e.target.closest('button'); if (!x) return; per = x.dataset.p; if (per === 'datas') { $('#rDatas').classList.remove('d-none'); $$('#rPer button').forEach(y => y.classList.toggle('ativo', y === x)); } else APP.recarregarPagina(); };
    $('#rAplicar').onclick = () => { de = $('#rDe').value; ate = $('#rAte').value; if (de > ate) return toast('A data inicial precisa ser antes da final.', 'erro'); APP.recarregarPagina(); };
    $('#rPdf').onclick = () => window.print();
    // Botão "Resumo": monta um texto com emojis e abre o WhatsApp com ele
    // já escrito (link wa.me/?text=...). *texto* fica em negrito no WhatsApp.
    // encodeURIComponent "traduz" acentos e espaços para caberem no link.
    $('#rWa').onclick = () => {
      const txt = `📊 *${APP.empresa.nome}* — ${nome} (${dataBR(d1)}${d1 !== d2 ? ' a ' + dataBR(d2) : ''})\n\n` +
        `💰 Faturamento: *${moeda(a.faturamento)}*\n📉 Despesas: ${moeda(a.despesas)}\n✨ Lucro: *${moeda(lucro)}*\n` +
        `💅 Atendimentos: ${a.atendimentos} · ticket médio ${moeda(ticket)}\n🙋‍♀️ Clientes novas: ${a.novas}\n❌ Faltas: ${a.faltas} · cancelamentos: ${a.cancelados}\n` +
        (r.por_servico[0] ? `🏆 Mais vendido: ${r.por_servico[0].servico} (${r.por_servico[0].qtd}x)` : '');
      window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank');
    };
    // Botão "Planilha": baixa os lançamentos do período em formato CSV,
    // que abre no Excel/Google Planilhas. Detalhes do porquê:
    //   - separador ";" e vírgula decimal -> padrão do Excel em português;
    //   - o caractere invisível no início (BOM) faz o Excel ler os acentos;
    //   - aspas duplas dentro do texto viram "" (regra do formato CSV);
    //   - Blob + link <a> "clicado" pelo código = forma de baixar um
    //     arquivo criado no próprio navegador, sem servidor.
    $('#rCsv').onclick = async () => {
      const { data: l } = await sb.from('financeiro').select('data, tipo, categoria, descricao, forma, valor, pago').eq('empresa_id', APP.empresa.id)
        .gte('data', d1).lte('data', d2).order('data');
      const linhas = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Forma', 'Valor', 'Pago']].concat((l || []).map(x =>
        [dataBR(x.data), x.tipo, x.categoria, x.descricao || '', FORMAS[x.forma] || x.forma || '', String(x.valor).replace('.', ','), x.pago ? 'sim' : 'não']));
      const csv = '﻿' + linhas.map(c => c.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
      const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const aEl = document.createElement('a'); aEl.href = u; aEl.download = `financeiro-${d1}-a-${d2}.csv`; aEl.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
    };

    // gráficos
    // Os gráficos são feitos com a biblioteca Chart.js (window.Chart).
    // Funciona assim: new Chart(elementoCanvas, { type, data, options })
    //   type    -> 'bar' (barras) ou 'doughnut' (rosquinha)
    //   data    -> labels (nomes no eixo) e datasets (os números)
    //   options -> aparência: legenda, tooltip (balãozinho), eixos...
    // Antes de desenhar, destruímos os gráficos antigos; senão o Chart.js
    // empilha um gráfico em cima do outro no mesmo lugar.
    // As cores vêm das variáveis CSS do tema (--rose, --gold), então o
    // gráfico acompanha as cores escolhidas pelo studio.
    graficos.forEach(g => g.destroy()); graficos = [];
    if (window.Chart) {
      const cor = getComputedStyle(document.documentElement).getPropertyValue('--rose').trim();
      const ouro = getComputedStyle(document.documentElement).getPropertyValue('--gold').trim();
      // Se o período tem até 14 dias, o rótulo da barra mostra o dia da
      // semana ("sáb 11"); se tem mais, só o número do dia ("11"), para caber.
      const poucos = r.por_dia.length <= 14;
      graficos.push(new Chart($('#gDia'), {
        type: 'bar',
        data: { labels: r.por_dia.map(x => poucos ? new Date(x.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '') : x.dia.slice(8)),
          datasets: [{ data: r.por_dia.map(x => Number(x.valor)), backgroundColor: cor, borderRadius: 8, maxBarThickness: 30 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => moeda(c.parsed.y) } } },
          scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#F1E6E1' }, ticks: { callback: (v) => 'R$ ' + v } } } },
      }));
      const gf = $('#gForma');
      if (gf) graficos.push(new Chart(gf, {
        type: 'doughnut',
        data: { labels: r.por_forma.map(x => FORMAS[x.forma] || x.forma), datasets: [{ data: r.por_forma.map(x => Number(x.valor)),
          backgroundColor: [cor, ouro, '#6B8F71', '#8E6C8A', '#7E8A97', '#C07B5E'], borderWidth: 2, borderColor: '#fff' }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } },
          tooltip: { callbacks: { label: (c) => `${c.label}: ${moeda(c.parsed)}` } } } },
      }));
    }
    // Função de "faxina" devolvida ao painel: roda quando sai da tela.
    return () => { graficos.forEach(g => g.destroy()); graficos = []; };
  }
})();
